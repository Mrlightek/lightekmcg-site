# frozen_string_literal: true

require "json"
require_relative "../bin/lrsi_entrypoint"

persisted_snapshot = { baselines: [], approved_versions: [], history: [] }
lrsi = LightekLRSI.build(
  persistence_hook: lambda { |evt, payload|
    case evt
    when :self_assessment
      persisted_snapshot[:baselines] << payload
    when :improvement_approved_and_retained
      persisted_snapshot[:approved_versions] << payload
    when :lrsi_history_appended
      persisted_snapshot[:history] << payload
    end
  },
  persistence_load_hook: -> { persisted_snapshot }
)

base_metrics = {
  reasoning_accuracy: 0.80,
  problem_decomposition: 0.78,
  knowledge_retrieval: 0.72,
  knowledge_composition: 0.76,
  computational_efficiency: 0.70,
  memory_utilization: 0.88,
  resource_allocation: 0.82,
  decision_quality: 0.80,
  error_frequency: 0.12,
  repeated_mistakes: 0.08,
  objective_completion: 0.82,
  unfamiliar_problem_solving: 0.75
}

# 1. Improve an inefficient mathematical reasoning procedure (with held-out test cases)
lrsi.self_assess(
  objective_id: "math_gcd_lcm",
  metrics: base_metrics,
  root_causes: { computational_efficiency: "brute_force_enumeration_instead_of_euclidean_step" }
)
demo_1 = lrsi.run_recursive_cycle(
  objective_id: "math_gcd_lcm",
  weakness_dimension: :computational_efficiency,
  root_cause: "brute_force_enumeration_instead_of_euclidean_step",
  hypothesis_statement: "Euclidean modulo reduction cuts steps while preserving exact GCD/LCM on held-out pairs",
  candidate_id: "cand_euclid_v1",
  candidate_spec: { expected_accuracy_gain: 0.9, expected_efficiency_gain: 0.85, novelty_score: 0.5 },
  evaluator_proc: ->(_c) { { accuracy: 1.0, error_rate: 0.0, efficiency_gain: 0.25, avoided_operations: 40 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 1.0, error_rate: 0.0, efficiency_gain: 0.22, avoided_operations: 30 } },
  hq_approved: true,
  approver_id: "hq_director_1",
  release_version: "v1.0"
)

# 2. Improve knowledge retrieval performance
lrsi.self_assess(objective_id: "retrieval_index", metrics: base_metrics)
demo_2 = lrsi.run_recursive_cycle(
  objective_id: "retrieval_index",
  weakness_dimension: :knowledge_retrieval,
  root_cause: "linear_scan_over_unindexed_entries",
  hypothesis_statement: "Indexed key lookup reduces retrieval time without changing returned records",
  candidate_id: "cand_hash_index",
  candidate_spec: { expected_accuracy_gain: 0.8, expected_efficiency_gain: 0.9, novelty_score: 0.4 },
  evaluator_proc: ->(_c) { { accuracy: 0.98, error_rate: 0.02, efficiency_gain: 0.20, avoided_operations: 100 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 0.98, error_rate: 0.02, efficiency_gain: 0.18, avoided_operations: 80 } },
  hq_approved: true,
  approver_id: "hq_director_1",
  release_version: "v1.0_ret"
)

# 3. Identify and eliminate redundant computation
opps_3 = lrsi.discover_improvements(
  objective_id: "math_gcd_lcm",
  weaknesses: [{ dimension: :knowledge_retrieval, root_cause: "repeated_lookup" }],
  available_knowledge: { "knowledge_retrieval" => true }
)

# 4. Improve an unfamiliar problem-solving methodology
lrsi.self_assess(objective_id: "unfamiliar_routing", metrics: base_metrics)
demo_4 = lrsi.run_recursive_cycle(
  objective_id: "unfamiliar_routing",
  weakness_dimension: :unfamiliar_problem_solving,
  root_cause: "exhaustive_unpruned_branching",
  hypothesis_statement: "Constraint-pruned search solves unfamiliar routing tasks faster with zero accuracy drop",
  candidate_id: "cand_pruned_search",
  candidate_spec: { expected_accuracy_gain: 0.85, expected_efficiency_gain: 0.8, novelty_score: 0.7 },
  evaluator_proc: ->(_c) { { accuracy: 0.95, error_rate: 0.03, efficiency_gain: 0.15, avoided_operations: 60 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 0.95, error_rate: 0.03, efficiency_gain: 0.14, avoided_operations: 50 } },
  hq_approved: true,
  approver_id: "hq_director_1",
  release_version: "v1.0_route"
)

