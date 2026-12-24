#!/usr/bin/env bash
# Package on a trusted target-architecture Ubuntu build machine, not the live server.
set -euo pipefail
[[ $# == 3 ]] || { echo "Usage: $0 VERSION PREPARED_APP_DIRECTORY OUTPUT.deb" >&2; exit 2; }
version=$1 source=$(realpath "$2") output=$3
dpkg --validate-version "$version"
[[ "$output" == *.deb && ! -e "$output" && ! -L "$output" ]] || exit 2
. /etc/os-release
[[ "$ID" == ubuntu ]] || { echo "Build on the intended Ubuntu release and architecture." >&2; exit 1; }
ruby -e 'abort "Ruby 3.3+ required" if Gem::Version.new(RUBY_VERSION) < Gem::Version.new("3.3")'
[[ -f "$source/Gemfile.lock" && -f "$source/config/application.rb" && -x "$source/bin/rails" && -d "$source/vendor/bundle" && -d "$source/public/assets" ]] || { echo "Supply a clean app tree with target-native gems and compiled assets." >&2; exit 1; }
# Reject live secrets, local bundle config, and VCS metadata. Caller must audit all payload contents.
if find "$source" \( -name .git -o -name .env -o -name '.env.*' -o -name master.key -o -name '*.key' -o -name '*.pem' -o -name .bundle -o -name '.netrc' \) -print -quit | grep -q .; then
  echo "Remove secret/config/VCS material from the staging tree before packaging." >&2; exit 1
fi
# Disallow symlinks escaping the application payload (native bundle may contain relative internal links).
python3 - "$source" <<'PY'
import os,sys
root=sys.argv[1]
for base,dirs,files in os.walk(root):
    for name in dirs+files:
        p=os.path.join(base,name)
        if os.path.islink(p) and os.path.commonpath([root,os.path.realpath(p)]) != root:
            sys.exit("Symlink escapes staging directory: "+p)
        if not os.path.islink(p) and not (os.path.isdir(p) or os.path.isfile(p)):
            sys.exit("Unexpected special file: "+p)
PY
root=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "$(dirname "$output")/.lightek-site.XXXXXX")
trap 'rm -rf "$work"' EXIT
d="$work/root"
app="$d/opt/lightek/site"
install -d "$d/DEBIAN" "$app" "$d/usr/lib/systemd/system" "$d/usr/bin" "$d/etc/lightek"
cp -a "$source"/. "$app/"
rm -rf "$app/tmp" "$app/log" "$app/storage"
ln -s /var/lib/lightek/site/tmp "$app/tmp"
ln -s /var/lib/lightek/site/log "$app/log"
ln -s /var/lib/lightek/site/storage "$app/storage"
chmod -R a+rX,go-w "$app"
arch=$(dpkg --print-architecture)
cat > "$d/DEBIAN/control" <<EOF
Package: lightek-site
Version: $version
Architecture: $arch
Maintainer: Lightek Media & Communications Group
Section: web
Priority: optional
Depends: ruby, ruby-bundler, libpq5, ca-certificates, postgresql-client, redis-tools, systemd, adduser, python3, ffmpeg
Recommends: lightek-cloud-brand
Description: Lightek Business Operating System (native service candidate)
 Rails web and Sidekiq worker services, provisioned separately from secrets.
EOF
install -m 0644 "$root/site/lightek-site-web.service" "$root/site/lightek-site-worker.service" "$root/site/lightek-site-studio-ingest.service" "$d/usr/lib/systemd/system/"
install -m 0755 "$root/site/lightek-site" "$d/usr/bin/lightek-site"
install -m 0755 "$root/site/postinst" "$d/DEBIAN/postinst"
install -m 0755 "$root/site/preinst" "$d/DEBIAN/preinst"
install -m 0755 "$root/site/prerm" "$d/DEBIAN/prerm"
install -m 0755 "$root/site/postrm" "$d/DEBIAN/postrm"
install -m 0644 "$root/site/site.env.example" "$d/etc/lightek/site.env.example"
install -m 0644 "$root/site/studio-ingest.env.example" "$d/etc/lightek/studio-ingest.env.example"
dpkg-deb --root-owner-group --build "$d" "$work/package.deb"
ln "$work/package.deb" "$output"
sha256sum "$output"
