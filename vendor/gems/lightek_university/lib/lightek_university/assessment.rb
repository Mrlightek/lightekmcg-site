# frozen_string_literal: true

module LightekUniversity
  class Assessment
    ENGINE_VERSION = /\A[A-Za-z0-9][A-Za-z0-9._+-]{0,79}\z/
    LEARNER_ID = /\A[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}\z/

    def self.validate_identity!(learner_id, learner_type, engine_version)
      unless learner_id.is_a?(String) && LEARNER_ID.match?(learner_id) &&
             engine_version.is_a?(String) && ENGINE_VERSION.match?(engine_version)
        raise ValidationError, "Invalid learner ID or engine version"
      end
      Schemas.validate!("telemetry", {"id" => learner_id, "type" => learner_type}, definition: "learner")
    end

    def initialize(configuration, curriculum: Curriculum.default)
      @configuration = configuration
      @curriculum = curriculum
    end

    def call(learner_id:, learner_type:, engine_version:, lab_id: nil, manifest_path: nil, submission_ref: nil)
      unless [lab_id, manifest_path].compact.size == 1
        raise ValidationError, "Provide one lab_id or manifest_path"
      end
      learner = self.class.validate_identity!(learner_id, learner_type, engine_version)
      store = @configuration.storage!
      manifest = lab_id ? @curriculum.fetch(lab_id) : Manifest.new(manifest_path)
      submission_root = resolve_submission(submission_ref, manifest, learner) unless submission_ref.nil?
      telemetry, files = Runner.new(runtime_paths: @configuration.runtime_paths)
        .call(manifest, learner: learner, engine_version: engine_version, submission_root: submission_root)
      digest = Canonical.sha256(files.fetch("telemetry.json"))
      evidence_ref = store.persist_evidence(digest: digest, files: files)
      credential = if telemetry.dig("score", "passed")
        Ledger.new(@configuration, curriculum: @curriculum).issue_lab(telemetry, telemetry_digest: digest)
      end
      result = {"telemetry" => telemetry, "telemetry_sha256" => digest,
                "evidence_ref" => evidence_ref, "credential" => credential}
      @configuration.logger&.info { "Lightek University #{manifest.data.fetch('lab_id')} telemetry=#{digest} passed=#{!credential.nil?}" }
      @configuration.feedback&.call(Canonical.parse(Canonical.json(result)))
      result
    end

    private

    def resolve_submission(reference, manifest, learner)
      unless reference.is_a?(String) && LEARNER_ID.match?(reference)
        raise ValidationError, "Invalid submission reference"
      end
      resolver = @configuration.submission_resolver or raise ConfigurationError, "Configure a submission_resolver"
      root = resolver.call(reference, manifest.data.fetch("lab_id"), learner.dup)
      raise ValidationError, "Submission directory unavailable" unless root && File.directory?(root)

      File.realpath(root)
    end
  end
end
