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
