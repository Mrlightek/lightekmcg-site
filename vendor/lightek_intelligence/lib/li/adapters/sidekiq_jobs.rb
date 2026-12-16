# frozen_string_literal: true
module LI
  module Adapters
    # Sidekiq job bodies. The classes include Sidekiq::Job only when Sidekiq is loaded, so the core
    # library never depends on it. Wire your instance/central through the registry (Rails initializer).
    module Registry
      class << self
        attr_accessor :instance, :central
      end
    end

    class SyncJob
      include Sidekiq::Job if defined?(Sidekiq::Job)
      def perform = Registry.instance.sync!(Registry.central)
    end

    class SubmitJob
      include Sidekiq::Job if defined?(Sidekiq::Job)
      def perform(capsule_id) = Registry.instance.submit_to(Registry.central, capsule_id).to_s
    end
  end
end
