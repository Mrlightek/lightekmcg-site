#!/usr/bin/env bash
set -euo pipefail
[[ "$EUID" == 0 && "$#" == 0 ]] || { echo 'Run this from root@mail, without arguments.' >&2; exit 1; }
checkout=/var/tmp/lightek-retry-b0c4cff51827
ruby=/home/lightek/.rbenv/versions/3.3.6/bin
expected=b0c4cff51827d9c15f2f55990df700d901f0f8b4
[[ $(runuser -u lightek -- git -C "$checkout" rev-parse HEAD) == "$expected" ]] ||
  { echo 'Verified staging recovery checkout not found.' >&2; exit 1; }

systemd-run --pipe --wait --collect -p User=lightek -p Group=lightek -p Nice=10 \
  -p WorkingDirectory=/var/www/lightekmcg-site -p EnvironmentFile=/etc/lightek/lightekmcg-site.env \
  -E RAILS_ENV=production -E "BUNDLE_GEMFILE=$checkout/Gemfile" \
  -E "PATH=$ruby:/usr/local/bin:/usr/bin:/bin" \
  "$ruby/bundle" exec ruby -r dotenv/load "$checkout/bin/rails" runner - <<'RUBY'
require "net/ssh"

hostname = "batch-d-msp-87f33cc.staging.lightekmcg.com"
environment = ReleaseAssurance::Environment.find(1)
candidate = environment.candidate
request = environment.provisioning_request
node = request.gatekeeper_node
unless environment.hostname == hostname && environment.state == "failed" &&
    candidate.source_sha == "6cc63f038470983ede4fcad6eded357e266373fe" &&
    request.id == 5 && request.approval_status == "approved" &&
    request.metadata.to_h["release_assurance_staging"] == true &&
    node&.id == 10 && node.provider_resource_id.to_s == "112143801" &&
    node.owner == request.owner && !node.local? && node.ssh_user == "root"
  abort "The approved staging target no longer matches. No check ran."
end
Gatekeeper::WebsiteDeployment.authorize!(candidate.operator)

command = <<~'REMOTE'
  set -eu
  root=/opt/lightek-sites/batch-d-msp-87f33cc.staging.lightekmcg.com
  grep -Fxq 'LIGHTEK_RELEASE_ASSURANCE_TARGET="1"' "$root/.env"
  test "$(git -c safe.directory="$(readlink -f "$root/current")" -C "$root/current" rev-parse HEAD)" = 6cc63f038470983ede4fcad6eded357e266373fe

  python3 - <<'PY'
  import re
  from pathlib import Path

  ids = {}
  for path in Path('/var/log/apache2').glob('*error*.log'):
      try:
          with path.open('rb') as stream:
              stream.seek(max(path.stat().st_size - 4000000, 0))
              for line in stream.read().decode(errors='replace').splitlines():
                  tag = re.search(r'\[([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{16,64})\]', line)
                  if not tag:
                      continue
                  if 'Processing by SessionsController#create' in line:
                      ids[tag[1]] = 'observed without redirect'
                  if tag[1] in ids:
                      match = re.search(r'Redirected to https://batch-d-msp-87f33cc\.staging\.lightekmcg\.com(/[^?\s]*)', line)
                      if match and match[1] in ('/identity/challenge', '/identity/security', '/session/new', '/dashboard', '/dashboard/'):
                          ids[tag[1]] = match[1]
      except OSError:
          continue
  print('Recent login redirects:', ', '.join(list(ids.values())[-4:]) or 'none found', flush=True)
  PY

  runuser -u lightek -- python3 "$root/run-app.py" bundle exec rails runner - <<'CHECK'
  owner = User.find_by!(email_address: "staging-msp@example.test")
  puts "Staging owner MFA enrolled: #{LightekIdentity::Mfa.enabled?(owner)}"
  begin
    key = LightekPayments::PayoutAccounts.options.fetch(:api_key)
    mode = key.match?(/\A(?:sk|rk)_test_/) ? "sandbox" : key.match?(/\A(?:sk|rk)_live_/) ? "live" : "unrecognized"
    puts "Staging Stripe credential mode: #{mode}"
  rescue LightekPayments::PayoutAccounts::Unavailable
    puts "Staging Stripe credential mode: unavailable"
  end
  status = LightekPayments::PayoutAccounts.configuration_status
  puts "Payout configuration: hosted=#{status.fetch(:hosted_ready)} embedded=#{status.fetch(:embedded_ready)}"
  CHECK
REMOTE

secret = LightekVault::Service.checkout!(slug: node.metadata.fetch("node_credential_secret_slug"),
  consumer: Gatekeeper::WebsiteDeployment::CONSUMER, purpose: "node_bootstrap",
  requested_by: candidate.operator.email_address)
begin
  Net::SSH.start(node.ip_address, node.ssh_user, port: node.ssh_port, password: secret.fetch("root_password"),
    verify_host_key: :always, non_interactive: true, timeout: 15) do |ssh|
    status = {}
    output = ssh.exec!(command, status: status)
    abort "The staging check failed." unless status[:exit_code] == 0
    puts output.to_s.lines.grep(/\A(?:Recent login redirects: |Staging owner MFA enrolled: |Staging Stripe credential mode: |Payout configuration: )/)
  end
ensure
  secret.each_value { |value| value.clear if value.is_a?(String) && !value.frozen? }
end
RUBY
