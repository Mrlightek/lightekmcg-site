# frozen_string_literal: true

require "json"
require_relative "../lib/nevaeh"
require_relative "../lib/nevaeh/demos/procedural_material"
require_relative "../lib/nevaeh/demos/infrastructure_resource_allocation"

engine = LightekReasoning::Engine.new(hardware: LightekReasoning::HardwareProfile::MACBOOK_PRO_2013_8GB)

def current_rss_kb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
    return line.split[1].to_i if line
  end
  `ps -o rss= -p #{Process.pid}`.to_i
end

def peak_rss_kb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmHWM:") }
    return line.split[1].to_i if line
  end
  current_rss_kb
end

def measure_block(iters)
  wall_ms = []
  cpu_ms = []
  GC.start
  rss_before_kb = current_rss_kb
  last_val = nil

  iters.times do
    w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
    last_val = yield
    c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
    w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

    wall_ms << ((w1 - w0) * 1000.0)
    cpu_ms << ((c1 - c0) * 1000.0)
  end

  rss_after_kb = current_rss_kb
  wall_ms.sort!
  cpu_ms.sort!

  {
    iterations: iters,
    wall_median_ms: wall_ms[iters / 2].round(4),
    wall_p95_ms: wall_ms[(iters * 0.95).floor].round(4),
    cpu_median_ms: cpu_ms[iters / 2].round(4),
    cpu_p95_ms: cpu_ms[(iters * 0.95).floor].round(4),
    rss_before_mb: (rss_before_kb / 1024.0).round(2),
    rss_after_mb: (rss_after_kb / 1024.0).round(2),
    rss_delta_kb: [rss_after_kb - rss_before_kb, 0].max,
    process_peak_rss_mb: (peak_rss_kb / 1024.0).round(2),
    last_output: last_val
  }
end

sizes = [10, 50, 200, 1000, 10_000]
scaling_results = {}

sizes.each do |n|
  iters = n >= 10_000 ? 3 : (n >= 1000 ? 7 : 15)
  nodes = (0...n).map { |i| "node_#{i}" }
  edges = (0...(n - 1)).map { |i| { from: "node_#{i}", to: "node_#{i + 1}" } }
  knowns = { "input" => 1000.0, "output" => 600.0, "accumulation" => 400.0 }
  unknowns = (0...n).map { |i| "unk_#{i}" }
  relations = (0...n).map { |i| { id: "rel_#{i}", vars: ["input", "unk_#{i}"] } }

  full_m = measure_block(iters) do
    engine.solve_structured_problem(
      problem_id: "scale_#{n}",
      knowns: knowns,
      unknowns: unknowns,
      relations: relations,
      causal_graph: { nodes: nodes, edges: edges, symptoms: ["node_#{n - 1}"] },
      execution_plan: [{ id: "bal", op: "linear_balance", params: { input: 1000, output: 600 }, output_key: "net" }]
    )
  end

  # Extract per-algorithm step timings from the final trace to identify computational bottlenecks
  step_breakdown_ms = {}
  if full_m[:last_output].is_a?(Hash) && full_m[:last_output][:trace]
    full_m[:last_output][:trace][:steps].each do |st|
      step_breakdown_ms[st[:algorithm]] = st[:metrics][:elapsed_ms]
    end
  end
  full_m.delete(:last_output)

  scaling_results["size_#{n}"] = full_m.merge(step_breakdown_ms: step_breakdown_ms)
end

report = {
  target_profile: engine.hardware.to_h,
  ruby_version: RUBY_VERSION,
  overall_peak_rss_mb: (peak_rss_kb / 1024.0).round(2),
  scaling_benchmarks: scaling_results
}

puts JSON.pretty_generate(report)