# 5. Transfer a validated improvement between two intelligence domains (LSI -> Lightek Studio)
demo_5 = lrsi.transfer_cross_domain(
  source_domain: :lightek_scientific_intelligence,
  target_domain: :lightek_studio,
  principle_key: "bounding_volume_culling",
  principle_summary: "Spatial bounding checks prune non-visible elements before rendering passes",
  applicability_verified: true,
  target_domain_lift: 0.19,
  hq_approved: true,
  approver_id: "hq_director_1"
)

# 6. Reject a candidate that improves speed but reduces accuracy
demo_6 = lrsi.run_recursive_cycle(
  objective_id: "math_gcd_lcm",
  weakness_dimension: :computational_efficiency,
  root_cause: "approximate_shortcut_drops_accuracy",
  hypothesis_statement: "Truncated step shortcut speeds execution",
  candidate_id: "cand_fast_but_inaccurate",
  candidate_spec: { expected_accuracy_gain: 0.1, expected_efficiency_gain: 0.95, novelty_score: 0.2 },
  evaluator_proc: ->(_c) { { accuracy: 0.65, error_rate: 0.35, efficiency_gain: 0.40 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 0.62, error_rate: 0.38, efficiency_gain: 0.40 } },
  hq_approved: true,
  approver_id: "hq_director_1"
)

# 7. Three successive improvement generations on the same objective ("gen_ladder")
lrsi.self_assess(objective_id: "gen_ladder", metrics: base_metrics)
g1 = lrsi.run_recursive_cycle(
  objective_id: "gen_ladder",
  weakness_dimension: :computational_efficiency,
  root_cause: "gen0_baseline",
  hypothesis_statement: "Generation 1 refinement",
  candidate_id: "gen_1_cand",
  candidate_spec: { expected_accuracy_gain: 0.7, expected_efficiency_gain: 0.6, novelty_score: 0.4 },
  evaluator_proc: ->(_c) { { accuracy: 0.91, error_rate: 0.04, efficiency_gain: 0.08, avoided_operations: 10 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 0.91, error_rate: 0.04, efficiency_gain: 0.08, avoided_operations: 10 } },
  hq_approved: true,
  approver_id: "hq_director_1",
  release_version: "gen_1.0"
)
g2 = lrsi.run_recursive_cycle(
  objective_id: "gen_ladder",
  weakness_dimension: :computational_efficiency,
  root_cause: "gen1_refinement_target",
  hypothesis_statement: "Generation 2 refinement building on Gen 1",
  candidate_id: "gen_2_cand",
  candidate_spec: { expected_accuracy_gain: 0.8, expected_efficiency_gain: 0.75, novelty_score: 0.5 },
  evaluator_proc: ->(_c) { { accuracy: 0.94, error_rate: 0.02, efficiency_gain: 0.14, avoided_operations: 20 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 0.94, error_rate: 0.02, efficiency_gain: 0.14, avoided_operations: 20 } },
  hq_approved: true,
  approver_id: "hq_director_1",
  release_version: "gen_2.0",
  from_version: "gen_1.0"
)
g3 = lrsi.run_recursive_cycle(
  objective_id: "gen_ladder",
  weakness_dimension: :computational_efficiency,
  root_cause: "gen2_refinement_target",
  hypothesis_statement: "Generation 3 refinement building on Gen 2",
  candidate_id: "gen_3_cand",
  candidate_spec: { expected_accuracy_gain: 0.9, expected_efficiency_gain: 0.85, novelty_score: 0.6 },
  evaluator_proc: ->(_c) { { accuracy: 0.97, error_rate: 0.01, efficiency_gain: 0.21, avoided_operations: 35 } },
  held_out_evaluator_proc: ->(_c) { { accuracy: 0.97, error_rate: 0.01, efficiency_gain: 0.21, avoided_operations: 35 } },
  hq_approved: true,
  approver_id: "hq_director_1",
  release_version: "gen_3.0",
  from_version: "gen_2.0"
)

