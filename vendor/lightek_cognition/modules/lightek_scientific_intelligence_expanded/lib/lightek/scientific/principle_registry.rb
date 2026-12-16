# frozen_string_literal: true

require "bigdecimal"
require "json"
require "digest"
require "securerandom"

module LightekCognition
  module Scientific
    # Reusable scientific concept graph & dimensional/physical constraint checker.
    # Preserves original LSI capabilities and expands into chemistry, chemical engineering,
    # and sustainable energy research for modular shipping-container facilities.
    # Explicitly distinguishes:
    # - :calculated_prediction
    # - :simulated_result
    # - :experimentally_verified_observation
    class PrincipleRegistry
      attr_reader :concepts, :knowledge_store, :reasoning_ops, :lightek_exports
      attr_writer :reasoning_ops

      def initialize(lightek_intelligence_hook: nil)
        @lightek_intelligence_hook = lightek_intelligence_hook
        @concepts = {}
        @knowledge_store = {}
        @reasoning_ops = 0
        @lightek_exports = []
        register_foundational_concepts
      end

      def register_concept(id:, domain:, dimensions:, formula_summary:, constraints: {})
        @reasoning_ops += 1
        rec = {
          id: id.to_sym,
          domain: domain.to_sym,
          dimensions: dimensions,
          formula_summary: formula_summary.to_s,
          constraints: constraints
        }
        @concepts[rec[:id]] = rec
        rec
      end

      def identify_principles(problem_tags)
        @reasoning_ops += 1
        tags = Array(problem_tags).map(&:to_sym)
        @concepts.values.select { |c| tags.include?(c[:id]) || tags.include?(c[:domain]) }
      end

      def decompose_problem(problem_id:, steps:)
        @reasoning_ops += 1
        Array(steps).each_with_index.map do |st, i|
          {
            order: i + 1,
            problem_id: problem_id.to_s,
            subproblem: st[:subproblem].to_s,
            principles: Array(st[:principles]).map(&:to_sym)
          }
        end
      end

      def check_dimensions_and_constraints(values_with_units:, physical_checks: {})
        @reasoning_ops += 1
        violations = []
        values_with_units.each do |name, spec|
          val = Float(spec[:value])
          unit = spec[:unit].to_s
          expected_unit = spec[:expected_unit].to_s
          if !expected_unit.empty? && unit != expected_unit
            violations << "#{name}: unit mismatch (got '#{unit}', expected '#{expected_unit}')"
          end
          if !val.finite?
            violations << "#{name}: non-finite value"
          end
          if spec[:positive] && val <= 0.0
            violations << "#{name}: must be > 0 (got #{val})"
          end
          if spec[:non_negative] && val < 0.0
            violations << "#{name}: must be >= 0 (got #{val})"
          end
        end

        physical_checks.each do |label, cond_hash|
          actual = Float(cond_hash[:actual])
          limit = Float(cond_hash[:limit])
          mode = cond_hash[:mode] || :lte
          ok = case mode
               when :lte then actual <= limit
               when :gte then actual >= limit
               else false
               end
          violations << "#{label}: physical limit violated (actual=#{actual}, limit=#{limit}, mode=#{mode})" unless ok
        end

        { valid: violations.empty?, violations: violations }
      end

      def build_hypothesis(id:, statement:, falsification_test:, assumptions: {})
        @reasoning_ops += 1
        {
          hypothesis_id: id.to_s,
          statement: statement.to_s,
          falsification_test: falsification_test.to_s,
          assumptions: assumptions,
          epistemic_type: :falsifiable_hypothesis
        }
      end

      def compare_prediction_vs_observation(predicted_value:, simulated_value: nil, observed_physical_value: nil, tolerance_rel: 0.15)
        @reasoning_ops += 1
        pred = Float(predicted_value)
        obs = observed_physical_value.nil? ? nil : Float(observed_physical_value)
        sim = simulated_value.nil? ? nil : Float(simulated_value)

        ref = obs || sim
        rel_err = if ref && ref.abs > 1e-12
                    ((pred - ref).abs / ref.abs).round(6)
                  elsif ref
                    (pred - ref).abs.round(6)
                  else
                    nil
                  end

        assumption_flag = rel_err ? (rel_err > Float(tolerance_rel)) : false
        {
          predicted_value: pred.round(6),
          simulated_value: sim&.round(6),
          observed_physical_value: obs&.round(6),
          relative_error: rel_err,
          tolerance_rel: Float(tolerance_rel),
          potential_incorrect_assumption: assumption_flag
        }
      end

      def retain_validated_knowledge(key:, domain:, principle_summary:, derivation:, epistemic_type: :calculated_prediction, verified: false)
        @reasoning_ops += 1
        raise SecurityError, "Cannot retain unverified knowledge without explicit verification flag" unless verified == true

        rec = {
          key: key.to_s,
          domain: domain.to_sym,
          principle_summary: principle_summary.to_s,
          derivation: derivation,
          epistemic_type: epistemic_type.to_sym,
          verified: true,
          retained_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        @knowledge_store[rec[:key]] = rec
        if @lightek_intelligence_hook.respond_to?(:call)
          export_payload = {
            source: "lightek_scientific_intelligence",
            knowledge: rec,
            exported_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
          }
          @lightek_exports << export_payload
          @lightek_intelligence_hook.call(export_payload)
        end
        rec
      end

      def retrieve_knowledge(key)
        @reasoning_ops += 1
        @knowledge_store[key.to_s]
      end

      private

      def register_foundational_concepts
        # Original 10 foundational domains
        register_concept(id: :classical_mechanics, domain: :mechanics, dimensions: "M, L, T", formula_summary: "F=ma, p=mv, g=9.80665 m/s^2, f_k=mu*N")
        register_concept(id: :geometry_trigonometry, domain: :geometry, dimensions: "L, theta", formula_summary: "Euclidean geometry, sin/cos/tan, unit & dimensional consistency")
        register_concept(id: :electricity_electromagnetism, domain: :electrical, dimensions: "I, V, R, T", formula_summary: "P=V*I, E=P*t, V=I*R, B/flux relations")
        register_concept(id: :thermodynamics_heat, domain: :thermal, dimensions: "Theta, Q, L, T", formula_summary: "Q=m*c*dT, q_cond=k*A*dT/dx, q_conv=h*A*dT")
        register_concept(id: :optics_light, domain: :optics, dimensions: "L, theta, E", formula_summary: "n1*sin(theta1)=n2*sin(theta2), 1/f=1/do+1/di, DoF, illuminance E=Phi/A")
        register_concept(id: :acoustics_waves, domain: :acoustics, dimensions: "L, T, f", formula_summary: "c=f*lambda, Sabine RT60=0.161*V/A_abs, Helmholtz resonance")
        register_concept(id: :fluid_dynamics, domain: :fluids, dimensions: "M, L, T", formula_summary: "Re=rho*v*L/mu, Q=A*v, hydrostatic & aerodynamic drag")
        register_concept(id: :materials_structures, domain: :structures, dimensions: "F, L, A", formula_summary: "sigma=F/A, bending stress M*y/I, buckling Euler load")
        register_concept(id: :human_biomechanics, domain: :biomechanics, dimensions: "L, theta, M*L^2/T^2", formula_summary: "Joint angles, link lengths, range-of-motion & torque limits")
        register_concept(id: :computer_embedded_systems, domain: :systems, dimensions: "P, T, M", formula_summary: "TDP/duty-cycle power budgets, thermal resistance R_th=(Tj-Ta)/P")

        # Expanded chemistry, chemical engineering & sustainable energy concepts
        register_concept(id: :organic_inorganic_chemistry, domain: :chemistry, dimensions: "N, M, E", formula_summary: "Hydrocarbon/alcohol/ether classes, inorganic oxides/catalysts, bond enthalpy & polarity")
        register_concept(id: :molecular_bonds_stoichiometry, domain: :chemistry, dimensions: "N, M", formula_summary: "Covalent/ionic/hydrogen bonding, molar mass conservation, stoichiometric balance & limiting reagent")
        register_concept(id: :combustion_thermodynamics, domain: :chemical_engineering, dimensions: "E, M, Theta", formula_summary: "Enthalpy of combustion, air-fuel equivalence ratio lambda, adiabatic flame temperature & thermal efficiency")
        register_concept(id: :synthetic_renewable_fuels, domain: :sustainable_energy, dimensions: "E/M, E/V", formula_summary: "Gravimetric/volumetric energy density, carbon intensity, Fischer-Tropsch/e-fuel/biofuel reference metrics")
        register_concept(id: :catalytic_exhaust_treatment, domain: :chemical_engineering, dimensions: "mol/s, Theta, P", formula_summary: "Space velocity GHSV, conversion efficiency eta_conv, oxidation/reduction selectivity & thermal light-off")
        register_concept(id: :emissions_atmospheric_chem, domain: :environmental_chem, dimensions: "mass/E, ppm", formula_summary: "Stoichiometric CO2/CO/NOx/HC/PM mass factors, photochemical & tropospheric residence considerations")
        register_concept(id: :toxicology_environmental_health, domain: :toxicology, dimensions: "dose, ppm", formula_summary: "Exposure concentration vs threshold limits, non-masking air quality safety guardrails")
        register_concept(id: :generation_storage_waste_heat, domain: :sustainable_energy, dimensions: "P, E, Q", formula_summary: "Electrical generation efficiency, battery/thermal storage capacity, Rankine/ORC waste-heat recovery")
      end
    end
  end
end
