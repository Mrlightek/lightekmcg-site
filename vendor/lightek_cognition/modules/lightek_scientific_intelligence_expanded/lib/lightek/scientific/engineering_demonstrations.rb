# frozen_string_literal: true

require "bigdecimal"
require_relative "principle_registry"

module LightekCognition
  module Scientific
    class EngineeringDemonstrations
      GRAVITY_M_S2 = 9.80665

      # Reference physical data from established engineering literature (computational comparison only;
      # not a synthesis or blending recipe).
      FUEL_REFERENCE_DATA = {
        synthetic_paraffinic_kerosene_ft: {
          label: "Fischer-Tropsch Synthetic Paraffinic Fuel (reference)",
          lower_heating_value_mj_kg: 44.0,
          density_kg_l: 0.76,
          stoich_co2_kg_per_kg_fuel: 3.10,
          typical_thermal_efficiency: 0.36
        },
        renewable_methanol_efuel: {
          label: "Renewable Methanol / E-Alcohol (reference)",
          lower_heating_value_mj_kg: 19.9,
          density_kg_l: 0.79,
          stoich_co2_kg_per_kg_fuel: 1.375,
          typical_thermal_efficiency: 0.38
        },
        green_hydrogen_compressed_ref: {
          label: "Compressed Hydrogen Gas (reference)",
          lower_heating_value_mj_kg: 120.0,
          density_kg_l: 0.023,
          stoich_co2_kg_per_kg_fuel: 0.0,
          typical_thermal_efficiency: 0.45
        }
      }.freeze

      attr_reader :registry

      def initialize(registry: PrincipleRegistry.new)
        @registry = registry
      end

      # --- Preserved Original Demonstrations (1 through 9) ---

      def design_chair(popliteal_height_m:, seat_depth_m:, user_mass_kg:, yield_strength_pa:, leg_cross_section_m2:, safety_factor: 2.0)
        @registry.identify_principles([:human_biomechanics, :geometry_trigonometry, :materials_structures])
        dim_check = @registry.check_dimensions_and_constraints(
          values_with_units: {
            popliteal_height: { value: popliteal_height_m, unit: "m", expected_unit: "m", positive: true },
            seat_depth: { value: seat_depth_m, unit: "m", expected_unit: "m", positive: true },
            user_mass: { value: user_mass_kg, unit: "kg", expected_unit: "kg", positive: true },
            yield_strength: { value: yield_strength_pa, unit: "Pa", expected_unit: "Pa", positive: true },
            leg_area: { value: leg_cross_section_m2, unit: "m^2", expected_unit: "m^2", positive: true }
          }
        )
        raise ArgumentError, dim_check[:violations].join("; ") unless dim_check[:valid]

        seat_height_m = (Float(popliteal_height_m) * 0.96).round(4)
        backrest_recline_deg = 102.0
        load_n = Float(user_mass_kg) * GRAVITY_M_S2 * 1.25
        per_leg_load_n = load_n / 4.0
        stress_pa = per_leg_load_n / Float(leg_cross_section_m2)
        allowable_stress_pa = Float(yield_strength_pa) / Float(safety_factor)

        {
          epistemic_type: :calculated_prediction,
          seat_height_m: seat_height_m,
          recommended_seat_depth_m: (Float(seat_depth_m) * 0.85).round(4),
          backrest_recline_deg: backrest_recline_deg,
          design_load_n: load_n.round(2),
          per_leg_axial_stress_pa: stress_pa.round(2),
          allowable_stress_pa: allowable_stress_pa.round(2),
          structurally_safe: stress_pa <= allowable_stress_pa
        }
      end

      def compute_joint_kinematics(upper_arm_m:, forearm_m:, shoulder_deg:, elbow_deg:)
        @registry.identify_principles([:human_biomechanics, :geometry_trigonometry])
        s_rad = Float(shoulder_deg) * Math::PI / 180.0
        e_rad = Float(elbow_deg) * Math::PI / 180.0
        l1 = Float(upper_arm_m)
        l2 = Float(forearm_m)

        wrist_x = l1 * Math.cos(s_rad) + l2 * Math.cos(s_rad + e_rad)
        wrist_y = l1 * Math.sin(s_rad) + l2 * Math.sin(s_rad + e_rad)
        within_rom = Float(elbow_deg).between?(0.0, 145.0)

        {
          epistemic_type: :calculated_prediction,
          wrist_x_m: wrist_x.round(4),
          wrist_y_m: wrist_y.round(4),
          within_typical_elbow_rom: within_rom
        }
      end

      def compute_camera_optics(focal_length_mm:, aperture_f_num:, subject_distance_m:, coc_mm: 0.03)
        @registry.identify_principles([:optics_light, :geometry_trigonometry])
        f_m = Float(focal_length_mm) / 1000.0
        n = Float(aperture_f_num)
        d_m = Float(subject_distance_m)
        c_m = Float(coc_mm) / 1000.0

        hyper_m = (f_m * f_m) / (n * c_m) + f_m
        denom_near = hyper_m + (d_m - f_m)
        near_m = denom_near > 0 ? (hyper_m * d_m) / denom_near : d_m
        denom_far = hyper_m - (d_m - f_m)
        far_m = denom_far > 1e-6 ? (hyper_m * d_m) / denom_far : Float::INFINITY
        dof_m = far_m.finite? ? (far_m - near_m) : Float::INFINITY

        {
          epistemic_type: :calculated_prediction,
          hyperfocal_distance_m: hyper_m.round(4),
          near_focus_m: near_m.round(4),
          far_focus_m: far_m.finite? ? far_m.round(4) : :infinity,
          depth_of_field_m: dof_m.finite? ? dof_m.round(4) : :infinity
        }
      end

      def simulate_falling_object(initial_height_m:, mass_kg:, restitution: 0.7, dt: 0.01, max_steps: 2000)
        @registry.identify_principles([:classical_mechanics])
        h0 = Float(initial_height_m)
        m = Float(mass_kg)
        e = Float(restitution)
        step_dt = Float(dt)

        analytical_impact_s = Math.sqrt((2.0 * h0) / GRAVITY_M_S2)
        analytical_impact_v = GRAVITY_M_S2 * analytical_impact_s

        y = h0
        v = 0.0
        t = 0.0
        impact_time = nil
        impact_speed = nil
        rebound_peak_m = 0.0

        max_steps.times do
          t += step_dt
          v_next = v - GRAVITY_M_S2 * step_dt
          y_next = y + v_next * step_dt
          if y_next <= 0.0 && impact_time.nil?
            impact_time = t
            impact_speed = v_next.abs
            v = -v_next * e
            y = 0.0
            rebound_peak_m = (v * v) / (2.0 * GRAVITY_M_S2)
          else
            y = y_next
            v = v_next
          end
        end

        {
          epistemic_type: :simulated_result,
          analytical_prediction: {
            epistemic_type: :calculated_prediction,
            impact_time_s: analytical_impact_s.round(4),
            impact_speed_m_s: analytical_impact_v.round(4)
          },
          simulated_impact_time_s: impact_time&.round(4),
          simulated_impact_speed_m_s: impact_speed&.round(4),
          momentum_before_impact_n_s: impact_speed ? (m * impact_speed).round(4) : nil,
          estimated_rebound_height_m: rebound_peak_m.round(4)
        }
      end

      def calculate_room_lighting(room_area_m2:, luminaire_lumens:, luminaire_count:, utilization_factor: 0.65, maintenance_factor: 0.85)
        @registry.identify_principles([:optics_light, :geometry_trigonometry])
        area = Float(room_area_m2)
        total_lumens = Float(luminaire_lumens) * Integer(luminaire_count) * Float(utilization_factor) * Float(maintenance_factor)
        avg_illuminance_lux = total_lumens / area

        {
          epistemic_type: :calculated_prediction,
          effective_lumens: total_lumens.round(2),
          average_illuminance_lux: avg_illuminance_lux.round(2),
          meets_task_lighting_300lux: avg_illuminance_lux >= 300.0
        }
      end

      def analyze_room_acoustics(length_m:, width_m:, height_m:, avg_absorption_coeff: 0.25, speed_of_sound_m_s: 343.0)
        @registry.identify_principles([:acoustics_waves, :geometry_trigonometry])
        vol = Float(length_m) * Float(width_m) * Float(height_m)
        surface_area = 2.0 * (Float(length_m) * Float(width_m) + Float(length_m) * Float(height_m) + Float(width_m) * Float(height_m))
        equiv_absorption = surface_area * Float(avg_absorption_coeff)
        rt60_s = (0.161 * vol) / [equiv_absorption, 1e-6].max
        fundamental_hz = Float(speed_of_sound_m_s) / (2.0 * [Float(length_m), Float(width_m), Float(height_m)].max)

        {
          epistemic_type: :calculated_prediction,
          room_volume_m3: vol.round(3),
          surface_area_m2: surface_area.round(3),
          sabine_rt60_s: rt60_s.round(3),
          lowest_axial_mode_hz: fundamental_hz.round(2),
          voice_studio_suitable_rt60: rt60_s <= 0.5
        }
      end

      def compute_power_and_battery(voltage_v:, current_a:, active_hours_per_day:, battery_wh:, autonomy_days: 1.0, usable_depth_of_discharge: 0.8)
        @registry.identify_principles([:electricity_electromagnetism, :computer_embedded_systems])
        power_w = Float(voltage_v) * Float(current_a)
        daily_energy_wh = power_w * Float(active_hours_per_day)
        required_wh = (daily_energy_wh * Float(autonomy_days)) / Float(usable_depth_of_discharge)
        available_wh = Float(battery_wh)

        {
          epistemic_type: :calculated_prediction,
          power_draw_w: power_w.round(3),
          daily_energy_wh: daily_energy_wh.round(3),
          required_battery_capacity_wh: required_wh.round(3),
          available_battery_capacity_wh: available_wh.round(3),
          battery_sufficient: available_wh >= required_wh
        }
      end

      def evaluate_thermal_management(tdp_w:, ambient_temp_c:, max_junction_temp_c:, heatsink_thermal_resistance_c_w:, airflow_factor: 1.0)
        @registry.identify_principles([:thermodynamics_heat, :computer_embedded_systems])
        effective_r_th = Float(heatsink_thermal_resistance_c_w) / [Float(airflow_factor), 0.1].max
        temp_rise_c = Float(tdp_w) * effective_r_th
        predicted_junction_c = Float(ambient_temp_c) + temp_rise_c
        thermal_margin_c = Float(max_junction_temp_c) - predicted_junction_c

        {
          epistemic_type: :calculated_prediction,
          effective_thermal_resistance_c_w: effective_r_th.round(4),
          temperature_rise_c: temp_rise_c.round(2),
          predicted_junction_temp_c: predicted_junction_c.round(2),
          thermal_margin_c: thermal_margin_c.round(2),
          within_thermal_envelope: thermal_margin_c >= 0.0
        }
      end

      def solve_remote_sensor_enclosure(
        sensor_power_w:,
        solar_heat_gain_w:,
        ambient_temp_c:,
        max_internal_temp_c:,
        vent_area_m2:,
        air_velocity_m_s:,
        air_density_kg_m3: 1.204,
        air_specific_heat_j_kg_k: 1005.0
      )
        @registry.identify_principles([:thermodynamics_heat, :fluid_dynamics, :electricity_electromagnetism, :computer_embedded_systems])
        total_heat_w = Float(sensor_power_w) + Float(solar_heat_gain_w)
        mass_flow_kg_s = Float(air_density_kg_m3) * Float(vent_area_m2) * Float(air_velocity_m_s)
        convective_cooling_w = mass_flow_kg_s * Float(air_specific_heat_j_kg_k) * [Float(max_internal_temp_c) - Float(ambient_temp_c), 0.1].max
        net_heat_excess_w = total_heat_w - convective_cooling_w

        {
          epistemic_type: :calculated_prediction,
          total_heat_load_w: total_heat_w.round(3),
          mass_flow_rate_kg_s: mass_flow_kg_s.round(5),
          natural_convection_capacity_w: convective_cooling_w.round(3),
          net_heat_excess_w: net_heat_excess_w.round(3),
          passive_cooling_sufficient: net_heat_excess_w <= 0.0
        }
      end

      def record_physical_observation(experiment_id:, measurement_name:, measured_value:, unit:, notes: "")
        @registry.reasoning_ops += 1
        {
          epistemic_type: :experimentally_verified_observation,
          experiment_id: experiment_id.to_s,
          measurement_name: measurement_name.to_s,
          measured_value: Float(measured_value),
          unit: unit.to_s,
          notes: notes.to_s,
          recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
      end

      # --- Expanded Chemistry, Chemical Engineering & Sustainable Energy Capabilities ---

      # Stoichiometric combustion balance & theoretical adiabatic/exhaust calculation for a simple
      # hydrocarbon/oxygenated fuel C_c H_h O_o (computational chemistry only; no synthesis recipes).
      def analyze_stoichiometry_and_combustion(
        carbon_atoms:,
        hydrogen_atoms:,
        oxygen_atoms: 0,
        equivalence_ratio_lambda: 1.0,
        lower_heating_value_mj_kg: 43.0
      )
        @registry.identify_principles([:organic_inorganic_chemistry, :molecular_bonds_stoichiometry, :combustion_thermodynamics])
        c = Float(carbon_atoms)
        h = Float(hydrogen_atoms)
        o = Float(oxygen_atoms)
        lam = Float(equivalence_ratio_lambda)
        lhv = Float(lower_heating_value_mj_kg)
        raise ArgumentError, "carbon_atoms must be >= 1" if c < 1.0
        raise ArgumentError, "equivalence_ratio_lambda must be > 0" if lam <= 0.0

        molar_mass_g_mol = c * 12.011 + h * 1.008 + o * 15.999
        stoich_o2_mol = c + (h / 4.0) - (o / 2.0)
        raise ArgumentError, "fuel oxygen exceeds stoichiometric oxygen demand" if stoich_o2_mol <= 0.0

        actual_o2_mol = stoich_o2_mol * lam
        co2_mol = c
        h2o_mol = h / 2.0
        # Incomplete combustion indicator when lambda < 1.0 (fuel-rich)
        unburned_fraction = lam < 1.0 ? ((1.0 - lam) * 0.25).round(4) : 0.0
        co2_kg_per_kg_fuel = (co2_mol * 44.009) / molar_mass_g_mol

        {
          epistemic_type: :calculated_prediction,
          fuel_molar_mass_g_mol: molar_mass_g_mol.round(3),
          stoichiometric_o2_mol_per_mol_fuel: stoich_o2_mol.round(4),
          actual_o2_mol_per_mol_fuel: actual_o2_mol.round(4),
          stoichiometric_co2_mol_per_mol_fuel: co2_mol.round(4),
          stoichiometric_h2o_mol_per_mol_fuel: h2o_mol.round(4),
          stoichiometric_co2_kg_per_kg_fuel: co2_kg_per_kg_fuel.round(4),
          estimated_unburned_fuel_fraction: unburned_fraction,
          gravimetric_lhv_mj_kg: lhv.round(2),
          safety_note: "Computational stoichiometric model only; not a fuel formulation or lab procedure"
        }
      end

      # Compare established reference fuel properties & energy required for a target electrical/thermal output
      def compare_fuels_and_energy_requirement(required_energy_kwh:)
        @registry.identify_principles([:synthetic_renewable_fuels, :combustion_thermodynamics, :generation_storage_waste_heat])
        req_mj = Float(required_energy_kwh) * 3.6
        raise ArgumentError, "required_energy_kwh must be > 0" if req_mj <= 0.0

        comparisons = FUEL_REFERENCE_DATA.transform_values do |f|
          eff_mj_kg = f[:lower_heating_value_mj_kg] * f[:typical_thermal_efficiency]
          fuel_mass_kg = req_mj / eff_mj_kg
          fuel_volume_l = fuel_mass_kg / f[:density_kg_l]
          co2_kg = fuel_mass_kg * f[:stoich_co2_kg_per_kg_fuel]
          {
            label: f[:label],
            gravimetric_lhv_mj_kg: f[:lower_heating_value_mj_kg],
            volumetric_lhv_mj_l: (f[:lower_heating_value_mj_kg] * f[:density_kg_l]).round(2),
            typical_thermal_efficiency: f[:typical_thermal_efficiency],
            estimated_fuel_mass_kg: fuel_mass_kg.round(3),
            estimated_fuel_volume_l: fuel_volume_l.round(3),
            estimated_co2_kg: co2_kg.round(3)
          }
        end

        {
          epistemic_type: :calculated_prediction,
          required_useful_energy_kwh: Float(required_energy_kwh).round(3),
          required_useful_energy_mj: req_mj.round(3),
          fuel_comparisons: comparisons
        }
      end

      # Model combustion emissions, catalytic exhaust aftertreatment, waste heat recovery,
      # and non-masking environmental/toxicology evaluation (including independent fragrance systems).
      def evaluate_emissions_catalysis_and_environment(
        fuel_mass_kg:,
        co2_kg_per_kg_fuel:,
        raw_nox_g_per_kg_fuel:,
        raw_co_g_per_kg_fuel:,
        catalyst_conversion_eff: 0.90,
        waste_heat_recovery_eff: 0.45,
        total_electrical_heat_input_kw: 100.0,
        ambient_ventilation_m3_min: 120.0,
        fragrance_system_independent: true,
        fragrance_voc_ppm: 0.05,
        safe_voc_limit_ppm: 1.0
      )
        @registry.identify_principles([
          :catalytic_exhaust_treatment,
          :emissions_atmospheric_chem,
          :toxicology_environmental_health,
          :generation_storage_waste_heat
        ])
        mass_kg = Float(fuel_mass_kg)
        conv = Float(catalyst_conversion_eff).clamp(0.0, 0.999)
        whr_eff = Float(waste_heat_recovery_eff).clamp(0.0, 0.90)
        input_kw = Float(total_electrical_heat_input_kw)
        vent_m3_min = Float(ambient_ventilation_m3_min)
        voc_ppm = Float(fragrance_voc_ppm)
        voc_limit = Float(safe_voc_limit_ppm)

        co2_total_kg = mass_kg * Float(co2_kg_per_kg_fuel)
        post_cat_nox_g = mass_kg * Float(raw_nox_g_per_kg_fuel) * (1.0 - conv)
        post_cat_co_g = mass_kg * Float(raw_co_g_per_kg_fuel) * (1.0 - conv)
        recovered_thermal_kw = input_kw * whr_eff

        # Fragrance systems must operate independently from exhaust/emissions control and never mask hazards;
        # VOC concentration must stay within safe threshold and ventilation must be non-zero.
        non_masking_compliant = (fragrance_system_independent == true) && (voc_ppm <= voc_limit) && (vent_m3_min > 0.0)

        {
          epistemic_type: :calculated_prediction,
          co2_emissions_kg: co2_total_kg.round(3),
          post_catalyst_nox_g: post_cat_nox_g.round(3),
          post_catalyst_co_g: post_cat_co_g.round(3),
          recovered_waste_heat_kw: recovered_thermal_kw.round(3),
          fragrance_system_independent: fragrance_system_independent == true,
          fragrance_voc_ppm: voc_ppm.round(4),
          safe_voc_limit_ppm: voc_limit.round(4),
          non_masking_environmental_guardrail_met: non_masking_compliant
        }
      end

      # Model energy demand, renewable + storage + waste-heat balance for a modular shipping-container facility
      def evaluate_container_facility_energy(
        container_count:,
        continuous_load_kw_per_container:,
        solar_pv_kw_per_container:,
        battery_capacity_kwh_per_container:,
        waste_heat_recovery_kw_per_container: 0.0,
        autonomy_hours: 24.0
      )
        @registry.identify_principles([
          :generation_storage_waste_heat,
          :thermodynamics_heat,
          :electricity_electromagnetism,
          :computer_embedded_systems
        ])
        n = Integer(container_count)
        raise ArgumentError, "container_count must be >= 1" if n < 1

        load_kw = Float(continuous_load_kw_per_container) * n
        solar_kw = Float(solar_pv_kw_per_container) * n
        whr_kw = Float(waste_heat_recovery_kw_per_container) * n
        batt_kwh = Float(battery_capacity_kwh_per_container) * n
        req_energy_kwh = load_kw * Float(autonomy_hours)

        net_electrical_deficit_kw = [load_kw - solar_kw, 0.0].max
        effective_energy_support_kwh = batt_kwh + (whr_kw * Float(autonomy_hours))

        {
          epistemic_type: :calculated_prediction,
          container_count: n,
          total_continuous_load_kw: load_kw.round(2),
          total_solar_pv_kw: solar_kw.round(2),
          total_waste_heat_recovery_kw: whr_kw.round(2),
          total_battery_capacity_kwh: batt_kwh.round(2),
          required_autonomy_energy_kwh: req_energy_kwh.round(2),
          net_electrical_deficit_kw: net_electrical_deficit_kw.round(2),
          effective_storage_plus_whr_kwh: effective_energy_support_kwh.round(2),
          autonomy_envelope_covered: effective_energy_support_kwh >= req_energy_kwh
        }
      end
    end
  end
end
