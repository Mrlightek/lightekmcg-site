# frozen_string_literal: true

class IndexCommittedNevaehReasoningReceipts < ActiveRecord::Migration[8.0]
  disable_ddl_transaction!

  FILTER = <<~SQL.squish.freeze
    status = 'completed' AND command ->> 'kind' = 'reasoning'
    AND result ->> 'schema' = 'lightek.reasoning.receipt/2'
    AND result ->> 'reuse_state' = 'committed'
    AND result ->> 'success' = 'true'
  SQL
  KEYS = "user_id, (command ->> 'site_id'), (command -> 'targets'), (result ->> 'contract')".freeze
  PROCEDURE = "index_os_actions_on_reasoning_procedure"
  EXACT = "index_os_actions_on_reasoning_inputs"

  def up
    add_index :nevaeh_os_actions, "#{KEYS}, id DESC", where: FILTER,
      name: PROCEDURE, algorithm: :concurrently, if_not_exists: true
    add_index :nevaeh_os_actions, "#{KEYS}, md5((command -> 'inputs')::text), id DESC", where: FILTER,
      name: EXACT, algorithm: :concurrently, if_not_exists: true
  end

  def down
    remove_index :nevaeh_os_actions, name: EXACT, algorithm: :concurrently, if_exists: true
    remove_index :nevaeh_os_actions, name: PROCEDURE, algorithm: :concurrently, if_exists: true
  end
end
