# frozen_string_literal: true

require Rails.root.join("vendor/lightek_cognition/lib/brain").to_s
require Rails.root.join("vendor/lightek_cognition/modules/nevaeh_experiential_complete/lib/nevaeh/discovery/experience_memory").to_s

module NevaehOs
  module Brain
    PROFILE = "nevaeh.brain.profile"
    PLAN = "money.brain.operating_plan"
    EXPERIENCE = "nevaeh.brain.experience"
    CAPABILITIES = ([PROFILE, PLAN, EXPERIENCE] + BrainOperations::CAPABILITIES).freeze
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
          reusable_automatically: false
        )
      end
      { source: "nevaeh_os_actions", scope: "current_actor_and_site", episodes: memory.episodes,
        live_revalidation_required: true }
    end
  end
end
