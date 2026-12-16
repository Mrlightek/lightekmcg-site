# frozen_string_literal: true

require "json"
require_relative "../bin/lrsi_entrypoint"

base = {
  reasoning_accuracy: 0.82,
  problem_decomposition: 0.80,
  knowledge_retrieval: 0.75,
  knowledge_composition: 0.78,
  computational_efficiency: 0.72,
  memory_utilization: 0.90,
  resource_allocation: 0.85,
  decision_quality: 0.82,
  error_frequency: 0.10,
  repeated_mistakes: 0.06,
  objective_completion: 0.84,
  unfamiliar_problem_solving: 0.77
}

workloads = [250, 2_500, 10_000]
results = workloads.map do |n|
  lrsi = LightekLRSI.build
  lrsi.self_assess(objective_id: "bench_#{n}", metrics: base)

  # Actual initial improvement cycle
  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  lrsi.run_recursive_cycle(
    objective_id: "bench_#{n}",
    weakness_dimension: :computational_efficiency,
    root_cause: "repeated_work",
    hypothesis_statement: "Reuse validated result",
    candidate_id: "c_#{n}",
    candidate_spec: { expected_accuracy_gain: 0.8, expected_efficiency_gain: 0.8 },
    evaluator_proc: ->(_c) { { accuracy: 0.95, error_rate: 0.02, efficiency_gain: 0.15, avoided_operations: 10 } },
    held_out_evaluator_proc: ->(_c) { { accuracy: 0.95, error_rate: 0.02, efficiency_gain: 0.15, avoided_operations: 10 } },
    hq_approved: true,
    approver_id: "hq_bench",
    release_version: "v1.0"
  )
  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  # Actual subsequent retrieval workload of n lookups
  w2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c2 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  n.times { lrsi.approved_versions["v1.0"] }
  w3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c3 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  init_wall_ms = ((w1 - w0) * 1000.0).round(4)
  init_cpu_ms = ((c1 - c0) * 1000.0).round(4)
  ret_wall_ms = ((w3 - w2) * 1000.0).round(4)
  ret_cpu_ms = ((c3 - c2) * 1000.0).round(4)
  rss = lrsi.current_rss_mb

  {
    actual_executed_retrieval_workload: n,
    initial_cycle_wall_time_ms: init_wall_ms,
    initial_cycle_cpu_time_ms: init_cpu_ms,
    subsequent_retrieval_wall_time_ms: ret_wall_ms,
    subsequent_retrieval_cpu_time_ms: ret_cpu_ms,
    peak_observed_rss_mb: rss,
    reasoning_operations: lrsi.reasoning_ops,
    computational_operations_avoided: lrsi.avoided_computations,
    successful_objectives_per_cpu_s: init_cpu_ms > 0.0 ? (1000.0 / init_cpu_ms).round(4) : 1000.0,
    successful_objectives_per_mb: rss > 0.0 ? (1.0 / rss).round(6) : 0.0,
    measured_energy_wh: nil,
    energy_note: "No hardware power/energy meter sensor available in this environment; energy is not estimated or fabricated."
  }
end

puts JSON.pretty_generate({
  module: "lightek_recursive_self_improvement",
  hardware_environment: "CPU-only Ruby execution (target: 2013 Intel MacBook Pro, macOS Big Sur, 8 GB RAM)",
  results: results
})
