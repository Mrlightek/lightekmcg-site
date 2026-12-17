#!/usr/bin/env bash
# Read-only guard shared by deployment and customer release publishing.
set -euo pipefail
fail() { echo "Release identity rejected: $*" >&2; exit 1; }
ref=${GITHUB_REF:-}
sha=${GITHUB_SHA:-}
[[ "$ref" =~ ^refs/heads/release/(v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$ ]] || fail "select release/vMAJOR.MINOR.PATCH"
version=${BASH_REMATCH[1]}
[[ "$sha" =~ ^[a-f0-9]{40}$ && "$(git rev-parse HEAD)" == "$sha" ]] || fail "checkout is not the requested commit"
final="refs/tags/$version"
# Query origin rather than trusting a local cached/moved tag. Prefer peeled
# annotated tags; lightweight tags also resolve to an exact commit.
refs=$(git ls-remote origin "$ref" "$final" "$final^{}" "refs/tags/$version-rc.*" refs/heads/staging)
lookup() { awk -v ref="$1" '$2 == ref { print $1 }' <<<"$refs"; }
[[ "$(lookup "$ref")" == "$sha" ]] || fail "release branch tip changed"
tag_sha=$(lookup "$final^{}")
[[ -n "$tag_sha" ]] || tag_sha=$(lookup "$final")
[[ "$tag_sha" == "$sha" ]] || fail "final tag missing or different"
matched=0
while IFS=$'\t' read -r object tag; do
  [[ "$tag" == "refs/tags/$version-rc."* ]] || continue
  suffix=${tag#"refs/tags/$version-rc."}
  [[ "$suffix" =~ ^[1-9][0-9]*$ ]] || continue
  peeled=$(lookup "$tag^{}")
  [[ -n "$peeled" ]] || peeled=$object
  if [[ "$peeled" == "$sha" ]]; then matched=1; break; fi
done <<<"$refs"
[[ "$matched" == 1 ]] || fail "no matching staging candidate tag"
staging=$(lookup refs/heads/staging)
[[ "$staging" =~ ^[a-f0-9]{40}$ ]] || fail "staging branch missing"
git fetch --no-tags origin refs/heads/staging
[[ "$(git rev-parse FETCH_HEAD)" == "$staging" ]] || fail "staging moved during verification"
git merge-base --is-ancestor "$sha" "$staging" || fail "release was not promoted through staging"
echo "Verified $version release branch, final tag and staging candidate at $sha"
