# frozen_string_literal: true

require_relative "../lib/lightek/lrsi/engine"

module LightekLRSI
  def self.build(
    lightek_intelligence_hook: nil,
    experiential_hook: nil,
    persistence_hook: nil,
    persistence_load_hook: nil,
    nerd_gang_hook: nil,
    coding_sandbox_hook: nil,
    domain_hooks: {}
  )
    LightekCognition::LRSI::Engine.new(
      lightek_intelligence_hook: lightek_intelligence_hook,
      experiential_hook: experiential_hook,
      persistence_hook: persistence_hook,
      persistence_load_hook: persistence_load_hook,
      nerd_gang_hook: nerd_gang_hook,
      coding_sandbox_hook: coding_sandbox_hook,
      domain_hooks: domain_hooks
    )
  end
end
