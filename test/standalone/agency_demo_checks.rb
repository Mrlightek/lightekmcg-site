require_relative "enterprise_onboarding_checks"
ActiveRecord::Schema.define do
  add_column :dymond_site_sites, :active_template_id, :integer
  create_table(:dymond_site_site_templates) { |t| t.string :key; t.string :name; t.boolean :preset; t.string :description; t.json :settings, default: {} }
  create_table(:dymond_site_pages) { |t| t.integer :site_id; t.string :title; t.string :slug; t.integer :position; t.boolean :published, default: false }
  create_table(:dymond_site_sections) { |t| t.integer :page_id; t.string :kind; t.integer :position; t.json :data, default: {} }
  create_table(:user_feature_entitlements) { |t| t.integer :user_id; t.string :feature_slug; t.string :source; t.boolean :active, default: true; t.datetime :revoked_at }
  create_table(:lightek_commerce_products) { |t| t.integer :site_id; t.string :name; t.string :product_type; t.boolean :published; t.integer :subscription_plan_id; t.integer :price_cents; t.string :billing_interval }
  create_table(:lightek_pwa_platform_operators) { |t| t.references :site; t.references :operator; t.timestamps }
  add_column :lightek_commerce_orders, :hosting_owner_id, :integer
  add_column :lightek_commerce_orders, :payment_reference, :string
  add_column :lightek_commerce_orders, :provisioning_state, :string
  create_table(:lightek_commerce_order_items) do |t|
    t.references :order
    t.references :product
    t.string :name
    t.integer :quantity
    t.integer :unit_price_cents
    t.integer :line_total_cents
    t.json :purchase_snapshot
  end
end
require ROOT.join("app/models/lightek_commerce/order_item")
module DymondSite
  class SiteTemplate < ApplicationRecord
    self.table_name = "dymond_site_site_templates"
  end
  class Page < ApplicationRecord
    self.table_name = "dymond_site_pages"
    belongs_to :site, class_name: "DymondSite::Site"
    has_many :sections, class_name: "DymondSite::Section", dependent: :destroy
    scope :published, -> { where(published: true) }
  end
  class Section < ApplicationRecord
    self.table_name = "dymond_site_sections"
    belongs_to :page, class_name: "DymondSite::Page"
  end
  class Site
    belongs_to :active_template, class_name: "DymondSite::SiteTemplate", optional: true
    has_many :pages, class_name: "DymondSite::Page", dependent: :destroy
    def nav_menu = nil
  end
end
class User
  def bank_accounts = User.none
  def invoices = User.none
  def payouts = User.none
  def subscription = nil
end
module LightekCommerce
  class Product < ApplicationRecord
    self.table_name = "lightek_commerce_products"
    belongs_to :site, class_name: "DymondSite::Site"
    scope :visible, -> { where(published: true) }
  end
  class Order
    belongs_to :hosting_owner, class_name: "User", optional: true
    belongs_to :site, class_name: "DymondSite::Site", optional: true
    has_many :items, class_name: "LightekCommerce::OrderItem"
  end
end
ActiveRecord::Base.connection.add_column(:lightek_commerce_orders, :site_id, :integer) unless ActiveRecord::Base.connection.column_exists?(:lightek_commerce_orders, :site_id)
LightekCommerce::Order.reset_column_information
DymondSite::Site.reset_column_information
require ROOT.join("app/services/lightek_design/catalog")
require ROOT.join("app/services/lightek_design/website_designs")
require ROOT.join("app/services/lightek_design/agency_portfolio")
require ROOT.join("app/services/lightek_agency/demo_tours")
require ROOT.join("app/services/lightek_agency/workspace_preview")
require ROOT.join("app/models/lightek_pwa/platform_operator")
require ROOT.join("app/models/user_feature_entitlement")
%w[demo_setting demo_request].each { |file| require ROOT.join("app/models/lightek_agency/#{file}") }
ActiveRecord::Schema.define do
  create_table(:lightek_growth_links) { |t| t.references :site; t.references :campaign; t.string :token }
  create_table(:lightek_growth_visits) { |t| t.references :site; t.references :link; t.string :token; t.timestamps }
