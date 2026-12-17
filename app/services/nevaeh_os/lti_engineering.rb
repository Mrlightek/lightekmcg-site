# frozen_string_literal: true

require "ipaddr"

module NevaehOs
  # Engineering planning uses the supplied LTI engine and existing Gatekeeper
  # evidence. This registry describes contracts, not a new executor or policy.
  module LtiEngineering
    CATALOG = "nevaeh.brain.lti.engineering"
    SUBNET = "nevaeh.brain.lti.subnet"
    CAPACITY = "nevaeh.brain.lti.capacity"
    HARDWARE = "nevaeh.brain.lti.hardware"
    GROWTH = "nevaeh.brain.lti.growth_review"
    MAINTENANCE = "nevaeh.brain.lti.maintenance_review"
    CAPABILITIES = [CATALOG, SUBNET, CAPACITY, HARDWARE, GROWTH, MAINTENANCE].freeze
    SPEC_FIELDS = %w[cpu_cores memory_mb storage_gb].freeze
    module_function

    def catalog
      [
        division("infrastructure_engineering", "Infrastructure Engineering", [
          contract("Fleet review", Gatekeeper::CloudFleet::CAPABILITY, "authorized_read_only", "Review Lightek cloud fleet"),
          contract("Server allocation", Gatekeeper::CloudProvisioning::CAPABILITY, "approval_required_candidate", "Spin up server NAME on linode region REGION plan PLAN image IMAGE budget NUMBER cents"),
          contract("Growth readiness", GROWTH, "authorized_evidence_review", "Assess infrastructure for 5000 new customers"),
          contract("Pool placement", Gatekeeper::CloudPlacement::CAPABILITY, "authorized_read_only", "Review cloud placement for website #ID")
        ], ["UTM host lifecycle adapter", "SSD Nodes allocation adapter", "custom image deployment and automatic agent enrollment"]),
        division("systems_administration", "Systems Administration", [
          contract("Inventory and provider power actions", Gatekeeper::CloudActions::CAPABILITY, "approval_required", "Prepare cloud inventory on node #ID")
        ], ["approved service/configuration changes", "managed OS installation and reboot verification"]),
        division("network_engineering", "Network Engineering", [
          contract("IPv4 subnet design", SUBNET, "native_calculation", "Design subnet 192.168.1.0/24 for 100 hosts")
        ], ["live network topology and fault evidence", "approved firewall, routing, DNS and VPN changes"]),
        division("security_engineering", "Security Engineering", [
          contract("Fleet maintenance evidence review", MAINTENANCE, "authorized_read_only", "Prepare Lightek fleet maintenance plan"),
          contract("Patch inventory check", Gatekeeper::CloudActions::CAPABILITY, "approval_required", "Prepare cloud patch-check on node #ID"),
          contract("Exact APT patch preparation", Gatekeeper::CloudActions::CAPABILITY, "approval_required_candidate", "Prepare cloud deploy-patch on node #ID target package=version")
        ], ["live acceptance of privileged patch worker and local policy", "verified security advisory correlation", "dependency and recovery verification", "incident response orchestration"]),
        division("software_engineering", "Software Engineering", [
          contract("GCD calculation", BrainOperations::GCD, "native_calculation", "Calculate GCD of 48 and 18"),
          contract("Repository experiment", BrainOperations::EVALUATE, "review_only_candidate", "Prepare LTI Mission 001 experiment")
        ], ["general repository diagnosis and sandbox execution", "approval-bound code promotion"]),
        division("devops_release_engineering", "DevOps & Release Engineering", [],
          ["native release candidate selection", "CI and staging evidence", "tagged release approval, deployment and rollback"]),
        division("reliability_engineering", "Reliability Engineering", [
          contract("Backup status check", Gatekeeper::CloudActions::CAPABILITY, "approval_required", "Prepare cloud backup-check on node #ID"),
          contract("Migration recovery review", Gatekeeper::CloudPlacement::CAPABILITY, "authorized_read_only", "Review cloud migration #ID")
        ], ["scheduled recovery drills", "service-level objectives", "verified automated failover and rollback"]),
        division("performance_engineering", "Performance Engineering", [
          contract("Capacity model", CAPACITY, "native_calculation", "/brain capacity"),
          contract("Algorithm comparison", BrainOperations::EVALUATE, "bounded_evaluation", "Benchmark GCD of 1071 and 462")
        ], ["time-series telemetry", "workload load testing and bottleneck attribution", "validated optimization effects"]),
        division("hardware_engineering", "Hardware Engineering", [
          contract("Resource requirement comparison", HARDWARE, "native_calculation", "/brain hardware"),
          contract("Energy and battery model", BrainOperations::POWER, "native_calculation", "/brain lsi")
        ], ["authenticated hardware inventory and specifications", "physical compatibility and certification"])
      ]
    end

    def division(id, name, contracts, gaps)
      {id: id, name: name, contracts: contracts, integration_gaps: gaps}
    end

    def contract(name, cap, status, example)
      {name: name, capability: cap, status: status, example: example}
    end

    def subnet(payload)
      BrainOperations.fields!(payload, %w[cidr required_hosts])
      cidr = payload.fetch("cidr")
      unless cidr.is_a?(String) && cidr.match?(/\A(?:\d{1,3}\.){3}\d{1,3}\/(?:[1-9]|[12]\d|30)\z/)
        raise ArgumentError, "Use an IPv4 CIDR with prefix 1–30"
      end
      address, prefix = cidr.split("/")
      ip = IPAddr.new(address, Socket::AF_INET)
      prefix = Integer(prefix)
      hosts = BrainOperations.integer!(payload.fetch("required_hosts"), 1, 2**31 - 2)
      network = ip.mask(prefix)
      calculated = LightekCognition::LTI::Engine.new.design_ipv4_subnet(
        base_ip: network.to_s, prefix_len: prefix, required_hosts: hosts)
      {status: "calculated_design", cidr: calculated.fetch(:cidr), usable_hosts: calculated.fetch(:usable_hosts),
        required_hosts: hosts, fits_requirement: calculated.fetch(:fits_requirement),
        recommended_prefix: calculated.fetch(:recommended_prefix),
        first_usable: IPAddr.new(network.to_i + 1, Socket::AF_INET).to_s,
        last_usable: IPAddr.new(network.to_range.last.to_i - 1, Socket::AF_INET).to_s,
        broadcast: network.to_range.last.to_s, evidence: "caller_supplied_requirements",
        existing_address_conflicts_checked: false, authorization: "read_only", network_changed: false}
    rescue IPAddr::InvalidAddressError, IPAddr::AddressFamilyError
      raise ArgumentError, "Use a valid IPv4 address"
    end

    def capacity(payload)
      BrainOperations.fields!(payload, %w[current_cpu_percent current_memory_percent growth_factor optimization_headroom_percent])
      cpu = BrainOperations.decimal!(payload.fetch("current_cpu_percent"), 100)
      memory = BrainOperations.decimal!(payload.fetch("current_memory_percent"), 100)
      growth = BrainOperations.decimal!(payload.fetch("growth_factor"), 100)
      headroom = BrainOperations.decimal!(payload.fetch("optimization_headroom_percent"), 99)
      raise ArgumentError, "Growth factor must be at least 1" if growth < 1
      model = LightekCognition::LTI::Engine.new.plan_capacity_and_economics(
        current_cpu_util: cpu / 100, current_mem_util: memory / 100,
        projected_growth_factor: growth, existing_optimization_headroom_pct: headroom,
        monthly_cloud_cost_usd: 0, new_server_capex_usd: 0)
      peak = model.fetch(:effective_peak_utilization_after_optimization)
      {status: "calculated_scenario", projected_peak_percent: (peak * 100).round(2),
        projected_demand_before_optimization_percent: (Float([cpu, memory].max) * Float(growth)).round(2),
        modeled_threshold_percent: 85, threshold_exceeded: model.fetch(:new_hardware_recommended),
        optimize_existing_resources_first: true, evidence: "caller_supplied_assumptions",
        estimate_limitations: "Linear CPU/memory demand model; optimization headroom is hypothetical, not measured. Disk, I/O, latency and cost are not modeled.",
        purchase_recommendation: "not_authorized", funds_moved: false, production_changes: false}
    end

    def hardware(payload)
      BrainOperations.fields!(payload, %w[available required])
      available = payload.fetch("available")
      required = payload.fetch("required")
      [available, required].each do |spec|
        BrainOperations.fields!(spec, SPEC_FIELDS)
        spec.each_value { |value| BrainOperations.integer!(value, 1, 1_000_000_000) }
      end
      model = LightekCognition::LTI::Engine.new.evaluate_hardware_compatibility(
        device_name: "caller-supplied server", verified_specs: available, required_specs: required)
      {status: "calculated_resource_comparison", meets_supplied_requirements: model.fetch(:compatible),
        mismatches: model.fetch(:mismatches).map { |row| {spec: row.fetch(:spec), required: row.fetch(:required), available: row.fetch(:verified)} },
        evidence: "caller_supplied_specs_not_verified", physical_compatibility_verified: false,
        authorization: "read_only", purchase_authorized: false}
    end

    def maintenance_review(actor, payload)
      unless payload == {}
        BrainOperations.fields!(payload, %w[node_id])
        BrainOperations.integer!(payload.fetch("node_id"), 1, 10**18 - 1)
      end
      Gatekeeper::CloudMaintenanceReview.call(actor: actor, node_id: payload["node_id"])
    end

    def growth_review(actor, payload)
      BrainOperations.fields!(payload, %w[additional_customers])
      customers = BrainOperations.integer!(payload.fetch("additional_customers"), 1, 1_000_000_000)
      fleet = Gatekeeper::CloudFleet.snapshot(actor: actor)
      nonretired = fleet.fetch(:nodes).reject { |node| Gatekeeper::CloudFleet::INACTIVE.include?(node.fetch(:recorded_state)) }
      observed = nonretired.select { |node| node.dig(:telemetry, :status) == "agent_reported" }
      complete = observed.select { |node| %w[cpu_percent memory_percent disk_percent].all? { |metric| node.dig(:telemetry, :metrics, metric).is_a?(Numeric) } }
      next_steps = [
        {system: "LTI", action: "Measure peak traffic, concurrency, requests per customer, CPU, memory, disk I/O, latency and workload placement across a representative window."},
        {system: "LTI + LRSI", action: "Benchmark current workloads and independently verify achievable optimization before sizing new resources."},
        {system: "LSI", action: "Use measured power and energy inputs if physical-server energy capacity is relevant."},
        {system: "LFI", action: "Review authorized cost and cash-flow evidence, then compare alternatives against an explicit budget."},
        {system: "Gatekeeper", action: "Only prepare allocation or maintenance requests after a reviewed plan and obtain separate owner approval."}
      ]
      {status: "growth_evidence_review", additional_customers: customers, as_of: fleet.fetch(:as_of),
        source: "Gatekeeper::CloudFleet.snapshot", registered_nodes: fleet.fetch(:total_nodes),
        inspected_nonretired_nodes: nonretired.length, fresh_cpu_memory_nodes: observed.length,
        complete_cpu_memory_disk_nodes: complete.length, additional_nodes_not_inspected: fleet.fetch(:additional_nodes),
        observations: nonretired.map { |node| node.slice(:id, :name, :provider, :recorded_state, :telemetry) },
        immediate_findings: fleet.fetch(:recommendations), next_steps: next_steps,
        missing_inputs: ["current active customer count", "peak concurrency and traffic", "measured per-workload resource demand",
          "representative time-series telemetry", "verified optimization headroom", "cost and service-level constraints"],
        readiness: "not_established", forecast: "not_calculated", purchase_recommendation: "deferred_pending_evidence",
        authorization: "read_only", funds_moved: false, production_changes: false, provider_requests_sent: false}
    end
  end
end
