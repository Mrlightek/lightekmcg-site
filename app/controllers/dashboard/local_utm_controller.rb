# frozen_string_literal: true

class Dashboard::LocalUtmController < ApplicationController
  layout "dymond_dash/layouts/dymond_dash"
  protect_from_forgery with: :exception
  before_action { response.set_header("Cache-Control", "private, no-store") }
  before_action { Gatekeeper::LocalUtmProvisioning.authorize!(current_user) }
  before_action :load_request, only: %i[show approve cancel]
  rescue_from LightekPwa::Policy::Denied do
    render plain: "Fresh direct owner MFA required.", status: :forbidden
  end
  rescue_from ArgumentError, ActiveRecord::RecordInvalid, ActiveRecord::RecordNotFound do |error|
    redirect_to setup_dashboard_cloud_fleet_path, alert: error.is_a?(ArgumentError) ? error.message : "Local server request unavailable."
  end

  def index
    @requests = Gatekeeper::LocalUtmProvisioning.scope(current_user).recent_first.limit(50)
    @request_key = SecureRandom.uuid
  end

  def create
    request = Gatekeeper::LocalUtmProvisioning.prepare!(actor: current_user,
      label: params[:label], memory_mib: params[:memory_mib], disk_gib: params[:disk_gib],
      cpu_count: params[:cpu_count], request_key: params[:request_key], enroll: params[:enroll] == "1")
    redirect_to dashboard_local_utm_request_path(request), status: :see_other
  end

  def show
    @data = @request.metadata.fetch(Gatekeeper::LocalUtmProvisioning::KEY)
  end

  def approve
    Gatekeeper::LocalUtmProvisioning.approve!(actor: current_user, request: @request, confirmation: params[:confirmation])
    redirect_to dashboard_local_utm_request_path(@request), status: :see_other
  end

  def cancel
    Gatekeeper::LocalUtmProvisioning.cancel!(actor: current_user, request: @request)
    redirect_to dashboard_local_utm_request_path(@request), status: :see_other
  end

  private

  def load_request
    @request = Gatekeeper::LocalUtmProvisioning.scope(current_user).find(params[:id])
  end
end

