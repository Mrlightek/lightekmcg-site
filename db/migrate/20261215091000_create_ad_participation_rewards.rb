# frozen_string_literal: true

class CreateAdParticipationRewards < ActiveRecord::Migration[8.0]
  def change
    create_table :studio_ad_participation_pools do |t|
      t.references :payment, null: false, index: { unique: true }, foreign_key: { to_table: :studio_ad_payments }
      t.references :funding_transaction, null: false, index: { unique: true }, foreign_key: { to_table: :dymond_bank_transactions }
      t.references :approved_by, null: false, foreign_key: { to_table: :users }
      t.bigint :ceiling_cents, null: false
      t.bigint :protected_cost_cents, null: false
      t.integer :customer_bps, null: false
      t.timestamps
      t.check_constraint "ceiling_cents > 0 AND protected_cost_cents >= 0 AND customer_bps BETWEEN 1 AND 10000",
        name: "studio_ad_participation_pool_terms"
    end

    create_table :studio_ad_participation_rewards do |t|
      t.references :pool, null: false, foreign_key: { to_table: :studio_ad_participation_pools }
      t.references :customer, null: false, foreign_key: { to_table: :users }
      t.references :customer_account, null: false, foreign_key: { to_table: :dymond_bank_accounts }
      t.references :approved_by, null: false, foreign_key: { to_table: :users }
      t.references :settlement, index: { unique: true }, foreign_key: { to_table: :dymond_bank_transactions }
      t.string :request_key, null: false
      t.string :eligibility_key, null: false
      t.bigint :amount_cents, null: false
      t.datetime :accepted_at
      t.datetime :settled_at
      t.datetime :retry_at
      t.timestamps
      t.index :request_key, unique: true
      t.index :eligibility_key, unique: true
      t.index [ :retry_at, :id ], where: "settled_at IS NULL AND accepted_at IS NOT NULL",
        name: "studio_ad_participation_rewards_due"
      t.check_constraint "amount_cents > 0 AND ((settlement_id IS NULL) = (settled_at IS NULL)) AND (settled_at IS NULL OR accepted_at IS NOT NULL)",
        name: "studio_ad_participation_reward_confirmation"
    end
  end
end
