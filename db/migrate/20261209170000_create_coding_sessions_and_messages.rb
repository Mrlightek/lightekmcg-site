# frozen_string_literal: true

class CreateCodingSessionsAndMessages < ActiveRecord::Migration[8.0]
  def change
    create_table :coding_sessions do |table|
      table.references :user, null: false, foreign_key: true
      table.string :title, limit: 160, null: false
      table.jsonb :language_stack, default: [], null: false
      table.string :status, default: "active", null: false
      table.timestamps

      table.index [ :user_id, :updated_at, :id ]
      table.check_constraint "status IN ('active', 'archived')", name: "coding_sessions_status"
      table.check_constraint "jsonb_typeof(language_stack) = 'array'", name: "coding_sessions_language_stack"
    end

    create_table :coding_messages do |table|
      table.references :coding_session, null: false, foreign_key: { on_delete: :cascade }, index: false
      table.string :role, null: false
      table.text :content, null: false
      table.jsonb :code_artifacts, default: [], null: false
      table.jsonb :metadata, default: {}, null: false
      table.timestamps

      table.index [ :coding_session_id, :id ]
      table.check_constraint "role IN ('user', 'assistant', 'system', 'tool')", name: "coding_messages_role"
      table.check_constraint "jsonb_typeof(code_artifacts) = 'array'", name: "coding_messages_code_artifacts"
      table.check_constraint "jsonb_typeof(metadata) = 'object'", name: "coding_messages_metadata"
    end
  end
end
