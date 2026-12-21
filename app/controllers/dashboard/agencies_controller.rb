class Dashboard::AgenciesController < ApplicationController
  layout "dymond_dash/layouts/dymond_dash"
  protect_from_forgery with: :exception
  before_action :require_agency_access!
  after_action :record_onboarding_dashboard, only: :index
  rate_limit to: 5, within: 3.minutes, only: :send_setup_invitation
  rate_limit to: 3, within: 1.hour, only: :request_onboarding_email
  def index
    response.headers["Cache-Control"] = "private, no-store"
    @agencies = agency_scope.includes(:agency_profile, :agency).order(:email_address)
    @agency = if params[:agency_id].present?
      @agencies.find(params[:agency_id])
    else
      @agencies.find_by(id: current_user.id) || @agencies.first
    end
    return unless @agency

    @child_agencies = @agencies.where(agency_id: @agency.id)

    if @agency == current_user && current_user.white_label? && Current.session.connect_delegation.blank?
      @paid_trial = NevaehOnboarding::StandingAssignment.paid_trial(current_user)
      @branded_mailbox = NevaehOnboarding::StandingAssignment.branded_mailbox(current_user) if @paid_trial
      @needs_email_confirmation = @paid_trial && !@branded_mailbox &&
        !NevaehOnboarding::StandingAssignment.email_verified?(@paid_trial, current_user)
    end

    clients = @agency.agency_clients.where(role: "client").order(:email_address)
    @selected_client = clients.find(params[:client_id]) if params[:client_id].present?
    query = params[:q].to_s.strip.first(100)
    clients = clients.where("LOWER(email_address) LIKE ?", "%#{User.sanitize_sql_like(query.downcase)}%") if query.present?
    @clients = clients.limit(100)
    if @selected_client
      @client_sites = LightekAgency::Access.sites_for(current_user)
        .where(id: LightekSettings::WebsiteIdentity.sites_for(@selected_client).select(:id)).order(:name)
      @client_installations = LightekCommerce::Installations.scope_for(current_user, operator: current_user.role == "super_admin")
        .where(hosting_owner_id: @selected_client.id).order(created_at: :desc).limit(10)
        .map { |order| [ order, LightekCommerce::Installations.summary(order) ] }
    end
  end
  def request_onboarding_email
    trial = NevaehOnboarding::StandingAssignment.paid_trial(current_user) if Current.session.connect_delegation.blank?
    return head :forbidden unless trial && !current_user.password_setup_required? && trial.billing_site.host == request.host

    return redirect_to dashboard_agencies_path, status: :see_other if NevaehOnboarding::StandingAssignment.branded_mailbox(current_user)

    origin = "https://#{trial.billing_site.host}"
    if MemberEmailMailer.confirmation(current_user, origin).deliver_later
      redirect_to dashboard_agencies_path, notice: "Check your sign-in email for the confirmation link.", status: :see_other
    else
      redirect_to dashboard_agencies_path, alert: "Confirmation could not be queued. Please try again.", status: :see_other
    end
  end

  def create
    User.transaction do
      scope = current_user.role == "super_admin" ? User.where(role: "client") : current_user.agency_clients.where(role: "client")
      user = scope.lock.find(params.require(:user_id))
      if defined?(LightekAgency::Trial) && LightekAgency::Trial.table_exists? && LightekAgency::Trial.exists?(prospect_id: user.id)
        return redirect_to dashboard_agencies_path, alert: "This agency trial activates through its annual checkout."
      end
      user.update!(role: "white_label", agency: user.agency || current_user)
      user.create_agency_profile!(brand_name: params.require(:brand_name))
      if defined?(LightekPeople::Lifecycle) && LightekPeople::LifecycleCase.table_exists?
        LightekPeople::Lifecycle.new(actor: current_user, employer: user.agency).start!(kind: "agency_onboarding", subject: user)
      end
    end
    redirect_to dashboard_agencies_path, notice: "White label agency enabled."
  rescue ActiveRecord::RecordInvalid => error
    redirect_to dashboard_agencies_path, alert: error.record.errors.full_messages.to_sentence
  end
  def update
    user = agency_scope.find(params[:id])
    profile = user.agency_profile || user.build_agency_profile
    profile.update!(params.require(:agency_profile).permit(:brand_name, :logo_url, :support_email, :accent_color))
    redirect_to dashboard_agencies_path(agency_id: user.id), notice: "Agency branding saved."
  rescue ActiveRecord::RecordInvalid => error
    redirect_to dashboard_agencies_path(agency_id: user&.id), alert: error.record.errors.full_messages.to_sentence
  end
  def update_terms
    user = agency_scope.find(params[:id])
    raise CanCan::AccessDenied unless current_user.role == "super_admin" || user.agency_id == current_user.id
    user.with_lock do
      user.update!(upstream_share_bps: params.require(:upstream_share_bps))
      validate_upstream_shares!(user.managed_account_ids)
    end
    redirect_to dashboard_agencies_path(agency_id: user.id), notice: "Revenue terms saved for future purchases. Existing orders and subscriptions keep their agreed terms."
  rescue ActiveRecord::RecordInvalid, ArgumentError => error
    redirect_to dashboard_agencies_path(agency_id: user&.id), alert: error.message
  end

  def attach_to_lightek
    raise CanCan::AccessDenied unless current_user.role == "super_admin"

    agency = agency_scope.find(params[:id])
    agency.with_lock do
      raise ArgumentError, "This agency already has a parent." if agency.agency_id

      agency.update!(agency: current_user)
      validate_upstream_shares!(agency.descendant_account_ids)
    end
    redirect_to dashboard_agencies_path(agency_id: agency.id), notice: "Agency added to your Lightek branch.", status: :see_other
  rescue ActiveRecord::RecordInvalid, ArgumentError => error
    redirect_to dashboard_agencies_path(agency_id: agency&.id), alert: error.message, status: :see_other
  end
  def create_client
    agency = agency_scope.find(params[:id])
    values = params.require(:client).permit(:first_name, :last_name, :email_address)
    client = agency.agency_clients.create!(values.merge(role: "client", password_setup_required: true, password: SecureRandom.urlsafe_base64(36)))
    if client.password_setup_invitation_error
      redirect_to dashboard_agencies_path(agency_id: agency.id, client_id: client.id, anchor: "client-setup"), alert: "Client account created, but invitation could not be queued. Use Send setup invitation to retry."
    else
      redirect_to dashboard_agencies_path(agency_id: agency.id, client_id: client.id, anchor: "client-setup"), notice: "Client account created. A first-password invitation is queued for the client."
    end
  rescue ActiveRecord::RecordInvalid => error
    redirect_to dashboard_agencies_path(agency_id: agency&.id), alert: error.record.errors.full_messages.to_sentence
  end
  def send_setup_invitation
    agency = agency_scope.find(params[:id])
    client = agency.agency_clients.find(params.require(:client_id))
    begin
      client.send_password_setup_invitation!
    rescue ArgumentError
      raise
    rescue StandardError => error
      Rails.logger.warn("[Account setup] resend failed user=#{client.id} #{error.class}")
      return redirect_to dashboard_agencies_path(agency_id: agency.id, client_id: client.id, anchor: "client-setup"), alert: "Invitation could not be queued. The account is preserved; retry when mail workers are available."
    end
    redirect_to dashboard_agencies_path(agency_id: agency.id, client_id: client.id, anchor: "client-setup"), notice: "Password setup invitation queued for the client."
  rescue ArgumentError
    redirect_to dashboard_agencies_path(agency_id: agency.id, client_id: client.id, anchor: "client-setup"), alert: "This account already has a chosen password. Its owner can use Forgot password."
  end
  private

  def validate_upstream_shares!(account_ids)
    User.where(id: account_ids).find_each do |account|
      terms = LightekCommerce::RevenueSharing.snapshot_for(account)
      raise ArgumentError, "Combined upstream shares exceed 100%" if terms.sum { |row| row.fetch("basis_points") } > 10_000
    end
  end

  def record_onboarding_dashboard
    return unless response.successful? && @agency == current_user && Current.session.connect_delegation.blank?
    return unless current_user.white_label? && NevaehOnboardingCase.table_exists?

    NevaehOnboarding::StandingAssignment.record_dashboard!(current_user)
  rescue StandardError => error
    Rails.logger.error("[Nevaeh onboarding] Dashboard receipt failed: #{error.class}")
  end

  def require_agency_access!
    return head(:forbidden) unless current_user&.role.in?(%w[super_admin white_label]) && (!defined?(LightekPeople::LifecycleAccess) || LightekPeople::LifecycleAccess.active?(current_user))
    head :forbidden if defined?(LightekPeople::LifecycleAccess) && !LightekPeople::LifecycleAccess.agency_ready?(current_user) && !action_name.in?(%w[index update])
  end
  def agency_scope
    current_user.role == "super_admin" ? User.where(role: "white_label") : User.where(id: current_user.managed_account_ids, role: "white_label")
  end
end