end
require ROOT.join("db/migrate/20261122125000_add_growth_attribution_to_demo_requests")
AddGrowthAttributionToDemoRequests.new.migrate(:up)
require ROOT.join("app/models/lightek_growth/link")
require ROOT.join("app/models/lightek_growth/visit")
require ROOT.join("app/services/lightek_growth/tracking")
require ROOT.join("app/services/lightek_growth/demo_showcase")
LightekAgency::DemoRequest.generated_token_verifier = User.generated_token_verifier
%w[demo_content demo_upgrade demo_cleanup].each { |file| require ROOT.join("app/services/lightek_agency/#{file}") }
class ApplicationJob
  def self.retry_on(*) = nil
end
%w[demo_cleanup_job demo_sweep_job].each { |file| require ROOT.join("app/jobs/lightek_agency/#{file}") }
require ROOT.join("app/mailers/lightek_agency/demo_request_mailer")
module LightekCommerce
  class InstallationCheckout
    class Invalid < StandardError; end
    def self.reserve!(**) = raise("Replace payment boundary in this fixture")
  end
  class StripeCheckout
    class Unavailable < StandardError; end
    def self.start!(**) = raise("Replace Stripe boundary in this fixture")
  end
  class OrderPlacement
    class Invalid < StandardError; end
  end
end

require ROOT.join("app/controllers/dashboard/demos_controller")
require ROOT.join("app/controllers/demo_requests_controller")
require ROOT.join("db/migrate/20261122134000_create_lightek_experiments")
CreateLightekExperiments.new.migrate(:up)
%w[experiment assignment outcome].each { |file| require ROOT.join("app/models/lightek_experiments/#{file}") }
%w[surfaces experience].each { |file| require ROOT.join("app/services/lightek_experiments/#{file}") }
require ROOT.join("app/controllers/concerns/lightek_experiments/controller_methods")
DemoRequestsController.include(LightekExperiments::ControllerMethods)
Dashboard::DemosController.layout false
DemoRequestsController.layout false

