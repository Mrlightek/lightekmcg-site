# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 8. Resource-Aware Decision-Making:
    # Evaluates candidate approaches against accuracy, latency, memory usage,
    # CPU cost, reliability, and a target HardwareProfile (defaulting to 8GB 2013 MBP).
    class ResourceDecisionMaker
      DEFAULT_WEIGHTS = {
        accuracy: 0.30,
        reliability: 0.25,
        speed: 0.20,
        memory_efficiency: 0.15,
        cpu_efficiency: 0.10
      }.freeze

      def select(candidates:, hardware: HardwareProfile::MACBOOK_PRO_2013_8GB, weights: DEFAULT_WEIGHTS, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        w = DEFAULT_WEIGHTS.merge(transform_sym_keys(weights || {}))
        budget_mb = hardware.reasoning_ram_budget_mb.to_f

        scored = candidates.map do |cand|
          name = (cand[:name] || cand["name"] || "option").to_s
          accuracy = clamp01((cand[:accuracy] || cand["accuracy"] || 0.8).to_f)
          reliability = clamp01((cand[:reliability] || cand["reliability"] || 0.9).to_f)
          latency_ms = [(cand[:latency_ms] || cand["latency_ms"] || 10.0).to_f, 0.01].max
          memory_mb = [(cand[:memory_mb] || cand["memory_mb"] || 16.0).to_f, 0.01].max
          cpu_units = [(cand[:cpu_units] || cand["cpu_units"] || 1.0).to_f, 0.01].max

          fits_memory = memory_mb <= budget_mb
          fits_cores = cpu_units <= (hardware.cpu_cores_logical * 10.0)

          # Normalized [0, 1] sub-scores where higher is better.
          speed_score = clamp01(1.0 / (1.0 + latency_ms / 100.0))
          mem_score = clamp01(1.0 - (memory_mb / [budget_mb, 1.0].max))
          cpu_score = clamp01(1.0 / (1.0 + cpu_units / [hardware.cpu_cores_logical.to_f, 1.0].max))

          raw_composite = (
            w[:accuracy] * accuracy +
            w[:reliability] * reliability +
            w[:speed] * speed_score +
            w[:memory_efficiency] * mem_score +
            w[:cpu_efficiency] * cpu_score
          )

          # Hard penalty if memory exceeds reasoning budget on target hardware.
          feasible = fits_memory && fits_cores
          composite = feasible ? raw_composite.round(6) : (raw_composite * 0.1).round(6)

          {
            name: name,
            feasible: feasible,
            composite_score: composite,
            metrics: {
              accuracy: accuracy,
              reliability: reliability,
              latency_ms: latency_ms,
              memory_mb: memory_mb,
              cpu_units: cpu_units
            },
            sub_scores: {
              speed: speed_score.round(4),
              memory_efficiency: mem_score.round(4),
              cpu_efficiency: cpu_score.round(4)
            }
          }
        end

        feasible_list = scored.select { |s| s[:feasible] }
        pool = feasible_list.empty? ? scored : feasible_list
        winner = pool.max_by { |s| [s[:composite_score], s[:metrics][:reliability], s[:metrics][:accuracy]] }

        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          hardware_profile: hardware.name,
          memory_budget_mb: budget_mb,
          selected: winner,
          ranked_candidates: scored.sort_by { |s| [-s[:composite_score], s[:name]] }
        }

        trace&.record(
          algorithm: "resource_decision_maker",
          inputs: {
            candidate_count: candidates.length,
            hardware_profile: hardware.name,
            memory_budget_mb: budget_mb
          },
          rules_applied: [
            "filter_or_penalize_candidates_exceeding_hardware_memory_budget",
            "score_weighted_accuracy_reliability_speed_memory_and_cpu"
          ],
          calculations: {
            feasible_count: feasible_list.length,
            winning_score: winner ? winner[:composite_score] : nil
          },
          assumptions_used: [
            "hardware_constraints_are_enforced_before_maximizing_raw_accuracy"
          ],
          decision: {
            selected_candidate: winner ? winner[:name] : nil
          },
          validation_result: {
            valid: !winner.nil?,
            checks: [{ name: "candidate_selected", passed: !winner.nil? }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: candidates.length }
        )

        result
      end

      private

      def clamp01(val)
        return 0.0 if val < 0.0
        return 1.0 if val > 1.0

        val
      end

      def transform_sym_keys(hash)
        hash.each_with_object({}) { |(k, v), acc| acc[k.to_sym] = v.to_f }
      end
    end
  end
end
