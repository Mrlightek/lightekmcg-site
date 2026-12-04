# frozen_string_literal: true

require_relative 'nevaeh_os_test'
require_relative '../../app/services/nevaeh_os/market_raise'

class NevaehMarketRaiseChecks < NevaehOsTest
  def self.runnable_methods = instance_methods(false).grep(/^test_/).map(&:to_s)

  def test_share_price_funds_ten_underlying_shares_and_pays_a_tenth_of_one_underlying_gain
    plan = ask(NevaehOs::MarketRaise::EXAMPLE).fetch('capital_raise_model')
    assert_equal '25.00', plan['issue_price']
    assert_equal 10, plan['underlying_shares']
    assert_equal '5.00', plan.dig('sale_scenario', 'realized_trading_gain_or_loss')
    assert_equal '0.50', plan.dig('sale_scenario', 'average_realized_gain_per_underlying_share_in_basket')
    assert_equal '0.05', plan.dig('payout', 'trading_payout_per_lightek_share')
    assert_equal '4.95', plan.dig('sale_scenario', 'trading_profit_after_modeled_payout')
  end

  def test_payout_from_operating_cash_is_separate_from_returned_trading_cash
    request = '/market raise {"new_lightek_shares":2,"entry_price":2.50,"exit_price":3,' \
      '"broker_profit_cash_received":0.08,"lightek_profit_for_payout":0.21}'
    plan = ask(request).fetch('capital_raise_model')
    assert_equal '50.00', plan['modeled_capital_raised']
    assert_equal '0.05', plan.dig('payout', 'trading_payout_per_lightek_share')
    assert_equal '0.04', plan.dig('sale_scenario', 'trading_payout_per_lightek_share_covered_by_returned_cash')
    assert_equal '0.10', plan.dig('payout', 'operating_payout_per_lightek_share')
    assert_equal '0.15', plan.dig('payout', 'total_modeled_payout_per_lightek_share')
    assert_equal '0.01', plan.dig('payout', 'undistributed_operating_cash')
    assert_equal 0, NevaehOsAction.count
  end

  def test_partial_cash_recovery_and_losses_do_not_fund_trading_payout
    example = NevaehOs::MarketRaise::EXAMPLE
    partial = ask(example.sub('"exit_price":3.00', '"exit_price":3.00,"sold_shares":5')).fetch('capital_raise_model')
    assert_equal '2.50', partial.dig('sale_scenario', 'realized_trading_gain_or_loss')
    assert_equal '10.00', partial.dig('sale_scenario', 'original_stake_cash_shortfall')
    assert_equal '0.00', partial.dig('payout', 'trading_payout_per_lightek_share')
    loss = ask(example.sub('"exit_price":3.00', '"exit_price":2.00')).fetch('capital_raise_model')
    assert_equal '0.00', loss.dig('payout', 'trading_payout_per_lightek_share')
  end

  private

  def ask(text)
    NevaehOs::Conversation.new(actor: @actor).ask(text: text, request_key: SecureRandom.uuid, mode: 'converse')
  end
end
