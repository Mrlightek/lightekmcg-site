# frozen_string_literal: true

require_relative "../lib/lightek/scientific/principle_registry"
require_relative "../lib/lightek/scientific/engineering_demonstrations"

module LightekScientificIntelligence
  def self.build(lightek_intelligence_hook: nil)
    registry = LightekCognition::Scientific::PrincipleRegistry.new(lightek_intelligence_hook: lightek_intelligence_hook)
    demos = LightekCognition::Scientific::EngineeringDemonstrations.new(registry: registry)
    {
      registry: registry,
      demos: demos,
      interfaces: {
        lightek_intelligence: registry,
        nevaeh: registry,
        lightek_studio: demos,
        embedded_systems: demos
      }
    }
  end
end