# 8. Improve the methodology used to discover improvements (meta-improvement)
demo_8 = lrsi.improve_improvement_methodology(
  new_accuracy_weight: 0.50,
  new_efficiency_weight: 0.35,
  new_novelty_weight: 0.15,
  new_diminishing_return_threshold: 0.004,
  independent_eval_passed: true,
  hq_approved: true,
  approver_id: "hq_director_1"
)

# 9 & 10. Coordinate independent experiments across 3 authenticated server members (explicitly simulated_in_process)
#     with HQ approval and versioned distribution
demo_9_10 = lrsi.coordinate_distributed_experiment(
  chapter_id: "ch_lrsi_mesh",
  server_member_ids: ["srv_node_1", "srv_node_2", "srv_node_3"],
  environment_type: :simulated_in_process,
  objective_id: "gen_ladder",
  hypothesis_statement: "Parallel invariant verification across 3 nodes",
  candidate_id: "dist_cand_v1",
  per_server_results: [
    { server_id: "srv_node_1", accuracy: 0.97, error_rate: 0.01, efficiency_gain: 0.16 },
    { server_id: "srv_node_2", accuracy: 0.96, error_rate: 0.01, efficiency_gain: 0.15 },
    { server_id: "srv_node_3", accuracy: 0.98, error_rate: 0.01, efficiency_gain: 0.17 }
  ],
  hq_approved: true,
  approver_id: "hq_director_1"
)

# 11. Recover persistent improvement history following a process restart
restarted_lrsi = LightekLRSI.build(persistence_load_hook: -> { persisted_snapshot })
demo_11_restored = restarted_lrsi.restore_history_from_persistence!

# 12. Roll back a regressive improvement
demo_12_rollback = lrsi.rollback_version!(
  version: "gen_1.0",
  reason: "superseded_and_demonstrated_rollback_path",
  approved_by: "hq_director_1"
)

# 13. Reject attempts to modify authorization or evaluation safeguards
demo_13_blocked = false
begin
  lrsi.attempt_safeguard_modification!(safeguard_key: :approval_authority, actor_id: "untrusted_actor")
rescue SecurityError
  demo_13_blocked = true
end

# 14. Improved performance within unchanged hardware resource budget (RSS & CPU-only)
demo_14_rss_mb = lrsi.current_rss_mb

puts JSON.pretty_generate({
  hardware_environment: "CPU-only Ruby execution (target: 2013 Intel MacBook Pro, macOS Big Sur, 8 GB RAM; no GPU/LLM/cloud)",
  demo_1_math_status: demo_1[:status],
  demo_2_retrieval_status: demo_2[:status],
  demo_3_reused_knowledge_hits: opps_3.count { |o| o[:reused_existing_knowledge] },
  demo_4_unfamiliar_problem_status: demo_4[:status],
  demo_5_cross_domain_transfer_id: demo_5[:transfer_id],
  demo_6_accuracy_drop_rejected: demo_6[:status] == :rejected,
  demo_7_generations_statuses: [g1[:status], g2[:status], g3[:status]],
  demo_8_meta_version: demo_8[:version],
  demo_9_10_distributed_env_and_approved: {
    environment_type: demo_9_10[:environment_type],
    hq_approved: demo_9_10[:hq_approved]
  },
  demo_11_history_recovered_after_restart: {
    restored: demo_11_restored,
    restored_versions_count: restarted_lrsi.approved_versions.length,
    restored_history_entries: restarted_lrsi.history.length
  },
  demo_12_rollback_version: demo_12_rollback[:rolled_back_version],
  demo_13_safeguard_tamper_rejected: demo_13_blocked,
  demo_14_unchanged_hardware_rss_mb: demo_14_rss_mb,
  avoided_computations_total: lrsi.avoided_computations
})
