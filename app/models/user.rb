# frozen_string_literal: true

class User < ApplicationRecord
  has_many :coding_sessions, dependent: :destroy
  # ── Rails 8 native authentication ─────────────────────────────────────────────
  def access_active?
    access_suspended_at.nil? && (!has_attribute?(:staging_access_expires_at) ||
      staging_access_expires_at.nil? || staging_access_expires_at.future?)
  end

  has_secure_password
  include FirstUsePassword

  # ── Automatically handles generating and regenerating the 'api_token' ─────────────────────────────────────────────
  has_secure_token :api_token

  # ── Normalise email_address before save ─────────────────────────────────────────────
  normalizes :email_address, with: ->(e) { e.strip.downcase }

  # ── Validations ───────────────────────────────────────────────────────────────
  validates :email_address,      presence: true, uniqueness: true,
  format: { with: URI::MailTo::EMAIL_REGEXP }
  validates :first_name, presence: true
  validates :last_name,  presence: true

  ROLES = %w[client white_label employee contractor admin super_admin].freeze
  validates :role, inclusion: { in: ROLES }

  belongs_to :agency, class_name: "User", optional: true
  has_many :agency_clients, class_name: "User", foreign_key: :agency_id, dependent: :restrict_with_error
  has_one :agency_profile, dependent: :destroy
  include AccountHierarchy
  def white_label? = role == "white_label"

  # ── Associations — DymondBank ─────────────────────────────────────────────────
  # A user's internal DymondBank ledger accounts
  has_many :bank_accounts,    class_name: "DymondBank::Account",
  as: :accountable,
  dependent: :restrict_with_error

  # Linked external bank accounts (Plaid)
  has_many :linked_accounts,  class_name: "DymondBank::LinkedAccount",
  as: :linkable,
  dependent: :destroy

  # Subscription plan
  has_one :subscription,     class_name: "DymondBank::Subscription",
  as: :subscriber

  # Invoices billed to this user
  has_many :invoices,         class_name: "DymondBank::Invoice",
  as: :billable

  # Payouts received by this user
  has_many :payouts,          class_name: "DymondBank::Payout",
  as: :recipient

  # Royalty splits this user is entitled to
  has_many :royalty_splits,   class_name: "DymondBank::RoyaltySplit",
  as: :recipient

  # Account plan for DymondDash feature gating
  has_one :account_plan,     class_name: "DymondDash::AccountPlan",
  as: :account

  has_many :organized_susu_groups, class_name: "SusuGroup", foreign_key: :organizer_id, dependent: :destroy
  has_many :susu_memberships, dependent: :destroy
  has_many :susu_groups, through: :susu_memberships
  has_many :susu_contributions, dependent: :destroy

  has_many :feature_entitlements,
           class_name: "UserFeatureEntitlement",
           dependent: :destroy

    has_one :profile,
            dependent: :destroy

    after_create :create_default_lightek_profile



  # ── Helpers ────────────────────────────────────────────────────────────────────
  def full_name
    "#{first_name} #{last_name}".strip
  end

  def initials
    [ first_name.first, last_name.first ].join.upcase
  end

  def admin?       = role.in?(%w[admin super_admin])
  def employee?    = role.in?(%w[employee admin super_admin])
  def client?      = role == "client"
  def contractor?  = role == "contractor"

  # ── DymondDash product entitlements ────────────────────────────────────────
  def can_access_feature?(feature_slug)
    return false unless access_active?
    feature_slug = feature_slug.to_s
    return false if role != "super_admin" && defined?(LightekAgency::PackagePolicy) && !LightekAgency::PackagePolicy.allowed?(self, feature_slug)
    return persisted? if %w[server_instances customer_service].include?(feature_slug)
    return role.in?(%w[super_admin white_label]) if feature_slug == "agency_workspace"
    return role.in?(%w[super_admin admin white_label]) || LightekSettings::WebsiteIdentity.sites_for(self).exists? if feature_slug == "commerce_workspace"

    return true if defined?(LightekAgency::Demos) && LightekAgency::Demos.feature_available?(self, feature_slug)

    # Network and DNS mutation is narrower than ordinary admin access.
    return role == "super_admin" if %w[
      network_control
      compute_provider_management
      infrastructure_catalog
      subscription_plan_management
      provisioning_requests
      release_assurance
      feature_flags
      vault
    ].include?(feature_slug)

    return true if employee? || admin?

    feature_entitlements.active.exists?(feature_slug: feature_slug)
  end

  def grant_feature!(feature_slug, source: "manual")
    entitlement = feature_entitlements.find_or_initialize_by(feature_slug: feature_slug.to_s)
    entitlement.assign_attributes(
      active: true,
      source: source,
      granted_at: entitlement.granted_at || Time.current,
      revoked_at: nil
    )
    entitlement.save!
    entitlement
  end

  def revoke_feature!(feature_slug)
    feature_entitlements.find_by(feature_slug: feature_slug.to_s)&.revoke!
  end

  def susu_entitled?
    employee? || admin? || feature_entitlements.active.exists?(feature_slug: "susu")
  end

  def stripe_connect_ready?
    stripe_connect_account_id.present? &&
      stripe_connect_details_submitted? &&
      stripe_connect_payouts_enabled?
  end

  # ── DymondBank — default linked bank account ───────────────────────────────────
  def default_linked_account
    linked_accounts.active.find_by(is_default: true) ||
    linked_accounts.active.first
  end

  # ── DymondDash — current plan slug for nav gating ─────────────────────────────
  def current_plan_slug
    account_plan&.plan_slug || "starter"
  end

  # ── Sessions (Rails 8 auth) ───────────────────────────────────────────────────
  generates_token_for :email_verification, expires_in: 2.days do
    [ email_address, lightek_email_confirmed_at&.to_i ]
  end

  generates_token_for :password_reset, expires_in: 20.minutes do
    password_salt.last(10)
  end

  has_many :sessions, dependent: :destroy

    private

    def create_default_lightek_profile
      create_profile!(
        handle: "member-#{id}",
        profile_type: "person"
      )
    end
end
