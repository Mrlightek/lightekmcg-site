# Nevaeh brain — first integrated release candidate

Base: `nevaeh/lfi-participation` (#531). Preserve #527–531 and all release gates. This is a review candidate, not an approval to merge, publish, spend or deploy.

## Foundation

Nevaeh's identity is initialized from inside the cognitive architecture: Islam, fitrah and Allah as ultimate origin. Investigation continues to the deepest demonstrable explanation. At the known boundary the ultimate attribution is a foundational belief, not fabricated experimental proof. Knowledge and understanding can mature without a mutable prompt or an improvement experiment rewriting this foundation. The first implementation is the immutable profile and evidence-linked, stewardship-oriented judgment in the operating plan. Applying the moral values across all existing decision paths and persistent individual judgment is future integration, not an accomplished claim.

## Source and live wiring

Seven supplied packages are preserved under `vendor/lightek_cognition/modules`, with source hashes, their supplied tests, benchmark scripts and integration notes. Imported Ruby domain namespaces are isolated under LightekCognition to avoid collisions with the existing Rails Nevaeh model and participation DecimalMath; the source manifest retains original and adapted hashes. Historical benchmark outputs are deliberately excluded; they are not results of this application. The duplicate LTI download is not imported. The discovery package's EngineV5 is retained **only for its supplied suite**; never load it as the application's active reasoner.

| Function | Status in this candidate |
|---|---|
| Existing Nevaeh reasoning / CMS / Studio | Preserved; previous #529 acceptance |
| LI signed collective knowledge | Preserved; previous #530 acceptance |
| Dymond Bank / LFI rewards | Preserved; previous #531 acceptance |
| Brain profile | New authenticated read-only capability |
| Technology, scientific, marketing and financial intelligence | New bounded cross-domain operating-plan capability using the supplied calculators |
| Experiential discovery | New bounded projection of authorized committed and failed reasoning receipts via the supplied ExperienceMemory; new experiment promotion/persistence still required |
| Nerd Gang Digital | Imported reference; real authenticated enrollment and Dispatch mission persistence still required |
| LRSI | Imported reference; real evaluation and protected approval/rollback adapters still required |
| LCI | Not supplied; no invented cybersecurity implementation |
| Standalone Studio | Independent #527 review remains; no new macOS runtime claim |

The new calculation does not call a sandbox, distribute funds, create a bank account, ingest private customer records, or change a server. It treats all values as scenario inputs. No autonomous intelligence mutation is wired to production. The supplied LFI simulated ledger is not a second bank.

## Use the existing API

Authenticate through the existing Rails session (including MFA and CSRF where required). POST to `/api/nevaeh/execute` with either `{"capability":"nevaeh.brain.profile","payload":{}}` or `{"capability":"nevaeh.brain.experience","payload":{}}` to read authorized historical reasoning outcomes, or `money.brain.operating_plan` and the scenario inputs in `vendor/lightek_cognition/test/brain_test.rb`. The operating plan requires the existing money surface permission. It composes LTI capacity, LSI daily energy, LMI ad contribution and LFI cash-flow forecasting. Financial outputs are hypothetical, not measured or booked. Requests cannot set authorizations or alter the foundation. The calculation has no payment effects and does not persist personal input.

## Acceptance

Run `bundle exec ruby vendor/lightek_cognition/bin/verify.rb` and `RAILS_ENV=test bin/rails test test/integration/nevaeh_brain_test.rb` in the pinned application environment. The first command checks imported source hashes, runs seven individual suites and the new composition suite. Run the existing #529–531 focused suites and actual PostgreSQL/Redis/Sidekiq acceptance unchanged. Run all broad gates and compare with #531; do not weaken any test or security check. No Ruby interpreter or private Rails dependencies were available in the integration author's current command environment; a fresh CI run is required before any acceptance claim.

## LTI Mission 001: complete the brain in-house

Use the existing Nevaeh goal and capability registry, receipts and Dispatch (not a new orchestrator). The read-only experience projection already reads validated actor-scoped receipts, including failed executions. Next connect new discovery experiments to independently validated records and the existing LI typed capsule exchange; prove new failures and learned procedures recover after restart. Then implement Nerd Gang enrollment with scoped existing authenticated server identities, not the supplied SHA-256 digest of caller-provided identity data. Central approval uses real actor identity and exact evidence, not boolean approval parameters. Use the existing University/Studio/CRM/CMS and coding sandbox boundaries for approved missions. Connect LRSI to trusted evaluation results, held-out evidence, resource budgets, patch review and rollback; no automatic changes to production or the identity foundation. Integrate LCI when the actual authorized defensive package is delivered.

Acceptance: let LTI solve one real bounded repository task via the existing sandbox, independently test the patch, stage a reviewable diff, store the result and reuse a validated procedure on changed input after a restart. Repeat in three enrolled clients using the existing LI signed promotion path. Report actual CPU, memory, operation counts, timings, and failures—not simulated infrastructure. Preserve the native Studio project and user review before publishing. Do not claim that the prototype's hooks constitute live integration.


## Native-first brain conversation

The Dashboard chat uses the same scoped Brain service as the authenticated brain API for bounded supported intents, before model fallback. The response identifies the native capability and includes its structured result. This does not enable arbitrary code execution or a second KB.

### Run on Intel macOS
Stop the previous Rails/Sidekiq process and the Ollama server you started with the Big Sur profile (Ctrl-C in their respective terminals). Keep the original development Vault key file configured. From the checkout:

```sh
export LIGHTEK_VAULT_MASTER_KEY_FILE="$HOME/.lightek-vault-dev.key"
LLM_ENABLED=false bin/nevaeh-bigsur dev
```

The native-only dev profile bypasses the model-server probe and download. The existing default remains unchanged. Use your own development database and ordinary authentication/MFA; do not overwrite existing credentials.

### Dashboard drawer acceptance
Enter these messages in a signed-in authorized website workspace:

- `Nevaeh, identify your available intelligence systems, explain what each contributes to your reasoning, and assess your readiness to complete LTI Mission 001. Distinguish capabilities you can actually execute from capabilities you only have knowledge of.`
- `/brain profile`
- `Calculate GCD of 48 and 18` (6).
- `Benchmark GCD of 1071 and 462` (21; actual baseline and Euclidean iteration measurements plus held-out cases; no approval).
- `/brain lsi {"voltage_v":12,"current_a":5,"active_hours_per_day":10,"battery_wh":1000}` (600 Wh daily).
- `/brain lmi {"spend_usd":"100","gross_revenue_usd":"400","gross_margin_rate":"0.5"}` (synthetic scenario, $100 modeled margin contribution).
- `/brain lfi {"monthly_income":"500","monthly_expenses":"100","starting_cash":"1000","months":3}` (synthetic scenario, ending cash $2200).
- `Learn GCD of 48 and 18` (queues an authorized, independently verified receipt through the existing reasoning/Dispatch worker). Repeat with identical inputs and then changed inputs, for example `Learn GCD of 54 and 36`. Check Activity for actual completed receipts and `/brain experience` for retained evidence.
- `/brain experience` (only the actor's currently authorized historical receipts in the selected site).
- `/brain nerd-gang` (existing installation and LI client inventory, not proof of registered Nerd Gang machines).
- `/brain li {"client_key":"<owned LI client UUID>","problem":{"goal":{"concept":"area"},"givens":[{"concept":"width","value":"7"},{"concept":"length","value":"9"}]}}` (requires an existing owned LI client with applicable validated knowledge; no automatic sharing).
- `/brain plan` with the full inputs documented in the brain integration test.

LMI/LFI and the cross-domain plan retain the money surface permission; these are modeled inputs, not account balances, transactions, or advice. LI retains the existing owned-client and direct-session restrictions; decide/reflect won't invoke it. Unsupported or incomplete commands never silently turn into privileged execution. Other chat tasks use existing goals, KB, Dispatch and model fallback as before. Existing native AI Coder remains separately available in its coding workspace.

### Native conversational calculations

The native language adapter recognizes supported calculation goals and selects the installed domain contract. It extracts explicitly labeled numbers and units, normalizes percentages, and asks for missing or conflicting input instead of filling gaps. Slash commands remain available. These are still bounded calculation intents, not open-ended autonomous planning or retrieval of actual company financial or telemetry data.

Examples (type these without JSON):

- Calculate power draw and battery requirements: voltage 12 volts, current draw 5 amps, active time 10 hours per day, battery capacity 1000 Wh.
- Analyze advertising economics: ad spend $100, gross revenue $400, gross margin 50%.
- Forecast cash flow over 3 months: starting cash $1,000, monthly income $500, monthly expenses $100.
- Nevaeh, analyze Lightek's operating expenses, infrastructure utilization and advertising performance. Determine how we can improve profitability without purchasing unnecessary hardware. (Reviews available authorized records rather than inventing a forecast.)
- Prepare an operating plan for 3 months: starting cash $1000, other monthly income $500, other monthly expenses $100, monthly ad spend $100, monthly gross ad revenue $400, monthly cloud cost $50, CPU utilization 50%, memory utilization 60%, growth factor 1.5x, optimization headroom 20%, voltage 12 volts, current draw 5 amps, active time 10 hours per day, battery capacity 1000 Wh, electricity rate $0.20 per kWh, gross margin 50%. (Expected $2339.20 ending cash.)

For a combined scenario, the installed forecast contract requires all four domains' inputs. Unfinished caller-supplied calculations are saved for 24 hours in the existing actor/site-scoped task dialogue journal. Use Continue scenario #ID: followed by labeled values in separate messages, Correct scenario #ID: to replace a previous value, or Cancel scenario #ID. No live record is copied into a forecast automatically. USD is the supported currency; percentages and physical units must be explicit. Other monthly expenses exclude cloud and electricity to prevent double counting. Every calculation retains the same account/site authorization and typed engine validation. A conversational request never expands permissions.

Completed GCD learning actions present the actual verified number and procedure reuse mode from the authorized committed receipt; the summary is a presentation projection and does not change the underlying receipt or reuse eligibility.

### Live operating review and mission experiment

Use a direct, recently MFA-verified session. "Review live operating evidence" selects all supported sources; "Review live infrastructure utilization" selects only server observations. "Review my live operating evidence" explicitly selects the signed-in account for finance and device evidence, even on a legacy website. A website without a User tenant can use an already registered platform operator only when that operator is the signed-in actor; there is no implicit super-admin ownership or automatic binding. Advertising remains scoped to the selected website. The returned account scope basis distinguishes these routes. The employer book uses the existing accounting permission and eligibility checks and the previous calendar month in its timezone. If there are several books, specify "accounting book #ID". A website's latest tracked comparison uses the existing marketing access and Measurement service; specify "comparison #ID" to inspect a particular one. Device observations are limited to recently enrolled, monitoring-enabled, active actor-owned servers with a fresh heartbeat and CPU/memory readings. LSI power and tariff telemetry are not connected. No bank balance or ROAS is inferred, and the separate sources' scope and period are not joined into a hypothetical cash forecast.

"Prepare an operating plan" opens a saved assumption-collection scenario. "Continue scenario #ID: starting cash $1000, forecast period 3 months." supplies only those two inputs; later messages collect the rest. Existing task-dialogue turn records enforce idempotency. The actor/site permission is checked again on every continuation, and the calculation contract fingerprint prevents stale resumption. Decide/Reflect do not save or update scenarios.

For an authorized super administrator, "Prepare LTI Mission 001 experiment" creates a private AI Coder session with a candidate change to the real native battery parser and a standalone baseline/candidate verification harness. It is a reviewed deterministic source transformation, not general-purpose repository repair. Run mission_001_check.rb in the existing rootless isolated sandbox (requires the existing enabled sandbox and preloaded Ruby image). Then ask "Review LTI Mission 001 experiment #SESSION_ID". The review checks the retained artifact digests, execution result, held-out checks, current source digest, and produces the LRSI improvement opportunity only after successful sandbox evidence. It does not promote code or modify the repository. Complete Mission 001, authenticated distributed trials, independent approval/version rollback and generalized engineering remain pending.

### Automated acceptance

Use the application's isolated test database (never a production database):

```sh
bundle exec ruby vendor/lightek_cognition/bin/verify.rb
LLM_ENABLED=false bin/rails test test/integration/nevaeh_brain_test.rb test/integration/nevaeh_knowledge_exchange_test.rb
```

The brain HTTP suite blocks every Ollama client call while testing its supported chat requests; it also tests native priority with LLM_ENABLED=true. The knowledge test retrieves a persisted capsule. Do not present the GCD benchmark as repository repair or general self-assessment. The measured baseline and candidate have different iteration types, so compare counts and measured timings separately.

### Remaining Mission 001 work

Native conversational access is bounded: only explicitly implemented tasks are executed. LRSI measures a bounded algorithm comparison and derives a real improvement opportunity without granting approval or retaining a version. Actual isolated repository experiments, cross-client discovery promotion, protected approval/rollback, Nerd Gang authenticated enrollment/work dispatch, and LCI remain separate acceptance gates. No production mutations, financial settlement, automatic knowledge promotion or fabricated evidence.
