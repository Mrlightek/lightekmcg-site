# frozen_string_literal: true

module LightekReasoning
  # Deeply normalizes Ruby symbol and JSON string keys consistently,
  # rejects conflicting normalized keys, validates recursive payload types,
  # rejects non-finite numbers, and blocks untrusted executable objects.
  module Normalizer
    DEFAULT_MAX_DEPTH = 32
    DEFAULT_MAX_COLLECTION_SIZE = 50_000

    module_function

    def deep_symbolize(obj, max_depth: DEFAULT_MAX_DEPTH, max_collection_size: DEFAULT_MAX_COLLECTION_SIZE, _depth: 0)
      check_depth!(_depth, max_depth)
      check_callable!(obj)
      check_numeric!(obj)

      case obj
      when Hash
        check_collection_size!(obj.length, max_collection_size)
        acc = {}
        seen_raw_keys = {}
        obj.each do |k, v|
          sym_k = k.is_a?(Symbol) ? k : k.to_s.to_sym
          normalized_v = deep_symbolize(v, max_depth: max_depth, max_collection_size: max_collection_size, _depth: _depth + 1)
          if acc.key?(sym_k) && acc[sym_k] != normalized_v
            raise ArgumentError,
                  "Conflicting normalized symbol key #{sym_k.inspect} from keys #{seen_raw_keys[sym_k].inspect} and #{k.inspect}"
          end
          seen_raw_keys[sym_k] ||= k
          acc[sym_k] = normalized_v
        end
        acc
      when Array
        check_collection_size!(obj.length, max_collection_size)
        obj.map { |v| deep_symbolize(v, max_depth: max_depth, max_collection_size: max_collection_size, _depth: _depth + 1) }
      else
        validate_leaf_type!(obj)
        obj
      end
    end

    def deep_stringify(obj, max_depth: DEFAULT_MAX_DEPTH, max_collection_size: DEFAULT_MAX_COLLECTION_SIZE, _depth: 0)
      check_depth!(_depth, max_depth)
      check_callable!(obj)
      check_numeric!(obj)

      case obj
      when Hash
        check_collection_size!(obj.length, max_collection_size)
        acc = {}
        seen_raw_keys = {}
        obj.each do |k, v|
          str_k = k.to_s
          normalized_v = deep_stringify(v, max_depth: max_depth, max_collection_size: max_collection_size, _depth: _depth + 1)
          if acc.key?(str_k) && acc[str_k] != normalized_v
            raise ArgumentError,
                  "Conflicting normalized string key #{str_k.inspect} from keys #{seen_raw_keys[str_k].inspect} and #{k.inspect}"
          end
          seen_raw_keys[str_k] ||= k
          acc[str_k] = normalized_v
        end
        acc
      when Array
        check_collection_size!(obj.length, max_collection_size)
        obj.map { |v| deep_stringify(v, max_depth: max_depth, max_collection_size: max_collection_size, _depth: _depth + 1) }
      else
        validate_leaf_type!(obj)
        obj
      end
    end

    def validate_structured_spec!(raw_spec, max_depth: DEFAULT_MAX_DEPTH, max_collection_size: DEFAULT_MAX_COLLECTION_SIZE)
      raise ArgumentError, "problem_spec must be a Hash" unless raw_spec.is_a?(Hash)

      spec = deep_symbolize(raw_spec, max_depth: max_depth, max_collection_size: max_collection_size)

      if spec.key?(:allow_legacy_procs) && spec[:allow_legacy_procs]
        raise ArgumentError, "allow_legacy_procs is disallowed for untrusted structured input"
      end

      if spec.key?(:knowns) && !spec[:knowns].nil? && !spec[:knowns].is_a?(Hash)
        raise ArgumentError, "knowns must be a Hash"
      end
      if spec.key?(:unknowns) && !spec[:unknowns].nil? && !spec[:unknowns].is_a?(Array)
        raise ArgumentError, "unknowns must be an Array"
      end

      Array(spec[:hypotheses]).each_with_index do |h, idx|
        raise ArgumentError, "hypothesis[#{idx}] must be a Hash" unless h.is_a?(Hash)
        if h.key?(:probe) || h["probe"]
          raise ArgumentError,
                "Executable or legacy probe in hypotheses[#{idx}][:probe] is disallowed; use declarative :probe_spec"
        end
      end

      Array(spec[:execution_plan]).each_with_index do |step, idx|
        raise ArgumentError, "execution_plan[#{idx}] must be a Hash" unless step.is_a?(Hash)
        if step[:callable] || step[:code] || step[:probe]
          raise ArgumentError, "Executable code/callable in execution_plan[#{idx}] is disallowed; use registered :op"
        end
      end

      spec
    end

    def check_depth!(depth, max_depth)
      if depth > max_depth
        raise ArgumentError, "Payload nesting depth #{depth} exceeds maximum allowed depth #{max_depth}"
      end
    end

    def check_collection_size!(size, max_size)
      if size > max_size
        raise ArgumentError, "Collection size #{size} exceeds maximum allowed size #{max_size}"
      end
    end

    def check_callable!(obj)
      if obj.is_a?(Proc) || obj.is_a?(Method) || obj.is_a?(UnboundMethod) || obj.respond_to?(:call)
        raise ArgumentError, "Executable object (#{obj.class}) is not permitted in data payloads"
      end
    end

    def check_numeric!(obj)
      if obj.is_a?(Float) && (obj.nan? || !obj.finite?)
        raise ArgumentError, "Non-finite Float value (#{obj}) is not permitted"
      end
    end

    def validate_leaf_type!(obj)
      return if obj.nil? || obj.is_a?(String) || obj.is_a?(Symbol) ||
                obj.is_a?(Numeric) || obj == true || obj == false

      raise ArgumentError, "Unsupported payload value type: #{obj.class}"
    end
  end
end