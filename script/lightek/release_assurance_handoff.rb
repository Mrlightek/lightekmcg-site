# frozen_string_literal: true

# Run from a reviewed Gatekeeper checkout as a foreground operator job.

request_id, environment_id, actor_id, worker_id, source_sha, failed_id, provider_id, *extra = ARGV.reject { |arg| arg == "--" }
valid_id = /\A[1-9][0-9]*\z/
abort "Usage: bin/rails runner script/lightek/release_assurance_handoff.rb -- REQUEST_ID ENVIRONMENT_ID ACTOR_ID WORKER_NODE_ID SOURCE_SHA [FAILED_INSTALL_ID EXISTING_PROVIDER_ID]" unless
  extra.empty? && [ request_id, environment_id, actor_id, worker_id ].all? { |id| valid_id.match?(id.to_s) } &&
  ReleaseAssurance::Source::SHA.match?(source_sha.to_s) &&
  ((!failed_id && !provider_id) || [ failed_id, provider_id ].all? { |id| valid_id.match?(id.to_s) })

ReleaseAssurance::Policy.runner!
actor = User.find(actor_id)
environment = ReleaseAssurance::Environment.find(environment_id)
candidate = environment.candidate
ReleaseAssurance::Policy.authorize!(actor, candidate)
abort "The environment, request, or release revision does not match" unless
  environment.provisioning_request_id.to_s == request_id && candidate.source_sha == source_sha &&
  candidate.state == "published"

ENV["LIGHTEK_RELEASE_ASSURANCE_WORKER_NODE_ID"] = worker_id
staging = ReleaseAssurance::Staging.new(environment, actor)
if failed_id && environment.state != "failed"
  abort "Retry requires a failed staging environment"
elsif environment.state == "prepared"
  staging.approve!(enqueue: false)
elsif failed_id || %w[approved ready].include?(environment.state)
  binding = environment.provisioning_request.metadata.to_h["release_assurance_worker"]
  abort "Environment was not approved for this isolated worker" unless binding &&
    binding["environment_id"] == environment.id && binding["id"].to_s == worker_id
else
  abort "Staging is #{environment.state}. Reconcile it in Gatekeeper before retrying."
end

# Keep the operator run independent of whether the web host is already
# consuming the Release Assurance queue. Existing job claims protect replays.
ReleaseAssurance::AcceptanceStepJob.queue_adapter = :inline
already_ready = environment.state == "ready"
if failed_id
  staging.deploy!(retry_operation: GatekeeperOperation.find(failed_id), provider_resource_id: provider_id)
elsif !already_ready
  staging.deploy!
end
abort("Staging #{environment.reload.state}: #{environment.failure}") unless environment.active?

workflow = if already_ready
  ReleaseAssurance::AcceptanceWorkflow.start!(candidate, actor)
else
  candidate.workflows.where(environment: environment, source_sha: source_sha).order(id: :desc).first!
end
puts "Staging ready for #{source_sha} at https://#{environment.hostname} (acceptance workflow ##{workflow.id})"
