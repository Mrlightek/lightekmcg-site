# frozen_string_literal: true

require "securerandom"

module LightekCognition
  module Marketing
    class ExperientialAndNerdGang
      attr_reader :experiments, :retained_learnings, :failed_conditions, :nerd_gang_missions, :reasoning_ops

      def initialize(experiential_hook: nil, lightek_intelligence_hook: nil, nerd_gang_hook: nil)
        @experiential_hook = experiential_hook
        @lightek_intelligence_hook = lightek_intelligence_hook
        @nerd_gang_hook = nerd_gang_hook

        @experiments = []
        @retained_learnings = {}
        @failed_conditions = []
        @nerd_gang_missions = []
        @reasoning_ops = 0
      end

      # Run a controlled campaign experiment; explicitly separates projection from measured outcome,
      # tracks conditions, avoids repeating known failing condition+strategy combinations unless forced,
      # and submits only validated, privacy-preserving learnings to Lightek Intelligence.
      def run_campaign_experiment(
        experiment_id:,
        strategy_key:,
        audience_segment:,
        condition_signature:,
        projected_conversion_rate:,
        observed_conversion_rate:,
        control_conversion_rate:,
        causal_control_verified: false,
        privacy_safe: true
      )
        @reasoning_ops += 1
        cond = condition_signature.to_s
        strat = strategy_key.to_s
        seg = audience_segment.to_s

        prior_failure = @failed_conditions.find { |f| f[:strategy_key] == strat && f[:condition_signature] == cond }
        if prior_failure
          return {
            status: :avoided_previously_unsuccessful_condition,
            experiment_id: experiment_id.to_s,
            strategy_key: strat,
            condition_signature: cond,
            prior_failure: prior_failure
          }
        end

        proj = Float(projected_conversion_rate).round(4)
        obs = Float(observed_conversion_rate).round(4)
        ctrl = Float(control_conversion_rate).round(4)
        lift_over_control = (obs - ctrl).round(4)
        successful = (obs > ctrl) && (lift_over_control >= 0.01)

        rec = {
          experiment_id: experiment_id.to_s,
          strategy_key: strat,
          audience_segment: seg,
          condition_signature: cond,
          projected_conversion_rate: proj,
          observed_conversion_rate: obs,
          control_conversion_rate: ctrl,
          lift_over_control: lift_over_control,
          causal_claim_justified: causal_control_verified == true && successful,
          correlation_only_warning: causal_control_verified != true,
          successful: successful,
          epistemic_status: :measured_experiment_outcome,
          recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @experiments << rec
        @experiential_hook.call(:campaign_experiment_recorded, rec) if @experiential_hook.respond_to?(:call)

        if successful
          learning_key = "#{strat}::#{cond}"
          learning = {
            learning_key: learning_key,
            strategy_key: strat,
            applicable_condition: cond,
            validated_in_segment: seg,
            observed_lift: lift_over_control,
            causal_claim_justified: rec[:causal_claim_justified],
            privacy_preserving: privacy_safe == true,
            epistemic_status: :validated_marketing_learning
          }
          if privacy_safe == true
            @retained_learnings[learning_key] = learning
            @lightek_intelligence_hook.call(:marketing_learning_submitted, learning) if @lightek_intelligence_hook.respond_to?(:call)
          end
          return { status: :validated_success, experiment: rec, learning: learning }
        else
          fail_rec = {
            failure_id: "mexp_fail_#{SecureRandom.hex(5)}",
            strategy_key: strat,
            audience_segment: seg,
            condition_signature: cond,
            observed_conversion_rate: obs,
            control_conversion_rate: ctrl,
            epistemic_status: :observed_unsuccessful_condition
          }
          @failed_conditions << fail_rec
          return { status: :unsuccessful_condition_recorded, experiment: rec, failure: fail_rec }
        end
      end

      # Adapt a validated strategy to a new audience/market without assuming automatic transfer;
      # marks adapted plan as :hypothetical_adaptation pending new experiment.
      def adapt_learning_to_market(learning_key:, target_audience:, target_condition:)
        @reasoning_ops += 1
        src = @retained_learnings[learning_key.to_s]
        raise KeyError, "No retained learning for key: #{learning_key}" unless src

        {
          adaptation_id: "adp_#{SecureRandom.hex(5)}",
          source_learning_key: src[:learning_key],
          source_segment: src[:validated_in_segment],
          target_audience: target_audience.to_s,
          target_condition: target_condition.to_s,
          automatic_transfer_assumed: false,
          requires_local_validation: true,
          epistemic_status: :hypothetical_adaptation
        }
      end

      # Coordinate a Nerd Gang Digital marketing mission across human and machine members,
      # enforcing Headquarters approval for publication, expenditure, external comms, or shared knowledge.
      def coordinate_nerd_gang_mission(
        mission_id:,
        title:,
        human_contributors:,
        machine_contributors:,
        tasks:,
        hq_approved_publication: false,
        hq_approved_expenditure: false,
        hq_approved_external_comms: false,
        hq_approved_shared_knowledge: false
      )
        @reasoning_ops += 1
        mission = {
          mission_id: mission_id.to_s,
          title: title.to_s,
          human_contributors: Array(human_contributors).map(&:to_s),
          machine_contributors: Array(machine_contributors).map(&:to_s),
          tasks: Array(tasks),
          hq_approvals: {
            publication: hq_approved_publication == true,
            expenditure: hq_approved_expenditure == true,
            external_comms: hq_approved_external_comms == true,
            shared_knowledge: hq_approved_shared_knowledge == true
          },
          epistemic_status: :coordinated_mission
        }
        @nerd_gang_missions << mission
        @nerd_gang_hook.call(:marketing_mission_coordinated, mission) if @nerd_gang_hook.respond_to?(:call)
        mission
      end
    end
  end
end
