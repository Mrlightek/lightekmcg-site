# frozen_string_literal: true

# Standalone PostgreSQL test boot for the reasoning acceptance suite. The
# private host gems' User and DymondSite records use the same DB contracts here.
ENV["RAILS_ENV"] = "test"
require "uri"
require "securerandom"
require "fileutils"

database_url = ENV.fetch("NEVAEH_REASONING_TEST_DATABASE_URL")
destination = URI(database_url)
unless %w[postgres postgresql].include?(destination.scheme) &&
  %w[127.0.0.1 localhost].include?(destination.host) && destination.query.nil?
  abort "Use a local PostgreSQL test database URL without query options"
end
ENV["DATABASE_URL"] = database_url
require "rails"
require "active_record/railtie"
require "active_storage/engine"
require "active_support/test_case"
require "active_support/testing/assertions"
require "minitest/autorun"
require "tmpdir"

repo = Pathname(__dir__).join("../../../..").realpath
root = Pathname(Dir.mktmpdir("reasoning-rails-test-"))
File.symlink(repo.join("vendor"), root.join("vendor"))
root.join("config").mkpath
root.join("config/storage.yml").write("test:\n  service: Disk\n  root: #{root.join('storage')}\nlocal:\n  service: Disk\n  root: #{root.join('storage')}\n")
ReasoningAcceptance = Class.new(Rails::Application) do
  config.root = root
  config.eager_load = false
  config.logger = Logger.new(nil)
  config.secret_key_base = "isolated-test-only"
  config.active_storage.service = :test
  config.active_job.queue_adapter = :test
end
ReasoningAcceptance.initialize!

ActiveRecord::Base.establish_connection(database_url)
namespace = "nevaeh_reasoning_test_#{SecureRandom.hex(8)}"
connection = ActiveRecord::Base.connection
connection.create_schema(namespace)
connection.schema_search_path = namespace
Minitest.after_run do
  connection.schema_search_path = "public"
  connection.drop_schema(namespace)
  FileUtils.remove_entry(root)
end
tables = %w[active_storage_attachments active_storage_blobs active_storage_variant_records studio_assets
            nevaeh_os_actions nevaeh_capabilities dymond_site_sites dymond_site_pages lightek_agency_installed_packages
            lightek_pwa_applications lightek_pwa_surfaces lightek_pwa_platform_operators lightek_pwa_purchases lightek_agency_site_memberships
            lightek_sales_leads gatekeeper_nodes marlon_tickets lightek_marketing_publication_slots lightek_marketing_social_posts lightek_marketing_campaigns lightek_marketing_social_connections
            release_assurance_candidates release_assurance_environments release_assurance_workflows release_assurance_runs
            release_assurance_defects]
schema = repo.join("db/schema.rb").read
ActiveRecord::Schema.define do
  create_table(:users) do |t|
    %w[first_name last_name email_address password role].each { |field| t.string field }
    t.datetime :access_suspended_at
  end
  tables.each do |name|
    sql = schema[/^  create_table "#{name}".*?^  end$/m]
    raise "Missing schema for #{name}" unless sql
    instance_eval(sql.sub(", force: :cascade", ""), "db/schema.rb")
  end
end

def load_repo(repo, *names)
  names.each { |name| require repo.join("app", name).to_s }
end
load_repo(repo, "services/lightek_pwa/source_runtime", "models/application_record")
class User < ApplicationRecord
  def profile = nil
end
module DymondSite
  class Site < ApplicationRecord
    self.table_name = "dymond_site_sites"
    belongs_to :tenant, polymorphic: true
    has_many :pages, class_name: "DymondSite::Page", foreign_key: :site_id
  end
  class Page < ApplicationRecord
    self.table_name = "dymond_site_pages"
  end
end
load_repo(repo, *%w[models/lightek_agency/installed_package models/lightek_pwa/application models/lightek_pwa/surface
  models/lightek_pwa/platform_operator models/lightek_pwa/purchase models/nevaeh_os_action models/nevaeh_capability models/studio_asset
  services/lightek_agency/package_policy services/lightek_pwa/policy services/lightek_pwa/plans services/lightek_pwa/network
  services/lightek_settings/website_identity services/gatekeeper services/gatekeeper/authorization_service services/gatekeeper/authorization_decision
  services/studio/pwa_access services/studio/library/resources services/studio/workers/workspace services/studio/compute/guardrails
  services/nevaeh_intelligences/work_order services/nevaeh_intelligences/structured_ticket services/nevaeh_intelligences/structured_actions
  services/nevaeh_orchestration/capability_registry services/nevaeh_orchestration/native_contracts services/nevaeh_os/agents
  services/nevaeh_os/website_pages services/nevaeh_os/dispatch services/nevaeh_os/worker services/nevaeh_os/executor
  services/nevaeh_os/reasoning_operations services/nevaeh_os/reasoning])

module Marlon
  class Ticket < ApplicationRecord
    self.table_name = "marlon_tickets"
    belongs_to :submitted_by, class_name: "User"
  end
end

load_repo(repo, *%w[models/concerns/sales_site_record models/lightek_growth/visit models/lightek_sales/lead models/lightek_sales/account
  models/lightek_sales/opportunity models/lightek_sales/routing_rule models/lightek_marketing/contact
  models/lightek_marketing/publication_slot models/lightek_marketing/social_post models/lightek_marketing/campaign
  models/lightek_marketing/social_connection models/lightek_agency/site_membership
  models/gatekeeper_node services/release_assurance/source models/release_assurance/candidate models/release_assurance/environment
  models/release_assurance/workflow models/release_assurance/run models/release_assurance/defect
  services/lightek_people/lifecycle_access services/lightek_agency/access services/lightek_sales/access
  services/lightek_sales/workspace services/lightek_growth/workspace services/nevaeh_customer_service/cases
  services/gatekeeper/hosting/access services/gatekeeper/website_owner_access services/gatekeeper/website_deployment
  services/release_assurance/policy services/release_assurance/readiness services/nevaeh_os/platform_actions])

migration = repo.join("db/migrate/20261214123000_index_committed_nevaeh_reasoning_receipts.rb")
require migration.to_s
IndexCommittedNevaehReasoningReceipts.new.migrate(:up)
