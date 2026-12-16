# frozen_string_literal: true

require "minitest/autorun"
require "bigdecimal"
require_relative "../lib/nevaeh/lfi/economic_participation"

class TestEconomicParticipationIntelligence < Minitest::Test
  def setup
    @alerts = []
    @bank_tx = []
    @epi = Nevaeh::LFI::EconomicParticipationIntelligence.new(
      cyber_hook: ->(a) { @alerts << a },
      dymond_bank_hook: ->(tx) { @bank_tx << tx; true }
    )
  end

  def test_advertising_revenue_and_configurable_allocation_preserves_obligations
    rev = @epi.evaluate_advertising_revenue(
      settled_payment: "1200.00",
      campaign_budget: "1500.00",
      eligible_impressions: 60_000,
      invalid_or_bot_impressions: 3_000,
      operating_costs: "150.00",
      contractual_obligations: "50.00"
    )
    assert_equal BigDecimal("20.0000"), rev[:effective_cpm]
    assert_equal BigDecimal("1000.00"), rev[:net_distributable_revenue]

    alloc = @epi.allocate_revenue(
      net_distributable_revenue: rev[:net_distributable_revenue],
      creator_agreement_amount: "450.00",
      other_beneficiaries_amount: "100.00"
    )
    assert_equal BigDecimal("450.00"), alloc[:creator_allocation]
    assert_equal BigDecimal("100.00"), alloc[:other_beneficiaries_allocation]
    assert alloc[:invariant_no_over_distribution]
  end

  def test_blocks_coercive_ads_bots_duplicate_impressions_and_unauthorized_rewards
    assert_raises(SecurityError) do
      @epi.issue_voluntary_reward(
        idempotency_key: "r_coerced",
        user_id: "u1",
        program_type: :opt_in_rewarded_ad,
        reward_amount: "1.00",
        available_user_pool: "100.00",
        user_opted_in: true,
        requires_ad_for_banking_access: true
      )
    end

    assert_raises(SecurityError) do
      @epi.issue_voluntary_reward(
        idempotency_key: "r_bot",
        user_id: "u1",
        program_type: :opt_in_rewarded_ad,
        reward_amount: "1.00",
        available_user_pool: "100.00",
        user_opted_in: true,
        impression_id: "imp_bot_1",
        is_bot: true
      )
    end
    refute_empty @alerts

    ok = @epi.issue_voluntary_reward(
      idempotency_key: "r_ok_1",
      user_id: "u1",
      program_type: :merchant_cashback,
      reward_amount: "5.00",
      available_user_pool: "100.00",
      user_opted_in: true,
      impression_id: "imp_unique_1",
      settled: true
    )
    assert_equal :recorded, ok[:status]

    assert_raises(SecurityError) do
      @epi.issue_voluntary_reward(
        idempotency_key: "r_ok_2",
        user_id: "u1",
        program_type: :merchant_cashback,
        reward_amount: "5.00",
        available_user_pool: "100.00",
        user_opted_in: true,
        impression_id: "imp_unique_1"
      )
    end
  end

  def test_objective_calculator_reward_allocation_forecasting_and_double_entry_settlement
    gap = @epi.calculate_objective_participation_gap(
      current_progress: "20.00",
      target_objective: "120.00",
      avg_reward_per_unit: "2.00",
      max_units_per_period: 10,
      periods_remaining: 4,
      opt_out_categories: ["referral_commission"]
    )
    assert_equal BigDecimal("100.00"), gap[:remaining_objective_gap]
    assert_equal BigDecimal("80.00"), gap[:achievable_participation_contribution]
    assert_equal 40, gap[:estimated_eligible_units_needed]
    assert_equal BigDecimal("20.00"), gap[:unmet_gap_after_participation_cap]

    assert_raises(SecurityError) do
      @epi.allocate_customer_reward(reward_amount: "10.00", target_bucket: :emergency_reserve, customer_authorized: false)
    end
    alloc = @epi.allocate_customer_reward(reward_amount: "10.00", target_bucket: :emergency_reserve, customer_authorized: true)
    assert_equal :authorized_allocation, alloc[:status]

    s1 = @epi.settle_double_entry(
      idempotency_key: "settle_1",
      debit_account: "lfi:settled_user_pool",
      credit_account: "dymond_bank:user_reserve",
      amount: "25.00",
      available_settled_pool: "100.00"
    )
    assert_equal :settled, s1[:status]
    assert_equal 1, @bank_tx.length

    s1_dup = @epi.settle_double_entry(
      idempotency_key: "settle_1",
      debit_account: "lfi:settled_user_pool",
      credit_account: "dymond_bank:user_reserve",
      amount: "25.00",
      available_settled_pool: "100.00"
    )
    assert_equal :duplicate_settlement_prevented, s1_dup[:status]
    assert @epi.reconcile_settlements[:balanced]

    prog = @epi.record_privacy_preserving_program_outcome(
      program_name: "verified_cashback_essentials",
      cohort_size: 500,
      avg_net_benefit_per_participant: "18.50",
      fraud_rate: "0.005",
      independent_evidence_verified: true
    )
    assert prog[:beneficial_to_participants]
    refute prog[:contains_pii_or_customer_records]

    rep = @epi.transparent_reporting(
      earned_rewards: "50.00",
      pending_rewards: "15.00",
      settled_funds: "35.00",
      hypothetical_investment_growth: "12.40",
      actual_realized_returns: "1.25"
    )
    assert_equal BigDecimal("35.00"), rep[:settled_funds]
    assert_equal BigDecimal("12.40"), rep[:hypothetical_investment_growth]
    assert_equal BigDecimal("1.25"), rep[:actual_realized_returns]
  end
