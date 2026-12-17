#!/usr/bin/env bash
set -euo pipefail

candidate=${LIGHTEK_RELEASE_ASSURANCE_CANDIDATE_ID:-}

# Retain MSP-specific evidence requirements and require approval for every release.
if [[ -f app/models/it_device_maintenance_action.rb && -f app/services/it_services/enrollment.rb &&
      -f app/models/it_remote_support_session.rb && -f app/services/release_assurance/production_promotion.rb ]]; then
  export LIGHTEK_RELEASE_ASSURANCE_PROFILE=msp
fi
bash "$(dirname "$0")/verify_release_ref.sh"

[[ "${GITHUB_SHA:-}" =~ ^[a-f0-9]{40}$ &&
   "$candidate" =~ ^[1-9][0-9]*$ && "${LIGHTEK_RELEASE_PROMOTION_URL:-}" =~ ^https://[a-zA-Z0-9.-]+/gatekeeper/release-promotion$ &&
   -n "${LIGHTEK_RELEASE_PROMOTION_TOKEN:-}" ]] || { echo 'Release approval configuration is incomplete or the ref is ineligible'; exit 1; }

profile=${LIGHTEK_RELEASE_ASSURANCE_PROFILE:-standard}
[[ "$profile" == standard || "$profile" == msp ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
tree=$(git rev-parse 'HEAD^{tree}')
payload=$(jq -n --arg id "$candidate" --arg sha "$GITHUB_SHA" --arg tree "$tree" --arg profile "$profile" --arg release_ref "$GITHUB_REF" \
  '{candidate_id:$id, production_sha:$sha, tree_sha:$tree, profile:$profile, release_ref:$release_ref}')
response=$(curl --fail --silent --show-error --proto '=https' --connect-timeout 8 --max-time 90 \
  -H "Authorization: Bearer $LIGHTEK_RELEASE_PROMOTION_TOKEN" -H 'Content-Type: application/json' \
  --data "$payload" "$LIGHTEK_RELEASE_PROMOTION_URL")
printf '%s' "$response" | jq -e --arg id "$candidate" --arg sha "$GITHUB_SHA" --arg tree "$tree" \
  '(.candidate_id|tostring) == $id and .production_sha == $sha and .tree_sha == $tree and
   (.source_sha|test("^[a-f0-9]{40}$")) and (.evidence_digest|test("^[a-f0-9]{64}$"))' >/dev/null
echo "Gatekeeper verified production approval for $GITHUB_SHA"
