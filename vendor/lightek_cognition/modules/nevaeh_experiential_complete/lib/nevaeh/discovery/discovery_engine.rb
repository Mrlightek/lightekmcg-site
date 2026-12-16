# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"
require_relative "../reasoning/engine_v5"
require_relative "experience_memory"

module LightekCognition
  module Discovery
    # Full Experiential Learning and Discovery Engine built on Reasoning Engine V5
    # and ExperienceMemory, integrating with existing persistence interfaces and
    # Lightek Intelligence (LI) for distributed reuse without creating competing
    # databases or knowledge engines.
    class DiscoveryEngine
      attr_reader :engine, :memory, :hypotheses, :experimental_observations,
                  :validated_knowledge, :solution_cache, :lightek_submissions,
                  :reasoning_ops, :avoided_repeated_experiments

      def initialize(
        engine: LightekCognition::Reasoning::EngineV5.new,
        memory: ExperienceMemory.new,
        persistence_load_hook: nil,
        lightek_intelligence_hook: nil
      )
        @engine = engine
        @memory = memory
        @persistence_load_hook = persistence_load_hook
        @lightek_intelligence_hook = lightek_intelligence_hook

        @hypotheses = {}
        @experimental_observations = []
        @validated_knowledge = {}
        @solution_cache = {}
        @lightek_submissions = []
        @reasoning_ops = 0
        @avoided_repeated_experiments = 0
      end

      # Recognize when existing knowledge is insufficient for a problem & condition
      def knowledge_insufficient?(domain:, condition_key:, required_concepts: [])
        @reasoning_ops += 1
        req = Array(required_concepts).map(&:to_s)
        known_concepts = @validated_knowledge.values
          .select { |k| k[:domain] == domain.to_s }
          .flat_map { |k| Array(k[:concepts]) }

        missing = req - known_concepts
        has_condition_match = @validated_knowledge.values.any? do |k|
          k[:domain] == domain.to_s && (k[:condition_key] == condition_key.to_s || k[:cross_domain_applicable])
        end

        insufficient = !has_condition_match || !missing.empty?
        @engine.assert_fact(
          "knowledge_insufficient:#{domain}:#{condition_key}",
          { insufficient: insufficient, missing_concepts: missing },
          source: :sufficiency_check
        )
        {
          insufficient: insufficient,
          missing_concepts: missing,
          known_principles_count: @validated_knowledge.length
        }
      end

      # Decompose an unfamiliar problem into simpler sub-problems/concepts
      def decompose_problem(domain:, problem_statement:, sub_concepts:)
        @reasoning_ops += 1
        concepts = Array(sub_concepts).map(&:to_s)
        subproblems = concepts.each_with_index.map do |c, idx|
          {
            step: idx + 1,
            concept: c,
            goal: "Resolve sub-concept '#{c}' for #{problem_statement}"
          }
        end
        @engine.assert_fact("problem_decomposed:#{domain}", subproblems, source: :decomposition)
        subproblems
      end

      # Retrieve relevant existing validated knowledge (exact domain/condition or cross-domain)
      def retrieve_relevant_knowledge(domain:, condition_key: nil, concept: nil)
        @reasoning_ops += 1
        @validated_knowledge.values.select do |item|
          same_domain = item[:domain] == domain.to_s
          cond_match = condition_key.nil? || item[:condition_key] == condition_key.to_s
          concept_match = concept.nil? || Array(item[:concepts]).include?(concept.to_s)
          (same_domain && cond_match && concept_match) || (item[:cross_domain_applicable] && concept_match)
        end
      end

      # Generate and prioritize candidate solutions while skipping previously falsified ones
      def generate_and_prioritize_candidates(domain:, condition_key:, candidates:)
        @reasoning_ops += 1
        prioritized = []
        Array(candidates).each do |cand|
          key = "#{domain}:#{condition_key}:#{cand[:id]}"
          if @memory.tested_candidates[key] == :falsified
            @avoided_repeated_experiments += 1
            next
          end
          score = Float(cand[:expected_gain] || 0.5) - Float(cand[:risk_cost] || 0.1)
          prioritized << cand.merge(priority_score: score.round(4))
        end
        prioritized.sort_by { |c| -c[:priority_score] }
      end

      # Formulate a hypothesis (distinct from experimental observation and validated knowledge)
      def propose_hypothesis(hypothesis_id:, domain:, condition_key:, candidate_key:, claim:, concepts: [])
        @reasoning_ops += 1
        h = {
          hypothesis_id: hypothesis_id.to_s,
          domain: domain.to_s,
          condition_key: condition_key.to_s,
          candidate_key: candidate_key.to_s,
          claim: claim.to_s,
          concepts: Array(concepts).map(&:to_s),
          epistemic_status: :hypothesis_unverified,
          proposed_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @hypotheses[h[:hypothesis_id]] = h
        h
      end

      # Execute an experiment, record raw observation, track failures or promote verified knowledge,
      # and optionally cache reusable solutions.
      def run_experiment(
        hypothesis_id:,
        domain:,
        condition_key:,
        candidate_key:,
        statement:,
        observed_metric:,
        baseline_metric:,
        sample_size: 20,
        falsified: false,
        independent_evidence_verified: false,
        concepts: [],
        solution_payload: nil,
        cross_domain_applicable: false
      )
        @reasoning_ops += 1
        dedup_key = "#{domain}:#{condition_key}:#{candidate_key}"
        if @memory.tested_candidates[dedup_key] == :falsified
          @avoided_repeated_experiments += 1
          return {
            status: :avoided_prior_falsification,
            hypothesis_id: hypothesis_id.to_s,
            candidate_key: candidate_key.to_s
          }
        end

        obs_val = Float(observed_metric)
        base_val = Float(baseline_metric)
        lift = (obs_val - base_val).round(6)

        # Raw experimental observation (distinct from hypothesis and validated knowledge)
        observation = {
          observation_id: "obs_#{SecureRandom.hex(6)}",
          hypothesis_id: hypothesis_id.to_s,
          domain: domain.to_s,
          condition_key: condition_key.to_s,
          candidate_key: candidate_key.to_s,
          observed_metric: obs_val,
          baseline_metric: base_val,
          lift: lift,
          sample_size: sample_size.to_i,
          epistemic_status: :experimental_observation,
          observed_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @experimental_observations << observation
        @memory.record_episode(
          domain: domain,
          condition_key: condition_key,
          candidate_key: candidate_key,
          lift: lift,
          observation_id: observation[:observation_id]
        )

        mem_res = @memory.evaluate_hypothesis(
          hypothesis_id: hypothesis_id,
          domain: domain,
          condition_key: condition_key,
          candidate_key: candidate_key,
          statement: statement,
          observed_success_rate: obs_val > 0 && base_val > 0 ? (obs_val / base_val).clamp(0.0, 1.0) : (obs_val >= base_val ? 1.0 : 0.0),
          baseline_rate: obs_val > 0 && base_val > 0 ? 1.0 : 0.5,
          sample_size: sample_size,
          falsified: falsified || (obs_val < base_val),
          independent_evidence_verified: independent_evidence_verified
        )

        if mem_res[:status] == :promoted_principle
          principle_id = "vk_#{Digest::SHA256.hexdigest("#{domain}:#{condition_key}:#{candidate_key}")[0, 10]}"
          validated = {
            knowledge_id: principle_id,
            hypothesis_id: hypothesis_id.to_s,
            domain: domain.to_s,
            condition_key: condition_key.to_s,
            candidate_key: candidate_key.to_s,
            principle: statement.to_s,
            concepts: Array(concepts).map(&:to_s),
            lift: lift,
            cross_domain_applicable: cross_domain_applicable == true,
            epistemic_status: :validated_knowledge,
            independent_evidence_verified: true,
            validated_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
          }
          @validated_knowledge[principle_id] = validated
          @engine.assert_fact("validated_principle:#{principle_id}", validated, source: :verified_discovery)

          if solution_payload
            cache_key = "#{domain}:#{condition_key}"
            @solution_cache[cache_key] = {
              cache_key: cache_key,
              knowledge_id: principle_id,
              solution: solution_payload,
              cached_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
            }
          end

          return {
            status: :validated_and_promoted,
            observation: observation,
            validated_knowledge: validated
          }
        end

        {
          status: mem_res[:status],
          observation: observation,
          memory_outcome: mem_res
        }
      end

      # Refine an existing validated principle with improved experimental evidence
      def refine_validated_knowledge(knowledge_id:, refined_principle:, new_lift:, independent_evidence_verified: false)
        @reasoning_ops += 1
        raise SecurityError, "Refinement requires independent evidence verification" unless independent_evidence_verified == true
        item = @validated_knowledge[knowledge_id.to_s]
        raise KeyError, "Unknown validated knowledge: #{knowledge_id}" unless item

        item[:principle] = refined_principle.to_s
        item[:lift] = Float(new_lift).round(6)
        item[:refined_at] = Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        item
      end

      # Combine previously validated concepts into a new higher-order principle (with evidence gate)
      def combine_concepts(new_knowledge_id:, source_knowledge_ids:, target_domain:, condition_key:, combined_principle:, concepts: [], independent_evidence_verified: false)
        @reasoning_ops += 1
        raise SecurityError, "Combined knowledge requires independent evidence verification" unless independent_evidence_verified == true

        sources = Array(source_knowledge_ids).map { |id| @validated_knowledge[id.to_s] }.compact
        raise ArgumentError, "At least two validated knowledge items required to combine" if sources.length < 2

        combined = {
          knowledge_id: new_knowledge_id.to_s,
          domain: target_domain.to_s,
          condition_key: condition_key.to_s,
          principle: combined_principle.to_s,
          concepts: (sources.flat_map { |s| Array(s[:concepts]) } + Array(concepts).map(&:to_s)).uniq,
          derived_from_knowledge_ids: sources.map { |s| s[:knowledge_id] },
          cross_domain_applicable: true,
          epistemic_status: :validated_knowledge,
          independent_evidence_verified: true,
          combined_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @validated_knowledge[combined[:knowledge_id]] = combined
        combined
      end

      # Apply validated knowledge to a new target domain
      def transfer_knowledge_to_domain(knowledge_id:, target_domain:, target_condition_key:)
        @reasoning_ops += 1
        src = @validated_knowledge[knowledge_id.to_s]
        raise KeyError, "Unknown knowledge_id: #{knowledge_id}" unless src

        transferred_id = "#{src[:knowledge_id]}_#{target_domain}"
        transferred = src.merge(
          knowledge_id: transferred_id,
          domain: target_domain.to_s,
          condition_key: target_condition_key.to_s,
          transferred_from: src[:knowledge_id],
          transferred_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        )
        @validated_knowledge[transferred_id] = transferred
        transferred
      end

      # Retrieve learned solution instead of recalculating from scratch
      def retrieve_learned_solution(domain:, condition_key:)
        @reasoning_ops += 1
        @solution_cache["#{domain}:#{condition_key}"]
      end

      # Restore state across process restarts via existing persistence interface hook
      def restore_from_persistence!
        return unless @persistence_load_hook.respond_to?(:call)
        loaded = @persistence_load_hook.call
        return unless loaded.is_a?(Hash)

        Array(loaded[:validated_knowledge]).each do |vk|
          sym_vk = vk.transform_keys(&:to_sym)
          @validated_knowledge[sym_vk[:knowledge_id].to_s] = sym_vk
          @memory.store_principle(
            id: sym_vk[:knowledge_id].to_s,
            domain: sym_vk[:domain].to_s,
            statement: sym_vk[:principle].to_s,
            provenance: :persisted_restart
          )
        end

        Array(loaded[:solution_cache]).each do |sc|
          sym_sc = sc.transform_keys(&:to_sym)
          @solution_cache[sym_sc[:cache_key].to_s] = sym_sc
        end
      end

      # Submit validated knowledge to Lightek Intelligence (LI) for distributed reuse
      def submit_to_lightek_intelligence(knowledge_id:)
        @reasoning_ops += 1
        item = @validated_knowledge[knowledge_id.to_s]
        raise KeyError, "Unknown validated knowledge_id: #{knowledge_id}" unless item
        raise SecurityError, "Only validated knowledge may be submitted to Lightek Intelligence" unless item[:epistemic_status] == :validated_knowledge

        payload = {
          submission_id: "li_sub_#{SecureRandom.hex(6)}",
          knowledge: item,
          submitted_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @lightek_submissions << payload
        @lightek_intelligence_hook.call(payload) if @lightek_intelligence_hook.respond_to?(:call)
        payload
      end

      # Domain-agnostic discovery loop on an unfamiliar problem without hardcoded solution:
      # searches candidate transforms/strategies and evaluates against an objective evaluator callback.
      def discover_solution_without_hardcoding(domain:, condition_key:, candidate_strategies:, evaluator_proc:)
        @reasoning_ops += 1
        raise ArgumentError, "evaluator_proc must be callable" unless evaluator_proc.respond_to?(:call)

        prioritized = generate_and_prioritize_candidates(
          domain: domain,
          condition_key: condition_key,
          candidates: candidate_strategies
        )

        best = nil
        prioritized.each do |cand|
          @reasoning_ops += 1
          hyp_id = "hyp_#{domain}_#{cand[:id]}"
          propose_hypothesis(
            hypothesis_id: hyp_id,
            domain: domain,
            condition_key: condition_key,
            candidate_key: cand[:id],
            claim: "Candidate #{cand[:id]} satisfies objective",
            concepts: cand[:concepts] || []
          )

          eval_res = evaluator_proc.call(cand)
          passed = eval_res[:passed] == true
          score = Float(eval_res[:score] || 0.0)
          baseline = Float(eval_res[:baseline] || 0.0)

          exp_res = run_experiment(
            hypothesis_id: hyp_id,
            domain: domain,
            condition_key: condition_key,
            candidate_key: cand[:id],
            statement: "Verified strategy '#{cand[:id]}' (#{cand[:description] || 'discovered rule'})",
            observed_metric: score,
            baseline_metric: baseline,
            sample_size: eval_res[:sample_size] || 10,
            falsified: !passed,
            independent_evidence_verified: passed,
            concepts: cand[:concepts] || [],
            solution_payload: passed ? cand : nil
          )

          if passed && exp_res[:status] == :validated_and_promoted
            best = {
              discovered_candidate: cand,
              validated_knowledge: exp_res[:validated_knowledge],
              observation: exp_res[:observation]
            }
            break
          end
        end

        best
      end
    end
  end
end
