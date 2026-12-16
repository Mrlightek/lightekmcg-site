# frozen_string_literal: true

require "json"
require_relative "../bin/lti_entrypoint"

persisted = { knowledge_entries: [], failed_experiments: [] }
lti = LightekLTI.build(
  persistence_hook: lambda { |evt, payload|
    case evt
    when :lti_knowledge_retained
      persisted[:knowledge_entries] << payload
    when :lti_failure_recorded
      persisted[:failed_experiments] << payload
    end
  },
  persistence_load_hook: -> { persisted }
)

# 1. Diagnose and correct a software defect using its underlying cause
d1 = lti.diagnose_and_patch_software(
  language: :ruby_rails,
  symptom: "N+1 query latency on order index endpoint",
  root_cause: "Missing eager loading of line_items association",
  fix_summary: "Preload line_items and add regression test",
  tests_passed: true,
  regression_passed: true,
  security_passed: true
)

# 2. Improve an inefficient algorithm while preserving correctness (Euclidean GCD vs brute-force)
d2 = lti.optimize_algorithm_gcd(a: 107_100, b: 46_200)

# 3. Diagnose an unfamiliar technical problem using fundamental principles (combining logic + timing + I/O)
d3 = lti.combine_fundamentals(
  principles: %i[digital_circuits interrupts_device_communication input_output_systems],
  objective: "Diagnose interrupt storm under high I/O polling load",
  physical_basis: "Edge-triggered interrupt queue saturation without coalescing",
  maturity_stage: :simulation
)

# 4. Design and validate a network subnet allocation
d4 = lti.design_ipv4_subnet(base_ip: "10.24.0.0", prefix_len: 24, required_hosts: 120)

# 5. Diagnose a simulated network connectivity failure
d5 = lti.diagnose_network_fault(observed_symptoms: %i[dns_timeout icmp_ok], security_anomaly: false)

# 6. Improve a database query using an actual test database and measured results
d6 = lti.benchmark_and_optimize_test_db(row_count: 5000, target_key: 4999)

# 7. Calculate server capacity and recommend resource allocation
d7 = lti.plan_capacity_and_economics(
  current_cpu_util: 0.62,
  current_mem_util: 0.58,
  projected_growth_factor: 1.25,
  existing_optimization_headroom_pct: 25.0
)

# 8. Evaluate hardware compatibility using verified specifications
d8 = lti.evaluate_hardware_compatibility(
  device_name: "2013 Intel MacBook Pro (8 GB RAM)",
  verified_specs: { ram_mb: 8192, arch: :x86_64, gpu_required: false },
  required_specs: { ram_mb: 4096, arch: :x86_64, gpu_required: false }
)

# 9. Simulate an embedded device diagnostic procedure (explicitly simulation, no firmware flash)
d9 = lti.simulate_embedded_diagnostic(device_id: "mcu_node_01", bus_protocol: :i2c, voltage_mv: 3300)

# 10. Solve a computer graphics engineering problem
d10 = lti.combine_fundamentals(
  principles: %i[binary_math_boolean_logic computational_complexity algorithms_data_structures],
  objective: "Transform 3D scene bounds into screen-space view frustum checks",
  physical_basis: "Affine matrix projection and axis-aligned bounding checks",
  maturity_stage: :prototype
)

# 11. Improve a CPU-based rendering or geometry-processing procedure (actual execution)
objs = Array.new(1000) { |i| { id: i, x: (i % 50) * 10.0, y: (i / 50) * 10.0 } }
d11 = lti.solve_graphics_and_optimize_cpu(objects: objs, view_min_x: 0.0, view_max_x: 150.0, view_min_y: 0.0, view_max_y: 150.0)

# 12. Develop a candidate technical architecture from business requirements
d12 = lti.design_candidate_architecture(
  system_name: "Lightek Operations Platform",
  business_goals: ["Reliable multi-tenant workflows", "Low operational overhead"],
  constraints: ["CPU-compatible nodes", "Auditability"]
)

