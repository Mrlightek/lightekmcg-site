# frozen_string_literal: true

class UniversityAssessmentJob < ApplicationJob
  queue_as :lightek_university
  self.enqueue_after_transaction_commit = true

  def perform(payload)
    assessment = LightekUniversityHost::Assessment.find(payload.fetch("submission_ref"))
    assessment.with_lock do
      validate_submission!(assessment, payload)
      next if assessment.feedback

      Dir.mktmpdir("university-submission-") do |root|
        assessment.submitted_inputs.each { |path, text| LightekUniversity::Files.write(root, path, text) }
        settings = LightekUniversity.configuration.dup
        settings.submission_resolver = ->(_reference, _lab_id, _learner) { root }
        settings.feedback = ->(result) { NevaehIntelligences::UniversityFeedback.record!(assessment, result) }
        LightekUniversity::Assessment.new(settings).call(**payload.transform_keys(&:to_sym))
      end
    end
  end

  private

  def validate_submission!(assessment, payload)
    LightekUniversityHost::Submissions.authorize!(assessment.actor, assessment.learner_type)
    lab = LightekUniversity::Curriculum.default.fetch(assessment.lab_id)
    files = LightekUniversityHost::Submissions.validated_inputs!(lab, assessment.submitted_inputs)
    identity = {
      "lab_id" => assessment.lab_id, "learner_id" => assessment.learner_id,
      "learner_type" => assessment.learner_type, "engine_version" => assessment.engine_version,
      "submission_ref" => assessment.id.to_s
    }
    unless payload == identity && lab.digest == assessment.manifest_sha256 &&
           LightekUniversityHost::Submissions.submission_digest(files) == assessment.submission_sha256
      raise LightekUniversity::ValidationError, "Queued University submission has changed"
    end
  end
end
