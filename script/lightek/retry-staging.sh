#!/usr/bin/env bash
set -euo pipefail

[[ $EUID == 0 && $# == 8 ]] || {
  echo 'Usage: retry-staging.sh TOOLS_SHA CANDIDATE_SHA REQUEST_ID ENVIRONMENT_ID ACTOR_ID WORKER_ID FAILED_INSTALL_ID PROVIDER_ID' >&2
  exit 1
}
for sha in "$1" "$2"; do [[ $sha =~ ^[a-f0-9]{40}$ ]]; done
for id in "${@:3}"; do [[ $id =~ ^[1-9][0-9]*$ ]]; done

tools_sha=$1
repo=https://github.com/Mrlightek/lightekmcg-site.git
production=/var/www/lightekmcg-site
ruby=/home/lightek/.rbenv/versions/3.3.6/bin
checkout="/var/tmp/lightek-retry-${tools_sha:0:12}"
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
  -E "STAGING_RETRY_ARGS=$*" \
  "$ruby/bundle" exec ruby -r dotenv/load "$checkout/bin/rails" runner - <<'RUBY'
require "net/ssh"
require "shellwords"

tools_sha, revision, request_id, environment_id, actor_id, worker_id, failure_id, provider_id =
  ENV.fetch("STAGING_RETRY_ARGS").split
environment = ReleaseAssurance::Environment.find(environment_id)
actor = User.find(actor_id)
candidate = environment.candidate
ReleaseAssurance::Policy.authorize!(actor, candidate)
unless candidate.source_sha == revision && environment.provisioning_request_id.to_s == request_id &&
    environment.state == "failed" && environment.expires_at.future?
  abort "The approved failed staging environment no longer matches this retry"
end

request = environment.provisioning_request
target = request.gatekeeper_node
failure = GatekeeperOperation.find(failure_id)
unless target && target.provider_resource_id.to_s == provider_id && failure.gatekeeper_node_id == target.id &&
    failure.capability == "deploy_website" && failure.status == "failed" && request.approval_status == "approved" &&
    request.execution_status == "succeeded"
  abort "The staging node or failed installer operation did not match"
end

worker = ReleaseAssurance::WorkerHandoff.for(environment)&.verify_node! ||
  abort("The original isolated worker binding is missing")
abort "Unexpected isolated worker" unless worker.id.to_s == worker_id
ReleaseAssurance::Source.new.verify_publication!(revision, candidate.publication_ref)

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
ARGV.replace([request_id, environment_id, actor_id, worker_id, revision, failure_id, provider_id])
load Rails.root.join("script/lightek/release_assurance_handoff.rb")
RUBY
