class AddStudioToApplicationTemplates < ActiveRecord::Migration[8.0]
  def change
    add_column :gatekeeper_application_templates, :install_studio, :boolean, default: true, null: false
  end
end
