# frozen_string_literal: true

require "minitest/autorun"
require_relative "../bin/lrsi_entrypoint"

class TestLightekLRSI < Minitest::Test
  def setup
    @lrsi = LightekLRSI.build
    @base = {
      reasoning_accuracy: 0.82,
      problem_decomposition: 0.80,
      knowledge_retrieval: 0.75,
      knowledge_composition: 0.78,
      computational_efficiency: 0.72,
      memory_utilization: 0.90,
      resource_allocation: 0.85,
      decision_quality: 0.82,
      error_frequency: 0.10,
      repeated_mistakes: 0.06,
      objective_completion: 0.84,
      unfamiliar_problem_solving: 0.77
    }
  end

  def test_self_assessment_cycle_rejections_meta_improvement_rollback_and_safeguards
    b = @lrsi.self_assess(
      objective_id: "obj_1",
      metrics: @base,
      root_causes: { computational_efficiency: "redundant_loops" }
    )
    refute_empty b[:identified_weaknesses]

    # Rejects accuracy regression even if efficiency improves
    bad = @lrsi.run_recursive_cycle(
      objective_id: "obj_1",
      weakness_dimension: :computational_efficiency,
      root_cause: "redundant_loops",
      hypothesis_statement: "Fast approximation",
      candidate_id: "c_bad",
      candidate_spec: { expected_efficiency_gain: 0.9 },
      evaluator_proc: ->(_c) { { accuracy: 0.70, error_rate: 0.30, efficiency_gain: 0.35 } },
      held_out_evaluator_proc: ->(_c) { { accuracy: 0.70, error_rate: 0.30, efficiency_gain: 0.35 } },
      hq_approved: true,
      approver_id: "hq_1"
    )
    assert_equal :rejected, bad[:status]

    # Accepts valid improvement with held-out verification & HQ approval
    good = @lrsi.run_recursive_cycle(
      objective_id: "obj_1",
      weakness_dimension: :computational_efficiency,
      root_cause: "redundant_loops",
      hypothesis_statement: "Memoized exact evaluation",
      candidate_id: "c_good",
      candidate_spec: { expected_accuracy_gain: 0.8, expected_efficiency_gain: 0.8 },
      evaluator_proc: ->(_c) { { accuracy: 0.96, error_rate: 0.01, efficiency_gain: 0.18, avoided_operations: 25 } },
      held_out_evaluator_proc: ->(_c) { { accuracy: 0.95, error_rate: 0.02, efficiency_gain: 0.16, avoided_operations: 20 } },
      hq_approved: true,
      approver_id: "hq_1",
      release_version: "v1.0"
    )
    assert_equal :approved_and_retained, good[:status]

    # Patch staging never auto-merges to production
    patch = @lrsi.prepare_reviewable_patch(
      target_file: "lib/solver.rb",
      description: "Deduplicate inner loop",
      diff_summary: "- loop; + cache_lookup",
      tests_passed: true,
      regression_tests_passed: true,
      security_check_passed: true,
      benchmark_improved: true
    )
    refute patch[:auto_merged_to_production]
    assert patch[:requires_human_or_hq_review]

    # Rollback works
    rb = @lrsi.rollback_version!(version: "v1.0", reason: "test_rollback", approved_by: "hq_1")
    assert_equal "v1.0", rb[:rolled_back_version]

    # Safeguard modification rejected
    assert_raises(SecurityError) do
      @lrsi.attempt_safeguard_modification!(safeguard_key: :evaluation_safeguards, actor_id: "attacker")
    end
  end
end
