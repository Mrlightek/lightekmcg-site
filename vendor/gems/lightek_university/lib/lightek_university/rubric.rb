# frozen_string_literal: true

module LightekUniversity
  class Rubric
    LIMITS = {
      "execution_reproducibility" => [25, 20].freeze,
      "pipeline_handoff_integrity" => [20, 15].freeze,
      "craft_spec_fidelity" => [25, 18].freeze,
      "edge_cases_telemetry" => [15, 10].freeze,
      "documentation_packaging" => [15, 10].freeze
    }.freeze
    PASS_SCORE = 80
    BUILTIN_GATES = %w[inputs_valid steps_succeeded outputs_valid metrics_valid deterministic].freeze

    def self.passing_scores?(criteria, total)
      total >= PASS_SCORE && total == criteria.values.sum &&
        LIMITS.all? { |key, (maximum, minimum)| criteria.fetch(key).between?(minimum, maximum) }
    end

    def initialize(manifest, evidence)
      @manifest = manifest
      @runs = evidence.fetch("runs")
      @baseline = {
        "inputs_valid" => evidence.fetch("inputs").none? { |file| file.fetch("issue") },
        "steps_succeeded" => @runs.all? { |run| run.fetch("steps").all? { |step| step.fetch("state") == "passed" } },
        "outputs_valid" => @runs.all? { |run| run.fetch("outputs").none? { |file| file.fetch("issue") } },
        "metrics_valid" => @runs.all? { |run| run.fetch("metrics_valid") },
        "deterministic" => evidence.fetch("determinism").fetch("passed")
      }
    end

    def score
      failures = {}
      rubric_checks = []
      criteria = LIMITS.to_h do |criterion, (_, minimum)|
        rules = @manifest.fetch("rubric").fetch(criterion)
        results = rules.map { |rule| result(rule.fetch("id"), evaluate(rule.fetch("check"))) }
        points = rules.zip(results).sum { |rule, verdict| verdict.fetch("passed") ? rule.fetch("points") : 0 }
        failures[criterion] = failed_ids(results) if points < minimum
        rubric_checks.concat(results)
        [criterion, points]
      end
      total = criteria.values.sum
      failures["overall"] = ["score_below_80"] if total < PASS_SCORE

      telemetry_checks = @baseline.map { |id, passed| result(id, passed) }
      @manifest.fetch("telemetry_gates").each do |rule|
        telemetry_checks << result(rule.fetch("id"), evaluate(rule.fetch("check")))
      end
      reasons = failed_ids(telemetry_checks)
      failures["telemetry"] = reasons unless reasons.empty?
      passed = self.class.passing_scores?(criteria, total) && reasons.empty?
      branches, distinction = Branching.route(@manifest, failures, passed) { |check| evaluate(check) }

      {"rubric_checks" => rubric_checks, "telemetry_checks" => telemetry_checks,
       "score" => {"criteria" => criteria, "total" => total, "passed" => passed},
       "branches" => branches, "distinction" => distinction}
    end

    private

    def result(id, passed)
      {"id" => id, "passed" => passed}
    end

    def failed_ids(results)
      results.reject { |check| check.fetch("passed") }.map { |check| check.fetch("id") }
    end

    def evaluate(check)
      kind = check.fetch("kind")
      return @baseline.fetch(kind) unless kind == "metric"

      @runs.all? do |run|
        metrics = run.fetch("metrics")
        metric = check.fetch("metric")
        next false unless run.fetch("metrics_valid") && metrics.key?(metric)
        actual = metrics.fetch(metric)
        expected = check.fetch("value")
        case check.fetch("op")
        when "eq" then actual == expected
        when "gte" then actual.is_a?(Numeric) && actual >= expected
        when "lte" then actual.is_a?(Numeric) && actual <= expected
        end
      end
    end
  end
end
