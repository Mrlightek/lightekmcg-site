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
    @checkable_nodes = @maintenance_review[:findings].reject { |row| %w[inactive outside_owned_scope monitoring_unavailable management_unavailable].include?(row[:assessment]) }
    @check_request_key = SecureRandom.uuid
    @provisioning_requests = ProvisioningRequest.where(owner: current_user)
      .where("metadata -> 'native_cloud_provisioning' IS NOT NULL").order(id: :desc).limit(20)
    @linkable_devices = NetworkManagedDevice.where(owner: current_user, device_type: "server", managed_monitoring_enabled: true)
      .where.not(enrolled_at: nil).where.not(status: "retired").order(:name)
  end

  # The guide is a read-only catalog screen. No provider allocation or
  # maintenance action is performed by opening it.
  def setup
    @inputs = {}
    @request_key = SecureRandom.uuid
    load_setup_catalog
  end

  def prepare_server
    @inputs = params.permit(:label, :region, :plan, :image, :budget_usd, :enroll).to_h
    @request_key = params[:request_key].to_s
    budget = @inputs["budget_usd"].to_s
    raise ArgumentError, "Enter a positive monthly budget in USD, with at most two decimal places." unless budget.match?(/\A\d{1,4}(?:\.\d{1,2})?\z/)
    cents = (BigDecimal(budget) * 100).to_i
    raise ArgumentError, "Enter a positive monthly budget." unless cents.positive?
    raise ArgumentError, "Invalid enrollment choice." unless [nil, "1"].include?(@inputs["enroll"])
    inputs = @inputs.slice("label", "region", "plan", "image").merge("provider" => "linode", "budget" => cents)
    inputs["enroll"] = "and enroll" if @inputs["enroll"] == "1"
    unless %w[label region plan image].all? { |key| inputs[key].present? }
      raise ArgumentError, "Choose a server name, location, size and operating system."
    end
    request = Gatekeeper::CloudProvisioning.prepare!(actor: current_user, inputs: inputs, request_key: @request_key)
    message = request.execution_status == "awaiting_approval" ? "Server plan ready. Nothing has been purchased." : "Existing server setup request found. Review its current status."
    redirect_to dashboard_provisioning_request_path(request), status: :see_other, notice: message
  rescue ArgumentError => error
    @setup_error = error.message
    @request_key = SecureRandom.uuid unless @request_key.match?(/\A[0-9a-f-]{36}\z/i)
    load_setup_catalog
    render :setup, status: :unprocessable_entity
  end

  def prepare_action
    action = params.require(:action_code).to_s
    raise ArgumentError, "Choose a supported check." unless Gatekeeper::CloudActions::CHECKS.key?(action)
    operation = Gatekeeper::CloudActions.prepare!(actor: current_user, node_id: params.require(:node_id),
      action: action, request_key: params.require(:request_key))
    message = operation.status == "queued" ? "Check prepared for your approval. Nothing has run yet." : "Existing check found. Review its current receipt."
    redirect_to dashboard_cloud_fleet_path(anchor: "cloud-action-#{operation.id}"), status: :see_other, notice: message
  rescue ArgumentError
    redirect_to dashboard_cloud_fleet_path(anchor: "cloud-checks"), status: :see_other,
      alert: "Could not prepare this check. Choose an owned server with current agent telemetry and try again."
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

  private

  def load_setup_catalog
    @catalog = Gatekeeper::CloudProvisioning.catalog!(actor: current_user)
    @regions = @catalog.fetch("regions").select { |row| row["status"] == "ok" }
    @plans = @catalog.fetch("plans").select { |row| row["monthly_cents"].is_a?(Integer) && row["monthly_cents"].positive? }
    @images = @catalog.fetch("images").select { |row| row["status"] == "available" }
    @enrollment_available = begin
      Gatekeeper::CloudBootstrap.configuration!
      @regions.any? { |row| Array(row["capabilities"]).include?("Metadata") } &&
        @images.any? { |row| row["id"] == "linode/ubuntu24.04" && Array(row["capabilities"]).include?("cloud-init") }
    rescue ArgumentError
      false
    end
  rescue ArgumentError
    @catalog_error = "The Linode catalog is not available. Check your provider connection in Providers and try again. No server was purchased."
  end
end
