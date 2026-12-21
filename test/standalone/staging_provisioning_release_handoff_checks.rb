# frozen_string_literal: true

require_relative "staging_provisioning_dashboard_checks"
require "active_job"
require "bundler"

class ApplicationController < DymondDash::ApplicationController; end
class ApplicationJob < ActiveJob::Base; end
ApplicationJob.queue_adapter = :test

class ApplicationRecord
  def self.has_one_attached(*) = nil
end

ActiveRecord::ConnectionAdapters::SQLite3::TableDefinition.alias_method :jsonb, :json
require_relative "../../db/migrate/20261124210000_create_release_assurance"
CreateReleaseAssurance.new.migrate(:up)
require_relative "../../db/migrate/20261125143000_create_release_assurance_workflows"
CreateReleaseAssuranceWorkflows.new.migrate(:up)

%w[source policy readiness staging worker_handoff].each { |name| require_relative "../../app/services/release_assurance/#{name}" }
%w[candidate environment tester assignment run defect workflow].each { |name| require_relative "../../app/models/release_assurance/#{name}" }
%w[assembly_job deployment_job].each { |name| require_relative "../../app/jobs/release_assurance/#{name}" }
require_relative "../../app/controllers/dashboard/release_assurance_controller"
Dashboard::ReleaseAssuranceController.append_view_path File.expand_path("../../app/views", __dir__)

