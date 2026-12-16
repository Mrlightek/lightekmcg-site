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

### Automated acceptance

Use the application's isolated test database (never a production database):

```sh
bundle exec ruby vendor/lightek_cognition/bin/verify.rb
LLM_ENABLED=false bin/rails test test/integration/nevaeh_brain_test.rb test/integration/nevaeh_knowledge_exchange_test.rb
```

The brain HTTP suite blocks every Ollama client call while testing its supported chat requests; it also tests native priority with LLM_ENABLED=true. The knowledge test retrieves a persisted capsule. Do not present the GCD benchmark as repository repair or general self-assessment. The measured baseline and candidate have different iteration types, so compare counts and measured timings separately.

### Remaining Mission 001 work

Native conversational access is bounded: only explicitly implemented tasks are executed. LRSI measures a bounded algorithm comparison and derives a real improvement opportunity without granting approval or retaining a version. Actual isolated repository experiments, cross-client discovery promotion, protected approval/rollback, Nerd Gang authenticated enrollment/work dispatch, and LCI remain separate acceptance gates. No production mutations, financial settlement, automatic knowledge promotion or fabricated evidence.
