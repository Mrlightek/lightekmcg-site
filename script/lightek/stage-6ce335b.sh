#!/usr/bin/env bash
set -euo pipefail

[[ $EUID == 0 ]] || { echo 'Run from the Gatekeeper root operator shell.' >&2; exit 1; }
[[ $# == 4 ]] || { echo 'Usage: stage-6ce335b.sh REQUEST_ID ACTOR_ID WORKER_ID PROVIDER_INSTANCE_ID' >&2; exit 1; }
for number in "$@"; do
  [[ $number =~ ^[1-9][0-9]*$ ]] || { echo 'Expected positive numeric IDs.' >&2; exit 1; }
done
repo=https://github.com/Mrlightek/lightekmcg-site.git
branch=release-candidates/34f47a21-e7bd-4701-8d05-9280b68192b9
sha=6ce335b728ce38360aabe7d9b7068abba4e60557
tree=a7fe7dc9e185cea1dc896c283a6adaa04309ac2d
checkout=/var/tmp/lightek-release-6ce335b
production=/var/www/lightekmcg-site
ruby=/home/lightek/.rbenv/versions/3.3.6/bin
[[ $(git ls-remote --exit-code "$repo" "refs/heads/$branch" | cut -f1) == "$sha" ]]
install -d -m 0750 -o lightek -g lightek "$checkout"
runuser -u lightek -- git -C "$checkout" init -q
runuser -u lightek -- git -C "$checkout" fetch -q --no-tags --depth 1 "$repo" "refs/heads/$branch"
runuser -u lightek -- git -C "$checkout" checkout -q --detach "$sha"
[[ $(runuser -u lightek -- git -C "$checkout" rev-parse 'HEAD^{tree}') == "$tree" ]]
[[ $(sha256sum "$checkout/Gemfile.lock" | cut -d' ' -f1) == $(sha256sum "$production/Gemfile.lock" | cut -d' ' -f1) ]]

systemd-run --pipe --wait --collect \
  -p User=lightek -p Group=lightek -p Nice=10 \
  -p WorkingDirectory="$production" \
  -p EnvironmentFile=/etc/lightek/lightekmcg-site.env \
  -E RAILS_ENV=production -E "BUNDLE_GEMFILE=$checkout/Gemfile" \
  -E "STAGE_REQUEST_ID=$1" -E "STAGE_ACTOR_ID=$2" -E "STAGE_WORKER_ID=$3" -E "STAGE_PROVIDER_ID=$4" \
  -E "PATH=$ruby:/usr/local/bin:/usr/bin:/bin" \
  "$ruby/bundle" exec ruby -r dotenv/load "$checkout/bin/rails" runner - <<'RUBY'
require "ipaddr"
require "net/ssh"
require "shellwords"

branch = "release-candidates/34f47a21-e7bd-4701-8d05-9280b68192b9"
sha = "6ce335b728ce38360aabe7d9b7068abba4e60557"
actor = User.find(Integer(ENV.fetch("STAGE_ACTOR_ID")))
ReleaseAssurance::Policy.authorize!(actor)
ReleaseAssurance::Source.new.verify_publication!(sha, branch)
request = ProvisioningRequest.find(Integer(ENV.fetch("STAGE_REQUEST_ID")))
details = Gatekeeper::Compute::StagingRequests.validate!(request)
scope = ReleaseAssurance::Environment.where(provisioning_request_id: request.id)
environment = scope.sole
ReleaseAssurance::Policy.authorize!(actor, environment.candidate)
publication_key = branch.delete_prefix("release-candidates/")

eligible = lambda do
  abort "Request ##{request.id} is no longer approved and unallocated" unless request.approval_status == "approved" &&
    request.executable? && request.gatekeeper_node_id.nil? && request.gatekeeper_operation_id.nil? &&
    details.fetch("hostname") == environment.hostname && environment.expires_at.future?
  abort "The staging environment already has deployment activity" unless environment.state == "prepared" &&
    environment.deployment_operation_id.nil? && !environment.assignments.exists? &&
    !ReleaseAssurance::Run.exists?(environment_id: environment.id) &&
    !ReleaseAssurance::Workflow.exists?(environment_id: environment.id)
  unless [publication_key, "f19908ca-dda7-43b0-8805-88b9ca42e963"].include?(environment.candidate.publication_key)
    abort "Request ##{request.id} is attached to an unexpected candidate"
  end
end
eligible.call
abort "Allow at least an hour before the staging approval expires" unless environment.expires_at > 1.hour.from_now

worker = GatekeeperNode.find(Integer(ENV.fetch("STAGE_WORKER_ID")))
abort "Unexpected isolated worker provider ID" unless worker.provider_resource_id.to_s == ENV.fetch("STAGE_PROVIDER_ID")
ReleaseAssurance::WorkerHandoff.bind(environment, worker.id)
address = IPAddr.new(worker.ip_address.to_s)
abort "The isolated worker needs a public IPv4 address" unless address.ipv4? && !address.private? && !address.loopback?
ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"] = "#{address}/32" if ENV["LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS"].to_s.empty?

setup = <<~'WORKER'
  set -euo pipefail
  root=/opt/lightek-release-worker
  runtime=/opt/lightek-worker-node22
  tools=/opt/lightek-worker-browser
  if [[ ! -x "$runtime/bin/node" ]]; then
    work=$(mktemp -d /root/lightek-node22.XXXXXXXX)
    trap 'rm -rf -- "$work"' EXIT
    cd "$work"
    base=https://nodejs.org/dist/latest-v22.x
    curl -fsSLo SHASUMS256.txt "$base/SHASUMS256.txt"
    awk '$2 ~ /^node-v22\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz$/ {print}' SHASUMS256.txt > selected
    test "$(wc -l < selected)" -eq 1
    read -r hash archive < selected
    curl -fsSLo "$archive" "$base/$archive"
    sha256sum --check selected
    install -d -m 0755 "$runtime"
    tar --no-same-owner -xJf "$archive" --strip-components=1 -C "$runtime"
  fi
  test ! -e /usr/local/bin/node || test "$(readlink /usr/local/bin/node)" = "$runtime/bin/node"
  ln -sfn "$runtime/bin/node" /usr/local/bin/node
  export PATH="$runtime/bin:/home/lightek/.rbenv/versions/3.3.6/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
  cd "$root"
  runuser -u lightek -- git fetch -q --no-tags --depth 1 https://github.com/Mrlightek/lightekmcg-site.git refs/heads/release-candidates/34f47a21-e7bd-4701-8d05-9280b68192b9
  runuser -u lightek -- git checkout -q --detach 6ce335b728ce38360aabe7d9b7068abba4e60557
  test "$(runuser -u lightek -- git rev-parse HEAD)" = 6ce335b728ce38360aabe7d9b7068abba4e60557
  runuser -u lightek -- bundle _2.6.3_ check
  install -d -m 0755 "$tools"
  npm install --prefix "$tools" --omit=dev --no-save --package-lock=false --ignore-scripts playwright@1.62.1
  install -d -m 0755 "$root/node_modules"
  ln -sfn "$tools/node_modules/playwright" "$root/node_modules/playwright"
  node "$tools/node_modules/playwright/cli.js" install-deps chromium
  runuser -u lightek -- node "$tools/node_modules/playwright/cli.js" install chromium
  runuser -u lightek -- node -e 'require("playwright").chromium.launch().then(browser => browser.close())'
WORKER

credential = LightekVault::Service.checkout!(slug: worker.metadata.fetch("node_credential_secret_slug"),
  consumer: Gatekeeper::WebsiteDeployment::CONSUMER, purpose: "node_bootstrap", requested_by: actor.email_address)
begin
  Net::SSH.start(worker.ip_address, worker.ssh_user, port: worker.ssh_port,
    password: credential.fetch("root_password"), non_interactive: true,
    verify_host_key: :always, timeout: 15, keepalive: true) do |ssh|
    status = {}
    command = "timeout --kill-after=10s 900s /bin/bash -c #{Shellwords.escape(setup)} 2>&1"
    ssh.exec!(command, status: status) { |_channel, _stream, data| $stdout.write(data) }
    abort "Worker ##{worker.id} prerequisite setup failed before allocation" unless status[:exit_code] == 0
  end
ensure
  credential.each_value { |value| value.clear if value.is_a?(String) && !value.frozen? }
end
puts "Worker ##{worker.id} verified the locked dependencies and launched Chromium."

environment.with_lock do
  request.with_lock do
    details = Gatekeeper::Compute::StagingRequests.validate!(request)
    abort "More than one environment uses request ##{request.id}" unless scope.sole.id == environment.id
    eligible.call
    candidate = ReleaseAssurance::Candidate.find_or_create_by!(publication_key: publication_key) do |record|
      record.assign_attributes(name: "Combined MSP after #472", profile: "msp", state: "published", operator: actor, source_sha: sha)
    end
    ReleaseAssurance::Policy.authorize!(actor, candidate)
    abort "Candidate binding does not match the reviewed release" unless candidate.profile == "msp" &&
      candidate.source_sha == sha && candidate.state == "published"
    if environment.candidate_id != candidate.id
      prior = environment.candidate_id
      environment.update!(candidate: candidate)
      request.update!(metadata: Gatekeeper::Compute::StagingRequests.audit_metadata(request, actor,
        "moved unallocated environment from candidate #{prior} to #{candidate.id}"))
    end
    ReleaseAssurance::Staging.new(environment, actor).validate_request!
    puts "Approved request ##{request.id} is attached to candidate ##{candidate.id}, environment ##{environment.id}."
  end
end

ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] = "1"
ARGV.replace([request.id.to_s, environment.id.to_s, actor.id.to_s, worker.id.to_s, sha])
load Rails.root.join("script/lightek/release_assurance_handoff.rb")
RUBY
