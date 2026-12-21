# frozen_string_literal: true

require "digest"
require "shellwords"
require "ipaddr"
require "open3"
require "resolv"

module ReleaseAssurance
  class Staging
    def self.prepare!(candidate:, actor:, request:, hostname:, budget_cents:, hours:)
      Policy.authorize!(actor, candidate)
      Policy.hostname!(hostname)
      raise Policy::Denied, "Publish the candidate first" unless candidate.state == "published"
      raise Policy::Denied, "Choose a positive budget and expiration of 4 to 168 hours" unless budget_cents.positive? && (4..168).cover?(hours)
      request.with_lock do
        raise Policy::Denied, "Use an unallocated request" if request.gatekeeper_node_id || request.gatekeeper_operation_id
        details = Gatekeeper::Compute::StagingRequests.validate!(request)
        unless details["hostname"] == hostname && (request.estimated_monthly_cost_cents..details.fetch("budget_cents")).cover?(budget_cents)
          raise Policy::Denied, "Keep the attached hostname and budget within the prepared staging request"
        end
        expires_at = [ hours.hours.from_now, Time.iso8601(details.fetch("expires_at")) ].min
        environment = candidate.environments.build(provisioning_request: request, hostname: hostname,
          budget_cents: budget_cents, expires_at: expires_at)
        new(environment, actor).validate_request!
        environment.save!
        request.update!(metadata: Gatekeeper::Compute::StagingRequests.audit_metadata(request, actor, "attached to candidate #{candidate.id}"))
        environment
      end
    end

    def self.create_request!(actor:, hostname:, budget_cents:, hours:)
      Policy.runner!
      Gatekeeper::Compute::StagingRequests.prepare!(actor: actor, hostname: hostname, budget_cents: budget_cents, hours: hours)
    end

    def advance!(candidate:, previous_revision:, provider_resource_id:, failed_operation: nil)
      Policy.runner!
      Policy.authorize!(@actor, candidate)
      raise Policy::Denied, "Publish the successor revision first" unless candidate.state == "published"
      raise Policy::Denied, "Choose a different candidate" if candidate.id == @candidate.id

      @candidate.with_lock do
        advance_to!(candidate, previous_revision, provider_resource_id, failed_operation)
      end
    end

    private def advance_to!(candidate, previous_revision, provider_resource_id, failed_operation)
      candidate.with_lock do
        @environment.with_lock do
          previous = @environment.candidate
          Policy.authorize!(@actor, previous)
          eligible = if failed_operation
            @environment.state == "failed" && @environment.expires_at.future? &&
              @environment.failure.to_s.end_with?("; worker step: verification; operation #{failed_operation.id}")
          else
            @environment.active?
          end
          unless previous.id == @candidate.id && previous.source_sha == previous_revision &&
              candidate.state == "published" &&
              previous.profile == candidate.profile && candidate.environments.empty? && eligible
            raise Policy::Denied, "The staging target is not eligible for this successor"
          end
          if @environment.assignments.pending_access_cleanup.exists?
            raise Policy::Denied, "Revoke or expire all staging tester access before advancing"
          end
          if previous.workflows.where(environment: @environment, finished_at: nil).exists?
            raise Policy::Denied, "Wait for the current staging acceptance workflow to finish before advancing"
          end

          @request.with_lock do
            unless @request.approval_status == "approved" && @environment.approval_digest == binding
              raise Policy::Denied, "The existing approval or request binding changed"
            end
            node = verified_allocation!(provider_resource_id)
            operation = failed_operation || @environment.deployment_operation
            unless successor_install?(operation, node, previous_revision, failed_verification: failed_operation.present?)
              raise Policy::Denied, "The latest staging install does not match the previous revision"
            end
            worker = remote_worker || raise(Policy::Denied, "A dedicated worker is required")
            worker.verify_node!
            verify_retry_dns!(node, expected_node_id: node.id)

            metadata = Gatekeeper::Compute::StagingRequests.audit_metadata(@request, @actor,
              "advanced from candidate #{previous.id} to #{candidate.id} on the existing allocation")
            @request.update!(metadata: metadata.merge("staging_successor" => {
              "environment_id" => @environment.id, "candidate_id" => candidate.id,
              "operation_id" => operation.id, "previous_revision" => previous_revision,
              "provider_resource_id" => provider_resource_id.to_s, "failed_verification" => failed_operation.present?
            }))
            @environment.assign_attributes(candidate: candidate, state: "approved", deployment_operation: nil, failure: nil)
            @environment.approval_digest = binding(candidate)
            @environment.save!
          end
        end
      end
    end

    def initialize(environment, actor)
      @environment, @actor = environment, actor
      @candidate = environment.candidate
      @request = environment.provisioning_request
      @hostname = environment.hostname
    end

    def approve!(enqueue: true)
      authorize_target!
      @environment.with_lock do
        raise Policy::Denied, "Only a prepared staging target can be approved" unless @environment.state == "prepared"
        raise Policy::Denied, "First approve the request through Gatekeeper" unless @request.reload.executable? && @request.approval_status == "approved"
        @request.with_lock do
          validate_request!
          if (node_id = WorkerHandoff.configured_node_id)
            raise Policy::Denied, "This request already has an isolated worker binding" if
              @request.metadata.to_h.key?("release_assurance_worker")
            worker = WorkerHandoff.bind(@environment, node_id)
            @request.update!(metadata: @request.metadata.to_h.merge("release_assurance_worker" => worker))
          end
          @environment.update!(state: "approved", approval_digest: binding)
        end
      end
      DeploymentJob.perform_later(@environment.id) if enqueue
    end

    attr_reader :source_root

    def remote_worker = WorkerHandoff.for(@environment)

    def source_sha = @candidate.source_sha
    def expires_at = @environment.expires_at
    def beta_key = BetaAccess.key_for(@environment)

    def authorize_compute!(request)
      authorize_deployment!(actor: @actor, request: request, domain: @hostname)
    end

    def authorize_deployment!(actor:, request:, domain:)
      authorize!
      raise Policy::Denied, "Staging deployment binding changed" unless actor == @actor && request == @request &&
        domain == @hostname && (@source_root || @remote_source_verified) && @environment.reload.state == "deploying" &&
        @environment.approval_digest == binding
    end

    def publish_dns!(node)
      authorize_deployment!(actor: @actor, request: @request, domain: @hostname)
      raise Policy::Denied, "Staging node binding changed" unless @request.gatekeeper_node_id == node.id

      return verify_retry_dns!(node) if @retry_node_id

      Gatekeeper::WebsiteDnsPublication.call!(hostname: @hostname, ipv4: node.ip_address, replace: false,
        expected_target: dns_target!) do |receipt|
        @request.with_lock do
          @request.update!(metadata: @request.metadata.to_h.merge("staging_dns_record" => receipt))
        end
      end
    end

    def configure_host!(ssh)
      script = Rails.root.join("script/lightek/release_assurance_host.sh").read
      arguments = [ @hostname, source_sha, @candidate.profile, *@test_networks ]
      channel = ssh.open_channel do |connection|
        connection.exec("bash -s -- #{Shellwords.join(arguments)}") do |process, accepted|
          raise Policy::Denied, "Could not start staging host configuration" unless accepted

          process.on_request("exit-status") { |_ch, data| @host_exit = data.read_long }
          process.send_data(script)
          process.eof!
        end
      end
      channel.wait
      raise Policy::Denied, "Staging firewall or host services failed" unless @host_exit == 0
    end

    def validate_request!(retiring: false)
      details = Gatekeeper::Compute::StagingRequests.validate!(@request, retiring: retiring)
      unless details["hostname"] == @hostname && @environment.budget_cents <= details.fetch("budget_cents") &&
          @environment.expires_at <= Time.iso8601(details.fetch("expires_at"))
        raise Policy::Denied, "The attached environment exceeds the prepared request"
      end

      config = Gatekeeper::WebsiteDeployment.preview(actor: @actor, record: @request, domain: @hostname)
      certificate_contact = config.fetch("email").to_s
      unless @request.owner_type == "User" && @request.owner_id == config.fetch("owner_id") &&
          config.fetch("owner_email").match?(/\Astaging-[a-z0-9-]+@example\.test\z/) &&
          config.fetch("owner_role") == "admin" && config.fetch("credential_slug") == details.fetch("vault").fetch("owner") &&
          config.keys.map(&:to_s).difference(%w[domain owner_id site_name headline description email credential_slug owner_role owner_email target node_id request_id]).empty? &&
          certificate_contact.present? &&
          @request.subscription_id.nil? && @request.requested_node_count == 1 &&
          @request.node_label == @hostname.split(".").first &&
          @request.selected_image == "linode/ubuntu24.04"
        raise Policy::Denied, "Use a dedicated Ubuntu 24.04 request with a synthetic owner and staging-only Vault configuration"
      end
      config
    end

    def deploy!(retry_operation: nil, provider_resource_id: nil)
      authorize!
      @environment.with_lock do
        expected_state = retry_operation ? "failed" : "approved"
        return unless @environment.state == expected_state

        @request.with_lock do
          raise Policy::Denied, "Staging approval or request binding changed" unless
            @environment.approval_digest == binding && @request.approval_status == "approved"

          if retry_operation
            claim_existing_node!(retry_operation, provider_resource_id)
          elsif (successor = @request.metadata.to_h["staging_successor"])
            claim_successor_node!(successor)
          elsif !@request.executable?
            raise Policy::Denied, "Staging provisioning request is not executable"
          end
          @environment.update!(state: "deploying", failure: nil)
          @deployment_claimed = true
        end
      end
      preflight!
      if (worker = remote_worker)
        worker.preflight!
        @remote_source_verified = true
        install_and_record!
      else
        Source.new.checkout(@candidate.source_sha, @candidate.publication_ref) do |root|
          @source_root = root
          Bundler.with_unbundled_env do
            _, _, dependencies = Open3.capture3({ "BUNDLE_GEMFILE" => File.join(root, "Gemfile") },
              "bundle", "check", chdir: root)
            raise Policy::Denied, "Install the candidate's pinned private dependencies on the staging runner" unless dependencies.success?
          end
          install_and_record!
        end
      end
    rescue StandardError => error
      raise unless @deployment_claimed

      reason = if error.is_a?(Policy::Denied) || error.is_a?(Gatekeeper::Compute::StagingRequests::Invalid) ||
          error.is_a?(Gatekeeper::WebsiteDeployment::InstallFailed)
        error.message
      else
        "Deployment halted (#{error.class.name})."
      end
      @environment.update!(state: "failed", failure: reason)
      Rails.logger.warn("[Release Assurance] staging=#{@environment.id} error=#{error.class.name}")
    end

    def queue_retirement!
      Policy.authorize!(@actor, @candidate)
      @environment.with_lock do
        raise Policy::Denied, "Staging moved to another candidate" unless @environment.candidate_id == @candidate.id
        raise Policy::Denied, "Deployment is in progress" if @environment.state == "deploying"
        return if @environment.state == "retired"

        @environment.update!(state: "retiring")
      end
      ExpirationJob.perform_later
    end

    def retire!
      Policy.authorize!(@actor, @candidate)
      Policy.runner!
      Policy.hostname!(@hostname)
      @environment.with_lock do
        raise Policy::Denied, "Staging moved to another candidate" unless @environment.candidate_id == @candidate.id
        return if @environment.state == "retired"
        raise Policy::Denied, "Deployment is in progress" if @environment.state == "deploying"
        @request.reload
        if @request.gatekeeper_node.nil? && @request.gatekeeper_operation_id && @request.execution_status != "cancelled"
          raise Policy::Denied, "Reconcile the uncertain provider allocation through Gatekeeper"
        end
        if @request.gatekeeper_node
          validate_request!(retiring: true)
          node = @request.gatekeeper_node
          raise Policy::Denied, "Staging server binding has changed" unless
            node.owner == @request.owner && node.compute_provider_id == @request.compute_provider_id &&
            node.name == @request.node_label && node.ip_address.present? && !node.local?
          if @request.metadata.to_h["delete_state"] != "queued" && !@request.destroyed_at
            Gatekeeper::Hosting::Deletions.request!(actor: @actor, node: node, confirmation: node.name)
          end
          @request.reload
          if @request.destroyed_at
            delete_dns!(node.ip_address)
            @environment.update!(state: "retired")
          else
            @environment.update!(state: "retiring")
          end
        else
          @request.with_lock do
            @request.update!(execution_status: "cancelled",
              metadata: Gatekeeper::Compute::StagingRequests.audit_metadata(@request, @actor, "retired"))
          end
          @environment.update!(state: "retired")
        end
      end
    end

    private

    def claim_existing_node!(operation, provider_resource_id)
      node = verified_allocation!(provider_resource_id)
      unless operation.status == "failed" && latest_install?(operation, node) &&
          @environment.deployment_operation_id.nil? && remote_worker
        raise Policy::Denied, "Retry requires the latest failed install on the same approved staging node"
      end
      @retry_node_id = node.id
    end

    def claim_successor_node!(successor)
      node = verified_allocation!(successor.fetch("provider_resource_id"))
      operation = GatekeeperOperation.find(successor.fetch("operation_id"))
      unless successor["environment_id"] == @environment.id && successor["candidate_id"] == @candidate.id &&
          successor_install?(operation, node, successor["previous_revision"], failed_verification: successor["failed_verification"] == true) && remote_worker
        raise Policy::Denied, "The approved staging successor binding changed"
      end
      @retry_node_id = node.id
    end

    def successor_install?(operation, node, revision, failed_verification:)
      return false unless operation && latest_install?(operation, node)
      if failed_verification
        operation.status == "failed" && operation.error_class == "ReleaseAssurance::WorkerHandoff::Failure" &&
          operation.error_message.to_s.include?("at remote_installer (ReleaseAssurance::WorkerHandoff::Failure); worker step: verification;")
      else
        operation.status == "succeeded" && operation.result.to_h["source_sha"] == revision
      end
    end

    def latest_install?(operation, node)
      operation.gatekeeper_node_id == node.id && operation.capability == "deploy_website" &&
        operation.requested_by == @actor.email_address && operation.parameters.to_h["domain"] == @hostname &&
        GatekeeperOperation.where(gatekeeper_node: node, capability: "deploy_website").order(id: :desc).first&.id == operation.id
    end

    def verified_allocation!(provider_resource_id)
      node = @request.gatekeeper_node
      allocation = @request.gatekeeper_operation
      unless node && allocation && @request.execution_status == "succeeded" && @request.destroyed_at.nil? &&
          @request.metadata.to_h["delete_state"].blank? &&
          allocation.status == "succeeded" && allocation.capability == "provision_compute_node" &&
          allocation.result.to_h["gatekeeper_node_id"] == node.id &&
          @request.metadata.to_h["provider_resource_id"].to_s == node.provider_resource_id.to_s &&
          node.provider_resource_id.to_s == provider_resource_id.to_s && node.provider_resource_id.present? &&
          node.owner == @request.owner && node.compute_provider_id == @request.compute_provider_id &&
          node.name == @request.node_label && !node.local? && node.status == "healthy"
        raise Policy::Denied, "The existing staging allocation could not be verified"
      end
      node
    end

    def verify_retry_dns!(node, expected_node_id: @retry_node_id)
      receipt = @request.reload.metadata.to_h["staging_dns_record"]
      dns, name = staging_dns
      matches = dns.records.select { |record| record["name"].to_s.downcase == name }
      record = matches.first
      address = node.ip_address.to_s
      unless node.id == expected_node_id && receipt && matches.one? && record["type"].to_s.upcase == "A" &&
          receipt["zone"] == dns_target!.first && receipt["name"] == name && receipt["ipv4"] == address &&
          receipt["record_id"].present? && receipt["record_id"].to_s == (record["recordId"].presence || record["id"]).to_s &&
          record["data"].to_s == address && Resolv.getaddresses(@hostname).uniq == [ address ]
        raise Policy::Denied, "The existing staging DNS record could not be verified"
      end
    end

    def install_and_record!
      options = { actor: @actor, request: @request, domain: @hostname, staging: self }
      options[:existing_node_id] = @retry_node_id if @retry_node_id
      result = Gatekeeper::WebsiteDeployment.provision_and_run!(**options)
      operation = GatekeeperOperation.find(result.fetch(:operation_id))
      raise Policy::Denied, "Gatekeeper returned a different deployed revision" unless operation.result.fetch("source_sha") == @candidate.source_sha
      @environment.update!(deployment_operation: operation)
      @candidate.with_lock do
        @environment.update!(state: "ready", failure: nil)
        @candidate.runs.create!(environment: @environment, check_key: "staging",
          kind: "automated", result: "passed", source_sha: @candidate.source_sha,
          evidence: { "operation_id" => operation.id })
        AcceptanceWorkflow.start!(@candidate, @actor)
      end
    end

    def authorize!
      Policy.runner!
      authorize_target!
    end

    def authorize_target!
      Policy.authorize!(@actor, @candidate)
      Policy.hostname!(@hostname)
      raise Policy::Denied, "Staging approval expired" unless @environment.expires_at.future?
    end

    def binding(candidate = @candidate)
      @request.reload
      config = validate_request!
      values = [ candidate.source_sha, @hostname, @environment.budget_cents,
        @environment.expires_at.to_i, @request.id, @request.owner_id, @request.compute_provider_id,
        @request.selected_region, @request.selected_plan, @request.selected_image, @request.approved_at&.to_i,
        @request.metadata.fetch("staging_provisioning").slice("zone", "vault"), config.except("node_id") ]
      worker = @request.metadata.to_h["release_assurance_worker"]
      if worker
        raise Policy::Denied, "Isolated worker is bound to a different environment" unless worker["environment_id"] == @environment.id
        values << worker
      end
      successor = @request.metadata.to_h["staging_successor"]
      values << successor.values_at("environment_id", "candidate_id", "operation_id", "previous_revision", "provider_resource_id") if successor
      values << true if successor&.fetch("failed_verification", false) == true
      Digest::SHA256.hexdigest(JSON.generate(values))
    end

    def preflight!
      catalog = Gatekeeper::Compute::LinodeCatalogService.call(provider: @request.compute_provider,
        requested_by: @actor.email_address, region: @request.selected_region,
        adapter: @request.compute_adapter(requested_by: @actor.email_address))
      plan = catalog.fetch("plans").find { |entry| entry.fetch("id") == @request.selected_plan }
      unless plan && plan["monthly_cents"].to_i.positive? && plan["monthly_cents"] <= @environment.budget_cents &&
          plan["monthly_cents"] <= @request.estimated_monthly_cost_cents.to_i &&
          (2..8).cover?(plan["vcpus"]) && (4096..16_384).cover?(plan["memory"]) &&
          (65_536..327_680).cover?(plan["disk"])
        raise Policy::Denied, "Live pricing or resources exceed the staging approval"
      end
      if @retry_node_id
        verify_retry_dns!(@request.gatekeeper_node)
      else
        dns, name = staging_dns
        raise Policy::Denied, "Staging hostname already has DNS records" if dns.records.any? { |record| record["name"].to_s.downcase == name }
      end
      networks = ENV.fetch("LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS", "").split(",")
      raise Policy::Denied, "Configure scoped tester IPv4 CIDRs on the staging runner" if networks.empty?
      @test_networks = networks.map do |cidr|
        network = IPAddr.new(cidr)
        raise Policy::Denied, "Tester networks must be scoped IPv4 CIDRs" unless network.ipv4? && cidr.match?(/\A[0-9.]+\/[0-9]{1,2}\z/) && (8..32).cover?(network.prefix)
        "#{network}/#{network.prefix}"
      end
    end

    def dns_target!
      details = @request.metadata.fetch("staging_provisioning")
      zone, name = Gatekeeper::WebsiteDnsPublication.target_for!(hostname: @hostname)
      raise Policy::Denied, "The approved staging DNS zone changed" unless zone == details.fetch("zone")

      legacy_slug = details.fetch("vault")["dns"]
      if legacy_slug && ENV["GODADDY_VAULT_SLUG"] != legacy_slug
        raise Policy::Denied, "Use the approved DNS Vault reference for this staging request"
      end
      [ zone, name ]
    end

    def staging_dns
      zone, name = dns_target!
      [ Godaddy::DnsService.new(zone: zone), name ]
    end

    def delete_dns!(ipv4)
      dns, name = staging_dns
      matching = dns.records.select { |record| record["name"].to_s.downcase == name && record["type"] == "A" }
      return if matching.empty?

      receipt = @request.metadata["staging_dns_record"]
      record = matching.first
      record_id = record["recordId"].presence || record["id"]
      unless matching.one? && receipt && record_id.present? && receipt["record_id"].to_s == record_id.to_s &&
          receipt["zone"] == dns_target!.first && receipt["name"] == name &&
          receipt["ipv4"] == ipv4.to_s && record["data"] == ipv4.to_s
        raise Policy::Denied, "Staging DNS record ownership could not be verified"
      end

      dns.delete_record!(record_id)
    end
  end
end
