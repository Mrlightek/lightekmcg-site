# frozen_string_literal: true

require_relative "engine"

module NevaehKnowledge
  class LocalInstance < LI::Instance
    def restore!(state)
      @store.restore(state.fetch("store"))
      @seq, @head, @counter = state.values_at("sequence", "head", "counter")
      @auth.merge!(state.fetch("authorizations"))
      @central_ids.merge(state.fetch("central_ids"))
      @published.merge(state.fetch("published"))
      @lmap.merge!(state.fetch("lineages"))
      @vault.instance_variable_get(:@digests).merge(state.fetch("private_digests"))
      @vault.terms.concat(state.fetch("private_terms"))
      @acquisition.instance_variable_get(:@obs).merge!(state.fetch("observations"))
      @acquisition.instance_variable_get(:@last_fit).merge!(state.fetch("failed_fits"))
      self
    end

    def persisted_state
      { "store" => @store.snapshot, "sequence" => @seq, "head" => @head, "counter" => @counter,
        "authorizations" => @auth, "central_ids" => @central_ids.to_a, "published" => @published.to_a,
        "lineages" => @lmap, "private_digests" => @vault.instance_variable_get(:@digests).to_a,
        "private_terms" => @vault.terms, "observations" => @acquisition.instance_variable_get(:@obs),
        "failed_fits" => @acquisition.instance_variable_get(:@last_fit) }
    end

    def checkpoint = { "seq" => @seq, "hash" => @head }

    def public_export(id)
      cap = @store.fetch(id)
      before = @counter
      # First run the original explicit consent and private-value checks. The
      # public form discards free text, local provenance and unverified counts.
      exported = export(id).fetch("capsule")
      exported["summary"] = ""
      exported["tags"] = []
      exported.fetch("evidence").delete("outcomes")
      exported["sharing"]["authorized_by"] = "steward"
      @counter = before
      sign_envelope(exported, cap.id)
    end

    def apply_page!(page, network_key)
      signature = page.fetch("signature")
      body = page.except("signature")
      unless signature.is_a?(String) && signature.match?(/\A[0-9a-f]{128}\z/) &&
        @verifier.verify?(LI::Canon.digest(body), signature) && body.fetch("network") == network_key
        raise LI::Error, "Invalid synchronization signature or network"
      end

      return checkpoint if body.fetch("checkpoint") == checkpoint && body.fetch("from") != checkpoint
      raise LI::Error, "Stale synchronization checkpoint" unless body.fetch("from") == checkpoint

      entries = body.fetch("entries")
      raise LI::Error, "Oversized release page" unless entries.is_a?(Array) && entries.size <= Central::PAGE_SIZE

      entries.each do |entry|
        LI::Ledger.verify_entry!(entry, @verifier, @head, @seq + 1)
        apply_entry(entry)
        @seq, @head = entry.values_at("seq", "hash")
      end
      raise LI::Error, "Invalid synchronization checkpoint" unless body.fetch("checkpoint") == checkpoint
      if checkpoint == body.fetch("head") && @store.state_root(central_active) != body.fetch("root")
        raise LI::Error, "Synchronized content does not match the signed root"
      end

      checkpoint
    end
  end
end
