# frozen_string_literal: true

require "test_helper"
require_relative "../support/ad_participation_fixture"
require_relative "../support/authenticated_integration_session"

class AdParticipationTest < ActionDispatch::IntegrationTest
  include AdParticipationFixture
  include AuthenticatedIntegrationSession

  test "captured revenue without a matching booked credit cannot fund rewards" do
    fixture = participation_fixture
    fixture.fetch(:deposit).update!(processor_ref: "different-synthetic-charge")
    assert_raises(REWARDS::Unavailable) { fund_participation(fixture) }
    uncredited = DymondBank::Account.create!(accountable: fixture.fetch(:source).accountable, account_type: "platform")
    fixture.fetch(:deposit).update!(processor_ref: fixture.fetch(:payment).charge_reference, account: uncredited)
    assert_raises(REWARDS::Unavailable) { fund_participation(fixture) }
    assert_equal 0, ADS::ParticipationPool.where(payment: fixture.fetch(:payment)).count
  end

  test "verified platform receipts fund a cumulative ceiling and preserve creator terms" do
    fixture = participation_fixture
    payout_rows = fixture.fetch(:payment).payouts.pluck(:id, :role, :amount_cents, :transfer_reference)
    pool = fund_participation(fixture)
    assert_equal pool.id, fund_participation(fixture).id
    assert_equal 140, pool.ceiling_cents
    assert_equal 700, payout_rows.sum { |row| row[2] }
    assert_equal 200, payout_rows.find { |row| row[1] == "producer" }[2]
    one = reserve_participation(fixture, pool, 80)
    assert_equal one.id, reserve_participation(fixture, pool, 80, request: one.request_key, evidence: one.eligibility_key).id
    assert_raises(REWARDS::Unavailable) { reserve_participation(fixture, pool, 81, request: one.request_key, evidence: one.eligibility_key) }
    assert_raises(REWARDS::Unavailable) { reserve_participation(fixture, pool, 1, evidence: one.eligibility_key) }
    assert_raises(REWARDS::Unavailable) { reserve_participation(fixture, pool, 61) }
    assert_raises(REWARDS::Unavailable) { REWARDS.settle!(one) }
    two = reserve_participation(fixture, pool, 60)
    REWARDS.accept!(actor: fixture.fetch(:customer), request_key: one.request_key)
    assert_equal one.id, REWARDS.settle!(one).id
    assert_equal one.settlement_id, REWARDS.settle!(one).settlement_id
    assert_raises(REWARDS::Unavailable) { reserve_participation(fixture, pool, 1) }
    REWARDS.accept!(actor: fixture.fetch(:customer), request_key: two.request_key)
    assert_equal "succeeded", REWARDS.settle!(two).settlement.status
    assert_equal 160, fixture.fetch(:source).reload.available_cents
    assert_equal 140, fixture.fetch(:destination).reload.available_cents
    assert_equal payout_rows, fixture.fetch(:payment).payouts.pluck(:id, :role, :amount_cents, :transfer_reference)
  end

  test "a held receipt or failed bank credit cannot post a partial settlement" do
    fixture = participation_fixture
    pool = fund_participation(fixture)
    reward = reserve_participation(fixture, pool, 40)
    REWARDS.accept!(actor: fixture.fetch(:customer), request_key: reward.request_key)
    fixture.fetch(:payment).update!(state: "held")
    assert_raises(REWARDS::Unavailable) { REWARDS.settle!(reward) }
    fixture.fetch(:payment).update!(state: "captured")
    credit = fixture.fetch(:destination)
    # A receipt write failing after debit and credit must roll back both.
    bank = DymondBank::Transaction
    rejected_receipt = -> { raise ActiveRecord::RecordInvalid.new(self) }
    bank.set_callback(:create, :before, rejected_receipt)
    begin
      assert_raises(ActiveRecord::RecordInvalid) { REWARDS.settle!(reward) }
    ensure
      bank.skip_callback(:create, :before, rejected_receipt)
    end
    assert_nil reward.reload.settlement_id
    assert_equal 300, fixture.fetch(:source).reload.available_cents
    assert_equal 0, credit.reload.available_cents
    assert_equal "succeeded", REWARDS.settle!(reward).settlement.status
  end

  test "customer consent and Nevaeh projection use authenticated application entry points" do
    fixture = participation_fixture
    pool = fund_participation(fixture)
    reward = reserve_participation(fixture, pool, 40)
    host! fixture.fetch(:site).host
    sign_in_with_password(self, participation_user("client"), password: PASSWORD)
    path = "/api/nevaeh/participation/rewards/#{reward.request_key}/accept"
    post path, params: { opt_in: true }, as: :json
    assert_response :not_found
    sign_in_with_password(self, fixture.fetch(:customer), password: PASSWORD)
    post path, params: { opt_in: false }, as: :json
    assert_response :unprocessable_entity
    post path, params: { opt_in: true }, as: :json
    assert_response :accepted
    assert reward.reload.accepted_at?
    payload = { current_progress: "20", target_objective: "30", avg_reward_per_unit: "0.50",
      max_units_per_period: 4, periods_remaining: 3, opt_out_categories: [ "tracking" ] }
    post "/api/nevaeh/execute", params: { capability: "money.participation.goal", payload: payload }, as: :json
    assert_response :ok
    result = response.parsed_body.fetch("result")
    assert_equal "6.0", result.fetch("achievable_participation_contribution")
    assert_equal "4.0", result.fetch("unmet_gap_after_participation_cap")
    assert_equal false, result.fetch("funded_reward")
    assert_equal 0, fixture.fetch(:destination).reload.available_cents
  end
end
