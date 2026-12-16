# frozen_string_literal: true

require_relative "../../nevaeh"

module LightekReasoning
  module Demos
    # Demonstrates root-cause debugging using causal DAG analysis,
    # inexpensive hypothesis falsification, and self-correction.
    class SoftwareDebugging
      def initialize(engine = LightekReasoning::Engine.new)
        @engine = engine
      end

      def debug(incident:)
        inc_id = incident[:incident_id] || "bug_incident"
        trace = @engine.new_trace(inc_id)
        ledger = @engine.new_ledger

        Array(incident[:observed_facts] || []).each_with_index do |fact_str, i|
          ledger.add(
            Epistemic::Claim.new(
              id: "obs_#{i}",
              statement: fact_str,
              status: :fact,
              validation_state: :verified,
              evidence: ["incident_telemetry"]
            )
          )
        end

        causal_res = @engine.causal.analyze(
          nodes: incident.fetch(:nodes),
          edges: incident.fetch(:edges),
          observed_values: incident[:observed_values] || {},
          symptom_nodes: incident.fetch(:symptoms),
          linear_weights: incident[:linear_weights] || {},
          intervention: incident[:intervention],
          trace: trace
        )

        hyp_res = @engine.hypothesis_tester.test(
          hypotheses: incident.fetch(:hypotheses),
          context: incident[:context] || {},
          trace: trace
        )

        top_surv = hyp_res[:surviving_hypotheses].first
        conclusion_id = "root_cause_conclusion"
        ledger.add(
          Epistemic::Claim.new(
            id: conclusion_id,
            statement: top_surv ? "Surviving candidate: #{top_surv[:id]}" : "All tested hypotheses falsified",
            status: :conclusion,
            validation_state: top_surv ? :verified : :failed,
            evidence: ["causal_reasoning", "hypothesis_testing"],
            checks_passed: top_surv ? ["hypothesis_probe:#{top_surv[:id]}"] : [],
            checks_failed: top_surv ? [] : ["no_surviving_hypothesis"]
          )
        )

        @engine.self_corrector.audit_and_revise(
          ledger: ledger,
          contradictions: incident[:contradictions] || [],
          failed_checks: incident[:failed_checks] || [],
          dependency_map: incident[:dependency_map] || {},
          trace: trace
        )

        {
          incident_id: inc_id,
          root_causes: causal_res[:root_causes],
          potential_confounders: causal_res[:potential_confounders],
          surviving_hypotheses: hyp_res[:surviving_hypotheses],
          eliminated_hypotheses: hyp_res[:eliminated_hypotheses],
          ledger: ledger.to_h,
          trace: trace.to_h
        }
      end
    end
  end
end
