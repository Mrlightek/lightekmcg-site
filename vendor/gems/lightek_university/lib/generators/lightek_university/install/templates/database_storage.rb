# frozen_string_literal: true

module LightekUniversityHost
  class DatabaseStorage
    def initialize(evidence_root:)
      @evidence_root = evidence_root
    end

    def persist_evidence(digest:, files:)
      LightekUniversity::Storage::FileStore.new(@evidence_root).persist_evidence(digest: digest, files: files)
    end

    def read_ledger
      LedgerState.find("primary").ledger_jsonl
    end

    def with_ledger
      LedgerState.transaction do
        record = LedgerState.lock.find("primary")
        raw = record.ledger_jsonl
        line, result = yield(raw)
        record.update!(ledger_jsonl: raw + line.b) if line
        result
      end
    end
  end
end
