# frozen_string_literal: true

require Rails.root.join("vendor/lightek_cognition/lib/brain").to_s

module NevaehOs
  module Brain
    PROFILE = "nevaeh.brain.profile"
    PLAN = "money.brain.operating_plan"
    CAPABILITIES = [PROFILE, PLAN].freeze

    module_function

    def call(actor:, site:, capability:, payload:)
      raise LightekPwa::Policy::Denied, "An active account is required" unless LightekPeople::LifecycleAccess.active?(actor)
      policy = LightekPwa::Policy.new(user: actor, site: site)
      case capability
      when PROFILE
        policy.authorize!
        raise ArgumentError, "Profile accepts no inputs" unless payload == {}
        LightekCognition::Brain.profile
      when PLAN
        policy.authorize!("money")
        LightekCognition::Brain.operating_plan(payload)
      else
        raise ArgumentError, "Unknown brain capability"
      end
    end
  end
end
