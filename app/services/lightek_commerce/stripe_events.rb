# frozen_string_literal: true

module LightekCommerce
  class StripeEvents
    class Rejected < StandardError; end

    def self.process!(event)
      return if defined?(LightekPwa::CreatorSettlement) && LightekPwa::CreatorSettlement.payment_event!(event)
      if event.type == "payment_intent.succeeded" && event.data.object.metadata.to_h.stringify_keys["lightek_gift_redemption"] == "1"
        return GiftCheckout.process_event!(event)
      end
      return SubscriptionEvents.process!(event) if SubscriptionEvents::TYPES.include?(event.type)
      if %w[charge.dispute.created charge.dispute.updated charge.dispute.closed].include?(event.type)
        reference = event.data.object.id.to_s
        return if event.respond_to?(:account) && event.account.present?

        return DisputeEventJob.perform_later(reference) if reference.match?(/\Adp_[A-Za-z0-9_]{1,150}\z/)
      end
      if %w[charge.refund.updated refund.updated refund.created].include?(event.type)
        refund = event.data.object
        if refund.respond_to?(:metadata) && refund.metadata.to_h.stringify_keys["lightek_gift_refund"] == "1"
          return GiftRefunds.process_event!(refund)
        end
        return_key = refund.metadata.to_h.stringify_keys["lightek_return_refund"] if refund.respond_to?(:metadata)
        return if event.type == "refund.created" && return_key.blank?
        if return_key.present?
          return RefundSettlement.call(processor_ref: refund.id, status: refund.status, return_key: return_key, amount_cents: refund.amount)
        end
        return RefundSettlement.call(processor_ref: refund.id, status: refund.status)
      end
      return unless %w[checkout.session.completed checkout.session.async_payment_succeeded checkout.session.expired].include?(event.type)
      session = event.data.object
      network_key = session.metadata.to_h.stringify_keys["lightek_network_sale_key"]
      return nil if network_key.present? && !NetworkSale.exists?(public_key: network_key)
      order_id = session.metadata.to_h.stringify_keys["lightek_commerce_order_id"].to_s
      namespace = session.metadata.to_h.stringify_keys["lightek_host_key"].presence
      order = namespace ? Order.find_by(id: order_id, payment_namespace: namespace) : Order.find_by(id: order_id)
      return nil if namespace && !order # Another isolated Lightek installation.
      raise Rejected, "Unknown commerce order" unless order
      raise Rejected, "Mismatched site" unless session.metadata.to_h.stringify_keys["lightek_site_id"].to_s == order.site_id.to_s
      raise Rejected, "Mismatched checkout" unless session.id == order.payment_reference
      raise Rejected, "Mismatched currency" unless session.currency.to_s.downcase == order.currency

      if event.type == "checkout.session.expired"
        raise Rejected, "Expiration not confirmed" unless session.status == "expired"
        return order if order.status != "pending_payment"
        # Protect stock during asynchronous payment or out-of-order event delivery.
        raise Rejected, "Payment state uncertain on expiry" if session.payment_status == "paid"
        OrderPlacement.cancel!(order)
        return order
      end
      return order unless %w[payment subscription].include?(session.mode) && session.payment_status == "paid"
      order.with_lock do
        interval = order.items.first&.purchase_snapshot.to_h.fetch("billing_interval", "one_time")
        raise Rejected, "Checkout billing mode mismatch" unless session.mode == (interval == "one_time" ? "payment" : "subscription")
        SubscriptionEvents.register!(order: order, session: session) if session.mode == "subscription"
        if %w[paid fulfilled partially_refunded refunded].include?(order.status)
          if order.gift_card_purchase? && order.status == "fulfilled" &&
              (!order.confirmation_sent_at? || (order.managed_gift_delivery? && !order.gift_delivered_at?))
            OrderConfirmationJob.perform_later(order.id)
          end
          LightekPwa::CreatorSupport.record!(order: order) if defined?(LightekPwa::CreatorSupport) && %w[paid fulfilled].include?(order.status)
          LightekPwa::BusinessActivation.call!(order: order) if defined?(LightekPwa::BusinessActivation)
          LightekAgency::Trial.settle!(order: order) if order.purpose == "agency_membership"
          # Stripe retries also recover a lost provisioning enqueue after settlement.
          # The provisioning job's order-bound advisory lock prevents duplicate allocation.
          if order.purpose != "reservation_change" && %w[paid fulfilled].include?(order.status) && order.paid_at? && !order.provisioned_at? &&
              order.items.any? { |item| item.product.product_type == "lightek_instance" }
            PaidInstanceProvisioningJob.perform_later(order.id)
          end
          LightekShipping::LabelJob.perform_later(order.id) if order.purpose == "shipping_label" || (order.shipping_quote && order.shipping_quote.purchase_order_id == order.id)
          next
        end
        raise Rejected, "Paid checkout for canceled order requires manual recovery" unless order.status == "pending_payment"
        shipping_selected = order.shipping_quote && order.purpose != "shipping_label"
        quoted_shipping = shipping_selected ? order.quoted_shipping_charge_cents : 0
        subtotal = session.amount_subtotal.to_i - quoted_shipping
        tax = session.total_details.amount_tax.to_i
        raise Rejected, "Unexpected extra shipping charge" if shipping_selected && session.total_details.amount_shipping.to_i != 0
        shipping = session.total_details.amount_shipping.to_i + quoted_shipping
        total = session.amount_total.to_i
        raise Rejected, "Mismatched line items" unless subtotal == order.subtotal_cents + order.buyer_fee_cents
        raise Rejected, "Mismatched totals" unless subtotal + tax + shipping == total && total >= subtotal
        order.update!(status: "paid", paid_at: Time.current, tax_cents: tax, shipping_cents: shipping, total_cents: total)
        if session.mode == "subscription" && order.commerce_subscription
          LightekPwa::RevenueEligibility.record!(subscription: order.commerce_subscription, reference: "checkout:#{session.id}") if defined?(LightekPwa::RevenueEligibility)
        end
        if session.mode == "subscription" && session.respond_to?(:invoice) && session.invoice.present?
          reference = session.invoice.respond_to?(:id) ? session.invoice.id : session.invoice
          receipt = BillingInvoice.find_or_create_by!(processor_reference: reference) do |receipt|
            receipt.subscription = order.commerce_subscription
            receipt.settlement_order = order
            receipt.amount_paid_cents = total
            receipt.currency = order.currency
            receipt.paid_at = order.paid_at
          end
          ItServices::InvoiceCoverage.record_checkout!(receipt, order: order) if defined?(ItServices::InvoiceCoverage)
        end
        if order.shipping_quote && order.purpose != "shipping_label" && order.shipping_quote.broker_reference.blank?
          order.shipping_quote.update!(purchase_order: order)
          LightekShipping::LabelJob.perform_later(order.id)
        end
        LightekShipping::LabelJob.perform_later(order.id) if order.purpose == "shipping_label"
        LightekPwa::CreatorSupport.record!(order: order) if defined?(LightekPwa::CreatorSupport)
        LightekPwa::BusinessActivation.call!(order: order) if defined?(LightekPwa::BusinessActivation)
        LightekAgency::Trial.settle!(order: order) if order.purpose == "agency_membership"
        if order.gift_card_purchase?
          order.update!(status: "fulfilled", fulfilled_at: Time.current, fulfillment_reference: session.id)
          GiftCard.issue!(order, livemode: session.livemode == true)
        else
          RevenueSharing.record!(order)
        end
        OrderConfirmationJob.perform_later(order.id)
        PaidInstanceProvisioningJob.perform_later(order.id) if order.purpose != "reservation_change" && order.items.any? { |item| item.product.product_type == "lightek_instance" }
      end
      LightekReservations::Settlement.for_order!(order)
      LightekCommunications::VoiceProvisioningJob.enqueue_paid!(order) if session.mode == "subscription" &&
        defined?(LightekCommunications::VoiceProvisioningJob)
      LightekCommunications::CellularBundleJob.enqueue_paid!(order) if session.mode == "subscription" &&
        defined?(LightekCommunications::CellularBundleJob)
      order
    end
  end
end
