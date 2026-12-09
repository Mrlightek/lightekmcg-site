# frozen_string_literal: true

module LightekUniversityHost
  class AssessmentJob < ::ApplicationJob
    queue_as :lightek_university

    def perform(payload)
      AssessmentService.call(payload)
    end
  end
end
