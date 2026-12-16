# frozen_string_literal: true

class RegisterStudioVoiceGenerator < ActiveRecord::Migration[8.0]
  def up
    load Rails.root.join("db/seeds/lightek_studio_workspace_capabilities.rb")
  end

  def down
    NevaehCapability.where(slug: "studio.workspace.voice.generate").delete_all
  end
end
