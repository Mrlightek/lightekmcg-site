# frozen_string_literal: true

module DymondBank
  module BroadcastAdvertising
    class ParticipationPool < ApplicationRecord
      self.table_name = "studio_ad_participation_pools"

      belongs_to :payment, class_name: "Studio::Advertising::Payment"
      belongs_to :funding_transaction, class_name: "DymondBank::Transaction"
      belongs_to :approved_by, class_name: "User"
      has_many :rewards, class_name: "DymondBank::BroadcastAdvertising::ParticipationReward", foreign_key: :pool_id,
        dependent: :restrict_with_error, inverse_of: :pool

      attr_readonly :payment_id, :funding_transaction_id, :approved_by_id, :ceiling_cents, :protected_cost_cents, :customer_bps
    end
  end
end
