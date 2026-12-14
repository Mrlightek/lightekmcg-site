# Nevaeh objective execution

Nevaeh recognizes three conversational objectives and saves a two-step plan in Workforce & Goals. Converse previews the plan. Operate saves it for review. Start runs the saved plan. Activity shows the originating action, its goal and the individual worker receipts. Use `/goal show ID` to see the completed brief, diagnosis or draft confirmation. A paused goal can resume through Workforce & Goals or `/goal resume ID`.

| Objective | Example request | Verified output |
| --- | --- | --- |
| Executive briefing | Review business operations for sales lead #12 and marketing slot #18 and produce an executive briefing. | A brief grounded in the specified CRM lead and marketing publication slot, with live status, revision and schedule evidence in the receipt |
| Missing website page | Investigate why page /about is not visible on website #3. | The CMS page is unpublished or the slug has no CMS page. If the CMS shows a published page, the investigation stops without asserting a cause. |
| Retained design to draft | Create a website draft titled "Services" using saved design #7 on website #3. | An editable, unpublished page. The receipt records the source Studio release, CMS change, page ID, slug and verified section count. |

Use IDs available to the signed-in account. Nevaeh can infer the website from the current dashboard context or host when authorized. Draft creation requires an active website delegation, the existing site package permissions and an owned, released Studio design. The composer preserves supported native blocks, their order, content, anchors and section styles. Page-level themes, custom HTML and starter sections are outside this objective.

Each goal step uses the existing operating action, worker and signed-in account. The Goal runner resolves dependency references from the committed worker report journal. A reasoning step becomes reusable only after live validation and database commit. The next step rechecks evidence against the current record or design revision. Procedure reuse binds current inputs and repeats authorization and outcome validation. A previously generated page that has since been published cannot satisfy a draft request. A stale source, revoked delegation or inconclusive diagnosis blocks the goal. An interrupted run resumes from its verified checkpoint and a fresh goal can re-evaluate an objective whose source changed.

## PostgreSQL evidence

All three demonstrations used saved records in an isolated PostgreSQL 17 database. The briefing test paused after accepting the first worker report, started a separate Ruby process with the same database and journal, and completed the original goal with the original first-step run and action IDs. That process then ran the same objective with a different CRM lead and publication slot. The other tests changed both the investigated page and the design used to create a second CMS draft. Every changed-input run recorded validated procedure reuse with a prior receipt ID and zero solver calls. The CMS test also checked source section content, the unpublished flag, replay after a publish, and delegation revocation. The suite rejects foreign websites, foreign design releases, direct dispatch of goal-only targets and diagnoses based on stale evidence.

| Objective | Solver path ms, first → reuse | Ruby worker CPU ms, first → reuse | Worker wall ms, first → reuse | PostgreSQL commit ms, first → reuse |
| --- | ---: | ---: | ---: | ---: |
| Executive briefing | 137.44 → 0 | 292.89 → 264.03 | 367.18 → 332.32 | 1.42 → 1.33 |
| Website investigation | 40.85 → 0 | 80.67 → 80.12 | 101.35 → 99.46 | 1.26 → 1.51 |
| Website draft | 108.28 → 0 | 147.63 → 124.10 | 182.70 → 152.84 | 1.34 → 1.26 |

Each number is the median of five runs, summing the two operating workers per goal. The solver-path timer includes work executed inside the engine and overlaps the worker and validation timers. Ruby CPU excludes the PostgreSQL server process. The commit timer measures the client-side SQL `COMMIT` call. Worker wall time includes commits and receipt promotion. Separate procedure lookup totals were 3.86 → 2.64 ms for briefing, 2.43 → 2.59 ms for investigation and 3.13 → 4.08 ms for drafting. Changes in total time vary with database and process warmup. In this measurement the website investigation saved little worker CPU because reuse still reads and verifies the live CMS state.

Run the acceptance suites with Ruby 3.3 and the Rails 8 test dependencies, including `pg`, `calyx` and `liquid`. Point the suite at an isolated local PostgreSQL database with schema creation rights.

```sh
export NEVAEH_REASONING_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55432/postgres
NEVAEH_REASONING_BENCHMARK=1 ruby -I test/standalone/support/reasoning_postgres \
  -e 'ARGV.shift(2).each { |file| require_relative file }' \
  test/services/nevaeh_os/reasoning_test.rb test/services/nevaeh_os/objectives_test.rb
```

