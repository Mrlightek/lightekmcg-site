# frozen_string_literal: true

require "json"
require "minitest/autorun"
require_relative "../lib/nevaeh"
require_relative "../lib/nevaeh/demos/facial_reconstruction"
require_relative "../lib/nevaeh/demos/procedural_material"
require_relative "../lib/nevaeh/demos/website_design"
require_relative "../lib/nevaeh/demos/software_debugging"
require_relative "../lib/nevaeh/demos/inventory_optimization"
require_relative "../lib/nevaeh/demos/infrastructure_resource_allocation"

class TestNevaehReasoning < Minitest::Test
  def setup
    @engine = LightekReasoning::Engine.new(hardware: LightekReasoning::HardwareProfile::MACBOOK_PRO_2013_8GB)
  end

  def test_epistemic_statuses_and_evidence_based_validation_states
    ledger = @engine.new_ledger([
      { id: "f1", statement: "Water boils at 100C at 1 atm", status: :fact, evidence: ["thermodynamic_table"] },
      { id: "a1", statement: "Ambient pressure is 1 atm", status: :assumption },
      { id: "h1", statement: "Heating rate is constant", status: :hypothesis },
      { id: "c1", statement: "Boiling point reached in 4m", status: :conclusion, checks_passed: ["energy_balance"] },
      { id: "c_unverified", statement: "Unchecked guess", status: :conclusion }
    ])

    assert_equal 1, ledger.facts.length
    assert_equal :verified, ledger["f1"].validation_state
    assert_equal :assumed_unverified, ledger["a1"].validation_state
    refute ledger["a1"].verified?
    assert_equal :unverified, ledger["h1"].validation_state
    assert_equal :verified, ledger["c1"].validation_state
    assert_equal :unverified, ledger["c_unverified"].validation_state

    trace = @engine.new_trace("epistemic_test")
    @engine.simplifier.simplify_linear_terms(
      terms: [{ coeff: 3, var: "x" }, { coeff: -3, var: "x" }, { coeff: 4, var: "y" }],
      trace: trace
    )

    h = trace.to_h
    assert_equal "epistemic_test", h[:problem_id]
    assert_equal 1, h[:step_count]
    step = h[:steps].first
    assert_equal "mathematical_simplifier", step[:algorithm]
    refute_empty step[:rules_applied]
    assert step[:validation_result][:valid]
  end

  def test_first_principles_distinguishes_verified_failed_and_unverified
    unverified_res = @engine.first_principles.reason(
      problem_spec: { domain_tags: %w[unknown_unmapped_tag] }
    )
    assert_equal :unverified, unverified_res[:verification_status]
    refute unverified_res[:invariants_hold]
    assert_empty unverified_res[:invariant_checks]

    verified_res = @engine.first_principles.reason(
      problem_spec: {
        variables: { "input" => 100.0, "output" => 65.0, "accumulation" => 35.0 }
      }
    )
    assert_equal :verified, verified_res[:verification_status]
    assert verified_res[:invariants_hold]
    assert_equal 35.0, verified_res[:executed_principles].first[:computed_outputs][:net_accumulation]

    failed_res = @engine.first_principles.reason(
      problem_spec: {
        variables: { "input" => 100.0, "output" => 65.0, "accumulation" => 10.0 }
      }
    )
    assert_equal :failed, failed_res[:verification_status]
    refute failed_res[:invariants_hold]
  end

  def test_website_design_rejects_and_resolves_impossible_constraints
    wd = LightekReasoning::Demos::WebsiteDesign.new(@engine)

    strict_res = wd.design(
      spec: { site_id: "impossible_strict", viewport_width_px: 100, columns: 12, gutter_px: 16, resolution_mode: :strict }
    )
    assert_equal :infeasible_constraints, strict_res[:status]
    assert strict_res[:computed_raw_column_width_px] < 0

    adaptive_res = wd.design(
      spec: {
        site_id: "impossible_adaptive",
        viewport_width_px: 100,
        columns: 12,
        gutter_px: 16,
        min_column_width_px: 24,
        resolution_mode: :adaptive_columns
      }
    )
    assert_equal :solved, adaptive_res[:status]
    assert_equal 2, adaptive_res[:columns]
    assert_equal 42.0, adaptive_res[:column_width_px]
    assert adaptive_res[:column_width_px] >= 24.0
  end

  def test_pointillism_optical_mixing_selects_complementary_pair_for_midpoint_hue
    palette = [
      { name: "red", rgb: [240, 20, 20] },
      { name: "yellow", rgb: [240, 240, 20] },
      { name: "blue", rgb: [20, 20, 240] }
    ]
    pmap = @engine.analogical.pointillism_pigment_map(
      rgb_grid: [[[240, 130, 20], [240, 130, 20]]],
      palette: palette
    )
    assert_equal "red", pmap[0][0][:name]
    assert_equal "yellow", pmap[0][1][:name]
    assert_equal [240.0, 130.0, 20.0], pmap[0][0][:optical_mix_rgb]
  end

  def test_default_assumptions_are_not_classified_as_verified_facts
    fr = LightekReasoning::Demos::FacialReconstruction.new(@engine)
    res = fr.solve(case_input: { case_id: "default_sym", landmarks: { "jaw_l" => [-0.3, -0.5, 0.1] } })

    fact_ids = res[:ledger][:facts].map { |f| f[:id] }
    assumption_ids = res[:ledger][:assumptions].map { |a| a[:id] }
    refute_includes fact_ids, "sym_assumption"
    assert_includes assumption_ids, "sym_assumption"
    assert_equal :assumed_unverified, res[:ledger][:assumptions].first[:validation_state]
  end

  def test_problem_decomposer_partitions_independent_components
    res = @engine.decomposer.decompose(
      problem: {
        knowns: { a: 1, b: 2 },
        unknowns: %w[x y],
        constraints: [{ id: "c1", vars: %w[a x] }, { id: "c2", vars: %w[b y] }],
        relations: [{ id: "r1", vars: %w[a x] }, { id: "r2", vars: %w[b y] }]
      }
    )

    assert_equal 2, res[:subproblem_count]
    assert_equal %w[x], res[:independent_subproblems][0][:unknowns]
    assert_equal %w[y], res[:independent_subproblems][1][:unknowns]
  end

  def test_causal_reasoner_hypothesis_tester_and_self_correction
    causal = @engine.causal.analyze(
      nodes: %w[config_flag cache_miss latency_spike],
      edges: [
        { from: "config_flag", to: "cache_miss" },
        { from: "cache_miss", to: "latency_spike" }
      ],
      observed_values: { config_flag: 1.0 },
      symptom_nodes: %w[latency_spike],
      linear_weights: { "config_flag->cache_miss" => 2.0, "cache_miss->latency_spike" => 15.0 },
      intervention: { node: "config_flag", value: 0.0 }
    )
    assert_equal %w[config_flag], causal[:root_causes]
    assert_equal 0.0, causal[:computed_values]["latency_spike"]

    ht = @engine.hypothesis_tester.test(
      hypotheses: [
        { id: "h_bad_dns", description: "DNS timeout", cost: 0.2, probe: ->(_ctx) { { falsified: true, reason: "dns_ok_1ms" } } },
        { id: "h_cache_bypass", description: "Cache bypassed", cost: 0.5, probe: ->(_ctx) { { falsified: false, reason: "cache_hit_0" } } }
      ]
    )
    assert_equal ["h_cache_bypass"], ht[:surviving_hypotheses].map { |x| x[:id] }
    assert_equal ["h_bad_dns"], ht[:eliminated_hypotheses].map { |x| x[:id] }

    ledger = @engine.new_ledger([
      { id: "fact_1", statement: "Verified log timestamp", status: :fact, evidence: ["ntp_log"] },
      { id: "conc_1", statement: "Premature conclusion", status: :conclusion, checks_passed: ["initial_check"] }
    ])
    sc = @engine.self_corrector.audit_and_revise(
      ledger: ledger,
      contradictions: [{ claim_id: "conc_1", reason: "contradicted_by_trace" }]
    )
    assert_includes sc[:preserved_fact_ids], "fact_1"
    assert_includes sc[:demoted_to_hypothesis_ids], "conc_1"
    assert_equal :hypothesis, ledger["conc_1"].status
    assert_equal :revised_needs_revalidation, ledger["conc_1"].validation_state
    assert_equal :fact, ledger["fact_1"].status
  end

  def test_resource_decision_maker_penalizes_excess_memory_on_2013_mbp
    res = @engine.resource_decider.select(
      candidates: [
        { name: "compact_exact_solver", accuracy: 0.90, reliability: 0.98, latency_ms: 5.0, memory_mb: 24.0, cpu_units: 0.5 },
        { name: "bloated_solver", accuracy: 0.96, reliability: 0.90, latency_ms: 250.0, memory_mb: 2048.0, cpu_units: 4.0 }
      ],
      hardware: LightekReasoning::HardwareProfile::MACBOOK_PRO_2013_8GB
    )
    assert_equal "compact_exact_solver", res[:selected][:name]
  end

  def test_general_engine_coordination_with_external_hooks_and_contradictions
    exported_packets = []
    boundary = LightekReasoning::ExternalBoundary.new(
      knowledge_provider: ->(keys) { { facts: [{ id: "ext_f1", statement: "External fact for #{keys.join(',')}", evidence: ["external_kb"] }] } },
      trace_sink: ->(pkt) { exported_packets << pkt },
      validator_hook: ->(out) { { externally_validated: true, valid: out[:status] != :failed } }
    )
    custom_engine = LightekReasoning::Engine.new(boundary: boundary)

    # Case A: Clean unfamiliar thermal-hydraulic reactor balance problem using registered safe probes
    clean_out = custom_engine.solve_structured_problem(
      problem_id: "unfamiliar_reactor_01",
      objective: "Verify mass balance and isolate valve fault",
      knowledge_queries: ["reactor_specs"],
      knowns: { "input" => 50.0, "output" => 30.0, "accumulation" => 20.0, "valve_stuck" => 1.0 },
      unknowns: %w[steady_state_margin],
      relations: [{ id: "mass_bal", vars: %w[input output accumulation steady_state_margin] }],
      linear_terms: [{ coeff: 4, var: "flow" }, { coeff: 2, var: "flow" }],
      disciplines: %i[physics engineering economics],
      analogy: { source_domain: "water_pipe", target_domain: "thermal_flux", structural_features: { pressure: "temperature" } },
      causal_graph: {
        nodes: %w[valve_stuck pressure_rise alarm],
        edges: [{ from: "valve_stuck", to: "pressure_rise" }, { from: "pressure_rise", to: "alarm" }],
        symptoms: %w[alarm]
      },
      hypotheses: [
        { id: "h_sensor_drift", cost: 0.1, probe_spec: { var: "valve_stuck", op: "eq", expected: 0.0 } },
        { id: "h_valve_blockage", cost: 0.4, probe_spec: { var: "valve_stuck", op: "eq", expected: 1.0 } }
      ],
      candidate_strategies: [
        { name: "incremental_bleed", accuracy: 0.94, reliability: 0.99, latency_ms: 2.0, memory_mb: 8.0, cpu_units: 0.4 }
      ]
    )

    assert_equal :unverified, clean_out[:status]
    assert_equal 1, exported_packets.length
    assert_equal "ext_f1", clean_out[:ledger][:facts].find { |f| f[:id] == "ext_f1" }[:id]
    assert_equal %w[valve_stuck], clean_out[:causal][:root_causes]
    assert_equal "incremental_bleed", clean_out[:resource_decision][:selected][:name]

    # Case B: Contradictory conservation inputs trigger self-correction and demote conclusion to hypothesis
    contradictory_out = custom_engine.solve_structured_problem(
      problem_id: "unfamiliar_reactor_contradiction",
      knowns: { "input" => 50.0, "output" => 10.0, "accumulation" => 5.0 },
      unknowns: %w[missing_leak]
    )
    assert_equal :revised_needs_revalidation, contradictory_out[:status]
    refute_empty contradictory_out[:self_correction][:demoted_to_hypothesis_ids]
  end

  # Regression #1 & #2: Caller-supplied facts must NOT be treated as independently verified facts,
  # and surviving hypotheses alone must NOT be promoted to a :verified conclusion!
  def test_regression_caller_facts_and_surviving_hypotheses_provenance
    out = @engine.solve_structured_problem(
      problem_id: "provenance_regression",
      facts: [{ id: "f_caller", statement: "Pump pressure is nominal" }],
      hypotheses: [
        { id: "h_plausible", description: "Cavitation in impeller", cost: 0.2 }
      ]
    )

    caller_fact = out[:ledger][:facts].find { |f| f[:id] == "f_caller" }
    assert_equal :caller_supplied, caller_fact[:provenance]
    assert_equal :caller_asserted_unverified, caller_fact[:validation_state]
    refute caller_fact[:verified]

    # Surviving hypothesis stays :hypothesis / :unverified; primary conclusion is :unverified without checks
    assert_equal :unverified, out[:status]
    assert_equal 1, out[:ledger][:hypotheses].length
    assert_equal :hypothesis, out[:ledger][:hypotheses].first[:status]
    assert_equal :unverified, out[:ledger][:hypotheses].first[:validation_state]
  end

  # Regression #3: Independent subproblems must NOT get artificial sequential dependencies
  def test_regression_independent_subproblems_preserve_parallel_independence
    out = @engine.solve_structured_problem(
      problem_id: "parallel_subproblems",
      knowns: { "a" => 10, "b" => 20, "c" => 30 },
      unknowns: %w[u1 u2 u3],
      relations: [
        { id: "r1", vars: %w[a u1] },
        { id: "r2", vars: %w[b u2] },
        { id: "r3", vars: %w[c u3] }
      ]
    )

    assert_equal 3, out[:decomposition][:subproblem_count]
    assert_equal 3, out[:decomposition][:independently_executable_subproblem_ids].length
    out[:tactical_plan][:milestones].each do |ms|
      assert_empty ms[:depends_on]
      assert ms[:parallelizable]
    end
    assert_equal 3, out[:tactical_plan][:parallelizable_milestone_ids].length
  end

  # Regression #4, #5, #6, #7, #8: JSON string keys at nested levels, bounded deterministic execution
  # interface (rejecting arbitrary Ruby Procs/code), planning -> execution -> verification lifecycle,
  # and structured lightek.nevaeh.v2 outcome packet export.
  def test_regression_json_keys_bounded_execution_and_lifecycle_packet
    json_payload = JSON.parse(<<~JSON)
      {
        "problem_id": "json_grid_design_01",
        "objective": "Compute and verify responsive column layout",
        "domain_tags": ["layout", "grid", "viewport"],
        "knowns": {
          "total_width": 960,
          "columns": 12,
          "gutter_width": 16,
          "min_column_width": 40
        },
        "unknowns": ["computed_col_w"],
        "execution_plan": [
          {
            "id": "step_calc_col",
            "op": "grid_column_width",
            "params": {
              "total_width": 960,
              "columns": 12,
              "gutter_width": 16
            },
            "output_key": "computed_col_w"
          }
        ],
        "invariants": [
          {
            "name": "column_width_matches_expected_65_3333",
            "lhs": "computed_col_w",
            "rhs": 65.33333333,
            "tolerance": 0.0001
          }
        ]
      }
    JSON

    out = @engine.solve_structured_problem(json_payload)
    assert_equal :verified, out[:status]
    assert_equal :planned, out[:planning][:phase]
    assert out[:execution][:executed]
    assert out[:execution][:all_steps_succeeded]
    assert_in_delta 65.33333333, out[:execution][:final_state]["computed_col_w"], 1e-6
    assert out[:verification][:invariants_hold]
    assert_equal "lightek.nevaeh.v2", out[:export_packet][:schema_version]
    assert out[:export_packet][:lifecycle].key?(:planning)
    assert out[:export_packet][:lifecycle].key?(:execution)
    assert out[:export_packet][:lifecycle].key?(:verification)

    # Arbitrary Ruby Proc in structured problem must be rejected
    assert_raises(ArgumentError) do
      @engine.solve_structured_problem(
        problem_id: "reject_arbitrary_proc",
        hypotheses: [{ id: "evil", probe: ->(_ctx) { { falsified: false } } }]
      )
    end

    # Unregistered operation in execution_plan fails cleanly and marks verification failed
    bad_op_out = @engine.solve_structured_problem(
      problem_id: "unregistered_op_case",
      execution_plan: [{ id: "s1", op: "system_shell_exec", params: {} }]
    )
    assert_equal :revised_needs_revalidation, bad_op_out[:status]
    refute bad_op_out[:execution][:all_steps_succeeded]
  end

  def test_all_six_domain_demos_on_unseen_variations
    fr = LightekReasoning::Demos::FacialReconstruction.new(@engine)
    r1 = fr.solve(case_input: { case_id: "face_v1", landmarks: { "brow_l" => [-0.3, 0.5, 0.2] } })
    r2 = fr.solve(case_input: { case_id: "face_v2", landmarks: { "brow_l" => [-0.45, 0.55, 0.1] }, symmetry_axis_x: -0.05 })
    refute_equal r1[:reconstructed_landmarks], r2[:reconstructed_landmarks]

    pm = LightekReasoning::Demos::ProceduralMaterial.new(@engine)
    m1 = pm.build(spec: { material_id: "mat_v1", rows: 6, cols: 6, warp_step: 1, weft_step: 2 })
    m2 = pm.build(spec: { material_id: "mat_v2", rows: 10, cols: 10, warp_step: 3, weft_step: 1 })
    refute_equal m1[:warp_top_ratio], m2[:warp_top_ratio]

    wd = LightekReasoning::Demos::WebsiteDesign.new(@engine)
    w1 = wd.design(spec: { site_id: "w_v1", viewport_width_px: 1440, columns: 12 })
    w2 = wd.design(spec: { site_id: "w_v2", viewport_width_px: 768, columns: 6 })
    refute_equal w1[:column_width_px], w2[:column_width_px]

    sd = LightekReasoning::Demos::SoftwareDebugging.new(@engine)
    d1 = sd.debug(
      incident: {
        incident_id: "dbg_v1",
        nodes: %w[a b],
        edges: [{ from: "a", to: "b" }],
        symptoms: %w[b],
        hypotheses: [{ id: "h1", cost: 0.1, probe: ->(_c) { { falsified: false } } }]
      }
    )
    assert_equal %w[a], d1[:root_causes]

    io = LightekReasoning::Demos::InventoryOptimization.new(@engine)
    i1 = io.optimize(sku_spec: { sku_id: "sku_1", annual_demand: 1000, order_cost: 40, holding_cost: 4, lead_time_days: 5 })
    i2 = io.optimize(sku_spec: { sku_id: "sku_2", annual_demand: 5000, order_cost: 40, holding_cost: 4, lead_time_days: 14 })
    assert i2[:eoq] > i1[:eoq]
    assert i2[:reorder_point] > i1[:reorder_point]

    ira = LightekReasoning::Demos::InfrastructureResourceAllocation.new(@engine)
    a1 = ira.allocate(
      cluster_spec: {
        allocation_id: "alloc_1",
        available_ram_mb: 128.0,
        available_cpu_units: 2.0,
        workloads: [
          { id: "svc_auth", ram_mb: 64.0, cpu_units: 1.0, priority_value: 10.0 },
          { id: "svc_batch", ram_mb: 96.0, cpu_units: 1.5, priority_value: 8.0 },
          { id: "svc_metrics", ram_mb: 32.0, cpu_units: 0.5, priority_value: 6.0 }
        ]
      }
    )
    assert_includes a1[:accepted_workloads], "svc_auth"
    assert a1[:used_ram_mb] <= 128.0
  end
end
