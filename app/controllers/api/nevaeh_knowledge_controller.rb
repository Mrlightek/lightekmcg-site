# frozen_string_literal: true

require Rails.root.join("app/services/nevaeh_knowledge/engine").to_s

module Api
  class NevaehKnowledgeController < ApplicationController
    protect_from_forgery with: :exception
    before_action :load_member
    rate_limit to: 60, within: 1.minute, only: :contribute, by: -> { current_user&.id || request.remote_ip }

    rescue_from ArgumentError, LI::Error do
      render json: { error: "Invalid knowledge exchange request" }, status: :unprocessable_entity
    end
    rescue_from CanCan::AccessDenied, ActiveRecord::RecordNotFound do
      head :not_found
    end

    def contribute
      raise ArgumentError if request.content_length.to_i > NevaehKnowledge::Engine::MAX_BYTES + 128

      raw = params.require(:envelope)
      raise ArgumentError unless raw.respond_to?(:to_unsafe_h)

      row = NevaehKnowledge::Exchange.submit!(actor: current_user, member: @member, envelope: raw.to_unsafe_h)
      render json: exchange_receipt(row), status: row.status == "queued" ? :accepted : :ok
    end

    def receipt
      row = NevaehKnowledge::Contribution.find_by!(member_id: @member.id, digest: params.require(:digest))
      render json: exchange_receipt(row)
    end

    def sync
      raise ArgumentError unless params[:sequence].to_s.match?(/\A\d{1,15}\z/) &&
        NevaehKnowledge::Engine::HEX.match?(params[:hash].to_s)

      network = NevaehKnowledge::Network.find(@member.network_id)
      page = network.with_lock do
        NevaehKnowledge::Exchange.authorized!(@member.reload, current_user.reload)
        NevaehKnowledge::Central.new(network).page(params[:sequence].to_i, params[:hash])
      end
      render json: page
    end

    private

    def load_member
      response.set_header("Cache-Control", "private, no-store")
      raise CanCan::AccessDenied if Current.session&.connect_delegation.present?

      @member = NevaehKnowledge::Exchange.member_for!(current_user, params.require(:client_key))
    end

    def exchange_receipt(row)
      { digest: row.digest, status: row.status, receipt: row.receipt }
    end
  end
end
