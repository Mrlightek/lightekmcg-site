# frozen_string_literal: true

module LightekUniversityHost
  module Submissions
    LIMIT = 1024 * 1024

    module_function

    def enqueue!(actor:, lab_id:, learner_type:, inputs:, request_key:)
      authorize!(actor, learner_type)
      unless request_key.is_a?(String) && LightekUniversity::Assessment::LEARNER_ID.match?(request_key)
        raise LightekUniversity::ValidationError, "Provide a valid assessment request key"
      end

      lab = LightekUniversity::Curriculum.default.fetch(lab_id)
      files = validated_inputs!(lab, inputs)
      learner_id = "account-#{actor.id}:#{learner_type}"
      engine_version = Rails.configuration.x.lightek_university.engine_version
      if engine_version.blank?
        raise LightekUniversity::ConfigurationError, "Set the deployed Lightek Intelligence engine version"
      end
      LightekUniversity::Assessment.validate_identity!(learner_id, learner_type, engine_version)
      attributes = {
        lab_id: lab_id, learner_type: learner_type, submitted_inputs: files,
        submission_sha256: submission_digest(files), manifest_sha256: lab.digest,
        engine_version: engine_version
      }
      record = Assessment.create_or_find_by!(actor: actor, request_key: request_key) do |row|
        row.assign_attributes(attributes)
      end
      unless record.lab_id == lab_id && record.learner_type == learner_type &&
             record.submission_sha256 == attributes.fetch(:submission_sha256)
        raise LightekUniversity::ValidationError, "Request key is already bound to a different submission"
      end

      unless record.feedback
        LightekUniversity.enqueue(lab_id: record.lab_id, learner_id: record.learner_id,
          learner_type: record.learner_type, engine_version: record.engine_version, submission_ref: record.id.to_s)
      end
      record
    end

    def authorize!(actor, learner_type)
      raise CanCan::AccessDenied, "Sign in to submit a University lab" unless actor&.persisted?
      if defined?(LightekPeople::LifecycleAccess) && !LightekPeople::LifecycleAccess.active?(actor)
        raise CanCan::AccessDenied, "University access is suspended"
      end
      if defined?(Current) && Current.session&.connect_delegation.present?
        raise CanCan::AccessDenied, "University assessments require a direct account session"
      end
      return if learner_type == "human"
      return if learner_type == "engine" && Ability.new(actor).can?(:manage, NevaehTrainingDataset)

      raise CanCan::AccessDenied, "Lightek Intelligence training administration required"
    end

    def validated_inputs!(manifest, files)
      expected = manifest.data.fetch("inputs").select { |input| input["source"] == "submission" }
        .map { |input| input.fetch("path") }.sort
      paths_match = files.is_a?(Hash) && files.keys.all?(String) && files.keys.sort == expected
      valid_text = paths_match && files.values.all? do |value|
        value.is_a?(String) && value.encoding == Encoding::UTF_8 && value.valid_encoding? && !value.include?("\0")
      end
      unless valid_text
        raise LightekUniversity::ValidationError, "Submit all declared lab inputs as UTF-8 text"
      end
      if files.values.sum(&:bytesize) > LIMIT
        raise LightekUniversity::ValidationError, "Combined University lab input exceeds 1 MiB"
      end
      files
    end

    def submission_digest(files)
      LightekUniversity::Canonical.digest(files)
    end
  end
end
