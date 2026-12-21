# frozen_string_literal: true

class IndexAndRegisterStudioResources < ActiveRecord::Migration[8.0]
  disable_ddl_transaction!

  INDEX = "index_studio_assets_on_resource_metadata"
  ACTIONS = %w[library_lookup library_resources].freeze

  def up
    add_index :studio_assets, :metadata, using: :gin, opclass: :jsonb_path_ops,
      where: %q(kind = 'resource' OR metadata @> '{"source_schema":"lightek.still-asset/1"}'),
      name: INDEX, algorithm: :concurrently, if_not_exists: true
    ACTIONS.each do |action|
      slug = "studio.workspace.#{action.tr('_', '.')}"
      NevaehCapability.find_or_create_by!(slug: slug) do |record|
        record.assign_attributes(name: slug.humanize, domain: "studio", intent_name: "studio_workspace_#{action}",
          description: "Access reusable Studio assets in the authenticated workspace.",
          handler: "Studio::Workers::Workspace", queue: "default", priority: 5, gatekeeper_capability: slug,
          event_types: [ "#{slug}.requested" ], enabled: true, intent_patterns: [], expected_outcome: {},
          failure_policy: { "retries" => 0, "escalate" => true }, realtime: {}, input_adapter: {},
          metadata: { "surface" => "studio" }, knowledge_article_ids: [])
      end
    end
  end

  def down
    NevaehCapability.where(slug: ACTIONS.map { |action| "studio.workspace.#{action.tr('_', '.')}" }).delete_all
    remove_index :studio_assets, name: INDEX, algorithm: :concurrently, if_exists: true
  end
end
