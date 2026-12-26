# Real AR transactions, production services/controllers/templates; engine record
# and registry interfaces stand in for the private DymondSite/DymondDash gems.
require_relative "pwa_http_checks"
require "nokogiri"
require_relative "../../app/services/nevaeh_os/command"
require_relative "../../app/services/nevaeh_os/platform_actions"
def Rails.root = Pathname.new(File.expand_path("../..", __dir__))
ActiveRecord::Schema.define do
  add_column :dymond_site_sites, :active_template_id, :integer
  create_table(:lightek_reservation_peers) { |t|t.references :site;t.references :merchant }
  create_table(:dymond_site_site_templates) { |t|t.string :key;t.string :name;t.text :description;t.boolean :preset;t.json :settings, default: {};t.timestamps }
  create_table(:dymond_site_pages) { |t|t.references :site;t.string :title;t.string :slug;t.boolean :published, default: false;t.integer :position;t.timestamps }
  add_index :dymond_site_pages, [ :site_id, :slug ], unique: true
  create_table(:dymond_site_sections) { |t|t.references :page;t.string :kind;t.json :data, default: {};t.integer :position }
  create_table(:dymond_site_nav_menus) { |t|t.references :site;t.string :name }
  create_table(:dymond_site_nav_items) { |t|t.references :nav_menu;t.references :page;t.integer :parent_id;t.string :label;t.string :external_url;t.integer :position }
  add_foreign_key :dymond_site_nav_items, :dymond_site_pages, column: :page_id
  add_foreign_key :dymond_site_nav_items, :dymond_site_nav_items, column: :parent_id
end
ActiveRecord::Schema.define do
  create_table(:gatekeeper_application_templates) { |t|t.string :kind }
  create_table(:gatekeeper_application_launches) { |t|t.string :status }
  create_table(:compute_providers) { |t|t.string :slug }
  create_table(:dymond_bank_subscriptions) { |t|t.string :status }
end
%w[20261028210000_expand_lightek_commerce_products 20261028220000_create_lightek_commerce_product_variants 20261112070000_connect_hosting_agencies_and_commerce 20261112080000_create_platform_shipping 20261118001500_add_hosting_wholesale_prices].each { |name|migrate_session_fixture(name) }
%w[app/models/lightek_commerce/product_variant app/models/lightek_shipping/quote app/services/lightek_shipping/quotes].each { |path|require Rails.root.join(path) }
require Rails.root.join("app/services/gatekeeper/hosting/workspace_plans")
module DymondSite
  class Site
    has_many :pages, class_name: "DymondSite::Page"
    has_one :nav_menu, class_name: "DymondSite::NavMenu"
    belongs_to :active_template, class_name: "DymondSite::SiteTemplate", optional: true
    def theme = nil
    def footer = nil
  end
  class SiteTemplate < ApplicationRecord
    self.table_name="dymond_site_site_templates"
    def tokens = settings.fetch("tokens", {})
  end
  class Page < ApplicationRecord
    self.table_name="dymond_site_pages"
    belongs_to :site, class_name: "DymondSite::Site"
    has_many :sections, class_name: "DymondSite::Section"
    scope :published, -> { where(published: true) }
    def theme = nil
  end
  class Section < ApplicationRecord
    self.table_name="dymond_site_sections"
    belongs_to :page, class_name: "DymondSite::Page"
  end
  class NavMenu < ApplicationRecord
    self.table_name="dymond_site_nav_menus"
    has_many :nav_items, class_name: "DymondSite::NavItem"
    def roots = nav_items.where(parent_id: nil).order(:position)
  end
  class NavItem < ApplicationRecord
    self.table_name="dymond_site_nav_items"
    belongs_to :page, class_name: "DymondSite::Page", optional: true
    def children = self.class.where(parent_id: id)
    def children? = children.exists?
    def href = external_url.presence || (page.slug=="home" ? "/" : "/#{page.slug}")
  end
  module Sections
    class Base
      def self.key(value = nil) = value ? @key=value : @key
      def self.template(*) = nil
      def self.field(name, type, **opts) = (@schema||=[]) << { "name"=>name, "type"=>type.to_s }.merge(opts.stringify_keys)
      def self.schema = @schema || []
      def self.presenter_for(record) = Struct.new(:section, :data).new(record, record.data)
    end
  end
  module SectionRegistry
    @entries={}
    def self.register(klass) = @entries[klass.key]=klass
    def self.find(key) = @entries[key]
  end
end
require Rails.root.join("app/models/concerns/lightek_design/page_navigation_cleanup")
DymondSite::Page.include(LightekDesign::PageNavigationCleanup)
%w[catalog fonts studio_blocks studio_document agency_portfolio content_sections commerce_sections html_document html_import starter_library website_designs studio_context studio_catalog site_theme theme_package html_bindings template_branding].each { |f|require Rails.root.join("app/services/lightek_design/#{f}") }
require Rails.root.join("app/services/lightek_agency/website_releases")
LightekDesign::Catalog.singleton_class.alias_method(:builtin_designs, :designs)
LightekDesign::Catalog.singleton_class.prepend(LightekDesign::StudioCatalog)
LightekDesign::WebsiteDesigns.singleton_class.prepend(LightekDesign::StudioSiteCopies)
LightekDesign::Catalog.register_sections!
require Rails.root.join("app/services/lightek_settings/website_identity")
require Rails.root.join("app/models/lightek_reservations/peer")
require Rails.root.join("app/helpers/lightek_design/studio_helper")
require Rails.root.join("db/migrate/20261112170000_create_lightek_blog_entries")
CreateLightekBlogEntries.new.migrate(:up)
require Rails.root.join("app/models/lightek_blog/entry")
require Rails.root.join("db/migrate/20261122090200_schedule_nevaeh_journal_editorial")
ScheduleNevaehJournalEditorial.new.migrate(:up)
require Rails.root.join("app/models/lightek_blog/editorial_schedule")
require Rails.root.join("app/services/lightek_blog/editor")
require Rails.root.join("app/services/lightek_blog/images")
require Rails.root.join("app/services/nevaeh_os/public_relations")
require Rails.root.join("db/migrate/20261122102000_create_press_contacts")
CreatePressContacts.new.migrate(:up)
require Rails.root.join("app/models/lightek_growth/press_contact")
ActiveRecord::Schema.define { create_table(:action_mailbox_inbound_emails) }
%w[20261026150000_create_lightek_mail_studio 20261026200000_add_lightek_mail_sending_controls 20261113140000_add_lightek_mailbox_management].each do |name|
  migrate_session_fixture(name)
