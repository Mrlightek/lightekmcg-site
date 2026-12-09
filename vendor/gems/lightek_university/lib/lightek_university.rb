# frozen_string_literal: true

require_relative "lightek_university/version"

module LightekUniversity
  class Error < StandardError; end
  class ValidationError < Error; end
  class LedgerError < Error; end
  class ConfigurationError < Error; end

  ROOT = File.expand_path("..", __dir__).freeze
end

require_relative "lightek_university/canonical"
require_relative "lightek_university/schemas"
require_relative "lightek_university/configuration"
require_relative "lightek_university/files"
require_relative "lightek_university/manifest"
require_relative "lightek_university/branching"
require_relative "lightek_university/rubric"
require_relative "lightek_university/png"
require_relative "lightek_university/runner"
require_relative "lightek_university/curriculum"
require_relative "lightek_university/storage/file_store"
require_relative "lightek_university/ledger"
require_relative "lightek_university/assessment"

module LightekUniversity
  class << self
    def configuration
      @configuration ||= Configuration.new
    end

    def configure
      yield configuration
      configuration
    end

    def assess(...)
      Assessment.new(configuration).call(...)
    end

    def enqueue(lab_id:, learner_id:, learner_type:, engine_version:, submission_ref: nil)
      Curriculum.default.fetch(lab_id)
      Assessment.validate_identity!(learner_id, learner_type, engine_version)
      runner = configuration.job_runner or raise ConfigurationError, "Configure a job_runner"
      payload = {"lab_id" => lab_id, "learner_id" => learner_id,
                 "learner_type" => learner_type, "engine_version" => engine_version}
      unless submission_ref.nil?
        unless submission_ref.is_a?(String) && Assessment::LEARNER_ID.match?(submission_ref)
          raise ValidationError, "Invalid submission reference"
        end
        payload["submission_ref"] = submission_ref
      end
      runner.call(payload)
    end

    def ledger
      Ledger.new(configuration)
    end
  end
end
