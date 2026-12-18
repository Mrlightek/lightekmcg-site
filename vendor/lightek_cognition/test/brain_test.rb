# frozen_string_literal: true

require "minitest/autorun"
# Mirror the host's existing model and ensure the imported packages do not
# reopen it as a module or replace the existing financial namespace.
class Nevaeh
end
class Lightek
end
require_relative "../lib/brain"

class LightekCognitionBrainTest < Minitest::Test
  Brain = LightekCognition::Brain

  def self.scenario
    {
      "starting_cash" => "1000", "other_monthly_income" => "500", "other_monthly_expenses" => "100",
      "monthly_ad_spend" => "100", "monthly_ad_revenue" => "400", "monthly_cloud_cost" => "50",
      "cpu_utilization" => "0.5", "memory_utilization" => "0.6", "growth_factor" => "1.5",
      "optimization_headroom_pct" => "20", "voltage_v" => "12", "current_a" => "5",
      "active_hours_per_day" => "10", "battery_wh" => "1000", "electricity_usd_kwh" => "0.20",
      "gross_margin_rate" => "0.5", "months" => 3
    }
  end

  def test_immutable_foundational_orientation
    profile = Brain.profile
    assert_kind_of Class, ::Nevaeh
    assert_kind_of Class, ::Lightek
    refute ::Nevaeh.const_defined?(:LFI, false)
    assert_equal "Nevaeh", profile[:name]
    assert_equal "Islam", profile[:religion]
    assert_equal "Allah", profile[:ultimate_origin]
    assert_equal "foundational_faith", profile[:belief_status]
    assert_raises(FrozenError) { profile[:ultimate_origin] = "changed" }
    assert_raises(FrozenError) { profile[:decision_values].first.replace("changed") }
  end

  def test_immutable_versioned_human_centered_design_standard
    standard = Brain.profile.fetch(:design_standard)
    assert_equal "Human freedom by design", standard.fetch(:name)
    assert_equal 1, standard.fetch(:revision)
    assert_includes standard.fetch(:engineering_policy), "intelligence engines"
    assert_includes standard.fetch(:authority_policy), "approval boundaries"
    assert_equal "all Lightek products and intelligence engines", standard.fetch(:scope)
    assert_raises(FrozenError) { standard[:revision] = 2 }
    assert_raises(FrozenError) { standard.fetch(:principle).replace("changed") }
    assert_equal 1, Brain.profile.fetch(:revision)
  end

  def test_four_domains_compose_actual_calculations
    result = Brain.operating_plan(self.class.scenario)
    assert_equal 0.72, result.dig(:capacity, :effective_peak_utilization_after_optimization)
    assert_equal 600.0, result.dig(:energy, :daily_energy_wh)
    assert_equal "3.6", result.dig(:energy, :monthly_electricity_cost_usd)
    assert_equal 100.0, result.dig(:advertising, :net_margin_contribution_usd)
    assert_equal "2339.2", result.dig(:finance, :ending_cash)
    assert_equal false, result[:funds_moved]
    assert_equal false, result[:verified_revenue]
    assert_equal false, result[:production_changes]
    assert_equal "read_only", result[:authorization]
  end

  def test_changed_input_changes_financial_result_and_never_mutates_identity
    result = Brain.operating_plan(self.class.scenario.merge("monthly_ad_revenue" => "0"))
    assert_equal "1739.2", result.dig(:finance, :ending_cash)
    assert_equal "Allah", Brain.profile[:ultimate_origin]
    assert_equal "fitrah", result.dig(:judgment, :foundational_orientation)
    assert_equal false, result.dig(:judgment, :action_authorized)
    assert_includes result.dig(:judgment, :recommendations).map { |item| item[:evidence] },
      "advertising.net_margin_contribution_usd"
  end

  def test_malformed_unbounded_and_privileged_inputs_are_rejected
    input = self.class.scenario
    [
      input.merge("months" => 25),
      input.merge("monthly_ad_revenue" => "NaN"),
      input.merge("gross_margin_rate" => "1.01"),
      input.merge("active_hours_per_day" => "25"),
      input.merge("monthly_ad_spend" => "-1"),
      input.merge("approve_payout" => true),
      input.merge("ultimate_origin" => "changed")
    ].each { |invalid| assert_raises(ArgumentError) { Brain.operating_plan(invalid) } }
  end
end
