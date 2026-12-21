# frozen_string_literal: true

require Rails.root.join("vendor/lightek_cognition/lib/brain").to_s
require Rails.root.join("vendor/lightek_cognition/modules/nevaeh_experiential_complete/lib/nevaeh/discovery/experience_memory").to_s

module NevaehOs
  module Brain
    PROFILE = "nevaeh.brain.profile"
    PLAN = "money.brain.operating_plan"
    EXPERIENCE = "nevaeh.brain.experience"
    CAPABILITIES = ([ PROFILE, PLAN, EXPERIENCE ] + BrainOperations::CAPABILITIES).freeze
    HISTORY_LIMIT = 12

    module_function

    def call(actor:, site:, capability:, payload:)
      raise LightekPwa::Policy::Denied, "An active account is required" unless LightekPeople::LifecycleAccess.active?(actor)
      policy = LightekPwa::Policy.new(user: actor, site: site)
      case capability
      when PROFILE
        policy.authorize!
        raise ArgumentError, "Profile accepts no inputs" unless payload == {}
        LightekCognition::Brain.profile
      when EXPERIENCE
        policy.authorize!
        raise ArgumentError, "Experience accepts no inputs" unless payload == {}
        experience(actor: actor, site: site)
      when PLAN
        policy.authorize!("money")
        LightekCognition::Brain.operating_plan(payload)
      else
        BrainOperations.call(actor: actor, site: site, capability: capability, payload: payload, policy: policy)
      end
    end

    # Presentation only: expose the validated outcome without altering the
    # committed receipt, its procedure, or its authority to be reused.
    def gcd_receipt_summary(action)
      result = action.result
      return unless action.status == "completed" && action.command["targets"] == [ "brain_lti_gcd" ] &&
        result["schema"] == Reasoning::RECEIPT_SCHEMA && result["success"] == true && result["reuse_state"] == "committed"

      gcd = result.dig("outcome", "brain_lti_gcd", "gcd")
      return unless gcd.is_a?(Integer) && result.dig("evidence", "brain_lti_gcd", "verification") == "Ruby Integer#gcd"

      inputs = action.command.fetch("inputs")
      mode = case result["mode"]
      when "validated_procedure" then "I reused a previously validated procedure on new inputs."
      when "validated_outcome" then "I independently rechecked a previously validated outcome."
      when "reasoned" then "I executed a new procedure."
      else return
      end
      "The GCD of #{inputs.fetch('gcd_a')} and #{inputs.fetch('gcd_b')} is #{gcd}. #{mode} " \
        "Independently verified with Ruby Integer#gcd and recorded as receipt ##{action.id}. Future reuse still requires live verification."
    end

    # The existing committed action journal is authoritative. The supplied
    # ExperienceMemory is only a bounded projection; no second durable store.
    # A failed action is retained as an observation, not a falsified hypothesis.
    def experience(actor:, site:)
      memory = ::LightekCognition::Discovery::ExperienceMemory.new(max_episodes: HISTORY_LIMIT)
      rows = NevaehOsAction.where(user: actor, status: %w[completed failed])
        .where("command ->> 'kind' = ? AND command ->> 'site_id' = ?", Reasoning::KIND, site.id.to_s)
        .order(id: :desc).limit(HISTORY_LIMIT)
      rows.each do |action|
        # Reauthorize each receipt under the actor's current capability and
        # resource access; never surface revoked or foreign records.
        receipt = Receipts.visible(action)
        next if receipt[:status] == "evidence_unavailable"

        result = receipt[:result]
        next unless result.is_a?(Hash) && result["schema"] == Reasoning::RECEIPT_SCHEMA

        committed = action.status == "completed" && result["reuse_state"] == "committed" && result["success"] == true
        failed = action.status == "failed" && result["success"] == false
        next unless committed || failed

        memory.record_episode(
          episode_id: "reasoning-receipt:#{action.id}",
          recorded_at: action.created_at.utc.iso8601,
          receipt_id: action.id,
          targets: action.command.fetch("targets"),
          epistemic_status: committed ? "historically_validated_receipt" : "failed_execution",
          mode: result["mode"],
          reusable_automatically: false,
          summary: committed ? gcd_receipt_summary(action) : nil
        )
      end
      { source: "nevaeh_os_actions", scope: "current_actor_and_site", episodes: memory.episodes,
        live_revalidation_required: true }
    end
  end
end
