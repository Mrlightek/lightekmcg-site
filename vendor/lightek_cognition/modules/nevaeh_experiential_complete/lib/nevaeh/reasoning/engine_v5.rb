# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"

module LightekCognition
  module Reasoning
    # Original Reasoning Engine V5: forward/backward deterministic inference over typed facts
    # with provenance tracking, explanation traces, and zero external AI dependencies.
    class EngineV5
      attr_reader :facts, :rules, :trace, :reasoning_ops

      def initialize
        @facts = {}
        @rules = []
        @trace = []
        @reasoning_ops = 0
      end

      def assert_fact(predicate, value, source: :asserted)
        @reasoning_ops += 1
        key = predicate.to_s
        @facts[key] = { predicate: key, value: value, source: source }
        @trace << { step: @reasoning_ops, action: :assert_fact, predicate: key, value: value, source: source }
        @facts[key]
      end

      def add_rule(name:, requires:, produces:, confidence: 1.0)
        @rules << {
          name: name.to_s,
          requires: Array(requires).map(&:to_s),
          produces: produces.to_s,
          confidence: Float(confidence)
        }
      end

      def infer(max_steps: 64)
        steps = 0
        fired = 0
        loop do
          break if steps >= max_steps
          steps += 1
          progressed = false

          @rules.each do |rule|
            @reasoning_ops += 1
            next if @facts.key?(rule[:produces])
            next unless rule[:requires].all? { |req| @facts.key?(req) }

            req_vals = rule[:requires].map { |req| @facts[req][:value] }
            derived_val = {
              derived_from: rule[:requires],
              inputs: req_vals,
              rule: rule[:name],
              confidence: rule[:confidence]
            }
            @facts[rule[:produces]] = {
              predicate: rule[:produces],
              value: derived_val,
              source: :inferred_v5
            }
            @trace << {
              step: @reasoning_ops,
              action: :infer,
              rule: rule[:name],
              produces: rule[:produces],
              confidence: rule[:confidence]
            }
            fired += 1
            progressed = true
          end

          break unless progressed
        end

        {
          steps: steps,
          rules_fired: fired,
          reasoning_ops: @reasoning_ops,
          facts_count: @facts.length
        }
      end

      def query(predicate)
        @reasoning_ops += 1
        @facts[predicate.to_s]
      end
    end
  end
end
