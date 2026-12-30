module LightekPwa
  class CreatorPayment < ApplicationRecord
    self.table_name = "lightek_pwa_creator_payments"
    belongs_to :site, class_name: "DymondSite::Site"
    belongs_to :creator, class_name: "User"
    belongs_to :supporter, class_name: "User"
    belongs_to :order, class_name: "LightekCommerce::Order"
    belongs_to :post, optional: true
    has_many :earnings, class_name: "LightekPwa::CreatorEarning", dependent: :restrict_with_error
    validates :kind, inclusion: { in: %w[subscription tip gift ticket] }
    validates :request_key, format: { with: /\A[0-9a-f-]{36}\z/i }
    validates :principal_cents, numericality: { only_integer: true, greater_than_or_equal_to: 100, less_than_or_equal_to: 100_000 }
    validates :fee_cents, numericality: { only_integer: true, greater_than_or_equal_to: 0 }
    def valid_ticket?(price)
      return false unless kind == "ticket" && principal_cents == price && order.paid_at? &&
        %w[paid fulfilled].include?(order.status) && order.subtotal_cents == principal_cents + fee_cents
      return false if order.refunds.where(status: %w[pending succeeded]).exists?
      earnings.where(order_id: order_id, state: %w[held available transfer_pending transferred]).any? do |earning|
        earning.hold_reason != "Refund or dispute under review"
      end
    end

    def active_subscription?
      subscription = order.commerce_subscription
      kind == "subscription" && order.paid_at? && %w[paid fulfilled].include?(order.status) &&
        !order.refunds.where(status: %w[pending succeeded]).exists? && subscription&.status == "active" && subscription.current_period_end&.future?
    end
  end
end
