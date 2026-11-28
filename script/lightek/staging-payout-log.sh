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
unless environment.hostname == hostname && candidate.id == 3 &&
    candidate.source_sha == "325757315ea60238d5b4a492e99a2b9f3af36203" &&
    request.id == 5 && request.approval_status == "approved" &&
    request.metadata.to_h["release_assurance_staging"] == true &&
    node&.id == 10 && node.provider_resource_id.to_s == "112143801" &&
    node.owner == request.owner && !node.local? && node.ssh_user == "root"
  abort "The approved staging target no longer matches. No log was read."
end
Gatekeeper::WebsiteDeployment.authorize!(candidate.operator)

command = <<~'REMOTE'
  python3 - <<'PY'
  from pathlib import Path
  import re

  root = Path('/opt/lightek-sites/batch-d-msp-87f33cc.staging.lightekmcg.com/shared/log')
  paths = [root / 'production.log.1', root / 'production.log']
  paths += sorted(Path('/var/log/apache2').glob('*error*.log.1'))
  paths += sorted(Path('/var/log/apache2').glob('*error*.log'))

  request_id = re.compile(r'\[([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{16,64})\]', re.I)
  exception = re.compile(r'\b((?:[A-Z]\w*::)*[A-Z]\w*(?:Error|Exception|Violation|NotFound|Invalid))\s*(?:\(|:)')
  detail = re.compile(r"(?:undefined (?:local variable or )?method|uninitialized constant)\s+[`']?([a-zA-Z_][\w:!?=]*)")
  frame = re.compile(r'\b(?:app|lib|config)/[\w./-]+:\d+')
  groups = {}
  payout_ids = {}
  for path in paths:
      try:
          with path.open('rb') as log:
              log.seek(max(0, path.stat().st_size - 4 * 1024 * 1024))
              lines = log.read().decode('utf-8', errors='replace').splitlines()
      except OSError:
          continue
      for line in lines:
          tag = request_id.search(line)
          if not tag:
              continue
          key = tag[1]
          if 'SusuPayoutAccountsController#show' in line or 'GET "/dashboard/commerce/payout-account' in line:
              payout_ids[key] = None
          kind, location = exception.search(line), frame.search(line)
          if kind or location:
              groups.setdefault(key, []).append((kind, detail.search(line), location))

  for key in reversed(payout_ids):
      entries = groups.get(key, [])
      error = next(((kind, detail) for kind, detail, _ in entries if kind), None)
      if not error:
          continue
      print('Request ID:', key)
      print('Exception:', error[0][1])
      if error[1]:
          print('Missing method or constant:', error[1][1])
      location = next((location[0] for _, _, location in entries if location), None)
      if location:
          print('Application frame:', location)
      break
  else:
      print('No tagged payout exception in the recent staging Rails or Apache logs.')
  PY
REMOTE

secret = LightekVault::Service.checkout!(slug: node.metadata.fetch("node_credential_secret_slug"),
  consumer: Gatekeeper::WebsiteDeployment::CONSUMER, purpose: "node_bootstrap",
  requested_by: candidate.operator.email_address)
begin
  Net::SSH.start(node.ip_address, node.ssh_user, port: node.ssh_port, password: secret.fetch("root_password"),
    verify_host_key: :always, non_interactive: true, timeout: 15) do |ssh|
    status = {}
    output = ssh.exec!(command, status: status)
    abort "The staging log read failed." unless status[:exit_code] == 0
    puts output
  end
ensure
  secret.each_value { |value| value.clear if value.is_a?(String) && !value.frozen? }
end
RUBY
