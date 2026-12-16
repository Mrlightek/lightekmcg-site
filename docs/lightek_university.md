# Lightek University

LightekMCG loads the standalone gem from `vendor/gems/lightek_university` through Bundler. Its Ruby runner replays GIMP palette, CAD DXF, JS motion and PNG export labs. Run the application migrations before enabling use. The in-repository Docker image includes Node for the JS step. For a native worker, install Node and point `LIGHTEK_UNIVERSITY_NODE` at it if needed.

Set `LIGHTEK_INTELLIGENCE_ENGINE_VERSION` to the deployed engine version on the web host and worker. Configure the Ed25519 issuer PEMs under `lightek_university.signing_key` and `lightek_university.verification_key` in Rails encrypted credentials. A worker can instead read them through `LIGHTEK_UNIVERSITY_SIGNING_KEY_FILE` and `LIGHTEK_UNIVERSITY_PUBLIC_KEY_FILE`. Keep the signing key on the issuer worker and pin the public key on verification hosts. University jobs use the `lightek_university` Sidekiq queue.

## Submit and review

| Method and path | Behavior |
| --- | --- |
| `GET /dashboard/university` | Catalog and the signed-in learner's latest assessment receipts |
| `POST /dashboard/university` | Queue an assessment using a stable request key, lab ID and manifest-relative UTF-8 input files |
| `GET /dashboard/university/:id` | Read a receipt, including branch feedback and any credential |
| `GET /dashboard/university/:id/evidence?path=telemetry.json` | Download a file from an owned assessed attempt |

Use the signed-in Rails session and its CSRF token for submission. The POST body takes `lab_id`, `request_key`, `inputs` and an optional `learner_type` of `human` or `engine`. The inputs object maps the declared paths from the lab catalog to file contents. Engine submissions require the existing Lightek Intelligence training administration permission. The host supplies the account identity and deployed engine version. The same request key can retry delivery of the same submission without creating a second receipt. Use a fresh key for a revised submission.

Nevaeh handles `/university labs`, `/university status [ID]` and `/university engine [ID]`. Lightek Intelligence reads account-scoped engine observations through `NevaehIntelligences::UniversityFeedback.history(actor:, learner_type: "engine")` or the dashboard JSON endpoints with `learner_type=engine`. It can reuse failed check IDs and `should/*` drills as inputs for the next submitted attempt. `could/*` extensions become available after the baseline passes. Neural training and checkpoint activation remain in the existing reviewed training workflow.

Assessment feedback, raw evidence and signed credentials are committed in PostgreSQL. A row lock serializes duplicate delivery of one request. A separate ledger row lock serializes signature-chain appends across requests. Run `LightekUniversity.ledger.verify` from a configured Rails console to verify the chain. The migration creates a fresh Ruby ledger.

## Integration acceptance

With a disposable PostgreSQL database and Redis instance, prepare the host schema, set an isolated test issuer and engine version, and run a real Sidekiq process subscribed to `lightek_university`. The acceptance runner submits concurrent human and engine lab passes, a failed engine attempt and a replay; it verifies PostgreSQL evidence, the signed ledger, and the Nevaeh and Intelligence feedback paths.

```bash
RAILS_ENV=test bundle exec sidekiq -q lightek_university -c 2
RAILS_ENV=test LIGHTEK_UNIVERSITY_ACCEPTANCE=1 bin/rails runner script/lightek/university_acceptance.rb
```

Both commands must use the same disposable database, Redis URL, issuer key and engine version. The acceptance runner leaves its records available for inspection and checks that no other work added entries to its test ledger.

## Live workspace

Open `/dashboard/university/workspace` to choose a lab, upload or paste the
manifest's UTF-8 inputs, and submit them to the assessment queue. **Load starter
files** fills in the curriculum's reference inputs for a practice run with the real
grader. You can edit them before submitting. **Intelligence calibration** uses
the same flow for engine assessments and requires training administration access.

The workspace reads the signed-in account's receipts from the dashboard API.
It shows server scores, failed checks, remediation branches, extensions, telemetry
downloads, and issued credentials. A queued receipt remains available in recent
assessments, where it can be reopened or refreshed. The product-page simulators
continue to use demo state.
