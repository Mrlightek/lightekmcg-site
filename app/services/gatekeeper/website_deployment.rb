# frozen_string_literal: true
require "json"
require "open3"
require "tmpdir"
require "shellwords"
require "fileutils"
require "socket"
require "digest"
require "ipaddr"

module Gatekeeper
  # Uses existing node/request records, Vault policy and operation receipts.
  class WebsiteDeployment
    extend WebsiteOwnerAccess
    CONSUMER = name.freeze
    class Invalid < StandardError; end
    class InstallFailed < Invalid; end

    def self.authorize!(actor)
      raise Invalid, "A super_admin operator is required" unless actor&.persisted? && actor.role == "super_admin"
    end

    def self.configuration(owner:, domain:, site_name:, headline:, description:, certificate_email:,
                           credential_slug:, internal: false, owner_email: nil)
      raise Invalid, "Owner must be a persisted User" unless owner.is_a?(User) && owner.persisted?
      
      host = begin
        LightekSettings::SiteDomain.public_hostname!(domain)
      rescue LightekSettings::SiteDomain::Invalid => error
        raise Invalid, error.message
      end

      values = {
        "domain" => host, 
        "owner_id" => owner.id, 
        "site_name" => site_name.to_s,
        "headline" => headline.to_s, 
        "description" => description.to_s,
        "email" => certificate_email.to_s, 
        "credential_slug" => credential_slug.to_s,
        "owner_role" => internal ? "super_admin" : "admin"
      }

      raise Invalid, "Internal ownership requires a super_admin account" if internal && owner.role != "super_admin"
      if owner_email.present?
        email = owner_email.to_s.downcase.strip
        raise Invalid, "An owner email alias is supported only for internal deployments" unless internal || email == owner.email_address
        raise Invalid, "Invalid owner email" unless email.match?(/\A[^\s@]+@[^\s@]+\.[^\s@]+\z/)
        values["owner_email"] = email
      end
      raise Invalid, "Deployment values cannot be blank" if values.values.any? { |v| v.to_s.strip.empty? }
      raise Invalid, "Invalid certificate email" unless values["email"].match?(/\A[^\s@]+@[^\s@]+\.[^\s@]+\z/)
      raise Invalid, "Content exceeds maximum length" if %w[site_name headline description].any? { |key| values[key].size > 3000 }
      if owner.account_branding_profile
        values["branding"] = owner.account_branding_profile.attributes.slice("brand_name", "logo_url", "support_email", "accent_color")
      end
      values
    end

    def self.register!(actor:, record:, config:)
      authorize!(actor)
      config = config.to_h.with_indifferent_access
      raise Invalid, "Unsupported deployment record" unless record.is_a?(GatekeeperNode) || record.is_a?(ProvisioningRequest)
      owner = User.find(config.fetch("owner_id"))
      if record.is_a?(ProvisioningRequest) && record.owner != owner
        raise Invalid, "Request owner differs from deployment owner"
      end
      record.with_lock do
        entries = record.metadata.to_h.fetch("website_deployments", {}).deep_dup
        previous = entries[config.fetch("domain")]
        raise Invalid, "Hostname already belongs to another owner" if previous && previous["owner_id"] != owner.id
        entries[config.fetch("domain")] = config
        record.update!(metadata: record.metadata.to_h.merge("website_deployments" => entries))
      end
      config.except("credential_slug")
    end

    def self.preview(actor:, record:, domain:)
      authorize!(actor)
      raw_config = record.metadata.to_h.fetch("website_deployments", {}).fetch(domain) {
        raise Invalid, "No deployment configuration is registered for this hostname"
      }
      config = raw_config.to_h.with_indifferent_access.deep_dup
      owner = User.find(config.fetch("owner_id"))
      raise Invalid, "Internal owner is no longer super_admin" if config["owner_role"] == "super_admin" && owner.role != "super_admin"
      config.merge("owner_email" => config.fetch("owner_email", owner.email_address),
        "target" => record.is_a?(GatekeeperNode) ? "existing_node" : "new_instance",
        "node_id" => record.is_a?(GatekeeperNode) ? record.id : record.gatekeeper_node_id,
        "request_id" => record.is_a?(ProvisioningRequest) ? record.id : nil)
    end

    def self.run!(actor:, node:, domain:, staging: nil, external_dns: false)
      authorize!(actor)
      Hosting::Dns.verify_external!(domain: domain, ip_address: node.ip_address) if external_dns
      new(actor:, node:, domain:, staging:, external_dns:).run!
    end

    def self.provision_and_run!(actor:, request:, domain:, staging: nil, external_dns: false, existing_node_id: nil)
      if request.metadata.to_h["release_assurance_staging"]
        raise Invalid, "Use Release Assurance for this dedicated staging request" unless staging
        staging.authorize_deployment!(actor:, request:, domain:)
      end
      config = preview(actor:, record: request, domain:)
      raise Invalid, "Request owner differs from deployment owner" unless request.owner == User.find(config.fetch("owner_id"))
      if request.gatekeeper_node_id.nil?
        raise Invalid, "Request is not approved and ready; no instance was created" unless request.executable?
        credential = nil
        begin
          credential = LightekVault::Service.checkout!(slug: config.fetch("credential_slug"),
            consumer: CONSUMER, purpose: "website_deploy", requested_by: actor.email_address)
          raise Invalid, "Owner credential must have at least 8 characters" unless credential["owner_password"].is_a?(String) && credential["owner_password"].size >= 8
          Gatekeeper::WebsiteDnsPublication.preflight!(hostname: domain) unless external_dns && !staging
        ensure
          credential&.each_value { |v| v.clear if v.is_a?(String) && !v.frozen? }
        end
      end
      node = request.reload.gatekeeper_node
      if existing_node_id && node&.id != existing_node_id
        raise Invalid, "Existing staging node binding changed; allocation was not attempted"
      end
      if node.nil?
        raise Invalid, "Request is not approved and ready; no instance was created" unless request.executable?
        arguments = { request: request, requested_by: actor.email_address }
        arguments[:staging] = staging if staging
        node = Gatekeeper::Compute::ProvisioningExecutionService.call(**arguments)
      end
      begin
        Gatekeeper::Compute::NodeVerificationService.call(request:, requested_by: actor.email_address)
      rescue StandardError => e
        raise Invalid, "Provider node verification failed; reconcile the allocation before retrying (#{e.class})"
      end
      register!(actor:, record: node, config: config.slice("domain", "owner_id", "owner_email", "site_name", "headline", "description", "email", "credential_slug", "owner_role", "reservation_experience", "reservation_federation", "branding", "demo_content", "managed_package", "pwa_member", "pwa_pool"))
      deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 600
      loop do
        result = Gatekeeper::Compute::NodeVerificationService.call(request:, requested_by: actor.email_address)
        status = result[:provider_status].to_s
        break if status == "running"
        raise Invalid, "Linode entered terminal status #{status}; clean installation cannot continue" if %w[deleted deleting failed error].include?(status)
        remaining = (deadline - Process.clock_gettime(Process::CLOCK_MONOTONIC)).ceil
        raise Invalid, "Linode did not reach running within 600 seconds (last status: #{status})" if remaining <= 0
        puts "Waiting for Linode #{node.provider_resource_id}: status=#{status}, timeout_in=#{remaining}s"
        $stdout.flush
        sleep [10, remaining].min
      end
      if staging
        staging.publish_dns!(node.reload)
        run!(actor:, node:, domain:, staging:)
      elsif external_dns
        run!(actor:, node: node.reload, domain:, external_dns: true)
      else
        Gatekeeper::WebsiteDnsPublication.call!(hostname: domain, ipv4: node.reload.ip_address)
        run!(actor:, node:, domain:)
      end
    end

    def initialize(actor:, node:, domain:, staging: nil, external_dns: false)
      @actor, @node, @domain, @staging = actor, node, domain, staging
      @external_dns = external_dns && !staging
    end

    def run!
      if !@staging && ProvisioningRequest.where(gatekeeper_node: @node).where("metadata ->> 'release_assurance_staging' = 'true'").exists?
        raise Invalid, "Use Release Assurance for this dedicated staging node"
      end
      config = self.class.preview(actor: @actor, record: @node, domain: @domain)
      raise Invalid, "Only remote root SSH targets are supported by this installation path" if !@node.local? && @node.ssh_user != "root"
      lock_root = Rails.root.join("tmp/lightek_deploy_locks")
      FileUtils.mkdir_p(lock_root, mode: 0o700)
      File.open(lock_root.join("node-#{@node.id}.lock"), File::RDWR | File::CREAT, 0o600) do |lock|
        raise Invalid, "A deployment is already running for this node" unless lock.flock(File::LOCK_EX | File::LOCK_NB)
        execute(config)
      end
    end

    def execute(config)
      execute_remote(config)
    end

    def execute_remote(config)
      @installer_failure = nil
      peer_secrets = nil
      operation = GatekeeperOperation.create!(gatekeeper_node: @node,
        capability: "deploy_website", requested_by: @actor.email_address,
        parameters: {domain: @domain, owner_id: config.fetch("owner_id"), owner_role: config.fetch("owner_role")},
        status: "running", started_at: Time.current)
      @deployment_stage = "vault_checkout"
      secrets = LightekVault::Service.checkout!(slug: config.fetch("credential_slug"),
        consumer: CONSUMER, purpose: "website_deploy", requested_by: @actor.email_address,
        gatekeeper_operation_id: operation.id)
      password = secrets.fetch("owner_password")
      raise Invalid, "Owner credential must have at least 8 characters" unless password.is_a?(String) && password.size >= 8
      root_secret = nil
      unless secrets["ssh_password"].present? || secrets["ssh_private_key"].present? || @node.ssh_key_path.present?
        slug = @node.metadata.to_h.fetch("node_credential_secret_slug") { raise Invalid, "No SSH credential is configured" }
        root_secret = LightekVault::Service.checkout!(slug:, consumer: CONSUMER, purpose: "node_bootstrap",
          requested_by: @actor.email_address, gatekeeper_operation_id: operation.id)
      end
      ssh_password = secrets["ssh_password"] || root_secret&.fetch("root_password")
      @deployment_stage = "ssh_port_wait"
      deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 180
      loop do
        begin
          Socket.tcp(@node.ip_address, @node.ssh_port, connect_timeout: 5) { |socket| socket.close }
          break
        rescue SystemCallError, IOError, SocketError
          raise Invalid, "SSH is not ready; retry will use the same node" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
          puts "Waiting for SSH on Gatekeeper node #{@node.id}..."
          sleep 5
        end
      end
      require "net/ssh"
      receipt = nil
      Dir.mktmpdir("lightek-deploy-") do |dir|
        File.chmod(0o700, dir)
        key = File.join(dir, "deployment-key")
        _, _, generated = Open3.capture3("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", key)
        raise Invalid, "Could not generate temporary deployment SSH key" unless generated.success?
        public_key = File.read(key + ".pub").strip
        options = {port: @node.ssh_port, non_interactive: true, verify_host_key: :accept_new,
          timeout: 20, keepalive: true, keepalive_interval: 30}
        options[:password] = ssh_password if ssh_password.present?
        options[:key_data] = [secrets["ssh_private_key"]] if secrets["ssh_private_key"].present?
        options[:keys] = [@node.ssh_key_path] if @node.ssh_key_path.present?
        options[:auth_methods] = %w[publickey password keyboard-interactive]
        worker = @staging&.remote_worker
        @deployment_stage = "ssh_authentication"
        Net::SSH.start(@node.ip_address, @node.ssh_user, **options) do |ssh|
          installed = false
          begin
            entry = public_key
            if worker
              worker_ip = IPAddr.new(worker.verify_node!.ip_address.to_s)
              raise Invalid, "Isolated worker requires an IPv4 address" unless worker_ip.ipv4?
              @deployment_stage = "staging_worker_firewall"
              allow_staging_worker_ssh!(ssh, worker_ip)
              expires = [@staging.expires_at, Time.now + 3600].min.utc.strftime("%Y%m%d%H%M%SZ")
              # The existing native installer invokes SSH with -tt.
              entry = %(restrict,pty,from="#{worker_ip}",expiry-time="#{expires}" #{public_key})
            end
            @deployment_stage = "ssh_authentication"
            command = "umask 077; install -d -m 0700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && printf '%s\\n' #{Shellwords.escape(entry)} >> ~/.ssh/authorized_keys"
            status = {}
            ssh.exec!(command, status: status) { |_channel, _stream, _data| }
            raise Invalid, "Could not authorize the temporary deployment key" unless status[:exit_code] == 0
            installed = true
            input = config.slice("domain", "site_name", "headline", "description", "email", "owner_role", "owner_email", "reservation_experience", "reservation_federation", "branding", "demo_content", "managed_package", "pwa_member", "pwa_pool")
            if config['reservation_federation']
              peer_secrets = LightekVault::Service.checkout!(slug: config['reservation_federation'].fetch('credential_slug'),
                consumer: CONSUMER, purpose: 'reservation_federation', requested_by: @actor.email_address,
                gatekeeper_operation_id: operation.id)
              input['reservation_federation'] = config['reservation_federation'].merge('token' => peer_secrets.fetch('token'))
            end
            input['demo_content_digest'] = LightekAgency::DemoContent.digest(input['demo_content']) if input['demo_content']
            input.merge!("owner_password" => password, "ssh" => "root@#{@node.ip_address}",
              "port" => @node.ssh_port, "public_ip" => @node.ip_address, "ssh_key_path" => key, "external_dns" => @external_dns)
            @deployment_stage = "remote_installer"
            receipt = if worker
              host_key = ssh.exec!("cut -d ' ' -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub").to_s.strip
              raise Invalid, "SSH host key for staging is unavailable" unless host_key.match?(/\Assh-ed25519 [A-Za-z0-9+\/=]+\z/)

              result = worker.deploy!(staging_packager_input(input), target_host_key: host_key)
              validate_worker_receipt!(result, config)
            else
              run_packager(input)
            end
            if @staging
              raise Invalid, "Incorrect staging revision" unless receipt["source_sha"] == @staging.source_sha

              @deployment_stage = "staging_host_services"
              @staging.configure_host!(ssh)
            end
          ensure
            if installed
              cleanup = "from pathlib import Path; p=Path.home()/'.ssh/authorized_keys'; lines=p.read_text().splitlines(); p.write_text(''.join(s+'\\n' for s in lines if not s.strip().endswith(#{public_key.inspect})))"
              begin
                ssh.exec!("python3 -c #{Shellwords.escape(cleanup)}")
              rescue StandardError
                Rails.logger.warn("[Lightek deployment] temporary SSH key cleanup needs attention for node #{@node.id}")
              end
            end
          end
        end
      end
      @deployment_stage = "receipt_persistence"
      operation.update!(status: "succeeded", exit_status: 0, completed_at: Time.current, result: receipt)
      @node.with_lock do
        metadata=@node.metadata.to_h.deep_dup
        metadata["website_deployment"]=receipt
        metadata["website_deployment_receipts"] ||= {}
        metadata["website_deployment_receipts"][@domain] = receipt
        if receipt["fleet_config"]
          metadata["website_deployments"]||={}
          metadata["website_deployments"][@domain]=config.merge("deployment_adapter"=>"native_rails","fleet_config"=>receipt["fleet_config"])
        end
        @node.update!(metadata:metadata,status:"healthy")
      end
      Gatekeeper::Fleet::Inventory.sync_node!(@node)
      {operation_id: operation.id, url: receipt.fetch("url"), verified: true}
    rescue StandardError => error
      worker_phase = if defined?(ReleaseAssurance::WorkerHandoff::Failure) && error.is_a?(ReleaseAssurance::WorkerHandoff::Failure)
        "; worker step: #{error.phase}"
      else
        ""
      end
      if operation
        stage = @deployment_stage || "initialization"
        Rails.logger.error("[Lightek deployment] operation=#{operation.id} stage=#{stage} exception=#{error.class.name}#{installer_failure_summary}#{worker_phase}")
        safe_error = Invalid.new("Website deployment failed at #{stage} (#{error.class.name})#{installer_failure_summary}#{worker_phase}; inspect the deployment terminal and retry the same node")
        operation.update!(status: "failed", exit_status: 1, completed_at: Time.current,
          error_class: error.class.name, error_message: safe_error.message)
        begin
          articles = Gatekeeper::KnowledgeService.find_for_failure(operation:, error: safe_error)
          ticket = Gatekeeper::SupportTicketService.open_for_failure!(operation:, error: safe_error, knowledge_articles: articles)
          operation.update!(result: {support_ticket_id: ticket.id, support_ticket_number: ticket.number})
        rescue StandardError => ticket_error
          Rails.logger.warn("[Lightek deployment] ticket creation failed: #{ticket_error.class.name}")
        end
      end
      raise InstallFailed, "Website deployment failed at #{@deployment_stage || 'initialization'} (#{error.class.name})#{worker_phase}; operation #{operation&.id || 'not created'}"
    ensure
      [secrets, root_secret, peer_secrets].compact.each { |payload| payload.each_value { |v| v.clear if v.is_a?(String) && !v.frozen? } }
    end

    private def allow_staging_worker_ssh!(ssh, worker_ip)
      port = Integer(@node.ssh_port)
      raise Invalid, "Invalid staging worker SSH endpoint" unless worker_ip.ipv4? && (1..65_535).cover?(port)

      command = <<~SH
        set -eu
        set -- $SSH_CONNECTION
        test "$#" -eq 4 && test "$4" = #{port} || exit 1
        command -v ufw >/dev/null 2>&1 || exit 0
        state=$(LC_ALL=C ufw status)
        case "$state" in
          'Status: inactive'*) exit 0 ;;
          'Status: active'*) exec ufw allow from #{worker_ip}/32 to any port #{port} proto tcp ;;
          *) exit 1 ;;
        esac
      SH
      status = {}
      ssh.exec!(command, status: status) { |_channel, _stream, _data| }
      raise Invalid, "Could not allow the verified worker through the staging SSH firewall" unless status[:exit_code] == 0
    end

    def installer_failure_summary
      return '' unless @installer_failure
      " [installer #{@installer_failure[:scope]} line #{@installer_failure[:line]} exit #{@installer_failure[:exit]}]"
    end

    def staging_packager_input(config)
      config.merge("staging" => true, "staging_beta_key" => @staging.beta_key,
        "sidebar_sections" => DymondDash::NavSection.order(:position).map { |section| section.attributes.slice("slug", "label", "position") })
    end

    def validate_worker_receipt!(receipt, config)
      raise Invalid, "Isolated worker returned an incomplete staging receipt" unless
        WebsiteReadiness.verified?(receipt, domain: @domain, owner_email: config["owner_email"]) &&
        receipt["source_sha"] == @staging.source_sha && receipt["adapter"] == "native_rails"

      root = "/opt/lightek-sites/#{@domain}"
      key = Digest::SHA256.hexdigest(@domain)
      expected = {"app_root" => "#{root}/current", "app_user" => "lightek", "env_file" => "#{root}/.env",
        "ruby_bin" => "/home/lightek/.rbenv/versions/3.3.6/bin", "health_url" => "https://#{@domain}/__lightek/website-health",
        "revision_url" => "https://#{@domain}/__lightek/release", "worker_mode" => "systemd",
        "worker_service" => "lightek-#{key[0, 12]}-sidekiq", "compose_project" => "lt_#{key[0, 16]}",
        "compose_file" => "#{root}/dependencies.yml", "db_service" => "db"}
      raise Invalid, "Isolated worker returned unexpected staging runtime settings" unless receipt["fleet_config"] == expected

      receipt.slice("package_sha256", "url", "release", "source_sha", "adapter", "fleet_config",
        "public_https_verified", "owner_login_verified", "health", "verified_at")
    end

    def run_packager(config)
      @installer_failure = nil
      receipt_path = nil
      passed = false
      root = Pathname.new(@staging&.source_root || Rails.root)
      config = staging_packager_input(config) if @staging
      env = @staging ? Bundler.unbundled_env.merge("BUNDLE_GEMFILE" => root.join("Gemfile").to_s) : {}
      # Unset inherited Bundler variables as well as adding the clean environment.
      env = ENV.keys.index_with { nil }.merge(env) if @staging
      Open3.popen2e(env.merge("RAILS_ENV" => Rails.env.to_s), "bash", Rails.root.join("script/lightek/website_deploy.sh").to_s, "--config-stdin", chdir: root.to_s) do |stdin, output, thread|
        stdin.write(JSON.generate(config)); stdin.close
        output.each_line do |line|
          # Config/passwords are sent on stdin, never interpolated into commands.
          $stdout.print(line) unless @staging
          # Keep only protocol fields, never a command, raw stderr or secret.
          marker = line.match(/LIGHTEK_INSTALLER_FAILURE scope=(native|bootstrap|starter) line=([1-9][0-9]{0,6}) exit=([1-9][0-9]{0,2})(?:\r?\n|\z)/)
          if marker && marker[3].to_i <= 255
            @installer_failure ||= {scope: marker[1], line: marker[2].to_i, exit: marker[3].to_i}
          end
          passed = true if line.strip == "WEBSITE_DEPLOYMENT_PASS=https://#{@domain}"
          receipt_path = line.delete_prefix("Receipt: ").strip if line.start_with?("Receipt: ")
        end
        raise Invalid, "Packager did not pass acceptance#{installer_failure_summary}" unless thread.value.success? && passed && receipt_path
      end
      path = Pathname.new(receipt_path).realpath
      expected = root.join("tmp/website_deploy").realpath
      raise Invalid, "Invalid deployment receipt path" unless path.parent == expected
      receipt = JSON.parse(path.read)
      raise Invalid, "Acceptance receipt is incomplete" unless receipt["url"] == "https://#{@domain}" &&
        Gatekeeper::WebsiteReadiness.verified?(receipt, domain: @domain, owner_email: config["owner_email"])
      receipt
    end
  end
end
