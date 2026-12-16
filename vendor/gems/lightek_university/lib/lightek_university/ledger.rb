# frozen_string_literal: true

require "openssl"
require "base64"
require "time"

module LightekUniversity
  class Ledger
    def initialize(configuration, curriculum: Curriculum.default)
      @configuration = configuration
      @store = configuration.storage!
      @curriculum = curriculum
    end

    def issue_lab(telemetry, telemetry_digest:)
      Schemas.validate!("telemetry", telemetry)
      unless telemetry.dig("score", "passed") && telemetry.dig("determinism", "passed") &&
             telemetry.fetch("telemetry_checks").all? { |check| check.fetch("passed") } &&
             Canonical.digest(telemetry) == telemetry_digest
        raise LedgerError, "Valid passing telemetry is required"
      end

      issue do |_entries|
        telemetry.slice("lab_id", "lab_version", "manifest_sha256", "track", "stage", "learner",
                        "engine_version", "score").merge(
          "kind" => "lab_pass", "telemetry_sha256" => telemetry_digest,
          "artifacts" => telemetry.fetch("runs").first.fetch("outputs").map { |file| file.fetch("measurement") },
          "ivy_distinction" => telemetry.dig("distinction", "earned"),
          "bonus_points" => telemetry.dig("distinction", "bonus_points")
        )
      end
    end

    def graduate(track:, learner_id:, learner_type:, engine_version:)
      learner = Assessment.validate_identity!(learner_id, learner_type, engine_version)
      requirements = @curriculum.requirements(track)
      issue do |entries|
        qualifications = requirements.map do |requirement|
          credential = entries.values.find do |candidate|
            candidate.fetch("kind") == "lab_pass" && candidate.fetch("learner") == learner &&
              candidate.fetch("track") == track && candidate.slice(*requirement.keys) == requirement
          end
          raise LedgerError, "Missing passing credential for #{requirement.fetch('lab_id')}" unless credential
          credential.slice("stage", "credential_id", "entry_hash")
        end

        {"kind" => "track_graduation", "track" => track, "learner" => learner,
         "engine_version" => engine_version, "curriculum_sha256" => @curriculum.digest,
         "qualifications" => qualifications}
      end
    end

    def verify(expected_head: nil)
      issuer = key(@configuration.verification_key || @configuration.signing_key, "verification")
      entries = verify_chain(@store.read_ledger, issuer)
      head = entries.values.last&.fetch("entry_hash")
      raise LedgerError, "Ledger head does not match the expected hash" if expected_head && head != expected_head

      {"entries" => entries.size, "head" => head, "key_id" => key_id(issuer)}
    end

    private

    def issue
      signer = key(@configuration.signing_key, "signing")
      issuer = key(@configuration.verification_key || signer, "verification")
      issuer_id = key_id(issuer)
      raise ConfigurationError, "Signing and verification keys differ" unless key_id(signer) == issuer_id

      @store.with_ledger do |raw|
        entries = verify_chain(raw, issuer)
        domain = yield(entries)
        credential_id = identity(domain)
        existing = entries[credential_id]
        next [nil, existing] if existing

        payload = domain.merge(
          "schema_version" => 1, "sequence" => entries.size + 1,
          "previous_hash" => entries.values.last&.fetch("entry_hash"), "credential_id" => credential_id,
          "issued_at" => @configuration.clock.call.utc.iso8601(3), "key_id" => issuer_id
        )
        entry_hash = Canonical.digest(payload)
        signature = Base64.strict_encode64(signer.sign(nil, [entry_hash].pack("H*")))
        record = payload.merge("entry_hash" => entry_hash, "signature" => signature)
        validate_record!(record, entries, issuer)
        [Canonical.json(record) + "\n", record]
      end
    rescue OpenSSL::PKey::PKeyError => error
      raise LedgerError, "Ed25519 issuance failed: #{error.message}"
    end

    def key(value, role)
      value = value.call if value.respond_to?(:call)
      raise ConfigurationError, "Configure an Ed25519 #{role} key" if value.nil?

      candidate = value.is_a?(String) ? OpenSSL::PKey.read(value) : value
      unless candidate.is_a?(OpenSSL::PKey::PKey) && candidate.oid == "ED25519"
        raise ConfigurationError, "Expected an Ed25519 #{role} key"
      end
      candidate
    rescue OpenSSL::PKey::PKeyError
      raise ConfigurationError, "Invalid Ed25519 #{role} key"
    end

    def key_id(key)
      Canonical.sha256(key.public_to_der)
    end

    def identity(record)
      fields = if record.fetch("kind") == "lab_pass"
        %w[kind telemetry_sha256]
      else
        %w[kind track learner engine_version curriculum_sha256 qualifications]
      end
      Canonical.digest(record.slice(*fields))
    end

    def verify_chain(raw, issuer)
      raise LedgerError, "Ledger has an incomplete final line" unless raw.empty? || raw.end_with?("\n")

      entries = {}
      raw.each_line.with_index(1) do |line, number|
        begin
          record = Canonical.parse(line)
          unless Canonical.json(record) + "\n" == line.force_encoding(Encoding::UTF_8)
            raise LedgerError, "Noncanonical ledger line"
          end
          validate_record!(record, entries, issuer)
          entries[record.fetch("credential_id")] = record
        rescue JSON::ParserError, JSON::GeneratorError, ValidationError, LedgerError, ArgumentError,
               OpenSSL::PKey::PKeyError => error
          raise LedgerError, "Ledger line #{number}: #{error.message}"
        end
      end
      entries
    end

    def validate_record!(record, entries, issuer)
      Schemas.validate!("credential_ledger", record)
      entry_hash = record.fetch("entry_hash")
      signature = record.fetch("signature")
      signature_bytes = Base64.strict_decode64(signature)
      payload = record.reject { |key, _| %w[entry_hash signature].include?(key) }
      unless record.fetch("sequence") == entries.size + 1 &&
             record.fetch("previous_hash") == entries.values.last&.fetch("entry_hash") &&
             record.fetch("key_id") == key_id(issuer) &&
             record.fetch("credential_id") == identity(record) && !entries.key?(record.fetch("credential_id")) &&
             Time.iso8601(record.fetch("issued_at")).utc.iso8601(3) == record.fetch("issued_at") &&
             Canonical.digest(payload) == entry_hash && Base64.strict_encode64(signature_bytes) == signature &&
             issuer.verify(nil, signature_bytes, [entry_hash].pack("H*"))
        raise LedgerError, "Invalid chain or signature"
      end

      if record.fetch("kind") == "lab_pass"
        score = record.fetch("score")
        paths = record.fetch("artifacts").map { |artifact| artifact.fetch("path") }
        unless score.fetch("passed") && Rubric.passing_scores?(score.fetch("criteria"), score.fetch("total")) &&
               paths.uniq == paths && record.fetch("ivy_distinction") == record.fetch("bonus_points").positive?
          raise LedgerError, "Invalid passing score, artifact list or distinction"
        end
      else
        verify_graduation!(record, entries)
      end
    end

    def verify_graduation!(record, entries)
      qualifications = record.fetch("qualifications")
      unless qualifications.map { |item| item.fetch("stage") } == [1, 2, 3, 4]
        raise LedgerError, "A graduation must reference one pass per stage"
      end
      qualifications.each do |proof|
        pass = entries[proof.fetch("credential_id")]
        unless pass && pass.fetch("kind") == "lab_pass" && pass.fetch("learner") == record.fetch("learner") &&
               pass.fetch("track") == record.fetch("track") && pass.fetch("stage") == proof.fetch("stage") &&
               pass.fetch("entry_hash") == proof.fetch("entry_hash")
          raise LedgerError, "Graduation references an invalid lab pass"
        end
      end
    end
  end
end
