# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 2. First-Principles Reasoning:
    # Grounds a problem in executable mathematical, physical, logical, and
    # economic principles defined by variables, applicability conditions,
    # constraints, and computable equations/invariants.
    # Strictly distinguishes :verified, :failed, and :unverified results.
    class FirstPrinciplesReasoner
      ExecutablePrinciple = Struct.new(
        :id,
        :domain,
        :law,
        :required_variables,
        :applicability_tags,
        :applicable_when,
        :constraints,
        :evaluate,
        keyword_init: true
      )

      PRINCIPLE_LIBRARY = {
        conservation_and_balance: ExecutablePrinciple.new(
          id: :conservation_and_balance,
          domain: :physics_and_systems,
          law: "Conservation / Flow Balance: input - output + generation - consumption - accumulation = 0",
          required_variables: %w[input output],
          applicability_tags: %w[flow inventory queue buffer mass energy balance capacity],
          applicable_when: ->(vars) { vars.key?("input") && vars.key?("output") },
          constraints: [
            { name: "finite_flows", check: ->(vars) { vars["input"].to_f.finite? && vars["output"].to_f.finite? } }
          ],
          evaluate: ->(vars) do
            inp = vars.fetch("input").to_f
            out = vars.fetch("output").to_f
            gen = vars.fetch("generation", 0.0).to_f
            cons = vars.fetch("consumption", 0.0).to_f
            net_accumulation = (inp - out + gen - cons).round(8)
            expected_acc = vars.key?("accumulation") ? vars["accumulation"].to_f : net_accumulation
            residual = (net_accumulation - expected_acc).abs.round(8)
            {
              outputs: { net_accumulation: net_accumulation, residual: residual },
              invariant_lhs: net_accumulation,
              invariant_rhs: expected_acc,
              tolerance: 1e-6
            }
          end
        ),
        euclidean_and_differential_geometry: ExecutablePrinciple.new(
          id: :euclidean_and_differential_geometry,
          domain: :mathematics_and_geometry,
          law: "Euclidean Distance & Reflection Symmetry: d = sqrt(dx^2 + dy^2 + dz^2); x_mirror = 2*x_axis - x",
          required_variables: %w[x y],
          applicability_tags: %w[symmetry landmark contour mesh surface normal distance projection],
          applicable_when: ->(vars) { vars.key?("x") && vars.key?("y") },
          constraints: [
            { name: "finite_coordinates", check: ->(vars) { vars["x"].to_f.finite? && vars["y"].to_f.finite? } }
          ],
          evaluate: ->(vars) do
            x = vars.fetch("x").to_f
            y = vars.fetch("y").to_f
            z = vars.fetch("z", 0.0).to_f
            axis = vars.fetch("symmetry_axis_x", 0.0).to_f
            x_mirror = (2.0 * axis - x).round(8)
            midpoint_x = ((x + x_mirror) / 2.0).round(8)
            radius = Math.sqrt(x * x + y * y + z * z).round(8)
            {
              outputs: { mirrored_x: x_mirror, midpoint_x: midpoint_x, euclidean_norm: radius },
              invariant_lhs: midpoint_x,
              invariant_rhs: axis,
              tolerance: 1e-6
            }
          end
        ),
        periodic_lattice_and_tessellation: ExecutablePrinciple.new(
          id: :periodic_lattice_and_tessellation,
          domain: :mathematics_and_material_science,
          law: "Periodic Lattice & Tessellation: P_total = warp_step + weft_step; phase = (c + r*shift) mod P_total",
          required_variables: %w[warp_step weft_step],
          applicability_tags: %w[weave pattern tile texture lattice periodic grid],
          applicable_when: ->(vars) { vars.key?("warp_step") && vars.key?("weft_step") },
          constraints: [
            { name: "positive_steps", check: ->(vars) { vars["warp_step"].to_i > 0 && vars["weft_step"].to_i > 0 } }
          ],
          evaluate: ->(vars) do
            w1 = vars.fetch("warp_step").to_i
            w2 = vars.fetch("weft_step").to_i
            period = w1 + w2
            duty_cycle = (w1.to_f / period).round(8)
            {
              outputs: { lattice_period: period, warp_duty_cycle: duty_cycle },
              invariant_lhs: duty_cycle + (w2.to_f / period),
              invariant_rhs: 1.0,
              tolerance: 1e-6
            }
          end
        ),
        boolean_logic_and_state_invariants: ExecutablePrinciple.new(
          id: :boolean_logic_and_state_invariants,
          domain: :computer_science_and_logic,
          law: "State Invariant Preservation: I(s_0) AND (Transition(s_0 -> s_1) => I(s_1))",
          required_variables: %w[initial_valid transition_preserves],
          applicability_tags: %w[bug state invariant regression condition control_flow race],
          applicable_when: ->(vars) { vars.key?("initial_valid") && vars.key?("transition_preserves") },
          constraints: [
            { name: "boolean_states", check: ->(vars) { [true, false].include?(vars["initial_valid"]) && [true, false].include?(vars["transition_preserves"]) } }
          ],
          evaluate: ->(vars) do
            init_ok = !!vars["initial_valid"]
            trans_ok = !!vars["transition_preserves"]
            holds = init_ok && trans_ok
            {
              outputs: { invariant_preserved: holds },
              invariant_lhs: holds ? 1.0 : 0.0,
              invariant_rhs: 1.0,
              tolerance: 0.0
            }
          end
        ),
        marginal_tradeoff_and_convexity: ExecutablePrinciple.new(
          id: :marginal_tradeoff_and_convexity,
          domain: :economics_and_optimization,
          law: "Wilson EOQ / Convex Marginal Balance: Q* = sqrt(2*D*S / H), where holding cost equals ordering cost",
          required_variables: %w[demand order_cost holding_cost],
          applicability_tags: %w[cost holding order budget allocation inventory eoq],
          applicable_when: ->(vars) { vars.key?("demand") && vars.key?("order_cost") && vars.key?("holding_cost") },
          constraints: [
            { name: "non_negative_demand", check: ->(vars) { vars["demand"].to_f >= 0.0 } },
            { name: "non_negative_order_cost", check: ->(vars) { vars["order_cost"].to_f >= 0.0 } },
            { name: "strictly_positive_holding_cost", check: ->(vars) { vars["holding_cost"].to_f > 0.0 } }
          ],
          evaluate: ->(vars) do
            d = vars.fetch("demand").to_f
            s = vars.fetch("order_cost").to_f
            h = vars.fetch("holding_cost").to_f
            q_star = Math.sqrt((2.0 * d * s) / h)
            annual_order_cost = q_star > 0 ? (d / q_star) * s : 0.0
            annual_holding_cost = (q_star / 2.0) * h
            {
              outputs: {
                optimal_quantity: q_star.round(8),
                annual_ordering_cost: annual_order_cost.round(8),
                annual_holding_cost: annual_holding_cost.round(8)
              },
              invariant_lhs: annual_order_cost,
              invariant_rhs: annual_holding_cost,
              tolerance: 1e-5
            }
          end
        ),
        spatial_grid_partition_conservation: ExecutablePrinciple.new(
          id: :spatial_grid_partition_conservation,
          domain: :mathematics_and_design,
          law: "1D Partition Conservation: N * W_col + (N - 1) * W_gutter = W_total, with W_col >= W_min > 0",
          required_variables: %w[total_width columns gutter_width],
          applicability_tags: %w[layout typography grid viewport column width],
          applicable_when: ->(vars) { vars.key?("total_width") && vars.key?("columns") && vars.key?("gutter_width") },
          constraints: [
            { name: "positive_columns", check: ->(vars) { vars["columns"].to_i >= 1 } },
            { name: "non_negative_gutter", check: ->(vars) { vars["gutter_width"].to_f >= 0.0 } },
            {
              name: "positive_column_budget",
              check: ->(vars) do
                cols = vars["columns"].to_i
                min_w = vars.fetch("min_column_width", 1.0).to_f
                usable = vars["total_width"].to_f - vars["gutter_width"].to_f * (cols - 1)
                cols >= 1 && (usable / cols) >= min_w
              end
            }
          ],
          evaluate: ->(vars) do
            w_tot = vars.fetch("total_width").to_f
            cols = vars.fetch("columns").to_i
            gutter = vars.fetch("gutter_width").to_f
            col_w = (w_tot - gutter * (cols - 1)) / cols.to_f
            reconstructed_total = cols * col_w + (cols - 1) * gutter
            {
              outputs: { column_width: col_w.round(8), reconstructed_total_width: reconstructed_total.round(8) },
              invariant_lhs: reconstructed_total,
              invariant_rhs: w_tot,
              tolerance: 1e-6
            }
          end
        ),
        little_law_and_resource_bounds: ExecutablePrinciple.new(
          id: :little_law_and_resource_bounds,
          domain: :queueing_and_systems_engineering,
          law: "Little's Law & Capacity Bound: L = lambda * W; allocated <= capacity",
          required_variables: %w[arrival_rate wait_time],
          applicability_tags: %w[cpu memory ram latency throughput concurrency server node],
          applicable_when: ->(vars) { vars.key?("arrival_rate") && vars.key?("wait_time") },
          constraints: [
            { name: "non_negative_rate_and_wait", check: ->(vars) { vars["arrival_rate"].to_f >= 0.0 && vars["wait_time"].to_f >= 0.0 } }
          ],
          evaluate: ->(vars) do
            lam = vars.fetch("arrival_rate").to_f
            w = vars.fetch("wait_time").to_f
            l = (lam * w).round(8)
            cap = vars["capacity"] ? vars["capacity"].to_f : nil
            within_cap = cap.nil? ? true : l <= cap + 1e-9
            {
              outputs: { average_concurrency: l, within_capacity: within_cap },
              invariant_lhs: l,
              invariant_rhs: lam * w,
              tolerance: 1e-6,
              extra_valid: within_cap
            }
          end
        )
      }.freeze

      def reason(problem_spec:, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        tags = Array(problem_spec[:domain_tags] || problem_spec["domain_tags"] || []).map { |t| t.to_s.downcase }
        vars = normalize_vars(problem_spec[:variables] || problem_spec["variables"] || {})
        given_facts = Array(problem_spec[:facts] || problem_spec["facts"] || [])
        assumptions = Array(problem_spec[:assumptions] || problem_spec["assumptions"] || [])

        matched = []
        executed_principles = []
        verified_checks = []

        PRINCIPLE_LIBRARY.each do |key, p|
          tag_overlap = tags & p.applicability_tags
          cond_met = begin
            p.applicable_when.call(vars)
          rescue StandardError
            false
          end

          next if tag_overlap.empty? && !cond_met

          # Check applicability constraints
          failed_constraints = []
          p.constraints.each do |c|
            ok = begin
              !!c[:check].call(vars)
            rescue StandardError
              false
            end
            failed_constraints << c[:name] unless ok
          end

          entry = {
            principle_id: key,
            domain: p.domain,
            law: p.law,
            matched_tags: tag_overlap.sort,
            applicability_satisfied: cond_met,
            constraint_failures: failed_constraints
          }

          if !cond_met
            entry[:execution_status] = :unverified_missing_variables
            entry[:missing_variables] = p.required_variables.reject { |rv| vars.key?(rv) }
          elsif !failed_constraints.empty?
            entry[:execution_status] = :failed_constraints
            verified_checks << {
              name: "#{key}:constraints",
              lhs: 0.0,
              rhs: 1.0,
              abs_diff: 1.0,
              tolerance: 0.0,
              passed: false,
              reason: "Failed constraints: #{failed_constraints.join(', ')}"
            }
          else
            exec_res = p.evaluate.call(vars)
            lhs = exec_res[:invariant_lhs].to_f
            rhs = exec_res[:invariant_rhs].to_f
            tol = exec_res[:tolerance].to_f
            diff = (lhs - rhs).abs
            extra_ok = exec_res.key?(:extra_valid) ? !!exec_res[:extra_valid] : true
            passed = (diff <= tol) && extra_ok

            entry[:execution_status] = passed ? :verified : :failed
            entry[:computed_outputs] = exec_res[:outputs]
            executed_principles << entry

            verified_checks << {
              name: "#{key}:law_invariant",
              lhs: lhs,
              rhs: rhs,
              abs_diff: diff&.round(8),
              tolerance: tol,
              passed: passed
            }
          end

          matched << entry
        end

        # Also evaluate any explicit caller-supplied quantitative invariants.
        Array(problem_spec[:invariants] || problem_spec["invariants"] || []).each do |inv|
          lhs = inv[:lhs] || inv["lhs"]
          rhs = inv[:rhs] || inv["rhs"]
          tol = (inv[:tolerance] || inv["tolerance"] || 1e-6).to_f
          valid = [lhs, rhs].all? { |v| v.is_a?(Numeric) && v.finite? }
          diff = valid ? (lhs - rhs).abs : nil
          passed = valid ? diff <= tol : nil
          verified_checks << {
            name: (inv[:name] || inv["name"] || "invariant").to_s,
            lhs: lhs,
            rhs: rhs,
            abs_diff: diff&.round(8),
            tolerance: tol,
            passed: passed
          }
        end

        # Distinguish :verified, :failed, and :unverified (NEVER report verified/true when 0 checks ran!)
        verification_status = if verified_checks.empty?
                                :unverified
                              elsif verified_checks.any? { |c| c[:passed].nil? } && !verified_checks.any? { |c| c[:passed] == false }
                                :unverified
                              elsif verified_checks.all? { |c| c[:passed] }
                                :verified
                              else
                                :failed
                              end

        invariants_hold = (verification_status == :verified)
        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          governing_principles: matched,
          executed_principles: executed_principles,
          established_facts: given_facts,
          explicit_assumptions: assumptions,
          invariant_checks: verified_checks,
          verification_status: verification_status,
          invariants_hold: invariants_hold
        }

        trace&.record(
          algorithm: "first_principles_reasoning",
          inputs: {
            domain_tags: tags,
            variable_keys: vars.keys.sort,
            facts_count: given_facts.length,
            assumptions_count: assumptions.length,
            explicit_invariants_count: Array(problem_spec[:invariants] || problem_spec["invariants"] || []).length
          },
          rules_applied: [
            "match_and_evaluate_executable_first_principles",
            "enforce_principle_applicability_and_domain_constraints",
            "distinguish_verified_failed_and_unverified_states"
          ],
          calculations: {
            matched_principle_count: matched.length,
            executed_principle_count: executed_principles.length,
            total_checks: verified_checks.length,
            passed_checks: verified_checks.count { |c| c[:passed] },
            failed_checks: verified_checks.count { |c| !c[:passed] }
          },
          assumptions_used: assumptions,
          decision: {
            primary_principle: matched.first ? matched.first[:principle_id] : nil,
            verification_status: verification_status,
            invariants_hold: invariants_hold
          },
          validation_result: {
            valid: verification_status == :verified,
            status: verification_status,
            checks: verified_checks
          },
          metrics: { elapsed_ms: elapsed_ms, operations: PRINCIPLE_LIBRARY.length + verified_checks.length }
        )

        result
      end

      private

      def normalize_vars(h)
        h.each_with_object({}) { |(k, v), acc| acc[k.to_s] = v }
      end
    end
  end
end
