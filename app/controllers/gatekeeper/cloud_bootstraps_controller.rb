# frozen_string_literal: true
module Gatekeeper
  class CloudBootstrapsController < ApplicationController
    allow_unauthenticated_access only: :create
    skip_forgery_protection only: :create

    def create
      response.set_header("Cache-Control", "no-store")
      return head :unauthorized unless request.ssl? && request.authorization.to_s.match?(/\ABearer [0-9a-f]{64}\z/)
      return head :bad_request unless params[:request_id].to_s.match?(/\A[1-9]\d{0,17}\z/)
      render json: CloudBootstrap.exchange!(request_id: params[:request_id],
        token: request.authorization.delete_prefix("Bearer "), remote_ip: request.remote_ip), status: :created
    rescue CloudBootstrap::Pending
      head :conflict
    rescue CloudBootstrap::Denied
      head :unauthorized
    end
  end
end
