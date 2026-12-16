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

  test "dashboard conversations use actual native engines with Ollama disabled" do
    previous = ENV["LLM_ENABLED"]
    sign_in_with_password(self, @actor, password: @password)
    ENV["LLM_ENABLED"] = "false"
    Llm::Client.stub(:chat, ->(*) { flunk "Native brain must never call Ollama" }) do
      assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
        catalog = ask_brain("Nevaeh, identify your available intelligence systems, explain what each contributes to your reasoning, and assess your readiness to complete LTI Mission 001. Distinguish capabilities you can actually execute from capabilities you only have knowledge of.")
        assert_equal "native", catalog.fetch("provider")
        assert_includes catalog.fetch("text"), "Mission 001 is not complete"
        assert_equal "inventory_only", catalog.fetch("brain_result").find { |row| row["system"] == "Nerd Gang" }.fetch("status")
        short_catalog = ask_brain("Nevaeh, identify your available intelligence systems and assess your readiness for LTI Mission 001.")
        assert_equal "native", short_catalog.fetch("provider")
        assert_equal catalog.fetch("brain_result"), short_catalog.fetch("brain_result")
        assert_includes short_catalog.fetch("text"), "Mission 001 is not complete"
        assert_equal catalog.fetch("brain_result"), ask_brain("List your available intelligence systems").fetch("brain_result")
        assert_equal catalog.fetch("brain_result"), ask_brain("/brain catalog").fetch("brain_result")
        assert_nil NevaehOs::BrainConversation.recognize("Identify your available intelligence systems, then deploy the repository")
        assert_equal "Allah", ask_brain("/brain profile").dig("brain_result", "ultimate_origin")
        assert_equal 6, ask_brain("Calculate GCD of 48 and 18").dig("brain_result", "gcd")
        power = ask_brain('/brain lsi {"voltage_v":12,"current_a":5,"active_hours_per_day":10,"battery_wh":1000}')
        assert_equal 600.0, power.dig("brain_result", "daily_energy_wh")
        ad = ask_brain('/brain lmi {"spend_usd":"100","gross_revenue_usd":"400","gross_margin_rate":"0.5"}')
        assert_equal 100.0, ad.dig("brain_result", "net_margin_contribution_usd")
        cash = ask_brain('/brain lfi {"monthly_income":"500","monthly_expenses":"100","starting_cash":"1000","months":3}')
        assert_equal "2200.0", cash.dig("brain_result", "ending_cash")
        evaluated = ask_brain("Benchmark GCD of 1071 and 462").fetch("brain_result")
        assert_equal "evaluated", evaluated.fetch("status")
        assert_equal 21, evaluated.dig("trial", "gcd")
        assert evaluated.fetch("held_out").all? { |row| row.fetch("verified") }
        assert evaluated.fetch("iteration_counts_improved")
        assert_not evaluated.fetch("approved")
        assert_not evaluated.fetch("retained")
        assert_not evaluated.fetch("mission_001_completed")
        assert_empty ask_brain("/brain experience").dig("brain_result", "episodes")
        assert_equal "inventory_only", ask_brain("/brain nerd-gang").dig("brain_result", "status")
        assert_equal "needs_input", ask_brain('/brain lrsi {"a":1,"b":1,"hq_approved":true}').fetch("status")
        assert_equal "needs_input", ask_brain('/brain lti {"a":0,"b":1}').fetch("status")
        assert_equal "needs_input", ask_brain("/brain lti {not json}").fetch("status")
      end
      ENV["LLM_ENABLED"] = "true"
      assert_equal "native", ask_brain("Calculate GCD of 270 and 192").fetch("provider")
    end
  ensure
    ENV["LLM_ENABLED"] = previous
  end

  test "native language selects calculation domains and asks for missing inputs instead of inventing values" do
    previous = ENV["LLM_ENABLED"]
    sign_in_with_password(self, @actor, password: @password)
    ENV["LLM_ENABLED"] = "false"
    Llm::Client.stub(:chat, ->(*) { flunk "Native brain must never call Ollama" }) do
      assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
        assert_nil NevaehOs::BrainConversation.recognize("Build a website about cash flow")
        assert_nil NevaehOs::BrainConversation.recognize("Do not calculate power draw")
        request = "Nevaeh, analyze Lightek's operating expenses, infrastructure utilization and advertising performance. Determine how we can improve profitability without purchasing unnecessary hardware."
        missing = ask_brain(request)
        assert_equal "native", missing.fetch("provider")
        assert_equal "needs_input", missing.fetch("status")
        assert_equal %w[LTI LSI LMI LFI], missing.dig("brain_result", "systems")
        assert_equal false, missing.dig("brain_result", "live_data_connected")
        assert_equal 17, missing.dig("brain_result", "missing_inputs").size
        assert_empty missing.dig("brain_result", "accepted_inputs")

        power = ask_brain("Calculate power draw and battery requirements: voltage 12 volts, current draw 5 amps, active time 10 hours per day, battery capacity 1000 Wh.")
        assert_equal 600.0, power.dig("brain_result", "daily_energy_wh")
        assert_includes power.fetch("text"), "LSI estimates"
        ad = ask_brain("Analyze advertising economics: ad spend $100, gross revenue $400, gross margin 50%.")
        assert_equal 100.0, ad.dig("brain_result", "net_margin_contribution_usd")
        assert_includes ad.fetch("text"), "not verified revenue"
        cash = ask_brain("Forecast cash flow over 3 months: starting cash $1,000, monthly income $500, monthly expenses $100.")
        assert_equal "2200.0", cash.dig("brain_result", "ending_cash")
        assert_includes cash.fetch("text"), "$2200.00"

        incomplete = ask_brain("Calculate power draw: voltage 12 volts, current draw 5 amps, active time 10 hours per day, battery capacity 1 kWh.")
        assert_equal "needs_input", incomplete.fetch("status")
        assert_equal ["battery_wh"], incomplete.dig("brain_result", "missing_inputs").map { |item| item.fetch("field") }
        ambiguous = ask_brain("Forecast cash flow over 3 months: starting cash $1000, monthly income $500, monthly income $600, monthly expenses $100.")
        assert_equal "needs_input", ambiguous.fetch("status")
        assert_includes ambiguous.fetch("text"), "Conflicting values"
        negative = ask_brain("Forecast cash flow over 3 months: starting cash -$1000, monthly income $500, monthly expenses $100.")
        assert_equal "needs_input", negative.fetch("status")
        assert_equal ["starting_cash"], negative.dig("brain_result", "missing_inputs").map { |item| item.fetch("field") }

        scenario = "Prepare an operating plan for 3 months: starting cash $1000, other monthly income $500, other monthly expenses $100, " \
          "monthly ad spend $100, monthly gross ad revenue $400, monthly cloud cost $50, CPU utilization 50%, memory utilization 60%, " \
          "growth factor 1.5x, optimization headroom 20%, voltage 12 volts, current draw 5 amps, active time 10 hours per day, " \
          "battery capacity 1000 Wh, electricity rate $0.20 per kWh, gross margin 50%."
        plan = ask_brain(scenario)
        assert_equal "native", plan.fetch("provider")
        assert_equal "2339.2", plan.dig("brain_result", "finance", "ending_cash")
        assert_equal "read_only", plan.dig("brain_result", "authorization")
        assert_equal false, plan.dig("brain_result", "funds_moved")
        assert_equal false, plan.dig("brain_result", "production_changes")
        assert_includes plan.fetch("text"), "$2339.20"
        assert_includes plan.fetch("text"), "LTI, LSI, LMI and LFI"

        changed = ask_brain(scenario.sub("starting cash $1000", "starting cash $2000"))
        assert_equal "3339.2", changed.dig("brain_result", "finance", "ending_cash")
      end
    end
  ensure
    ENV["LLM_ENABLED"] = previous
  end

  test "brain chat cannot query a private LI client from another owner" do
    sign_in_with_password(self, @actor, password: @password)
    foreign = User.create!(role: "super_admin", first_name: "Other", last_name: "Owner",
      email_address: "foreign-#{SecureRandom.hex(8)}@example.test", password: @password)
    client_key = SecureRandom.uuid
    # Only the ownership query is reached; no private material is opened.
    NevaehKnowledge::Client.create!(user_id: foreign.id, client_key: client_key,
      network_key: SecureRandom.uuid, central_public_key: "unused", private_box: {})
    problem = { "goal" => {"concept" => "area"}, "givens" => [
      {"concept" => "width", "value" => "2"}, {"concept" => "length", "value" => "3"}] }
    post "/dashboard/nevaeh/ask", params: {q: "/brain li #{JSON.generate(client_key: client_key, problem: problem)}",
      request_key: SecureRandom.uuid, mode: "converse", page_context: {path: "/dashboard"}}, as: :json
    assert_response :not_found
  end

  private

  def ask_brain(prompt)
    post "/dashboard/nevaeh/ask", params: {q: prompt, request_key: SecureRandom.uuid,
      agent: "nevaeh", mode: "converse", page_context: {path: "/dashboard"}}, as: :json
    assert_response :ok
    response.parsed_body
  end

end
