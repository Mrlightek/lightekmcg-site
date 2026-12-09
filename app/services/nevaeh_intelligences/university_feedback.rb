# frozen_string_literal: true

module NevaehIntelligences
  module UniversityFeedback
    module_function

    def record!(assessment, result)
      telemetry = result.fetch("telemetry")
      digest = result.fetch("telemetry_sha256")
      learner = telemetry.fetch("learner")
      unless learner.fetch("id") == assessment.learner_id && learner.fetch("type") == assessment.learner_type &&
             telemetry.fetch("lab_id") == assessment.lab_id && telemetry.fetch("manifest_sha256") == assessment.manifest_sha256 &&
             telemetry.fetch("engine_version") == assessment.engine_version &&
             LightekUniversity::Canonical.digest(telemetry) == digest &&
             result.fetch("evidence_ref") == digest
        raise LightekUniversity::ValidationError, "University feedback is not bound to the queued submission"
      end

      feedback = telemetry.slice("lab_version", "track", "stage", "score", "branches", "distinction", "determinism")
      feedback["failed_checks"] = (telemetry.fetch("rubric_checks") + telemetry.fetch("telemetry_checks"))
        .reject { |check| check.fetch("passed") }.map { |check| check.fetch("id") }.uniq
      assessment.update!(telemetry_sha256: digest, feedback: feedback, credential: result.fetch("credential"))
    end

    # Training callers read their own assessed lab outcomes before producing a revised submission.
    def history(actor:, learner_type: "human")
      LightekUniversityHost::Submissions.authorize!(actor, learner_type)
      LightekUniversityHost::Assessment.where(actor: actor, learner_type: learner_type)
    end
  end
end
