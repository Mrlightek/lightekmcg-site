# frozen_string_literal: true

Rails.application.config.x.lightek_university.engine_version = ENV["LIGHTEK_INTELLIGENCE_ENGINE_VERSION"]

Rails.application.config.to_prepare do
  LightekUniversity.configure do |config|
    config.storage = LightekUniversityHost::PostgresStorage.new
    config.logger = Rails.logger
    config.signing_key = -> {
      Rails.application.credentials.dig(:lightek_university, :signing_key) ||
        (File.binread(ENV.fetch("LIGHTEK_UNIVERSITY_SIGNING_KEY_FILE")) if ENV["LIGHTEK_UNIVERSITY_SIGNING_KEY_FILE"].present?)
    }
    config.verification_key = -> {
      Rails.application.credentials.dig(:lightek_university, :verification_key) ||
        (File.binread(ENV.fetch("LIGHTEK_UNIVERSITY_PUBLIC_KEY_FILE")) if ENV["LIGHTEK_UNIVERSITY_PUBLIC_KEY_FILE"].present?)
    }
    config.job_runner = ->(payload) { UniversityAssessmentJob.perform_later(payload) }
    config.runtime_paths["node"] = ENV.fetch("LIGHTEK_UNIVERSITY_NODE", "node")
  end
end
