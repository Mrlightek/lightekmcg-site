# frozen_string_literal: true

require "minitest/autorun"
require "tmpdir"
require "open3"
require "rbconfig"
require_relative "../../app/services/ai_coder/local_stream_service"
require_relative "../../app/services/ai_coder/syntax_checker"
require_relative "../../app/services/ai_coder/rules"
require_relative "../../app/services/ai_coder/native_model"
require_relative "../../app/services/nevaeh_os/coding_assistant"

class NevaehNativeEngineeringTest < Minitest::Test
  def test_native_computes_without_model_server
    result = call("gcd 48 18")
    assert_match(/GCD of 48 and 18: 6/, result.fetch("text"))
    assert_equal "lightek-native", result.dig("metadata", "model")
    assert_equal true, result.dig("metadata", "engineering", "attempts", 0, "validation_passed")
    assert_empty result.fetch("files")
    assert_match(/192\.168\.1\.0\/24\. Usable hosts: 254/, call("subnet 192.168.1.42/24 hosts 100").fetch("text"))
    assert_raises(ArgumentError) { call("execute arbitrary Ruby") }
    assert_raises(ArgumentError) { call("subnet 999.0.0.1/24 hosts 100") }
  end

  def test_fixed_native_artifact_is_complete_but_runtime_receipt_requires_execution
    result = call("build gcd")
    file = result.fetch("files").sole if result.fetch("files").respond_to?(:sole)
    file ||= result.fetch("files").fetch(0)
    assert_equal "gcd.rb", file.fetch("filename")
    candidate = result.dig("metadata", "engineering", "candidates", 0)
    assert_equal Digest::SHA256.hexdigest(file.fetch("code")), candidate.fetch("sha256")
    assert_equal false, candidate.dig("isolated_verification", "tests_passed")
    assert_equal false, candidate.fetch("auto_merged")
    # This is a fixed repository-owned source constant, not user-supplied code.
    assert_equal AiCoder::NativeModel::GCD_SOURCE, file.fetch("code")
    stdout, stderr, status = Open3.capture3(RbConfig.ruby, "-", stdin_data: AiCoder::NativeModel::GCD_SOURCE)
    assert status.success?, stderr
    assert_match(/self-checks passed/, stdout)
    run = AiCoder::Engineering.execution(filename: "gcd.rb", source: file.fetch("code"),
      result: { "exit_code" => status.exitstatus, "duration_ms" => 0 })
    assert_equal 0, run.fetch("exit_code")
    assert_equal "retained_success", run.fetch("lti_status")
    assert_equal false, run.dig("isolated_verification", "security_check_passed")
    assert_equal "not_requested", run.fetch("approval")
  end

  def test_validation_failure_produces_lrsi_improvement_opportunity
    engine = AiCoder::Engineering.new
    engine.validate(content: "invalid source", files: [], findings: [ "invalid syntax" ], attempt: 0)
    receipt = engine.receipt([])
    assert_equal "recorded_failure", receipt.dig("attempts", 0, "lti_status")
    assert_equal [ "improve_validation_and_avoid_repeats" ], receipt.dig("attempts", 0, "lrsi_opportunities")
  end

  private

  def call(prompt)
    rules = AiCoder::Rules.new(path: File.expand_path("../../config/ai_coder_rules.yml", __dir__))
    NevaehOs::CodingAssistant.call(prompt: prompt, client: AiCoder::NativeModel.new, rules: rules)
  end
end
