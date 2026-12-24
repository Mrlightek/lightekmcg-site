#!/bin/bash
set -euo pipefail
umask 077
root=/usr/share/lightek/cloud-os
state=/var/lib/lightek/cloud-os
install -d -m 0700 "$state"
python3 "$root/provision_secrets.py"
# The generated values are shell-safe hex/base64; only the root-owned files are read.
source /etc/lightek/site.env
source /etc/lightek/minio.env
source /etc/lightek/cloud-images.env
if ! runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_roles WHERE rolname='lightek_site_lab'" | grep -qx 1; then
  printf "CREATE ROLE lightek_site_lab LOGIN PASSWORD '%s';\n" "$POSTGRES_PASSWORD" | runuser -u postgres -- psql -q -v ON_ERROR_STOP=1
fi
if ! runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_database WHERE datname='lightek_site_lab'" | grep -qx 1; then
  runuser -u postgres -- createdb -O lightek_site_lab lightek_site_lab
fi
PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U lightek_site_lab -d lightek_site_lab -Atqc 'SELECT 1' | grep -qx 1
redis-cli ping | grep -qx PONG
docker load -i "$root/images.tar.gz"
for image in "$MINIO_IMAGE" "$MC_IMAGE" "$STUDIO_MEDIA_IMAGE"; do docker image inspect "$image" >/dev/null; done
install -d -o 65532 -g 65532 -m 0700 /var/lib/lightek/minio
systemctl start lightek-minio
for ((i=0;i<120;i++)); do curl -fsS http://127.0.0.1:9000/minio/health/live >/dev/null && break; sleep 2; done
curl -fsS http://127.0.0.1:9000/minio/health/live >/dev/null
# Client configuration is ephemeral; no root password goes to Rails.
export MC_HOST_lab="http://${MINIO_ROOT_USER}:${MINIO_ROOT_PASSWORD}@127.0.0.1:9000"
export MC_HOST_studio="http://${MINIO_STUDIO_ACCESS_KEY}:${MINIO_STUDIO_SECRET_KEY}@127.0.0.1:9000"
mc() { docker run --rm --pull never --network host --memory 192m --memory-swap 192m --cpus 0.5 --pids-limit 64 --env MC_HOST_lab --env MC_HOST_studio "$MC_IMAGE" "$@" >/dev/null; }
mc mb --ignore-existing lab/studio-private
mc anonymous set none lab/studio-private
docker run --rm --pull never --network host --memory 192m --memory-swap 192m --cpus 0.5 --pids-limit 64 --env MC_HOST_lab -v "$root/studio-policy.json:/policy.json:ro" "$MC_IMAGE" admin policy create lab studio-private /policy.json >/dev/null
mc admin user add lab "$MINIO_STUDIO_ACCESS_KEY" "$MINIO_STUDIO_SECRET_KEY" 2>/dev/null || { echo "MinIO scoped user setup failed" >&2; exit 1; }
mc admin policy attach lab studio-private --user "$MINIO_STUDIO_ACCESS_KEY"
unset MC_HOST_lab MC_HOST_studio
systemd-run --wait --collect --pipe -p User=lightek -p Group=lightek -p EnvironmentFile=/etc/lightek/site.env /usr/bin/lightek-site check
systemd-run --wait --collect --pipe -p User=lightek -p Group=lightek -p EnvironmentFile=/etc/lightek/site.env /usr/bin/lightek-site prepare
# No ordinary worker, no external AI, no heavy queue dispatch.
systemctl start lightek-site-web lightek-site-studio-ingest
if [[ ! -e /etc/lightek/lab-tls.key && ! -e /etc/lightek/lab-tls.crt ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj /CN=localhost -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' -keyout /etc/lightek/lab-tls.key -out /etc/lightek/lab-tls.crt >/dev/null 2>&1
fi
chmod 0644 /etc/lightek/lab-tls.crt
systemctl start nginx
for ((i=0;i<180;i++)); do curl -fsS --cacert /etc/lightek/lab-tls.crt https://localhost:8443/up >/dev/null && break; sleep 2; done
curl -fsS --cacert /etc/lightek/lab-tls.crt https://localhost:8443/up >/dev/null
systemctl is-active --quiet lightek-site-studio-ingest
systemctl enable lightek-minio lightek-site-web lightek-site-studio-ingest nginx
printf '{"status":"ready","profile":"mac_vm","heavy_dispatch":false}\n' > "$state/ready.tmp"
mv "$state/ready.tmp" "$state/ready.json"
