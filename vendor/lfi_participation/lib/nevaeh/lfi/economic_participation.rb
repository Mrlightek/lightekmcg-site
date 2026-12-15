# frozen_string_literal: true

require "bigdecimal"
require "bigdecimal/util"
require "json"
require "digest"
require "securerandom"

module Nevaeh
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
          BigDecimal(s).tap { |n| raise ArgumentError, "Non-finite #{label}" unless n.finite? }
        else
          raise ArgumentError, "Unsupported #{label} type: #{val.class}"
        end
      end

      def round_money(val, scale: 2)
        bd(val).round(scale, BigDecimal::ROUND_HALF_UP)
      end
    end
  end
end

# frozen_string_literal: true

require "bigdecimal"
require "digest"
require "json"
require "securerandom"

module Nevaeh
  module LFI
    # Advertising & Economic Participation Intelligence for Lightek's broader ecosystem
    # (advertising, media distribution, creator services, commerce, subscriptions, hosting, Dymond Bank).
    class EconomicParticipationIntelligence
      include DecimalMath

      DEFAULT_SHARES = {
        creator_share: BigDecimal("0.45"),
        participating_user_share: BigDecimal("0.25"),
        lightek_operating_share: BigDecimal("0.20"),
        other_beneficiaries_share: BigDecimal("0.10")
      }.freeze

      VALID_ALLOCATION_TARGETS = %i[
        savings
        emergency_reserve
        debt_reduction
        spending
        suitable_investment
      ].freeze

      VALID_REWARD_MODES = %i[
        opt_in_rewarded_ad
        merchant_cashback
        referral_commission
        legitimate_participation
      ].freeze

      attr_reader :cyber_alerts, :ledger_entries, :reward_records, :program_outcomes,
                  :seen_impressions, :seen_reward_keys

      def initialize(memory: nil, cyber_hook: nil, dymond_bank_hook: nil, accounting_state: nil)
        @memory = memory
        @cyber_hook = cyber_hook
        @dymond_bank_hook = dymond_bank_hook
        @cyber_alerts = []
        @accounting_state = accounting_state || {}
        @lock = (@accounting_state[:lock] ||= Mutex.new)
        @ledger_entries = (@accounting_state[:ledger_entries] ||= [])
        @reward_records = (@accounting_state[:reward_records] ||= [])
        @program_outcomes = {}
        @seen_impressions = (@accounting_state[:seen_impressions] ||= {})
        @seen_reward_keys = (@accounting_state[:seen_reward_keys] ||= {})
        @reward_spent = (@accounting_state[:reward_spent] ||= Hash.new(0))
        @settlement_spent = (@accounting_state[:settlement_spent] ||= Hash.new(0))
        @settlement_attempts = (@accounting_state[:settlement_attempts] ||= {})
      end

      def evaluate_advertising_revenue(
        settled_payment:,
        campaign_budget:,
        eligible_impressions:,
        invalid_or_bot_impressions: 0,
        operating_costs: "0",
        contractual_obligations: "0"
      )
        settled = bd(settled_payment, label: "settled_payment")
        budget = bd(campaign_budget, label: "campaign_budget")
        elig_imp = strict_int(eligible_impressions, label: "eligible_impressions")
        bad_imp = strict_int(invalid_or_bot_impressions, label: "invalid_or_bot_impressions")
        op_cost = bd(operating_costs, label: "operating_costs")
        obligations = bd(contractual_obligations, label: "contractual_obligations")

        raise ArgumentError, "settled_payment must be >= 0" if settled < 0
        raise ArgumentError, "campaign_budget must be >= 0" if budget < 0
        raise ArgumentError, "eligible_impressions must be >= 0" if elig_imp < 0
        raise ArgumentError, "invalid_or_bot_impressions must be >= 0" if bad_imp < 0
        raise ArgumentError, "operating_costs must be >= 0" if op_cost < 0
        raise ArgumentError, "contractual_obligations must be >= 0" if obligations < 0

        recognized_gross = [settled, budget].min
        effective_cpm = if elig_imp > 0
                          (recognized_gross / (BigDecimal(elig_imp) / BigDecimal("1000"))).round(4)
                        else
                          BigDecimal("0.0000")
                        end

        net_distributable = [recognized_gross - op_cost - obligations, BigDecimal("0")].max
        total_seen = elig_imp + bad_imp
        invalid_rate = total_seen > 0 ? (BigDecimal(bad_imp) / BigDecimal(total_seen)).round(6) : BigDecimal("0")

        {
          settled_payment: round_money(settled),
          campaign_budget: round_money(budget),
          recognized_gross_revenue: round_money(recognized_gross),
          eligible_impressions: elig_imp,
          invalid_or_bot_impressions: bad_imp,
          invalid_impression_rate: invalid_rate,
          effective_cpm: effective_cpm,
          operating_costs: round_money(op_cost),
          contractual_obligations: round_money(obligations),
          net_distributable_revenue: round_money(net_distributable)
        }
      end

      def allocate_revenue(
        net_distributable_revenue:,
        creator_agreement_amount: nil,
        other_beneficiaries_amount: "0",
        shares: DEFAULT_SHARES
      )
        available = bd(net_distributable_revenue, label: "net_distributable_revenue")
        raise ArgumentError, "net_distributable_revenue must be >= 0" if available < 0

        other_fixed = bd(other_beneficiaries_amount, label: "other_beneficiaries_amount")
        raise ArgumentError, "other_beneficiaries_amount must be >= 0" if other_fixed < 0

        s_creator = bd(shares[:creator_share] || shares["creator_share"] || DEFAULT_SHARES[:creator_share], label: "shares.creator_share")
        s_user = bd(shares[:participating_user_share] || shares["participating_user_share"] || DEFAULT_SHARES[:participating_user_share], label: "shares.participating_user_share")
        s_lightek = bd(shares[:lightek_operating_share] || shares["lightek_operating_share"] || DEFAULT_SHARES[:lightek_operating_share], label: "shares.lightek_operating_share")
        s_other = bd(shares[:other_beneficiaries_share] || shares["other_beneficiaries_share"] || DEFAULT_SHARES[:other_beneficiaries_share], label: "shares.other_beneficiaries_share")

        share_sum = s_creator + s_user + s_lightek + s_other
        raise ArgumentError, "Negative share" if [s_creator, s_user, s_lightek, s_other].any?(&:negative?)
        raise ArgumentError, "Negative creator agreement" if creator_agreement_amount && bd(creator_agreement_amount).negative?
        raise ArgumentError, "Revenue share weights must sum to 1.0 (got #{share_sum})" unless (share_sum - BigDecimal("1")).abs <= BigDecimal("0.0001")

        creator_alloc = if creator_agreement_amount
                          [bd(creator_agreement_amount, label: "creator_agreement_amount"), available].min
                        else
                          available * s_creator
                        end

        remaining_after_creator = [available - creator_alloc, BigDecimal("0")].max
        other_alloc = if other_fixed > 0
                        [other_fixed, remaining_after_creator].min
                      else
                        [available * s_other, remaining_after_creator].min
                      end

        remaining_after_fixed = [remaining_after_creator - other_alloc, BigDecimal("0")].max
        non_creator_pool_weight = s_user + s_lightek
        user_alloc = if non_creator_pool_weight > 0
                       remaining_after_fixed * (s_user / non_creator_pool_weight)
                     else
                       BigDecimal("0")
                     end
        lightek_alloc = [remaining_after_fixed - user_alloc, BigDecimal("0")].max

        available = available.floor(2)
        r_creator = [round_money(creator_alloc), available].min
        r_other = [round_money(other_alloc), available - r_creator].min
        r_user = [round_money(user_alloc), available - r_creator - r_other].min
        r_lightek = available - r_creator - r_other - r_user
        total_allocated = available

        {
          available_net_revenue: round_money(available),
          creator_allocation: r_creator,
          participating_user_allocation: r_user,
          lightek_operating_allocation: r_lightek,
          other_beneficiaries_allocation: r_other,
          total_allocated: round_money(total_allocated),
          unallocated_reserve: round_money([round_money(available) - total_allocated, BigDecimal("0.00")].max),
          invariant_no_over_distribution: total_allocated <= round_money(available)
        }
      end

      def issue_voluntary_reward(
        idempotency_key:,
        user_id:,
        program_type:,
        reward_amount:,
        available_user_pool:,
        user_opted_in: false,
        requires_ad_for_banking_access: false,
        impression_id: nil,
        is_bot: false,
        fabricated_engagement: false,
        authorized_actor: true,
        settled: false,
        pool_id: "default"
      )
        @lock.synchronize do
        if requires_ad_for_banking_access == true
          raise SecurityError, "Prohibited: customers must never be required to watch ads to access their own funds or essential banking services"
        end
        raise SecurityError, "Unauthorized reward action" unless authorized_actor == true
        raise SecurityError, "Reward requires explicit user opt-in" unless user_opted_in == true

        mode = program_type.to_sym
        raise ArgumentError, "Unsupported reward program_type: #{mode}" unless VALID_REWARD_MODES.include?(mode)

        if is_bot == true || fabricated_engagement == true
          alert = record_cyber_alert(:fraudulent_or_fabricated_engagement, { user_id: user_id.to_s, program_type: mode, impression_id: impression_id })
          raise SecurityError, "Blocked fraudulent/bot/fabricated ad engagement (alert=#{alert[:alert_id]})"
        end

        idem = idempotency_key.to_s.strip
        raise ArgumentError, "Missing idempotency_key" if idem.empty?
        amt = exact_money(reward_amount)
        pool = exact_money(available_user_pool, positive: false)
        pool_key = pool_id.to_s
        fingerprint = [user_id.to_s, mode, amt, impression_id, pool_key, settled]
        if (existing = @seen_reward_keys[idem])
          raise SecurityError, "Conflicting reward retry" unless existing[:fingerprint] == fingerprint
          return { status: :duplicate_reward_prevented, record: existing }
        end
        if impression_id && @seen_impressions[impression_id.to_s]
          record_cyber_alert(:duplicate_impression_blocked, { impression_id: impression_id.to_s })
          raise SecurityError, "Duplicate impression"
        end
        raise SecurityError, "Insufficient collected user reward pool" if @reward_spent.fetch(pool_key, 0) + amt > pool

        rec = {
          fingerprint: fingerprint,
          pool_id: pool_key,
          reward_id: "rew_#{SecureRandom.hex(6)}",
          idempotency_key: idem,
          user_id: user_id.to_s,
          program_type: mode,
          amount: round_money(amt),
          status: settled ? :settled : :pending,
          impression_id: impression_id,
          created_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @reward_spent[pool_key] = @reward_spent.fetch(pool_key, 0) + amt
        @seen_impressions[impression_id.to_s] = true if impression_id
        @reward_records << rec
        @seen_reward_keys[idem] = rec
        { status: :recorded, record: rec }
        end
      end

      def calculate_objective_participation_gap(
        current_progress:,
        target_objective:,
        avg_reward_per_unit:,
        max_units_per_period:,
        periods_remaining:,
        opt_out_categories: []
      )
        curr = bd(current_progress, label: "current_progress")
        target = bd(target_objective, label: "target_objective")
        per_unit = bd(avg_reward_per_unit, label: "avg_reward_per_unit")
        max_units = strict_int(max_units_per_period, label: "max_units_per_period")
        periods = strict_int(periods_remaining, label: "periods_remaining")

        raise ArgumentError, "max_units_per_period must be >= 0" if max_units < 0
        raise ArgumentError, "periods_remaining must be >= 1" if periods < 1

        remaining_gap = [target - curr, BigDecimal("0")].max
        max_achievable_via_participation = if per_unit > 0
                                             per_unit * BigDecimal(max_units) * BigDecimal(periods)
                                           else
                                             BigDecimal("0.00")
                                           end

        achievable_contribution = [remaining_gap, max_achievable_via_participation].min
        units_needed = if per_unit > 0 && achievable_contribution > 0
                         (achievable_contribution / per_unit).ceil
                       else
                         0
                       end
        unmet_gap_after_cap = round_money([remaining_gap - achievable_contribution, BigDecimal("0")].max)

        {
          current_progress: round_money(curr),
          target_objective: round_money(target),
          remaining_objective_gap: round_money(remaining_gap),
          max_units_per_period: max_units,
          periods_remaining: periods,
          achievable_participation_contribution: achievable_contribution,
          estimated_eligible_units_needed: units_needed,
          unmet_gap_after_participation_cap: unmet_gap_after_cap,
          respects_user_preferences: true,
          excluded_categories: Array(opt_out_categories).map(&:to_s)
        }
      end

      def allocate_customer_reward(
        reward_amount:,
        target_bucket:,
        customer_authorized: false,
        essential_buffer_met: true,
        strategy_risk_acceptable: true
      )
        raise SecurityError, "Customer authorization required to allocate reward funds" unless customer_authorized == true

        bucket = target_bucket.to_sym
        raise ArgumentError, "Invalid allocation bucket: #{bucket}" unless VALID_ALLOCATION_TARGETS.include?(bucket)

        if bucket == :suitable_investment && (!essential_buffer_met || !strategy_risk_acceptable)
          raise SecurityError, "Blocked allocation to :suitable_investment because essential buffer or risk suitability is not satisfied"
        end

        amt = bd(reward_amount, label: "reward_amount")
        raise ArgumentError, "reward_amount must be > 0" if amt <= 0

        {
          allocated_amount: round_money(amt),
          target_bucket: bucket,
          customer_authorized: true,
          status: :authorized_allocation
        }
      end

      def forecast_ecosystem_economics(
        active_users:,
        monthly_ad_demand:,
        monthly_operating_costs:,
        reward_liability_ratio: "0.25",
        fraud_loss_rate: "0.02",
        months: 6
      )
        users = strict_int(active_users, label: "active_users")
        demand = bd(monthly_ad_demand, label: "monthly_ad_demand")
        op_cost = bd(monthly_operating_costs, label: "monthly_operating_costs")
        rew_ratio = bd(reward_liability_ratio, label: "reward_liability_ratio")
        fraud_rate = bd(fraud_loss_rate, label: "fraud_loss_rate")
        m_count = strict_int(months, label: "months")

        raise ArgumentError, "active_users must be >= 0" if users < 0
        raise ArgumentError, "months must be >= 1" if m_count < 1

        proj = []
        cum_net_platform = BigDecimal("0")
        cum_user_rewards = BigDecimal("0")
        cum_fraud_avoided_or_lost = BigDecimal("0")

        1.upto(m_count) do |m|
          fraud_loss = demand * fraud_rate
          net_collectible = [demand - fraud_loss, BigDecimal("0")].max
          user_liab = net_collectible * rew_ratio
          platform_margin = net_collectible - user_liab - op_cost

          cum_net_platform += platform_margin
          cum_user_rewards += user_liab
          cum_fraud_avoided_or_lost += fraud_loss

          proj << {
            month: m,
            gross_ad_demand: round_money(demand),
            estimated_fraud_loss: round_money(fraud_loss),
            customer_reward_liability: round_money(user_liab),
            operating_costs: round_money(op_cost),
            platform_net_margin: round_money(platform_margin)
          }
        end

        {
          active_users: users,
          months: m_count,
          sustainable: cum_net_platform >= 0,
          cumulative_customer_rewards: round_money(cum_user_rewards),
          cumulative_estimated_fraud_loss: round_money(cum_fraud_avoided_or_lost),
          cumulative_platform_net_margin: round_money(cum_net_platform),
          projections: proj
        }
      end

      def settle_double_entry(
        idempotency_key:,
        debit_account:,
        credit_account:,
        amount:,
        available_settled_pool: nil
      )
        @lock.synchronize do
          idem = idempotency_key.to_s.strip
          raise ArgumentError, "Missing idempotency_key" if idem.empty?
          amt = exact_money(amount)
          pool = exact_money(available_settled_pool, positive: false)
          debit = debit_account.to_s
          credit = credit_account.to_s
          raise ArgumentError, "Invalid accounts" if debit.empty? || credit.empty? || debit == credit
          fingerprint = [debit, credit, amt]
          attempt = @settlement_attempts[idem]
          if attempt
            raise SecurityError, "Conflicting settlement retry" unless attempt[:fingerprint] == fingerprint
            return { status: :duplicate_settlement_prevented, entry: attempt[:entry] } if attempt[:confirmed]
          else
            raise SecurityError, "Insufficient settled funds" if @settlement_spent.fetch(debit, 0) + amt > pool
            raise SecurityError, "Bank adapter required" unless @dymond_bank_hook.respond_to?(:call)
            entry = { entry_id: "ep_je_#{SecureRandom.hex(6)}", idempotency_key: idem,
                      debit_account: debit, credit_account: credit, debit: amt, credit: amt }
            attempt = { fingerprint: fingerprint, entry: entry, confirmed: false }
            @settlement_attempts[idem] = attempt
            @settlement_spent[debit] = @settlement_spent.fetch(debit, 0) + amt
          end
          # Unknown outcomes retain the reservation and retry the identical bank key.
          raise SecurityError, "Bank adapter required" unless @dymond_bank_hook.respond_to?(:call)
          confirmation = @dymond_bank_hook.call(attempt[:entry].dup)
          return { status: :pending_confirmation } unless confirmation == true
          entry = attempt[:entry].merge(settled_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ"))
          @ledger_entries << entry
          attempt[:entry] = entry
          attempt[:confirmed] = true
          { status: :settled, entry: entry }
        end
      end

      def reconcile_settlements
        debits = @ledger_entries.sum(BigDecimal("0")) { |e| e[:debit] }
        credits = @ledger_entries.sum(BigDecimal("0")) { |e| e[:credit] }
        {
          balanced: debits == credits,
          entries_count: @ledger_entries.length,
          total_debits: round_money(debits),
          total_credits: round_money(credits)
        }
      end

      def record_privacy_preserving_program_outcome(
        program_name:,
        cohort_size:,
        avg_net_benefit_per_participant:,
        fraud_rate:,
        independent_evidence_verified: false
      )
        raise SecurityError, "Program outcome requires independent evidence verification" unless independent_evidence_verified == true

        prog = program_name.to_s
        n = strict_int(cohort_size, label: "cohort_size")
        benefit = bd(avg_net_benefit_per_participant, label: "avg_net_benefit_per_participant")
        f_rate = bd(fraud_rate, label: "fraud_rate")

        beneficial = benefit > 0 && f_rate < BigDecimal("0.05")
        record = {
          program_name: prog,
          cohort_size: n,
          avg_net_benefit_per_participant: round_money(benefit),
          fraud_rate: f_rate.round(6),
          beneficial_to_participants: beneficial,
          contains_pii_or_customer_records: false
        }
        @program_outcomes[prog] = record

        if beneficial && @memory
          @memory.store_principle(
            id: "lfi_prog_#{Digest::SHA256.hexdigest(prog)[0, 8]}",
            domain: "economic_participation",
            statement: "Program '#{prog}' improved net participant benefit by #{record[:avg_net_benefit_per_participant]} with fraud rate #{record[:fraud_rate]}",
            provenance: :privacy_preserving_aggregate_evaluation
          )
        end

        record
      end

      def transparent_reporting(
        earned_rewards:,
        pending_rewards:,
        settled_funds:,
        hypothetical_investment_growth:,
        actual_realized_returns:
      )
        earned = round_money(bd(earned_rewards, label: "earned_rewards"))
        pending = round_money(bd(pending_rewards, label: "pending_rewards"))
        settled = round_money(bd(settled_funds, label: "settled_funds"))
        hypo_growth = round_money(bd(hypothetical_investment_growth, label: "hypothetical_investment_growth"))
        realized = round_money(bd(actual_realized_returns, label: "actual_realized_returns"))

        {
          earned_rewards: earned,
          pending_rewards: pending,
          settled_funds: settled,
          actual_realized_returns: realized,
          hypothetical_investment_growth: hypo_growth,
          hypothetical_disclaimer: "Hypothetical investment growth is non-guaranteed and separated from settled funds and actual realized returns."
        }
      end

      private

      def strict_int(value, label:)
        Integer(value.to_s, 10)
      rescue ArgumentError, TypeError
        raise ArgumentError, "Invalid #{label}"
      end

      def exact_money(value, positive: true)
        amount = bd(value)
        raise ArgumentError, "Invalid monetary amount" unless amount.finite? && amount >= 0 && (!positive || amount > 0) && amount == amount.round(2)
        amount
      end

      def record_cyber_alert(alert_type, detail)
        alert = {
          alert_id: "cyb_#{SecureRandom.hex(5)}",
          alert_type: alert_type,
          detail: detail,
          recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @cyber_alerts << alert
        @cyber_hook.call(alert) if @cyber_hook.respond_to?(:call)
        alert
      end
    end
  end
end
