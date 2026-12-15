# frozen_string_literal: true
module LI
  # Resource optimisation: choose among memo / retrieve / compose / calculate.
  # Each strategy i has an estimated cost c_i (deterministic "ops") and success probability p_i
  # (Laplace-smoothed from history). Trying independent strategies in ascending c_i/p_i minimises the
  # expected total cost  E = sum_i c_i * prod_{j<i}(1-p_j)   (exchange argument; see docs/MATH.md).
  class Optimizer
    Attempt = Struct.new(:strategy, :est_cost, :p, :ratio, :ok, :ops)
    Outcome = Struct.new(:value, :strategy, :ops, :trace, :capsule_id)

    # E[cost] of trying strategies [[c, p], ...] in the given order until one succeeds
    def self.expected_cost(strategies)
      reach = 1.0
      strategies.sum { |c, p| e = reach * c; reach *= (1 - p); e }
    end

    def initialize(inst)
      @i = inst
      @stat = Hash.new { |h, k| h[k] = [0, 0] }   # strategy => [successes, trials]
      @plan_edges = nil
    end

    def p_of(s) = (@stat[s][0] + 1.0) / (@stat[s][1] + 2.0)

    def solve(problem, calculator: nil, calc_cost: 500)
      problem = problem.reduced
      raise Error, "solve needs concrete values" unless problem.values?
      key = problem.instance_key
      plan = []
      cached = @i.cache.get(key)
      cached = nil if cached && !Cache.cids(cached).all? { |id| @i.store.active?(id) }
      plan << [:memo, 1.0, 1.0] if cached
      m = @i.retriever.find(problem).find { |x| %i[exact adapted].include?(x.kind) && x.applicable != false }
      if m
        n = @i.store.size
        plan << [:retrieve, 1 + Math.log2(n + 1) + m.capsule.cost, @i.store.reliability(m.capsule.id)]
      end
      est_edges = @plan_edges || @i.store.size
      plan << [:compose, est_edges + 20, p_of(:compose)] if @i.store.size.positive?
      plan << [:calculate, calc_cost.to_f, 1.0] if calculator
      plan.sort_by! { |_, c, p| [c / p, c] }
      trace = []
      total = 0
      plan.each do |strat, c, p|
        att = Attempt.new(strat, c.round(2), p.round(3), (c / p).round(2), false, 0)
        trace << att
        value, ops, cids = run(strat, problem, key, cached, calculator, calc_cost)
        att.ops = ops
        total += ops
        @stat[strat][1] += 1 unless strat == :memo
        next if value.nil?
        @stat[strat][0] += 1 unless strat == :memo
        att.ok = true
        @i.cache.set(key, Cache.encode(value, cids)) unless strat == :memo
        return Outcome.new(value, strat, total, trace, cids.first)
      end
      Outcome.new(nil, :unsolved, total, trace, nil)
    end

    private

    def run(strat, problem, key, cached, calculator, calc_cost)
      case strat
      when :memo then [Cache.decode(cached), 1, Cache.cids(cached)]
      when :retrieve
        sol = @i.retriever.solve(problem)
        if sol
          @i.store.record_outcome(sol.capsule.id, ok: true, ops: sol.ops)
          [sol.value, 1 + Math.log2(@i.store.size + 1).ceil + sol.ops, [sol.capsule.id]]
        else [nil, 1, []]
        end
      when :compose
        begin
          comp = @i.composer.compose(problem)
        rescue Unsolvable, Poly::TooComplex
          return [nil, @i.store.size / 4 + 1, []]
        end
        @plan_edges = comp.edges
        vals = problem.givens.to_h { |g| [g["concept"], Capsule.to_num(g["value"])] }
        ops = comp.edges + comp.capsule.cost
        out = @i.acquisition.learn_capsule(comp.capsule)
        if %i[learned duplicate].include?(out.status)
          sol = @i.retriever.solve(problem)
          return [sol.value, ops + sol.ops, [sol.capsule.id]] if sol
        end
        [@i.composer.run_plan(comp.node, vals), ops + comp.cost, comp.used_ids]
      when :calculate
        vals = problem.givens.to_h { |g| [g["concept"], Capsule.to_num(g["value"])] }
        v = calculator.call(vals)
        if v && (str = Capsule.fmt(v))
          @i.acquisition.observe(problem, vals, str)
          @i.auto_learn(problem)
        end
        [v, calc_cost, []]
      end
    end
  end
end
