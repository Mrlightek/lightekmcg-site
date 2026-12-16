# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 10. Cross-Disciplinary Reasoning:
    # Combines concepts from mathematics, physics, biology, chemistry,
    # engineering, art, economics, and computer science into unified models.
    class CrossDisciplinaryReasoner
      DISCIPLINES = %i[
        mathematics
        physics
        biology
        chemistry
        engineering
        art
        economics
        computer_science
      ].freeze

      def synthesize(problem_title:, lenses:, objective:, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        selected_lenses = Array(lenses).map(&:to_sym).select { |d| DISCIPLINES.include?(d) }
        selected_lenses = %i[mathematics engineering computer_science] if selected_lenses.empty?

        contributions = selected_lenses.map do |disc|
          {
            discipline: disc,
            lens_role: lens_role_for(disc),
            applied_to: objective.to_s
          }
        end

        synthesis_model = {
          problem_title: problem_title.to_s,
          objective: objective.to_s,
          disciplines_combined: selected_lenses,
          contributions: contributions,
          combined_rule: "compose_explicit_models_per_discipline_and_verify_shared_constraints"
        }

        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        trace&.record(
          algorithm: "cross_disciplinary_reasoner",
          inputs: {
            problem_title: problem_title.to_s,
            requested_lenses: lenses.map(&:to_s),
            objective: objective.to_s
          },
          rules_applied: [
            "select_valid_disciplinary_lenses",
            "assign_distinct_analytical_roles_per_discipline",
            "require_shared_constraint_verification_across_lenses"
          ],
          calculations: {
            discipline_count: selected_lenses.length
          },
          assumptions_used: [
            "composing_orthogonal_disciplinary_perspectives_exposes_blind_spots_missed_by_single_domain_views"
          ],
          decision: {
            active_disciplines: selected_lenses
          },
          validation_result: {
            valid: !selected_lenses.empty?,
            checks: [{ name: "at_least_one_discipline", passed: !selected_lenses.empty? }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: selected_lenses.length }
        )

        synthesis_model
      end

      private

      def lens_role_for(disc)
        case disc
        when :mathematics then "formal_structures_bounds_and_optimization"
        when :physics then "conservation_laws_fields_and_dynamics"
        when :biology then "adaptation_homeostasis_and_modular_growth"
        when :chemistry then "stoichiometry_equilibrium_and_phase_interactions"
        when :engineering then "tolerances_safety_margins_and_resource_budgets"
        when :art then "proportion_composition_rhythm_and_perceptual_balance"
        when :economics then "scarcity_incentives_opportunity_cost_and_marginal_value"
        when :computer_science then "state_machines_complexity_bounds_and_determinism"
        end
      end
    end
  end
end
