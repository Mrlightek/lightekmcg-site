# frozen_string_literal: true

require "json"

module LightekReasoning
  module Epistemic
    VALID_STATUSES = %i[fact assumption hypothesis conclusion].freeze
    VALID_VALIDATION_STATES = %i[
      verified
      unverified
      caller_asserted_unverified
      externally_supplied_unverified
      failed
      falsified
      assumed_unverified
      externally_verified
      revised_needs_revalidation
    ].freeze

    # Represents a single claim or datum with explicit epistemic provenance
    # and evidence-backed validation status rather than arbitrary confidence numbers.
    Claim = Struct.new(
      :id,
      :statement,
      :status,
      :validation_state,
      :provenance,
      :evidence,
      :assumptions,
      :checks_passed,
      :checks_failed,
      :metadata,
      keyword_init: true
    ) do
      def initialize(
        id:,
        statement:,
        status:,
        validation_state: nil,
        provenance: :internal,
        evidence: [],
        assumptions: [],
        checks_passed: [],
        checks_failed: [],
        metadata: {},
        confidence: nil
      )
        sym_status = status.to_sym
        unless VALID_STATUSES.include?(sym_status)
          raise ArgumentError, "Invalid epistemic status: #{status.inspect}. Must be one of #{VALID_STATUSES.inspect}"
        end

        ev_list = Array(evidence).freeze
        asm_list = Array(assumptions).freeze
        passed_list = Array(checks_passed).freeze
        failed_list = Array(checks_failed).freeze
        prov_sym = (provenance || :internal).to_sym

        resolved_state = if validation_state
                           s = validation_state.to_sym
                           unless VALID_VALIDATION_STATES.include?(s)
                             raise ArgumentError, "Invalid validation_state: #{validation_state.inspect}"
                           end
                           s
                         else
                           infer_validation_state(sym_status, prov_sym, ev_list, asm_list, passed_list, failed_list)
                         end

        meta = (metadata || {}).dup
        meta[:legacy_confidence_note] = "ignored_arbitrary_confidence_#{confidence}" unless confidence.nil?

        super(
          id: id.to_s,
          statement: statement,
          status: sym_status,
          validation_state: resolved_state,
          provenance: prov_sym,
          evidence: ev_list,
          assumptions: asm_list,
          checks_passed: passed_list,
          checks_failed: failed_list,
          metadata: meta.freeze
        )
      end

      def fact?
        status == :fact
      end

      def assumption?
        status == :assumption
      end

      def hypothesis?
        status == :hypothesis
      end

      def conclusion?
        status == :conclusion
      end

      def verified?
        %i[verified externally_verified].include?(validation_state)
      end

      def evidence_count
        evidence.length + checks_passed.length
      end

      def to_h
        {
          id: id,
          statement: statement,
          status: status,
          validation_state: validation_state,
          provenance: provenance,
          verified: verified?,
          evidence: evidence,
          assumptions: assumptions,
          checks_passed: checks_passed,
          checks_failed: checks_failed,
          metadata: metadata
        }
      end

      def to_json(*args)
        to_h.to_json(*args)
      end

      def self.from_h(hash)
        h = hash.transform_keys(&:to_sym)
        new(
          id: h.fetch(:id),
          statement: h.fetch(:statement),
          status: h.fetch(:status),
          validation_state: h[:validation_state],
          provenance: h[:provenance] || :internal,
          evidence: h.fetch(:evidence, []),
          assumptions: h.fetch(:assumptions, []),
          checks_passed: h.fetch(:checks_passed, []),
          checks_failed: h.fetch(:checks_failed, []),
          metadata: h.fetch(:metadata, {})
        )
      end

      private

      def infer_validation_state(sym_status, prov_sym, ev_list, asm_list, passed_list, failed_list)
        return :failed unless failed_list.empty?

        case sym_status
        when :assumption
          :assumed_unverified
        when :hypothesis
          :unverified
        when :fact
          if prov_sym == :caller_supplied && passed_list.empty?
            :caller_asserted_unverified
          elsif prov_sym == :external_knowledge && passed_list.empty?
            :externally_supplied_unverified
          elsif ev_list.empty? && passed_list.empty?
            :unverified
          else
            :verified
          end
        when :conclusion
          if passed_list.empty?
            :unverified
          elsif !asm_list.empty? && passed_list.empty?
            :unverified
          else
            :verified
          end
        end
      end
    end

    # Ledger separating facts, assumptions, hypotheses, and verified conclusions.
    class Ledger
      def initialize(claims = [])
        @claims = {}
        claims.each { |c| add(c) }
      end

      def add(claim)
        c = claim.is_a?(Claim) ? claim : Claim.from_h(claim)
        @claims[c.id] = c
        c
      end

      def [](id)
        @claims[id.to_s]
      end

      def by_status(status)
        s = status.to_sym
        @claims.values.select { |c| c.status == s }
      end

      def facts
        by_status(:fact)
      end

      def verified_facts
        facts.select(&:verified?)
      end

      def unverified_facts
        facts.reject(&:verified?)
      end

      def assumptions
        by_status(:assumption)
      end

      def hypotheses
        by_status(:hypothesis)
      end

      def conclusions
        by_status(:conclusion)
      end

      def all_claims
        @claims.values
      end

      def to_h
        {
          facts: facts.map(&:to_h),
          assumptions: assumptions.map(&:to_h),
          hypotheses: hypotheses.map(&:to_h),
          conclusions: conclusions.map(&:to_h)
        }
      end

      def to_json(*args)
        to_h.to_json(*args)
      end
    end
  end
end
