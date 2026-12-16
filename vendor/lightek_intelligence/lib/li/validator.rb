# frozen_string_literal: true
module LI
  # Strict structural schema (allow-list). Anything not explicitly allowed is rejected.
  module Schema
    ALLOWED = %w[schema lineage version domain tags summary inputs output parameters conditions procedure
                 dependencies evidence supersedes sharing provenance].freeze
    LINEAGE = /\A[a-z][a-z0-9_.~-]{0,63}\z/
    DOMAIN  = /\A[a-z][a-z0-9_.-]{0,40}\z/
    TAG     = /\A[a-z0-9_.-]{1,32}\z/
    UNIT    = %r{\A[a-z0-9_/^%.]{0,16}\z}
    TEXT    = /\A[\x20-\x7E]{0,160}\z/
    MAX_BYTES = 65_536
    module_function

    def bad(msg) = raise(InvalidKnowledge, msg)

    def depth_check!(o, d = 0)
      raise UnsafeKnowledge, "nesting too deep" if d > 40
      case o
      when Hash then o.each { |k, v| bad("non-string key") unless k.is_a?(String); depth_check!(v, d + 1) }
      when Array then o.each { |v| depth_check!(v, d + 1) }
      when Float then bad("floats are not allowed")
      when String, Integer, true, false, nil then nil
      else bad("unsupported value type")
      end
    end

    def precheck!(d)
      bad("capsule must be an object") unless d.is_a?(Hash)
      depth_check!(d)
      raise UnsafeKnowledge, "capsule too large" if Canon.json(d).bytesize > MAX_BYTES
    end

    def hex?(s) = s.is_a?(String) && s =~ Expr::ID_RE

    def check!(d)
      precheck!(d)
      extra = d.keys - ALLOWED
      bad("unknown fields: #{extra.first(3).join(',')}") unless extra.empty?
      bad("schema must be 1") unless d["schema"] == 1
      bad("bad lineage") unless d["lineage"].is_a?(String) && d["lineage"] =~ LINEAGE
      bad("bad version") unless d["version"].is_a?(Integer) && d["version"].between?(1, 10_000)
      bad("bad domain") unless d["domain"].is_a?(String) && d["domain"] =~ DOMAIN
      bad("bad tags") unless d["tags"].is_a?(Array) && d["tags"].size <= 8 && d["tags"].all? { |t| t.is_a?(String) && t =~ TAG }
      bad("bad summary") unless d["summary"].is_a?(String) && d["summary"] =~ TEXT
      ins = d["inputs"]
      bad("inputs must be 1..8") unless ins.is_a?(Array) && ins.size.between?(1, 8)
      ins.each { |i| port!(i, true) }
      names = ins.map { |i| i["name"] }
      bad("duplicate input names") unless names.uniq.size == names.size
      bad("duplicate input concepts") unless ins.map { |i| i["concept"] }.uniq.size == ins.size
      port!(d["output"], false)
      params = d["parameters"] || {}
      bad("bad parameters") unless params.is_a?(Hash) && params.size <= 8
      params.each do |k, p|
        bad("bad parameter name") unless k =~ Expr::IDENT && !names.include?(k)
        bad("bad parameter") unless p.is_a?(Hash) && (p.keys - %w[default min max unit]).empty? && p["default"].to_s =~ Expr::NUM_RE
        %w[min max].each { |m| bad("bad parameter bound") if p[m] && p[m] !~ Expr::NUM_RE }
      end
      conds = d["conditions"] || []
      bad("bad conditions") unless conds.is_a?(Array) && conds.size <= 8
      pr = d["procedure"]
      bad("bad procedure") unless pr.is_a?(Hash) && (pr.keys - %w[steps result]).empty? && pr["result"].is_a?(Array)
      steps = pr["steps"] || []
      bad("bad steps") unless steps.is_a?(Array) && steps.size <= 16 &&
                              steps.all? { |s| s.is_a?(Array) && s.size == 2 && s[0].is_a?(String) && s[0] =~ Expr::IDENT }
      sn = steps.map(&:first)
      bad("step name clash") unless (sn + names + params.keys).uniq.size == sn.size + names.size + params.size
      bad("bad dependencies") unless d["dependencies"].nil? || (d["dependencies"].is_a?(Array) && d["dependencies"].size <= 16 && d["dependencies"].all? { |x| hex?(x) })
      bad("bad supersedes") unless d["supersedes"].nil? || hex?(d["supersedes"])
      evidence!(d["evidence"] || {}, names)
      sharing!(d["sharing"]) if d.key?("sharing")
      prov = d["provenance"]
      if prov
        bad("bad provenance") unless prov.is_a?(Hash) && (prov.keys - %w[composed_of origin method]).empty? &&
                                     (prov["composed_of"] || []).all? { |x| hex?(x) } &&
                                     %w[origin method].all? { |k| prov[k].nil? || prov[k].to_s =~ TEXT }
      end
      true
    end

    def port!(i, input)
      allowed = input ? %w[name concept unit min max] : %w[name concept unit]
      bad("bad port") unless i.is_a?(Hash) && (i.keys - allowed).empty?
      bad("bad port name") unless i["name"].is_a?(String) && i["name"] =~ Expr::IDENT
      bad("bad concept") unless i["concept"].is_a?(String) && i["concept"] =~ Expr::IDENT
      bad("bad unit") unless i["unit"].is_a?(String) && i["unit"] =~ UNIT
      %w[min max].each { |m| bad("bad bound") if i[m] && (!i[m].is_a?(String) || i[m] !~ Expr::NUM_RE) }
      bad("min >= max") if i["min"] && i["max"] && Rational(i["min"]) >= Rational(i["max"])
    end

    def vec!(v, names)
      bad("bad vector") unless v.is_a?(Hash) && (v.keys - %w[in out public]).empty? && v["in"].is_a?(Hash)
      bad("vector inputs mismatch") unless v["in"].keys.sort == names.sort
      bad("bad vector value") unless v["in"].values.all? { |x| x.is_a?(String) && x =~ Expr::NUM_RE } &&
                                    v["out"].is_a?(String) && v["out"] =~ Expr::NUM_RE
      bad("bad public flag") unless v["public"].nil? || [true, false].include?(v["public"])
    end

    def evidence!(e, names)
      bad("bad evidence") unless e.is_a?(Hash) && (e.keys - %w[vectors outcomes corrections]).empty?
      %w[vectors corrections].each do |k|
        list = e[k] || []
        bad("too many #{k}") unless list.is_a?(Array) && list.size <= (k == "vectors" ? 64 : 16)
        list.each { |v| vec!(v, names) }
      end
      if (o = e["outcomes"])
        ok = o.is_a?(Hash) && (o.keys - %w[n passes mean_abs_err]).empty? && o["n"].is_a?(Integer) &&
             o["passes"].is_a?(Integer) && o["passes"].between?(0, o["n"]) && o["n"] <= 10_000_000
        bad("bad outcomes") unless ok
      end
    end

    def sharing!(s)
      ok = s.is_a?(Hash) && (s.keys - %w[visibility authorized_by scope authorized_at classification]).empty? &&
           %w[private shareable].include?(s["visibility"]) &&
           %w[authorized_by authorized_at classification].all? { |k| s[k].nil? || s[k].to_s =~ /\A[\x20-\x7E]{0,64}\z/ }
      bad("bad sharing block") unless ok
    end
  end

  # Multi-check validation: schema, safety, identity, applicability, correctness, reproducibility,
  # compatibility, efficiency.  Failure classes: :invalid :malicious :inapplicable :incorrect
  # :unreproducible :incompatible :inefficient
  class Validator
    Report = Struct.new(:checks, :metrics) do
      def ok? = checks.all? { |c| c[:ok] }
      def failures = checks.reject { |c| c[:ok] }
      def classes = failures.map { |c| c[:class] }.uniq
      def reasons = failures.map { |c| "#{c[:name]}: #{c[:detail]}" }
    end
    class Failed < StandardError
      attr_reader :klass
      def initialize(msg, klass = nil) = (super(msg); @klass = klass)
    end
    DEFAULTS = { min_vectors: 3, max_cost: 400, probes: 16, fuel: 5_000 }.freeze

    def initialize(store: nil, limits: {})
      @store = store
      @lim = DEFAULTS.merge(limits)
    end

    def validate(input, level: :local, expected_id: nil)
      data = input.is_a?(Capsule) ? input.data : input
      rep = Report.new([], {})
      cap = nil
      return rep unless step(rep, "schema", :invalid) { Schema.check!(data); "ok" }
      return rep unless step(rep, "safety", :malicious) { cap = Capsule.from(data); safety!(cap); "ok" }
      return rep unless step(rep, "identity", :malicious) { identity!(cap, expected_id); "ok" }
      return rep unless step(rep, "applicability", :inapplicable) { applicability!(cap, rep) }
      step(rep, "correctness", :incorrect) { correctness!(cap) }
      step(rep, "reproducibility", :unreproducible) { reproducibility!(cap) }
      step(rep, "compatibility", :incompatible) { compatibility!(cap) } unless level == :import
      step(rep, "efficiency", :inefficient) { efficiency!(cap, rep) }
      rep
    end

    private

    def step(rep, name, klass)
      detail = yield
      rep.checks << { name: name, ok: true, class: klass, detail: detail.to_s }
      true
    rescue UnsafeKnowledge, BudgetExceeded => e
      rep.checks << { name: name, ok: false, class: :malicious, detail: e.message }
      false
    rescue InvalidKnowledge => e
      rep.checks << { name: name, ok: false, class: :invalid, detail: e.message }
      false
    rescue Failed => e
      rep.checks << { name: name, ok: false, class: e.klass || klass, detail: e.message }
      false
    rescue ZeroDivisionError, ArgumentError, TypeError, NoMethodError => e
      rep.checks << { name: name, ok: false, class: :invalid, detail: "#{e.class}: #{e.message[0, 80]}" }
      false
    end

    def safety!(cap)
      declared = cap.input_names + cap.parameters.keys
      cap.conditions.each { |c| check_expr!(c, declared) }
      cap.steps.each do |nm, e|
        check_expr!(e, declared)
        declared += [nm]
      end
      check_expr!(cap.result_expr, declared)
      raise InvalidKnowledge, "dependencies mismatch" unless cap.dependencies.sort == Capsule.calls_of(cap.data).sort
      cap.dependencies.each do |id|
        raise Failed.new("unknown dependency #{id[0, 8]}", :incompatible) unless @store&.fetch(id)
      end
      raise UnsafeKnowledge, "call chain too deep" if call_depth(cap, 0) > 4
    end

    def check_expr!(e, declared)
      Expr.validate!(e)
      unbound = Expr.free_vars(e).to_a - declared
      raise InvalidKnowledge, "unbound variable #{unbound.first}" unless unbound.empty?
    end

    def call_depth(cap, d)
      return d if cap.dependencies.empty?
      cap.dependencies.map { |id| (dep = @store&.fetch(id)) ? call_depth(dep, d + 1) : d + 1 }.max
    end

    def identity!(cap, expected_id)
      raise UnsafeKnowledge, "content id mismatch (tampering)" if expected_id && expected_id != cap.id
    end

    def resolver = @store&.resolver

    def ranges(cap)
      cap.inputs.map do |i|
        [i["min"] ? Rational(i["min"]) : Probe::DEFAULT_RANGE[0], i["max"] ? Rational(i["max"]) : Probe::DEFAULT_RANGE[1]]
      end
    end

    def valid_points(cap)
      Probe.points(ranges(cap), @lim[:probes] * 8, seed: "validate")
           .map { |pt| cap.input_names.zip(pt).to_h }
           .select { |env| cap.applicable?(env, resolver: resolver) }.first(@lim[:probes])
    end

    def applicability!(cap, rep)
      c = cap.canonical(resolver)
      raise Failed.new("preconditions are contradictory", :inapplicable) if c.conds.include?(["b", false])
      pts = valid_points(cap)
      raise Failed.new("preconditions unsatisfiable over declared domain", :inapplicable) if pts.size < 3
      ok = 0
      max_ops = 0
      pts.each do |env|
        r = cap.run(env, resolver: resolver, fuel: @lim[:fuel])
        ok += 1
        max_ops = [max_ops, r.ops].max
      rescue NotApplicable
        next
      rescue BudgetExceeded
        raise
      rescue EvalError => e
        raise Failed.new("undefined on admissible input (#{e.message})", :inapplicable)
      end
      raise Failed.new("no admissible probe evaluated", :inapplicable) if ok < 3
      rep.metrics[:max_ops] = max_ops
      "#{ok}/#{pts.size} probes defined"
    end

    def correctness!(cap)
      vecs = cap.evidence["vectors"] || []
      raise Failed.new("needs >= #{@lim[:min_vectors]} evidence vectors (has #{vecs.size})", :incorrect) if vecs.size < @lim[:min_vectors]
      vecs.each_with_index do |v, i|
        env = v["in"].transform_values { |x| Rational(x) }
        raise Failed.new("vector #{i} violates preconditions", :incorrect) unless cap.applicable?(env, resolver: resolver)
        got = cap.run(env, resolver: resolver, fuel: @lim[:fuel]).value
        raise Failed.new("vector #{i}: expected #{v['out']}, got #{Capsule.fmt(got)}", :incorrect) unless Capsule.close?(got, Rational(v["out"]))
      end
      "#{vecs.size} vectors reproduced"
    end

    def reproducibility!(cap)
      pts = valid_points(cap).first(8)
      c = cap.canonical(resolver)
      pts.each do |env|
        a = cap.run(env, resolver: resolver, fuel: @lim[:fuel]).value
        b = cap.run(env, resolver: resolver, fuel: @lim[:fuel]).value
        raise Failed.new("non-deterministic evaluation", :unreproducible) unless a == b
        next unless c.simplified
        ev = Evaluator.new(fuel: @lim[:fuel], resolver: resolver)
        cenv = cap.input_names.each_with_index.to_h { |nm, i| ["$#{i}", env[nm]] }
        alt = ev.eval(c.expr, cenv)
        raise Failed.new("canonical form disagrees with interpreter", :unreproducible) unless Capsule.close?(a, alt)
      rescue NotApplicable
        next
      end
      "deterministic; canonical form agrees on #{pts.size} probes"
    end

    def compatibility!(cap)
      return "no store" unless @store
      @store.active_by_output(cap.output["concept"]).each do |other|
        next if other.id == cap.id || other.id == cap.supersedes || other.skey(resolver) == cap.skey(resolver)
        perm = Dedup.concept_perm(other, cap) or next
        st = Dedup.compare(other, cap, perm, resolver)
        raise Failed.new("disagrees with active #{other.lineage} on #{st[:differ]} probes", :incompatible) if st[:differ] > 0
      end
      "consistent with active knowledge"
    end

    def efficiency!(cap, rep)
      rep.metrics[:cost] = cap.cost
      raise Failed.new("cost #{cap.cost} exceeds #{@lim[:max_cost]}", :inefficient) if cap.cost > @lim[:max_cost]
      "cost #{cap.cost} ops"
    end
  end
end