end
%w[domain account template message customer_suspension sending_policy send_reservation].each do |name|
  require Rails.root.join("app/models/lightek_mail/#{name}")
end
# Match the production account columns used by the real mailbox access query.
ActiveRecord::Schema.define do
  add_column :lightek_mail_accounts, :brand_member, :boolean, null: false, default: false unless column_exists?(:lightek_mail_accounts, :brand_member)
  add_column :lightek_mail_accounts, :installation_peer_id, :bigint unless column_exists?(:lightek_mail_accounts, :installation_peer_id)
end
require Rails.root.join("app/services/lightek_mail/access")
module DymondDash
  module TemplateSchemaHelper
    def theme_styles(*) = ""
  end
end
class ApplicationController
  def self.skip_authorization_check = nil
  helper_method :current_user
end
module Dashboard;end
# Bind the standalone storefront to the same services and persisted catalog tables.
%w[20261127160000_add_commerce_discounts 20261127181000_create_commerce_collections].each do |name|
  migrate_session_fixture(name)
end
%w[discount collection].each { |file| require Rails.root.join("app/models/lightek_commerce/#{file}") }
%w[buyer_fees gift_cards discounts shipping_promotion].each do |file|
  require Rails.root.join("app/services/lightek_commerce/#{file}")
end
# Load each real exception type from the storefront controller's rescue clauses.
require "stripe"
%w[stripe_checkout gift_checkout].each do |file|
  require Rails.root.join("app/services/lightek_commerce/#{file}")
end
require Rails.root.join("app/services/lightek_reservations/federation/client")
require Rails.root.join("app/controllers/commerce_controller")
require Rails.root.join("app/controllers/dashboard/blog_controller")
require Rails.root.join("app/controllers/lightek_blog_controller")
Dashboard::BlogController.layout false
ApplicationController.prepend_view_path Rails.root.join("app/views")
Rails.application.routes.append do
  resources :website_blog, only: %i[index show], path: "blog", param: :slug, controller: "lightek_blog"
  get "/blog/:slug/images/:attachment_id", to: "lightek_blog#image", as: :website_blog_image
  get "/journal.xml", to: "lightek_blog#feed", as: :website_blog_feed
  namespace :dashboard do
    resources :blog, only: %i[index create update], controller: "blog" do
      post :assign_nevaeh, on: :collection
      patch :configure_editorial, on: :collection
      post :assign_public_relations, on: :collection
      post :configure_public_relations, on: :collection
      get :preview, on: :member
      get "images/:attachment_id", to: "blog#image", on: :member, as: :image
    end
  end
  get "/dashboard/website/designs", to: "dashboard/blog#index", as: :dashboard_website_designs
  get "/commerce/shop", to: "commerce#index", as: :commerce_shop
  post "/commerce/cart/add", to: "commerce#add", as: :commerce_cart_add
  delete "/commerce/cart/remove", to: "commerce#remove", as: :commerce_cart_remove
  post "/commerce/checkout", to: "commerce#checkout", as: :commerce_checkout
  get "/commerce/account", to: "commerce#account", as: :commerce_account
  post "/commerce/cart/discount", to: "commerce#apply_discount", as: :commerce_cart_discount
  post "/commerce/gift-cards/balance", to: "commerce#gift_card_balance", as: :commerce_gift_card_balance
  post "/commerce/gift-cards", to: "commerce#buy_gift_card", as: :commerce_buy_gift_card
  post "/commerce/shipping/quotes", to: "commerce#index", as: :commerce_shipping_quotes
end
module Dashboard
  class SettingsHomeController < ApplicationController
    before_action :require_settings_operator!
    def require_settings_operator!
      head(:forbidden) unless current_user&.role.in?(%w[admin super_admin])
    end
  end
end
class User
  # This isolated website fixture starts with no feature entitlement grants.
  def can_access_feature?(slug) = feature_entitlements.active.exists?(feature_slug: slug)

  def feature_entitlements
    Object.new.tap do |scope|
      def scope.active = self
      def scope.exists?(**) = false
    end
  end
end
ActiveRecord::Schema.define do
  create_table(:website_template_inquiries) { |t|t.references :site;t.string :template_key;t.string :section_key;t.json :fields, default: {};t.timestamps }
end
require Rails.root.join("app/models/website_template_inquiry")
require Rails.root.join("app/services/lightek_commerce/industry_starters")
require Rails.root.join("app/controllers/dashboard/website_designs_controller")
require Rails.root.join("app/controllers/gatekeeper/hosted_sites_controller")
require Rails.root.join("app/services/lightek_growth/search_discovery")
require Rails.root.join("app/controllers/website_search_discovery_controller")
require Rails.root.join("app/jobs/lightek_design/html_import_job")
require Rails.root.join("app/controllers/dashboard/design_studio_controller")
Dashboard::DesignStudioController.layout false
Dashboard::WebsiteDesignsController.layout false
Dashboard::WebsiteDesignsController.helper(Module.new { def dymond_dash = main_app })
# Use actual website controller routes; unrelated engine screens are route fixtures.
Rails.application.routes.append do
  get "/dashboard/design-studio", to: "dashboard/design_studio#index", as: :dashboard_design_studio_index
  get "/dashboard/design-studio/:id/edit", to: "dashboard/design_studio#edit", as: :edit_dashboard_design_studio
  get "/dashboard/design-content", to: "dashboard/website_designs#index"
  get "/site/:slug", to: "gatekeeper/hosted_sites#show"
  get "/robots.txt", to: "website_search_discovery#robots", format: false
  get "/sitemap.xml", to: "website_search_discovery#sitemap", format: false
  patch "/dashboard/website/designs/nevaeh", to: "dashboard/website_designs#nevaeh_delegation", as: :delegate_dashboard_website_designs
  post "/dashboard/website/designs/nevaeh/landing-page", to: "dashboard/website_designs#nevaeh_landing_page", as: :publish_nevaeh_landing_page
  post "/dashboard/website/designs/themes", to: "dashboard/website_designs#install_theme", as: :dashboard_website_themes
  get "/dashboard/website/designs/themes/starter.zip", to: "dashboard/website_designs#theme_starter", as: :dashboard_website_theme_starter, format: false
  post "/dashboard/website/designs/themes/:template_id/activate", to: "dashboard/website_designs#activate_theme", as: :activate_dashboard_website_theme
  post "/dashboard/website/designs/upload", to: "dashboard/website_designs#upload_html", as: :upload_dashboard_website_designs
  get "/dashboard/website/designs/interactive-preview", to: "dashboard/website_designs#interactive_html", as: :interactive_dashboard_website_designs
