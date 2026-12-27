#!/usr/bin/env bash
# Run only from an isolated checkout on an existing authorized test runner.
# Uses a prepared disposable PostgreSQL database, never the deployed database.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "${RAILS_ENV:-test}" != test ]]; then
  echo "Refusing non-test environment." >&2
  exit 2
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Set DATABASE_URL to the existing disposable local PostgreSQL test database." >&2
  exit 2
fi
export RAILS_ENV=test PARALLEL_WORKERS=1
# Validate without printing connection details. An isolated test DB may be
# exposed locally by the runner; no production endpoint or credentials needed.
ruby -ruri -e '
  begin
    uri = URI.parse(ENV.fetch("DATABASE_URL"))
    allowed = %w[postgres postgresql].include?(uri.scheme) &&
      %w[localhost 127.0.0.1 ::1 [::1]].include?(uri.host) &&
      uri.path.match?(%r{\A/[A-Za-z0-9_]+_test\z}) && uri.query.nil? && uri.fragment.nil?
    abort "Refusing a database URL that is not an explicit local *_test database." unless allowed
  rescue URI::InvalidURIError
    abort "Invalid test database URL."
  end
'
# Never load a deployed payment token. The signed webhook test uses only
# a process-local fixture secret and never performs provider calls.
unset STRIPE_SECRET_KEY STRIPE_API_KEY STRIPE_WEBHOOK_SECRET STRIPE_PUBLISHABLE_KEY
export LIGHTEK_COMMERCE_MERCHANT_TRANSFERS_ENABLED=false
export LIGHTEK_VAULT_MASTER_KEY="$(ruby -rsecurerandom -e 'print SecureRandom.base64(32)')"
printf 'Business Z-to-A test revision: %s\n' "$(git rev-parse HEAD)"
bundle exec rails test \
  test/services/nevaeh_os/business_actions_test.rb \
  test/services/lightek_commerce/stripe_webhook_routing_test.rb \
  test/services/lightek_commerce/payment_reconciliation_test.rb \
  test/services/lightek_commerce/stripe_events_test.rb \
  test/services/lightek_reservations/release_test.rb
printf 'Business Z-to-A service acceptance passed (signed local fixtures; no live or sandbox provider event).\n'
