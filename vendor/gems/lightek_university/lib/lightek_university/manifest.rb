# frozen_string_literal: true

module LightekUniversity
  class Manifest
    attr_reader :root, :data, :bytes, :digest, :scripts

    def initialize(filename, root: File.dirname(filename))
      @root = File.realpath(root)
      relative = File.expand_path(filename).delete_prefix(@root + File::SEPARATOR)
      @bytes = Files.read(@root, relative, limit: 1024 * 1024)
      @digest = Canonical.sha256(@bytes)
      @data = Schemas.validate!("lab_manifest", Canonical.parse(@bytes))
      validate_rules!
      @scripts = @data.fetch("steps").to_h { |step| [step.fetch("id"), load_step(step)] }
    rescue JSON::ParserError, SystemCallError => error
      raise ValidationError, "Cannot load lab manifest: #{error.message}"
    end

    private

    def validate_rules!
      %w[inputs outputs].each do |group|
        paths = @data.fetch(group).map { |file| file.fetch("path").downcase }
        unique!(paths, group)
        if paths.any? { |path| !path.start_with?("#{group}/") || paths.any? { |other| other.start_with?(path + "/") } }
          raise ValidationError, "#{group} must declare distinct files under #{group}/"
        end
      end

      rubric = @data.fetch("rubric")
      Rubric::LIMITS.each do |criterion, (maximum, _)|
        unless rubric.fetch(criterion).sum { |rule| rule.fetch("points") } == maximum
          raise ValidationError, "#{criterion} must allocate exactly #{maximum} points"
        end
      end
      rules = rubric.values.flatten
      gates = @data.fetch("telemetry_gates")
      extensions = @data.fetch("could")
      unique!(rules.map { |rule| rule.fetch("id") }, "rubric IDs")
      unique!(gates.map { |rule| rule.fetch("id") } + Rubric::BUILTIN_GATES, "telemetry gate IDs")
      unique!(@data.fetch("steps").map { |step| step.fetch("id") }, "step IDs")
      unique!(@data.fetch("should").values.map { |drill| drill.fetch("id") }, "should IDs")
      unique!(extensions.map { |extension| extension.fetch("id") }, "could IDs")
      raise ValidationError, "Stretch credit exceeds 100" if extensions.sum { |ext| ext.fetch("bonus_points") } > 100

      (rules + gates + extensions).each do |rule|
        check = rule.fetch("check")
        next unless check["kind"] == "metric" && check["op"] != "eq"
        raise ValidationError, "Numeric comparison requires a numeric value" unless check["value"].is_a?(Numeric)
      end
    end

    def unique!(values, label)
      raise ValidationError, "#{label} must be unique" unless values.uniq == values
    end

    def load_step(step)
      script = step.fetch("script")
      suffixes = step.fetch("runtime") == "ruby" ? [".rb"] : %w[.cjs .mjs]
      unless script.start_with?("steps/") && suffixes.include?(File.extname(script))
        raise ValidationError, "Step #{step.fetch('id')} requires a matching adapter under steps/"
      end

      bytes = Files.read(@root, script, limit: 1024 * 1024)
      unless Canonical.sha256(bytes) == step.fetch("sha256")
        raise ValidationError, "Script hash mismatch for #{step.fetch('id')}"
      end

      bytes
    end
  end
end
