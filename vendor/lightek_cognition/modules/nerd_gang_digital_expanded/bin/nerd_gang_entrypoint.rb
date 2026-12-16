# frozen_string_literal: true

require_relative "../lib/nerd_gang/membership"
require_relative "../lib/nerd_gang/organization"
require_relative "../lib/nerd_gang/collective_intelligence"
require_relative "../lib/nerd_gang/missions"
require_relative "../lib/nerd_gang/nevaeh_coordinator"

module NerdGangDigital
  def self.build(
    persistence_hook: nil,
    persistence_load_hook: nil,
    authorization_hook: nil,
    lightek_intelligence_hook: nil,
    scientific_intelligence_hook: nil,
    financial_intelligence_hook: nil,
    dymond_bank_hook: nil,
    commerce_hook: nil,
    university_hook: nil
  )
    membership = NerdGang::MembershipRegistry.new(
      persistence_hook: persistence_hook,
      authorization_hook: authorization_hook
    )
    organization = NerdGang::OrganizationStructure.new(
      membership: membership,
      persistence_hook: persistence_hook
    )
    ci = NerdGang::CollectiveIntelligence.new(
      membership: membership,
      organization: organization,
      lightek_intelligence_hook: lightek_intelligence_hook,
      scientific_intelligence_hook: scientific_intelligence_hook,
      financial_intelligence_hook: financial_intelligence_hook,
      dymond_bank_hook: dymond_bank_hook,
      commerce_hook: commerce_hook,
      university_hook: university_hook,
      persistence_hook: persistence_hook,
      persistence_load_hook: persistence_load_hook
    )
    missions = NerdGang::MissionCoordinator.new(
      membership: membership,
      organization: organization,
      collective_intelligence: ci,
      persistence_hook: persistence_hook
    )
    nevaeh = NerdGang::NevaehCoordinator.new(
      membership: membership,
      organization: organization,
      collective_intelligence: ci,
      missions: missions
    )

    {
      membership: membership,
      organization: organization,
      collective_intelligence: ci,
      missions: missions,
      nevaeh: nevaeh
    }
  end
end
