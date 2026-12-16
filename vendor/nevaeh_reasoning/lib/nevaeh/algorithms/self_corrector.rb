# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 9. Self-Correction:
    # Identifies contradictions, failed assertions, or invalidated assumptions,
    # revokes affected conclusions/assumptions while preserving validated facts,
    # and records explicit revision steps.
    class SelfCorrector
      def audit_and_revise(ledger:, contradictions: [], failed_checks: [], dependency_map: {}, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        revoked_ids = []
        preserved_fact_ids = ledger.facts.map(&:id)

        flagged = []
        Array(contradictions).each do |c|
          claim_id = (c[:claim_id] || c["claim_id"]).to_s
          flagged << { id: claim_id, reason: c[:reason] || c["reason"] || "contradiction_detected" }
        end

        Array(failed_checks).each do |fc|
          claim_id = (fc[:claim_id] || fc["claim_id"]).to_s
          flagged << { id: claim_id, reason: fc[:reason] || fc["reason"] || "validation_check_failed" }
        end

        flagged.each do |item|
          claim = ledger[item[:id]]
          next unless claim

          if claim.fact?
            updated = Epistemic::Claim.new(
              id: claim.id,
              statement: claim.statement,
              status: :fact,
              validation_state: claim.validation_state,
              evidence: claim.evidence,
              assumptions: claim.assumptions,
              checks_passed: claim.checks_passed,
              checks_failed: claim.checks_failed,
              metadata: claim.metadata.merge(conflict_flagged: true, conflict_reason: item[:reason])
            )
            ledger.add(updated)
          else
            demote_to_hypothesis(ledger, claim, item[:reason], revoked_ids)
          end
        end

        queue = revoked_ids.dup
        visited = {}
        until queue.empty?
          src = queue.shift
          next if visited[src]

          visited[src] = true
          dependents = Array(dependency_map[src] || dependency_map[src.to_sym] || []).map(&:to_s)
          dependents.each do |dep_id|
            dep_claim = ledger[dep_id]
            next unless dep_claim
            next if dep_claim.fact?

            demote_to_hypothesis(ledger, dep_claim, "invalidated_upstream_dependency:#{src}", revoked_ids)
            queue << dep_id
          end
        end

        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          preserved_fact_ids: preserved_fact_ids,
          demoted_to_hypothesis_ids: revoked_ids.uniq,
          remaining_conclusions_count: ledger.conclusions.length
        }

        trace&.record(
          algorithm: "self_correction",
          inputs: {
            contradictions_count: contradictions.length,
            failed_checks_count: failed_checks.length,
            initial_facts_count: preserved_fact_ids.length
          },
          rules_applied: [
            "preserve_validated_facts_when_revising_erroneous_claims",
            "demote_contradicted_or_failed_conclusions_and_assumptions_to_hypothesis_for_retest",
            "propagate_invalidation_along_explicit_dependency_edges"
          ],
          calculations: {
            demoted_count: revoked_ids.uniq.length,
            preserved_facts_count: preserved_fact_ids.length
          },
          assumptions_used: [
            "previously_validated_facts_remain_valid_unless_explicitly_refuted"
          ],
          decision: {
            demoted_ids: revoked_ids.uniq
          },
          validation_result: {
            valid: (preserved_fact_ids - ledger.facts.map(&:id)).empty?,
            checks: [{ name: "facts_preserved", passed: (preserved_fact_ids - ledger.facts.map(&:id)).empty? }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: flagged.length + revoked_ids.length }
        )

        result
      end

      private

      def demote_to_hypothesis(ledger, claim, reason, revoked_ids)
        revoked_ids << claim.id
        revised = Epistemic::Claim.new(
          id: claim.id,
          statement: claim.statement,
          status: :hypothesis,
          validation_state: :revised_needs_revalidation,
          evidence: claim.evidence + ["self_corrected:#{reason}"],
          assumptions: claim.assumptions,
          checks_passed: claim.checks_passed,
          checks_failed: claim.checks_failed + [reason],
          metadata: claim.metadata.merge(needs_revalidation: true, last_demotion_reason: reason)
        )
        ledger.add(revised)
      end
    end
  end
end
