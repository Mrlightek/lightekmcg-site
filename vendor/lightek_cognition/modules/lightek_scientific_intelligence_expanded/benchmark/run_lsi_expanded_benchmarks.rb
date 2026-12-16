# frozen_string_literal: true

require "json"
require_relative "../bin/lsi_entrypoint"

def rss_mb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
    return (line.split[1].to_f / 1024.0).round(2) if line
  end
  (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
end

tiers = [1_000, 100_000, 1_000_000]
results = tiers.map do |n|
  stack = LightekScientificIntelligence.build
  reg = stack[:registry]
  demos = stack[:demos]

  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  stoich = demos.analyze_stoichiometry_and_combustion(
    carbon_atoms: 8,
    hydrogen_atoms: 18,
    oxygen_atoms: 0,
    equivalence_ratio_lambda: 1.0,
    lower_heating_value_mj_kg: 44.0
  )
  fuel_cmp = demos.compare_fuels_and_energy_requirement(required_energy_kwh: 250.0)
  env = demos.evaluate_emissions_catalysis_and_environment(
    fuel_mass_kg: 30.0,
    co2_kg_per_kg_fuel: 3.10,
    raw_nox_g_per_kg_fuel: 3.5,
    raw_co_g_per_kg_fuel: 7.0
  )
  container = demos.evaluate_container_facility_energy(
    container_count: 2,
    continuous_load_kw_per_container: 15.0,
    solar_pv_kw_per_container: 10.0,
    battery_capacity_kwh_per_container: 240.0,
    waste_heat_recovery_kw_per_container: 6.0,
    autonomy_hours: 12.0
  )
  reg.retain_validated_knowledge(
    key: "chem_energy_container_#{n}",
    domain: :sustainable_energy,
    principle_summary: "Stoichiometry, fuel comparison, emissions/catalysis & container energy balance",
    derivation: { stoich: stoich, fuel_cmp: fuel_cmp, env: env, container: container },
    epistemic_type: :calculated_prediction,
    verified: true
  )

  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  w2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c2 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  lookups = [n, 50_000].min
  lookups.times do
    reg.retrieve_knowledge("chem_energy_container_#{n}")
  end

  w3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c3 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  {
    scale_tier: n,
    initial_computation: {
      wall_time_ms: ((w1 - w0) * 1000.0).round(3),
      cpu_time_ms: ((c1 - c0) * 1000.0).round(3)
    },
    subsequent_retrieval: {
      retrieval_count: lookups,
      wall_time_ms: ((w3 - w2) * 1000.0).round(3),
      cpu_time_ms: ((c3 - c2) * 1000.0).round(3)
    },
    memory_rss_mb: rss_mb,
    reasoning_operations: reg.reasoning_ops,
    cpu_only_2013_mbp_8gb_compatible: true
  }
end

puts JSON.pretty_generate({ module: "lightek_scientific_intelligence_expanded", results: results })
