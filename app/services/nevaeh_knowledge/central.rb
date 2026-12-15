# frozen_string_literal: true

require_relative "engine"

module NevaehKnowledge
  class Central < LI::Central
    PAGE_SIZE = 40

    class ReleaseLog < LI::Ledger
      def initialize(network, signer)
        super(signer)
        @network = network
        @signer = signer
      end

      def scope = Entry.where(network_id: @network.id)
      def head = scope.order(sequence: :desc).limit(1).pick(:payload)&.slice("seq", "hash") || super

      def append(body)
        tip = head
        core = body.merge("seq" => tip.fetch("seq") + 1, "prev" => tip.fetch("hash"))
        hash = LI::Canon.digest(core)
        entry = core.merge("hash" => hash, "sig" => @signer.sign(hash))
        scope.create!(sequence: entry.fetch("seq"), digest: hash, operation_key: entry["request_key"], payload: entry)
        entry
      end
    end

    def initialize(network)
      owner = LightekIdentity::Sealed.open(network.signing_box, context: "nevaeh-knowledge-network:#{network.key}")
      @release_signer = Engine.signer(owner.fetch("pem"))
      super(signer: @release_signer)
      @network = network
      @ledger = ReleaseLog.new(network, @release_signer)
      state = network.state
      @store.restore(state.fetch("store")) if state.key?("store")
      state.fetch("pending", {}).each do |key, row|
        @pending[key] = { cap: LI::Capsule.from(row.fetch("capsule")), sources: row.fetch("sources").to_set }
      end
      state.fetch("sources", {}).each { |id, members| @sources[id].merge(members) }
      @owner.merge!(state.fetch("owners", {}))
      Member.where(network_id: network.id).find_each do |member|
        enroll(member.client_key, Engine.descriptor(member.public_key))
        @tenants[member.client_key].merge!(state.fetch("counters", {}).fetch(member.client_key, {}).symbolize_keys)
        revoke(member.client_key) if member.revoked? || !LightekPeople::LifecycleAccess.active?(User.find(member.user_id))
      end
      @pending.delete_if do |_key, pending|
        pending.fetch(:sources).select! { |key| @tenants.key?(key) && !@tenants[key][:revoked] }
        pending.fetch(:sources).empty?
      end
    end

    def submit_checked(envelope)
      if @store.snapshot.fetch("capsules").size + @pending.size >= Engine::MAX_CAPSULES
        return LI::Central::Result.new(:rejected, [ :rate_limited ], [], nil, nil, nil)
      end

      # The reference engine catches infrastructure exceptions inside #submit.
      # The adapter must let them escape so PostgreSQL rolls back the release.
      process(envelope)
    end

    def rollback_checked(lineage, target, request_key)
      existing = @ledger.scope.find_by(operation_key: request_key)
      if existing
        payload = existing.payload
        unless payload["lineage"] == lineage && payload["requested_target"] == target
          raise ArgumentError, "Rollback request key was used for another target"
        end
        return payload
      end

      raise ArgumentError, "Unknown lineage" unless @store.lineage_info(lineage)

      restored = @store.rollback(lineage, to: target)
      @ledger.append("action" => "rollback", "lineage" => lineage, "restores" => restored&.id,
        "requested_target" => target, "request_key" => request_key)
    end

    def persist!
      @network.update!(state: {
        "store" => @store.snapshot,
        "pending" => @pending.transform_values { |p| { "capsule" => p.fetch(:cap).data, "sources" => p.fetch(:sources).to_a } },
        "sources" => @sources.transform_values(&:to_a), "owners" => @owner,
        "counters" => @tenants.transform_values { |tenant| tenant.slice(:counter, :strikes, :count) }
      })
    end

    def page(sequence, hash)
      tip = @ledger.head
      expected = sequence.zero? ? LI::Ledger::GENESIS : @ledger.scope.where(sequence: sequence).pick(:digest)
      raise ArgumentError, "Unknown synchronization checkpoint" unless sequence <= tip.fetch("seq") && expected == hash

      entries = @ledger.scope.where("sequence > ?", sequence).order(:sequence).limit(PAGE_SIZE).pluck(:payload)
      checkpoint = entries.empty? ? { "seq" => sequence, "hash" => hash } : entries.last.slice("seq", "hash")
      body = { "network" => @network.key, "from" => { "seq" => sequence, "hash" => hash },
        "entries" => entries, "checkpoint" => checkpoint, "head" => tip,
        "root" => checkpoint == tip ? @store.state_root : nil }
      body.merge("signature" => @release_signer.sign(LI::Canon.digest(body)))
    end
  end
end