The harness runs the real Rails services, authorization, worker jobs, reasoner, report journal, CMS composer and PostgreSQL writes. It substitutes the private dispatch transport and CMS renderer registration at their boundaries. It measures neither HTTP latency nor Sidekiq queue latency. Full application, deployed website and macOS acceptance remain open. The shipped objective vocabulary covers these three families and requires concrete records where the account context cannot resolve them.

## Readiness acceptance

The browser acceptance run uses Chromium against a loopback Puma process serving the real Nevaeh dashboard ERB, JavaScript, controller actions and PostgreSQL-backed services. It drives the chat composer and the Workforce & Goals controls. The harness replaces host authentication with a fixture actor, leaves Action Cable streaming and unrelated presence outside the test, and delivers persisted work items to the actual worker directly. The private CMS engine is represented by its table contracts, so the page and section changes are real database writes and the private CMS editor still needs acceptance on the native host.

The existing CI workflow for commit `814af29a394a5489cff32cdf8f29f36bdff8445a` could not start the full Rails test job. GitHub's App installation lookup returned HTTP 404 for `lightekmcg/dymond_bank` while requesting a token for the required locked dependency repositories. Locally, `bin/rails runner` failed in Bundler before Rails initialization because `lightekmcg/marlon` at `824f2e48a27669a61de2d1297684a9e20b6a4c8b` was unavailable to the checkout. The GitHub connector also returned 404 for that pinned source lookup, and unauthenticated HTTPS Git could not authenticate. Native acceptance requires a checkout with read access to the locked private dependencies, or a CI App installation that can mint the existing Contents-read token for those repositories. [Full Rails CI run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49328735701)

Run the controller-backed browser acceptance with the same isolated local PostgreSQL URL as above. It also needs Puma, Node, Playwright and Chromium. Set `CHROMIUM_PATH` for a system Chromium or use Playwright's installed browser.

```sh
ruby test/standalone/support/reasoning_postgres/objective_http.rb
```

The script boots and restarts the dashboard fixture against the same committed database and worker journal. Its output includes the old and new process IDs, the accepted checkpoint action ID, per-request browser HTTP timings and per-action worker timings. Sidekiq latency, full application restart and native Intel macOS acceptance require their actual environments.

One Linux x86-64 browser run completed all three objectives and repeated each with different inputs. It preserved checkpoint action #3 while restarting the dashboard fixture process. It also confirmed that tenant denial, stale live page evidence, replay after publishing and revoked delegation were handled through the dashboard flow. The completed briefing rendered in chat and on the goal card. The draft card exposed the native CMS link, and the database check changed its heading while preserving the retained source design and unpublished state.

| Layer | Samples | Median ms | Maximum ms |
| --- | ---: | ---: | ---: |
| Browser HTTP for chat requests | 40 | 26.04 | 550.64 |
| Browser HTTP for action polling | 69 | 17.19 | 382.63 |
| Browser HTTP for Workforce & Goals reads | 77 | 299.52 | 1106.58 |
| Operating worker wall time | 41 | 83.98 | 294.92 |
| Operating worker Ruby CPU | 41 | 62.54 | 231.32 |
| Worker PostgreSQL commit | 41 | 0.73 | 3.18 |

HTTP timings measure requests through Chromium to loopback Puma. Worker measurements begin after fixture process startup and exclude browser polling and queue delay. These samples come from one acceptance run and include initial and reused work, goal controls and readbacks. Workforce board reads were the slowest measured HTTP path.

### CI installation recovery

On PR #529's full Rails test job for `03a35aadbdea4ad09f30ed6028b7db47a11a6edd`, the credential-presence check passed. The token action received HTTP 404 at `GET /repos/lightekmcg/dymond_bank/installation` before Bundler ran. GitHub's signed-in organization settings showed **No installed GitHub Apps**, while **Registered GitHub Apps** listed **LightekMCG CI** (`lightekmcg-ci`). Both pinned commits opened in the owner's GitHub session. Registration and owner access are present. The app still needs a repository installation under `lightekmcg`. The app's permission editor required GitHub access confirmation, so its current grant and the identity behind the masked Actions credentials were not independently inspected. [CI run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49356034370) · [Organization installations](https://github.com/organizations/lightekmcg/settings/installations) · [Registered CI App](https://github.com/organizations/lightekmcg/settings/apps/lightekmcg-ci)

