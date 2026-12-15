# frozen_string_literal: true
module LI
  # One client server's Nevaeh knowledge instance.
  class Instance
    class ExportBlocked < Error
      attr_reader :findings
      def initialize(msg, findings = []) = (super(msg); @findings = findings)
    end
    class SyncError < Error; end
    FRACTIONS = [Rational(1, 100), Rational(2, 100), Rational(4, 100), Rational(1, 10), Rational(1, 4), Rational(1, 2),
                 Rational(3, 4), Rational(9, 10), Rational(3, 100), Rational(3, 10), Rational(7, 10), Rational(1, 5)].freeze

    attr_reader :tenant, :store, :index, :dedup, :validator, :retriever, :composer, :optimizer, :acquisition,
                :vault, :cache, :seq, :central_ids, :sync_log

    def initialize(tenant, central_descriptor:, min_trust: nil, vault: nil, cache: nil, domain: "learned", learn_min: 24, signer: nil)
      @tenant = tenant
      @domain = domain
      @learn_min = learn_min
      @signer = signer || Crypto::Signer.generate
      @store = Store.new
      @index = Index.new.attach(@store)
      @dedup = Dedup.new(@store).attach
      @validator = Validator.new(store: @store)
      @retriever = Retriever.new(@store, @index, min_trust: min_trust)
      @composer = Composer.new(@store)
      @acquisition = Acquisition.new(store: @store, validator: @validator, dedup: @dedup)
      @cache = cache || Cache::Memory.new
      @optimizer = Optimizer.new(self)
      @vault = vault || Privacy::Vault.new(salt: tenant)
      @verifier = Crypto::Verifier.new(central_descriptor)
      @seq = 0
      @head = Ledger::GENESIS
      @counter = 0
      @auth = {}
      @central_ids = Set.new
      @published = Set.new
      @lmap = {}
      @sync_log = []
      # derived knowledge (composites) is retired when any constituent is superseded / rolled back
      @store.subscribe { |ev, cap| retire_derived(cap) if ev == :deactivate }
    end

    def retire_derived(cap)
      @store.active.select { |c| (c.data.dig("provenance", "composed_of") || []).include?(cap.id) }
            .each { |c| @store.deactivate_lineage(c.lineage) }
    end

    def public_descriptor = @signer.public_descriptor
    def learn(cap) = @acquisition.learn_capsule(cap)
    def solve(problem, **kw) = @optimizer.solve(problem, **kw)
    def auto_learn(problem)
      @acquisition.learn_from_observations(problem, lineage: "learned.#{problem.goal['concept']}",
                                           min_samples: @learn_min, domain: @domain)
    end

    def authorize_sharing(id, by:) = (@auth[id] = by.to_s[0, 60])

    # ---- isolation: sanitised, signed export ---------------------------------------------------
    def export(id)
      cap = @store.fetch(id) or raise ExportBlocked, "unknown capsule"
      raise ExportBlocked, "not authorised for sharing" unless @auth[cap.id]
      raise ExportBlocked, "has local dependencies; share the composed (flattened) form" unless cap.dependencies.empty?
      vectors = public_vectors(cap)
      raise ExportBlocked, "cannot synthesise generic evidence" if vectors.size < 3
      ev = { "vectors" => vectors }
      ev["corrections"] = cap.evidence["corrections"] if cap.evidence["corrections"]
      st = @store.stats[cap.id]
      ev["outcomes"] = { "n" => st["n"], "passes" => st["ok"] } if st["n"] >= 5
      data = cap.data.slice(*Schema::ALLOWED - %w[evidence sharing provenance supersedes dependencies])
      data["dependencies"] = []
      data["version"] = 1
      data["evidence"] = ev
      sup = cap.supersedes
      data["supersedes"] = sup if sup && (@central_ids.include?(sup) || @published.include?(sup))
      data["sharing"] = { "visibility" => "shareable", "authorized_by" => @auth[cap.id], "scope" => "central", "classification" => "generic" }
      findings = Privacy::Scanner.new(vault: @vault).scan(data)
      unless findings.empty?
        raise ExportBlocked.new("blocked by confidentiality scan: #{findings.map(&:kind).uniq.join(',')}", findings)
      end
      sign_envelope(data, cap.id)
    end

    def submit_to(central, id)
      env = export(id)
      res = central.submit(env)
      @published << res.id if res.id && %i[published duplicate].include?(res.status)
      res
    end

    def sign_envelope(data, id)
      @counter += 1
      env = { "tenant" => @tenant, "counter" => @counter, "capsule" => data, "id" => id }
      env["signature"] = @signer.sign(Central.envelope_message(@tenant, @counter, data))
      env
    end

    def public_vectors(cap)
      vecs = []
      seen = Set.new
      small = ->(str) { str.split("/").all? { |part| part.gsub(/\D/, "").size <= 12 } }
      80.times do |k|
        env = cap.inputs.each_with_index.to_h do |inp, i|
          v = if inp["min"] && inp["max"]
                lo = Rational(inp["min"]); hi = Rational(inp["max"])
                frac = FRACTIONS[(k + i * 5) % FRACTIONS.size]
                lo + (hi - lo) * frac
              else
                Rational((k * 3 + i * 5) % 11 + 1)
              end
          [inp["name"], v]
        end
        next unless cap.applicable?(env, resolver: @store.resolver)
        out = begin
          cap.run(env, resolver: @store.resolver).value
        rescue EvalError
          next
        end
        s = Capsule.fmt(out) or next
        ins = env.transform_values { |x| Capsule.fmt(x) }
        next unless small.(s) && ins.values.all?(&small) && seen.add?(ins)
        vecs << { "in" => ins, "out" => s, "public" => true }
        break if vecs.size >= 8
      end
      vecs
    end

    # ---- synchronisation -------------------------------------------------------------------------
    def sync!(central)
      bundle = central.pull(since: @seq)
      n = 0
      bundle["entries"].each do |e|
        Ledger.verify_entry!(e, @verifier, @head, @seq + 1)
        apply_entry(e)
        @seq = e["seq"]
        @head = e["hash"]
        n += 1
      end
      mine = @store.state_root(central_active)
      reconcile!(central) unless mine == bundle["root"]
      @sync_log << { applied: n, seq: @seq }
      n
    rescue Error => e
      @sync_log << { error: e.message }
      raise SyncError, e.message
    end

    def central_active = @central_ids.select { |i| @store.active?(i) }

    private

    def apply_entry(e)
      case e["action"]
      when "publish", "supersede"
        install(e["capsule"], e["id"], e["trust"], e["lineage"], supersede: e["action"] == "supersede")
      when "promote" then @store.trust[e["id"]] = e["trust"]
      when "rollback"
        ll = @lmap.fetch(e["lineage"], e["lineage"])
        r = e["restores"]
        if r.nil? then @store.deactivate_lineage(ll)
        elsif @store.lineage_info(ll)&.fetch("stack")&.include?(r) then @store.rollback(ll, to: r)
        elsif @store.known?(r) then @store.activate(r)
        else raise Error, "rollback target unknown"
        end
      else raise Error, "unknown ledger action #{e['action'].to_s[0, 20]}"
      end
    end

    def install(data, id, trust, central_lineage, supersede: false)
      rep = @validator.validate(data, level: :import, expected_id: id)
      raise Error, "imported knowledge failed local validation: #{rep.reasons.first}" unless rep.ok?
      cap = Capsule.from(data)
      @central_ids << cap.id
      @store.trust[cap.id] = trust
      if @store.active?(cap.id)
        @lmap[central_lineage] ||= @store.fetch(cap.id).lineage
        return
      end
      local_eq = @dedup.find(cap)
      ll = (@lmap[central_lineage] ||= begin
        info = @store.lineage_info(central_lineage)
        info && !info["stack"].empty? && !supersede ? "#{central_lineage[0, 58]}~c" : central_lineage
      end)
      c = ll == cap.lineage ? cap : cap.with("lineage" => ll)
      @store.put(c)
      supersede ? @store.supersede(c) : @store.activate(c.id, reason: "import")
      if local_eq && !@central_ids.include?(local_eq.id)
        old = @store.fetch(local_eq.id)
        @store.deactivate_lineage(old.lineage, alias_to: c.id) if @store.active?(old.id)
      end
    end

    def reconcile!(central)
      theirs = central.buckets
      mine = @store.buckets(central_active)
      prefixes = theirs.keys.select { |c| theirs[c] != mine[c] }
      body = central.reconcile(prefixes)
      sig = body["sig"]
      raise Error, "bad reconcile signature" unless @verifier.verify?(Canon.digest(body.reject { |k, _| k == "sig" }), sig)
      want = body["ids"].map(&:first)
      have = central_active.select { |i| prefixes.include?(i[0]) }
      (have - want).each { |id| @store.deactivate_lineage(@store.fetch(id).lineage) }
      missing = want - have
      central.fetch(missing).each do |item|
        cap = Capsule.from(item["capsule"])
        msg = Canon.digest("id" => cap.id, "checksum" => cap.checksum, "trust" => item["trust"])
        raise Error, "bad capsule signature in reconcile" unless @verifier.verify?(msg, item["sig"])
        install(item["capsule"], cap.id, item["trust"], cap.lineage)
      end
    end
  end
end
