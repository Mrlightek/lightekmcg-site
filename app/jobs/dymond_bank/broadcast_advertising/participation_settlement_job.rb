# frozen_string_literal: true

module DymondBank
  module BroadcastAdvertising
    class ParticipationSettlementJob < ApplicationJob
      queue_as :default
      self.enqueue_after_transaction_commit = true

      def perform(reward_id = nil)
        if reward_id
          settle(reward_id)
        else
          ParticipationReward.where(settled_at: nil).where.not(accepted_at: nil)
            .where(retry_at: ..Time.current).order(:retry_at, :id).limit(100).pluck(:id)
            .each { |id| self.class.perform_later(id) }
        end
      end

      private

      def settle(reward_id)
        reward = ParticipationReward.find(reward_id)
        Participation.settle!(reward)
      rescue Participation::Unavailable, CanCan::AccessDenied
        ParticipationReward.where(id: reward_id, settled_at: nil).update_all(retry_at: 15.minutes.from_now)
      end
    end
  end
end
