# frozen_string_literal: true

require_relative "../../nevaeh"

module LightekReasoning
  module Demos
    # Demonstrates CPU, memory, and workload allocation under host resource
    # constraints (including 8 GB 2013 MacBook Pro profiles) using executable
    # capacity invariants and value-density packing.
    class InfrastructureResourceAllocation
      def initialize(engine = LightekReasoning::Engine.new)
        @engine = engine
      end

      def allocate(cluster_spec:)
        alloc_id = cluster_spec[:allocation_id] || "infra_alloc"
        trace = @engine.new_trace(alloc_id)
        ledger = @engine.new_ledger

        available_ram_mb = (cluster_spec[:available_ram_mb] || @engine.hardware.reasoning_ram_budget_mb).to_f
        available_cpu_units = (cluster_spec[:available_cpu_units] || @engine.hardware.cpu_cores_logical.to_f).to_f
        workloads = Array(cluster_spec[:workloads] || [])

        ledger.add(
          Epistemic::Claim.new(
            id: "host_capacity",
            statement: "Available RAM=#{available_ram_mb}MB, CPU=#{available_cpu_units}",
            status: :fact,
            validation_state: :verified,
            evidence: ["hardware_capacity_measurement"]
          )
        )
        ledger.add(
          Epistemic::Claim.new(
            id: "non_preemptive_assumption",
            statement: "Workloads are non-preemptive within scheduling slice",
            status: :assumption,
            validation_state: :assumed_unverified,
            assumptions: ["workloads_are_non_preemptive_within_slice"]
          )
        )

        arrival_rate = (cluster_spec[:arrival_rate] || workloads.length.to_f).to_f
        avg_wait = (cluster_spec[:avg_wait_sec] || 0.05).to_f

        fp = @engine.first_principles.reason(
          problem_spec: {
            domain_tags: %w[cpu memory ram latency server node capacity],
            variables: {
              "arrival_rate" => arrival_rate,
              "wait_time" => avg_wait,
              "capacity" => available_cpu_units
            },
            facts: ["ram_mb=#{available_ram_mb}", "cpu_units=#{available_cpu_units}"],
            assumptions: ["workloads_are_non_preemptive_within_slice"]
          },
          trace: trace
        )

        ranked = workloads.sort_by do |w|
          ram = [(w[:ram_mb] || 16.0).to_f, 1.0].max
          cpu = [(w[:cpu_units] || 0.25).to_f, 0.05].max
          val = (w[:priority_value] || 1.0).to_f
          density = val / ((ram / [available_ram_mb, 1.0].max) + (cpu / [available_cpu_units, 1.0].max))
          [-density, w[:id].to_s]
        end

        used_ram = 0.0
        used_cpu = 0.0
        accepted = []
        deferred = []

        ranked.each do |w|
          ram = (w[:ram_mb] || 16.0).to_f
          cpu = (w[:cpu_units] || 0.25).to_f
          if used_ram + ram <= available_ram_mb + 1e-9 && used_cpu + cpu <= available_cpu_units + 1e-9
            used_ram += ram
            used_cpu += cpu
            accepted << w[:id].to_s
          else
            deferred << w[:id].to_s
          end
        end

        passed_names = fp[:invariant_checks].select { |c| c[:passed] }.map { |c| c[:name] }
        ledger.add(
          Epistemic::Claim.new(
            id: "alloc_decision",
            statement: "Accepted #{accepted.length} workloads (#{used_ram.round(1)}MB RAM, #{used_cpu.round(2)} CPU)",
            status: :conclusion,
            validation_state: fp[:invariants_hold] ? :verified : :unverified,
            evidence: ["value_density_packing", "little_law_and_resource_bounds"],
            assumptions: ["workloads_are_non_preemptive_within_slice"],
            checks_passed: passed_names
          )
        )

        {
          allocation_id: alloc_id,
          accepted_workloads: accepted,
          deferred_workloads: deferred,
          used_ram_mb: used_ram.round(4),
          used_cpu_units: used_cpu.round(4),
          remaining_ram_mb: (available_ram_mb - used_ram).round(4),
          remaining_cpu_units: (available_cpu_units - used_cpu).round(4),
          verification_status: fp[:verification_status],
          ledger: ledger.to_h,
          trace: trace.to_h
        }
      end
    end
  end
end
