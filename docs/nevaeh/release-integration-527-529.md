# Studio and Nevaeh owner review

## Merge sequence and scope

| Review | Verified source | Target | Owner action |
| --- | --- | --- | --- |
| [#527](https://github.com/Mrlightek/lightekmcg-site/pull/527) | `44bd35180135c065a1db0173be5ee19290a68e84` | `studio/standalone-desktop` | Review and merge independently on the desktop line after the Mac review. |
| [#528](https://github.com/Mrlightek/lightekmcg-site/pull/528) | `4732e639d04891961160242ebaa7dbb0dd7da85d` | `develop` | Review the Rails resource model, indexes, import and tenant boundaries first. |
| [#529](https://github.com/Mrlightek/lightekmcg-site/pull/529) | `b078d4c19529252df5352b2631f232fe4bf214ed` | `studio/persistent-cpu-resources` | After #528 lands, retarget #529 to `develop`, verify the diff and rerun acceptance before approval. |

Use a merge commit for #528 if repository policy permits. That preserves the exact parent already carried by #529. If policy requires a squash or rebase, replay only the commits after #528's original head onto the new `develop` and recheck patch equivalence before approving #529. Preserve the #528 branch until the retarget is reviewed. Keep all three original PRs available for owner approval.

The standalone base contains 333 files under `studio-desktop`. The Rails develop base contains none there. The Rails stack adds 40 Studio files, and all 40 have identical Git blobs on #527. #527 separately adds the desktop app wiring, build packaging, and desktop HTTP acceptance around those shared files. The release ships a desktop build and a Rails deployment from their existing lines. A wholesale merge of the desktop branch into Rails would include unrelated application commits. The saved still handoff is the checked manifest and assets using [the existing import task](../studio-persistent-resources.md#import-an-existing-export). Local retrieval continues without a Rails host or an inference runtime. Rails is the authoritative store for Nevaeh's server-side procedures, goals and worker receipts. The desktop artifact does not establish that the standalone branch's other Cloud routes are deployed on Rails.

On an authorized Rails deployment after the owner merges, run its existing database migration process before restarting Puma and Sidekiq. Review the resource index migration from #528 and the committed receipt index migration from #529. Use an authorized workspace in the Nevaeh dashboard, preview a website diagnosis, start the reviewed goal in Workforce, and inspect its receipts. Repeat with a different unpublished page and check that validated procedures were reused. Verify a generated CMS draft remains unpublished. Use test records for release smoke checks.

## Live release evidence

[The Linux release acceptance run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49408286236/job/152076305235#step:11:1) used a full Rails app under Puma, PostgreSQL 16, Redis 7 and a separate Sidekiq 8 worker. It completed the real MFA challenge, exercised the dashboard over loopback HTTP, and advanced the existing goal sweep on the isolated queue. It stopped worker PID 3835 after a committed checkpoint, retained the queued tick in Redis, and resumed under PID 3933 with checkpoint run 22 and action 628 unchanged. A different page reused both validated procedures with zero solver time. The same run generated an executive briefing from saved CRM and marketing records, saved a native CMS edit, and verified that the CMS draft stayed unpublished and its original Studio release stayed identical.

| Measure | Samples | Median | Maximum |
| --- | ---: | ---: | ---: |
| Loopback HTTP round trip | 15 | 44.32 ms | 275.77 ms |
| Redis queue wait through Sidekiq | 43 | 2.34 ms | 4,017.41 ms |
| Sidekiq job execution | 43 | 48.62 ms | See job log |

The queue maximum includes deliberately stopping and replacing the worker. The timings describe the isolated acceptance run. The focused Nevaeh and native CMS suite passed 24 tests and 587 assertions. The full Rails Studio resource suite passed two tests and 25 assertions, including native PostgreSQL and Active Storage import and retrieval of the retained CPU still.

## Intel Big Sur installation and acceptance

Use the [Intel build run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49408662387). Download its **Lightek-Studio-Intel-Review** artifact from GitHub Actions after the package step succeeds. The build is ad-hoc signed for inspection. A Gatekeeper rejection requires the normal trusted source build or a Developer ID signed and notarized distribution. Leave Gatekeeper enabled.

Install Python 3.12 from the [python.org macOS installer](https://www.python.org/downloads/release/python-31210/). It is required by the current local Studio bridge. Run these commands in Terminal on the Intel Mac. They use a side-by-side review app, so the installed Studio app and project data stay available.

```bash
set -e
test "$(uname -m)" = x86_64
test "$(sw_vers -productVersion | cut -d. -f1)" = 11
/usr/local/bin/python3 --version

review="$(mktemp -d)"
unzip -q "$HOME/Downloads/Lightek-Studio-Intel-Review.zip" -d "$review"
(cd "$review" && shasum -a 256 -c Lightek-Studio-Intel-Review.zip.sha256)
ditto -x -k "$review/Lightek-Studio-Intel-Review.zip" "$review/unpacked"
app="$review/unpacked/Lightek Studio.app"
codesign --verify --strict "$app"
file "$app/Contents/MacOS/LightekStudio"
test "$(defaults read "$app/Contents/Info" LSMinimumSystemVersion)" = 11.0
mkdir -p "$HOME/Applications"
destination="$HOME/Applications/Lightek Studio Review.app"
test ! -e "$destination"
ditto "$app" "$destination"
open "$destination"
# After accepting the normal launch and closing Studio, verify the GPU.
"$destination/Contents/MacOS/LightekStudio" --verify-metal
```

For a clean resource acceptance library, use an existing authenticated repository checkout. Start Studio with the temporary fixture directory, then close it and repeat with the same directory. In Character Creator, use **Saved resources** to open the retained still. Verify the same record survives the restart and a new assembly leaves the original intact. The automated HTTP test exercises the restart, unauthenticated rejection, PNG checksum, revision and assembly behavior without any models or inference executable.

```bash
source_review="$(mktemp -d)"
git fetch origin studio/persistent-cpu-desktop
git worktree add --detach "$source_review/source" 44bd35180135c065a1db0173be5ee19290a68e84
cd "$source_review/source"
/usr/local/bin/python3 studio-desktop/test/studio-asset-library.py
/usr/local/bin/python3 studio-desktop/test/studio-asset-library-http.py
cp -R studio-desktop/test/fixtures/chibi-cpu-benchmark "$source_review/assets"
CHIBI_LIBRARY="$source_review/assets" \
LIGHTEK_RENDER_QUEUE="$source_review/queue" \
LIGHTEK_CHUNK_DIR="$source_review/chunks" \
  "$HOME/Applications/Lightek Studio Review.app/Contents/MacOS/LightekStudio"
```

If a local build is required and the Mac runs macOS 11.3 or later, use [Xcode 13.2.1](https://developer.apple.com/documentation/Xcode-Release-Notes/xcode-13_2_1-release-notes) for the local build attempt. With Xcode installed as `/Applications/Xcode.app`, run this from the desktop source worktree:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
  bash studio-desktop/macos/Build-Lightek-Studio.command --verify-metal
```

The optional CPU inference setup has its own [install and model verification commands](https://github.com/Mrlightek/lightekmcg-site/blob/44bd35180135c065a1db0173be5ee19290a68e84/studio-desktop/chibi_cpu/INSTALL.md). Review those model licenses before download. Fixture acceptance measures saved asset integrity and reuse. Run the native Metal and CPU inference checks on the actual Mac before reporting Big Sur runtime acceptance.

## Inherited CI

The paired #528 and #529 investigation identified every remaining failing Rails and system test name on the base. The last verified #529 snapshot had 126 Rails failures and 36 errors, and 12 system failures and 35 errors. Brakeman found the same 46 warning fingerprints on both branches. The #529 change added no RuboCop offenses. Full CI remains a distinct release review item. [Paired CI results](pr-529-ci-readiness.md)
