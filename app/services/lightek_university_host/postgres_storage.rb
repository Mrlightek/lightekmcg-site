# frozen_string_literal: true

module LightekUniversityHost
  class PostgresStorage
    LEDGER = "primary"

    def persist_evidence(digest:, files:)
      unless LightekUniversity::Canonical.sha256(files.fetch("telemetry.json")) == digest
        raise LightekUniversity::ValidationError, "University telemetry digest mismatch"
      end

      rows = files.map do |path, bytes|
        { telemetry_sha256: digest, path: path, bytes: bytes.b }
      end
      EvidenceFile.insert_all(rows, unique_by: %i[telemetry_sha256 path], returning: false)
      EvidenceFile.where(telemetry_sha256: digest, path: files.keys).pluck(:path, :bytes).each do |path, bytes|
        unless files.fetch(path).b == bytes
          raise LightekUniversity::ValidationError, "University evidence mismatch"
        end
      end
      digest
    end

    def read_ledger
      LedgerState.find_by(name: LEDGER)&.ledger_jsonl || "".b
    end

    def with_ledger
      LedgerState.transaction do
        LedgerState.insert_all([ { name: LEDGER, ledger_jsonl: "".b } ], unique_by: :name, returning: false)
        row = LedgerState.lock.find(LEDGER)
        line, result = yield row.ledger_jsonl
        row.update!(ledger_jsonl: row.ledger_jsonl + line.b) if line
        result
      end
    end
  end
end
