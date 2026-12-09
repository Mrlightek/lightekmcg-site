# Rails 8 integration

Add the gem to your host application's Gemfile. With a source checkout beside the host app, use a path entry. With a private gem registry, publish the packaged gem there and replace the path with your private source.

```ruby
gem "lightek_university", path: "../lightek_university"
```

```bash
bundle install
bin/rails generate lightek_university:install
```

The generator installs a Rails initializer, service wrapper and Active Job class. Rails loads the gem through Bundler. There is no routing entry because the integration is a service and job boundary.

Run the generator with `--database` to add a migration and an Active Record adapter. This option keeps credential writes in the host database and stores evidence through the file adapter on the configured volume. Run `bin/rails db:migrate` when using it. Use PostgreSQL for a horizontally scaled deployment with the database adapter so the ledger row lock works across workers. Point each worker at the same durable evidence volume via `LIGHTEK_UNIVERSITY_STATE_DIR`, or inject a shared object-storage adapter. The supported filename on disk is `ledger.jsonl`. The database variant stores the same canonical JSONL bytes in its ledger row.

Configure the issuer private PEM and separately trusted public PEM under `lightek_university.signing_key` and `lightek_university.verification_key` in Rails encrypted credentials. You can replace those providers with calls to the host secrets backend. Set `LIGHTEK_UNIVERSITY_NODE` if Node is outside the worker's normal executable search path.

## Invoke from host code

```ruby
LightekUniversity.enqueue(
  lab_id: "LAB-MOT-101-01",
  learner_id: authenticated_learner.id.to_s,
  learner_type: "human",
  engine_version: deployed_engine_version,
  submission_ref: approved_submission.id.to_s
)
```

The host should look up learner, engine version and submission ownership before enqueueing. Wire the resolver and Lightek Intelligence feedback service inside the generated initializer. These are host-owned calls, with illustrative method names here.

```ruby
config.submission_resolver = ->(reference, lab_id, learner) {
  StudioSubmissions.materialize_authorized(
    reference: reference, lab_id: lab_id, learner_id: learner.fetch("id"),
    learner_type: learner.fetch("type")
  )
}

config.feedback = ->(assessment) {
  IntelligenceFeedback.ingest(
    idempotency_key: assessment.fetch("telemetry_sha256"),
    evidence_ref: assessment.fetch("evidence_ref"),
    telemetry: assessment.fetch("telemetry")
  )
}
```

The feedback service can create targeted remediation assignments from `telemetry.branches.should`, unlock extension tasks from `telemetry.branches.could`, and retain the report for human and engine comparisons. The gem emits structured feedback. The host owns the policy for turning it into Git work, updating training state or publishing showcase entries.

For synchronous calls from a host service, call `LightekUniversityHost::AssessmentService.call(payload)` with the same string-keyed payload. Use `LightekUniversity.ledger.verify` from a verifier deployment configured with the public key and the corresponding ledger storage. Do not send signing key material in job payloads.

## Active Job and native Sidekiq

The default worker inherits the host's `ApplicationJob`. With Sidekiq selected as the host Active Job adapter, configure workers to consume the `lightek_university` queue.

```ruby
config.active_job.queue_adapter = :sidekiq
```

If the host uses native Sidekiq jobs, install Sidekiq in the host and generate with `--sidekiq`. The generated worker uses `Sidekiq::Job` and the initializer dispatches with `perform_async`. Both worker variants call the same assessment service.

Avoid wrapping assessment service calls in a host database transaction so credential commits precede feedback delivery. A failed lab is a completed assessment and returns a remediation report. Configuration, storage and issuer errors raise so the host can surface them or retry. A retry of the same telemetry cannot duplicate its credential. Deduplicate feedback by its telemetry hash.

- [Rails 8 Generators](https://guides.rubyonrails.org/v8.0.2/generators.html)
- [Active Job Basics](https://guides.rubyonrails.org/v8.1/active_job_basics.html)
