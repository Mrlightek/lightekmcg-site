# frozen_string_literal: true

class CreateNevaehKnowledgeExchange < ActiveRecord::Migration[8.0]
  def change
    create_table :nevaeh_knowledge_networks do |t|
      t.string :key, null: false
      t.jsonb :signing_box, null: false
      t.jsonb :state, null: false, default: {}
      t.timestamps
      t.index :key, unique: true
    end

    create_table :nevaeh_knowledge_members do |t|
      t.references :network, null: false, foreign_key: { to_table: :nevaeh_knowledge_networks }
      t.references :user, null: false, foreign_key: true
      t.string :client_key, null: false
      t.text :public_key, null: false
      t.boolean :revoked, null: false, default: false
      t.timestamps
      t.index :client_key, unique: true
      t.index [ :network_id, :user_id ], unique: true
      t.index [ :network_id, :public_key ], unique: true
    end

    create_table :nevaeh_knowledge_entries do |t|
      t.references :network, null: false, foreign_key: { to_table: :nevaeh_knowledge_networks }
      t.bigint :sequence, null: false
      t.string :digest, null: false
      t.string :operation_key
      t.jsonb :payload, null: false
      t.timestamps
      t.index [ :network_id, :sequence ], unique: true
      t.index [ :network_id, :digest ], unique: true
      t.index [ :network_id, :operation_key ], unique: true
    end

    create_table :nevaeh_knowledge_contributions do |t|
      t.references :member, null: false, foreign_key: { to_table: :nevaeh_knowledge_members }
      t.references :reviewer, foreign_key: { to_table: :users }
      t.string :digest, null: false
      t.string :status, null: false
      t.jsonb :envelope, null: false, default: {}
      t.jsonb :receipt, null: false, default: {}
      t.datetime :approved_at
      t.datetime :queued_at
      t.timestamps
      t.index [ :member_id, :digest ], unique: true
      t.index [ :status, :id ]
    end

    create_table :nevaeh_knowledge_clients do |t|
      t.references :user, null: false, foreign_key: true
      t.string :client_key, null: false
      t.string :network_key, null: false
      t.text :central_public_key, null: false
      t.jsonb :private_box, null: false
      t.timestamps
      t.index [ :user_id, :client_key ], unique: true
    end
  end
end
