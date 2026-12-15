# frozen_string_literal: true
module LI
  # The central Lightek server (library form; mount behind a Rails controller + Sidekiq job).
  # Pipeline for every contribution (cheapest rejection first):
  #   enrolled & not revoked/quarantined -> signature -> replay counter -> quota -> structural pre-check
  #   -> sharing authorisation -> confidentiality scan -> multi-check validation -> dedup / evolution
  #   -> trust decision (attested outcomes, or corroboration quorum) -> signed ledger entry.
  class Central
    Result = Struct.new(:status, :classes, :reasons, :id, :trust, :seq) do
      def published? = status == :published
      def rejected? = status == :rejected
      def to_s = "#{status}#{classes.empty? ? '' : " #{classes.inspect}"}#{reasons.empty? ? '' : " - #{reasons.first}"}"
    end
    STRIKE_LIMIT = 5
    attr_reader :store, :ledger, :audit

    def self.envelope_message(tenant, counter, capsule) = Canon.json("tenant" => tenant, "counter" => counter, "capsule" => capsule)

    def initialize(quorum: 2, k_min: 5, min_pass_rate: 0.95, quota: 500, signer: nil)
      @signer = signer || Crypto::Signer.generate
      @ledger = Ledger.new(@signer)
      @store = Store.new
      @dedup = Dedup.new(@store).attach
      @validator = Validator.new(store: @store)
      @scanner = Privacy::Scanner.new
      @quorum = quorum
      @k_min = k_min
      @min_pass = min_pass_rate
      @quota = quota
      @tenants = {}
      @pending = {}
      @sources = Hash.new { |h, k| h[k] = Set.new }
      @owner = {}
      @audit = []
    end

    def public_descriptor = @signer.public_descriptor
    def enroll(tenant, descriptor, quota: nil)
      @tenants[tenant] = { verifier: Crypto::Verifier.new(descriptor), counter: 0, strikes: 0, count: 0, revoked: false, quota: quota || @quota }
    end
    def revoke(tenant) = (@tenants[tenant][:revoked] = true)
    def sources(id) = @sources[id].size
    def pending_count = @pending.size

    def submit(env)
      res = process(env)
      @audit << { tenant: env.is_a?(Hash) ? env["tenant"].to_s[0, 40] : nil, status: res.status, classes: res.classes }
      res
    rescue StandardError => e
      reject([:invalid], "unprocessable submission (#{e.class})")
    end

    def buckets = @store.buckets

    def pull(since: 0)
      Canon.dup("entries" => @ledger.since(since), "head" => @ledger.head, "root" => @store.state_root)
    end

    def rollback(lineage, to: nil, reason: "operator rollback")
      restored = @store.rollback(lineage, to: to)
      @ledger.append("action" => "rollback", "lineage" => lineage, "restores" => restored&.id, "reason" => reason)
    end

    def reconcile(prefixes)
      ids = @store.active_ids.select { |i| prefixes.include?(i[0]) }.sort
      body = { "prefixes" => prefixes.sort, "ids" => ids.map { |i| [i, @store.trust[i]] }, "head" => @ledger.head }
      body.merge("sig" => @signer.sign(Canon.digest(body)))
    end

    def fetch(ids)
      ids.filter_map do |id|
        cap = @store.fetch(id) or next
        t = @store.trust[id]
        { "capsule" => cap.data, "trust" => t, "sig" => @signer.sign(Canon.digest("id" => id, "checksum" => cap.checksum, "trust" => t)) }
      end
    end

    private

    def reject(classes, msg) = Result.new(:rejected, classes, [msg], nil, nil, nil)

    def strike(t) = t[:strikes] += 1

    def process(env)
      return reject([:invalid], "malformed envelope") unless env.is_a?(Hash) && env["tenant"].is_a?(String)
      t = @tenants[env["tenant"]]
      return reject([:unauthorized], "unknown tenant") unless t
      return reject([:unauthorized], "tenant revoked") if t[:revoked]
      return reject([:unauthorized], "tenant quarantined after repeated abuse") if t[:strikes] >= STRIKE_LIMIT
      return reject([:invalid], "malformed envelope") unless env["capsule"].is_a?(Hash) && env["counter"].is_a?(Integer)
      msg = Central.envelope_message(env["tenant"], env["counter"], env["capsule"])
      unless t[:verifier].verify?(msg, env["signature"])
        strike(t)
        return reject([:unauthorized], "bad signature")
      end
      unless env["counter"] > t[:counter]
        strike(t)
        return reject([:unauthorized], "replayed or out-of-order submission")
      end
      t[:counter] = env["counter"]
      t[:count] += 1
      return reject([:rate_limited], "quota exceeded") if t[:count] > t[:quota]
      data = env["capsule"]
      begin
        Schema.precheck!(data)
      rescue InvalidKnowledge => e then return reject([:invalid], e.message)
      rescue UnsafeKnowledge => e
        strike(t)
        return reject([:malicious], e.message)
      end
      s = data["sharing"]
      unless s.is_a?(Hash) && s["visibility"] == "shareable" && s["scope"] == "central"
        return reject([:unauthorized], "contribution carries no sharing authorisation")
      end
      findings = @scanner.scan(data)
      unless findings.empty?
        strike(t)
        return reject([:confidential], "confidential content detected: #{findings.map(&:kind).uniq.join(',')}")
      end
      rep = @validator.validate(data, level: :central, expected_id: env["id"])
      unless rep.ok?
        strike(t) if rep.classes.include?(:malicious)
        return Result.new(:rejected, rep.classes, rep.reasons, nil, nil, nil)
      end
      accept(Capsule.from(data), env["tenant"])
    end

    def attested?(cap)
      o = cap.evidence["outcomes"]
      o && o["n"] >= @k_min && o["passes"].to_f / o["n"] >= @min_pass
    end

    def accept(cap, tenant)
      res = @store.resolver
      if (hit = @dedup.find(cap))
        ex = @store.fetch(hit.id)
        @sources[ex.id] << tenant
        promote(ex.id)
        return Result.new(:duplicate, [], ["equivalent to #{ex.lineage} (#{hit.kind})"], ex.id, @store.trust[ex.id], nil)
      end
      return accept_supersede(cap, tenant) if cap.supersedes
      key = cap.skey(res)
      if (pend = @pending[key])
        pend[:sources] << tenant
        if pend[:sources].size >= @quorum
          @pending.delete(key)
          return publish(pend[:cap], "verified", pend[:sources])
        end
        return Result.new(:pending, [], ["awaiting corroboration (#{pend[:sources].size}/#{@quorum})"], cap.id, nil, nil)
      end
      return publish(cap, "provisional", Set[tenant]) if attested?(cap)
      @pending[key] = { cap: cap, sources: Set[tenant] }
      Result.new(:pending, [], ["no attested outcomes; awaiting corroboration (1/#{@quorum})"], cap.id, nil, nil)
    end

    def accept_supersede(cap, tenant)
      old = @store.fetch(cap.supersedes)
      return reject([:incompatible], "supersedes unknown or inactive capsule") unless old && @store.active?(old.id)
      cap = cap.with("lineage" => old.lineage)
      a = Evolution.assess(old, cap, @store.resolver)
      return reject([:incompatible], "not an improvement: #{a.verdict} (#{a.details})") unless a.improvement?
      if @owner[old.lineage] == tenant
        return publish(cap, "provisional", Set[tenant], supersede: true, note: a.verdict)
      end
      key = "sup:" + cap.skey(@store.resolver)
      pend = (@pending[key] ||= { cap: cap, sources: Set.new })
      pend[:sources] << tenant
      if pend[:sources].size >= @quorum
        @pending.delete(key)
        return publish(pend[:cap], "verified", pend[:sources], supersede: true, note: a.verdict)
      end
      Result.new(:pending, [], ["supersession by non-owner awaits corroboration (#{pend[:sources].size}/#{@quorum})"], cap.id, nil, nil)
    end

    def promote(id)
      return unless @store.trust[id] == "provisional" && @sources[id].size >= @quorum
      @store.trust[id] = "verified"
      @ledger.append("action" => "promote", "id" => id, "trust" => "verified")
    end

    def publish(cap, trust, sources, supersede: false, note: nil)
      lineage = cap.lineage
      if !supersede && @store.lineage_info(lineage)
        lineage = "#{lineage[0, 50]}~#{cap.id[0, 8]}"
      end
      version = @store.history(lineage).size + 1
      c = cap.with("lineage" => lineage, "version" => version, "sharing" => nil, "provenance" => nil)
      @store.put(c)
      supersede ? @store.supersede(c) : @store.activate(c.id, reason: "publish")
      @store.trust[c.id] = trust
      @sources[c.id].merge(sources)
      @owner[lineage] ||= sources.first
      e = @ledger.append("action" => supersede ? "supersede" : "publish", "lineage" => lineage, "id" => c.id,
                         "version" => version, "trust" => trust, "capsule" => c.data)
      Result.new(:published, [], [note ? "published (#{note})" : "published"], c.id, trust, e["seq"])
    end
  end
end
