#!/bin/bash
# Trusted Ubuntu 24.04 amd64 build host only; never run on the Mac.
set -euo pipefail
[[ $# == 1 ]] || { echo "Usage: $0 NEW_PAYLOAD_DIRECTORY" >&2; exit 2; }
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
. /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 && "$(uname -m)" == x86_64 ]]
[[ ! -e "$1" && ! -L "$1" ]]
mkdir -m 0700 "$1"
payload=$(realpath "$1")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ruby_version=$(cat .ruby-version)
[[ "$ruby_version" == 3.3.14 ]] || { echo "Update pinned Ruby source digest first" >&2; exit 1; }
curl -fsSL --proto '=https' --retry 3 "https://cache.ruby-lang.org/pub/ruby/3.3/ruby-$ruby_version.tar.gz" -o "$work/ruby.tar.gz"
printf '%s  %s\n' d0438ee291b0cacaf97c7a71df4c939d7f3265c8c2d1b8ffe27311f71fc680b0 "$work/ruby.tar.gz" | sha256sum -c -
tar -xzf "$work/ruby.tar.gz" -C "$work"
[[ ! -e /opt/lightek/ruby ]] || { echo "Use a clean build host (Ruby prefix already exists)" >&2; exit 1; }
sudo install -d -o "$(id -u)" -g "$(id -g)" /opt/lightek/ruby
(cd "$work/ruby-$ruby_version"; ./configure --prefix=/opt/lightek/ruby --disable-install-doc; make -j2; make install)
export PATH=/opt/lightek/ruby/bin:$PATH
gem install bundler -v 2.6.3 --no-document
tar -C /opt/lightek -czf "$payload/ruby-runtime.tar.gz" ruby
mkdir "$work/app"
# Use tracked sources only, not a developer's live working directory or private data.
git archive HEAD app bin blender cable config db docs docker integrations lib public script scripts services vendor .ruby-version Gemfile Gemfile.lock Rakefile config.ru | tar -x -C "$work/app"
rm -f "$work/app/config/credentials.yml.enc"
(
  cd "$work/app"
  export BUNDLE_PATH=vendor/bundle BUNDLE_FROZEN=true BUNDLE_WITHOUT=development:test BUNDLE_JOBS=2
  # Git credentials only in the bundle subprocess, never a global config or a guest image.
  if [[ -n "${LIGHTEK_GITHUB_TOKEN:-}" ]]; then
    GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0="url.https://x-access-token:${LIGHTEK_GITHUB_TOKEN}@github.com/.insteadOf" GIT_CONFIG_VALUE_0=git@github.com: GIT_CONFIG_KEY_1="url.https://x-access-token:${LIGHTEK_GITHUB_TOKEN}@github.com/.insteadOf" GIT_CONFIG_VALUE_1=ssh://git@github.com/ bundle install
  else
    bundle install
  fi
  unset LIGHTEK_GITHUB_TOKEN
  RAILS_ENV=production SECRET_KEY_BASE_DUMMY=1 REDIS_URL=redis://127.0.0.1:6379/15 LOCKBOX_MASTER_KEY="$(openssl rand -hex 32)" LIGHTEK_VAULT_MASTER_KEY="$(openssl rand -base64 32)" LLM_ENABLED=false bundle exec rails assets:precompile
  bundle check
  # Build caches and private Git transport metadata are not runtime dependencies.
  rm -rf .bundle vendor/bundle/ruby/*/cache tmp log storage
  find vendor/bundle -name .git -prune -exec rm -rf {} +
  find vendor/bundle/ruby -type d \( -name spec -o -name test \) -prune -exec rm -rf {} +
)
if [[ -n "${LIGHTEK_GITHUB_TOKEN:-}" ]]; then
  result=0; grep -rqlF -- "$LIGHTEK_GITHUB_TOKEN" "$work/app" || result=$?; [[ "$result" == 1 ]] || { echo "Credential scan did not pass" >&2; exit 1; }
fi
unset LIGHTEK_GITHUB_TOKEN
packages/lightek-linux/build-site-deb.sh 0.2.0~lab1 "$work/app" "$payload/site.deb"
packages/lightek-linux/build-agent-deb.sh 0.2.0~lab1 "$payload/agent.deb"
# Pin release tags, record resolved immutable image IDs. No inference model is downloaded.
minio=quay.io/minio/minio:RELEASE.2025-09-06T17-38-46Z
mc=quay.io/minio/mc:RELEASE.2025-08-13T08-35-41Z
media=lightek/studio-media-ingest:$(git rev-parse --short HEAD)
docker pull --platform linux/amd64 "$minio"
docker pull --platform linux/amd64 "$mc"
docker build --platform linux/amd64 -f docker/studio-media/Dockerfile.ingest -t "$media" .
for image in "$minio" "$mc" "$media"; do
  [[ "$(docker image inspect --format '{{.Architecture}}' "$image")" == amd64 ]]
done
printf 'MINIO_IMAGE=%s\nMC_IMAGE=%s\nSTUDIO_MEDIA_IMAGE=%s\n' "$(docker image inspect --format '{{.Id}}' "$minio")" "$(docker image inspect --format '{{.Id}}' "$mc")" "$(docker image inspect --format '{{.Id}}' "$media")" > "$payload/cloud-images.env"
docker save "$minio" "$mc" "$media" | gzip -1 > "$payload/images.tar.gz"
git rev-parse HEAD > "$payload/source-revision"
(cd "$payload"; sha256sum ./* > payload.sha256)
