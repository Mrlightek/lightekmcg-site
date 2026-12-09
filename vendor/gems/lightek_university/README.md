# Lightek University

`lightek_university` is a standalone Ruby gem for human and engine lab assessment. The gem requires Ruby 3.2+, Ruby OpenSSL with Ed25519, and a POSIX runtime. The bundled GIMP → CAD → JS → PNG labs also use Node.js for the JS timing adapter. GIMP and CAD applications produce the source formats and the bundled fixtures support headless replay.

```text
lightek_university/
├── lightek_university.gemspec
├── Gemfile
├── lib/
│   ├── lightek_university.rb
│   ├── lightek_university/
│   │   ├── assessment.rb
│   │   ├── branching.rb
│   │   ├── canonical.rb
│   │   ├── configuration.rb
│   │   ├── curriculum.rb
│   │   ├── files.rb
│   │   ├── ledger.rb
│   │   ├── manifest.rb
│   │   ├── png.rb
│   │   ├── rubric.rb
│   │   ├── runner.rb
│   │   ├── schemas.rb
│   │   ├── storage/file_store.rb
│   │   └── version.rb
│   └── generators/lightek_university/install/
│       ├── install_generator.rb
│       └── templates/
├── schemas/
│   ├── credential_ledger.schema.json
│   ├── lab_manifest.schema.json
│   └── telemetry.schema.json
├── curriculum/
│   ├── index.json
│   ├── inputs/
│   ├── manifests/
│   └── steps/
├── docs/
│   ├── curriculum.md
│   └── rails-8.md
└── test/assessment_test.rb
```

## Standalone

```bash
bundle install
bundle exec ruby -Ilib test/assessment_test.rb
gem build lightek_university.gemspec
```

```ruby
require "lightek_university"

issuer = OpenSSL::PKey.generate_key("ED25519") # Ephemeral issuer for this example

LightekUniversity.configure do |config|
  config.storage = LightekUniversity::Storage::FileStore.new("./tmp/lightek_university")
  config.signing_key = issuer
  config.verification_key = issuer.public_to_pem
  config.logger = Logger.new($stdout)
  config.feedback = ->(assessment) { puts assessment.fetch("telemetry_sha256") }
end

result = LightekUniversity.assess(
  lab_id: "LAB-PIPE-101-01", learner_id: "learner-42",
  learner_type: "human", engine_version: "1.0.0"
)
puts result.dig("telemetry", "score")
puts LightekUniversity.ledger.verify
```

Use `learner_type: "engine"` for the engine. Use a fresh state directory each time you generate an ephemeral issuer. Persistent deployments use the same issuer key through a host secrets provider. For an approved custom lab, use `manifest_path:` in place of `lab_id:`. Custom manifests resolve `inputs/` and `steps/` next to the manifest. Bundled manifests resolve those paths from the curriculum root.

## Host configuration

| Setting | Contract |
| --- | --- |
| `storage` | Object implementing `persist_evidence(digest:, files:)`, `read_ledger`, and `with_ledger` |
| `job_runner` | Callable receiving a serializable string-keyed hash with lab ID, learner ID, learner type, engine version, and optional submission reference |
| `logger` | Logger-like object supporting `info` with a block |
| `feedback` | Callable receiving a completed assessment, with a credential for passing results and nil otherwise |
| `submission_resolver` | Callable receiving a submission reference, lab ID and learner hash, and returning an authorized local directory containing `inputs/` |
| `signing_key` | Ed25519 private PEM, Ruby OpenSSL key, or zero-argument provider |
| `verification_key` | Trusted Ed25519 public PEM, Ruby OpenSSL key, or zero-argument provider. A signing deployment can derive it from the configured signer. |
| `runtime_paths` | Hash with `"ruby"` and `"node"` interpreter paths or executable names |
| `clock` | Callable returning a Time for the issuance timestamp |

The gem calls the feedback hook after persisting evidence and issuing any credential. Treat feedback delivery as at least once and deduplicate by `telemetry_sha256`. Keep learner identity and engine version bound to the authenticated host request. Pass an authorized submission reference to assess participant assets. Omit it to replay the curated reference fixture. The resolver should materialize an immutable submission owned by the learner for the selected lab.

A storage adapter receives relative evidence filenames and immutable bytes. It should store them durably and idempotently under the supplied digest, and return an evidence reference. `read_ledger` returns the exact JSONL bytes, or an empty string for a new ledger. `with_ledger` must serialize writers globally for that ledger and yield its committed bytes. The yielded block returns a pair containing either a canonical line to append or nil, followed by the return value. Commit the append before returning, preserve all existing bytes, and roll back on exceptions. The file adapter uses `flock` and atomic replacement. The database example uses an Active Record row lock.

## Assessment and ledger format

| Criterion | Maximum | Minimum |
| --- | ---: | ---: |
| Execution & Reproducibility | 25 | 20 |
| Pipeline & Handoff Integrity | 20 | 15 |
| Craft & Spec Fidelity | 25 | 18 |
| Edge Cases & Telemetry | 15 | 10 |
| Documentation & Packaging | 15 | 10 |

A passing assessment requires 80/100, every criterion minimum, and every telemetry gate. Each weighted check receives its points only if it passes in both runs. The runner uses fresh work directories, verifies adapter fingerprints, snapshots the selected inputs once, and checks the declared outputs by type, size, and optional exact digest. Each run has a SHA-256 digest over its artifact measurements and deterministic metrics. Threshold, gate, and replay failures emit the configured `should/*` drills. A baseline pass unlocks `could/*` extensions and any earned credit is recorded outside the baseline score.

Trusted standalone Ruby or JS adapters run in order and write `metrics.json` and the declared outputs into their working directory. The runner starts each adapter with a fixed locale and timezone and a step timeout. Supply reviewer-approved adapters from a controlled deployment. Put learner-executable code in a separate sandbox under a separate identity and keep signing in the trusted issuer process. Each assessment permits up to 64 MiB of selected inputs and 64 MiB of outputs per run.

Each distinct passing report has one signed lab credential. Graduation requires linked passes for the exact bundled lab versions and manifest hashes across all four stages of the selected track. Call `LightekUniversity.ledger.graduate(track:, learner_id:, learner_type:, engine_version:)` to issue it. Graduation links the source lab credential IDs and entry hashes. A stable credential ID makes identical issuance requests idempotent.

JSON records recursively sort UTF-8 object keys and use Ruby JSON primitive serialization with no extra whitespace. The issuer computes the entry hash over the UTF-8 payload before adding `entry_hash` and `signature`, then signs the raw 32 digest bytes. Signatures use padded Base64 and issuer IDs use the SHA-256 digest of the SPKI public key DER. The first entry has a null previous hash, and every subsequent entry links to its predecessor. Verify with a pinned public key. Preserve a known ledger head to check for tail removal with `verify(expected_head: "...")` when reviewing the checkpointed version. This gem defines its own credential canonicalization and does not open or migrate the earlier Node ledger format.

See [Rails 8 integration](docs/rails-8.md) and the [curriculum](docs/curriculum.md).
