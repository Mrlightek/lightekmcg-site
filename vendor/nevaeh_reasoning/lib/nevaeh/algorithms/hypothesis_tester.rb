# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 5. Hypothesis Testing:
    # Ranks candidate hypotheses by cost-efficiency, runs inexpensive deterministic
    # experiments first (supporting registered safe probe specs as well as trusted Procs),
    # falsifies inconsistent hypotheses, and retains surviving candidates with evidence.
    class HypothesisTester
      Hypothesis = Struct.new(
        :id,
        :description,
        :prior_score,
        :experiment_cost,
        :probe,
        :probe_spec,
        :status,
        :refutation_reason,
        keyword_init: true
      )

      def test(hypotheses:, context: {}, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        parsed = hypotheses.each_with_index.map do |h, idx|
          id = (h[:id] || h["id"] || "hyp_#{idx + 1}").to_s
          desc = h[:description] || h["description"] || id
          prior = (h[:prior] || h["prior"] || 0.5).to_f
          cost = [(h[:cost] || h["cost"] || 1.0).to_f, 0.001].max
          probe = h[:probe] || h["probe"]
          probe_spec = h[:probe_spec] || h["probe_spec"]

          Hypothesis.new(
            id: id,
            description: desc,
            prior_score: prior,
            experiment_cost: cost,
            probe: probe,
            probe_spec: probe_spec,
            status: :untested,
            refutation_reason: nil
          )
        end

        ordered = parsed.sort_by { |h| [h.experiment_cost, -h.prior_score, h.id] }

        experiments_run = []
        total_cost = 0.0

        ordered.each do |h|
          outcome = evaluate_probe(h, context)
          falsified = !!outcome[:falsified]
          total_cost += h.experiment_cost

          if falsified
            h.status = :falsified
            h.refutation_reason = outcome[:reason] || "falsified_by_probe"
          else
            h.status = :surviving
          end

          experiments_run << {
            hypothesis_id: h.id,
            cost: h.experiment_cost,
            falsified: falsified,
            reason: outcome[:reason] || (falsified ? h.refutation_reason : "consistent_with_test"),
            evidence: outcome[:evidence]
          }
        end

        survivors = ordered.select { |h| h.status == :surviving }
        eliminated = ordered.select { |h| h.status == :falsified }
        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          surviving_hypotheses: survivors.map { |s| { id: s.id, description: s.description, prior_score: s.prior_score } },
          eliminated_hypotheses: eliminated.map { |e| { id: e.id, description: e.description, reason: e.refutation_reason } },
          experiments_run: experiments_run,
          total_experiment_cost: total_cost.round(4)
        }

        trace&.record(
          algorithm: "hypothesis_testing",
          inputs: {
            candidate_count: parsed.length,
            context_keys: context.keys.map(&:to_s).sort
          },
          rules_applied: [
            "rank_experiments_by_lowest_cost_first",
            "eliminate_hypotheses_falsified_by_experiment",
            "retain_non_falsified_hypotheses_as_plausible_not_proven"
          ],
          calculations: {
            total_experiment_cost: result[:total_experiment_cost],
            eliminated_count: eliminated.length,
            surviving_count: survivors.length
          },
          assumptions_used: [
            "experiment_probes_are_deterministic_given_context"
          ],
          decision: {
            top_surviving_hypothesis: survivors.first&.id,
            eliminated_ids: eliminated.map(&:id)
          },
          validation_result: {
            valid: true,
            checks: [{ name: "all_candidates_evaluated", passed: experiments_run.length == parsed.length }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: experiments_run.length }
        )

        result
      end

      private

      def evaluate_probe(h, context)
        if h.probe.respond_to?(:call)
          return h.probe.call(context)
        end

        if h.probe_spec.is_a?(Hash)
          ps = Normalizer.deep_symbolize(h.probe_spec)
          knowns = Normalizer.deep_stringify(context[:knowns] || context["knowns"] || {})
          exec_state = Normalizer.deep_stringify(context[:execution_state] || {})
          merged = knowns.merge(exec_state)

          var_name = ps[:var].to_s
          actual = merged[var_name]
          return { falsified: false, reason: "missing_probe_variable:#{var_name}" } if actual.nil?

          case ps[:op].to_s
          when "eq"
            ok = (actual.to_f - ps[:expected].to_f).abs <= (ps[:tolerance] || 1e-6).to_f
            return { falsified: !ok, reason: ok ? "matched_expected_#{ps[:expected]}" : "actual_#{actual}_neq_#{ps[:expected]}" }
          when "gt"
            ok = actual.to_f > ps[:threshold].to_f
            return { falsified: !ok, reason: ok ? "actual_#{actual}_gt_#{ps[:threshold]}" : "actual_#{actual}_le_#{ps[:threshold]}" }
          when "lt"
            ok = actual.to_f < ps[:threshold].to_f
            return { falsified: !ok, reason: ok ? "actual_#{actual}_lt_#{ps[:threshold]}" : "actual_#{actual}_ge_#{ps[:threshold]}" }
          end
        end

        { falsified: false, reason: "no_probe_executed" }
      end
    end
  end
end
