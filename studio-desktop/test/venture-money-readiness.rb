# frozen_string_literal: true

require_relative "../../app/services/lightek_pwa/venture_money_readiness" unless defined?(LightekPwa::VentureMoneyReadiness)

USER = Object.new
SITE = Object.new
GROUPS = Object.new

def expect(actual, expected)
  raise "Unexpected venture readiness result" unless actual == expected
end

module LightekPwa
  class CreatorSupport
    class << self
      attr_accessor :enabled

      def enabled?(site)
        expect(site, SITE)
        enabled
      end
    end
  end

  class Plans
    class << self
      attr_accessor :plan

      def current(user, site)
        expect([ user, site ], [ USER, SITE ])
        Struct.new(:plan_key).new(plan) if plan
      end
    end
  end

  class CreatorOffer
    def self.exists?(site:, creator:, enabled:)
      expect([ site, creator, enabled ], [ SITE, USER, true ])
      true
    end
  end
end

class SusuMembership
  def self.where(user:)
    expect(user, USER)
    self
  end

  def self.select(column)
    expect(column, :susu_group_id)
    GROUPS
  end
end

class SusuContribution
  class << self
    attr_accessor :settled
  end

  def self.succeeded
    self
  end

  def self.where(**scope)
    expect(scope, { user: USER, susu_group_id: GROUPS }) unless scope.empty?
    self
  end

  def self.not(paid_at:)
    expect(paid_at, nil)
    self
  end

  def self.exists?
    settled
  end
end

readiness = LightekPwa::VentureMoneyReadiness.new(user: USER, site: SITE)
expect(readiness.summary(susu_linked: false), {
  creator_subscription: "unavailable", infrastructure_fee: "no_verified_plan",
  monthly_card_balance_load: "unavailable", susu_ledger: "unlinked"
})

LightekPwa::CreatorSupport.enabled = true
expect(readiness.summary(susu_linked: true), {
  creator_subscription: "offer_enabled", infrastructure_fee: "no_verified_plan",
  monthly_card_balance_load: "unavailable", susu_ledger: "no_settled_contribution"
})

LightekPwa::CreatorSupport.enabled = false
LightekPwa::Plans.plan = "business"
SusuContribution.settled = true
expect(readiness.summary(susu_linked: true), {
  creator_subscription: "unavailable", infrastructure_fee: "business",
  monthly_card_balance_load: "unavailable", susu_ledger: "settled_contribution_on_record"
})
puts "Venture readiness kept creator support, infrastructure, card loads, and Susu separate."
