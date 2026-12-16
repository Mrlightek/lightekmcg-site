# frozen_string_literal: true

require "minitest/autorun"
require_relative "../bin/lsi_entrypoint"

class TestLightekScientificIntelligenceExpanded < Minitest::Test
  def setup
    @li_exports = []
    @stack = LightekScientificIntelligence.build(lightek_intelligence_hook: ->(exp) { @li_exports << exp })
    @reg = @stack[:registry]
    @demos = @stack[:demos]
  end

  def test_original_and_expanded_capabilities
    # Original demonstrations
    chair = @demos.design_chair(
      popliteal_height_m: 0.45,
      seat_depth_m: 0.48,
      user_mass_kg: 80.0,
      yield_strength_pa: 40_000_000.0,
      leg_cross_section_m2: 0.0009,
      safety_factor: 2.0
    )
    assert chair[:structurally_safe]

    joint = @demos.compute_joint_kinematics(upper_arm_m: 0.30, forearm_m: 0.25, shoulder_deg: 30.0, elbow_deg: 60.0)
    assert joint[:within_typical_elbow_rom]

    optics = @demos.compute_camera_optics(focal_length_mm: 50.0, aperture_f_num: 2.8, subject_distance_m: 3.0)
    assert optics[:depth_of_field_m] > 0

    fall = @demos.simulate_falling_object(initial_height_m: 10.0, mass_kg: 2.0, restitution: 0.7, dt: 0.005)
    assert_equal :simulated_result, fall[:epistemic_type]
    assert_equal :calculated_prediction, fall[:analytical_prediction][:epistemic_type]

    lighting = @demos.calculate_room_lighting(room_area_m2: 20.0, luminaire_lumens: 1600.0, luminaire_count: 4)
    assert_equal :calculated_prediction, lighting[:epistemic_type]

    acoustics = @demos.analyze_room_acoustics(length_m: 5.0, width_m: 4.0, height_m: 2.8, avg_absorption_coeff: 0.35)
    assert_equal :calculated_prediction, acoustics[:epistemic_type]

    power = @demos.compute_power_and_battery(voltage_v: 5.0, current_a: 0.4, active_hours_per_day: 12.0, battery_wh: 40.0)
    assert_equal :calculated_prediction, power[:epistemic_type]

    thermal = @demos.evaluate_thermal_management(tdp_w: 15.0, ambient_temp_c: 25.0, max_junction_temp_c: 95.0, heatsink_thermal_resistance_c_w: 2.5)
    assert thermal[:within_thermal_envelope]

    enclosure = @demos.solve_remote_sensor_enclosure(
      sensor_power_w: 3.0,
      solar_heat_gain_w: 8.0,
      ambient_temp_c: 28.0,
      max_internal_temp_c: 45.0,
      vent_area_m2: 0.005,
      air_velocity_m_s: 0.4
    )
    assert_equal :calculated_prediction, enclosure[:epistemic_type]

    # New chemistry, stoichiometry, fuel comparison, emissions, non-masking environment & shipping container facility
    stoich = @demos.analyze_stoichiometry_and_combustion(
      carbon_atoms: 8,
      hydrogen_atoms: 18,
      oxygen_atoms: 0,
      equivalence_ratio_lambda: 1.05,
      lower_heating_value_mj_kg: 44.0
    )
    assert_in_delta 12.5, stoich[:stoichiometric_o2_mol_per_mol_fuel], 0.01
    assert_equal 0.0, stoich[:estimated_unburned_fuel_fraction]

    fuel_cmp = @demos.compare_fuels_and_energy_requirement(required_energy_kwh: 120.0)
    assert fuel_cmp[:fuel_comparisons].key?(:synthetic_paraffinic_kerosene_ft)
    assert fuel_cmp[:fuel_comparisons].key?(:renewable_methanol_efuel)
    assert fuel_cmp[:fuel_comparisons].key?(:green_hydrogen_compressed_ref)

    env = @demos.evaluate_emissions_catalysis_and_environment(
      fuel_mass_kg: 25.0,
      co2_kg_per_kg_fuel: 3.10,
      raw_nox_g_per_kg_fuel: 4.0,
      raw_co_g_per_kg_fuel: 8.0,
      catalyst_conversion_eff: 0.90,
      waste_heat_recovery_eff: 0.45,
      total_electrical_heat_input_kw: 80.0,
      ambient_ventilation_m3_min: 150.0,
      fragrance_system_independent: true,
      fragrance_voc_ppm: 0.04,
      safe_voc_limit_ppm: 1.0
    )
    assert env[:non_masking_environmental_guardrail_met]
    assert_in_delta 10.0, env[:post_catalyst_nox_g], 0.01

    # Reject fragrance masking when dependent on emissions or exceeding safe VOC threshold
    masked = @demos.evaluate_emissions_catalysis_and_environment(
      fuel_mass_kg: 10.0,
      co2_kg_per_kg_fuel: 3.10,
      raw_nox_g_per_kg_fuel: 2.0,
      raw_co_g_per_kg_fuel: 4.0,
      fragrance_system_independent: false,
      fragrance_voc_ppm: 2.5,
      safe_voc_limit_ppm: 1.0
    )
    refute masked[:non_masking_environmental_guardrail_met]

    container = @demos.evaluate_container_facility_energy(
      container_count: 2,
      continuous_load_kw_per_container: 12.0,
      solar_pv_kw_per_container: 8.0,
      battery_capacity_kwh_per_container: 200.0,
      waste_heat_recovery_kw_per_container: 5.0,
      autonomy_hours: 12.0
    )
    assert_equal 24.0, container[:total_continuous_load_kw]
    assert container[:autonomy_envelope_covered]

    # Retain validated knowledge & export via Lightek Intelligence hook
    retained = @reg.retain_validated_knowledge(
      key: "container_facility_energy_2x",
      domain: :sustainable_energy,
      principle_summary: "Combined solar PV, storage, and waste-heat recovery for 2-container facility",
      derivation: container,
      epistemic_type: :calculated_prediction,
      verified: true
    )
    assert retained[:verified]
    assert_equal 1, @li_exports.length
    refute_nil @reg.retrieve_knowledge("container_facility_energy_2x")
  end
end
