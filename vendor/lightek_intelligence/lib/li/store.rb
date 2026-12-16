# frozen_string_literal: true
module LI
  # Versioned, append-only knowledge store (in-memory; JSON snapshot/restore; maps 1:1 onto the
  # PostgreSQL JSONB schema in db/schema.sql). Nothing is ever deleted: supersede and rollback only
  # move the per-lineage "active" pointer, so full history is preserved.
  class Store
    attr_reader :stats, :failures, :trust, :events

    def initialize
      @caps = {}
      @lineages = {}                       # lineage => {"versions"=>[ids], "stack"=>[ids]}
      @aliases = {}                        # id => canonical id
      @by_out = Hash.new { |h, k| h[k] = Set.new }
      @listeners = []
      @stats = Hash.new { |h, k| h[k] = { "n" => 0, "ok" => 0, "ops" => 0 } }
      @failures = []
      @trust = {}
      @events = []
    end

    def subscribe(&blk) = @listeners << blk
    def size = active.size
    def fetch(id) = @caps[@aliases.fetch(id, id)]
    def known?(id) = @caps.key?(id) || @aliases.key?(id)
    def resolver = ->(id) { fetch(id) }
    def lineage_info(l) = @lineages[l]

    def put(cap)
      return cap if @caps.key?(cap.id)
      @caps[cap.id] = cap
      (@lineages[cap.lineage] ||= { "versions" => [], "stack" => [] })["versions"] << cap.id
      log(:put, cap)
      cap
    end

    def activate(id, reason: "activate")
      cap = @caps.fetch(id)
      l = @lineages[cap.lineage]
      return cap if l["stack"].last == id
      prev = l["stack"].last
      l["stack"] << id
      swap(prev, cap, reason)
      cap
    end

    def supersede(cap)
      put(cap)
      activate(cap.id, reason: "supersede")
    end

    # Move the pointer back. to=nil: previous version; to=id: that version; none left => lineage retired.
    def rollback(lineage, to: nil)
      l = @lineages.fetch(lineage)
      prev = l["stack"].last
      if to
        raise Error, "#{to} not in history" unless l["stack"].include?(to)
        l["stack"].pop while l["stack"].last != to
      else
        l["stack"].pop
      end
      now = l["stack"].last
      swap(prev, now && @caps[now], "rollback")
      now && @caps[now]
    end

    def deactivate_lineage(lineage, alias_to: nil)
      l = @lineages[lineage] or return
      prev = l["stack"].last
      @aliases[prev] = alias_to if alias_to && prev
      l["stack"].clear
      swap(prev, nil, "alias")
    end

    def active_id_for(lineage) = @lineages.dig(lineage, "stack")&.last
    def active = @lineages.values.filter_map { |l| (id = l["stack"].last) && @caps[id] }
    def active?(id) = @lineages.any? { |_, l| l["stack"].last == id }
    def active_by_output(concept) = @by_out[concept].map { |id| @caps[id] }
    def active_ids = active.map(&:id)
    def history(lineage) = (@lineages.dig(lineage, "versions") || []).map { |id| @caps[id] }

    def record_outcome(id, ok:, ops:)
      s = @stats[id]
      s["n"] += 1
      s["ok"] += 1 if ok
      s["ops"] += ops
    end

    def seed_outcomes(id, n:, ok:)
      s = @stats[id]
      s["n"] += n
      s["ok"] += ok
    end

    # Laplace-smoothed reliability (Beta(1,1) posterior mean)
    def reliability(id) = (@stats[id]["ok"] + 1.0) / (@stats[id]["n"] + 2.0)

    def record_failure(rec)
      @failures << rec
      rec
    end

    def known_failure?(sig, approach) = @failures.any? { |f| f["problem"] == sig && f["approach"] == approach }

    # ---- anti-entropy: 16 buckets by first hex digit of active ids ---------------------------
    def buckets(ids = nil)
      groups = (ids || active_ids).group_by { |i| i[0] }
      "0123456789abcdef".chars.to_h { |c| [c, Digest::SHA256.hexdigest((groups[c] || []).sort.join(","))] }
    end

    def state_root(ids = nil) = Digest::SHA256.hexdigest(buckets(ids).values.join)

    def snapshot
      { "capsules" => @caps.transform_values(&:data), "lineages" => Canon.dup(@lineages), "aliases" => @aliases.dup,
        "stats" => @stats.to_h, "failures" => Canon.dup(@failures), "trust" => @trust.dup }
    end

    def restore(snap)
      snap = Canon.dup(snap)
      old = active
      @caps = snap["capsules"].transform_values { |d| Capsule.new(d) }
      @lineages = snap["lineages"]
      @aliases = snap["aliases"]
      @failures = snap["failures"]
      @trust = snap["trust"]
      @stats.clear
      snap["stats"].each { |k, v| @stats[k] = v }
      @by_out.clear
      old.each { |c| notify(:deactivate, c) }
      active.each { |c| @by_out[c.output["concept"]] << c.id; notify(:activate, c) }
      self
    end

    # crash-safe persistence (write temp file, fsync-free atomic rename). Production: map to db/schema.sql.
    def save(path)
      tmp = "#{path}.tmp.#{Process.pid}"
      File.write(tmp, JSON.generate(snapshot))
      File.rename(tmp, path)
      path
    end

    def self.load(path) = new.restore(JSON.parse(File.read(path)))

    private

    def swap(prev_id, new_cap, reason)
      if prev_id && (pc = @caps[prev_id])
        @by_out[pc.output["concept"]].delete(prev_id)
        notify(:deactivate, pc)
      end
      if new_cap
        @by_out[new_cap.output["concept"]] << new_cap.id
        notify(:activate, new_cap)
      end
      log(reason.to_sym, new_cap || @caps[prev_id])
    end

    def log(kind, cap) = @events << { "event" => kind.to_s, "id" => cap&.id, "lineage" => cap&.lineage }
    def notify(ev, cap) = @listeners.each { |l| l.call(ev, cap) }
  end
end
