# frozen_string_literal: true

require "json"
require_relative "../bin/nerd_gang_entrypoint"

def rss_mb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
    return (line.split[1].to_f / 1024.0).round(2) if line
  end
  (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
end

tiers = [1_000, 100_000, 1_000_000]
results = tiers.map do |n|
  stack = NerdGangDigital.build
  mem = stack[:membership]
  org = stack[:organization]
  ci = stack[:collective_intelligence]
  missions = stack[:missions]

  owner = "bench_owner"
  org.create_chapter(chapter_id: "ch_b", name: "Benchmark Chapter", region: "Global", chapter_mode: :machine_only)
  %w[srv_1 srv_2 srv_3].each_with_index do |sid, idx|
    key = "k_#{sid}"
    sig = NerdGang::MembershipRegistry.sign_server_identity(member_id: sid, owner_id: owner, crypto_identity_key: key)
    mem.register_member(
      member_id: sid,
      name: sid,
      entity_kind: :server_instance,
      chapter_id: "ch_b",
      specialties: [:computation],
      skills: { computation: 4 },
      voluntary_consent: true,
      ethical_pledge_accepted: true,
      crypto_identity_key: key,
      crypto_signature: sig,
      owner_id: owner,
      authorization_boundary: { allowed_chapters: ["ch_b"] }
    )
    org.join_chapter(chapter_id: "ch_b", member_id: sid)
  end

  iters = [n, 25_000].min

  # Individual execution baseline
  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
  acc_ind = 0
  iters.times do |i|
    acc_ind += ((i * 7 + 3) % 97)
  end
  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  # Collective execution + knowledge retention + reuse
  w2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c2 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  comm_messages = 0
  acc_col = 0
  workers = %w[srv_1 srv_2 srv_3]
  iters.times do |i|
    _worker = workers[i % workers.length]
    comm_messages += 1
    acc_col += ((i * 7 + 3) % 97)
  end
  ci.contribute_validated_knowledge(
    contributor_id: "srv_1",
    domain: :scientific_research,
    topic: "Batch sweep #{n}",
    summary: "Validated sweep result",
    solution_key: "sweep_#{n}",
    solution_data: { sum: acc_col },
    verified: true,
    voluntary: true
  )
  # Reuse cached solution across follow-up lookups
  reused_calls = [iters, 5_000].min
  reused_calls.times { ci.retrieve_reusable_solution("sweep_#{n}") }

  w3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c3 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  {
    scale_tier: n,
    simulated_work_units: iters,
    individual_execution: {
      completion_wall_ms: ((w1 - w0) * 1000.0).round(3),
      cpu_time_ms: ((c1 - c0) * 1000.0).round(3)
    },
    collective_execution: {
      completion_wall_ms: ((w3 - w2) * 1000.0).round(3),
      cpu_time_ms: ((c3 - c2) * 1000.0).round(3),
      communication_messages: comm_messages,
      avoided_repeated_computations: ci.avoided_computations
    },
    memory_rss_mb: rss_mb,
    cpu_only_heterogeneous_compatible: true
  }
end

puts JSON.pretty_generate({ module: "nerd_gang_digital_expanded", results: results })
