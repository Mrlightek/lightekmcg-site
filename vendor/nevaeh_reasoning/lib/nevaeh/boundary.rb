# frozen_string_literal: true

require "json"

module LightekReasoning
  # Explicit integration boundary with Lightek's external knowledge,
  # persistence, validation, composition, and synchronization subsystems.
  # Nevaeh does NOT implement persistence or sync; it exchanges structured payloads.
  class ExternalBoundary
    def initialize(knowledge_provider: nil, trace_sink: nil, validator_hook: nil)
      @knowledge_provider = knowledge_provider
      @trace_sink = trace_sink
      @validator_hook = validator_hook
    end

    # Fetches pre-retrieved facts/rules from an external knowledge service if provided.
    def fetch_context(query_keys)
      return { facts: [], rules: [], source: :none } unless @knowledge_provider

      @knowledge_provider.call(Array(query_keys))
    end

    # Emits a structured reasoning-to-execution-to-validation outcome packet
    # suitable for Lightek's external persistent knowledge system.
    def export_packet(problem_id:, ledger:, trace:, outputs:)
      claims_by_id = ledger.all_claims.each_with_object({}) { |c, h| h[c.id] = c.to_h }
      packet = {
        schema_version: "lightek.nevaeh.v2",
        producer: "nevaeh.reasoning",
        problem_id: problem_id.to_s,
        outcome_status: outputs[:status],
        lifecycle: {
          planning: outputs[:planning],
          execution: outputs[:execution],
          verification: outputs[:verification]
        },
        epistemic_summary: {
          facts_total: ledger.facts.length,
          verified_facts_count: ledger.verified_facts.length,
          unverified_facts_count: ledger.unverified_facts.length,
          assumptions_count: ledger.assumptions.length,
          hypotheses_count: ledger.hypotheses.length,
          conclusions_count: ledger.conclusions.length
        },
        claims: claims_by_id,
        ledger: ledger.to_h,
        outputs: outputs,
        trace: trace.to_h
      }

      @trace_sink&.call(packet)
      packet
    end

    # Delegates external domain/schema validation when an external validator hook is registered.
    def external_validate(payload)
      return { externally_validated: false, reason: :no_external_hook } unless @validator_hook

      @validator_hook.call(payload)
    end
  end
end
