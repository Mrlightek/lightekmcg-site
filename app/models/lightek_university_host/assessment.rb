# frozen_string_literal: true

module LightekUniversityHost
  class Assessment < ApplicationRecord
    self.table_name = "university_assessments"

    belongs_to :actor, class_name: "User"

    def learner_id
      "account-#{actor_id}:#{learner_type}"
    end

    def receipt
      {
        "id" => id, "lab_id" => lab_id, "learner_type" => learner_type, "engine_version" => engine_version,
        "status" => feedback ? (feedback.dig("score", "passed") ? "passed" : "remediation_required") : "queued",
        "telemetry_sha256" => telemetry_sha256, "feedback" => feedback,
        "credential" => credential
      }
    end
  end
end
