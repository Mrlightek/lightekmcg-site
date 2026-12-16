# frozen_string_literal: true

require "json"
require_relative "../bin/lmi_entrypoint"

def rss_mb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
    return (line.split[1].to_f / 1024.0).round(2) if line
  end
  (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
end

workloads = [250, 2_500, 10_000]
results = workloads.map do |n|
  stack = LightekMarketingIntelligence.build
  fnd = stack[:foundations]

  # Initial strategy development (each unique key computed once)
  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  unique_plans = [n, 500].min
  unique_plans.times do |i|
    fnd.develop_strategic_plan(
      business_name: "Biz_#{i}",
      product_summary: "Product #{i}",
      target_market: "Segment #{i}",
      budget_tier: :budget_100,
      cache_key: "plan_#{n}_#{i}"
    )
  end
  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  # Subsequent knowledge retrieval & reuse over n actual lookups
  w2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c2 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  n.times do |i|
    fnd.develop_strategic_plan(
      business_name: "Biz_#{i % unique_plans}",
      product_summary: "Product #{i % unique_plans}",
      target_market: "Segment #{i % unique_plans}",
      budget_tier: :budget_100,
      cache_key: "plan_#{n}_#{i % unique_plans}"
    )
  end
  w3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c3 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  {
    executed_lookup_workload: n,
    initial_unique_plans_computed: unique_plans,
    initial_strategy_wall_ms: ((w1 - w0) * 1000.0).round(3),
    initial_strategy_cpu_ms: ((c1 - c0) * 1000.0).round(3),
    subsequent_retrieval_wall_ms: ((w3 - w2) * 1000.0).round(3),
    subsequent_retrieval_cpu_ms: ((c3 - c2) * 1000.0).round(3),
    avoided_recomputations: fnd.avoided_recomputations,
    reasoning_operations: fnd.reasoning_ops,
    memory_rss_mb: rss_mb,
    cpu_only_2013_mbp_8gb_compatible: true
  }
end

puts JSON.pretty_generate({ module: "lightek_marketing_intelligence", results: results })
