# frozen_string_literal: true

unless Rails.env.test? && ENV["LIGHTEK_UNIVERSITY_ACCEPTANCE"] == "1" &&
    ActiveRecord::Base.connection.adapter_name == "PostgreSQL" &&
    UniversityAssessmentJob.queue_adapter.is_a?(ActiveJob::QueueAdapters::SidekiqAdapter)
  abort "Use a disposable Rails test database on PostgreSQL and the real Sidekiq adapter"
end

def assert_university(condition, message)
  raise "University acceptance failed: #{message}" unless condition
end

def await_university(record)
  deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 45
  until record.reload.feedback
    raise "Timed out waiting for Sidekiq to assess ##{record.id}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
    sleep 0.1
  end
  record
end

nonce = SecureRandom.hex(8)
human = User.create!(email_address: "university-human-#{nonce}@example.test", first_name: "Lab",
  last_name: "Learner", password: SecureRandom.hex(20), role: "client")
engine = User.create!(email_address: "university-engine-#{nonce}@example.test", first_name: "Engine",
  last_name: "Operator", password: SecureRandom.hex(20), role: "super_admin")
lab = LightekUniversity::Curriculum.default.fetch("LAB-PIPE-101-01")
inputs = lab.data.fetch("inputs").to_h do |entry|
  path = entry.fetch("path")
  [ path, File.read(File.join(lab.root, path), encoding: "UTF-8") ]
end
before = LightekUniversity.ledger.verify.fetch("entries")
human_args = { actor: human, lab_id: "LAB-PIPE-101-01", learner_type: "human", inputs: inputs, request_key: "lab-#{nonce}" }
engine_args = human_args.merge(actor: engine, learner_type: "engine")
human_run = LightekUniversityHost::Submissions.enqueue!(**human_args)
engine_run = LightekUniversityHost::Submissions.enqueue!(**engine_args)
assert_university(human_run.id == LightekUniversityHost::Submissions.enqueue!(**human_args).id, "pre-completion request replay duplicated a receipt")

invalid_inputs = inputs.transform_values(&:dup)
timing_path = inputs.keys.find { |path| path.end_with?(".json") }
timing = JSON.parse(invalid_inputs.fetch(timing_path))
timing["fps"] = 30
invalid_inputs[timing_path] = JSON.generate(timing)
failed_run = LightekUniversityHost::Submissions.enqueue!(**engine_args.merge(inputs: invalid_inputs, request_key: "failed-#{nonce}"))

[ human_run, engine_run, failed_run ].each { |record| await_university(record) }
assert_university(human_run.credential.fetch("credential_id") != engine_run.credential.fetch("credential_id"), "human and engine credential IDs must differ")
assert_university(human_run.feedback.dig("determinism", "passed"), "two-run hash check did not pass")
assert_university(human_run.feedback.dig("branches", "could", 0, "status") == "unlocked", "passing lab did not unlock the extension")
assert_university(failed_run.credential.nil? && failed_run.feedback.fetch("failed_checks").include?("timing_gate"), "engine telemetry gate did not require remediation")
assert_university(failed_run.feedback.dig("branches", "should", 0, "branch").start_with?("should/"), "engine feedback branch is missing")
assert_university(NevaehIntelligences::UniversityFeedback.history(actor: engine, learner_type: "engine").exists?(failed_run.id), "Intelligence feedback not visible")
reply = NevaehOs::Conversation.new(actor: engine).ask(text: "/university engine #{failed_run.id}", mode: "operate", request_key: "reply-#{nonce}")
assert_university(reply.dig("university_assessment", "id") == failed_run.id && reply.fetch("text").include?("should/"), "Nevaeh did not read the remediation")
foreign = NevaehOs::University.reply(actor: engine, text: "/university status #{human_run.id}")
assert_university(foreign["university_assessment"].nil?, "Nevaeh returned another account's receipt")
[ human_run, engine_run, failed_run ].each do |record|
  evidence = LightekUniversityHost::EvidenceFile.find_by!(telemetry_sha256: record.telemetry_sha256, path: "telemetry.json")
  assert_university(LightekUniversity::Canonical.sha256(evidence.bytes) == record.telemetry_sha256, "persisted evidence hash mismatch")
end
assert_university(LightekUniversityHost::Submissions.enqueue!(**human_args).credential == human_run.credential, "credential changed on replay")
assert_university(LightekUniversity.ledger.verify.fetch("entries") == before + 2, "ledger duplicated issuance or minted a failed lab")
puts "University acceptance passed with PostgreSQL evidence, Redis delivery, Sidekiq, signed ledger, Intelligence feedback and Nevaeh"
