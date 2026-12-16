#!/usr/bin/env bash
set -euo pipefail

[[ $EUID == 0 && ( $# == 8 || $# == 9 ) ]] || {
  echo 'Usage: advance-staging.sh TOOLS_SHA OLD_SHA NEW_SHA RELEASE_UUID REQUEST_ID ENVIRONMENT_ID ACTOR_ID PROVIDER_ID [FAILED_VERIFICATION_ID]' >&2
  exit 1
}
for sha in "$1" "$2" "$3"; do [[ $sha =~ ^[a-f0-9]{40}$ ]]; done
[[ $4 =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]
for id in "${@:5}"; do [[ $id =~ ^[1-9][0-9]*$ ]]; done

tools_sha=$1
repo=https://github.com/Mrlightek/lightekmcg-site.git
production=/var/www/lightekmcg-site
ruby=/home/lightek/.rbenv/versions/3.3.6/bin
checkout="/var/tmp/lightek-advance-${tools_sha:0:12}"
install -d -m 0750 -o lightek -g lightek "$checkout"
runuser -u lightek -- git -C "$checkout" init -q
runuser -u lightek -- git -C "$checkout" fetch -q --no-tags --depth 1 "$repo" "$tools_sha"
runuser -u lightek -- git -C "$checkout" checkout -q --detach "$tools_sha"
[[ $(runuser -u lightek -- git -C "$checkout" rev-parse HEAD) == "$tools_sha" ]]
cmp -s "$checkout/Gemfile.lock" "$production/Gemfile.lock" ||
  { echo 'Recovery checkout dependencies differ from the installed bundle.' >&2; exit 1; }

systemd-run --pipe --wait --collect \
  -p User=lightek -p Group=lightek -p Nice=10 \
  -p WorkingDirectory="$production" \
  -p EnvironmentFile=/etc/lightek/lightekmcg-site.env \
  -E RAILS_ENV=production -E "BUNDLE_GEMFILE=$checkout/Gemfile" \
  -E "PATH=$ruby:/usr/local/bin:/usr/bin:/bin" \
  -E "STAGING_ADVANCE_ARGS=$*" \
  "$ruby/bundle" exec ruby -r dotenv/load "$checkout/bin/rails" runner - <<'RUBY'
require "net/ssh"
require "shellwords"

tools_sha, previous_revision, revision, publication_key, request_id, environment_id, actor_id, provider_id, failed_operation_id =
  ENV.fetch("STAGING_ADVANCE_ARGS").split
actor = User.find(actor_id)
environment = ReleaseAssurance::Environment.find(environment_id)
previous = environment.candidate
ReleaseAssurance::Policy.authorize!(actor, previous)
unless environment.provisioning_request_id.to_s == request_id && environment.expires_at.future? &&
    (previous.source_sha == previous_revision ||
      (previous.source_sha == revision && previous.publication_key == publication_key))
  abort "The staging request no longer matches the reviewed revisions"
end
request = environment.provisioning_request
abort "The staging provider allocation changed" unless request.gatekeeper_node&.provider_resource_id.to_s == provider_id
worker = ReleaseAssurance::WorkerHandoff.for(environment)&.verify_node! ||
  abort("The approved isolated worker is missing")
reference = "release-candidates/#{publication_key}"
ReleaseAssurance::Source.new.verify_publication!(revision, reference)

setup = <<~WORKER
  set -euo pipefail
  export PATH=/home/lightek/.rbenv/versions/3.3.6/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
  cd /opt/lightek-release-worker
  runuser -u lightek -- git fetch -q --no-tags --depth 1 https://github.com/Mrlightek/lightekmcg-site.git #{tools_sha}
  runuser -u lightek -- git checkout -q --detach #{tools_sha}
  test "$(runuser -u lightek -- git rev-parse HEAD)" = #{tools_sha}
  runuser -u lightek -- bundle _2.6.3_ check
WORKER

credential = LightekVault::Service.checkout!(slug: worker.metadata.fetch("node_credential_secret_slug"),
  consumer: Gatekeeper::WebsiteDeployment::CONSUMER, purpose: "node_bootstrap", requested_by: actor.email_address)
begin
  Net::SSH.start(worker.ip_address, worker.ssh_user, port: worker.ssh_port,
    password: credential.fetch("root_password"), verify_host_key: :always, non_interactive: true, timeout: 15) do |ssh|
    status = {}
    command = "timeout --kill-after=5s 180s /bin/bash -c #{Shellwords.escape(setup)} 2>&1"
    ssh.exec!(command, status: status) { |_channel, _stream, data| $stdout.write(data) }
    abort "The isolated worker could not load the reviewed recovery tools" unless status[:exit_code] == 0
  end
ensure
  credential.each_value { |value| value.clear if value.is_a?(String) && !value.frozen? }
end

ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"] = "#{worker.ip_address}/32" if ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"].to_s.empty?
ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = "1"
candidate = ReleaseAssurance::Candidate.find_or_create_by!(publication_key: publication_key) do |record|
  record.assign_attributes(name: "Lightek MSP production candidate", operator: actor, profile: previous.profile,
    state: "published", selectors: previous.selectors, sources: previous.sources, source_sha: revision)
end
ReleaseAssurance::Policy.authorize!(actor, candidate)
abort "The published candidate binding changed" unless
  candidate.state == "published" && candidate.source_sha == revision && candidate.profile == previous.profile

if previous != candidate
  failed_operation = GatekeeperOperation.find(failed_operation_id) if failed_operation_id
  # Revocation must reach the old revision before the target is rebound.
  if environment.active?
    environment.assignments.pending_access_cleanup.where.not(revoked_at: nil).find_each do |assignment|
      ReleaseAssurance::RevokeAccountJob.perform_now(assignment.id)
    end
  end
  ReleaseAssurance::Staging.new(environment, actor).advance!(candidate: candidate,
    previous_revision: previous_revision, provider_resource_id: provider_id, failed_operation: failed_operation)
end

ARGV.replace([request_id, environment_id, actor_id, worker.id.to_s, revision])
load Rails.root.join("script/lightek/release_assurance_handoff.rb")
decision = ReleaseAssurance::Readiness.new(candidate.reload).evaluation
puts "Gatekeeper candidate ##{candidate.id} for #{revision}"
decision.fetch(:blockers).each { |blocker| puts "Promotion blocker: #{blocker}" }
RUBY
