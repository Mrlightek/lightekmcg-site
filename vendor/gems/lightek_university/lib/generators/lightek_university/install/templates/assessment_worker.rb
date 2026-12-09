# frozen_string_literal: true

module LightekUniversityHost
  class AssessmentWorker
    include ::Sidekiq::Job

    sidekiq_options queue: :lightek_university

    def perform(payload)
      AssessmentService.call(payload)
    end
  end
end
