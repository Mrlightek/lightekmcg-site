#!/usr/bin/env bash
set -euo pipefail

: "${APP_ROOT:?APP_ROOT required}"
: "${APP_USER:?APP_USER required}"
: "${APP_NAME:?APP_NAME required}"
: "${APP_DOMAIN:?APP_DOMAIN required}"
[[ "$APP_DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "ERROR: APP_DOMAIN must be a DNS hostname"; exit 1; }

APP_BRANCH="${APP_BRANCH:-main}"
APP_TARGET_SHA="${APP_TARGET_SHA:-}"
[[ -z "$APP_TARGET_SHA" || "$APP_TARGET_SHA" =~ ^[a-f0-9]{40}$ ]] || { echo "ERROR: APP_TARGET_SHA must be an exact commit SHA" >&2; exit 1; }
RUBY_VERSION="${RUBY_VERSION:-3.3.6}"
APACHE_SERVICE="${APACHE_SERVICE:-apache2}"
SIDEKIQ_SERVICE="${SIDEKIQ_SERVICE:-${APP_NAME}-sidekiq}"
ENV_FILE="${ENV_FILE:-/etc/lightek/${APP_NAME}.env}"
RUBY_BIN="/home/${APP_USER}/.rbenv/versions/${RUBY_VERSION}/bin"

[[ "$EUID" -eq 0 ]] || { echo "ERROR: run as root"; exit 1; }
[[ -d "${APP_ROOT}/.git" ]] || { echo "ERROR: ${APP_ROOT} is not a git checkout"; exit 1; }
[[ -f "${ENV_FILE}" ]] || { echo "ERROR: missing ${ENV_FILE}"; exit 1; }

# Share the native fleet adapter's checkout lock with ordinary deployments.
FLEET_LOCK_KEY="$(printf '%s' "$(readlink -f "$APP_ROOT")" | sha256sum | cut -c1-24)"
install -d -m 0700 "/var/lib/lightek/fleet/${FLEET_LOCK_KEY}"
exec 9>"/var/lib/lightek/fleet/${FLEET_LOCK_KEY}/update.lock"
flock -n 9 || { echo "ERROR: another deployment owns this checkout"; exit 1; }

if [[ "$APP_ROOT" == "/var/www/lightekmcg-site" && -e /var/lib/lightek/blue-green/active.conf ]]; then
  echo "ERROR: primary traffic uses blue-green slots; use the reviewed slot deployment procedure." >&2
  exit 1
fi

echo "[1/8] Pull"

run_as_app_user() {
  sudo -u "${APP_USER}" -H env -u GEM_HOME -u GEM_PATH bash -lc "
    export RBENV_ROOT='/home/${APP_USER}/.rbenv'
    export PATH='${RUBY_BIN}:/home/${APP_USER}/.rbenv/bin:/usr/local/bin:/usr/bin:/bin'
    cd '${APP_ROOT}'
    $*
  "
}

run_as_app_user "bash lib/scripts/gatekeeper/prepare_checkout.sh '${APP_ROOT}'"

run_as_app_user "git fetch origin '${APP_BRANCH}'"
if [[ -n "$APP_TARGET_SHA" ]]; then
  APP_CHECKOUT_SHA=$(run_as_app_user "git rev-parse HEAD")
  if [[ "$APP_CHECKOUT_SHA" != "$APP_TARGET_SHA" ]] && run_as_app_user "git merge-base --is-ancestor '${APP_TARGET_SHA}' HEAD"; then
    echo "ERROR: requested release is older than the server checkout; start a deployment of the current release instead of rerunning an older job." >&2
    exit 1
  fi
  run_as_app_user "git checkout --detach '${APP_TARGET_SHA}'"
else
  run_as_app_user "git checkout '${APP_BRANCH}'"
  run_as_app_user "git pull --ff-only origin '${APP_BRANCH}'"
fi

run_rails() {
  sudo -u "${APP_USER}" -H env -u GEM_HOME -u GEM_PATH bash -lc "
    set -a
    source '${ENV_FILE}'
    set +a
    export RBENV_ROOT='/home/${APP_USER}/.rbenv'
    export PATH='${RUBY_BIN}:/home/${APP_USER}/.rbenv/bin:/usr/local/bin:/usr/bin:/bin'
    cd '${APP_ROOT}'
    $*
  "
}

echo "[storage] Check application and Docker headroom before installing dependencies"
python3 "${APP_ROOT}/lib/scripts/deployment_storage.py" --app-root "$APP_ROOT"

echo "[2/8] Bundle"
run_rails "bundle install --jobs 1"

echo "[studio] Install and verify Blender media dependency"
python3 "${APP_ROOT}/lib/scripts/setup_session_media_access.py" --app-root "$APP_ROOT" --app-user "$APP_USER"
python3 "${APP_ROOT}/lib/scripts/setup_studio_ai_access.py" --app-root "$APP_ROOT" --app-user "$APP_USER"
python3 "${APP_ROOT}/lib/scripts/setup_wordpress_sandbox_access.py" --app-root "$APP_ROOT" --app-user "$APP_USER"
python3 "${APP_ROOT}/lib/scripts/setup_studio_docker_access.py" --app-user "$APP_USER"
python3 "${APP_ROOT}/lib/scripts/nevaeh/install_package_control.py" --app-root "$APP_ROOT" --app-user "$APP_USER"
run_rails "bash lib/scripts/setup_studio_media.sh"
run_rails "bash lib/scripts/setup_live_audience.sh"
run_rails "bash lib/scripts/setup_studio_workstation.sh"
python3 "${APP_ROOT}/lib/scripts/install_studio_workstation.py" --app-root "${APP_ROOT}" --app-user "${APP_USER}" --app-name "${APP_NAME}" --domain "${APP_DOMAIN}"

echo "[hosting] Prepare GitHub secret-encryption dependency"
if ! python3 -c 'import ctypes.util,sys; sys.exit(0 if ctypes.util.find_library("sodium") else 1)'; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold install -y libsodium23
fi

python3 "${APP_ROOT}/lib/scripts/setup_studio_spatial.py" --app-root "$APP_ROOT" --app-user "$APP_USER" --domain "$APP_DOMAIN" --env-file "$ENV_FILE"

echo "[storage] Retain space for migrations, assets and application startup"
python3 "${APP_ROOT}/lib/scripts/deployment_storage.py" --app-root "$APP_ROOT"

# Quiesce consumers and web writes before data/schema migrations. systemctl
# stop waits for the service's graceful shutdown; queued jobs remain durable.
# On failure, leave workers stopped rather than run mixed code/schema versions.
echo "[maintenance] Stop workers and web writes for report backfill"
if systemctl cat "${SIDEKIQ_SERVICE}" >/dev/null 2>&1; then
  systemctl stop "${SIDEKIQ_SERVICE}"
  if systemctl is-active --quiet "${SIDEKIQ_SERVICE}"; then
    echo "ERROR: workers are still active; refusing migration" >&2
    exit 1
  fi
fi
systemctl stop "${APACHE_SERVICE}"
if systemctl cat "${APP_NAME}-cable.service" >/dev/null 2>&1; then
  systemctl stop "${APP_NAME}-cable.service"
fi

echo "[3/8] Migrate"
run_rails "bundle exec rails db:migrate"
if [[ -f "$APP_ROOT/lib/scripts/refresh_lightek_mail_helpers.sh" ]]; then
  bash "$APP_ROOT/lib/scripts/refresh_lightek_mail_helpers.sh"
fi
run_rails "bundle exec rails lightek_vault:bootstrap"

echo "[nav] Register dashboard control-plane navigation"
run_rails "bundle exec rails gatekeeper:dashboard_nav"

echo "[knowledge] Record known operational lessons"
run_rails "bundle exec rails gatekeeper:learn_dymond_dash_controller_contract" || echo "[knowledge] Lesson recording skipped; deployment continues"

echo "[4/8] Assets"
run_rails "bundle exec rails assets:precompile"

echo "[5/8] Zeitwerk / boot validation"
run_rails "bundle exec rails zeitwerk:check"

echo "[7/8] Apache"
if [[ -f "${APP_ROOT}/lib/scripts/prepare_apache_passenger_env.sh" ]]; then
  bash "${APP_ROOT}/lib/scripts/prepare_apache_passenger_env.sh"
fi
apache2ctl configtest
systemctl restart "${APACHE_SERVICE}"
systemctl is-active --quiet "${APACHE_SERVICE}"
# Apache reload can retire Passenger's control socket while this CLI connects.
# Fall back to Passenger's restart marker; the health gate below still has to pass.
if ! passenger-config restart-app "${APP_ROOT}" --ignore-app-not-running; then
  echo "Passenger control command failed; requesting application restart through tmp/restart.txt"
  run_as_app_user "mkdir -p tmp && touch tmp/restart.txt"
fi

# Activate the new repair UI before enforcing this gate on legacy installations.
# A failed binding never receives deployment acceptance; an operator can repair
# the existing row from the dashboard and rerun verification.
echo "[website] Verify the release domain and PWA binding"
run_rails "LIGHTEK_EXPECTED_SITE_HOST='${APP_DOMAIN}' bundle exec rails lightek:site_binding:verify"

echo "[8/8] Health"
HTTP_CODE=""
HEALTH_URL="https://${APP_DOMAIN}/up"
HEALTH_ATTEMPTS="${GATEKEEPER_HEALTH_ATTEMPTS:-12}"
HEALTH_SLEEP="${GATEKEEPER_HEALTH_SLEEP_SECONDS:-5}"
HEALTH_TIMEOUT="${GATEKEEPER_HEALTH_TIMEOUT_SECONDS:-10}"

for attempt in $(seq 1 "$HEALTH_ATTEMPTS"); do
  echo "Health check attempt ${attempt}/${HEALTH_ATTEMPTS}..."

  HTTP_CODE="$(
    curl -L -sS -o /dev/null -w '%{http_code}' \
      --max-time "$HEALTH_TIMEOUT" \
      "$HEALTH_URL" || true
  )"

  if [[ "$HTTP_CODE" == "200" ]]; then
    echo "Health check passed."
    break
  fi

  echo "Health check returned '${HTTP_CODE:-no response}'."
  if [[ "$attempt" -lt "$HEALTH_ATTEMPTS" ]]; then
    sleep "$HEALTH_SLEEP"
  fi
done

[[ "$HTTP_CODE" == "200" ]] || {
  echo "ERROR: healthcheck failed after ${HEALTH_ATTEMPTS} attempts"
  exit 1
}

echo "[workers] Start Sidekiq only after Rails boot and health acceptance"
if [[ -f "${APP_ROOT}/lib/scripts/gatekeeper/${SIDEKIQ_SERVICE}.service" ]]; then
  cp "${APP_ROOT}/lib/scripts/gatekeeper/${SIDEKIQ_SERVICE}.service" "/etc/systemd/system/${SIDEKIQ_SERVICE}.service"
  systemctl daemon-reload
  systemctl enable "${SIDEKIQ_SERVICE}"
fi
worker_pid=""
# Use the worker's environment file and systemd's default Redis endpoint. Booting
# another Rails process here competes with Sidekiq during its cold start.
if ! systemctl restart "${SIDEKIQ_SERVICE}" ||
   ! worker_pid="$(systemctl show --property=MainPID --value "${SIDEKIQ_SERVICE}")" ||
   ! [[ "$worker_pid" =~ ^[1-9][0-9]*$ ]] ||
   ! systemctl is-active --quiet "${SIDEKIQ_SERVICE}" ||
   ! run_rails "timeout 100s env LIGHTEK_STUDIO_SIDEKIQ_PID='$worker_pid' LIGHTEK_STUDIO_QUEUE_WAIT_SECONDS=90 bundle exec ruby script/studio/verify_queue_consumer.rb" ||
   ! systemctl is-active --quiet "${SIDEKIQ_SERVICE}" ||
   [[ "$(systemctl show --property=MainPID --value "${SIDEKIQ_SERVICE}")" != "$worker_pid" ]]; then
  echo "ERROR: Sidekiq readiness failed for service PID ${worker_pid:-unknown}." >&2
  systemctl show "${SIDEKIQ_SERVICE}" -p ActiveState -p SubState -p MainPID -p Result -p NRestarts -p ExecMainCode -p ExecMainStatus >&2 || true
  exit 1
fi

echo "[cable] Refresh installed standalone WebSocket backend"
if systemctl cat "${APP_NAME}-cable.service" >/dev/null 2>&1; then
  systemctl restart "${APP_NAME}-cable.service"
  systemctl is-active --quiet "${APP_NAME}-cable.service"
  python3 "${APP_ROOT}/lib/scripts/lightek_cable_setup.py" --probe-backend
fi

# Optional library population runs only after the web application is healthy.
# Demo imports can launch large Blender jobs; never start them during a normal
# release on the same host that must boot Passenger and background workers.
if [[ "${LIGHTEK_STUDIO_BOOTSTRAP_DEMOS:-0}" == "1" ]]; then
  echo "[studio] Queue explicitly requested native Blender starter files"
  run_rails "LIGHTEK_STUDIO_SITE_HOST='${APP_DOMAIN}' bundle exec rails studio:blender:bootstrap"
else
  echo "[studio] Starter imports skipped; import demos from Studio or explicitly opt in with LIGHTEK_STUDIO_BOOTSTRAP_DEMOS=1"
fi

SHA="$(git -C "${APP_ROOT}" rev-parse HEAD)"
if [[ "${LIGHTEK_PRIMARY_WATCHDOG:-0}" == "1" ]]; then
  [[ "$APP_ROOT" == "/var/www/lightekmcg-site" && "$APP_DOMAIN" == "lightekmcg.com" && "$SIDEKIQ_SERVICE" == "lightekmcg-site-sidekiq" ]]
  watchdog_state=/var/lib/lightek/primary-worker-watchdog
  install -d -m 0700 "$watchdog_state"
  install -d -m 0755 /usr/local/lib/lightek
  install -m 0755 "$APP_ROOT/lib/scripts/gatekeeper/primary_worker_watchdog.sh" /usr/local/lib/lightek/primary_worker_watchdog.sh
  for unit in lightek-primary-worker-watchdog.service lightek-primary-worker-watchdog.timer; do
    install -m 0644 "$APP_ROOT/lib/scripts/gatekeeper/$unit" "/etc/systemd/system/$unit"
  done
  systemctl daemon-reload
  systemctl enable --now lightek-primary-worker-watchdog.timer
  systemctl is-active --quiet lightek-primary-worker-watchdog.timer
  release_marker="$(mktemp "$watchdog_state/verified-release.XXXXXXXX")"
  printf '%s\n' "$SHA" > "$release_marker"
  mv -f -- "$release_marker" "$watchdog_state/verified-release"
  echo "GATEKEEPER_PRIMARY_WATCHDOG_ACTIVE=1"
fi
echo "GATEKEEPER_DEPLOYED_SHA=${SHA}"
echo "GATEKEEPER_HTTP_STATUS=${HTTP_CODE}"
echo "DEPLOYMENT SUCCESSFUL"
