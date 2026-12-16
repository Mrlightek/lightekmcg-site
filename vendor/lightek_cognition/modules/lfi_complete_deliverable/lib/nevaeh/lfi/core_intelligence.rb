# frozen_string_literal: true

require "bigdecimal"
require "bigdecimal/util"
require "json"
require "digest"
require "securerandom"

module LightekCognition
  module LFI
    module DecimalMath
      module_function

      def bd(val, label: "amount")
        raise ArgumentError, "Missing or nil #{label}" if val.nil?
        raise ArgumentError, "Boolean is not a valid #{label}" if val.is_a?(TrueClass) || val.is_a?(FalseClass)

        case val
        when BigDecimal
          raise ArgumentError, "Non-finite #{label}" if val.nan? || val.infinite?
          val
        when Integer
          BigDecimal(val)
        when Float, Rational
          raise ArgumentError, "Non-finite #{label}" if val.respond_to?(:finite?) && !val.finite?
          BigDecimal(val.to_s)
        when String
          s = val.strip
          raise ArgumentError, "Blank string is not a valid #{label}" if s.empty?
          BigDecimal(s)
        else
          raise ArgumentError, "Unsupported #{label} type: #{val.class}"
        end
      end

      def round_money(val, scale: 2)
        bd(val).round(scale, BigDecimal::ROUND_HALF_UP)
      end
    end

    class CoreIntelligence
      include DecimalMath

      attr_reader :accounts, :ledger_entries, :audit_log

      def initialize(dymond_bank_hook: nil)
        @dymond_bank_hook = dymond_bank_hook
        @accounts = {}
        @ledger_entries = []
        @audit_log = []
      end

      def register_account(account_id:, account_type:, balance:)
        raise ArgumentError, "Missing account_id" if account_id.to_s.strip.empty?
        bal = round_money(bd(balance, label: "balance"))
        raise ArgumentError, "Initial balance cannot be negative" if bal < 0

        @accounts[account_id.to_s] = {
          account_id: account_id.to_s,
          account_type: account_type.to_sym,
          balance: bal
        }
        @accounts[account_id.to_s]
      end

      def assess_cashflow_and_reserves(
        cash_balance:,
        monthly_income:,
        monthly_essential_expenses:,
        high_apr_debt_balance: "0",
        high_apr_rate: "0"
      )
        cash = bd(cash_balance, label: "cash_balance")
        income = bd(monthly_income, label: "monthly_income")
        expenses = bd(monthly_essential_expenses, label: "monthly_essential_expenses")
        debt = bd(high_apr_debt_balance, label: "high_apr_debt_balance")
        apr = bd(high_apr_rate, label: "high_apr_rate")

        raise ArgumentError, "monthly_essential_expenses must be >= 0" if expenses < 0

        monthly_surplus = income - expenses
        months_of_runway = if expenses > 0
                             (cash / expenses).round(2)
                           else
                             BigDecimal("999.00")
                           end
        target_emergency_reserve = round_money(expenses * BigDecimal("3"))
        emergency_gap = round_money([target_emergency_reserve - cash, BigDecimal("0")].max)
        annual_high_apr_cost = round_money(debt * apr)

        {
          cash_balance: round_money(cash),
          monthly_income: round_money(income),
          monthly_essential_expenses: round_money(expenses),
          monthly_surplus: round_money(monthly_surplus),
          months_of_runway: months_of_runway,
          target_emergency_reserve: target_emergency_reserve,
          emergency_reserve_gap: emergency_gap,
          annual_high_apr_cost: annual_high_apr_cost
        }
      end

      def plan_goal_and_debt_reduction(
        current_amount:,
        target_amount:,
        monthly_contribution:,
        monthly_return_rate: "0.003"
      )
        curr = bd(current_amount, label: "current_amount")
        target = bd(target_amount, label: "target_amount")
        contrib = bd(monthly_contribution, label: "monthly_contribution")
        rate = bd(monthly_return_rate, label: "monthly_return_rate")

        remaining = [target - curr, BigDecimal("0")].max
        if remaining <= 0
          return {
            remaining_amount: BigDecimal("0.00"),
            estimated_months: 0,
            projected_ending_balance: round_money(curr)
          }
        end

        raise ArgumentError, "monthly_contribution must be > 0 for positive remaining goal" if contrib <= 0

        bal = curr
        months = 0
        max_months = 600
        while bal < target && months < max_months
          bal = (bal * (BigDecimal("1") + rate)) + contrib
          months += 1
        end

        {
          remaining_amount: round_money(remaining),
          estimated_months: months,
          projected_ending_balance: round_money(bal)
        }
      end

      def recommend_allocation(
        available_funds:,
        emergency_gap:,
        high_apr_debt:,
        risk_profile: :conservative
      )
        avail = bd(available_funds, label: "available_funds")
        raise ArgumentError, "available_funds must be >= 0" if avail < 0

        em_gap = [bd(emergency_gap, label: "emergency_gap"), BigDecimal("0")].max
        debt = [bd(high_apr_debt, label: "high_apr_debt"), BigDecimal("0")].max

        to_emergency = [avail, em_gap].min
        rem1 = avail - to_emergency

        to_debt = [rem1, debt].min
        rem2 = rem1 - to_debt

        investment_share = case risk_profile.to_sym
                           when :conservative then BigDecimal("0.30")
                           when :moderate then BigDecimal("0.60")
                           when :growth then BigDecimal("0.80")
                           else
                             raise ArgumentError, "Unsupported risk_profile: #{risk_profile}"
                           end

        to_investment = if em_gap > 0
                          BigDecimal("0")
                        else
                          rem2 * investment_share
                        end
        to_savings = [rem2 - to_investment, BigDecimal("0")].max

        {
          emergency_reserve: round_money(to_emergency),
          high_apr_debt_payoff: round_money(to_debt),
          suitable_investment: round_money(to_investment),
          liquid_savings: round_money(to_savings),
          suitability_gated: em_gap > 0
        }
      end

      def post_double_entry_transfer(
        idempotency_key:,
        from_account:,
        to_account:,
        amount:
      )
        idem = idempotency_key.to_s.strip
        raise ArgumentError, "Missing idempotency_key" if idem.empty?

        existing = @ledger_entries.find { |e| e[:idempotency_key] == idem }
        return { status: :duplicate_prevented, entry: existing } if existing

        src = @accounts[from_account.to_s]
        dst = @accounts[to_account.to_s]
        raise KeyError, "Unknown source account: #{from_account}" unless src
        raise KeyError, "Unknown destination account: #{to_account}" unless dst

        amt = round_money(bd(amount, label: "amount"))
        raise ArgumentError, "amount must be > 0" if amt <= 0
        raise SecurityError, "Insufficient balance in #{from_account}" if src[:balance] < amt

        src[:balance] = round_money(src[:balance] - amt)
        dst[:balance] = round_money(dst[:balance] + amt)

        entry = {
          entry_id: "lfi_je_#{SecureRandom.hex(6)}",
          idempotency_key: idem,
          from_account: src[:account_id],
          to_account: dst[:account_id],
          debit: amt,
          credit: amt,
          posted_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @ledger_entries << entry
        @dymond_bank_hook.call(entry) if @dymond_bank_hook.respond_to?(:call)
        { status: :posted, entry: entry }
      end

      def reconcile_ledger
        debits = @ledger_entries.sum(BigDecimal("0")) { |e| e[:debit] }
        credits = @ledger_entries.sum(BigDecimal("0")) { |e| e[:credit] }
        account_total = @accounts.values.sum(BigDecimal("0")) { |a| a[:balance] }
        {
          balanced: debits == credits,
          entries_count: @ledger_entries.length,
          total_debits: round_money(debits),
          total_credits: round_money(credits),
          total_account_balances: round_money(account_total)
        }
      end

      def advisory_report(summary:, assumptions:, verified_evidence: false)
        raise SecurityError, "Advisory report requires verified evidence flag" unless verified_evidence == true

        rep = {
          summary: summary.to_s,
          assumptions: assumptions,
          verified_evidence: true,
          guaranteed_return_promised: false,
          generated_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @audit_log << rep
        rep
      end
    end
  end
end
