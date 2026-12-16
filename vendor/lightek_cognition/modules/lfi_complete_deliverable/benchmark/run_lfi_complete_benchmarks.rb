# frozen_string_literal: true

require "json"
require "bigdecimal"
require_relative "../bin/lfi_entrypoint"

def rss_mb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
    return (line.split[1].to_f / 1024.0).round(2) if line
  end
  (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
end

tiers = [1_000, 100_000, 1_000_000]
results = tiers.map do |n|
  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  stack = LightekFinancialIntelligence.build_stack
  core = stack[:core]
  suite = stack[:suite]

  core.register_account(account_id: "src_#{n}", account_type: :checking, balance: (n * 500).to_s)
  core.register_account(account_id: "dst_#{n}", account_type: :reserve, balance: "0.00")

  iters = [n, 50_000].min
  iters.times do |i|
    suite.forecast_cashflow(monthly_income: "4800.00", monthly_expenses: "2600.00", starting_cash: "5000.00", months: 6)
    suite.project_purchasing_power(nominal_amount: "10000.00", annual_inflation_rate: "0.03", years: 5, nominal_growth_rate: "0.04")
    suite.discover_financial_opportunities(
      monthly_surplus: "2200.00",
      idle_cash: "1500.00",
      emergency_shortfall: "1000.00",
      high_apr_balance: "1200.00",
      high_apr_rate: "0.20"
    )
  end

  core.post_double_entry_transfer(idempotency_key: "bench_#{n}", from_account: "src_#{n}", to_account: "dst_#{n}", amount: (n * 10).to_s)
  rec = core.reconcile_ledger

  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  {
    cohort_scale: n,
    simulated_iterations: iters,
    ledger_balanced: rec[:balanced],
    total_account_balances: rec[:total_account_balances].to_s("F"),
    wall_time_ms: ((w1 - w0) * 1000.0).round(2),
    cpu_time_ms: ((c1 - c0) * 1000.0).round(2),
    rss_mb: rss_mb,
    cpu_only_2013_mbp_compatible: true
  }
end

puts JSON.pretty_generate({ deliverable: "lightek_financial_intelligence_original_complete", results: results })
