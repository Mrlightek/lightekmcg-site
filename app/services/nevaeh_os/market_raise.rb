# frozen_string_literal: true

require "bigdecimal"
require "json"

module NevaehOs
  module MarketRaise
    BASKET_SHARES_PER_LIGHTEK_SHARE = 10
    PAYOUT_DIVISOR = 10
    EXAMPLE = '/market raise {"new_lightek_shares":1,"entry_price":2.50,"exit_price":3.00}'
    FIELDS = %w[new_lightek_shares entry_price exit_price sold_shares sale_fees lightek_profit_for_payout broker_profit_cash_received].freeze
    module_function

    def reply(payload)
      return { "status" => "ready", "text" => EXAMPLE } unless payload

      inputs = JSON.parse(payload, decimal_class: BigDecimal)
      unless (inputs.keys - FIELDS).empty?
        raise ArgumentError, "Enter the raise and sale fields shown in /market raise."
      end

      lightek_shares = shares(inputs.fetch("new_lightek_shares", 1), "new Lightek shares")
      quantity = lightek_shares * BASKET_SHARES_PER_LIGHTEK_SHARE
      entry = amount(inputs["entry_price"], "underlying entry price")
      issue_price = entry * BASKET_SHARES_PER_LIGHTEK_SHARE
      principal = issue_price * lightek_shares
      plan = {
        "simulation" => true, "new_lightek_shares" => lightek_shares,
        "underlying_shares_per_lightek_share" => BASKET_SHARES_PER_LIGHTEK_SHARE,
        "underlying_shares" => quantity, "issue_price" => dollars(issue_price),
        "modeled_capital_raised" => dollars(principal)
      }
      if %w[exit_price sold_shares sale_fees broker_profit_cash_received].any? { |field| inputs.key?(field) }
        plan["sale_scenario"], trading_payout = calculate_sale(inputs, entry:, quantity:, lightek_shares:, principal:)
      end
      top_up = amount(inputs.fetch("lightek_profit_for_payout", 0), "Lightek profit designated for payout", zero: true)
      operating_per_share = (top_up / lightek_shares).floor(2)
      plan["payout"] = {
        "trading_payout_per_lightek_share" => dollars(trading_payout || 0),
        "operating_payout_per_lightek_share" => dollars(operating_per_share),
        "total_modeled_payout_per_lightek_share" => dollars((trading_payout || 0) + operating_per_share),
        "undistributed_operating_cash" => dollars(top_up - operating_per_share * lightek_shares)
      }
      { "status" => "ready", "text" => describe(plan), "capital_raise_model" => plan }
    rescue JSON::ParserError, ArgumentError => error
      message = error.is_a?(JSON::ParserError) ? "Enter a JSON object, for example #{EXAMPLE}" : error.message
      { "status" => "needs_clarification", "text" => message }
    end

    def calculate_sale(inputs, entry:, quantity:, lightek_shares:, principal:)
      sold = shares(inputs.fetch("sold_shares", quantity), "underlying shares sold", max: quantity)
      exit_price = amount(inputs["exit_price"], "underlying exit price", zero: true)
      fees = amount(inputs.fetch("sale_fees", 0), "sale fees", zero: true)
      proceeds = sold * exit_price - fees
      realized_gain = proceeds - sold * entry
      net_gain_per_underlying_share = realized_gain / quantity
      after_reserve = [ proceeds - principal, 0 ].max
      profit_pool = [ [ realized_gain, after_reserve ].min, 0 ].max
      scheduled_per_share = [ net_gain_per_underlying_share / PAYOUT_DIVISOR, 0 ].max
      trading_payout = [ scheduled_per_share, profit_pool / lightek_shares ].min.floor(2)
      details = {
        "sold_underlying_shares" => sold, "unsold_underlying_shares" => quantity - sold,
        "net_sale_proceeds" => dollars(proceeds), "realized_trading_gain_or_loss" => dollars(realized_gain),
        "average_realized_gain_per_underlying_share_in_basket" => dollars(net_gain_per_underlying_share),
        "original_stake_cash_shortfall" => dollars([ principal - [ proceeds, 0 ].max, 0 ].max),
        "trading_profit_after_modeled_payout" => dollars(profit_pool - trading_payout * lightek_shares)
      }
      if inputs.key?("broker_profit_cash_received")
        cash_received = amount(inputs.fetch("broker_profit_cash_received"), "brokerage profit cash received", zero: true)
        if cash_received > profit_pool
          raise ArgumentError, "Returned profit cannot exceed modeled trading cash after the original stake is covered."
        end

        details["broker_profit_cash_received"] = dollars(cash_received)
        details["trading_payout_per_lightek_share_covered_by_returned_cash"] =
          dollars([ trading_payout, cash_received / lightek_shares ].min.floor(2))
      end
      [ details, trading_payout ]
    end

    def shares(value, label, max: 1_000_000)
      return value if value.is_a?(Integer) && value.between?(1, max)

      raise ArgumentError, "Enter a whole number from 1 to #{max} for #{label}."
    end

    def amount(value, label, zero: false)
      decimal = case value
      when BigDecimal then value
      when Integer then BigDecimal(value)
      when String
        BigDecimal(value) if value.match?(/\A\d{1,9}(?:\.\d{1,4})?\z/)
      end
      if decimal&.finite? && decimal < 1_000_000_000 && decimal.round(4) == decimal &&
          (zero ? decimal >= 0 : decimal.positive?)
        return decimal
      end

      raise ArgumentError, "Enter a #{zero ? 'nonnegative' : 'positive'} USD amount for #{label}."
    end

    def dollars(value)
      format("%.4f", value).sub(/(\.\d{2})00\z/, '\\1')
    end

    def describe(plan)
      lines = [
        "Paper model · $#{plan['issue_price']} per new Lightek share funds #{BASKET_SHARES_PER_LIGHTEK_SHARE} underlying shares.",
        "Modeled capital raised is $#{plan['modeled_capital_raised']} for #{plan['underlying_shares']} underlying shares."
      ]
      if (sale = plan["sale_scenario"])
        lines << "The modeled basket realized $#{sale['realized_trading_gain_or_loss']} · $#{sale['average_realized_gain_per_underlying_share_in_basket']} per underlying share averaged across the full basket."
        if sale.key?("broker_profit_cash_received")
          lines << "Returned brokerage cash covers $#{sale['trading_payout_per_lightek_share_covered_by_returned_cash']} of the trading payout per Lightek share."
        end
      end
      payout = plan.fetch("payout")
      lines << "Modeled payout per Lightek share · $#{payout['trading_payout_per_lightek_share']} from trading · $#{payout['operating_payout_per_lightek_share']} from designated Lightek profit."
      lines.join("\n")
    end
  end
end
