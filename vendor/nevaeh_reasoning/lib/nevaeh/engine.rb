# frozen_string_literal: true

module LightekReasoning
  # Central orchestrator coordinating Nevaeh's 10 deterministic reasoning algorithms
  # and bounded operation execution registry against structured problems.
  # Separates Planning -> Execution -> Verification and preserves epistemic provenance.
  class Engine
    attr_reader :hardware, :boundary, :execution_registry,
                :decomposer, :first_principles, :analogical, :causal,
                :hypothesis_tester, :planner, :simplifier,
                :resource_decider, :self_corrector, :cross_disciplinary

    def initialize(
      hardware: HardwareProfile::MACBOOK_PRO_2013_8GB,
      boundary: ExternalBoundary.new,
      execution_registry: ExecutionRegistry.new
    )
      @hardware = hardware
      @boundary = boundary
      @execution_registry = execution_registry

      @decomposer = Algorithms::ProblemDecomposer.new
      @first_principles = Algorithms::FirstPrinciplesReasoner.new
      @analogical = Algorithms::AnalogicalReasoner.new
      @causal = Algorithms::CausalReasoner.new
      @hypothesis_tester = Algorithms::HypothesisTester.new
      @planner = Algorithms::TacticalPlanner.new
      @simplifier = Algorithms::MathematicalSimplifier.new
      @resource_decider = Algorithms::ResourceDecisionMaker.new
      @self_corrector = Algorithms::SelfCorrector.new
      @cross_disciplinary = Algorithms::CrossDisciplinaryReasoner.new
    end

    def new_ledger(claims = [])
      Epistemic::Ledger.new(claims)
    end

    def new_trace(problem_id)
      ReasoningTrace.new(problem_id: problem_id)
    end

    # Coordinates reasoning -> bounded execution -> outcome verification on any structured
    # problem (accepting either JSON string keys or Ruby symbol keys at any nesting depth).
    def solve_structured_problem(raw_problem_spec)
      spec = Normalizer.validate_structured_spec!(raw_problem_spec)

      problem_id = (spec[:problem_id] || "unfamiliar_problem").to_s
      objective = (spec[:objective] || problem_id).to_s
      trace = new_trace(problem_id)
      ledger = new_ledger

      # 0. Retrieve external knowledge context without duplicating external storage
      query_keys = Array(spec[:knowledge_queries])
      ext_context = Normalizer.deep_symbolize(@boundary.fetch_context(query_keys))

      # 1. Record caller-supplied facts with explicit :caller_supplied provenance (NOT independently verified!)
      Array(spec[:facts]).each_with_index do |f, i|
        stmt = f.is_a?(Hash) ? (f[:statement] || f.inspect) : f.to_s
        ev = f.is_a?(Hash) ? Array(f[:evidence] || ["caller_input"]) : ["caller_input"]
        cid = f.is_a?(Hash) && f[:id] ? f[:id].to_s : "caller_fact_#{i + 1}"
        ledger.add(
          Epistemic::Claim.new(
            id: cid,
            statement: stmt,
            status: :fact,
            provenance: :caller_supplied,
            validation_state: :caller_asserted_unverified,
            evidence: ev
          )
        )
      end

      # External KB facts preserve :external_knowledge provenance
      Array(ext_context[:facts]).each_with_index do |f, i|
        stmt = f.is_a?(Hash) ? (f[:statement] || f.inspect) : f.to_s
        ev = f.is_a?(Hash) ? Array(f[:evidence] || ["external_knowledge_provider"]) : ["external_knowledge_provider"]
        cid = f.is_a?(Hash) && f[:id] ? f[:id].to_s : "external_fact_#{i + 1}"
        ledger.add(
          Epistemic::Claim.new(
            id: cid,
            statement: stmt,
            status: :fact,
            provenance: :external_knowledge,
            validation_state: :externally_supplied_unverified,
            evidence: ev
          )
        )
      end

      Array(spec[:assumptions]).each_with_index do |a, i|
        stmt = a.is_a?(Hash) ? (a[:statement] || a.inspect) : a.to_s
        cid = a.is_a?(Hash) && a[:id] ? a[:id].to_s : "assumption_#{i + 1}"
        ledger.add(
          Epistemic::Claim.new(
            id: cid,
            statement: stmt,
            status: :assumption,
            provenance: :caller_supplied,
            validation_state: :assumed_unverified,
            assumptions: [stmt]
          )
        )
      end

      knowns_str = Normalizer.deep_stringify(spec[:knowns] || {})
      unknowns = Array(spec[:unknowns]).map(&:to_s)
      constraints = Array(spec[:constraints])
      relations = Array(spec[:relations])

      # =========================================================================
      # PHASE I: REASONING & PLANNING
      # =========================================================================
      decomp_res = @decomposer.decompose(
        problem: { knowns: knowns_str, unknowns: unknowns, constraints: constraints, relations: relations },
        trace: trace
      )

      simp_res = nil
      if spec[:linear_terms]
        simp_res = @simplifier.simplify_linear_terms(terms: spec[:linear_terms], trace: trace)
      end

      fp_initial = @first_principles.reason(
        problem_spec: {
          domain_tags: spec[:domain_tags] || [],
          variables: knowns_str,
          facts: ledger.facts.map(&:statement),
          assumptions: ledger.assumptions.map(&:statement),
          invariants: spec[:invariants] || []
        },
        trace: trace
      )

      cross_res = @cross_disciplinary.synthesize(
        problem_title: problem_id,
        lenses: spec[:disciplines] || %i[mathematics engineering computer_science],
        objective: objective,
        trace: trace
      )

      analogy_res = nil
      if spec[:analogy]
        an = spec[:analogy]
        analogy_res = @analogical.find_analogy(
          source_domain: an[:source_domain],
          target_domain: an[:target_domain],
          structural_features: an[:structural_features] || {},
          trace: trace
        )
      end

      causal_res = nil
      if spec[:causal_graph]
        cg = spec[:causal_graph]
        causal_res = @causal.analyze(
          nodes: cg[:nodes] || [],
          edges: cg[:edges] || [],
          observed_values: knowns_str,
          symptom_nodes: cg[:symptoms] || [],
          linear_weights: cg[:linear_weights] || {},
          intervention: cg[:intervention],
          trace: trace
        )
      end

      decision_res = nil
      if spec[:candidate_strategies]
        decision_res = @resource_decider.select(
          candidates: spec[:candidate_strategies],
          hardware: @hardware,
          trace: trace
        )
      end

      # Build tactical milestones preserving actual dependency relationships (no artificial chaining!)
      milestones = spec[:milestones] || decomp_res[:independent_subproblems].map do |sp|
        {
          id: "ms_#{sp[:id]}",
          title: "Resolve #{sp[:id]} (#{sp[:unknowns].join(', ')})",
          depends_on: Array(sp[:depends_on]).map { |d| d.start_with?("ms_") ? d : "ms_#{d}" },
          effort: [sp[:unknowns].length, 1].max,
          validation_gate: "validate_#{sp[:id]}"
        }
      end
      plan_res = @planner.plan(objective: objective, milestones: milestones, trace: trace)

      exec_steps = Array(spec[:execution_plan])
      derived = exec_steps.empty?
      available = knowns_str.keys.dup
      if derived
        loop do
          target = unknowns.find do |u|
            !available.include?(u) && @execution_registry.registered_operations.any? do |name|
              op = @execution_registry.operation_spec(name)
              op.produces.include?(u) && (op.required_params - available).empty?
            end
          end
          break unless target && exec_steps.length < 256
          name = @execution_registry.registered_operations.find do |n|
            op = @execution_registry.operation_spec(n)
            op.produces.include?(target) && (op.required_params - available).empty?
          end
          exec_steps << { id: "derived_#{target}", op: name, output_key: target }
          available << target
        end
      end
      missing_targets = derived ? unknowns - available : []
      planning_summary = {
        phase: :planned,
        subproblem_count: decomp_res[:subproblem_count],
        independently_executable_subproblems: decomp_res[:independently_executable_subproblem_ids],
        parallelizable_milestones: plan_res[:parallelizable_milestone_ids],
        selected_strategy: decision_res ? decision_res[:selected][:name] : nil,
        planned_operation_count: exec_steps.length,
        operation_plan: exec_steps, plan_source: derived ? :derived : :caller, missing_targets: missing_targets
      }

      # =========================================================================
      # PHASE II: BOUNDED EXECUTION OF TRUSTED REGISTERED OPERATIONS
      # =========================================================================
      execution_res = if exec_steps.empty?
                        {
                          executed: false,
                          all_steps_succeeded: false,
                          step_count: 0,
                          steps: [],
                          final_state: knowns_str.dup,
                          elapsed_ms: 0.0
                        }
                      else
                        @execution_registry.execute_plan(
                          steps: exec_steps,
                          initial_state: knowns_str,
                          trace: trace
                        )
                      end

      post_exec_vars = execution_res[:final_state]

      # =========================================================================
      # PHASE III: VERIFICATION OF ACTUAL OUTCOME & HYPOTHESIS FALSIFICATION
      # =========================================================================
      hyp_res = nil
      if spec[:hypotheses]
        hyp_res = @hypothesis_tester.test(
          hypotheses: spec[:hypotheses],
          context: {
            knowns: knowns_str,
            execution_state: post_exec_vars,
            external: ext_context,
            first_principles: fp_initial
          },
          trace: trace
        )

        # Surviving hypotheses remain :hypothesis (unverified plausible candidates), NOT verified conclusions!
        hyp_res[:surviving_hypotheses].each do |sh|
          ledger.add(
            Epistemic::Claim.new(
              id: "hyp_surviving_#{sh[:id]}",
              statement: sh[:description],
              status: :hypothesis,
              provenance: :hypothesis_probe,
              validation_state: :unverified,
              evidence: ["survived_falsification_probe_not_yet_proven"]
            )
          )
        end
        hyp_res[:eliminated_hypotheses].each do |eh|
          ledger.add(
            Epistemic::Claim.new(
              id: "hyp_eliminated_#{eh[:id]}",
              statement: eh[:description],
              status: :hypothesis,
              provenance: :hypothesis_probe,
              validation_state: :falsified,
              checks_failed: [eh[:reason]]
            )
          )
        end
      end

      # Re-evaluate first-principles laws + explicit post-execution invariants on actual executed state
      post_invariants = build_post_execution_invariants(spec[:invariants], post_exec_vars)
      fp_verified = @first_principles.reason(
        problem_spec: {
          domain_tags: spec[:domain_tags] || [],
          variables: post_exec_vars,
          facts: ledger.facts.map(&:statement),
          assumptions: ledger.assumptions.map(&:statement),
          invariants: post_invariants
        },
        trace: trace
      )

      passed_checks = fp_verified[:invariant_checks].select { |c| c[:passed] }.map { |c| c[:name] }
      failed_checks = fp_verified[:invariant_checks].select { |c| c[:passed] == false }.map { |c| c[:name] }

      if execution_res[:executed] && !execution_res[:all_steps_succeeded]
        failed_step = execution_res[:steps].find { |s| s[:status] != :executed }
        failed_checks << "execution_failed:#{failed_step[:step_id]}:#{failed_step[:status]}"
      end

      # Require actual validation checks/evidence to mark a conclusion :verified.
      # Surviving hypotheses alone do NOT produce a :verified conclusion!
      conclusion_state = if !failed_checks.empty?
                           :failed
                         elsif !passed_checks.empty? && execution_res[:executed] && execution_res[:all_steps_succeeded] && missing_targets.empty? && fp_verified[:verification_status] == :verified
                           :verified
                         else
                           :unverified
                         end

      ledger.add(
        Epistemic::Claim.new(
          id: "primary_conclusion",
          statement: "Resolution for #{problem_id} (verification=#{conclusion_state})",
          status: :conclusion,
          provenance: :engine_synthesis,
          validation_state: conclusion_state,
          evidence: ["problem_decomposition", "first_principles_reasoning", "tactical_planning"],
          assumptions: ledger.assumptions.map(&:statement),
          checks_passed: passed_checks,
          checks_failed: failed_checks
        )
      )

      auto_failed = failed_checks.map { |fc| { claim_id: "primary_conclusion", reason: fc } }
      explicit_contradictions = Array(spec[:contradictions])
      correction_res = @self_corrector.audit_and_revise(
        ledger: ledger,
        contradictions: explicit_contradictions,
        failed_checks: auto_failed,
        dependency_map: spec[:dependency_map] || {},
        trace: trace
      )

      verification_summary = {
        verification_status: ledger["primary_conclusion"].validation_state,
        mathematical_consistency: fp_verified[:verification_status],
        missing_targets: missing_targets,
        invariants_hold: fp_verified[:invariants_hold] && failed_checks.empty?,
        checks_passed: passed_checks,
        checks_failed: failed_checks,
        surviving_hypotheses_count: hyp_res ? hyp_res[:surviving_hypotheses].length : 0,
        eliminated_hypotheses_count: hyp_res ? hyp_res[:eliminated_hypotheses].length : 0
      }

      outputs = {
        problem_id: problem_id,
        status: ledger["primary_conclusion"].validation_state,
        planning: planning_summary,
        execution: execution_res,
        verification: verification_summary,
        decomposition: decomp_res,
        simplification: simp_res,
        first_principles_initial: fp_initial,
        first_principles: fp_verified,
        cross_disciplinary: cross_res,
        analogy: analogy_res,
        causal: causal_res,
        hypothesis_testing: hyp_res,
        resource_decision: decision_res,
        tactical_plan: plan_res,
        self_correction: correction_res
      }

      ext_validation = @boundary.external_validate(outputs)
      if ext_validation[:externally_validated] && ext_validation[:valid] == false
        @self_corrector.audit_and_revise(
          ledger: ledger,
          failed_checks: [{ claim_id: "primary_conclusion", reason: ext_validation[:reason] || "external_validator_rejected" }],
          trace: trace
        )
        outputs[:status] = ledger["primary_conclusion"].validation_state
        outputs[:verification][:verification_status] = outputs[:status]
      end

      packet = @boundary.export_packet(
        problem_id: problem_id,
        ledger: ledger,
        trace: trace,
        outputs: outputs
      )

      outputs.merge(
        external_validation: ext_validation,
        ledger: ledger.to_h,
        trace: trace.to_h,
        export_packet: packet
      )
    end

    private

    # Resolves invariant operands either as literal numerics or variable references into post_exec_vars.
    def build_post_execution_invariants(raw_invariants, state)
      Array(raw_invariants).map do |raw_inv|
        inv = Normalizer.deep_symbolize(raw_inv)
        lhs_val = resolve_operand(inv[:lhs], state)
        rhs_val = resolve_operand(inv[:rhs], state)
        {
          name: (inv[:name] || "invariant").to_s,
          lhs: lhs_val,
          rhs: rhs_val,
          tolerance: (inv[:tolerance] || 1e-6).to_f
        }
      end
    end

    def resolve_operand(operand, state)
      return operand.to_f if operand.is_a?(Numeric)

      key = operand.to_s
      value = state[key]
      value.is_a?(Numeric) && value.finite? ? value.to_f : nil
    end
  end
end
