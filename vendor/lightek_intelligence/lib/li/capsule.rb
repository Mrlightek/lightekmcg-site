# frozen_string_literal: true
module LI
  # A Knowledge Capsule: problem signature + conditions + executable procedure + parameters +
  # dependencies + measured evidence. Immutable. id = SHA-256 of the semantic core (content addressed).
  class Capsule
    CORE_KEYS = %w[schema domain inputs output parameters conditions procedure].freeze
    Result = Struct.new(:value, :ops)
    Canonical = Struct.new(:expr, :conds, :used, :simplified)
    attr_reader :data

    def self.build(lineage:, domain:, inputs:, output:, result:, steps: [], conditions: [], parameters: {},
                   summary: "", tags: [], evidence: {}, supersedes: nil, version: 1, sharing: nil, provenance: nil)
      ins = Canon.dup(inputs).map { |i| i["concept"] ||= i["name"]; i["unit"] ||= ""; i }
      out = Canon.dup(output).tap { |o| o["concept"] ||= o["name"]; o["unit"] ||= "" }
      d = {
        "schema" => 1, "lineage" => lineage, "version" => version, "domain" => domain, "tags" => tags,
        "summary" => summary, "inputs" => ins, "output" => out, "parameters" => Canon.dup(parameters),
        "conditions" => Canon.dup(conditions),
        "procedure" => { "steps" => Canon.dup(steps), "result" => Canon.dup(result) },
        "evidence" => Canon.dup(evidence), "supersedes" => supersedes, "sharing" => sharing, "provenance" => provenance
      }.compact
      d["dependencies"] = calls_of(d)
      new(Canon.dup(d))
    end

    def self.from(data) = new(Canon.dup(data))

    def self.calls_of(d)
      p = d["procedure"] || {}
      exprs = Array(d["conditions"]) + Array(p["steps"]).map { |s| s[1] } + [p["result"]]
      exprs.compact.flat_map { |e| e.is_a?(Array) ? Expr.calls(e) : [] }.uniq
    rescue StandardError
      []
    end

    # numeric string for evidence vectors (exact for Rational, 12 dp for Float)
    def self.fmt(v)
      return Canon.rat(v) if v.is_a?(Rational) || v.is_a?(Integer)
      return nil unless v.is_a?(Float) && v.finite? && v.abs < 1e15
      format("%.12f", v).sub(/0+\z/, "").sub(/\.\z/, "")
    end

    def self.close?(a, b)
      return a == b if a.is_a?(Rational) && b.is_a?(Rational)
      a = a.to_f; b = b.to_f
      (a - b).abs <= 1e-9 * [1.0, a.abs, b.abs].max
    end

    def self.to_num(v)
      case v
      when Rational, Float then v
      when Integer then Rational(v)
      when String then Rational(v)
      else raise EvalError, "not numeric"
      end
    end

    def initialize(data)
      @data = data.freeze
      @canon = {}
    end

    def [](k) = @data[k]
    def lineage = @data["lineage"]
    def version = @data["version"]
    def domain = @data["domain"]
    def inputs = @data["inputs"]
    def output = @data["output"]
    def parameters = @data["parameters"] || {}
    def conditions = @data["conditions"] || []
    def steps = @data["procedure"]["steps"]
    def result_expr = @data["procedure"]["result"]
    def evidence = @data["evidence"] || {}
    def supersedes = @data["supersedes"]
    def dependencies = @data["dependencies"] || []
    def tags = @data["tags"] || []
    def input_names = inputs.map { |i| i["name"] }
    def id = (@id ||= Canon.digest(@data.slice(*CORE_KEYS)))
    def checksum = (@checksum ||= Canon.digest(@data))

    def with(changes)
      d = Canon.dup(@data).merge(Canon.dup(changes)).compact
      Capsule.new(d)
    end

    # static cost in ops (number of AST nodes evaluated in the worst case)
    def cost
      @cost ||= conditions.sum { |c| Expr.size(c) } + steps.sum { |s| Expr.size(s[1]) } + Expr.size(result_expr)
    end

    def all_exprs = conditions + steps.map { |s| s[1] } + [result_expr]

    # ---- symbolic ----------------------------------------------------------------------------
    def param_subst = parameters.transform_values { |p| Poly.const(Rational(p["default"])) }

    def poly_with(overrides, resolver = nil)
      subst = param_subst
      inputs.each { |i| subst[i["name"]] = Poly.atom("v:#{i['name']}") }
      subst.merge!(overrides)
      steps.each { |nm, e| subst[nm] = Simplify.poly(e, subst: subst, resolver: resolver) }
      Simplify.poly(result_expr, subst: subst, resolver: resolver)
    end

    # Canonical form with inputs renamed positionally ($0,$1,..) following `order`.
    def canonical(resolver = nil, order = nil)
      order ||= input_names
      @canon[order] ||= compute_canonical(resolver, order)
    end

    def compute_canonical(resolver, order)
      sub = {}
      order.each_with_index { |nm, i| sub[nm] = Poly.atom("v:$#{i}") }
      begin
        expr = poly_with(sub, resolver).to_expr
        csub = param_subst.merge(sub)
        conds = conditions.map { |c| Simplify.ex(c, subst: csub, resolver: resolver) }
        simplified = true
      rescue Poly::TooComplex
        env = parameters.transform_values { |p| Expr.n(Rational(p["default"])) }
        order.each_with_index { |nm, i| env[nm] = ["v", "$#{i}"] }
        conds = conditions.map { |c| Expr.substitute(c, env) }
        steps.each { |nm, e| env[nm] = Expr.substitute(e, env) }
        expr = Expr.substitute(result_expr, env)
        simplified = false
      end
      conds = conds.reject { |c| c == ["b", true] }.uniq.sort_by { |c| Canon.json(c) }
      vars = Expr.free_vars(expr)
      conds.each { |c| Expr.free_vars(c, vars) }
      used = vars.map { |v| v.start_with?("$") ? order[v[1..].to_i] : nil }.compact.to_set
      Canonical.new(expr, conds, used, simplified)
    end

    def essential_inputs(resolver = nil) = input_names.select { |n| canonical(resolver).used.include?(n) }

    # Structural key: equal iff same signature (concepts+units) and ring-equivalent canonical math.
    def skey(resolver = nil)
      @skey ||= begin
        sorted = inputs.sort_by { |i| i["concept"] }
        c = canonical(resolver, sorted.map { |i| i["name"] })
        Canon.digest("in" => sorted.map { |i| [i["concept"], i["unit"]] },
                     "out" => [output["concept"], output["unit"]], "e" => c.expr, "c" => c.conds)
      end
    end

    # Cheap retrieval signature: output concept + essential input concepts.
    def concept_sig(resolver = nil)
      by_name = inputs.to_h { |i| [i["name"], i["concept"]] }
      ess = essential_inputs(resolver).map { |n| by_name[n] }.sort
      Canon.digest("out" => output["concept"], "in" => ess)
    end

    # ---- execution ---------------------------------------------------------------------------
    def run(values, resolver: nil, fuel: 20_000)
      ev = Evaluator.new(fuel: fuel, resolver: resolver)
      v = apply(values, ev, 0)
      Result.new(v, ev.ops)
    end

    def build_env(values)
      env = parameters.transform_values { |p| Rational(p["default"]) }
      values.each { |k, v| env[k.to_s] = Capsule.to_num(v) if env.key?(k.to_s) }
      inputs.each do |i|
        raise Unbound, "missing input #{i['name']}" unless values.key?(i["name"]) || values.key?(i["name"].to_sym)
        env[i["name"]] = Capsule.to_num(values.key?(i["name"]) ? values[i["name"]] : values[i["name"].to_sym])
      end
      env
    end

    def apply(values, ev, depth)
      env = build_env(values)
      conditions.each do |c|
        raise NotApplicable, "precondition failed" unless ev.eval(c, env, depth) == true
      end
      steps.each { |nm, e| env[nm] = ev.eval(e, env, depth) }
      ev.eval(result_expr, env, depth)
    end

    def applicable?(values, resolver: nil)
      env = build_env(values)
      ev = Evaluator.new(resolver: resolver)
      conditions.all? { |c| ev.eval(c, env, 0) == true }
    rescue EvalError
      false
    end
  end
end
