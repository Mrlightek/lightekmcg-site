# frozen_string_literal: true

require Rails.root.join("vendor/lfi_participation/lib/nevaeh/lfi/economic_participation").to_s

module DymondBank
  module BroadcastAdvertising
    module Participation
      class Unavailable < StandardError; end

      KEY = /\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/
      RECEIPT = /\A[a-z][a-z0-9_.-]{2,40}:[a-zA-Z0-9_-]{8,100}\z/

      module_function

      def fund!(actor:, payment:, funding_transaction:, protected_cost_cents:, customer_bps:)
        steward!(actor)
        unless protected_cost_cents.is_a?(Integer) && protected_cost_cents >= 0 &&
            customer_bps.is_a?(Integer) && customer_bps.between?(1, 10_000)
          raise ArgumentError, "Use integer costs and participation basis points"
        end

        payment.with_lock do
          placement = payment.placement
          existing = ParticipationPool.find_by(payment: payment)
          terms = { funding_transaction_id: funding_transaction.id, protected_cost_cents: protected_cost_cents, customer_bps: customer_bps }
          if existing
            raise Unavailable, "This payment has different approved terms" unless existing.attributes.symbolize_keys.slice(*terms.keys) == terms

            return existing
          end
          source = funding_transaction.reload(lock: true).account
          verify_booked_funding!(payment, funding_transaction, source)
          charge = Settlement.verify_participation_funding!(payment)
          committed = payment.payouts.sum(:amount_cents)
          platform = placement.platform_cents
          unless committed + platform == payment.amount_cents && platform.positive?
            raise Unavailable, "Booked advertising shares do not reconcile"
          end

          engine = ::Nevaeh::LFI::EconomicParticipationIntelligence.new
          revenue = engine.evaluate_advertising_revenue(
            settled_payment: dollars([ charge.balance_transaction.net, funding_transaction.net_cents + committed, payment.amount_cents ].min),
            campaign_budget: dollars(payment.amount_cents), eligible_impressions: 0,
            operating_costs: dollars(protected_cost_cents), contractual_obligations: dollars(committed)
          )
          ceiling = (revenue.fetch(:net_distributable_revenue) * customer_bps / 100).floor
          raise Unavailable, "The platform share does not fund a customer reward" unless ceiling.between?(1, platform)

          ParticipationPool.create!(**terms, approved_by: actor, payment: payment, ceiling_cents: ceiling)
        end
      end

      # Called by a trusted operator after reviewing the existing eligibility
      # evidence. The affected customer must still opt in before settlement.
      def reserve!(actor:, pool:, customer:, account:, amount_cents:, request_key:, eligibility_key:)
        steward!(actor)
        unless request_key.is_a?(String) && KEY.match?(request_key) &&
            eligibility_key.is_a?(String) && RECEIPT.match?(eligibility_key) && amount_cents.is_a?(Integer) && amount_cents.positive?
          raise ArgumentError, "Use a request UUID, reviewed evidence reference and positive integer cents"
        end

        pool.with_lock do
          source = verify_pool!(pool)
          customer_account!(account.reload, customer, source)
          fields = { pool_id: pool.id, customer_id: customer.id, customer_account_id: account.id,
            amount_cents: amount_cents, eligibility_key: eligibility_key }
          if (existing = ParticipationReward.find_by(request_key: request_key))
            raise Unavailable, "This request key identifies a different reward" unless existing.attributes.symbolize_keys.slice(*fields.keys) == fields

            return existing
          end

          source.with_lock do
            remaining = pool.ceiling_cents - pool.rewards.sum(:amount_cents)
            pending = ParticipationReward.joins(pool: :funding_transaction)
              .where(settled_at: nil, dymond_bank_transactions: { account_id: source.id }).sum(:amount_cents)
            if amount_cents > remaining || amount_cents > cash_available(source) - pending
              raise Unavailable, "Insufficient available advertising reward funds"
            end

            ParticipationReward.create!(**fields, approved_by: actor, request_key: request_key)
          end
        end
      rescue ActiveRecord::RecordNotUnique
        raise Unavailable, "This reward request or eligibility evidence is already reserved"
      end

      def accept!(actor:, request_key:)
        active!(actor)
        reward = ParticipationReward.find_by!(request_key: request_key, customer_id: actor.id)
        enqueue = false
        reward.with_lock do
          unless reward.accepted_at?
            reward.update!(accepted_at: Time.current, retry_at: Time.current)
            enqueue = true
          end
        end
        ParticipationSettlementJob.perform_later(reward.id) if enqueue
        reward
      end

      def settle!(reward)
        pool = reward.pool
        pool.with_lock do
          reward.lock!
          return reward if reward.settled_at?
          raise Unavailable, "The customer has not opted in" unless reward.accepted_at?

          source = verify_pool!(pool)
          accounts = DymondBank::Account.where(id: [ source.id, reward.customer_account_id ]).order(:id).lock.index_by(&:id)
          debit = accounts.fetch(source.id)
          credit = accounts.fetch(reward.customer_account_id)
          customer_account!(credit, reward.customer, debit)
          raise Unavailable, "Reward funds are unavailable" if !debit.active? || cash_available(debit) < reward.amount_cents

          amount = reward.amount_cents
          key = "ad-participation-#{reward.request_key}"
          debit_entry = debit.debit!(amount, memo: "Advertising participation", reference: key)
          credit_entry = credit.credit!(amount, memo: "Advertising participation", reference: key)
          unless debit_entry.amount_cents == amount && credit_entry.amount_cents == amount &&
              debit_entry.direction == "debit" && credit_entry.direction == "credit"
            raise Unavailable, "Bank ledger entries did not confirm settlement"
          end

          receipt = credit.transactions.create!(payable: reward, transaction_type: "transfer", status: "succeeded",
            currency: "usd", amount_cents: amount, net_cents: amount, principal_cents: amount,
            payment_context: "advertising_participation", idempotency_key: key)
          reward.update!(settlement: receipt, settled_at: Time.current, retry_at: nil)
          reward
        end
      end

      def verify_pool!(pool)
        payment = pool.payment.lock!
        funding = pool.funding_transaction.reload(lock: true)
        verify_booked_funding!(payment, funding, funding.account)
        funding.account
      end

      def verify_booked_funding!(payment, funding, source)
        unless payment.state == "captured" && payment.placement.delivered_at? && payment.charge_reference.present? &&
            funding.succeeded? && funding.transaction_type == "charge" && funding.currency == "usd" &&
            funding.processor_name == "stripe" && funding.processor_ref == payment.charge_reference &&
            funding.payable == payment && funding.net_cents.positive? && source&.active? &&
            funding.net_cents <= payment.placement.platform_cents &&
            source.account_type == "platform" && source.accountable_type == "DymondBank::Platform" && source.currency == "usd" &&
            funding.idempotency_key.present? && source.ledger_entries.where(direction: "credit", reference: funding.idempotency_key,
              amount_cents: funding.net_cents, currency: "usd").count == 1
          raise Unavailable, "The advertising payment needs a matching booked bank credit"
        end
      end

      def customer_account!(account, customer, source)
        active!(customer)
        unless account.id != source.id && account.active? && account.accountable == customer &&
            account.currency == "usd" && account.account_type.in?(%w[checking savings])
          raise Unavailable, "Use an active customer-owned USD balance"
        end
      end

      def active!(actor)
        raise CanCan::AccessDenied unless actor && LightekPeople::LifecycleAccess.active?(actor)
      end

      def steward!(actor)
        active!(actor&.reload)
        raise CanCan::AccessDenied unless actor.role == "super_admin"
      end

      def dollars(cents) = BigDecimal(cents) / 100
      def cash_available(account) = [ account.available_cents, account.balance_cents ].min
    end
  end
end
