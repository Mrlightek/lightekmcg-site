# frozen_string_literal: true
module LI
  # Append-only, hash-chained, signed release log. entry.hash = SHA256(canonical(body + seq + prev)).
  # Clients verify chain continuity, central's signature and the capsule content before applying.
  class Ledger
    GENESIS = "0" * 64
    attr_reader :entries

    def initialize(signer)
      @signer = signer
      @entries = []
    end

    def head = @entries.empty? ? { "seq" => 0, "hash" => GENESIS } : { "seq" => @entries.last["seq"], "hash" => @entries.last["hash"] }

    def append(body)
      seq = @entries.size + 1
      core = body.merge("seq" => seq, "prev" => head["hash"])
      h = Canon.digest(core)
      @entries << core.merge("hash" => h, "sig" => @signer.sign(h))
      @entries.last
    end

    def since(seq) = @entries.select { |e| e["seq"] > seq }

    # raises Error on any inconsistency
    def self.verify_entry!(entry, verifier, prev_hash, expected_seq)
      core = entry.reject { |k, _| %w[hash sig].include?(k) }
      raise Error, "sequence gap (expected #{expected_seq}, got #{entry['seq']})" unless entry["seq"] == expected_seq
      raise Error, "broken hash chain at #{entry['seq']}" unless entry["prev"] == prev_hash
      raise Error, "entry hash mismatch at #{entry['seq']}" unless Canon.digest(core) == entry["hash"]
      raise Error, "bad central signature at #{entry['seq']}" unless verifier.verify?(entry["hash"], entry["sig"])
      true
    end
  end
end
