# frozen_string_literal: true

module LightekUniversityHost
  class AssessmentService
    def self.call(payload)
      keys = %w[lab_id learner_id learner_type engine_version submission_ref]
      LightekUniversity.assess(**payload.slice(*keys).transform_keys(&:to_sym))
    end
  end
end
