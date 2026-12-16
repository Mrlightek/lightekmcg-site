# frozen_string_literal: true

module LightekReasoning
  # Hardware target specification for resource-aware reasoning.
  HardwareProfile = Struct.new(
    :name,
    :cpu_cores_physical,
    :cpu_cores_logical,
    :total_ram_mb,
    :reasoning_ram_budget_mb,
    :cpu_clock_ghz,
    :storage_type,
    :thermal_constrained,
    keyword_init: true
  ) do
    def to_h
      {
        name: name,
        cpu_cores_physical: cpu_cores_physical,
        cpu_cores_logical: cpu_cores_logical,
        total_ram_mb: total_ram_mb,
        reasoning_ram_budget_mb: reasoning_ram_budget_mb,
        cpu_clock_ghz: cpu_clock_ghz,
        storage_type: storage_type,
        thermal_constrained: thermal_constrained
      }
    end
  end

  # Reference baseline: 2013 MacBook Pro (8 GB RAM, dual-core Haswell / 4 logical threads).
  HardwareProfile::MACBOOK_PRO_2013_8GB = HardwareProfile.new(
    name: "macbook_pro_2013_8gb",
    cpu_cores_physical: 2,
    cpu_cores_logical: 4,
    total_ram_mb: 8192.0,
    reasoning_ram_budget_mb: 512.0,
    cpu_clock_ghz: 2.6,
    storage_type: :ssd_sata,
    thermal_constrained: true
  ).freeze

  HardwareProfile::LOW_END_2GB = HardwareProfile.new(
    name: "constrained_2gb",
    cpu_cores_physical: 2,
    cpu_cores_logical: 2,
    total_ram_mb: 2048.0,
    reasoning_ram_budget_mb: 128.0,
    cpu_clock_ghz: 1.8,
    storage_type: :emmc_or_hdd,
    thermal_constrained: true
  ).freeze
end
