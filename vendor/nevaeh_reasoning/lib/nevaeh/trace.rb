# frozen_string_literal: true

require "json"

module LightekReasoning
  # Structured step and trace record for persistent storage and auditability.
  TraceStep = Struct.new(
    :index,
    :algorithm,
    :inputs,
    :rules_applied,
    :calculations,
    :assumptions_used,
    :decision,
    :validation_result,
    :metrics,
    keyword_init: true
  ) do
    def to_h
      {
        index: index,
        algorithm: algorithm,
        inputs: inputs,
        rules_applied: rules_applied,
        calculations: calculations,
        assumptions_used: assumptions_used,
        decision: decision,
        validation_result: validation_result,
        metrics: metrics
      }
    end

    def to_json(*args)
      to_h.to_json(*args)
    end
  end

  class ReasoningTrace
    attr_reader :problem_id, :steps, :created_at_monotonic

    def initialize(problem_id:)
      @problem_id = problem_id.to_s
      @steps = []
      @created_at_monotonic = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    end

    def record(
      algorithm:,
      inputs: {},
      rules_applied: [],
      calculations: {},
      assumptions_used: [],
      decision: nil,
      validation_result: { valid: true, checks: [] },
      metrics: {}
    )
      step = TraceStep.new(
        index: @steps.length,
        algorithm: algorithm.to_s,
        inputs: deep_freeze_copy(inputs),
        rules_applied: Array(rules_applied).freeze,
        calculations: deep_freeze_copy(calculations),
        assumptions_used: Array(assumptions_used).freeze,
        decision: deep_freeze_copy(decision),
        validation_result: deep_freeze_copy(validation_result),
        metrics: deep_freeze_copy(metrics)
      )
      @steps << step
      step
    end

    def elapsed_ms
      ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - @created_at_monotonic) * 1000.0).round(4)
    end

    def to_h
      {
        problem_id: @problem_id,
        step_count: @steps.length,
        total_elapsed_ms: elapsed_ms,
        steps: @steps.map(&:to_h)
      }
    end

    def to_json(*args)
      to_h.to_json(*args)
    end

    private

    def deep_freeze_copy(obj)
      case obj
      when Hash
        obj.each_with_object({}) { |(k, v), acc| acc[k] = deep_freeze_copy(v) }.freeze
      when Array
        obj.map { |v| deep_freeze_copy(v) }.freeze
      when String
        obj.dup.freeze
      else
        obj
      end
    end
  end
end