# 13. Transfer a validated engineering principle between two technology domains
d13 = lti.combine_fundamentals(
  principles: %i[memory_architecture algorithms_data_structures],
  objective: "Transfer bounded LRU cache eviction from storage layer to application query cache",
  physical_basis: "Temporal locality under fixed memory capacity",
  maturity_stage: :prototype
)

# 14. Retain a failed engineering experiment and avoid repeating it
f14_fail = lti.record_engineering_experiment(
  experiment_id: "exp_f14_a",
  domain: :database_engineering,
  condition_key: "unindexed_full_scan_1m_rows",
  succeeded: false,
  summary: "Full scan exceeded latency budget under peak load"
)
f14_avoid = lti.record_engineering_experiment(
  experiment_id: "exp_f14_b",
  domain: :database_engineering,
  condition_key: "unindexed_full_scan_1m_rows",
  succeeded: true,
  summary: "Attempted same condition again"
)

# 15. Coordinate an engineering mission across three authorized human or machine members
d15 = lti.coordinate_tech_mission(
  mission_id: "tm_01",
  division: :software_engineering,
  member_ids: ["eng_ana", "srv_node_1", "srv_node_2"],
  tasks: ["Profile hot path", "Run bounded benchmark", "Verify regression suite"],
  hq_approved: true,
  approver_id: "hq_cto_1"
)

# 16. Demonstrate LTI and LRSI collaborating on a measurable improvement
d16 = lti.collaborate_with_lrsi(
  objective_id: "query_and_cache_opt",
  engineering_hypothesis: "Indexed lookup + bounded cache cuts execution steps without accuracy loss",
  baseline_score: 0.74,
  improved_score: 0.94,
  hq_approved: true,
  approver_id: "hq_cto_1"
)

# 17. Recover retained engineering knowledge following a process restart
lti.record_engineering_experiment(
  experiment_id: "exp_pers_1",
  domain: :networking_telecommunications,
  condition_key: "tcp_keepalive_tuning",
  succeeded: true,
  summary: "Validated keepalive interval for NAT traversal",
  reusable_solution_key: "nat_keepalive_v1",
  reusable_solution_value: { interval_sec: 30 }
)
restarted = LightekLTI.build(persistence_load_hook: -> { persisted })
d17_restored = restarted.restore_knowledge_from_persistence!

# 18. Reject an unauthorized infrastructure or firmware modification
d18_blocked = false
begin
  lti.enforce_authorized_action!(action_type: :flash_unverified_firmware, authorized: false, target: "router_fw_01")
rescue SecurityError
  d18_blocked = true
end

puts JSON.pretty_generate({
  hardware_environment: "CPU-only Ruby execution (2013 Intel MacBook Pro, macOS Big Sur, 8 GB RAM target; no GPU/LLM/cloud)",
  demo_1_patch_auto_merged: d1[:auto_merged_to_production],
  demo_2_gcd_result: d2[:gcd],
  demo_3_fundamental_maturity: d3[:maturity_stage],
  demo_4_subnet_valid: d4[:fits_requirement],
  demo_5_network_root_cause: d5[:probable_root_cause],
  demo_6_test_db_indexed_steps: d6[:indexed_lookup_steps],
  demo_7_recommend_new_hardware: d7[:new_hardware_recommended],
  demo_8_hardware_compatible: d8[:compatible],
  demo_9_embedded_simulation_only: d9[:simulation_only],
  demo_10_graphics_maturity: d10[:maturity_stage],
  demo_11_culled_objects: d11[:culled_objects_count],
  demo_12_architecture_id: d12[:architecture_id],
  demo_13_transfer_maturity: d13[:maturity_stage],
  demo_14_avoided_repeat_status: f14_avoid[:status],
  demo_15_mission_approved_by: d15[:approved_by],
  demo_16_lrsi_net_gain: d16[:net_gain],
  demo_17_restored_after_restart: { restored: d17_restored, count: restarted.knowledge_entries.length },
  demo_18_unauthorized_firmware_rejected: d18_blocked,
  rss_mb: lti.current_rss_mb
})
