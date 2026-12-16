# frozen_string_literal: true
module LI
  # Equivalence recognition, three tiers (cheap -> expensive):
  #  1. identical     : same content id
  #  2. structural    : same skey = same signature + same exact polynomial normal form (renaming/algebra safe)
  #  3. behavioural   : same output + input concepts/units (any input order or local names), different algebra;
  #                     deterministic probe points
  #                     (probabilistic identity test; false-equal probability <= (d/1009)^k by Schwartz-Zippel)
  class Dedup
    Hit = Struct.new(:id, :kind, :perm)
    MIN_BOTH = 6
    N_PROBES = 24

    def initialize(store)
      @store = store
      @skeys = Hash.new { |h, k| h[k] = Set.new }
      @bkeys = Hash.new { |h, k| h[k] = Set.new }
      @reg = {}
    end

    def attach
      @store.active.each { |c| register(c) }
      @store.subscribe { |ev, cap| ev == :activate ? register(cap) : unregister(cap) }
      self
    end

    def register(cap)
      keys = [cap.skey(@store.resolver), bkey(cap)]
      @reg[cap.id] = keys
      @skeys[keys[0]] << cap.id
      @bkeys[keys[1]] << cap.id
    end

    def unregister(cap)
      keys = @reg.delete(cap.id) or return
      @skeys[keys[0]].delete(cap.id)
      @bkeys[keys[1]].delete(cap.id)
    end

    def find(cap)
      return Hit.new(cap.id, :identical, nil) if @store.active?(cap.id)
      s = @skeys[cap.skey(@store.resolver)].find { |id| id != cap.id }
      return Hit.new(s, :structural, nil) if s
      @bkeys[bkey(cap)].each do |id|
        next if id == cap.id
        other = @store.fetch(id) or next
        perm = Dedup.equivalent(cap, other, @store.resolver)
        return Hit.new(id, :behavioral, perm) if perm
      end
      nil
    end

    def bkey(cap)
      res = @store.resolver
      los = cap.inputs.map { |i| i["min"] ? Rational(i["min"]) : Probe::DEFAULT_RANGE[0] }
      his = cap.inputs.map { |i| i["max"] ? Rational(i["max"]) : Probe::DEFAULT_RANGE[1] }
      lo, hi = los.max, his.min
      lo, hi = Probe::DEFAULT_RANGE if lo >= hi
      outs = Probe.diag(lo, hi, cap.inputs.size, 6).map do |pt|
        env = cap.input_names.zip(pt).to_h
        begin
          next "x" unless cap.applicable?(env, resolver: res)
          format("%.9e", cap.run(env, resolver: res).value.to_f)
        rescue EvalError
          "x"
        end
      end
      Canon.digest("n" => cap.inputs.size, "oc" => cap.output["concept"], "u" => cap.output["unit"], "o" => outs)
    end

    def self.ranges(a, b, perm)
      a.inputs.each_with_index.map do |ia, i|
        ib = b.inputs[perm.index(i)]
        lo = [ia["min"], ib["min"]].compact.map { |x| Rational(x) }.max || Probe::DEFAULT_RANGE[0]
        hi = [ia["max"], ib["max"]].compact.map { |x| Rational(x) }.min || Probe::DEFAULT_RANGE[1]
        lo < hi ? [lo, hi] : Probe::DEFAULT_RANGE
      end
    end

    # perm[j] = index (in a) feeding b's j-th input. Returns stats hash.
    def self.compare(a, b, perm, resolver, n: N_PROBES)
      st = { both: 0, equal: 0, differ: 0, a_only: 0, b_only: 0 }
      Probe.points(ranges(a, b, perm), n, seed: "compare").each do |pt|
        ea = a.input_names.zip(pt).to_h
        eb = b.input_names.each_with_index.to_h { |nm, j| [nm, pt[perm[j]]] }
        va = try(a, ea, resolver)
        vb = try(b, eb, resolver)
        if va && vb
          st[:both] += 1
          Capsule.close?(va, vb) ? st[:equal] += 1 : st[:differ] += 1
        elsif va then st[:a_only] += 1
        elsif vb then st[:b_only] += 1
        end
      end
      st
    end

    def self.try(cap, env, resolver)
      return nil unless cap.applicable?(env, resolver: resolver)
      cap.run(env, resolver: resolver).value
    rescue NotApplicable, Unbound
      nil
    rescue EvalError => e
      raise if e.is_a?(BudgetExceeded)
      nil
    end

    # Input alignment is fixed by concept identity (concepts are unique per capsule); only the ORDER and
    # LOCAL NAMES of inputs may differ.  Vocabulary aliases (e.g. "len" vs "length") are not guessed:
    # merging different quantities that merely share arithmetic would be unsafe.
    def self.permutations(a, b)
      perm = concept_perm(a, b)
      perm ? [perm] : []
    end

    # returns permutation if behaviourally equivalent (same function, same domain), else nil
    def self.equivalent(a, b, resolver)
      return nil unless a.inputs.size == b.inputs.size
      # same meaning of the result is required (input concepts may be aliases, the output may not)
      return nil unless a.output["unit"] == b.output["unit"] && a.output["concept"] == b.output["concept"]
      permutations(a, b).each do |perm|
        st = compare(a, b, perm, resolver)
        return perm if st[:both] >= MIN_BOTH && st[:differ].zero? && st[:a_only].zero? && st[:b_only].zero?
      end
      nil
    end

    # alignment by concept name (used for conflict detection among same-signature capsules)
    def self.concept_perm(a, b)
      ac = a.inputs.map { |i| i["concept"] }
      bc = b.inputs.map { |i| i["concept"] }
      return nil unless ac.sort == bc.sort
      perm = bc.map { |c| ac.index(c) }
      b.inputs.each_with_index.all? { |ib, j| ib["unit"] == a.inputs[perm[j]]["unit"] } ? perm : nil
    end
  end
end
