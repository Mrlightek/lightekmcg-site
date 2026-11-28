#!/usr/bin/env bash
set -euo pipefail
[[ $EUID == 0 && $# == 0 ]] || { echo 'Run from the approved root@mail shell without arguments.' >&2; exit 1; }
checkout=/var/tmp/lightek-advance-b9df32387e93
ruby=/home/lightek/.rbenv/versions/3.3.6/bin
expected=b9df32387e932b7e52c23d07ef6442447162ff6e
[[ $(runuser -u lightek -- git -C "$checkout" rev-parse HEAD) == "$expected" ]] ||
  { echo 'The verified candidate #7 checkout is unavailable.' >&2; exit 1; }

systemd-run --pipe --wait --collect -p User=lightek -p Group=lightek -p Nice=10 \
  -p WorkingDirectory=/var/www/lightekmcg-site -p EnvironmentFile=/etc/lightek/lightekmcg-site.env \
  -E RAILS_ENV=production -E "BUNDLE_GEMFILE=$checkout/Gemfile" \
  -E "PATH=$ruby:/usr/local/bin:/usr/bin:/bin" \
  "$ruby/bundle" exec ruby -r dotenv/load "$checkout/bin/rails" runner - <<'RUBY'
require "net/ssh"

environment = ReleaseAssurance::Environment.find(1)
candidate = environment.candidate
request = environment.provisioning_request
target = request.gatekeeper_node
unless candidate.id == 7 && candidate.source_sha == "b9df32387e932b7e52c23d07ef6442447162ff6e" &&
    environment.hostname == "batch-d-msp-87f33cc.staging.lightekmcg.com" && environment.active? &&
    request.id == 5 && request.approval_status == "approved" &&
    request.metadata.to_h["release_assurance_staging"] == true &&
    target&.id == 10 && target.provider_resource_id.to_s == "112143801" &&
    target.owner == request.owner && !target.local? && target.ssh_user == "root"
  abort "The approved staging binding is no longer active; no host checks ran."
end
ReleaseAssurance::Policy.authorize!(candidate.operator, candidate)
worker = ReleaseAssurance::WorkerHandoff.for(environment)&.verify_node!
abort "The approved staging worker is unavailable." unless worker&.id == 9
puts "Staging expires at: #{environment.expires_at.iso8601}"

def probe(node, actor, label, command, accepted_lines)
  secret = LightekVault::Service.checkout!(slug: node.metadata.fetch("node_credential_secret_slug"),
    consumer: Gatekeeper::WebsiteDeployment::CONSUMER, purpose: "node_bootstrap", requested_by: actor.email_address)
  Net::SSH.start(node.ip_address, node.ssh_user, port: node.ssh_port, password: secret.fetch("root_password"),
    verify_host_key: :always, non_interactive: true, timeout: 15) do |session|
    status = {}
    result = session.exec!(command, status: status)
    unless status[:exit_code] == 0
      puts "#{label}: check failed (exit #{status[:exit_code].inspect})"
      return false
    end
    puts result.to_s.lines.grep(accepted_lines)
  end
  true
rescue Net::SSH::Exception, SystemCallError, IOError => error
  puts "#{label}: connection failed (#{error.class.name})"
  false
ensure
  secret&.each_value { |value| value.clear if value.is_a?(String) && !value.frozen? }
end

worker_probe = <<~'WORKER'
  set -eu
  awk '/^MemTotal:|^MemAvailable:/ {printf "Worker %s %d MiB\n", $1, $2 / 1024}' /proc/meminfo
  df -Pm /opt/lightek-release-worker | awk 'NR == 2 {printf "Worker disk available: %d MiB\n", $4}'
  for executable in psql redis-server; do
    if command -v "$executable" >/dev/null; then
      printf 'Worker %s: installed\n' "$executable"
    else
      printf 'Worker %s: absent\n' "$executable"
    fi
  done
WORKER

staging_probe = <<~'STAGING'
  set -eu
  root=/opt/lightek-sites/batch-d-msp-87f33cc.staging.lightekmcg.com
  grep -Fxq 'LIGHTEK_RELEASE_ASSURANCE_TARGET="1"' "$root/.env"
  test "$(git -c safe.directory="$(readlink -f "$root/current")" -C "$root/current" rev-parse HEAD)" = b9df32387e932b7e52c23d07ef6442447162ff6e
  timeout 45s runuser -u lightek -- python3 "$root/run-app.py" bundle exec rails runner - <<'CHECK'
  begin
    configured_key = LightekPayments::PayoutAccounts.options.fetch(:api_key)
    mode = case configured_key
    when /\A(?:sk|rk)_test_/ then "sandbox"
    when /\A(?:sk|rk)_live_/ then "live"
    else "unrecognized"
    end
  rescue LightekPayments::PayoutAccounts::Unavailable
    mode = "unavailable"
  end
  puts "Staging Stripe credential mode: #{mode}"
  status = LightekPayments::PayoutAccounts.configuration_status
  puts "Staging payout configuration: hosted=#{status.fetch(:hosted_ready)} embedded=#{status.fetch(:embedded_ready)}"
  CHECK
STAGING

worker_ok = probe(worker, candidate.operator, "Worker", worker_probe, /\AWorker (?:MemTotal:|MemAvailable:|disk available:|psql:|redis-server:)/)
staging_ok = probe(target, candidate.operator, "Staging target", staging_probe, /\AStaging (?:Stripe credential mode:|payout configuration:)/)
abort "Release preflight incomplete." unless worker_ok && staging_ok
RUBY
