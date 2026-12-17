# frozen_string_literal: true

class Dashboard::CloudFleetController < ApplicationController
  layout "dymond_dash/layouts/dymond_dash"
  protect_from_forgery with: :exception
  before_action { response.set_header("Cache-Control", "private, no-store") }
  before_action { Gatekeeper::CloudFleet.authorize!(current_user) }
  rescue_from LightekPwa::Policy::Denied do |error|
    render plain: error.message, status: :forbidden
  end
  rescue_from ArgumentError, ActiveRecord::RecordInvalid, ActiveRecord::RecordNotFound, ActiveRecord::RecordNotUnique do
    redirect_to dashboard_cloud_fleet_path, alert: "Cloud request rejected. Check the server, ownership, action and confirmation."
  end

  def index
    @fleet = Gatekeeper::CloudFleet.snapshot(actor: current_user)
    @maintenance_review = Gatekeeper::CloudMaintenanceReview.call(actor: current_user)
    @cloud_actions = GatekeeperOperation.where(capability: Gatekeeper::CloudActions::RECORD, requested_by: current_user.email_address)
      .includes(:gatekeeper_node).order(id: :desc).limit(50)
    @maintenance_receipts = ItDeviceMaintenanceAction.where(owner_id: current_user.id, id: @cloud_actions.filter_map { |op| op.result["maintenance_action_id"] }).index_by(&:id)
    @linkable_nodes = GatekeeperNode.where(owner: current_user).where.not(status: Gatekeeper::CloudFleet::INACTIVE).order(:name)
    @linkable_devices = NetworkManagedDevice.where(owner: current_user, device_type: "server", managed_monitoring_enabled: true)
      .where.not(enrolled_at: nil).where.not(status: "retired").order(:name)
  end

  def confirm
    operation = Gatekeeper::CloudActions.confirm!(actor: current_user, operation_id: params.require(:id), confirmation: params.require(:confirmation))
    redirect_to dashboard_cloud_fleet_path(anchor: "cloud-action-#{operation.id}"), notice: "Cloud action: #{operation.result.fetch('state').humanize}. Review the receipt."
  end

  def register
    @registration = Gatekeeper::CloudFleet.register_owned!(actor: current_user, name: params.require(:name), address: params.require(:address))
    render :enrollment, layout: false, status: :created
  end

  def link
    Gatekeeper::CloudFleet.link!(actor: current_user, node_id: params.require(:node_id), device_id: params.require(:device_id))
    redirect_to dashboard_cloud_fleet_path, notice: "Agent linked to its existing server."
  end
end
