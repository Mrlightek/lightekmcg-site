# frozen_string_literal: true

class CreateLightekUniversity < ActiveRecord::Migration[8.0]
  def change
    create_table :university_assessments do |t|
      t.references :actor, null: false, foreign_key: { to_table: :users }
      t.string :request_key, null: false, limit: 128
      t.string :lab_id, null: false, limit: 80
      t.string :manifest_sha256, null: false, limit: 64
      t.string :learner_type, null: false, limit: 6
      t.string :engine_version, null: false, limit: 80
      t.string :submission_sha256, null: false, limit: 64
      t.jsonb :submitted_inputs, null: false
      t.string :telemetry_sha256, limit: 64
      t.jsonb :feedback
      t.jsonb :credential
      t.timestamps
      t.index [ :actor_id, :request_key ], unique: true
      t.index [ :actor_id, :learner_type, :id ], name: "idx_university_assessments_actor_learner"
      t.check_constraint "learner_type IN ('human', 'engine')", name: "university_assessments_learner_type"
    end

    create_table :university_evidence_files do |t|
      t.string :telemetry_sha256, null: false, limit: 64
      t.string :path, null: false, limit: 280
      t.binary :bytes, null: false
      t.index [ :telemetry_sha256, :path ], unique: true
    end

    create_table :university_ledger_states, id: :string, primary_key: :name do |t|
      t.binary :ledger_jsonl, null: false
    end
  end
end
