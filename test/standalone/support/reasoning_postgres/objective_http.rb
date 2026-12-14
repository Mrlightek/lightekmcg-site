# frozen_string_literal: true

# Loopback-only dashboard acceptance with the real controller, ERB, browser
# scripts and PostgreSQL workers. Host authentication, ancillary Studio panels
# and private Dispatch delivery remain explicit fixture boundaries.
abort "Start the server through the isolated browser runner" if ARGV.first == "serve" && !ENV["NEVAEH_OBJECTIVES_SCHEMA"]
ENV["NEVAEH_OBJECTIVE_HTTP"] = "1"
require_relative "test_helper"

repo = Pathname(__dir__).join("../../../..").realpath
load_repo(repo, *%w[
  models/concerns/nevaeh_neural_language models/nevaeh_workspace models/nevaeh_os_consent models/nevaeh_os_memory models/nevaeh_language_model models/lightek_pwa/membership
  services/nevaeh_os/command services/nevaeh_os/commitment_advice services/nevaeh_os/studio_delivery
  services/nevaeh_os/stage services/nevaeh_os/resources services/studio/broadcasting/access services/lightek_community/workers/pwa
  helpers/nevaeh_help_helper
])

module CanCan
  class AccessDenied < StandardError; end
end
class Ability
  def initialize(_actor); end
  def can?(*_args) = true
end
class StudioProject < ApplicationRecord; end
class Production < ApplicationRecord
  belongs_to :studio_project
end
module NevaehOs
  module ExecutiveBrief
    def self.available_to?(*) = false
  end
  module BlenderBridge
    def self.available_to?(*) = false
  end
  module LocalBlenderPreview
    def self.available_to?(*) = false
  end
end
module Dashboard; end
class ApplicationController < ActionController::Base
  helper_method :current_user
  def current_user
    User.find(request.headers["X-Acceptance-Actor"])
  end
end
load_repo(repo, "controllers/dashboard/nevaeh_os_controller")
Dashboard::NevaehOsController.prepend_view_path(repo.join("app/views"))

# Stage has no production rows in this suite. Its state and workforce panel
# still run through the application's workspace model and controller.
Rails.application.routes.draw do
  scope "/dashboard/nevaeh", controller: "dashboard/nevaeh_os" do
    get "/", action: :index
    get "/state", action: :state
    get "/workforce", action: :workforce
    get "/worker_reports", action: :worker_reports
    get "/stage", action: :stage
    patch "/stage", action: :stage
    post "/ask", action: :ask
    get "/actions/:id", action: :action
  end
  get "/cable", to: ->(_) { [ 426, { "content-type" => "text/plain" }, [ "Streaming is outside this fixture" ] ] }
  get "/dashboard/nevaeh/assistant", to: ->(_) { [ 200, { "content-type" => "application/json" }, [ '{"state":"idle"}' ] ] }
end

if ARGV.first == "serve"
  require "puma"
  static = Rack::Files.new(repo.join("public"))
  app = lambda do |env|
    if env.fetch("PATH_INFO").start_with?("/nevaeh/", "/lightek/")
      static.call(env)
    else
      ActiveRecord::Base.connection_pool.with_connection do |db|
        db.schema_search_path = ENV.fetch("NEVAEH_OBJECTIVES_SCHEMA")
        Rails.application.call(env)
      end
    end
  end
  server = Puma::Server.new(app)
  server.add_tcp_listener("127.0.0.1", Integer(ENV.fetch("NEVAEH_OBJECTIVE_PORT")))
  thread = server.run
  STDOUT.puts("READY #{Process.pid}")
  STDOUT.flush
  trap("TERM") { server.stop }
  thread.join
  exit! 0
end

def actor(role = "admin")
  User.create!(first_name: "Browser", last_name: "Acceptance", email_address: "#{SecureRandom.hex(6)}@example.test",
    password: "fixture", role: role)
end

def business(site, owner)
  lead = LightekSales::Lead.create!(site: site, owner: owner, name: "Acceptance lead", company: "Acceptance",
    email: "#{SecureRandom.hex(6)}@example.test")
  campaign = LightekMarketing::Campaign.insert_all!([ { site_id: site.id, name: "Acceptance" } ]).rows.first.first
  connection = LightekMarketing::SocialConnection.create!(site: site, provider: "webhook", account_label: "Acceptance #{lead.id}",
    publish_endpoint: "https://example.test", credential_key: "fixture", enabled: false)
  slot = LightekMarketing::PublicationSlot.create!(site: site, campaign_id: campaign, connection: connection,
    scheduled_by: owner, request_key: SecureRandom.uuid, content_digest: "a" * 64, scheduled_at: 1.day.from_now)
  [ lead.id, slot.id ]
end

def design(owner, heading)
  studio = LightekDesign::StudioDocument
  document = studio.create!(user: owner, name: heading)
  data = studio.draft(document)
  data["sections"].first["data"]["heading"] = heading
  studio.publish!(record: document, document: data, expected_revision: studio.revision(document))
  document.id
end

owner, other = actor, actor
site = DymondSite::Site.create!(tenant: owner, name: "Acceptance", host: "127.0.0.1")
foreign = DymondSite::Site.create!(tenant: other, name: "Foreign", host: "other.example.test")
%w[about services stale].each { |slug| site.pages.create!(title: slug.titleize, slug: slug, published: false) }
NevaehOs::Dispatch.register!
NevaehOs::Workforce.install!(owner)
NevaehOs::WebsiteMarketing.configure!(actor: owner, site_id: site.id, enabled: true)
inputs = { owner: owner.id, other: other.id, site: site.id, foreign: foreign.id,
  business: 2.times.map { business(site, owner) }, designs: [ design(owner, "Saved hero"), design(owner, "Alternate hero") ] }
ENV.update("NEVAEH_OBJECTIVES_SCHEMA" => ActiveRecord::Base.connection.schema_search_path,
  "NEVAEH_OBJECTIVES_ROOT" => Rails.root.to_s, "NEVAEH_OBJECTIVE_FIXTURES" => JSON.generate(inputs), "NEVAEH_OBJECTIVE_RUBY" => RbConfig.ruby)
abort "Objective browser acceptance failed" unless system("node", repo.join("test/standalone/nevaeh_objectives_http_browser.cjs").to_s)
