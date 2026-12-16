# frozen_string_literal: true

module LightekReasoning
  # Bounded execution interface for trusted, pre-registered deterministic operations.
  # Rejects unregistered operation names, enforces step, collection, nesting,
  # runtime, and output bounds, and never evaluates untrusted code.
  class ExecutionRegistry
    DEFAULT_MAX_STEPS = 256
    DEFAULT_MAX_COLLECTION_SIZE = 50_000
    DEFAULT_MAX_NESTING_DEPTH = 32
    DEFAULT_MAX_EXECUTION_MS = 5_000.0
    DEFAULT_MAX_OUTPUT_BYTES = 1_048_576

    OperationSpec = Struct.new(
      :name,
      :description,
      :required_params,
      :produces,
      :handler,
      keyword_init: true
    )

    def initialize(
      max_steps: DEFAULT_MAX_STEPS,
      max_collection_size: DEFAULT_MAX_COLLECTION_SIZE,
      max_nesting_depth: DEFAULT_MAX_NESTING_DEPTH,
      max_execution_ms: DEFAULT_MAX_EXECUTION_MS,
      max_output_bytes: DEFAULT_MAX_OUTPUT_BYTES
    )
      @max_steps = max_steps
      @max_collection_size = max_collection_size
      @max_nesting_depth = max_nesting_depth
      @max_execution_ms = max_execution_ms
      @max_output_bytes = max_output_bytes
      @operations = {}
      register_builtin_operations!
    end

    def register(name:, description: "", required_params: [], produces: [], &block)
      raise ArgumentError, "Operation block required" unless block_given?

      op_name = name.to_s
      raise ArgumentError, "Operation name cannot be empty" if op_name.empty?

      @operations[op_name] = OperationSpec.new(
        name: op_name,
        description: description.to_s,
        required_params: Array(required_params).map(&:to_s).freeze,
        produces: Array(produces).map(&:to_s).freeze,
        handler: block
      )
      self
    end

    def registered?(name)
      @operations.key?(name.to_s)
    end

    def registered_operations
      @operations.keys.sort
    end

    def operation_spec(name)
      @operations[name.to_s]
    end

    def enforce_bounds!(obj, label: "payload")
      Normalizer.deep_stringify(
        obj,
        max_depth: @max_nesting_depth,
        max_collection_size: @max_collection_size
      )
      total_items = count_collection_elements(obj)
      if total_items > @max_collection_size
        raise RangeError,
              "#{label} total collection size (#{total_items}) exceeds max_collection_size (#{@max_collection_size})"
      end
      true
    end

    def execute_plan(steps:, initial_state: {}, trace: nil)
      t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      step_list = Array(steps)

      if step_list.length > @max_steps
        raise SecurityError, "Execution plan exceeds max_steps (#{step_list.length} > #{@max_steps})"
      end

      enforce_bounds!(initial_state, label: "initial_state")
      state = Normalizer.deep_stringify(
        initial_state,
        max_depth: @max_nesting_depth,
        max_collection_size: @max_collection_size
      )
      step_results = []
      all_succeeded = true

      step_list.each_with_index do |raw_step, idx|
        elapsed_so_far_ms = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0
        if elapsed_so_far_ms > @max_execution_ms
          all_succeeded = false
          step_results << {
            step_id: "budget_guard_#{idx + 1}",
            op: "execution_budget",
            status: :resource_budget_exceeded,
            error: "Execution exceeded max_execution_ms (#{@max_execution_ms}ms)"
          }
          break
        end

        step = Normalizer.deep_symbolize(
          raw_step,
          max_depth: @max_nesting_depth,
          max_collection_size: @max_collection_size
        )
        step_id = (step[:id] || "exec_step_#{idx + 1}").to_s
        op_name = (step[:op] || step[:operation]).to_s
        params = Normalizer.deep_stringify(
          step[:params] || {},
          max_depth: @max_nesting_depth,
          max_collection_size: @max_collection_size
        )
        enforce_bounds!(params, label: "step[#{step_id}].params")
        output_key = (step[:output_key] || step_id).to_s

        unless registered?(op_name)
          all_succeeded = false
          step_results << {
            step_id: step_id,
            op: op_name,
            status: :rejected_unregistered_operation,
            error: "Operation '#{op_name}' is not registered in ExecutionRegistry"
          }
          break
        end

        op_spec = @operations[op_name]
        missing = op_spec.required_params.reject { |rp| has_value?(params, rp) || has_value?(state, rp) }
        unless missing.empty?
          all_succeeded = false
          step_results << {
            step_id: step_id,
            op: op_name,
            status: :failed_missing_params,
            missing_params: missing
          }
          break
        end

        begin
          out_val = op_spec.handler.call(params, state)
          Normalizer.check_numeric!(out_val)
          enforce_bounds!(out_val, label: "step[#{step_id}].output")
          serialized_len = out_val.to_s.bytesize
          if serialized_len > @max_output_bytes
            raise RangeError, "Step output byte size (#{serialized_len}) exceeds max_output_bytes (#{@max_output_bytes})"
          end

          if (Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0 > @max_execution_ms
            raise RangeError, "execution budget exceeded"
          end
          enforce_bounds!(state.merge(output_key => out_val), label: "final_state")
          state[output_key] = out_val
          step_results << {
            step_id: step_id,
            op: op_name,
            status: :executed,
            output_key: output_key,
            output: out_val
          }
        rescue StandardError => e
          all_succeeded = false
          step_results << {
            step_id: step_id,
            op: op_name,
            status: :execution_error,
            error: "#{e.class}: #{e.message}"
          }
          break
        end
      end

      elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)
      result = {
        executed: !step_list.empty?,
        all_steps_succeeded: !step_list.empty? && all_succeeded,
        step_count: step_results.length,
        steps: step_results,
        final_state: state,
        elapsed_ms: elapsed_ms,
        bounds: {
          max_steps: @max_steps,
          max_collection_size: @max_collection_size,
          max_nesting_depth: @max_nesting_depth,
          max_execution_ms: @max_execution_ms,
          max_output_bytes: @max_output_bytes
        }
      }

      trace&.record(
        algorithm: "bounded_deterministic_execution",
        inputs: {
          planned_steps: step_list.length,
          registered_ops_available: @operations.length,
          max_collection_size: @max_collection_size
        },
        rules_applied: [
          "execute_only_registered_deterministic_operations",
          "enforce_step_collection_nesting_and_runtime_bounds",
          "never_eval_arbitrary_user_code"
        ],
        calculations: {
          executed_steps: step_results.length,
          succeeded_steps: step_results.count { |s| s[:status] == :executed }
        },
        assumptions_used: [],
        decision: {
          all_steps_succeeded: result[:all_steps_succeeded]
        },
        validation_result: {
          valid: result[:all_steps_succeeded],
          checks: step_results.map { |s| { name: "#{s[:step_id]}:#{s[:op]}", passed: s[:status] == :executed } }
        },
        metrics: { elapsed_ms: elapsed_ms, operations: step_results.length }
      )

      result
    end

    private

    def strict_number(value)
      raise ArgumentError, "finite numeric operand required" unless value.is_a?(Integer) || value.is_a?(Float) && value.finite?
      value.to_f
    end

    def has_value?(hash, key)
      hash.key?(key) && !hash[key].nil?
    end

    def count_collection_elements(obj)
      case obj
      when Hash
        obj.length + obj.values.sum { |v| count_collection_elements(v) }
      when Array
        obj.length + obj.sum { |v| count_collection_elements(v) }
      else
        0
      end
    end

    def register_builtin_operations!
      register(
        name: "linear_balance",
        description: "Computes net = input - output + generation - consumption",
        required_params: %w[input output],
        produces: %w[net_accumulation net]
      ) do |params, state|
        inp = strict_number(params["input"] || state["input"])
        out = strict_number(params["output"] || state["output"])
        gen = (params["generation"] || state["generation"] || 0.0).to_f
        cons = (params["consumption"] || state["consumption"] || 0.0).to_f
        (inp - out + gen - cons).round(8)
      end

      register(
        name: "eoq_compute",
        description: "Computes Wilson Economic Order Quantity sqrt(2*D*S/H)",
        required_params: %w[demand order_cost holding_cost],
        produces: %w[optimal_quantity eoq]
      ) do |params, state|
        d = strict_number(params["demand"] || state["demand"])
        s = strict_number(params["order_cost"] || state["order_cost"])
        h = strict_number(params["holding_cost"] || state["holding_cost"])
        raise ArgumentError, "holding_cost must be > 0" unless h > 0.0 && d >= 0.0 && s >= 0.0

        Math.sqrt((2.0 * d * s) / h).round(8)
      end

      register(
        name: "grid_column_width",
        description: "Computes column width (total_width - gutter_width*(columns-1))/columns",
        required_params: %w[total_width columns gutter_width],
        produces: %w[column_width computed_col_w]
      ) do |params, state|
        w = strict_number(params["total_width"] || state["total_width"])
        cols = strict_number(params["columns"] || state["columns"])
        g = strict_number(params["gutter_width"] || state["gutter_width"])
        raise ArgumentError, "columns must be >= 1" unless cols >= 1 && cols == cols.to_i

        raise ArgumentError, "infeasible grid" if w <= 0 || g < 0 || w <= g * (cols - 1)
        ((w - g * (cols - 1)) / cols.to_f).round(8)
      end

      register(
        name: "affine_transform",
        description: "Computes scale * x + offset",
        required_params: %w[x scale offset],
        produces: %w[transformed_value y]
      ) do |params, state|
        x = strict_number(params["x"] || state["x"])
        scale = strict_number(params["scale"] || state["scale"])
        offset = strict_number(params["offset"] || state["offset"])
        (scale * x + offset).round(8)
      end

      register(
        name: "clamp_range",
        description: "Clamps value into [min, max]",
        required_params: %w[value min max],
        produces: %w[clamped_value]
      ) do |params, state|
        val = strict_number(params["value"] || state["value"])
        lo = strict_number(params["min"] || state["min"])
        hi = strict_number(params["max"] || state["max"])
        raise ArgumentError, "min must be <= max" if lo > hi

        val.clamp(lo, hi).round(8)
      end

      register(
        name: "ratio_check",
        description: "Computes numerator / denominator",
        required_params: %w[numerator denominator],
        produces: %w[ratio]
      ) do |params, state|
        num = strict_number(params["numerator"] || state["numerator"])
        den = strict_number(params["denominator"] || state["denominator"])
        raise ZeroDivisionError, "denominator cannot be 0" if den.abs < 1e-12

        (num / den).round(8)
      end
    end
  end
end