end

class TestAccountingRegression < Minitest::Test
  EPI = Nevaeh::LFI::EconomicParticipationIntelligence
  def reward(epi, key, amount, pool = '100.00')
    epi.issue_voluntary_reward(idempotency_key: key, user_id: 'u', program_type: :merchant_cashback,
      reward_amount: amount, available_user_pool: pool, user_opted_in: true, impression_id: key)
  end
  def settle(epi, key, amount)
    epi.settle_double_entry(idempotency_key: key, debit_account: 'pool', credit_account: 'user', amount: amount, available_settled_pool: '100')
  end
  def test_pool_and_retry
    state = {}; epi = EPI.new(accounting_state: state)
    assert_equal :recorded, reward(epi, 'a', '80')[:status]
    epi = EPI.new(accounting_state: state)
    assert_equal :duplicate_reward_prevented, reward(epi, 'a', '80')[:status]
    assert_raises(SecurityError) { reward(epi, 'a', '81') }
    assert_raises(SecurityError) { reward(epi, 'b', '80') }
    assert_equal :recorded, reward(epi, 'b', '20')[:status]
    assert_raises(SecurityError) { reward(epi, 'c', '0.01') }
    assert_raises(ArgumentError) { reward(epi, 'd', '0.001') }
  end
  def test_bank_failure_and_retry
    state = {}; calls = []; bank = ->(entry) { calls << entry; raise IOError if calls.size == 1; true }
    epi = EPI.new(accounting_state: state, dymond_bank_hook: bank)
    assert_raises(IOError) { settle(epi, 'a', '80') }
    assert_empty epi.ledger_entries
    assert_raises(SecurityError) { settle(epi, 'b', '80') }
    epi = EPI.new(accounting_state: state, dymond_bank_hook: bank)
    assert_equal :settled, settle(epi, 'a', '80')[:status]
    assert_equal calls.first, calls.last
    assert_equal :duplicate_settlement_prevented, settle(epi, 'a', '80')[:status]
    assert_equal 2, calls.size
    assert_raises(SecurityError) { settle(epi, 'a', '81') }
    assert_equal :settled, settle(epi, 'b', '20')[:status]
    assert epi.reconcile_settlements[:balanced]
  end
  def test_no_confirmation
    epi = EPI.new(dymond_bank_hook: ->(_) { false })
    assert_equal :pending_confirmation, settle(epi, 'a', '10')[:status]
    assert_empty epi.ledger_entries
    assert_raises(SecurityError) { settle(EPI.new, 'a', '10') }
  end
  def test_goal_and_rounding
    epi = EPI.new
    result = epi.calculate_objective_participation_gap(current_progress: '8', target_objective: '10', avg_reward_per_unit: '0.01', max_units_per_period: 300, periods_remaining: 1)
    assert_equal 200, result[:estimated_eligible_units_needed]
    result = epi.calculate_objective_participation_gap(current_progress: '0', target_objective: '1', avg_reward_per_unit: '0.006', max_units_per_period: 1, periods_remaining: 1)
    assert_equal 1, result[:estimated_eligible_units_needed]
    assert epi.allocate_revenue(net_distributable_revenue: '0.01', shares: {creator_share: '0.5', participating_user_share: '0.5', lightek_operating_share: '0', other_beneficiaries_share: '0'})[:invariant_no_over_distribution]
  end
  def test_concurrent_pool
    epi = EPI.new
    results = 10.times.map { |i| Thread.new { begin; reward(epi, i.to_s, '20'); true; rescue SecurityError; false; end } }.map(&:value)
    assert_equal 5, results.count(true)
  end
end
