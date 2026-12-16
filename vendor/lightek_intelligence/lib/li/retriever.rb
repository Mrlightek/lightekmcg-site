# frozen_string_literal: true
module LI
  # Exact / adapted / partial / similar retrieval without embeddings or an LLM.
  #   exact   : same output concept+unit, same input concepts+units, preconditions hold
  #   adapted : same math, but inputs renamed, extra givens ignored, or units converted exactly
  #   partial : right output but some inputs unavailable (-> sub-goals for the Composer)
  #   similar : different output concept, high sparse-cosine similarity (a hint, never auto-executed)
  class Retriever
    Match = Struct.new(:capsule, :kind, :score, :bindings, :out_factor, :missing, :applicable, :notes)
    Solution = Struct.new(:value, :capsule, :ops, :kind)
    RANK = { exact: 0, adapted: 1, partial: 2, similar: 3 }.freeze
    SIM_MIN = 0.30

    def initialize(store, index, min_trust: nil)
      @store = store
      @index = index
      @min_trust = min_trust
    end

    def find(problem, limit: 10, similar: false)
      problem = problem.reduced
      matches = {}
      @store.active_by_output(problem.goal["concept"]).each do |cap|
        m = direct(cap, problem) and matches[cap.id] = m
      end
      has_direct = matches.values.any? { |m| %i[exact adapted].include?(m.kind) }
      # similarity hints are only computed when nothing directly executable was found (or when asked for)
      (has_direct && !similar ? [] : @index.search(problem.query_tokens, limit: 25)).each do |id, score|
        next if matches.key?(id) || score < SIM_MIN
        cap = @store.fetch(id) or next
        matches[id] = Match.new(cap, :similar, score, {}, nil, [], nil, ["different output concept"])
      end
      matches.values.sort_by do |m|
        [RANK[m.kind], m.applicable == false ? 1 : 0, -@store.reliability(m.capsule.id), m.capsule.cost, m.capsule.id]
      end.first(limit)
    end

    def direct(cap, problem)
      return nil if trust_below?(cap)
      out_f = Units.factor(cap.output["unit"], problem.goal["unit"])
      return nil unless out_f
      bindings = {}
      missing = []
      notes = []
      by_name = cap.inputs.to_h { |i| [i["name"], i] }
      cap.essential_inputs(@store.resolver).each do |name|
        port = by_name[name]
        g = problem.given(port["concept"])
        f = g && Units.factor(g["unit"], port["unit"])
        if f
          bindings[name] = { "concept" => g["concept"], "factor" => f }
          notes << "#{g['unit']}->#{port['unit']}" unless f == 1
        else
          missing << port["concept"]
        end
      end
      return Match.new(cap, :partial, 0.5, bindings, out_f, missing, nil, ["missing: #{missing.join(',')}"]) unless missing.empty?
      same_sig = cap.inputs.map { |i| i["concept"] }.sort == problem.givens.map { |g| g["concept"] }.sort
      kind = same_sig && out_f == 1 && bindings.values.all? { |b| b["factor"] == 1 } ? :exact : :adapted
      applicable = nil
      if problem.values?
        applicable = cap.applicable?(values_for(cap, bindings, problem), resolver: @store.resolver)
      end
      Match.new(cap, kind, 1.0, bindings, out_f, [], applicable, notes)
    end

    def values_for(cap, bindings, problem)
      vals = {}
      cap.inputs.each { |i| vals[i["name"]] = Rational(1) }
      bindings.each do |name, b|
        vals[name] = Capsule.to_num(problem.given(b["concept"])["value"]) * b["factor"]
      end
      problem.params.each { |k, v| vals[k] = Capsule.to_num(v) if cap.parameters.key?(k) }
      vals
    end

    def solve(problem)
      problem = problem.reduced
      find(problem).each do |m|
        next unless %i[exact adapted].include?(m.kind) && m.applicable != false
        vals = values_for(m.capsule, m.bindings, problem)
        begin
          r = m.capsule.run(vals, resolver: @store.resolver)
        rescue EvalError
          next
        end
        return Solution.new(r.value * m.out_factor, m.capsule, r.ops, m.kind)
      end
      nil
    end

    private

    def trust_below?(cap)
      return false unless @min_trust
      order = { "provisional" => 0, "verified" => 1 }
      t = @store.trust[cap.id]
      t && order[t] < order[@min_trust]
    end
  end
end
