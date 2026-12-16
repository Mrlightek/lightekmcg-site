# frozen_string_literal: true
module LI
  # Knowledge composition over an AND/OR dependency hypergraph.
  #  * concept nodes, capsule hyperedges (all essential inputs -> one output)
  #  * Knuth's generalisation of Dijkstra (1977): cost(c) = min over producers (capsule.cost + sum cost(inputs))
  #    => cheapest derivation, O((V+E) log V)
  #  * several producers with preconditions become a guard chain  if(cond1, A, if(cond2, B, ..))
  #  * the plan is inlined and reduced to exact polynomial normal form (lowest terms) -> one new capsule
  #  * an independent step-by-step plan runner cross-checks the symbolic result (N-version check)
  class Composer
    Composition = Struct.new(:capsule, :node, :cost, :used_ids, :edges)
    Node = Struct.new(:concept, :unit, :given, :alts)
    Alt = Struct.new(:cap, :children, :factor, :params)

    class MinHeap
      def initialize = @a = []
      def empty? = @a.empty?

      def push(x)
        @a << x
        i = @a.size - 1
        while i > 0 && (@a[(i - 1) / 2] <=> @a[i]) > 0
          @a[(i - 1) / 2], @a[i] = @a[i], @a[(i - 1) / 2]
          i = (i - 1) / 2
        end
      end

      def pop
        top = @a[0]
        last = @a.pop
        unless @a.empty?
          @a[0] = last
          i = 0
          loop do
            l = 2 * i + 1; r = l + 1; m = i
            m = l if l < @a.size && (@a[l] <=> @a[m]) < 0
            m = r if r < @a.size && (@a[r] <=> @a[m]) < 0
            break if m == i
            @a[m], @a[i] = @a[i], @a[m]
            i = m
          end
        end
        top
      end
    end

    def initialize(store) = @store = store

    def compose(problem, params: {})
      problem = problem.reduced
      @problem = problem
      @params = problem.params.merge(params)
      goal = problem.goal["concept"]
      raise Unsolvable, "goal is already given" if problem.given(goal)
      analyze(problem)
      poly, conds, node = build(goal, problem.goal["unit"], Set.new)
      expr = poly.to_expr
      conds = conds.uniq.sort_by { |c| Canon.json(c) }
      cap = materialize(problem, expr, conds, node)
      used = collect_ids(node).to_a.sort
      Composition.new(cap, node, @dist[goal], used, @edges)
    end

    # cheapest-derivation DP only (used by the resource optimizer to estimate cost)
    def estimate(problem)
      problem = problem.reduced
      analyze(problem)
      [@dist[problem.goal["concept"]], @edges]
    end

    def run_plan(node, values)
      if node.given
        return Capsule.to_num(values.fetch(node.concept)) * Units.factor(node.given["unit"], node.unit)
      end
      node.alts.each do |alt|
        vals = alt.cap.inputs.to_h { |i| [i["name"], Rational(1)] }
        alt.children.each { |name, child| vals[name] = run_plan(child, values) }
        vals.merge!(alt.params)
        return alt.cap.run(vals, resolver: @store.resolver).value * alt.factor
      rescue NotApplicable
        next
      end
      raise NotApplicable, "no applicable derivation for #{node.concept}"
    end

    private

    # The consumer graph (concept -> capsules needing it) is cached per store epoch, so a composition
    # request costs O(reachable edges * log V) instead of O(store size).
    def graph
      epoch = @store.events.size
      return @graph if @graph && @graph_epoch == epoch
      res = @store.resolver
      consumers = Hash.new { |h, k| h[k] = [] }
      needs_n = {}
      noneed = []
      @store.active.each do |cap|
        by_name = cap.inputs.to_h { |i| [i["name"], i["concept"]] }
        needs = cap.essential_inputs(res).map { |n| by_name[n] }.uniq
        needs_n[cap.id] = needs.size
        needs.each { |c| consumers[c] << cap }
        noneed << cap if needs.empty?
      end
      @graph_epoch = epoch
      @graph = { consumers: consumers, needs_n: needs_n, noneed: noneed }
    end

    def analyze(problem)
      g = graph
      @dist = {}
      @alts = Hash.new { |h, k| h[k] = [] }
      @edges = 0
      remaining = Hash.new { |h, k| h[k] = g[:needs_n][k] }
      sums = Hash.new(0)
      heap = MinHeap.new
      g[:noneed].each { |cap| relax(cap, 0, heap) }
      problem.givens.each do |gv|
        @dist[gv["concept"]] = 0
        heap.push([0, gv["concept"]])
      end
      done = Set.new
      until heap.empty?
        d, c = heap.pop
        next if done.include?(c) || d > @dist[c]
        done << c
        (g[:consumers].key?(c) ? g[:consumers][c] : []).each do |cap|
          @edges += 1
          sums[cap.id] += d
          remaining[cap.id] -= 1
          relax(cap, sums[cap.id], heap) if remaining[cap.id].zero?
        end
      end
    end

    def relax(cap, input_cost, heap)
      cost = cap.cost + input_cost
      out = cap.output["concept"]
      @alts[out] << [cost, cap]
      return if @dist.key?(out) && @dist[out] <= cost
      @dist[out] = cost
      heap.push([cost, out])
    end

    def build(concept, unit, visiting)
      if (g = @problem.given(concept))
        f = Units.factor(g["unit"], unit) or raise Unsolvable, "unit mismatch for #{concept}"
        return [Poly.atom("v:#{concept}").scale(f), [], Node.new(concept, unit, g, [])]
      end
      raise Unsolvable, "no derivation for #{concept}" unless @alts.key?(concept)
      raise Unsolvable, "cycle at #{concept}" if visiting.include?(concept)
      visiting << concept
      opts = []
      @alts[concept].sort_by { |cost, cap| [cost, cap.id] }.each do |_cost, cap|
        opts << build_alt(cap, unit, visiting)
      rescue Unsolvable
        next
      end
      visiting.delete(concept)
      raise Unsolvable, "no derivation for #{concept}" if opts.empty?
      cut = opts.index { |o| o[1].empty? }
      opts = opts.first(cut + 1) if cut
      return [opts[0][0], [], Node.new(concept, unit, nil, [opts[0][2]])] if cut == 0
      if opts.size == 1
        return [opts[0][0], opts[0][1], Node.new(concept, unit, nil, [opts[0][2]])]
      end
      tail = cut ? opts.last[0].to_expr : ["na"]
      guarded = cut ? opts[0...-1] : opts
      guarded.reverse_each do |pl, conds, _|
        g = conds.size == 1 ? conds[0] : ["and", *conds]
        tail = ["if", g, pl.to_expr, tail]
      end
      [Simplify.poly(tail), [], Node.new(concept, unit, nil, opts.map { |o| o[2] })]
    end

    def build_alt(cap, unit, visiting)
      res = @store.resolver
      overrides = {}
      children = {}
      conds = []
      essential = cap.essential_inputs(res)
      cap.inputs.each do |port|
        if essential.include?(port["name"])
          pl, cc, node = build(port["concept"], port["unit"], visiting)
          overrides[port["name"]] = pl
          children[port["name"]] = node
          conds.concat(cc)
        else
          overrides[port["name"]] = Poly.const(1)
        end
      end
      pparams = {}
      cap.parameters.each_key do |pn|
        next unless @params.key?(pn)
        pparams[pn] = Capsule.to_num(@params[pn])
        overrides[pn] = Poly.const(pparams[pn])
      end
      f = Units.factor(cap.output["unit"], unit) or raise Unsolvable, "output unit mismatch"
      pl = cap.poly_with(overrides, res)
      pl = pl.scale(f) unless f == 1
      csub = cap.param_subst.merge(overrides)
      cap.conditions.each do |c|
        e = Simplify.ex(c, subst: csub, resolver: res)
        conds << e unless e == ["b", true]
      end
      [pl, conds, Alt.new(cap, children, f, pparams)]
    end

    def collect_ids(node, acc = Set.new)
      node.alts.each do |a|
        acc << a.cap.id
        a.children.each_value { |c| collect_ids(c, acc) }
      end
      acc
    end

    def materialize(problem, expr, conds, node)
      vars = Expr.free_vars(expr)
      conds.each { |c| Expr.free_vars(c, vars) }
      used = vars.to_a.sort
      inputs = used.map { |c| { name: c, concept: c, unit: problem.given(c)["unit"] } }
      goal = problem.goal
      tag = Canon.digest("e" => expr, "c" => conds)[0, 8]
      cap = Capsule.build(lineage: "composed.#{goal['concept']}.#{tag}", domain: problem.domain || "composed",
                          inputs: inputs, output: { name: goal["concept"], concept: goal["concept"], unit: goal["unit"] },
                          result: expr, conditions: conds, summary: "composed #{goal['concept']}",
                          tags: %w[composed], provenance: { "composed_of" => collect_ids(node).to_a.sort })
      vectors = []
      Probe.points(used.map { Probe::DEFAULT_RANGE }, 48, seed: "compose").each do |pt|
        vals = used.zip(pt).to_h
        env = vals.dup
        next unless cap.applicable?(env, resolver: @store.resolver)
        out = begin
          run_plan(node, vals)
        rescue EvalError
          next
        end
        s = Capsule.fmt(out) or next
        vectors << { "in" => vals.transform_values { |v| Capsule.fmt(v) }, "out" => s }
        break if vectors.size >= 8
      end
      cap.with("evidence" => { "vectors" => vectors })
    end
  end
end
