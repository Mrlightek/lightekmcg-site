# frozen_string_literal: true

module Api
  module Nevaeh
    # Keep ApplicationController authentication (including MFA/delegation);
    # unlike public bootstrap this endpoint requires a verified web session.
    class BusinessController < ApplicationController
      protect_from_forgery with: :exception
      rate_limit to: 60, within: 1.minute, only: :execute
      before_action { response.set_header("Cache-Control", "private, no-store") }
      before_action { response.set_header("Referrer-Policy", "no-referrer") }
      rescue_from ActionController::InvalidAuthenticityToken do
        render json: { error: "Session verification required" }, status: :forbidden
      end
      rescue_from LightekAgency::PackagePolicy::Denied, Gatekeeper::AuthorizationDenied do
        render json: { error: "Business operation not authorized" }, status: :forbidden
      end
      rescue_from ActiveRecord::RecordNotFound do
        render json: { error: "Business record not found" }, status: :not_found
      end
      rescue_from ArgumentError, KeyError, ActiveRecord::RecordInvalid, ActiveRecord::StaleObjectError do
        render json: { error: "Invalid or stale business request; refresh and review." }, status: :unprocessable_entity
      end

      def handshake
        NevaehOs::BusinessActions.sites(current_user)
        render json: { authenticated: true, actor_id: current_user.id, csrf_token: form_authenticity_token }
      end

      def execute
        actor = current_user
        NevaehOs::BusinessActions.sites(actor)
        key = params.require(:request_key).to_s
        raise ArgumentError unless key.match?(/\Abusiness-[a-f0-9-]{36}\z/i)
        capability = params.require(:capability).to_s
        if capability == "business.receipt"
          action = NevaehOsAction.where(user: actor, request_key: key).first!
          raise ActiveRecord::RecordNotFound unless action.command["kind"] == "platform_action" && NevaehOs::BusinessActions::INPUTS.key?(action.command["intent"])
        else
          raise ArgumentError unless NevaehOs::BusinessActions::INPUTS.key?(capability)
          raw = params[:payload]
          raise ArgumentError unless raw.respond_to?(:to_unsafe_h)
          command = NevaehOs::PlatformActions.command(capability, raw.to_unsafe_h)
          NevaehOs::Executor.authorize_command!(actor: actor, command: command)
          action = NevaehOs::Dispatch.submit!(actor: actor, command: command, request_key: key)
        end
        # Receipts are live-authorized at read, not just at dispatch.
        NevaehOs::Executor.authorize_command!(actor: actor, command: action.command)
        receipt = NevaehOs::Receipts.for(action)
        render json: { request_key: key, capability: action.command.fetch("intent"), action_id: action.id,
          status: receipt.fetch(:status), result: receipt[:status] == "completed" ? receipt[:result] : nil,
          error: receipt[:status] == "failed" ? "Operation failed; review the authorized dashboard receipt." : nil },
          status: action.status == "pending" ? :accepted : :ok
      end
    end
  end
end
