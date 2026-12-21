# frozen_string_literal: true

class CreateStudioVoiceProfiles < ActiveRecord::Migration[8.0]
  def up
    create_table :studio_voice_profiles do |t|
      t.references :owner, null: false, foreign_key: { to_table: :users, on_delete: :cascade }
      t.references :site, null: false, foreign_key: { to_table: :dymond_site_sites, on_delete: :cascade }
      t.string :name, limit: 80, null: false
      t.string :request_key, limit: 100, null: false
      t.datetime :permission_confirmed_at, null: false
      t.timestamps
      t.index %i[owner_id site_id request_key], unique: true, name: "index_studio_voice_profiles_on_request"
    end
    load Rails.root.join("db/seeds/lightek_studio_workspace_capabilities.rb")
  end

  def down
    NevaehCapability.where(slug: %w[studio.workspace.voice.profiles studio.workspace.voice.profile.remove]).delete_all
    drop_table :studio_voice_profiles
  end
end
