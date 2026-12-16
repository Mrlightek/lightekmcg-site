# frozen_string_literal: true

require "test_helper"
require "minitest/mock"
require_relative "../support/authenticated_integration_session"

class NevaehBrainTest < ActionDispatch::IntegrationTest
  include AuthenticatedIntegrationSession

  setup do
    @password = "synthetic-brain-review-password"
    @actor = User.create!(role: "super_admin", first_name: "Synthetic", last_name: "Brain",
      email_address: "brain-#{SecureRandom.hex(8)}@example.test", password: @password)
    @site = DymondSite::Site.create!(tenant: @actor, name: "Brain review",
      host: "brain-#{SecureRandom.hex(6)}.example.test")
    host! @site.host
  end

  test "brain profile requires an authenticated session and cannot be overwritten by inputs" do
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.profile", payload: {} }, as: :json
    refute response.successful?
    sign_in_with_password(self, @actor, password: @password)
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.profile", payload: {} }, as: :json
    assert_response :ok
    assert_equal "Allah", response.parsed_body.dig("result", "ultimate_origin")
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.experience", payload: {} }, as: :json
    assert_response :ok
    assert_equal "nevaeh_os_actions", response.parsed_body.dig("result", "source")
    assert_empty response.parsed_body.dig("result", "episodes")
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.profile", payload: { ultimate_origin: "changed" } }, as: :json
    assert_response :unprocessable_entity
  end

  test "cross domain projection has no payment or action side effects" do
    sign_in_with_password(self, @actor, password: @password)
    payload = {
      starting_cash: "1000", other_monthly_income: "500", other_monthly_expenses: "100",
      monthly_ad_spend: "100", monthly_ad_revenue: "400", monthly_cloud_cost: "50",
      cpu_utilization: "0.5", memory_utilization: "0.6", growth_factor: "1.5",
      optimization_headroom_pct: "20", voltage_v: "12", current_a: "5",
      active_hours_per_day: "10", battery_wh: "1000", electricity_usd_kwh: "0.20",
      gross_margin_rate: "0.5", months: 3
    }
    assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
      post "/api/nevaeh/execute", params: { capability: "money.brain.operating_plan", payload: payload }, as: :json
      assert_response :ok
      result = response.parsed_body.fetch("result")
      assert_equal "2339.2", result.dig("finance", "ending_cash")
      assert_equal false, result.fetch("funds_moved")
      assert_equal false, result.fetch("verified_revenue")
    end
    post "/api/nevaeh/execute", params: { capability: "money.brain.operating_plan", payload: payload.merge(approve_payout: true) }, as: :json
    assert_response :unprocessable_entity
  end
end
