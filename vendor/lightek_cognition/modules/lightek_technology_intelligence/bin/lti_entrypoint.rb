# frozen_string_literal: true

require_relative "../lib/lightek/lti/engine"

module LightekLTI
  def self.build(**hooks)
    LightekCognition::LTI::Engine.new(**hooks)
  end
end
