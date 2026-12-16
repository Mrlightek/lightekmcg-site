# frozen_string_literal: true

module Api
  module Nevaeh
    class ParticipationRewardsController < ApplicationController
      protect_from_forgery with: :exception
      before_action { response.set_header("Cache-Control", "private, no-store") }

      rescue_from ActiveRecord::RecordNotFound, CanCan::AccessDenied do
        head :not_found
      end

      def accept
        return head :unprocessable_entity unless params[:opt_in] == true
        return head :not_found if Current.session&.connect_delegation.present?

        reward = DymondBank::BroadcastAdvertising::Participation.accept!(actor: current_user, request_key: params[:request_key])
        render json: { status: reward.settled_at? ? "settled" : "accepted", amount_cents: reward.amount_cents },
          status: reward.settled_at? ? :ok : :accepted
      end
    end
  end
end
