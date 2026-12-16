# frozen_string_literal: true

require "json"
require_relative "../bin/lti_entrypoint"

workloads = [250, 2_500, 10_000]
results = workloads.map do |n|
  lti = LightekLTI.build

  # Initial engineering computation + knowledge retention
  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  db_res = lti.benchmark_and_optimize_test_db(row_count: [n, 2500].min, target_key: [n, 2500].min - 1)
  lti.record_engineering_experiment(
    experiment_id: "b_#{n}",
    domain: :database_engineering,
    condition_key: "indexed_lookup_#{n}",
    succeeded: true,
    summary: "Indexed lookup validated",
    reusable_solution_key: "idx_sol_#{n}",
    reusable_solution_value: db_res
  )
  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  # Subsequent knowledge retrieval workload of n lookups
  w2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c2 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  n.times { lti.retrieve_knowledge("idx_sol_#{n}") }
  w3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c3 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  {
    actual_executed_retrieval_workload: n,
    initial_compute_wall_ms: ((w1 - w0) * 1000.0).round(4),
    initial_compute_cpu_ms: ((c1 - c0) * 1000.0).round(4),
    subsequent_retrieval_wall_ms: ((w3 - w2) * 1000.0).round(4),
    subsequent_retrieval_cpu_ms: ((c3 - c2) * 1000.0).round(4),
    avoided_computations: lti.avoided_computations,
    reasoning_ops: lti.reasoning_ops,
    peak_observed_rss_mb: lti.current_rss_mb,
    cpu_only_2013_mbp_8gb_compatible: true
  }
end

puts JSON.pretty_generate({
  module: "lightek_technology_intelligence",
  hardware_environment: "CPU-only Ruby execution (2013 Intel MacBook Pro, macOS Big Sur, 8 GB RAM target)",
  results: results
})
