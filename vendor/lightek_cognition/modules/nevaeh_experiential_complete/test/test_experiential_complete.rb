# frozen_string_literal: true

require "minitest/autorun"
require_relative "../bin/experiential_entrypoint"

class TestCompleteExperientialLearningAndDiscovery < Minitest::Test
  def setup
    @li_received = []
    @persisted_events = []
    @stack = NevaehExperientialStack.build(
      persistence_adapter: ->(kind, rec) { @persisted_events << [kind, rec] },
      lightek_intelligence_hook: ->(sub) { @li_received << sub }
    )
    @engine = @stack[:engine]
    @memory = @stack[:memory]
    @disc = @stack[:discovery]
  end

  def test_reasoning_engine_v5_and_experience_memory_preserved
    @engine.assert_fact("cpu_load_high", true)
    @engine.assert_fact("queue_depth_growing", true)
    @engine.add_rule(
      name: "throttle_non_critical_jobs",
      requires: ["cpu_load_high", "queue_depth_growing"],
      produces: "action_throttle_jobs",
      confidence: 0.95
    )
    res = @engine.infer
    assert_equal 1, res[:rules_fired]
    assert @engine.query("action_throttle_jobs")

    8.times { |i| @memory.record_episode({ step: i }) }
    assert_equal 8, @memory.episodes.length # default max_episodes = 250? wait default is 250; check bounded cap with custom max_episodes
    custom_mem = LightekCognition::Discovery::ExperienceMemory.new(max_episodes: 5, max_failures: 10, max_principles: 5)
    8.times { |i| custom_mem.record_episode({ step: i }) }
    assert_equal 5, custom_mem.episodes.length
    assert_equal 3, custom_mem.episodes.first[:step]
  end

  def test_unfamiliar_problem_discovery_without_hardcoding_and_four_domains
    # Unfamiliar problem: find positive integer k in 1..20 such that (k * 7) % 11 == 3 and k > 5
    # Discovered by testing candidates against evaluator_proc rather than hardcoding k=9.
    candidates = (1..20).map do |k|
      { id: "k_#{k}", k_val: k, expected_gain: 0.5, risk_cost: 0.1, concepts: ["modular_search"] }
    end
    discovered = @disc.discover_solution_without_hardcoding(
      domain: "mathematics",
      condition_key: "mod11_eq3_gt5",
      candidate_strategies: candidates,
      evaluator_proc: ->(c) {
        k = c[:k_val]
        ok = (k > 5) && ((k * 7) % 11 == 3)
        { passed: ok, score: ok ? 1.0 : 0.0, baseline: 0.5, sample_size: 20 }
      }
    )
    refute_nil discovered
    assert_equal 13, discovered[:discovered_candidate][:k_val]
    assert_equal :validated_knowledge, discovered[:validated_knowledge][:epistemic_status]

    # Subsequent retrieval avoids recalculating
    cached = @disc.retrieve_learned_solution(domain: "mathematics", condition_key: "mod11_eq3_gt5")
    refute_nil cached
    assert_equal 13, cached[:solution][:k_val]

    # Software debugging domain
    dbg = @disc.run_experiment(
      hypothesis_id: "h_dbg_1",
      domain: "software_debugging",
      condition_key: "stale_cache_race",
      candidate_key: "atomic_version_guard",
      statement: "Compare-and-swap version guard prevents stale cache overwrites",
      observed_metric: 0.99,
      baseline_metric: 0.72,
      sample_size: 50,
      falsified: false,
      independent_evidence_verified: true,
      concepts: ["concurrency_guard"]
    )
    assert_equal :validated_and_promoted, dbg[:status]

    # Website design domain
    web = @disc.run_experiment(
      hypothesis_id: "h_web_1",
      domain: "website_design",
      condition_key: "mobile_lcp_slow",
      candidate_key: "defer_noncritical_js",
      statement: "Deferring non-critical scripts improves mobile LCP",
      observed_metric: 0.94,
      baseline_metric: 0.65,
      sample_size: 40,
      falsified: false,
      independent_evidence_verified: true,
      concepts: ["critical_path_budget"]
    )
    assert_equal :validated_and_promoted, web[:status]

    # Resource allocation domain
    res_alloc = @disc.run_experiment(
      hypothesis_id: "h_res_1",
      domain: "resource_allocation",
      condition_key: "burst_queue",
      candidate_key: "weighted_fair_share",
      statement: "Weighted fair share prevents starvation under burst load",
      observed_metric: 0.96,
      baseline_metric: 0.70,
      sample_size: 60,
      falsified: false,
      independent_evidence_verified: true,
      concepts: ["fair_budgeting"]
    )
    assert_equal :validated_and_promoted, res_alloc[:status]

    # Combine concepts & cross-domain transfer & Lightek Intelligence submission
    combined = @disc.combine_concepts(
      new_knowledge_id: "vk_combined_budget",
      source_knowledge_ids: [web[:validated_knowledge][:knowledge_id], res_alloc[:validated_knowledge][:knowledge_id]],
      target_domain: "resource_allocation",
      condition_key: "budget_under_latency_slo",
      combined_principle: "Enforce strict resource budgets whenever latency SLOs tighten",
      independent_evidence_verified: true
    )
    assert_equal :validated_knowledge, combined[:epistemic_status]

    transferred = @disc.transfer_knowledge_to_domain(
      knowledge_id: combined[:knowledge_id],
      target_domain: "software_debugging",
      target_condition_key: "lock_contention_spike"
    )
    assert_equal "software_debugging", transferred[:domain]

    sub = @disc.submit_to_lightek_intelligence(knowledge_id: combined[:knowledge_id])
    assert_equal 1, @li_received.length
    assert_equal combined[:knowledge_id], sub[:knowledge][:knowledge_id]

    # Process restart simulation via persistence loader hook
    restarted = NevaehExperientialStack.build(
      persistence_load_hook: -> {
        {
          validated_knowledge: @disc.validated_knowledge.values,
          solution_cache: @disc.solution_cache.values
        }
      }
    )
    restarted[:discovery].restore_from_persistence!
    assert_equal @disc.validated_knowledge.length, restarted[:discovery].validated_knowledge.length
    refute_nil restarted[:discovery].retrieve_learned_solution(domain: "mathematics", condition_key: "mod11_eq3_gt5")
  end
end
