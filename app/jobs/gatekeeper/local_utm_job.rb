# frozen_string_literal: true

module Gatekeeper
  class LocalUtmJob < ApplicationJob
    queue_as :default

    def perform(id)
      request = ProvisioningRequest.find_by(id: id)
      return unless request&.metadata.to_h&.key?(LocalUtmProvisioning::KEY)
      LocalUtmProvisioning.execute!(request)
    end
  end
end