class StagingProvisioningDashboardChecks
  test "the Dashboard can queue candidate assembly without being the staging worker" do
    old_runner = ENV.delete("LIGHTEK_RELEASE_ASSURANCE_RUNNER")
    authenticate(@operator)
    get "/dashboard/release_assurance"
    post "/dashboard/release_assurance", params: { authenticity_token: csrf_token, name: "Standard fixture",
      profile: "standard", sources: "branch:fixture" }
    assert_response :see_other

    candidate = ReleaseAssurance::Candidate.find_by!(name: "Standard fixture")
    assert_equal @operator, candidate.operator
    assert_equal "queued", candidate.state
    job = ApplicationJob.queue_adapter.enqueued_jobs.sole
    assert_equal ReleaseAssurance::AssemblyJob, job.fetch(:job)
    assert_equal "release_assurance", job.fetch(:queue)
    candidate.update!(state: "assembled", source_sha: "b" * 40)
    get "/dashboard/release_assurance/#{candidate.id}"
    assert_response :success
    post "/dashboard/release_assurance/#{candidate.id}/publish", params: { authenticity_token: csrf_token,
      reviewed_revision: candidate.source_sha }
    assert_response :see_other
    assert_equal [ candidate.id, true ], ApplicationJob.queue_adapter.enqueued_jobs.last.fetch(:args)
  ensure
    ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = old_runner
    ApplicationJob.queue_adapter.enqueued_jobs.clear
    candidate&.destroy!
  end

  test "Release Assurance attaches the approved request and retains the approved cap and expiry" do
    old_runner = ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"]
    ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = "1"
    authenticate(@operator)
    get "/dashboard/infrastructure/provisioning/new"
    Gatekeeper::Compute::LinodeCatalogService.stub(:call, CATALOG) { submit_form("Prepare for approval") }
    follow_redirect!
    request = ProvisioningRequest.last
    submit_form("Approve")
    follow_redirect!
    assert_equal "approved", request.reload.approval_status
    approved_expiry = Time.iso8601(request.metadata.fetch("staging_provisioning").fetch("expires_at"))
    token = csrf_token
    link = css_select("a").find { |item| item.text == "Choose a release candidate" }
    assert link
    get link["href"]
    assert_response :success
    assert_includes response.body, "No published candidate is available"

    ENV.delete("LIGHTEK_RELEASE_ASSURANCE_RUNNER")
    publication_key = SecureRandom.uuid
    imported_sha = "a" * 40
    source = Object.new
    source.define_singleton_method(:verify_publication!) do |sha, ref|
      raise ReleaseAssurance::Source::Invalid unless sha == imported_sha && ref == "release-candidates/#{publication_key}"
    end
    ReleaseAssurance::Source.stub(:new, source) do
      post "/dashboard/release_assurance/import_msp", params: { authenticity_token: csrf_token,
        request_id: request.id, publication_ref: "release-candidates/#{publication_key}", reviewed_revision: imported_sha }
      assert_response :see_other
    end
    candidate = ReleaseAssurance::Candidate.find_by!(publication_key: publication_key)
    assert_equal @operator, candidate.operator
    assert_equal imported_sha, candidate.source_sha
    assert_empty candidate.runs
    path = "/dashboard/release_assurance/#{candidate.id}"
    get link["href"]
    assert_response :success
    candidate_link = css_select("a").find { |item| item.text == "Combined MSP" }
    assert candidate_link
    get candidate_link["href"]
    assert_response :success
    assert_select "input[name=request_id][value=?]", request.id.to_s
    assert_select "input[name=hostname][value=?]", HOSTNAME
    token = csrf_token
    fields = { authenticity_token: token, request_id: request.id, hostname: HOSTNAME, hours: 168 }
    post "#{path}/prepare", params: fields.merge(budget_cents: 2401)
    assert_response :see_other
    assert_empty candidate.environments
    post "#{path}/prepare", params: fields.merge(budget_cents: 2400)
    assert_response :see_other

    environment = candidate.environments.sole
    assert_equal request.id, environment.provisioning_request_id
    assert_equal approved_expiry, environment.expires_at
    assert_equal 2400, environment.budget_cents
    assert_equal "prepared", environment.state
    assert_equal [ "prepared", "approved", "attached to candidate #{candidate.id}" ], audit_actions(request.reload)
    assert_empty ApplicationJob.queue_adapter.enqueued_jobs

    staging = ReleaseAssurance::Staging.new(environment, @operator)
    assert_equal [ "lightekmcg.com", "batch-d-msp-r1.staging" ], staging.send(:dns_target!)
    ENV["GODADDY_DOMAINS"] = "lightekmcg.com,staging.lightekmcg.com"
    assert_raises(ReleaseAssurance::Policy::Denied) { staging.send(:dns_target!) }
    ENV["GODADDY_DOMAINS"] = "lightekmcg.com"

    forbid_execution do
      post "#{path}/deploy", params: { authenticity_token: token, environment_id: environment.id }
      assert_response :see_other
      assert_equal "approved", environment.reload.state
      job = ApplicationJob.queue_adapter.enqueued_jobs.sole
      assert_equal ReleaseAssurance::DeploymentJob, job.fetch(:job)
      assert_equal "release_assurance", job.fetch(:queue)
      assert_equal [ environment.id ], job.fetch(:args)
      assert_nil request.reload.gatekeeper_node_id
      assert_raises(ReleaseAssurance::Policy::Denied) { ReleaseAssurance::DeploymentJob.perform_now(environment.id) }
      assert_equal "approved", environment.reload.state
    end

    ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = "1"
    source.define_singleton_method(:checkout) do |sha, ref, &block|
      raise ReleaseAssurance::Source::Invalid unless sha == imported_sha && ref == "release-candidates/#{publication_key}"
      block.call(Dir.pwd)
    end
    staging.define_singleton_method(:preflight!) { }
    allocation = lambda do |request:, requested_by:, staging:|
      assert_equal environment.provisioning_request, request
      assert_equal @operator.email_address, requested_by
      staging.authorize_compute!(request)
      raise ReleaseAssurance::Policy::Denied, "Fixture stopped before cloud allocation"
    end
    ReleaseAssurance::Staging.stub(:new, staging) do
      ReleaseAssurance::Source.stub(:new, source) do
        Open3.stub(:capture3, [ "", "", Struct.new(:success?).new(true) ]) do
          LightekVault::Service.stub(:checkout!, ->(**) { { "owner_password" => +"fixture-owner-password" } }) do
            Gatekeeper::WebsiteDnsPublication.stub(:preflight!, true) do
              Gatekeeper::Compute::ProvisioningExecutionService.stub(:call, allocation) do
                ReleaseAssurance::DeploymentJob.perform_now(environment.id)
              end
            end
          end
        end
      end
    end
    assert_equal "failed", environment.reload.state
    assert_equal "Fixture stopped before cloud allocation", environment.failure
    assert_nil request.reload.gatekeeper_node_id
  ensure
    ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = old_runner
    ApplicationJob.queue_adapter.enqueued_jobs.clear
    ReleaseAssurance::Environment.where(candidate: candidate).delete_all if candidate
    candidate&.destroy!
  end

  test "environment approval binds a dedicated worker and preflights it before allocation" do
    authenticate(@operator)
    get "/dashboard/infrastructure/provisioning/new"
    Gatekeeper::Compute::LinodeCatalogService.stub(:call, CATALOG) { submit_form("Prepare for approval") }
    follow_redirect!
    request = ProvisioningRequest.last
    submit_form("Approve")
    candidate = ReleaseAssurance::Candidate.create!(name: "Worker fixture", profile: "msp", state: "published",
      operator: @operator, source_sha: "c" * 40, publication_key: SecureRandom.uuid)
    environment = ReleaseAssurance::Staging.prepare!(candidate: candidate, actor: @operator, request: request,
      hostname: HOSTNAME, budget_cents: 2400, hours: 24)
    node = GatekeeperNode.create!(name: "worker", status: "healthy", ip_address: "203.0.113.27",
      ssh_port: 22, ssh_user: "root", provider_resource_id: "1234", owner: @operator, metadata: {})
    old_worker = ENV["LIGHTEK_RELEASE_ASSURANCE_WORKER_NODE_ID"]
    old_networks = ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"]
    old_runner = ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"]
    ENV["LIGHTEK_RELEASE_ASSURANCE_WORKER_NODE_ID"] = node.id.to_s
    ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = "1"

    staging = ReleaseAssurance::Staging.new(environment, @operator)
    assert_raises(ReleaseAssurance::Policy::Denied) do
      node.update!(ip_address: "127.0.0.1")
      staging.approve!(enqueue: false)
    end
    assert_equal "prepared", environment.reload.state
    node.update!(ip_address: "203.0.113.27")
    staging.approve!(enqueue: false)
    assert_equal "approved", environment.reload.state
    assert_equal node.id, request.reload.metadata.fetch("release_assurance_worker").fetch("id")
    assert_equal node, staging.remote_worker.verify_node!
    node.update!(ssh_port: 2222)
    assert_raises(ReleaseAssurance::Policy::Denied) { staging.remote_worker.verify_node! }
    node.update!(ssh_port: 22)

    staging.define_singleton_method(:preflight!) { }
    worker = staging.remote_worker
    worker.define_singleton_method(:preflight!) { raise ReleaseAssurance::Policy::Denied, "Fixture worker preflight failed" }
    staging.stub(:remote_worker, worker) do
      forbid_execution { staging.deploy! }
    end
    assert_equal "failed", environment.reload.state
    assert_equal "Fixture worker preflight failed", environment.failure
    assert_nil request.reload.gatekeeper_node_id

    target = GatekeeperNode.create!(name: request.node_label, status: "healthy", ip_address: "203.0.113.28",
      ssh_port: 22, ssh_user: "root", provider_resource_id: "3210", owner: request.owner,
      compute_provider_id: request.compute_provider_id, metadata: {})
    allocation = GatekeeperOperation.create!(gatekeeper_node: node, capability: "provision_compute_node",
      status: "succeeded", result: { "gatekeeper_node_id" => target.id })
    failed = GatekeeperOperation.create!(gatekeeper_node: target, capability: "deploy_website",
      status: "failed", requested_by: @operator.email_address, parameters: { "domain" => HOSTNAME })
    zone, name = staging.send(:dns_target!)
    request.update!(gatekeeper_node: target, gatekeeper_operation: allocation, execution_status: "succeeded",
      metadata: request.metadata.merge("provider_resource_id" => target.provider_resource_id,
        "staging_dns_record" => { "zone" => zone, "name" => name, "record_id" => "123", "ipv4" => target.ip_address }))

    retry_staging = ReleaseAssurance::Staging.new(environment, @operator)
    assert_raises(ReleaseAssurance::Policy::Denied) do
      retry_staging.deploy!(retry_operation: failed, provider_resource_id: "999")
    end
    assert_equal "Fixture worker preflight failed", environment.reload.failure
    assert_equal "failed", environment.state

    dns = Struct.new(:records).new([ { "id" => "123", "type" => "A", "name" => name, "data" => target.ip_address } ])
    retry_staging.define_singleton_method(:staging_dns) { [ dns, name ] }
    worker.define_singleton_method(:preflight!) { true }
    deploy = lambda do |actor:, request:, domain:, staging:, existing_node_id:|
      assert_equal target.id, existing_node_id
      assert_equal @operator, actor
      assert_equal target, request.gatekeeper_node
      staging.authorize_deployment!(actor: actor, request: request, domain: domain)
      assert_raises(ReleaseAssurance::Policy::Denied) do
        dns.records.first["id"] = "changed"
        staging.publish_dns!(target)
      ensure
        dns.records.first["id"] = "123"
      end
      staging.publish_dns!(target)
      raise Gatekeeper::WebsiteDeployment::InstallFailed, "Fixture existing-node install failed"
    end
    Resolv.stub(:getaddresses, [ target.ip_address ]) do
      Gatekeeper::Compute::LinodeCatalogService.stub(:call, CATALOG) do
        Gatekeeper::WebsiteDeployment.stub(:provision_and_run!, deploy) do
          retry_staging.stub(:remote_worker, worker) do
            ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"] = "203.0.113.27/32"
            forbid_execution { retry_staging.deploy!(retry_operation: failed, provider_resource_id: "3210") }
          end
        end
      end
    end
    assert_equal "Fixture existing-node install failed", environment.reload.failure
    assert_equal target, request.reload.gatekeeper_node
    assert_equal allocation, request.gatekeeper_operation

    completed = GatekeeperOperation.create!(gatekeeper_node: target, capability: "deploy_website",
      status: "succeeded", requested_by: @operator.email_address, parameters: { "domain" => HOSTNAME },
      result: { "source_sha" => candidate.source_sha })
    environment.update!(state: "ready", deployment_operation: completed)
    successor = ReleaseAssurance::Candidate.create!(name: "Successor", profile: "msp", state: "published",
      operator: @operator, source_sha: "d" * 40, publication_key: SecureRandom.uuid)
    successor_staging = ReleaseAssurance::Staging.new(environment, @operator)
    successor_staging.define_singleton_method(:staging_dns) { [ dns, name ] }
    expires_at = environment.expires_at
    tester = ReleaseAssurance::Tester.create!(operator: @operator, name: "Synthetic tester", email: "tester@example.test",
      platform: "linux", device_profile: "Disposable fixture", consented_at: Time.current)
    assignment = environment.assignments.create!(tester: tester, scenario: "browser_staging",
      invite_digest: "f" * 64, expires_at: expires_at, redeemed_at: Time.current)
    assert_raises(ReleaseAssurance::Policy::Denied) do
      successor_staging.advance!(candidate: successor, previous_revision: candidate.source_sha, provider_resource_id: "3210")
    end
    assignment.update!(revoked_at: Time.current)
    assert_raises(ReleaseAssurance::Policy::Denied) do
      successor_staging.advance!(candidate: successor, previous_revision: candidate.source_sha, provider_resource_id: "3210")
    end
    assignment.update!(account_revoked_at: Time.current)
    Resolv.stub(:getaddresses, [ target.ip_address ]) do
      assert_raises(ReleaseAssurance::Policy::Denied) do
        successor_staging.advance!(candidate: successor, previous_revision: candidate.source_sha, provider_resource_id: "999")
      end
      forbid_execution do
        successor_staging.advance!(candidate: successor, previous_revision: candidate.source_sha, provider_resource_id: "3210")
      end
    end
    assert_nil candidate.active_staging_environment
    assert assignment.reload.account_revoked_at?
    assert_equal successor, environment.reload.candidate
    assert_equal expires_at, environment.expires_at
    assert_equal "approved", environment.state
    next_staging = ReleaseAssurance::Staging.new(environment, @operator)
    next_staging.define_singleton_method(:staging_dns) { [ dns, name ] }
    Resolv.stub(:getaddresses, [ target.ip_address ]) do
      Gatekeeper::Compute::LinodeCatalogService.stub(:call, CATALOG) do
        Gatekeeper::WebsiteDeployment.stub(:provision_and_run!, deploy) do
          next_staging.stub(:remote_worker, worker) { forbid_execution { next_staging.deploy! } }
        end
      end
    end
    assert_equal "Fixture existing-node install failed", environment.reload.failure
    assert_equal target, request.reload.gatekeeper_node

    verification = GatekeeperOperation.create!(gatekeeper_node: target, capability: "deploy_website",
      status: "failed", requested_by: @operator.email_address, parameters: { "domain" => HOSTNAME },
      error_class: "ReleaseAssurance::WorkerHandoff::Failure",
      error_message: "Website deployment failed at remote_installer (ReleaseAssurance::WorkerHandoff::Failure); worker step: verification; inspect the deployment terminal and retry the same node")
    environment.update!(failure: "Website deployment failed; worker step: verification; operation #{verification.id}")
    recovery = ReleaseAssurance::Candidate.create!(name: "Recovery", profile: "msp", state: "published",
      operator: @operator, source_sha: "e" * 40, publication_key: SecureRandom.uuid)
    Resolv.stub(:getaddresses, [ target.ip_address ]) do
      assert_raises(ReleaseAssurance::Policy::Denied) do
        next_staging.advance!(candidate: recovery, previous_revision: successor.source_sha,
          provider_resource_id: "3210", failed_operation: failed)
      end
      forbid_execution do
        next_staging.advance!(candidate: recovery, previous_revision: successor.source_sha,
          provider_resource_id: "3210", failed_operation: verification)
      end
    end
    assert_equal recovery, environment.reload.candidate
    assert_equal expires_at, environment.expires_at
    assert_equal "approved", environment.state
    assert_equal true, request.reload.metadata.fetch("staging_successor").fetch("failed_verification")
    recovery_staging = ReleaseAssurance::Staging.new(environment, @operator)
    recovery_staging.define_singleton_method(:staging_dns) { [ dns, name ] }
    Resolv.stub(:getaddresses, [ target.ip_address ]) do
      Gatekeeper::Compute::LinodeCatalogService.stub(:call, CATALOG) do
        Gatekeeper::WebsiteDeployment.stub(:provision_and_run!, deploy) do
          recovery_staging.stub(:remote_worker, worker) { forbid_execution { recovery_staging.deploy! } }
        end
      end
    end
    assert_equal "Fixture existing-node install failed", environment.reload.failure
    assert_equal target, request.reload.gatekeeper_node
  ensure
    ENV["LIGHTEK_RELEASE_ASSURANCE_WORKER_NODE_ID"] = old_worker
    ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"] = old_networks
    ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = old_runner
    assignment&.destroy!
    tester&.destroy!
    environment&.destroy!
    recovery&.destroy!
    verification&.destroy!
    completed&.destroy!
    successor&.destroy!
    failed&.destroy!
    allocation&.destroy!
    target&.destroy!
    candidate&.destroy!
    node&.destroy!
    request&.destroy!
  end

  test "staging publication refuses an existing record and records the created record ID" do
    dns = Object.new
    def dns.records = []
    def dns.create_record!(attributes) = attributes.merge("recordId" => "dns-42")
    target = [ "lightekmcg.com", "batch-d-msp-r1.staging" ]
    args = { hostname: HOSTNAME, ipv4: "8.8.4.4", replace: false, expected_target: target }

    Godaddy::DnsService.stub(:new, dns) do
      Resolv.stub(:getaddresses, [ "8.8.4.4" ]) do
        result = Gatekeeper::WebsiteDnsPublication.call!(**args) do |receipt|
          assert_equal({ "zone" => target.first, "name" => target.last, "record_id" => "dns-42", "ipv4" => "8.8.4.4" }, receipt)
        end
        assert result.fetch("verified")
      end
      dns.stub(:records, [ { "name" => target.last, "type" => "CNAME" } ]) do
        assert_raises(Gatekeeper::WebsiteDnsPublication::Conflict) do
          Gatekeeper::WebsiteDnsPublication.call!(**args) { flunk "unexpected DNS write" }
        end
      end
      assert_raises(Gatekeeper::WebsiteDnsPublication::Conflict) do
        Gatekeeper::WebsiteDnsPublication.call!(**args.merge(expected_target: [ "example.com", target.last ]))
      end
    end
  end
end
