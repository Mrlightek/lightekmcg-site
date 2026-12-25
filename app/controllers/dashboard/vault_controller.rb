class Dashboard::VaultController < DymondDash::ApplicationController
  layout "dymond_dash/layouts/dymond_dash"
  before_action :require_super_admin!

  def index
    @secrets = LightekVault::Secret.order(updated_at: :desc)
    @audit_events = LightekVault::AuditEvent.includes(:secret).order(created_at: :desc).limit(30)
    @vault_readiness = LightekVault::Readiness.call
    @active_count = LightekVault::Secret.active.count
    @expiring_count = LightekVault::Secret.expiring_soon.count
  end

  def create
    attrs = params.require(:vault_secret)

    LightekVault::Service.store!(
      name: attrs.fetch(:name),
      slug: attrs.fetch(:slug),
      payload: build_payload(attrs),
      secret_type: attrs.fetch(:secret_type, "credential"),
      provider: attrs[:provider],
      environment: attrs.fetch(:environment, "production"),
      purpose: attrs[:purpose],
      access_policy: {
        "consumers" => split_csv(attrs[:allowed_consumers]),
        "purposes" => split_csv(attrs[:allowed_purposes])
      },
      requested_by: current_user.email_address
    )

    redirect_to dashboard_vault_path,
                notice: "Secret stored in Lightek Vault."
  rescue StandardError => e
    redirect_to dashboard_vault_path, alert: e.message
  end

  def repair_access
    value = params[:master_key].to_s
    value.present? ? LightekVault::MasterKey.restore!(value) : LightekVault::MasterKey.ensure_available!(create_if_empty: true)
    readiness = LightekVault::Readiness.call
    raise LightekVault::MasterKey::ConfigurationError, readiness[:message] unless readiness[:ready]
    redirect_to dashboard_vault_path, notice: "Vault access verified. Existing credentials are preserved."
  rescue LightekVault::MasterKey::ConfigurationError, LightekVault::Crypto::DecryptionError => error
    redirect_to dashboard_vault_path, alert: error.message
  ensure
    value&.clear
  end

  def sync_cloud_os
    result = Gatekeeper::Hosting::BuildSetup.sync_cloud_os!(actor: current_user,
      connection_slug: params.require(:connection_slug), dependency_slug: params.require(:dependency_slug))
    message = result.fetch("status") == "already_configured" ? "Cloud OS CI credentials already configured." : "Cloud OS CI credentials synchronized securely."
    redirect_to dashboard_vault_path, notice: message
  rescue Gatekeeper::Hosting::BuildSetup::CloudOsSyncError => error
    redirect_to dashboard_vault_path, alert: error.message
  rescue Gatekeeper::Hosting::GithubClient::Error, LightekVault::Service::AccessDenied, ActiveRecord::RecordNotFound, ActionController::ParameterMissing
    redirect_to dashboard_vault_path, alert: "Cloud OS sync denied or unavailable. Check the two active Vault records, their policies and the GitHub management credential permissions. No private key is displayed."
  rescue StandardError
    redirect_to dashboard_vault_path, alert: "Cloud OS sync could not be verified. Review Vault audit records and GitHub secret metadata before retrying."
  end

  def disable
    LightekVault::Service.disable!(slug: params.require(:slug), requested_by: current_user.email_address)
    redirect_to dashboard_vault_path, notice: "Secret disabled."
  rescue StandardError => e
    redirect_to dashboard_vault_path, alert: e.message
  end

  private

  def require_super_admin!
    return if current_user&.role == "super_admin"
    redirect_to dymond_dash.dashboard_path, alert: "Super administrator access is required."
  end

  def build_payload(attrs)
    keys = Array(attrs[:payload_keys])
    values = Array(attrs[:payload_values])

    structured = keys.zip(values).each_with_object({}) do |(key, value), payload|
      key = key.to_s.strip
      next if key.blank?

      raise ArgumentError, "Duplicate payload field: #{key}" if payload.key?(key)

      payload[key] = key == "private_key" ? value.to_s.gsub("\\n", "\n") : value.to_s
    end

    return structured if structured.any?

    value = attrs[:payload].to_s
    raise ArgumentError, "Secret payload cannot be blank" if value.blank?

    { "value" => value }
  end

  def split_csv(value)
    value.to_s.split(",").map(&:strip).reject(&:blank?)
  end
end
