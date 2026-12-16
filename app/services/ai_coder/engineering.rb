# frozen_string_literal: true

require "digest"
require "securerandom"
require "ipaddr"
require_relative "../../../vendor/lightek_cognition/modules/lightek_technology_intelligence/lib/lightek/lti/engine"
require_relative "../../../vendor/lightek_cognition/modules/lightek_recursive_self_improvement/lib/lightek/lrsi/engine"

module AiCoder
  # Account-scoped receipts live on CodingMessage, never in a shared model
  # or a production repository. No prompt can change the gate definitions.
  class Engineering
    def initialize
      @lti = LightekCognition::LTI::Engine.new
      @lrsi = LightekCognition::LRSI::Engine.new
      @attempts = []
    end

    def validate(content:, files:, findings:, attempt:)
      digest = Digest::SHA256.hexdigest(content)
      validation_passed = findings.empty?
      result = @lti.record_engineering_experiment(
        experiment_id: "coding-validation-#{attempt}", domain: :software_engineering,
        condition_key: digest, succeeded: validation_passed,
        summary: validation_passed ? "Parser and configured rules accepted the draft; execution unverified." : "Parser or rules rejected the draft.",
        reusable_solution_value: digest
      )
      opportunities = if validation_passed
        []
      else
        @lrsi.discover_improvements(objective_id: digest, weaknesses: [
          { dimension: :error_frequency, root_cause: "Parser or architecture rule validation failed" }
        ]).map { |opportunity| opportunity.fetch(:improvement_type).to_s }
      end
      @attempts << {
        "attempt" => attempt, "draft_sha256" => digest, "validation_passed" => validation_passed,
        "artifact_count" => files.length, "finding_count" => findings.length,
        "lti_status" => result.fetch(:status).to_s, "lrsi_opportunities" => opportunities
      }
    end

    def receipt(files)
      {
        "attempts" => @attempts,
        "candidates" => files.map do |file|
          candidate(file.fetch(:filename), file.fetch(:code), "Generated candidate; parser and rules checked; execution unverified")
        end,
        "approval" => "not_requested", "auto_merge" => false
      }
    end

    def self.execution(filename:, source:, result:)
      new.execution(filename: filename, source: source, result: result)
    end

    def execution(filename:, source:, result:)
      exit_code = result.fetch("exit_code")
      digest = Digest::SHA256.hexdigest(source)
      observed = @lti.record_engineering_experiment(
        experiment_id: "isolated-run", domain: :software_engineering, condition_key: digest,
        succeeded: exit_code == 0, summary: "Isolated snippet exit code #{exit_code}; independent tests and security review not established.",
        reusable_solution_value: digest
      )
      candidate(filename, source, "Observed snippet exit #{exit_code}; not a repository regression or security test").merge(
        "exit_code" => exit_code, "duration_ms" => result.fetch("duration_ms"),
        "lti_status" => observed.fetch(:status).to_s, "approval" => "not_requested"
      )
    end

    def candidate(filename, source, description)
      digest = Digest::SHA256.hexdigest(source)
      record = @lrsi.prepare_reviewable_patch(target_file: filename, description: description, diff_summary: "Candidate SHA-256 #{digest}",
        tests_passed: false, regression_tests_passed: false, security_check_passed: false, benchmark_improved: false)
      {
        "filename" => filename, "sha256" => digest, "lrsi_patch_id" => record.fetch(:patch_id),
        "isolated_verification" => record.fetch(:isolated_verification).transform_keys(&:to_s),
        "requires_review" => record.fetch(:requires_human_or_hq_review),
        "auto_merged" => record.fetch(:auto_merged_to_production)
      }
    end
  end
end
