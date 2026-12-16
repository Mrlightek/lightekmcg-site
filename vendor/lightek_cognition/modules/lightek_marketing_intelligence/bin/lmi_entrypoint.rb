# frozen_string_literal: true

require_relative "../lib/lightek/marketing/foundations_and_strategy"
require_relative "../lib/lightek/marketing/creative_pr_revenue"
require_relative "../lib/lightek/marketing/experiential_and_nerd_gang"

module LightekMarketingIntelligence
  def self.build(
    lightek_intelligence_hook: nil,
    experiential_hook: nil,
    financial_intelligence_hook: nil,
    studio_hook: nil,
    cms_hook: nil,
    crm_hook: nil,
    commerce_hook: nil,
    accounting_hook: nil,
    nerd_gang_hook: nil
  )
    foundations = LightekCognition::Marketing::FoundationsAndStrategy.new(
      financial_intelligence_hook: financial_intelligence_hook,
      lightek_intelligence_hook: lightek_intelligence_hook
    )
    creative_pr_revenue = LightekCognition::Marketing::CreativePrRevenue.new(
      foundations: foundations,
      studio_hook: studio_hook,
      cms_hook: cms_hook,
      crm_hook: crm_hook,
      commerce_hook: commerce_hook,
      accounting_hook: accounting_hook,
      financial_intelligence_hook: financial_intelligence_hook
    )
    experiential_ng = LightekCognition::Marketing::ExperientialAndNerdGang.new(
      experiential_hook: experiential_hook,
      lightek_intelligence_hook: lightek_intelligence_hook,
      nerd_gang_hook: nerd_gang_hook
    )

    {
      foundations: foundations,
      creative_pr_revenue: creative_pr_revenue,
      experiential_nerd_gang: experiential_ng
    }
  end
end
