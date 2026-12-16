# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"

module LightekCognition
  module Discovery
    class ExperienceMemory
      attr_reader :episodes, :failures, :principles, :tested_candidates

      def initialize(max_episodes: 250, max_failures: 500, max_principles: 128, persistence_adapter: nil)
        @max_episodes = max_episodes
        @max_failures = max_failures
        @max_principles = max_principles
        @persistence_adapter = persistence_adapter
        @episodes = []
        @failures = []
        @principles = []
        @tested_candidates = {}
      end

      def record_episode(ep)
        raise ArgumentError, "Episode must be a Hash" unless ep.is_a?(Hash)
        normalized = ep.merge(
          episode_id: ep[:episode_id] || "ep_#{SecureRandom.hex(6)}",
          recorded_at: ep[:recorded_at] || Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        )
        @episodes << normalized
        @episodes.shift if @episodes.length > @max_episodes
        @persistence_adapter.call(:episode, normalized) if @persistence_adapter.respond_to?(:call)
        normalized
      end

      def record_failure(domain:, condition_key:, candidate_key:, reason:, metrics: {}, evidence: [], provenance: :experiential_trial)
        rec = {
          failure_id: "fail_#{SecureRandom.hex(6)}",
          domain: domain.to_s,
          condition_key: condition_key.to_s,
          candidate_key: candidate_key.to_s,
          reason: reason.to_s,
          metrics: metrics,
          evidence: evidence,
          provenance: provenance,
          recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @failures << rec
        @failures.shift if @failures.length > @max_failures
        @persistence_adapter.call(:failure, rec) if @persistence_adapter.respond_to?(:call)
        rec
      end

      def evaluate_hypothesis(
        hypothesis_id:,
        domain:,
        condition_key:,
        candidate_key:,
        statement:,
        observed_success_rate:,
        baseline_rate:,
        sample_size:,
        falsified: false,
        independent_evidence_verified: false
      )
        raise ArgumentError, "sample_size must be >= 1" if sample_size.to_i < 1

        dedup_key = "#{domain}:#{condition_key}:#{candidate_key}"
        if @tested_candidates[dedup_key] == :falsified
          return {
            status: :skipped_prior_falsification,
            hypothesis_id: hypothesis_id.to_s,
            candidate_key: candidate_key.to_s
          }
        end

        obs = Float(observed_success_rate)
        base = Float(baseline_rate)
        lift = (obs - base).round(6)

        if falsified || obs < base
          @tested_candidates[dedup_key] = :falsified
          fail_rec = record_failure(
            domain: domain,
            condition_key: condition_key,
            candidate_key: candidate_key,
            reason: falsified ? "falsified_by_trial" : "below_baseline_rate",
            metrics: { observed_success_rate: obs, baseline_rate: base, lift: lift, sample_size: sample_size.to_i },
            provenance: :falsifiable_experiment
          )
          return {
            status: :falsified_and_recorded,
            hypothesis_id: hypothesis_id.to_s,
            failure: fail_rec
          }
        end

        unless independent_evidence_verified == true
          return {
            status: :unverified_evidence_held,
            hypothesis_id: hypothesis_id.to_s,
            lift: lift
          }
        end

        @tested_candidates[dedup_key] = :promoted
        principle = {
          id: hypothesis_id.to_s,
          domain: domain.to_s,
          condition_key: condition_key.to_s,
          candidate_key: candidate_key.to_s,
          statement: statement.to_s,
          lift: lift,
          sample_size: sample_size.to_i,
          provenance: :verified_experiential_discovery,
          promoted_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        store_principle(principle)
        {
          status: :promoted_principle,
          principle: principle
        }
      end

      def store_principle(pr)
        idx = @principles.index { |p| p[:id] == pr[:id] }
        if idx
          @principles[idx] = pr
        else
          @principles << pr
          @principles.shift if @principles.length > @max_principles
        end
        @persistence_adapter.call(:principle, pr) if @persistence_adapter.respond_to?(:call)
        pr
      end

      def next_unexplored_candidate(domain:, condition_key:, candidates:)
        Array(candidates).find do |cand|
          key = "#{domain}:#{condition_key}:#{cand}"
          !@tested_candidates.key?(key)
        end
      end

      def all_principles
        @principles.dup
      end
    end
  end
end