class AgencyDemoChecks < EnterpriseOnboardingChecks
  def self.runnable_methods = public_instance_methods.grep(/^test_demo_/).map(&:to_s)
  def setup
    [ LightekExperiments::Outcome, LightekExperiments::Assignment, LightekExperiments::Experiment ].each(&:delete_all)
    LightekPwa::PlatformOperator.delete_all
    LightekCommerce::OrderItem.delete_all
    super
    DymondSite::Section.delete_all; DymondSite::Page.delete_all
    LightekCommerce::Product.delete_all; UserFeatureEntitlement.delete_all
    LightekAgency::DemoCleanupJob.enqueued = []
    @agency_site = DymondSite::Site.create!(tenant: @employer, name: "Agency site", host: "example.test")
    @product = LightekCommerce::Product.create!(site: @agency_site, name: "Full instance", published: true,
      product_type: "lightek_instance", subscription_plan_id: 1, price_cents: 10000, billing_interval: "month")
    @setting = LightekAgency::DemoSetting.create!(agency: @employer, public_site: @agency_site, public_enabled: true, upgrade_product: @product)
  end
  def make_demo
    LightekAgency::Demos.create!(agency: @employer, values: { first_name: "Demo", last_name: "Client", email_address: "demo-#{SecureRandom.hex(3)}@example.test" })
  end
  def test_demo_email_links_keep_the_duration_set_when_issued
    client = pending_user
    setting = AccountSetupSetting.create!(id: 1, link_minutes: 60)
    original = PasswordsMailer.reset(client).message
    assert_includes original.text_part.decoded, "1 hour"
    url = Nokogiri::HTML(original.html_part.decoded).at_css("a")["href"]

    setting.update!(link_minutes: 4320)
    renewed = PasswordsMailer.reset(client).message
    assert_includes renewed.text_part.decoded, "72 hours"
    renewed_url = Nokogiri::HTML(renewed.html_part.decoded).at_css("a")["href"]
    refute_includes PasswordsMailer.reset(@employer).message.text_part.decoded, "72 hours"

    travel 59.minutes
    get url
    assert_response :success
    travel 2.minutes
    get url
    assert_redirected_to new_password_path
    get renewed_url
    assert_response :success
  end

  def test_demo_upgrade_picker_includes_storefronts_bound_to_a_platform_operator
    operator = User.create!(email_address: "demo-operator@example.test", role: "super_admin")
    storefront = DymondSite::Site.create!(tenant: @other, name: "Platform storefront", host: "platform-store.test")
    product = @product.dup
    product.update!(site: storefront)

    refute LightekAgency::Demos.upgrade_products(@employer).exists?(id: product.id)

    binding = LightekPwa::PlatformOperator.create!(site: storefront, operator: operator)
    assert LightekAgency::Demos.upgrade_products(@employer).exists?(id: product.id)
    assert @setting.update(upgrade_product: product)

    product.update!(published: false)
    refute LightekAgency::Demos.upgrade_products(@employer).exists?(id: product.id)
    product.update!(published: true)
    binding.update!(operator: @employer)
    refute LightekAgency::Demos.upgrade_products(@employer).exists?(id: product.id)
  end
  def test_demo_is_local_scoped_timed_and_invites_a_client_without_admin_escalation
    before = GatekeeperNode.count
    demo = make_demo
    assert_equal "client", demo.client.role
    assert LightekAgency::Demos.feature_available?(demo.client, "studio")
    refute LightekAgency::Demos.feature_available?(demo.client, "vault")
    assert_equal @employer.id, demo.client.agency_id
    assert_equal demo.client, demo.site.tenant
    assert_equal demo.public_id, demo.site.manifest["agency_demo"]
    assert_equal 1, demo.site.pages.count
    assert_in_delta 14.days.from_now.to_i, demo.expires_at.to_i, 2
    assert_includes LightekAgency::DemoCleanupJob.enqueued, [ demo.id ]
    assert_equal before, GatekeeperNode.count
    assert ActiveJob::Base.queue_adapter.enqueued_jobs.any?
  end
  def test_demo_expiry_blocks_site_access_before_cleanup_runs
    demo = make_demo
    assert LightekSettings::WebsiteIdentity.sites_for(demo.client).exists?(id: demo.site_id)
    travel 15.days
    refute demo.reload.active?
    refute LightekAgency::Demos.feature_available?(demo.client, "studio")
    refute LightekSettings::WebsiteIdentity.sites_for(demo.client).exists?(id: demo.site_id)
    refute LightekAgency::Access.sites_for(demo.client).exists?(id: demo.site_id)
  end
  def test_demo_selects_a_tour_and_prepares_portfolio_drafts_only_for_that_workspace
    assert_nil make_demo.site.manifest["agency_demo_tour"]
    portfolio = LightekAgency::Demos.create!(agency: @employer, values: {
      first_name: "Portfolio", last_name: "Client", email_address: "portfolio@example.test", tour: "portfolio"
    })
    marketing = LightekAgency::Demos.create!(agency: @employer, values: {
      first_name: "Marketing", last_name: "Client", email_address: "marketing@example.test", tour: "campaign_delivery"
    })
    migration = LightekAgency::Demos.create!(agency: @employer, values: {
      first_name: "Migration", last_name: "Client", email_address: "migration@example.test", tour: "client_migration"
    })
    assert_equal "portfolio", portfolio.site.manifest["agency_demo_tour"]
    assert_equal "campaign_delivery", marketing.site.manifest["agency_demo_tour"]
    assert_equal "client_migration", migration.site.manifest["agency_demo_tour"]
    assert_equal 3, LightekDesign::AgencyPortfolio.projects(site: portfolio.site, draft: true).size
    assert portfolio.site.pages.exists?(slug: "work")
    refute marketing.site.pages.exists?(slug: "work")
    refute migration.site.pages.exists?(slug: "work")
    refute portfolio.site.pages.where(published: true).exists?
    assert_raises(LightekAgency::Demos::Invalid) do
      LightekAgency::Demos.create!(agency: @employer, values: { tour: "unknown" })
    end
  end
  def test_demo_cannot_attach_another_agencys_client_or_exceed_capacity
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::Demos.create!(agency: @employer, existing_client: @other, values: {}) }
    @setting.update!(max_active: 1)
    make_demo
    assert_raises(LightekAgency::Demos::Invalid) { make_demo }
  end
  def test_demo_public_request_queues_email_without_allocating_and_requires_confirmation
    before = LightekAgency::Demo.count
    link_id = LightekGrowth::Link.insert!({ site_id: @agency_site.id, campaign_id: 91, token: SecureRandom.hex(16) }, returning: [ :id ]).rows.first.first
    visit = LightekGrowth::Visit.create!(site: @agency_site, link_id: link_id)
    LightekGrowth::Tracking.stub(:from_request, ->(site:, **_args) { assert_equal @agency_site, site; visit }) do
      post request_demo_path, params: { demo_request: { first_name: "Public", last_name: "Client", email_address: "public@example.test" } }
    end
    assert_redirected_to request_demo_path
    request = LightekAgency::DemoRequest.last
    assert_equal visit.id, request.growth_visit_id
    assert_equal({ visits: 1, requests: 1, activated: 0, paid: 0 }, LightekGrowth::DemoShowcase.funnel(@agency_site, 91))
    assert_equal before, LightekAgency::Demo.count
    assert ActiveJob::Base.queue_adapter.enqueued_jobs.any?
    token = request.generate_token_for(:confirmation)
    get confirm_demo_request_path(token)
    assert_response :success
    assert_equal before, LightekAgency::Demo.count
    post activate_demo_request_path(token)
    assert_response :redirect
    assert_match %r{/account/setup/}, response.location
    assert_equal before + 1, LightekAgency::Demo.count
    assert_equal "activated", request.reload.status
    assert_equal({ visits: 1, requests: 1, activated: 1, paid: 0 }, LightekGrowth::DemoShowcase.funnel(@agency_site, 91))
    assert_raises(ActiveSupport::MessageVerifier::InvalidSignature) { LightekAgency::DemoRequest.find_by_token_for!(:confirmation, token) }
  end
  def test_demo_request_form_assigns_a_browser_and_records_the_saved_request
    row = LightekExperiments::Experiment.create!(site: @agency_site, created_by: @employer, name: "Demo signup copy",
      surface: "demo_request", control: "Get started", challenger: "See my demo")
    get request_demo_path
    assert_response :success
    assignment = row.assignments.sole
    assert_includes response.body, row.copy_for(assignment.arm)
    assert_equal "private, no-store", response.headers["Cache-Control"]
    get request_demo_path
    assert_includes response.body, row.copy_for(assignment.arm)
    assert_equal 1, row.assignments.count
    post request_demo_path, params: { demo_request: { first_name: "Sample", last_name: "Prospect", email_address: "ab@example.test" } }
    assert_redirected_to request_demo_path
    request = LightekAgency::DemoRequest.find_by!(email_address: "ab@example.test")
    assert_equal [ "demo_request", request.id ], assignment.outcomes.sole.attributes.values_at("event", "record_id")
  end

  def test_demo_public_existing_identity_cannot_be_claimed_or_reparented
    request = LightekAgency::DemoRequest.create!(agency: @employer, first_name: "Other", last_name: "Owner", email_address: @other.email_address)
    token = request.generate_token_for(:confirmation)
    post activate_demo_request_path(token)
    assert_redirected_to new_session_path(return_to: confirm_demo_request_path(token))
    assert_nil @other.reload.agency_id
    assert_nil request.reload.demo
  end
  def test_demo_public_requests_are_bound_to_the_enabled_agency_hostname
    request = LightekAgency::DemoRequest.create!(agency: @employer, first_name: "New", last_name: "Person", email_address: "new@example.test")
    @setting.update!(public_enabled: false)
    assert_raises(ActiveRecord::RecordNotFound) { post activate_demo_request_path(request.generate_token_for(:confirmation)) }
    assert_equal 0, LightekAgency::Demo.count
  end
  def test_demo_upgrade_snapshot_is_scoped_and_import_is_idempotent
    demo = make_demo
    content = LightekAgency::DemoContent.export(demo)
    refute_includes JSON.generate(content), "password"
    refute_includes JSON.generate(content), @agency_site.host
    target = DymondSite::Site.create!(tenant: @other, name: "New instance", host: "new.example.test", manifest: { "lightek_website_bootstrap" => 1 })
    digest = LightekAgency::DemoContent.install!(site: target, content: content)
    assert_equal digest, target.reload.manifest["demo_content_digest"]
    assert_equal demo.site.pages.first.sections.first.data, target.pages.first.sections.first.data
    target.pages.first.update!(title: "Owner edit")
    LightekAgency::DemoContent.install!(site: target, content: content)
    assert_equal "Owner edit", target.pages.first.reload.title
    assert_raises(ArgumentError) { LightekAgency::DemoContent.install!(site: target, content: content.merge("name" => "Changed")) }
  end
  def test_demo_upgrade_requires_owner_payment_and_verified_readiness_before_cleanup
    demo = make_demo
    order = LightekCommerce::Order.create!(customer_email: demo.client.email_address, hosting_owner: demo.client,
      agency_demo_id: demo.id, demo_content: LightekAgency::DemoContent.export(demo), status: "pending_payment")
    demo.update!(upgrade_order: order)
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::DemoUpgrade.content_for(order) }
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::DemoUpgrade.reserve!(demo: demo, actor: @other, checkout_key: SecureRandom.uuid) }
    order.update!(status: "paid", paid_at: Time.current, provisioning_state: "failed")
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::DemoUpgrade.complete!(order) }
    LightekAgency::DemoCleanup.call!(demo)
    assert demo.reload.site
    order.update!(provisioning_state: "ready", provisioned_at: Time.current)
    LightekAgency::DemoUpgrade.complete!(order)
    LightekAgency::DemoCleanupJob.new.perform(demo.id)
    assert demo.reload.cleaned_at
    assert_equal "converted", demo.status
    assert User.exists?(id: order.hosting_owner_id), "Paid client portal identity must remain"
    assert LightekCommerce::Order.exists?(id: order.id)
  end
  def test_demo_upgrade_reuses_one_order_and_freezes_only_the_owners_website
    demo = make_demo
    actor = demo.client
    order = LightekCommerce::Order.create!(customer_email: actor.email_address, status: "pending_payment")
    calls = 0
    LightekCommerce::InstallationCheckout.stub(:reserve!, ->(**args) {
      calls += 1
      assert_equal actor.id, args.fetch(:actor).id
      assert_equal @product.id, args.fetch(:product).id
      order
    }) do
      first = LightekAgency::DemoUpgrade.reserve!(demo: demo, actor: actor, checkout_key: SecureRandom.uuid)
      second = LightekAgency::DemoUpgrade.reserve!(demo: demo, actor: actor, checkout_key: SecureRandom.uuid)
      assert_equal first.id, second.id
    end
    assert_equal 1, calls
    assert_equal demo.id, order.reload.agency_demo_id
    assert_equal actor.id, order.hosting_owner_id
    assert_equal demo.public_id, order.demo_content["demo_id"]
    assert_equal "upgrading", demo.reload.status
  end

  def test_demo_upgrade_reuses_the_order_price_after_the_configured_package_changes
    demo = make_demo
    client = demo.client
    client.update!(password: "fixture-password", password_setup_required: false)
    login(client)

    get dashboard_demo_path(demo)
    offer_key = css_select('input[name="offer_key"]').sole["value"]
    assert_select "strong", text: "Full instance"
    assert_includes response.body, "$100.00 / Month"

    order = LightekCommerce::Order.create!(customer_email: client.email_address, status: "pending_payment")
    order.items.create!(product: @product, name: @product.name, quantity: 1, unit_price_cents: 10000,
      line_total_cents: 10000, purchase_snapshot: { "billing_interval" => "month" })
    checkout = ->(order:, **) do
      assert_equal demo.reload.upgrade_order_id, order.id
      Struct.new(:url).new("https://checkout.example.test/demo")
    end

    LightekCommerce::StripeCheckout.stub(:start!, checkout) do
      LightekCommerce::InstallationCheckout.stub(:reserve!, order) do
        post upgrade_dashboard_demo_path(demo), params: { checkout_key: SecureRandom.uuid, offer_key: offer_key }
        assert_redirected_to "https://checkout.example.test/demo"
      end

      replacement = @product.dup
      replacement.update!(name: "Replacement instance", price_cents: 19900, billing_interval: "year")
      @setting.update!(upgrade_product: replacement)
      @product.update!(name: "Renamed instance", published: false, price_cents: 12900)

      get dashboard_demo_path(demo)
      assert_select "strong", text: "Full instance"
      assert_includes response.body, "$100.00 / Month"
      assert_select "form[action=?]", upgrade_dashboard_demo_path(demo), count: 1
      assert_includes response.body, "Resume checkout"
      refute_includes response.body, "Replacement instance"
      assert_equal offer_key, css_select('input[name="offer_key"]').sole["value"]

      post upgrade_dashboard_demo_path(demo), params: { checkout_key: SecureRandom.uuid, offer_key: offer_key }
      assert_redirected_to "https://checkout.example.test/demo"
      assert_equal order.id, demo.reload.upgrade_order_id
    end
  end

  def test_demo_upgrade_hides_unpublished_packages_and_handles_stale_forms
    demo = make_demo
    client = demo.client
    client.update!(password: "fixture-password", password_setup_required: false)
    login(client)
    get dashboard_demo_path(demo)
    offer_key = css_select('input[name="offer_key"]').sole["value"]

    @product.update!(published: false)
    get dashboard_demo_path(demo)
    assert_select "form[action=?]", upgrade_dashboard_demo_path(demo), count: 0
    assert_includes response.body, "Ask your agency to configure a paid upgrade package."

    post upgrade_dashboard_demo_path(demo), params: { checkout_key: SecureRandom.uuid, offer_key: offer_key }
    assert_redirected_to dashboard_demo_path(demo)
    assert_includes flash[:alert], "This upgrade package is unavailable"
    assert_nil demo.reload.upgrade_order_id
  end

  def test_demo_upgrade_rejects_a_price_change_between_view_and_reservation
    demo = make_demo
    offer = LightekAgency::DemoUpgrade.offer_for(demo)
    @product.update!(price_cents: 14900)
    reserve = ->(**) do
      order = LightekCommerce::Order.create!(customer_email: demo.client.email_address, status: "pending_payment")
      order.items.create!(product: @product, name: @product.name, quantity: 1, unit_price_cents: 14900,
        line_total_cents: 14900, purchase_snapshot: { "billing_interval" => "month" })
      order
    end

    LightekCommerce::InstallationCheckout.stub(:reserve!, reserve) do
      assert_no_difference("LightekCommerce::Order.count") do
        error = assert_raises(LightekAgency::Demos::Invalid) do
          LightekAgency::DemoUpgrade.reserve!(demo: demo, actor: demo.client, checkout_key: SecureRandom.uuid, expected_offer: offer.key)
        end
        assert_includes error.message, "Your upgrade offer changed"
      end
    end
    assert_nil demo.reload.upgrade_order_id
  end
  def test_demo_public_activation_remains_csrf_protected
    request = LightekAgency::DemoRequest.create!(agency: @employer, first_name: "New", last_name: "Client", email_address: "csrf@example.test")
    DemoRequestsController.allow_forgery_protection = true
    assert_raises(ActionController::InvalidAuthenticityToken) { post activate_demo_request_path(request.generate_token_for(:confirmation)) }
    assert_nil request.reload.demo
  ensure
    DemoRequestsController.allow_forgery_protection = false
  end
  def test_demo_expiry_cleanup_removes_only_its_workspace_and_empty_demo_identity
    demo = make_demo
    site_id = demo.site_id
    client_id = demo.client_id
    LightekAgency::DemoCleanup.call!(demo)
    assert DymondSite::Site.exists?(id: site_id)
    travel 15.days
    LightekAgency::DemoCleanupJob.new.perform(demo.id)
    refute DymondSite::Site.exists?(id: site_id)
    refute User.exists?(id: client_id)
    assert User.exists?(id: @employer.id)
    assert DymondSite::Site.exists?(id: @agency_site.id)
    assert_equal "expired", demo.reload.status
    assert_nil demo.client_id
    LightekAgency::DemoCleanupJob.new.perform(demo.id)
    assert demo.reload.cleaned_at
  end
  def test_demo_sweeper_recovers_missed_jobs_and_side_effects_are_blocked
    demo = make_demo
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::Demos.ensure_live_site!(demo.site) }
    assert LightekAgency::Demos.ensure_live_site!(@agency_site).nil?
    LightekAgency::DemoCleanupJob.enqueued = []
    travel 15.days
    LightekAgency::DemoSweepJob.new.perform
    assert_equal [ [ demo.id ] ], LightekAgency::DemoCleanupJob.enqueued
  end
  def test_demo_preserves_builtin_design_tokens_and_blocks_custom_sections_before_payment
    demo = make_demo
    definition = { "name" => "Fixture", "description" => "Test", "tokens" => { "color_bg" => "#fff" }, "fonts" => {} }
    LightekDesign::Catalog.stub(:designs, { "fixture" => definition }) do
      LightekDesign::WebsiteDesigns.apply!(site: demo.site, design: "fixture")
      demo.site.active_template.update!(settings: demo.site.active_template.settings.merge("tokens" => { "font_heading" => "Georgia" }))
      content = LightekAgency::DemoContent.export(demo)
      target = DymondSite::Site.create!(tenant: @other, name: "Paid", host: "paid.example.test", manifest: { "lightek_website_bootstrap" => 1 })
      LightekAgency::DemoContent.install!(site: target, content: content)
      assert_equal "fixture", target.reload.active_template.settings["lightek_design"]
      assert_equal "Georgia", target.active_template.settings.dig("tokens", "font_heading")
      demo.site.pages.first.sections.create!(kind: "ld_123_v1_hero", data: {})
      assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::DemoUpgrade.reserve!(demo: demo, actor: demo.client, checkout_key: SecureRandom.uuid) }
    end
  end
  def test_demo_paid_pending_installation_is_held_after_expiry
    demo = make_demo
    order = LightekCommerce::Order.create!(customer_email: demo.client.email_address, hosting_owner: demo.client, paid_at: Time.current, status: "paid")
    demo.update!(upgrade_order: order)
    travel 15.days
    LightekAgency::DemoCleanup.call!(demo)
    assert demo.reload.site
    assert_nil demo.cleaned_at
  end
  def test_demo_cleanup_stops_on_changed_ownership_or_settled_financial_records
    demo = make_demo
    demo.site.update!(tenant: @other)
    travel 15.days
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::DemoCleanup.call!(demo) }
    assert DymondSite::Site.exists?(id: demo.site_id)
    demo.site.update!(tenant: demo.client)
    LightekCommerce::Order.create!(site: demo.site, paid_at: Time.current, status: "paid")
    assert_raises(LightekAgency::Demos::Invalid) { LightekAgency::DemoCleanup.call!(demo) }
    assert demo.reload.cleanup_error
    assert_nil demo.cleaned_at
  end
  def test_demo_confirmation_mail_uses_the_selected_agency_website
    record = LightekAgency::DemoRequest.create!(agency: @employer, first_name: "Email", last_name: "Client", email_address: "verified@example.test")
    mail = LightekAgency::DemoRequestMailer.confirmation(record.id)
    assert_equal [ "verified@example.test" ], mail.to
    assert_includes mail.text_part.decoded, "https://example.test/request-demo/confirm/"
    refute_includes mail.text_part.decoded, "demo-"
  end
  def test_demo_operator_page_and_client_details_are_scoped
    login(@employer)
    get dashboard_demos_path
    assert_response :success
    assert_select "h1", text: "Let clients try it."
    demo = make_demo
    get dashboard_demo_path(demo)
    assert_response :success
    assert_select '#demo-workspace-tools [data-tour-title="Documents"]'
    assert_select '#demo-workspace-tools [data-tour-title="Team Chat channels & threads"]'
    demo.update!(expires_at: 1.minute.ago)
    get dashboard_demo_path(demo)
    assert_response :success
    assert_select "#demo-workspace-tools", count: 0
    stranger = User.create!(role: "white_label", email_address: "stranger@example.test")
    other_demo = LightekAgency::Demos.create!(agency: stranger, values: { first_name: "Other", last_name: "Client", email_address: "other-demo@example.test" })
    assert_raises(ActiveRecord::RecordNotFound) { get dashboard_demo_path(other_demo) }
  end

  def test_demo_private_appearance_cleanup_keeps_shared_templates
    demo = make_demo
    owned = DymondSite::SiteTemplate.create!(key: "lightek_site_#{demo.site_id}_fixture", name: "Demo appearance", preset: false, settings: { "lightek_site_id" => demo.site_id })
    shared = DymondSite::SiteTemplate.create!(key: "shared", name: "Shared design", preset: true, settings: {})
    demo.site.update!(active_template: owned)
    travel 15.days
    LightekAgency::DemoCleanup.call!(demo)
    refute DymondSite::SiteTemplate.exists?(id: owned.id)
    assert DymondSite::SiteTemplate.exists?(id: shared.id)
  end
  def test_demo_expired_client_keeps_security_access_but_cannot_open_workspace
    demo = make_demo
    demo.client.update!(password: "fixture-password", password_confirmation: "fixture-password", password_setup_required: false)
    login(demo.client)
    demo.update!(expires_at: 1.second.ago)
    get "/after-login"
    assert_redirected_to dashboard_client_home_path
    get identity_security_path
    assert_response :success
  end
end
