# frozen_string_literal: true

require "rails/generators"
require "rails/generators/active_record/migration"

module LightekUniversity
  module Generators
    class InstallGenerator < ::Rails::Generators::Base
      include ::ActiveRecord::Generators::Migration
      namespace "lightek_university:install"
      source_root File.expand_path("templates", __dir__)

      class_option :database, type: :boolean, default: false,
                              desc: "Store the credential chain in a locked Active Record row"
      class_option :sidekiq, type: :boolean, default: false,
                             desc: "Generate a native Sidekiq worker in place of the Active Job adapter"

      def install_host_files
        template "initializer.rb.tt", "config/initializers/lightek_university.rb"
        copy_file "assessment_service.rb", "app/services/lightek_university_host/assessment_service.rb"
        if options[:sidekiq]
          copy_file "assessment_worker.rb", "app/workers/lightek_university_host/assessment_worker.rb"
        else
          copy_file "assessment_job.rb", "app/jobs/lightek_university_host/assessment_job.rb"
        end
      end

      def install_database_files
        return unless options[:database]

        migration_template "create_lightek_university_ledgers.rb.tt", "db/migrate/create_lightek_university_ledgers.rb"
        copy_file "ledger_state.rb", "app/models/lightek_university_host/ledger_state.rb"
        copy_file "database_storage.rb", "app/services/lightek_university_host/database_storage.rb"
      end
    end
  end
end
