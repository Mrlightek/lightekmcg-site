# frozen_string_literal: true

require_relative "../lib/nevaeh/reasoning/engine_v5"
require_relative "../lib/nevaeh/discovery/experience_memory"
require_relative "../lib/nevaeh/discovery/discovery_engine"

module NevaehExperientialStack
  def self.build(persistence_load_hook: nil, persistence_adapter: nil, lightek_intelligence_hook: nil)
    engine = LightekCognition::Reasoning::EngineV5.new
    memory = LightekCognition::Discovery::ExperienceMemory.new(persistence_adapter: persistence_adapter)
    discovery = LightekCognition::Discovery::DiscoveryEngine.new(
      engine: engine,
      memory: memory,
      persistence_load_hook: persistence_load_hook,
      lightek_intelligence_hook: lightek_intelligence_hook
    )
    { engine: engine, memory: memory, discovery: discovery }
  end
end
