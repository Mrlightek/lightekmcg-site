class BindCloudNodesToManagedDevices < ActiveRecord::Migration[8.0]
  def change
    add_reference :network_managed_devices, :gatekeeper_node, foreign_key: true, index: { unique: true }
  end
end
