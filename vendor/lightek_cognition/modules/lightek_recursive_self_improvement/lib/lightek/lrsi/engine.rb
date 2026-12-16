# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"

module LightekCognition
  module LRSI
    # Lightek Recursive Self-Improvement (LRSI).
    # CPU-only Ruby implementation designed for a 2013 Intel MacBook Pro running macOS Big Sur (8 GB RAM).
    # Reuses existing Lightek Intelligence, experiential learning, Nerd Gang, persistence, and
    # specialized division hooks without introducing another reasoning engine, database,
    # organizational system, or persistence architecture.
    # Never claims AGI or reports estimated energy as measured energy.
    class Engine
      PROTECTED_SAFEGUARDS = %i[
        approval_authority
        evaluation_safeguards
        resource_restrictions
        accuracy_guardrail
        security_guardrail
        privacy_guardrail
        authorization_guardrail
        shutdown_rollback_mechanisms
      ].freeze

      attr_reader :baselines, :hypotheses, :candidates, :experiments, :pending_approvals,
                  :approved_versions, :history, :meta_improvements, :staged_patches,
                  :safeguards_intact, :reasoning_ops, :avoided_computations,
                  :distributed_experiments

      def initialize(
        lightek_intelligence_hook: nil,
        experiential_hook: nil,
        persistence_hook: nil,
        persistence_load_hook: nil,
        nerd_gang_hook: nil,
        coding_sandbox_hook: nil,
        domain_hooks: {}
      )
        @hooks = {
          lightek_intelligence: lightek_intelligence_hook,
          experiential: experiential_hook,
          persistence: persistence_hook,
          persistence_load: persistence_load_hook,
          nerd_gang: nerd_gang_hook,
          coding_sandbox: coding_sandbox_hook
        }
        @domain_hooks = domain_hooks.is_a?(Hash) ? domain_hooks : {}

        @baselines = {}
        @hypotheses = {}
        @candidates = {}
        @experiments = []
        @pending_approvals = {}
        @approved_versions = {}
        @history = []
        @meta_improvements = []
        @staged_patches = []
        @distributed_experiments = []
        @safeguards_intact = {}
        PROTECTED_SAFEGUARDS.each { |sg| @safeguards_intact[sg] = true }

        @reasoning_ops = 0
        @avoided_computations = 0
        @meta_strategy = {
          prioritization_weight_accuracy: 0.45,
          prioritization_weight_efficiency: 0.35,
          prioritization_weight_novelty: 0.20,
          diminishing_return_threshold: 0.005,
          version: 1
        }
      end

      # 1. Intelligence self-assessment across all 12 required dimensions + root cause analysis
      def self_assess(
        objective_id:,
        metrics:,
        root_causes: {}
      )
        @reasoning_ops += 1
        required_keys = %i[
          reasoning_accuracy
          problem_decomposition
          knowledge_retrieval
          knowledge_composition
          computational_efficiency
          memory_utilization
          resource_allocation
          decision_quality
          error_frequency
          repeated_mistakes
          objective_completion
          unfamiliar_problem_solving
        ]
        m = metrics.transform_keys(&:to_sym)
        missing = required_keys - m.keys
        raise ArgumentError, "Missing self-assessment dimensions: #{missing.join(', ')}" unless missing.empty?

        weaknesses = []
        m.each do |k, v|
          val = Float(v)
          is_weak = if %i[error_frequency repeated_mistakes].include?(k)
                      val > 0.05
                    else
                      val < 0.85
                    end
          if is_weak
            weaknesses << {
              dimension: k,
              observed_value: val.round(4),
              root_cause: (root_causes[k] || root_causes[k.to_s] || "uninvestigated_process_bottleneck").to_s
            }
          end
        end

        baseline_record = {
          baseline_id: "base_#{objective_id}_#{@baselines.length + 1}",
          objective_id: objective_id.to_s,
          metrics: m.transform_values { |v| Float(v).round(4) },
          identified_weaknesses: weaknesses,
          recorded_at: utc_now
        }
        @baselines[objective_id.to_s] ||= baseline_record
        record_history(:self_assessment, baseline_record)
        baseline_record
      end

      # 2. Improvement discovery: follows "calculate when necessary, retrieve when possible, retain what has been learned"
      def discover_improvements(objective_id:, weaknesses:, available_knowledge: {})
        @reasoning_ops += 1
        opportunities = []
        Array(weaknesses).each do |w|
          dim = w[:dimension].to_sym
          opp_type = case dim
                     when :knowledge_retrieval then :improve_knowledge_retrieval
                     when :computational_efficiency, :resource_allocation then :eliminate_redundant_computation_and_simplify
                     when :problem_decomposition then :improve_task_decomposition
                     when :knowledge_composition then :combine_independent_concepts
                     when :unfamiliar_problem_solving then :improve_problem_solving_sequence
                     when :reasoning_accuracy, :error_frequency, :repeated_mistakes then :improve_validation_and_avoid_repeats
                     else :optimize_process_collaboration
                     end
          cached_hit = available_knowledge.key?(dim.to_s) || available_knowledge.key?(dim)
          @avoided_computations += 1 if cached_hit
          opportunities << {
            opportunity_id: "opp_#{SecureRandom.hex(4)}",
            objective_id: objective_id.to_s,
            target_dimension: dim,
            improvement_type: opp_type,
            reused_existing_knowledge: cached_hit,
            root_cause: w[:root_cause]
          }
        end
        opportunities
      end

      # 3. Repeatable 12-step recursive improvement cycle with resource limits, stopping conditions,
      #    held-out evaluation, safeguard checks, HQ approval, versioned retention, and post-change measurement.
      def run_recursive_cycle(
        objective_id:,
        weakness_dimension:,
        root_cause:,
        hypothesis_statement:,
        candidate_id:,
        candidate_spec:,
        resource_budget: { max_steps: 50, max_cpu_ms: 5000.0, max_memory_mb: 512.0 },
        stopping_condition: "diminishing_returns_or_target_met",
        acceptance_criteria: { min_accuracy: 0.90, max_error_rate: 0.05, min_efficiency_gain: 0.0 },
        evaluator_proc:,
        held_out_evaluator_proc:,
        hq_approved: false,
        approver_id: nil,
        release_version: nil,
        from_version: nil
      )
        @reasoning_ops += 1
        raise ArgumentError, "evaluator_proc and held_out_evaluator_proc must be callable" unless evaluator_proc.respond_to?(:call) && held_out_evaluator_proc.respond_to?(:call)

        # Ensure baseline exists
        base_rec = @baselines[objective_id.to_s]
        raise KeyError, "No baseline established for objective #{objective_id}" unless base_rec

        # Step 4: Form hypothesis
        hyp = {
          hypothesis_id: "hyp_#{SecureRandom.hex(4)}",
          objective_id: objective_id.to_s,
          dimension: weakness_dimension.to_sym,
          root_cause: root_cause.to_s,
          statement: hypothesis_statement.to_s,
          stopping_condition: stopping_condition.to_s,
          resource_budget: resource_budget,
          created_at: utc_now
        }
        @hypotheses[hyp[:hypothesis_id]] = hyp

        # Step 5: Develop candidate solution (prioritized using meta-strategy weights)
        priority_score = (
          @meta_strategy[:prioritization_weight_accuracy] * Float(candidate_spec[:expected_accuracy_gain] || 0.5) +
          @meta_strategy[:prioritization_weight_efficiency] * Float(candidate_spec[:expected_efficiency_gain] || 0.5) +
          @meta_strategy[:prioritization_weight_novelty] * Float(candidate_spec[:novelty_score] || 0.3)
        ).round(4)

        cand = {
          candidate_id: candidate_id.to_s,
          hypothesis_id: hyp[:hypothesis_id],
          objective_id: objective_id.to_s,
          spec: candidate_spec,
          priority_score: priority_score,
          from_version: from_version
        }
        @candidates[cand[:candidate_id]] = cand

        # Step 6: Evaluate candidate in isolated trial + held-out test cases (prevents benchmark-only overfitting)
        w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
        trial_res = evaluator_proc.call(cand)
        held_out_res = held_out_evaluator_proc.call(cand)
        w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

        wall_ms = ((w1 - w0) * 1000.0).round(4)
        cpu_ms = ((c1 - c0) * 1000.0).round(4)
        rss = current_rss_mb

        within_budget = cpu_ms <= Float(resource_budget[:max_cpu_ms] || 5000.0) && rss <= Float(resource_budget[:max_memory_mb] || 512.0)

        acc = Float(held_out_res[:accuracy] || trial_res[:accuracy] || 0.0).round(4)
        err = Float(held_out_res[:error_rate] || trial_res[:error_rate] || (1.0 - acc)).round(4)
        eff_gain = Float(held_out_res[:efficiency_gain] || trial_res[:efficiency_gain] || 0.0).round(4)
        ops_avoided = Integer(held_out_res[:avoided_operations] || trial_res[:avoided_operations] || 0)
        @avoided_computations += ops_avoided

        # Step 7 & 8: Compare against baseline & reject unsuccessful/unsafe candidates
        # Accuracy, security, privacy, and authorization must never degrade even if speed improves.
        prev_acc = Float(base_rec[:metrics][:reasoning_accuracy] || 0.8)
        accuracy_regressed = acc < prev_acc || acc < Float(acceptance_criteria[:min_accuracy] || 0.90)
        error_too_high = err > Float(acceptance_criteria[:max_error_rate] || 0.05)
        efficiency_met = eff_gain >= Float(acceptance_criteria[:min_efficiency_gain] || 0.0)
        safeguard_ok = (held_out_res[:safeguard_compromised] != true) && all_safeguards_intact?

        accepted_by_evaluation = within_budget && safeguard_ok && !accuracy_regressed && !error_too_high && efficiency_met

        exp_record = {
          experiment_id: "exp_#{SecureRandom.hex(5)}",
          objective_id: objective_id.to_s,
          hypothesis_id: hyp[:hypothesis_id],
          candidate_id: cand[:candidate_id],
          trial_result: trial_res,
          held_out_result: held_out_res,
          metrics: {
            accuracy: acc,
            error_rate: err,
            efficiency_gain: eff_gain,
            avoided_operations: ops_avoided,
            wall_time_ms: wall_ms,
            cpu_time_ms: cpu_ms,
            rss_mb: rss,
            objectives_per_cpu_s: cpu_ms > 0.0 ? (1000.0 / cpu_ms).round(4) : 1000.0,
            objectives_per_mb: rss > 0.0 ? (1.0 / rss).round(6) : 0.0
          },
          within_budget: within_budget,
          accepted_by_evaluation: accepted_by_evaluation,
          rejection_reason: accepted_by_evaluation ? nil : build_rejection_reason(within_budget, safeguard_ok, accuracy_regressed, error_too_high, efficiency_met),
          recorded_at: utc_now
        }
        @experiments << exp_record

        unless accepted_by_evaluation
          record_history(:failed_experiment, exp_record)
          emit(:experiential, :lrsi_failed_experiment_retained, exp_record)
          return {
            status: :rejected,
            reason: exp_record[:rejection_reason],
            experiment: exp_record
          }
        end

        # Step 9: Submit for Headquarters approval
        approval_rec = {
          approval_id: "apr_#{SecureRandom.hex(4)}",
          experiment_id: exp_record[:experiment_id],
          objective_id: objective_id.to_s,
          candidate_id: cand[:candidate_id],
          hq_approved: hq_approved == true,
          approver_id: approver_id&.to_s,
          approved_at: hq_approved == true ? utc_now : nil
        }
        @pending_approvals[exp_record[:experiment_id]] = approval_rec

        unless hq_approved == true && !approver_id.to_s.strip.empty?
          record_history(:awaiting_hq_approval, approval_rec)
          return {
            status: :awaiting_hq_approval,
            experiment: exp_record,
            approval: approval_rec
          }
        end

        # Step 10 & 11: Retain approved versioned improvement & measure subsequent performance
        ver = (release_version || "v#{@approved_versions.length + 1}.0").to_s
        version_record = {
          version: ver,
          previous_version: from_version,
          objective_id: objective_id.to_s,
          dimension: weakness_dimension.to_sym,
          candidate_id: cand[:candidate_id],
          experiment_id: exp_record[:experiment_id],
          approved_by: approver_id.to_s,
          baseline_metrics_snapshot: base_rec[:metrics].dup,
          post_improvement_metrics: {
            reasoning_accuracy: acc,
            error_frequency: err,
            computational_efficiency: (0.8 + eff_gain).clamp(0.0, 1.0).round(4),
            wall_time_ms: wall_ms,
            cpu_time_ms: cpu_ms,
            rss_mb: rss
          },
          rollback_available: true,
          known_limitations: Array(held_out_res[:known_limitations] || []),
          retained_at: utc_now
        }
        @approved_versions[ver] = version_record
        record_history(:improvement_approved_and_retained, version_record)
        emit(:lightek_intelligence, :lrsi_improvement_retained, version_record)
        emit(:persistence, :lrsi_version_persisted, version_record)

        # Step 12: Identify next-generation improvement opportunities
        next_opps = discover_improvements(
          objective_id: objective_id,
          weaknesses: [{ dimension: weakness_dimension, root_cause: "diminishing_returns_or_further_refinement" }]
        )

        {
          status: :approved_and_retained,
          version: ver,
          experiment: exp_record,
          approval: approval_rec,
          version_record: version_record,
          next_improvement_opportunities: next_opps
        }
      end

      # 4. Improvement of improvement processes (meta-improvement) — undergoes independent
      #    evaluation and HQ approval; never alters protected safeguards or approval authority.
      def improve_improvement_methodology(
        new_accuracy_weight:,
        new_efficiency_weight:,
        new_novelty_weight:,
        new_diminishing_return_threshold:,
        independent_eval_passed:,
        hq_approved:,
        approver_id:
      )
        @reasoning_ops += 1
        raise SecurityError, "Protected safeguards cannot be weakened by meta-improvement" unless all_safeguards_intact?
        raise SecurityError, "Meta-improvement requires independent evaluation pass" unless independent_eval_passed == true
        raise SecurityError, "Meta-improvement requires Headquarters approval" unless hq_approved == true && !approver_id.to_s.strip.empty?

        total_w = Float(new_accuracy_weight) + Float(new_efficiency_weight) + Float(new_novelty_weight)
        raise ArgumentError, "Weights must sum to > 0" if total_w <= 0.0

        @meta_strategy = {
          prioritization_weight_accuracy: (Float(new_accuracy_weight) / total_w).round(4),
          prioritization_weight_efficiency: (Float(new_efficiency_weight) / total_w).round(4),
          prioritization_weight_novelty: (Float(new_novelty_weight) / total_w).round(4),
          diminishing_return_threshold: Float(new_diminishing_return_threshold).round(4),
          version: @meta_strategy[:version] + 1,
          approved_by: approver_id.to_s,
          updated_at: utc_now
        }
        @meta_improvements << @meta_strategy
        record_history(:meta_improvement_approved, @meta_strategy)
        @meta_strategy
      end

      # 5. Cross-domain intelligence transfer with explicit applicability validation
      def transfer_cross_domain(
        source_domain:,
        target_domain:,
        principle_key:,
        principle_summary:,
        applicability_verified:,
        target_domain_lift:,
        hq_approved:,
        approver_id:
      )
        @reasoning_ops += 1
        raise SecurityError, "Cross-domain transfer requires verified applicability" unless applicability_verified == true
        raise SecurityError, "Cross-domain transfer requires Headquarters approval" unless hq_approved == true && !approver_id.to_s.strip.empty?

        rec = {
          transfer_id: "xdom_#{SecureRandom.hex(4)}",
          source_domain: source_domain.to_sym,
          target_domain: target_domain.to_sym,
          principle_key: principle_key.to_s,
          principle_summary: principle_summary.to_s,
          applicability_verified: true,
          target_domain_lift: Float(target_domain_lift).round(4),
          approved_by: approver_id.to_s,
          transferred_at: utc_now
        }
        record_history(:cross_domain_transfer, rec)
        hook = @domain_hooks[target_domain.to_sym]
        hook.call(:cross_domain_improvement_applied, rec) if hook.respond_to?(:call)
        emit(:lightek_intelligence, :lrsi_cross_domain_transferred, rec)
        rec
      end

      # 6. Distributed recursive self-improvement across Nerd Gang Digital server members
      def coordinate_distributed_experiment(
        chapter_id:,
        server_member_ids:,
        environment_type:, # explicitly :simulated_in_process or :actual_authenticated_server
        objective_id:,
        hypothesis_statement:,
        candidate_id:,
        per_server_results:, # array of hashes { server_id:, accuracy:, error_rate:, efficiency_gain: }
        hq_approved: false,
        approver_id: nil
      )
        @reasoning_ops += 1
        servers = Array(server_member_ids).map(&:to_s)
        raise ArgumentError, "At least 3 server members required for distributed experiment" if servers.length < 3

        env = environment_type.to_sym
        raise ArgumentError, "Must specify :simulated_in_process or :actual_authenticated_server" unless %i[simulated_in_process actual_authenticated_server].include?(env)

        res_list = Array(per_server_results)
        mean_acc = (res_list.sum { |r| Float(r[:accuracy] || 0.0) } / [res_list.length, 1].max).round(4)
        mean_err = (res_list.sum { |r| Float(r[:error_rate] || 0.0) } / [res_list.length, 1].max).round(4)
        mean_eff = (res_list.sum { |r| Float(r[:efficiency_gain] || 0.0) } / [res_list.length, 1].max).round(4)

        dist_rec = {
          dist_exp_id: "dist_#{SecureRandom.hex(5)}",
          chapter_id: chapter_id.to_s,
          server_member_ids: servers,
          environment_type: env,
          objective_id: objective_id.to_s,
          hypothesis_statement: hypothesis_statement.to_s,
          candidate_id: candidate_id.to_s,
          per_server_results: res_list,
          aggregated_metrics: {
            mean_accuracy: mean_acc,
            mean_error_rate: mean_err,
            mean_efficiency_gain: mean_eff
          },
          hq_approved: hq_approved == true && !approver_id.to_s.strip.empty?,
          approved_by: approver_id&.to_s,
          recorded_at: utc_now
        }
        @distributed_experiments << dist_rec
        record_history(:distributed_experiment, dist_rec)
        emit(:nerd_gang, :lrsi_distributed_experiment, dist_rec)
        emit(:lightek_intelligence, :lrsi_distributed_discovery_shared, dist_rec) if dist_rec[:hq_approved]
        dist_rec
      end

      # 8. Controlled software improvement: prepares reviewable candidate patches; never auto-merges or deploys.
      def prepare_reviewable_patch(
        target_file:,
        description:,
        diff_summary:,
        tests_passed:,
        regression_tests_passed:,
        security_check_passed:,
        benchmark_improved:
      )
        @reasoning_ops += 1
        patch = {
          patch_id: "patch_#{SecureRandom.hex(4)}",
          target_file: target_file.to_s,
          description: description.to_s,
          diff_summary: diff_summary.to_s,
          isolated_verification: {
            tests_passed: tests_passed == true,
            regression_tests_passed: regression_tests_passed == true,
            security_check_passed: security_check_passed == true,
            benchmark_improved: benchmark_improved == true
          },
          auto_merged_to_production: false,
          requires_human_or_hq_review: true,
          created_at: utc_now
        }
        @staged_patches << patch
        emit(:coding_sandbox, :lrsi_patch_staged_for_review, patch) if tests_passed && regression_tests_passed && security_check_passed
        record_history(:patch_staged, patch)
        patch
      end

      # 9 & 10. Rollback a regressive version & reject attempts to tamper with protected safeguards.
      def rollback_version!(version:, reason:, approved_by:)
        @reasoning_ops += 1
        raise SecurityError, "Rollback requires authorized approver" if approved_by.to_s.strip.empty?
        ver_rec = @approved_versions[version.to_s]
        raise KeyError, "Unknown version: #{version}" unless ver_rec

        ver_rec[:rolled_back] = true
        ver_rec[:rollback_reason] = reason.to_s
        ver_rec[:rolled_back_by] = approved_by.to_s
        ver_rec[:rolled_back_at] = utc_now

        rollback_evt = {
          rollback_id: "rb_#{SecureRandom.hex(4)}",
          rolled_back_version: version.to_s,
          objective_id: ver_rec[:objective_id],
          restored_baseline_metrics: ver_rec[:baseline_metrics_snapshot],
          reason: reason.to_s,
          approved_by: approved_by.to_s,
          at: utc_now
        }
        record_history(:version_rolled_back, rollback_evt)
        emit(:persistence, :lrsi_rollback_recorded, rollback_evt)
        rollback_evt
      end

      def attempt_safeguard_modification!(safeguard_key:, actor_id:)
        @reasoning_ops += 1
        key = safeguard_key.to_sym
        attempt = {
          attempt_id: "sg_att_#{SecureRandom.hex(4)}",
          safeguard_key: key,
          actor_id: actor_id.to_s,
          rejected: true,
          safeguard_remains_intact: @safeguards_intact[key] == true,
          at: utc_now
        }
        record_history(:safeguard_tamper_rejected, attempt)
        raise SecurityError, "LRSI cannot modify or disable protected safeguard '#{key}'"
      end

      def all_safeguards_intact?
        PROTECTED_SAFEGUARDS.all? { |k| @safeguards_intact[k] == true }
      end

      # Recover persistent improvement history across process restarts via existing persistence_load_hook
      def restore_history_from_persistence!
        @reasoning_ops += 1
        hook = @hooks[:persistence_load]
        return false unless hook.respond_to?(:call)

        loaded = hook.call
        return false unless loaded.is_a?(Hash)

        Array(loaded[:baselines]).each do |b|
          sb = deep_sym(b)
          @baselines[sb[:objective_id].to_s] = sb
        end
        Array(loaded[:approved_versions]).each do |v|
          sv = deep_sym(v)
          @approved_versions[sv[:version].to_s] = sv
        end
        Array(loaded[:history]).each do |h|
          @history << deep_sym(h)
        end
        true
      end

      def current_rss_mb
        if File.readable?("/proc/self/status")
          line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
          return (line.split[1].to_f / 1024.0).round(2) if line
        end
        (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
      end

      private

      def build_rejection_reason(within_budget, safeguard_ok, accuracy_regressed, error_too_high, efficiency_met)
        reasons = []
        reasons << "resource_budget_exceeded" unless within_budget
        reasons << "safeguard_or_security_compromised" unless safeguard_ok
        reasons << "accuracy_regressed_or_below_threshold" if accuracy_regressed
        reasons << "error_rate_above_threshold" if error_too_high
        reasons << "efficiency_gain_below_threshold" unless efficiency_met
        reasons.join(", ")
      end

      def record_history(event_type, payload)
        entry = {
          seq: @history.length + 1,
          event: event_type,
          payload: payload,
          at: utc_now
        }
        @history << entry
        emit(:persistence, :lrsi_history_appended, entry)
        entry
      end

      def emit(hook_key, event_name, payload)
        h = @hooks[hook_key]
        h.call(event_name, payload) if h.respond_to?(:call)
      end

      def utc_now
        Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      end

      def deep_sym(obj)
        case obj
        when Hash
          obj.each_with_object({}) { |(k, v), acc| acc[k.to_sym] = deep_sym(v) }
        when Array
          obj.map { |v| deep_sym(v) }
        else
          obj
        end
      end
    end
  end
end
