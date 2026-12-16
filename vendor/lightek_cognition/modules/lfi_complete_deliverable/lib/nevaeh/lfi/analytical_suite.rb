# frozen_string_literal: true

require "bigdecimal"
require "json"
require "digest"
require "securerandom"
require_relative "core_intelligence"

module LightekCognition
  module LFI
    class AnalyticalSuite
      include DecimalMath

      VALID_SEGMENTS = %i[individual household business].freeze
      VALID_RISK_LEVELS = %i[conservative moderate growth].freeze

      attr_reader :knowledge_base, :outcome_snapshots

      def initialize(core: CoreIntelligence.new)
        @core = core
        @knowledge_base = {}
        @outcome_snapshots = []
      end

      def forecast_cashflow(monthly_income:, monthly_expenses:, starting_cash: "0", months: 6)
        inc = bd(monthly_income, label: "monthly_income")
        exp = bd(monthly_expenses, label: "monthly_expenses")
        cash = bd(starting_cash, label: "starting_cash")
        n_months = Integer(months)
        raise ArgumentError, "months must be >= 1" if n_months < 1

        bal = cash
        series = []
        1.upto(n_months) do |m|
          net = inc - exp
          bal += net
          series << {
            month: m,
            inflow: round_money(inc),
            outflow: round_money(exp),
            net_cashflow: round_money(net),
            projected_cash: round_money(bal)
          }
        end
        {
          months: n_months,
          ending_cash: round_money(bal),
          negative_cash_risk: series.any? { |s| s[:projected_cash] < 0 },
          series: series
        }
      end

      def evaluate_liquidity_and_reserves(liquid_cash:, monthly_essential_expenses:, target_months: 3, committed_short_term_obligations: "0")
        cash = bd(liquid_cash, label: "liquid_cash")
        exp = bd(monthly_essential_expenses, label: "monthly_essential_expenses")
        t_months = bd(target_months, label: "target_months")
        oblig = bd(committed_short_term_obligations, label: "committed_short_term_obligations")
        raise ArgumentError, "target_months must be > 0" if t_months <= 0

        usable_cash = [cash - oblig, BigDecimal("0")].max
        target_reserve = round_money(exp * t_months)
        shortfall = round_money([target_reserve - usable_cash, BigDecimal("0")].max)
        runway_months = exp > 0 ? (usable_cash / exp).round(2) : BigDecimal("999.00")

        {
          usable_liquid_cash: round_money(usable_cash),
          target_reserve: round_money(target_reserve),
          reserve_shortfall: shortfall,
          usable_runway_months: runway_months,
          reserve_adequate: shortfall <= 0
        }
      end

      def analyze_debt_and_repayment(debts:, extra_monthly_payment: "0", strategy: :avalanche)
        extra = bd(extra_monthly_payment, label: "extra_monthly_payment")
        raise ArgumentError, "extra_monthly_payment must be >= 0" if extra < 0

        items = Array(debts).map do |d|
          bal = bd(d[:balance] || d["balance"], label: "debt.balance")
          apr = bd(d[:apr] || d["apr"], label: "debt.apr")
          min_pmt = bd(d[:min_payment] || d["min_payment"], label: "debt.min_payment")
          raise ArgumentError, "debt balance must be >= 0" if bal < 0
          {
            name: (d[:name] || d["name"] || "debt").to_s,
            balance: bal,
            apr: apr,
            min_payment: min_pmt,
            monthly_interest_est: round_money(bal * (apr / BigDecimal("12")))
          }
        end

        ordered = case strategy.to_sym
                  when :avalanche then items.sort_by { |x| [-x[:apr], x[:balance]] }
                  when :snowball  then items.sort_by { |x| [x[:balance], -x[:apr]] }
                  else
                    raise ArgumentError, "Unsupported repayment strategy: #{strategy}"
                  end

        total_principal = items.sum(BigDecimal("0")) { |x| x[:balance] }
        total_min = items.sum(BigDecimal("0")) { |x| x[:min_payment] }
        total_monthly_interest = items.sum(BigDecimal("0")) { |x| x[:monthly_interest_est] }

        sim = items.map { |x| x.merge(rem: x[:balance]) }
        months = 0
        interest_paid = BigDecimal("0")
        max_months = 600
        while sim.any? { |x| x[:rem] > BigDecimal("0.01") } && months < max_months
          months += 1
          budget = total_min + extra
          sim.each do |x|
            next if x[:rem] <= 0
            m_rate = x[:apr] / BigDecimal("12")
            intr = x[:rem] * m_rate
            interest_paid += intr
            x[:rem] += intr
            pmt = [x[:min_payment], x[:rem]].min
            x[:rem] -= pmt
            budget -= pmt
          end
          if budget > 0
            priority = case strategy.to_sym
                       when :avalanche then sim.select { |x| x[:rem] > 0 }.max_by { |x| x[:apr] }
                       when :snowball  then sim.select { |x| x[:rem] > 0 }.min_by { |x| x[:rem] }
                       end
            if priority
              extra_applied = [budget, priority[:rem]].min
              priority[:rem] -= extra_applied
            end
          end
        end

        {
          strategy: strategy.to_sym,
          priority_order: ordered.map { |x| x[:name] },
          total_principal: round_money(total_principal),
          total_min_payment: round_money(total_min),
          first_month_interest: round_money(total_monthly_interest),
          estimated_payoff_months: months,
          estimated_total_interest: round_money(interest_paid)
        }
      end

      def plan_savings_goal(current_savings:, target_amount:, monthly_contribution:, annual_yield_rate: "0.04")
        monthly_rate = bd(annual_yield_rate, label: "annual_yield_rate") / BigDecimal("12")
        res = @core.plan_goal_and_debt_reduction(
          current_amount: current_savings,
          target_amount: target_amount,
          monthly_contribution: monthly_contribution,
          monthly_return_rate: monthly_rate
        )
        res.merge(
          annual_yield_rate: bd(annual_yield_rate, label: "annual_yield_rate").round(4),
          non_guaranteed_projection: true
        )
      end

      def assess_portfolio_and_risk(holdings:, risk_tolerance: :conservative, emergency_reserve_met: true)
        tol = risk_tolerance.to_sym
        raise ArgumentError, "Unsupported risk_tolerance: #{tol}" unless VALID_RISK_LEVELS.include?(tol)

        total_val = BigDecimal("0")
        weighted_vol = BigDecimal("0")
        by_class = Hash.new(BigDecimal("0"))

        Array(holdings).each do |h|
          val = bd(h[:value] || h["value"], label: "holding.value")
          vol = bd(h[:volatility] || h["volatility"] || "0.10", label: "holding.volatility")
          a_class = (h[:asset_class] || h["asset_class"] || :cash).to_sym
          raise ArgumentError, "holding value must be >= 0" if val < 0

          total_val += val
          weighted_vol += val * vol
          by_class[a_class] += val
        end

        portfolio_vol = total_val > 0 ? (weighted_vol / total_val).round(4) : BigDecimal("0.0000")
        max_vol = case tol
                  when :conservative then BigDecimal("0.10")
                  when :moderate then BigDecimal("0.18")
                  when :growth then BigDecimal("0.30")
                  end

        suitability_ok = emergency_reserve_met == true && portfolio_vol <= max_vol
        weights = by_class.transform_values do |v|
          total_val > 0 ? (v / total_val).round(4) : BigDecimal("0.0000")
        end

        {
          total_portfolio_value: round_money(total_val),
          risk_tolerance: tol,
          estimated_annual_volatility: portfolio_vol,
          max_suitable_volatility: max_vol,
          suitability_aligned: suitability_ok,
          asset_class_weights: weights
        }
      end

      def project_purchasing_power(nominal_amount:, annual_inflation_rate:, years:, nominal_growth_rate: "0")
        nom = bd(nominal_amount, label: "nominal_amount")
        inf = bd(annual_inflation_rate, label: "annual_inflation_rate")
        growth = bd(nominal_growth_rate, label: "nominal_growth_rate")
        yrs = Integer(years)
        raise ArgumentError, "years must be >= 1" if yrs < 1

        proj_nominal = nom * ((BigDecimal("1") + growth) ** yrs)
        deflator = (BigDecimal("1") + inf) ** yrs
        real_value = deflator > 0 ? (proj_nominal / deflator) : BigDecimal("0")
        erosion_pct = proj_nominal > 0 ? (((proj_nominal - real_value) / proj_nominal) * BigDecimal("100")).round(2) : BigDecimal("0.00")

        {
          years: yrs,
          projected_nominal_value: round_money(proj_nominal),
          inflation_adjusted_purchasing_power: round_money(real_value),
          purchasing_power_erosion_pct: erosion_pct,
          non_guaranteed_projection: true
        }
      end

      def discover_financial_opportunities(
        monthly_surplus:,
        idle_cash:,
        emergency_shortfall:,
        high_apr_balance:,
        high_apr_rate:,
        high_yield_cash_rate: "0.0425"
      )
        surplus = bd(monthly_surplus, label: "monthly_surplus")
        idle = bd(idle_cash, label: "idle_cash")
        em_short = bd(emergency_shortfall, label: "emergency_shortfall")
        debt_bal = bd(high_apr_balance, label: "high_apr_balance")
        debt_apr = bd(high_apr_rate, label: "high_apr_rate")
        hy_rate = bd(high_yield_cash_rate, label: "high_yield_cash_rate")

        opportunities = []
        if debt_bal > 0 && debt_apr > hy_rate
          annual_interest_saved = round_money(debt_bal * (debt_apr - hy_rate))
          opportunities << {
            id: :high_apr_debt_reduction,
            estimated_annual_benefit: annual_interest_saved,
            rationale: "Reducing high-APR balance avoids interest cost exceeding cash yield"
          }
        end

        if em_short > 0 && surplus > 0
          months_to_buffer = (em_short / surplus).ceil
          opportunities << {
            id: :emergency_buffer_build,
            estimated_months_to_target: months_to_buffer,
            rationale: "Allocating monthly surplus strengthens 3-month essential liquidity buffer"
          }
        end

        if idle > 0 && hy_rate > 0
          annual_yield_gain = round_money(idle * hy_rate)
          opportunities << {
            id: :idle_cash_yield_placement,
            estimated_annual_benefit: annual_yield_gain,
            rationale: "Placing idle cash in eligible savings/reserve instruments improves yield"
          }
        end

        {
          opportunity_count: opportunities.length,
          opportunities: opportunities
        }
      end

      def evaluate_segment_profile(segment:, entity_id:, monthly_inflow:, monthly_outflow:, liquid_reserves:, liabilities: "0")
        seg = segment.to_sym
        raise ArgumentError, "Unsupported segment: #{seg}" unless VALID_SEGMENTS.include?(seg)

        inf = bd(monthly_inflow, label: "monthly_inflow")
        outf = bd(monthly_outflow, label: "monthly_outflow")
        liq = bd(liquid_reserves, label: "liquid_reserves")
        liab = bd(liabilities, label: "liabilities")

        net_monthly = inf - outf
        net_position = liq - liab
        buffer_months = case seg
                        when :individual then 3
                        when :household then 4
                        when :business then 2
                        end
        recommended_reserve = round_money([outf, BigDecimal("0")].max * BigDecimal(buffer_months))

        {
          segment: seg,
          entity_id: entity_id.to_s,
          net_monthly_cashflow: round_money(net_monthly),
          liquid_to_liability_delta: round_money(net_position),
          recommended_reserve_months: buffer_months,
          recommended_reserve_amount: recommended_reserve
        }
      end

      def record_reusable_knowledge(topic:, condition:, insight:, verified_evidence: false)
        raise SecurityError, "Reusable financial knowledge requires verified evidence" unless verified_evidence == true

        key = Digest::SHA256.hexdigest("#{topic}:#{condition}")[0, 12]
        entry = {
          id: "lfi_know_#{key}",
          topic: topic.to_s,
          condition: condition.to_s,
          insight: insight.to_s,
          verified_evidence: true,
          recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @knowledge_base[entry[:id]] = entry
        entry
      end

      def measure_customer_outcome(customer_id:, baseline_net_worth:, current_net_worth:, baseline_reserve_months:, current_reserve_months:)
        base_nw = bd(baseline_net_worth, label: "baseline_net_worth")
        curr_nw = bd(current_net_worth, label: "current_net_worth")
        base_res = bd(baseline_reserve_months, label: "baseline_reserve_months")
        curr_res = bd(current_reserve_months, label: "current_reserve_months")

        nw_delta = round_money(curr_nw - base_nw)
        res_delta = (curr_res - base_res).round(2)
        snap = {
          customer_id: customer_id.to_s,
          net_worth_improvement: nw_delta,
          reserve_runway_improvement_months: res_delta,
          measurable_improvement: nw_delta > 0 || res_delta > 0,
          measured_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @outcome_snapshots << snap
        snap
      end
    end
  end
end
