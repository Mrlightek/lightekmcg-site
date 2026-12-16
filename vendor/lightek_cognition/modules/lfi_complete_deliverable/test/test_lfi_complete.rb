# frozen_string_literal: true

require "minitest/autorun"
require "bigdecimal"
require_relative "../bin/lfi_entrypoint"

class TestCompleteLightekFinancialIntelligence < Minitest::Test
  def setup
    @bank_ledger = []
    @stack = LightekFinancialIntelligence.build_stack(dymond_bank_hook: ->(tx) { @bank_ledger << tx })
    @core = @stack[:core]
    @suite = @stack[:suite]
  end

  def test_all_required_lfi_capabilities
    @core.register_account(account_id: "dm_chk", account_type: :checking, balance: "4000.00")
    @core.register_account(account_id: "dm_res", account_type: :reserve, balance: "1500.00")

    cf = @core.assess_cashflow_and_reserves(
      cash_balance: "1500.00",
      monthly_income: "5000.00",
      monthly_essential_expenses: "2500.00",
      high_apr_debt_balance: "2000.00",
      high_apr_rate: "0.22"
    )
    assert_equal BigDecimal("2500.00"), cf[:monthly_surplus]
    assert_equal BigDecimal("7500.00"), cf[:target_emergency_reserve]
    assert_equal BigDecimal("6000.00"), cf[:emergency_reserve_gap]

    fc = @suite.forecast_cashflow(monthly_income: "5000.00", monthly_expenses: "2500.00", starting_cash: "1500.00", months: 3)
    assert_equal BigDecimal("9000.00"), fc[:ending_cash]
    refute fc[:negative_cash_risk]

    liq = @suite.evaluate_liquidity_and_reserves(liquid_cash: "1500.00", monthly_essential_expenses: "2500.00", target_months: 3)
    refute liq[:reserve_adequate]
    assert_equal BigDecimal("6000.00"), liq[:reserve_shortfall]

    debt = @suite.analyze_debt_and_repayment(
      debts: [
        { name: "card_a", balance: "2000.00", apr: "0.22", min_payment: "100.00" },
        { name: "loan_b", balance: "1000.00", apr: "0.09", min_payment: "50.00" }
      ],
      extra_monthly_payment: "200.00",
      strategy: :avalanche
    )
    assert_equal ["card_a", "loan_b"], debt[:priority_order]
    assert debt[:estimated_payoff_months] > 0

    goal = @suite.plan_savings_goal(current_savings: "1500.00", target_amount: "3900.00", monthly_contribution: "400.00", annual_yield_rate: "0.00")
    assert_equal 6, goal[:estimated_months]
    assert goal[:non_guaranteed_projection]

    port = @suite.assess_portfolio_and_risk(
      holdings: [{ asset_class: :treasury_bill, value: "5000.00", volatility: "0.02" }],
      risk_tolerance: :conservative,
      emergency_reserve_met: true
    )
    assert port[:suitability_aligned]

    inf = @suite.project_purchasing_power(nominal_amount: "10000.00", annual_inflation_rate: "0.03", years: 5, nominal_growth_rate: "0.05")
    assert inf[:projected_nominal_value] > inf[:inflation_adjusted_purchasing_power]

    opps = @suite.discover_financial_opportunities(
      monthly_surplus: "2500.00",
      idle_cash: "1000.00",
      emergency_shortfall: "6000.00",
      high_apr_balance: "2000.00",
      high_apr_rate: "0.22"
    )
    assert_equal 3, opps[:opportunity_count]

    hh = @suite.evaluate_segment_profile(segment: :household, entity_id: "hh_1", monthly_inflow: "6000.00", monthly_outflow: "3500.00", liquid_reserves: "14000.00")
    biz = @suite.evaluate_segment_profile(segment: :business, entity_id: "biz_1", monthly_inflow: "25000.00", monthly_outflow: "18000.00", liquid_reserves: "36000.00")
    assert_equal :household, hh[:segment]
    assert_equal :business, biz[:segment]

    assert_raises(SecurityError) do
      @suite.record_reusable_knowledge(topic: "reserves", condition: "variable_income", insight: "Hold 4m", verified_evidence: false)
    end
    know = @suite.record_reusable_knowledge(topic: "reserves", condition: "variable_income", insight: "Hold 4m", verified_evidence: true)
    assert know[:verified_evidence]

    out = @suite.measure_customer_outcome(
      customer_id: "cust_1",
      baseline_net_worth: "10000.00",
      current_net_worth: "12500.00",
      baseline_reserve_months: "1.0",
      current_reserve_months: "2.5"
    )
    assert out[:measurable_improvement]

    tx = @core.post_double_entry_transfer(idempotency_key: "dm_1", from_account: "dm_chk", to_account: "dm_res", amount: "500.00")
    assert_equal :posted, tx[:status]
    assert_equal 1, @bank_ledger.length
    assert @core.reconcile_ledger[:balanced]
  end
end
