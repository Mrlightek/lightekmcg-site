# frozen_string_literal: true
module Gatekeeper
  class CloudBootstrapsController < ApplicationController
    allow_unauthenticated_access only: :create
    skip_forgery_protection only: :create

    def create
      response.set_header("Cache-Control", "no-store")
      return head :unauthorized unless request.ssl? && request.authorization.to_s.match?(/\ABearer [0-9a-f]{64}\z/)
      return head :bad_request unless params[:request_id].to_s.match?(/\A[1-9]\d{0,17}\z/)
      args = {request_id: params[:request_id], token: request.authorization.delete_prefix("Bearer "), remote_ip: request.remote_ip}
      result = case params[:kind]
      when "local_utm"
        LocalUtmEnrollment.exchange!(**args, guest_ip: params[:guest_ip])
      when nil
        CloudBootstrap.exchange!(**args)
      else
        return head :bad_request
      end
      render json: result, status: :created
    rescue CloudBootstrap::Pending
      head :conflict
    rescue CloudBootstrap::Denied
      head :unauthorized
    end
  end
end

