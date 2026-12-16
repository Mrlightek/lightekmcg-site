# frozen_string_literal: true

module DymondBank
  module BroadcastAdvertising
    class ParticipationReward < ApplicationRecord
      self.table_name = "studio_ad_participation_rewards"

      belongs_to :pool, class_name: "DymondBank::BroadcastAdvertising::ParticipationPool", inverse_of: :rewards
      belongs_to :customer, class_name: "User"
      belongs_to :customer_account, class_name: "DymondBank::Account"
      belongs_to :approved_by, class_name: "User"
      belongs_to :settlement, class_name: "DymondBank::Transaction", optional: true

      attr_readonly :pool_id, :customer_id, :customer_account_id, :approved_by_id, :request_key, :eligibility_key, :amount_cents
    end
  end
end
