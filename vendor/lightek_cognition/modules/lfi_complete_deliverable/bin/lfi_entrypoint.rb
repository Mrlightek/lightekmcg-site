# frozen_string_literal: true

require_relative "../lib/nevaeh/lfi/core_intelligence"
require_relative "../lib/nevaeh/lfi/analytical_suite"

module LightekFinancialIntelligence
  def self.build_stack(dymond_bank_hook: nil)
    core = LightekCognition::LFI::CoreIntelligence.new(dymond_bank_hook: dymond_bank_hook)
    suite = LightekCognition::LFI::AnalyticalSuite.new(core: core)
    { core: core, suite: suite }
  end
end