end
Rails.application.routes.append do
  %w[campaign_performance website_audits].each { |file| eval(File.read(Rails.root.join("config/routes/#{file}.rb")), binding) }
end
paths=(Dir[Rails.root.join("app/views/dashboard/website_designs/*.erb")]+Dir[Rails.root.join("app/views/dashboard/shared/_business_workspace.html.erb")]+Dir[Rails.root.join("app/views/dashboard/design_studio/*.erb")]).flat_map { |p|File.read(p).scan(/\b([a-z_]+)_path\b/).flatten }.uniq
Rails.application.routes.append do
  paths.each do |name|
    next if Rails.application.routes.named_routes.names.include?(name.to_sym)
    get "/test/workspace/#{name}", to: "dashboard/blog#index", as: name.to_sym
  end
end
Rails.application.reload_routes!
class SiteContentChecks < ActionDispatch::IntegrationTest
  def setup
    ActiveRecord::Base.connection.begin_transaction(joinable: false)
    LightekBlog::Entry.delete_all
    [ DymondSite::NavItem, DymondSite::NavMenu, DymondSite::Section, DymondSite::Page, DymondSite::SiteTemplate ].each(&:delete_all)
    LightekDesign::StudioContext.reset
    @user=User.create!(role: "admin", email_address: "site-#{SecureRandom.hex(6)}@example.test")
    @other=User.create!(role: "admin", email_address: "other-#{SecureRandom.hex(6)}@example.test")
    Profile.create!(user: @user, display_name: "Writer", handle: "writer-#{@user.id}")
    @site=DymondSite::Site.create!(name: "Lightek business", host: "site-#{SecureRandom.hex(6)}.test", tenant: @user)
    @foreign=DymondSite::Site.create!(name: "Other business", host: "foreign-#{SecureRandom.hex(6)}.test", tenant: @other)
    host! @site.host
    get "/test/csrf", headers: { "X-Pwa-Test-User"=>@user.id.to_s }
    @csrf=response.parsed_body.fetch("csrf_token")
  end
  def teardown
    ActiveRecord::Base.connection.rollback_transaction
  end
  def headers(user = @user) = { "X-Pwa-Test-User"=>user.id.to_s, "X-CSRF-Token"=>@csrf }
  def file(name, html)
    value=StringIO.new(html)
    value.define_singleton_method(:original_filename) { name }
    value
  end
  def home_html = '<style>:root{--bg:#05060a;--cy:#00ffff}nav{display:flex}</style><header><a data-l="site">LIGHTEK</a><nav><a href="store.html">Store</a><a href="blog.html">Journal</a></nav></header><main><section><h1>Own every layer.</h1><a data-l="store">Shop</a><a data-l="careers">Careers</a></section></main><footer><a data-l="blog">Journal</a></footer>'
  def install(site: @site, user: @user, key: SecureRandom.uuid, files: nil)
    files||=[ file("index.html", home_html), file("store.html", '<header><nav>Mock navigation</nav></header><main><h1>Hardware.</h1><div id="grid"></div></main>'), file("blog.html", '<header><nav>Mock journal</nav></header><main id="app"></main><script>app.innerHTML="Sample posts";</script>') ]
    LightekDesign::SiteTheme.install!(site: site, user: user, name: "Lightek full website", files: files, request_key: key)
  end
  def article(**values)
    LightekBlog::Editor.save!(site: @site, user: @user, attributes: { title: "Own every layer", content: "<p>A connected business platform.</p>", slug: "own-every-layer", excerpt: "One platform.", category: "Ideas", status: "draft" }.merge(values))
  end
  def test_site_delete_page_removes_navigation_links_and_preserves_other_destinations
    page = @site.pages.create!(title: "Old home", slug: "home2")
    other = @site.pages.create!(title: "Home", slug: "home", published: true)
    menu = @site.create_nav_menu!(name: "Main")
    parent = menu.nav_items.create!(label: "Home", page: other, position: 0)
    link = menu.nav_items.create!(label: "Old home", page: page, parent_id: parent.id, position: 1)
    duplicate = menu.nav_items.create!(label: "Duplicate link", page: page, parent_id: link.id, position: 0)
    child = menu.nav_items.create!(label: "Support", external_url: "/help", parent_id: duplicate.id, position: 0)
    alternate = menu.nav_items.create!(label: "Contact", page: page, external_url: "/contact", position: 1)

    page.destroy!

    assert_not DymondSite::Page.exists?(page.id)
    assert_empty menu.nav_items.where(id: [ link.id, duplicate.id ])
    assert_equal parent.id, child.reload.parent_id
    assert_equal other.id, parent.reload.page_id
    assert_nil alternate.reload.page_id
    assert_equal "/contact", alternate.external_url
  end

  def test_site_page_delete_rolls_back_navigation_changes_if_deletion_rolls_back
    page = @site.pages.create!(title: "Old home", slug: "home2")
    menu = @site.create_nav_menu!(name: "Main")
    link = menu.nav_items.create!(label: "Old home", page: page, position: 0)

    DymondSite::Page.transaction(requires_new: true) do
      page.destroy!
      raise ActiveRecord::Rollback
    end

    assert DymondSite::Page.exists?(page.id)
    assert_equal page.id, link.reload.page_id
  end

  def test_site_theme_install_is_draft_atomic_idempotent_and_retains_existing_work
    old=@site.pages.create!(title: "Existing home", slug: "home", published: true)
    key=SecureRandom.uuid;theme=install(key: key)
    assert_nil @site.reload.active_template_id
    assert_equal 4, @site.pages.count
    assert @site.pages.where.not(id: old.id).all? { |p|!p.published? }
    assert_equal "Existing home", old.reload.title
    assert_equal theme.id, install(key: key).id
    assert_equal 4, @site.pages.count
    assert_equal 3, theme.settings.dig("lightek_site_theme", "pages").size
    source=DymondSite::SiteTemplate.find(theme.settings.dig("lightek_site_theme", "source_record_id"))
    assert_includes source.settings.dig("lightek_theme_source", "files", "blog.html"), "<script>"
    refute theme.settings.dig("lightek_site_theme").key?("source_files")
    assert_equal "home-2", theme.settings.dig("lightek_site_theme", "pages").first["slug"]
    kinds=@site.pages.where.not(id: old.id).flat_map { |p|p.sections.map { |s|LightekDesign::Catalog.section_definition(s.kind)["render_kind"] } }
    assert_includes kinds, "lightek_product_grid";assert_includes kinds, "lightek_blog_index"
  end
  def test_site_theme_starter_download_installs_drafts_with_shared_chrome_live_products_and_cart
    get "/dashboard/website/designs/themes/starter.zip", headers: headers
    assert_response :success
    assert_equal "application/zip", response.media_type
    bytes = response.body
    key = SecureRandom.uuid
    Tempfile.create([ "theme-starter", ".zip" ]) do |upload|
      upload.binmode
      upload.write(bytes)
      upload.flush
      zip = Rack::Test::UploadedFile.new(upload.path, "application/zip", true, original_filename: "northline.zip")
      post "/dashboard/website/designs/themes", params: { site_id: @site.id, name: "Agency starter", request_key: key, theme_package: zip }, headers: headers
    end
    assert_response :see_other
    template = DymondSite::SiteTemplate.find(@site.reload.manifest.dig("lightek_site_themes", key))
    theme = template.settings.fetch("lightek_site_theme")
    assert_nil @site.active_template_id
    refute @site.pages.where(published: true).exists?
    assert_equal %w[home store], theme.fetch("pages").pluck("role")
    assert theme.fetch("pages").none? { |entry| entry.fetch("warnings").any? { |warning| warning.include?("External stylesheets") } }
    assert theme.fetch("chrome").any? { |entry| entry["chrome_footer"] }
    shop = @site.pages.find_by!(title: "Shop")
    assert shop.sections.any? { |section| section.data.to_h.fetch("html", "").include?("Shop Northline") }
    assert shop.sections.any? { |section| LightekDesign::Catalog.section_definition(section.kind)["render_kind"] == "lightek_product_grid" }
    @site.pages.update_all(published: true)
    post "/dashboard/website/designs/themes/#{template.id}/activate", params: { site_id: @site.id }, headers: headers
    assert_response :see_other
    assert_equal shop.id, @site.reload.manifest["lightek_commerce_starter_page_id"]
    header = theme.fetch("chrome").find { |entry| entry["chrome_header"] }.fetch("data")
    output = LightekDesign::HtmlBindings.render(header, site: @site, navigation_html: "<ul><li>Live menu</li></ul>")
    assert_includes output, "Live menu"
    assert_includes output, "/commerce/shop?site_id=#{@site.id}#lightek-cart"
  end

  def test_site_theme_zip_validates_layout_and_uses_explicit_page_roles
    upload = lambda do |entries|
      buffer = Zip::OutputStream.write_buffer do |zip|
        entries.each do |name, body|
          zip.put_next_entry(name)
          zip.write(body)
        end
      end
      file("agency.zip", buffer.string)
    end

    assert_raises(ArgumentError) { LightekDesign::ThemePackage.read!(upload.call("pages/layout/index.html" => home_html)) }
    assert_raises(ArgumentError) { LightekDesign::ThemePackage.read!(upload.call("index.html" => home_html, "theme.js" => "")) }
    assert_raises(ArgumentError) { LightekDesign::ThemePackage.read!(upload.call("index.html" => "a" * (LightekDesign::HtmlDocument::MAX_BYTES + 1))) }
    assert_empty @site.pages

    inputs = LightekDesign::ThemePackage.read!(upload.call(
      "pages/workshop.html" => '<body data-lightek-page="page"><title>Workshop</title><main><section><h1>Workshop</h1></section></main></body>',
      "pages/welcome.html" => '<body data-lightek-page="home"><title>Welcome</title><main><section><h1>Welcome home</h1></section></main></body>',
      "pages/collection.html" => '<body data-lightek-page="store"><title>Collection</title><main><div data-lightek-products></div></main></body>'
    ))
    template = LightekDesign::SiteTheme.install!(site: @site, user: @user, name: "Structured theme", request_key: SecureRandom.uuid, **inputs)
    entries = template.settings.dig("lightek_site_theme", "pages")
    assert_equal({ "workshop.html" => "page", "welcome.html" => "home", "collection.html" => "store" }, entries.to_h { |entry| entry.values_at("filename", "role") })
  end
  def test_site_agency_website_release_rejects_stale_drafts_and_restores_previous_theme
    previous = install
    LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: previous.id)
    previous_menu_ids = @site.nav_menu.nav_items.pluck(:id)
    previous_store = @site.manifest.fetch("lightek_commerce_starter_page_id")
    key = SecureRandom.uuid
    service = LightekAgency::WebsiteReleases.new(site: @site, editor: @user)
    upload = -> { file("starter.zip", LightekDesign::ThemePackage.starter) }
    release = service.stage!(upload: upload.call, name: "Client release", request_key: key)
    assert_equal release, service.stage!(upload: upload.call, name: "Client release", request_key: key)
    assert_raises(LightekAgency::WebsiteReleases::Invalid) { service.stage!(upload: upload.call, name: "Another name", request_key: key) }
    assert_equal previous.id, @site.reload.active_template_id
    one_page = @site.pages.find_by!(slug: release.fetch("pages").first.fetch("slug"))
    one_page.update!(title: "Reviewed page")
    assert_raises(LightekAgency::WebsiteReleases::Invalid) { service.deploy!(id: release["id"], revision: release["revision"]) }

    release = service.review!(id: release["id"], revision: release["revision"])
    published = service.deploy!(id: release["id"], revision: release["revision"])
    assert_equal "deployed", published["status"]
    assert_equal published, service.deploy!(id: release["id"], revision: release["revision"])
    assert_equal published["id"], @site.reload.active_template_id
    assert one_page.reload.published?
    refute_equal previous_store, @site.manifest.fetch("lightek_commerce_starter_page_id")
    assert_raises(ActiveRecord::RecordNotFound) do
      LightekAgency::WebsiteReleases.new(site: @foreign, editor: @other).deploy!(id: release["id"], revision: release["revision"])
    end

    restored = service.rollback!(id: release["id"], revision: release["revision"])
    assert_equal "rolled_back", restored["status"]
    assert_equal previous.id, @site.reload.active_template_id
    assert_equal previous_store, @site.manifest.fetch("lightek_commerce_starter_page_id")
    refute one_page.reload.published?
    assert_equal previous_menu_ids.sort, @site.nav_menu.nav_items.pluck(:id).sort
  end
  def test_site_theme_activation_preserves_menu_and_binds_actual_app_routes_without_draft_links
    menu=@site.create_nav_menu!(name: "Existing navigation");menu.nav_items.create!(label: "Support", external_url: "/help", position: 0)
    theme=install;LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    assert_equal theme.id, @site.reload.active_template_id
    assert_equal "Support", menu.nav_items.order(:position).first.label
    assert_equal 4, menu.nav_items.count
    LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    assert_equal 4, menu.nav_items.count
    assert_equal theme.settings.dig("lightek_site_theme", "pages").find { |p|p["role"]=="store" }["page_id"], @site.manifest["lightek_commerce_starter_page_id"]
    source=theme.settings.dig("lightek_site_theme", "chrome").find { |s|s["chrome_header"] }["data"]
    html=LightekDesign::HtmlBindings.render(source, site: @site, navigation_html: '<ul><li><a href="/help">Support</a></li></ul>')
    assert_includes html, "Support";refute_includes html, 'href="store.html"'
    body=LightekDesign::HtmlDocument.normalize_data("html"=>'<a data-l="store">Shop</a><a data-l="blog">Journal</a><a href="javascript:alert(1)">Bad</a>')
    rendered=LightekDesign::HtmlBindings.render(body, site: @site)
    assert_includes rendered, "/commerce/shop?site_id=#{@site.id}";assert_includes rendered, 'href="/blog"';refute_includes rendered, "javascript:"
  end
  def test_site_theme_cannot_cross_accounts_or_partially_install_invalid_sources
    assert_raises(ActiveRecord::RecordNotFound) { install(user: @other) }
    theme=install(site: @foreign, user: @other)
    assert_raises(ActiveRecord::RecordNotFound) { LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id) }
    count=DymondSite::SiteTemplate.count
    assert_raises(ArgumentError) { install(files: [ file("index.html", home_html), file("store.html", "<main><p>No product container</p></main>") ]) }
    assert_equal count, DymondSite::SiteTemplate.count
    assert_empty @site.pages
  end
  def test_site_search_discovery_only_lists_public_urls_for_the_request_host
    @site.pages.create!(title: "Home", slug: "home", published: true)
    @site.pages.create!(title: "Draft", slug: "draft", published: false)
    @foreign.pages.create!(title: "Other site", slug: "other", published: true)
    entry = article

    get "/robots.txt"
    assert_response :success
    assert_includes response.body, "Sitemap: https://#{@site.host}/sitemap.xml"

    get "/sitemap.xml", params: { site_id: @foreign.id }
    assert_response :success
    assert_equal "application/xml", response.media_type
    assert_equal [ "https://#{@site.host}/site/home" ], Nokogiri::XML(response.body).xpath("//s:loc", "s" => "http://www.sitemaps.org/schemas/sitemap/0.9").map(&:text)

    LightekBlog::Editor.save!(site: @site, user: @user, entry: entry, attributes: { title: entry.post.title,
      content: entry.post.content, slug: entry.slug, status: "published", lock_version: entry.lock_version })
    get "/sitemap.xml"
    assert_response :success
    assert_equal [ "https://#{@site.host}/site/home", "https://#{@site.host}/blog/#{entry.slug}" ],
      Nokogiri::XML(response.body).xpath("//s:loc", "s" => "http://www.sitemaps.org/schemas/sitemap/0.9").map(&:text)

    host! "unknown.test"
    get "/sitemap.xml"
    assert_response :not_found
  end

  def test_site_article_draft_preview_publish_archive_and_public_host_isolation
    entry=article
    get "/blog/#{entry.slug}";assert_response :not_found
    get "/dashboard/blog/#{entry.id}/preview", params: { site_id: @site.id }, headers: headers;assert_response :success;assert_includes response.body, "Private preview";assert_equal "private, no-store", response.headers["Cache-Control"]
    assert_empty LightekBlog::Entry.publicly_visible.where(site: @site)
    entry=LightekBlog::Editor.save!(site: @site, user: @user, entry: entry, attributes: { title: entry.post.title, content: entry.post.content, slug: entry.slug, category: "Ideas", status: "published", lock_version: entry.lock_version })
    get "/blog/#{entry.slug}";assert_response :success;assert_includes response.body, "connected business platform"
    assert_equal "published", entry.post.reload.moderation_state
    row=LightekCommunity::Presenter.new(LightekCommunity::Access.new(user: @user, site_id: @site.id)).post(entry.post)
    assert_equal "/blog/#{entry.slug}", row[:website_article_url]
    refute_match(/<p>/, row[:website_article_excerpt])
    refute row[:can_edit]
    refute row[:can_delete]
    assert_includes row[:website_article_edit_url], "entry_id=#{entry.id}"
    assert_raises(LightekCommunity::AccessDenied) { LightekCommunity::Workers::Pwa.perform("post_update", user_id: @user.id, site_id: @site.id, post_id: entry.post_id, content: "Bypassed native editor") }
    assert_includes entry.post.reload.content, "connected business platform"
    assert_raises(LightekCommunity::AccessDenied) { LightekCommunity::Workers::Pwa.perform("post_delete", user_id: @user.id, site_id: @site.id, post_id: entry.post_id) }
    get "/journal.xml";assert_response :success;assert_includes response.body, "Own every layer"
    host! @foreign.host;get "/blog/#{entry.slug}", params: { site_id: @site.id };assert_response :not_found
    host! "unknown.test";get "/blog", params: { site_id: @site.id };assert_response :not_found
    host! @site.host
    LightekBlog::Editor.save!(site: @site, user: @user, entry: entry, attributes: { title: entry.post.title, content: entry.post.content, slug: entry.slug, status: "archived", lock_version: entry.lock_version })
    get "/blog/#{entry.slug}";assert_response :not_found
    assert_equal "hidden", entry.post.reload.moderation_state
  end
  def test_site_article_edit_conflicts_roll_back_the_shared_post_and_bad_html_is_not_executable
    entry=article(status: "published", content: '<h2>Hello</h2><script>alert(1)</script><a href="javascript:alert(2)">Bad</a>')
    get "/blog/#{entry.slug}";assert_response :success;refute_includes response.body, "<script>";refute_includes response.body, "javascript:"
    before=entry.post.content
    assert_raises(ActiveRecord::StaleObjectError) { LightekBlog::Editor.save!(site: @site, user: @user, entry: entry, attributes: { title: "Overwritten", content: "Lost?", slug: entry.slug, status: "draft", lock_version: -1 }) }
    assert_equal before, entry.post.reload.content
    assert_equal "published", entry.reload.status
    assert_raises(ActiveRecord::RecordNotFound) { LightekBlog::Editor.save!(site: @site, user: @other, entry: entry, attributes: {}) }
  end
  def test_site_owner_client_can_install_and_theme_chrome_wraps_public_articles_once
    @user.update!(role: "client")
    theme=install
    LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    @site.pages.update_all(published: true)
    entry=article(status: "published")
    get "/blog/#{entry.slug}"
    assert_response :success
    html=Nokogiri::HTML5(response.body)
    assert_equal 2, html.css("lightek-html").size
    assert_includes response.body, "/commerce/shop?site_id="
    assert_includes response.body, 'href="/blog"'
    assert_includes response.body, "connected business platform"
    assert_equal 1, LightekBlog::Entry.where(post_id: entry.post_id).count
    if ENV["SITE_CONTENT_PREVIEW_DIR"]
      FileUtils.mkdir_p(ENV["SITE_CONTENT_PREVIEW_DIR"])
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "article.html"), response.body)
      get "/dashboard/blog", params: { site_id: @site.id, entry_id: entry.id }, headers: headers
      assert_response :success
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "editor.html"), response.body)
      get "/dashboard/blog", params: { site_id: @site.id }, headers: headers
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "editor-new.html"), response.body)
      get "/blog";assert_response :success
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "journal.html"), response.body)
    end
  end
  def test_site_article_mutations_require_csrf_and_invalid_slug_does_not_create_a_post
    before=Post.count
    post "/dashboard/blog", params: { site_id: @site.id, article: { title: "Bad", slug: "bad", content: "No CSRF", status: "published" } }, headers: { "X-Pwa-Test-User"=>@user.id.to_s }
    assert_response :unprocessable_entity
    assert_equal before, Post.count
    assert_raises(ActiveRecord::RecordInvalid) { article(slug: "bad / slug") }
    assert_equal before, Post.count
  end
  def test_site_design_actions_precede_collapsed_design_library
    get "/dashboard/design-content", params: { site_id: @site.id }, headers: headers
    assert_response :success
    doc=Nokogiri::HTML5(response.body)
    actions=doc.at_css('[aria-label="Website editing"]')
    assert_includes actions.text, "Open Pages & Sections"
    assert_operator response.body.index("Open Pages &amp; Sections"), :<, response.body.index("data-template-library")
    refute doc.at_css("details.content-library").key?("open")
    assert_equal "Open Pages & Sections", actions.at_css("a").text
    if ENV["SITE_CONTENT_PREVIEW_DIR"]
      FileUtils.mkdir_p(ENV["SITE_CONTENT_PREVIEW_DIR"])
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "design.html"), response.body)
    end
  end
  def test_site_article_slug_is_unique_per_website_and_public_search_is_case_insensitive
    entry=article(status: "published");count=Post.count
    assert_raises(ActiveRecord::RecordInvalid) { article }
    assert_equal count, Post.count
    foreign=LightekBlog::Editor.save!(site: @foreign, user: @other, attributes: { title: "Other version", content: "Different", slug: entry.slug, status: "published" })
    assert_equal entry.slug, foreign.slug
    get "/blog", params: { q: "OWN EVERY" };assert_response :success;assert_includes response.body, "Own every layer";refute_includes response.body, "Other version"
    get "/blog", params: { q: "%" };assert_response :success;refute_includes response.body, 'href="/blog/own-every-layer"'
  end
  def test_site_theme_builds_from_installed_designs_and_font_edits_keep_the_bundle
    key=SecureRandom.uuid
    theme=LightekDesign::SiteTheme.from_designs!(site: @site, user: @user, name: "My business", home_design: "vinylctrl", page_designs: [ "ybnc" ], include_store: true, include_blog: true, request_key: key)
    pages=theme.settings.dig("lightek_site_theme", "pages")
    assert_equal %w[home page store blog], pages.map { |p|p["role"] }
    assert_equal 4, @site.pages.count
    assert_nil @site.reload.active_template
    same=LightekDesign::SiteTheme.from_designs!(site: @site, user: @user, name: "Retry", home_design: "vinylctrl", request_key: key)
    assert_equal theme.id, same.id
    LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    LightekDesign::WebsiteDesigns.save_fonts!(site: @site, values: { "font_heading"=>"Inter" })
    assert_equal theme.id, @site.reload.active_template_id
    assert_equal "Inter", @site.active_template.settings.dig("tokens", "font_heading")
    assert_equal 4, @site.active_template.settings.dig("lightek_site_theme", "pages").size
    second=LightekDesign::SiteTheme.from_designs!(site: @site, user: @user, name: "Another theme", home_design: "vinylctrl", request_key: SecureRandom.uuid)
    refute_equal theme.id, second.id
    assert_equal theme.id, @site.reload.active_template_id
    assert_equal 4, theme.reload.settings.dig("lightek_site_theme", "pages").size
  end
  def test_site_theme_shared_chrome_uses_current_page_edits
    theme=install;LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    entry=article(status: "published")
    source=theme.settings.dig("lightek_site_theme", "chrome").find { |s|s["chrome_footer"] }
    record=@site.pages.find(theme.settings.dig("lightek_site_theme", "chrome_page_id")).sections.find_by!(kind: source["kind"])
    record.update!(data: record.data.merge("html"=>"<footer>Updated global footer</footer>", "copy"=>[ "Updated global footer" ], "links"=>[]))
    get "/blog/#{entry.slug}";assert_response :success;assert_includes response.body, "Updated global footer"
  end
  def test_site_client_design_studio_is_owned_and_unmanaged_accounts_stay_out
    @user.update!(role: "client")
    record=LightekDesign::StudioDocument.create!(user: @user, name: "My design")
    get "/dashboard/design-studio", headers: headers;assert_response :success;assert_includes response.body, "My design"
    foreign=LightekDesign::StudioDocument.create!(user: @other, name: "Private design")
    get "/dashboard/design-studio/#{foreign.id}/edit", headers: headers;assert_response :not_found
    stranger=User.create!(role: "client", email_address: "no-site@example.test")
    get "/dashboard/design-studio", headers: headers(stranger);assert_response :forbidden
  end
  def test_site_nevaeh_publishes_the_reviewed_saved_design_to_its_owners_library
    run = lambda do |phrase, actor = @user|
      parsed = NevaehOs::Command.parse(phrase)
      action = NevaehOs::PlatformActions.command(parsed.fetch("intent"), parsed.fetch("payload"))
      NevaehOs::PlatformActions.perform!(actor: actor, command: action, action_id: 1)
    end
    design = run.call('Create a website design called "Spring launch"')
    id = design.fetch("design_id")
    revision = design.fetch("revision")
    assert_equal [ id ], run.call("Show my website designs").fetch("designs").map { |item| item.fetch("design_id") }
    assert_equal design, run.call("Check website design ##{id}")
    assert_raises(ActiveRecord::RecordNotFound) { run.call("Check website design ##{id}", @other) }
    assert_raises(LightekDesign::StudioDocument::Conflict) { run.call("Publish website design ##{id} to the library at revision 0") }
    published = run.call("Publish website design ##{id} to the library at revision #{revision}")
    assert_equal 1, published.fetch("release_version")
    assert_equal revision + 1, published.fetch("revision")
    release = DymondSite::SiteTemplate.find_by!(key: published.fetch("release_key"))
    assert_equal @user.id, release.settings.dig("lightek_studio_release", "owner_id")
    assert_nil @site.reload.active_template_id

    theme = install
    phrase = "Activate website theme ##{theme.id} on site ##{@site.id}"
    assert_raises(ActiveRecord::RecordNotFound) { run.call(phrase, @other) }
    activation = run.call(phrase)
    assert_equal theme.id, activation.fetch("active_template_id")
    assert_equal theme.id, @site.reload.active_template_id
    refute @site.pages.where(published: true).exists?
  end
  def test_site_uploaded_store_uses_actual_products_cart_and_checkout_in_the_shared_theme
    theme=install
    LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    @site.pages.update_all(published: true)
    product=LightekCommerce::Product.create!(site: @site, name: "A real business download", slug: "real-download", price_cents: 1500, inventory_quantity: 10, published: true, product_type: "digital")
    foreign=LightekCommerce::Product.create!(site: @foreign, name: "Private foreign inventory", slug: "other", price_cents: 100, inventory_quantity: 10, published: true, product_type: "digital")
    get "/commerce/shop", params: { site_id: @site.id }
    assert_response :success
    assert_includes response.body, product.name
    refute_includes response.body, foreign.name
    assert_includes response.body, "Add to cart"
    assert_includes response.body, 'id="lightek-cart"'
    post "/commerce/cart/add", params: { site_id: @site.id, product_id: product.id, quantity: 2 }, headers: { "X-CSRF-Token"=>@csrf }
    assert_response :redirect
    follow_redirect!;assert_response :success
    assert_includes response.body, "Secure checkout"
    assert_includes response.body, "Continue to secure payment"
    assert_equal 10, product.reload.inventory_quantity # cart addition does not fake payment or reserve stock
  end
  def test_site_theme_http_build_and_activate_are_scoped_and_do_not_publish_pages
    key=SecureRandom.uuid
    post "/dashboard/website/designs/themes", params: { site_id: @site.id, name: "Complete website", home_design: "vinylctrl", include_store: "1", include_blog: "1", request_key: key }, headers: headers
    assert_response :see_other
    id=@site.reload.manifest.fetch("lightek_site_themes").fetch(key)
    assert_nil @site.active_template_id
    post "/dashboard/website/designs/themes/#{id}/activate", params: { site_id: @site.id }, headers: headers
    assert_response :see_other
    assert_equal id, @site.reload.active_template_id
    assert @site.pages.all? { |page|!page.published? }
    post "/dashboard/website/designs/themes/#{id}/activate", params: { site_id: @foreign.id }, headers: headers
    assert_response :not_found
  end
  def test_site_theme_source_record_is_not_an_applicable_public_template
    theme=install;source_id=theme.settings.dig("lightek_site_theme", "source_record_id")
    source=DymondSite::SiteTemplate.find(source_id)
    refute LightekDesign::Catalog.selectable_designs(user: @user).key?(source.key)
    controller=Class.new do
      attr_accessor :params
      def apply = raise("Source reached template activation")
      prepend LightekDesign::StudioTemplateGuard
    end.new
    controller.params={ id: source_id }
    assert_raises(ActiveRecord::RecordNotFound) { controller.apply }
  end
  def test_site_article_dashboard_crud_keeps_bad_input_and_prevents_foreign_edits
    post "/dashboard/blog", params: { site_id: @site.id, article: { title: "First story", slug: "first-story", content: "A real draft", status: "draft" } }, headers: headers
    assert_response :see_other
    entry=LightekBlog::Entry.find_by!(site: @site, slug: "first-story")
    patch "/dashboard/blog/#{entry.id}", params: { site_id: @site.id, article: { title: "Keep this title", slug: "BAD SPACE", content: "Keep my body", status: "draft", lock_version: entry.lock_version } }, headers: headers
    assert_response :unprocessable_entity;assert_includes response.body, "Keep this title";assert_includes response.body, "Keep my body"
    patch "/dashboard/blog/#{entry.id}", params: { site_id: @foreign.id, article: { title: "Bad" } }, headers: headers
    assert_response :not_found
    assert_equal "First story", entry.post.reload.title
  end

  def test_site_article_uploads_images_and_respects_publication_and_website_scope
    png = Base64.strict_decode64("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQ1sAAAAASUVORK5CYII=")
    attributes = { title: "Photo story", slug: "photo-story", content: "First article with an image", status: "draft" }
    Tempfile.create([ "article-cover", ".png" ]) do |file|
      file.binmode
      file.write(png)
      file.flush
      post "/dashboard/blog", params: { site_id: @site.id,
        article: attributes.merge(images: [ Rack::Test::UploadedFile.new(file.path, "image/png") ]) }, headers: headers
    end
    assert_response :see_other
    entry = LightekBlog::Entry.find_by!(site: @site, slug: "photo-story")
    id = entry.post.media_attachments.sole.id
    private_image = "/dashboard/blog/#{entry.id}/images/#{id}"
    public_image = "/blog/photo-story/images/#{id}"

    get private_image, params: { site_id: @site.id }, headers: headers
    assert_response :success
    assert_equal png, response.body.b
    assert_equal "image/png", response.media_type
    get private_image, params: { site_id: @foreign.id }, headers: headers
    assert_response :not_found
    get public_image
    assert_response :not_found

    patch "/dashboard/blog/#{entry.id}", params: { site_id: @site.id,
      article: attributes.merge(status: "published", lock_version: entry.lock_version) }, headers: headers
    assert_response :see_other
    get "/blog/photo-story"
    assert_response :success
    assert_includes response.body, public_image
    get public_image
    assert_response :success
    assert_equal png, response.body.b
  end

  def test_site_design_uploads_a_companion_script_and_serves_an_owner_scoped_preview
    Tempfile.create([ "index", ".html" ]) do |html|
      Tempfile.create([ "app", ".js" ]) do |javascript|
        html.write('<main><button type="button">Try it</button><output>Ready</output></main><script>document.querySelector("output").textContent = "Unapproved inline script";</script>')
        javascript.write(<<~JS)
          document.querySelector('button').addEventListener('click', () => {
            let isolated = false;
            try { void parent.document.body; } catch { isolated = true; }
            document.querySelector('output').textContent = isolated ? 'Interactive and isolated' : 'Same origin';
          });
        JS
        html.flush
        javascript.flush
        post "/dashboard/website/designs/upload", params: { site_id: @site.id, name: "Interactive design",
          html_file: Rack::Test::UploadedFile.new(html.path, "text/html"),
          js_file: Rack::Test::UploadedFile.new(javascript.path, "text/javascript") }, headers: headers
      end
    end
    assert_response :see_other, response.request.flash[:alert]
    import = LightekDesign::HtmlImport.records_for(user: @user, site: @site).sole
    assert_equal "complete", import.settings.dig("html_import", "status")
    assert_equal "html-import-#{import.id}", URI(response.location).fragment
    route = "/dashboard/website/designs/interactive-preview"
    get route, params: { site_id: @site.id, import_id: import.id }, headers: headers
    assert_response :success
    frame = Nokogiri::HTML5(response.body).at_css("iframe")
    assert_equal "allow-scripts", frame["sandbox"]
    assert_equal "Ready", Nokogiri::HTML5(frame["srcdoc"]).at_css("output").text
    if ENV["SITE_CONTENT_PREVIEW_DIR"]
      FileUtils.mkdir_p(ENV["SITE_CONTENT_PREVIEW_DIR"])
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "interactive.html"), response.body)
    end
    get route, params: { site_id: @foreign.id, import_id: import.id }, headers: headers
    assert_response :not_found
  end

  def test_site_wrapped_import_header_replaces_generated_navigation_on_the_published_page
    source = StringIO.new(<<~HTML)
      <div id="public">
        <header class="pub-head"><a class="brand" href="#main">Lightek</a>
          <nav aria-label="Primary"><a href="#main">Platform</a></nav><a class="demo" href="#demo">Book a demo</a>
        </header>
        <main id="main"><h1>Welcome</h1><section id="demo">Demo details</section></main>
      </div>
      <div id="app" hidden><header><nav aria-label="Workspace"><a href="#app">Workspace</a></nav></header></div>
    HTML
    source.define_singleton_method(:original_filename) { "index.html" }
    css = StringIO.new(".pub-head{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:16px}.pub-head nav{margin-inline:auto}[hidden]{display:none!important}")
    css.define_singleton_method(:original_filename) { "styles.css" }
    record = LightekDesign::HtmlImport.enqueue!(site: @site, user: @user, html_file: source, css_file: css, create_page: true)
    metadata = record.settings.fetch("html_import")
    page = @site.pages.find(metadata.fetch("page_id"))
    @site.reload.update!(manifest: @site.manifest.merge("hosted_application_key" => "hosting-test"))
    assert_nil @site.active_template

    get "/site/#{page.slug}"
    assert_response :not_found
    page.update!(published: true)
    get "/site/#{page.slug}"
    assert_response :success
    markup = Nokogiri::HTML5(response.body)
    assert_equal 1, markup.css("header.pub-head").size
    assert_empty markup.css("body > header")
    assert_equal "Book a demo", markup.at_css("header.pub-head a.demo").text
    assert_equal "#demo", markup.at_css("header.pub-head a.demo")["href"]

    theme = install
    LightekDesign::SiteTheme.activate!(site: @site, user: @user, template_id: theme.id)
    get "/site/#{page.slug}"
    assert_response :success
    markup = Nokogiri::HTML5(response.body)
    assert_equal 1, markup.css("header.pub-head").size
    assert_empty markup.css("body > header, body > lightek-html header")
    assert_equal "Platform", markup.at_css("header.pub-head nav").text.strip

    if ENV["SITE_CONTENT_PREVIEW_DIR"]
      FileUtils.mkdir_p(ENV["SITE_CONTENT_PREVIEW_DIR"])
      File.write(File.join(ENV["SITE_CONTENT_PREVIEW_DIR"], "wrapped-header.html"), response.body)
    end
  end

  def test_site_hidden_or_section_local_headers_do_not_replace_website_navigation
    refute LightekDesign::HtmlDocument.wrapped_page_header?("<div hidden><header><nav>Hidden workspace</nav></header></div>")
    refute LightekDesign::HtmlDocument.wrapped_page_header?("<div><article><header><nav>Article links</nav></header></article></div>")
    refute LightekDesign::HtmlDocument.wrapped_page_header?("<div><header><h2>Heading only</h2></header></div>")
  end
end
