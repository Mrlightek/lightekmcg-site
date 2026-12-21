# frozen_string_literal: true

class CreateNevaehStudioDeliveries < ActiveRecord::Migration[8.0]
  def change
    create_table :nevaeh_studio_deliveries do |t|
      t.references :user, null: false, index: false, foreign_key: { on_delete: :cascade }
      t.references :studio_scene, null: false, foreign_key: { on_delete: :cascade }
      t.date :delivery_on, null: false
      t.string :team, limit: 80, null: false
      t.datetime :intro_change_cleared_at
      t.timestamps
      t.index [ :user_id, :studio_scene_id ], unique: true
    end
  end
end