The organization owner can open the registered **LightekMCG CI** app, confirm its repository **Contents** permission is **Read-only**, then select **Install App → lightekmcg → Only select repositories**. Include this exact repository set from the CI request and lockfile:

- `dymond_bank`, `dymond_booking`, `dymond_catalog`, `dymond_compute`, `dymond_dash`, `dymond_dispatch`, `dymond_kb`
- `dymond_site`, `dymond_studio`, `dymond_theme`, `lightek_kernel`, `lightek_ui`, `marlon`

If an installation appears before the owner acts, use **Installed GitHub Apps → Configure → Repository access** on that installation and review the same list. In `Mrlightek/lightekmcg-site` under **Settings → Secrets and variables → Actions**, confirm `LIGHTEK_CI_APP_ID` and `LIGHTEK_CI_APP_PRIVATE_KEY` identify the same registered app and are available to this repository. The workflow accepts the App ID as a secret or a variable and expects the private key as a secret. When both an ID secret and variable are set, the secret takes precedence. Keep the existing token action and pinned Git sources. [GitHub installation settings documentation](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps) · [Actions settings](https://github.com/Mrlightek/lightekmcg-site/settings/secrets/actions)

After installing the app, rerun the latest **CI** run on #529. Check that **Create Lightek private dependency token** succeeds, Bundler checks out the locked sources and the native `test` job prepares and migrates PostgreSQL, then runs the focused Nevaeh and CMS tests, the Rails suite and the separate system suite. In the authorized staging checkout, use the same lockfile and run `bundle check`, `bin/rails zeitwerk:check` and the Nevaeh reasoning and objective tests. Start the normal Rails and Sidekiq processes against staging storage, PostgreSQL and Redis. Then create an unpublished draft through the Nevaeh conversation and Workforce goal as an authorized test account. Follow **Open website pages**, find the generated slug, edit one heading through the CMS editor, save and reload. Verify the new heading, verify the page is still unpublished, and compare the original Studio design release and its content with the baseline from before the edit. Run pause and restart acceptance against the same staging database and worker journal before marking the PR ready.

### Native Rails acceptance after granting Contents read

The CI App issued the private dependency token, Bundler installed the locked dependencies and the full Rails application booted against PostgreSQL 16. The focused native run passed 24 tests with 587 assertions and no skips. It submitted objectives through authenticated Rails requests to Nevaeh, exercised Workforce goal controls and readback, and ran the decision and execution jobs against the database. MFA was enforced with a disposable test key. A newly booted Rails process resumed the paused briefing with the original completed action and run IDs. The CMS test saved and reopened a generated draft in the DymondDash editor, verified the page was still unpublished and compared the source Studio document and releases with their original contents. [Native Rails CI run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49384102268/job/151990364366)

The focused acceptance times Rails Rack requests and worker execution separately. The requests are in-process and worker delivery is explicit. Live Puma and Sidekiq queue timing, a web server restart with active workers, and Intel macOS verification still require their own environments.

### Workforce board query profile

The same isolated Rails controller and PostgreSQL schema were profiled before and after batching. Each run seeded six completed goals, two per objective family, and twelve worker tasks. The figures use nine warmed in-process Rack requests per version. Browser timing and real production traffic are outside this comparison.

| Median per Workforce request | Before | Batched |
| --- | ---: | ---: |
| Controller response time | 395.56 ms | 333.84 ms |
| SELECT events, including Active Record cache hits | 450 | 351 |
| SELECTs sent to PostgreSQL | 365 | 273 |

The profile showed per-role task counts, per-worker latest-run and action lookups, and lazy loading of goal steps. The board now counts tasks by role in one query, selects one latest run ID per displayed worker and loads the run and action rows in batches. It also preloads the associations for the existing 30-goal slice. Worker tasks retain their existing 100-row limit and descending ID order. Current authorization and evidence checks still run, including for closed goals. This change leaves execution, checkpoint validation, receipt eligibility and cache lifetime untouched.
