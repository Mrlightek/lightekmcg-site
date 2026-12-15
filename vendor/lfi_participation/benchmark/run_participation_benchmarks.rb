# frozen_string_literal: true

require "json"
require "bigdecimal"
require_relative "../lib/nevaeh/lfi/economic_participation"

def rss_mb
  if File.readable?("/proc/self/status")
    line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
    return (line.split[1].to_f / 1024.0).round(2) if line
  end
  (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
end

tiers = [
  { users: 1_000, ad_revenue: "12000.00", commerce_cashback_pool: "3000.00", op_cost: "2000.00", fraud_blocked_attempts: 45 },
  { users: 100_000, ad_revenue: "1200000.00", commerce_cashback_pool: "300000.00", op_cost: "180000.00", fraud_blocked_attempts: 4_500 },
  { users: 1_000_000, ad_revenue: "12000000.00", commerce_cashback_pool: "3000000.00", op_cost: "1650000.00", fraud_blocked_attempts: 45_000 }
]

results = tiers.map do |t|
  w0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c0 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  epi = Nevaeh::LFI::EconomicParticipationIntelligence.new
  rev = epi.evaluate_advertising_revenue(
    settled_payment: t[:ad_revenue],
    campaign_budget: t[:ad_revenue],
    eligible_impressions: t[:users] * 20,
    invalid_or_bot_impressions: t[:fraud_blocked_attempts],
    operating_costs: t[:op_cost],
    contractual_obligations: "0.00"
  )
  alloc = epi.allocate_revenue(net_distributable_revenue: rev[:net_distributable_revenue])
  total_user_pool = alloc[:participating_user_allocation] + BigDecimal(t[:commerce_cashback_pool])
  per_user_reward = (total_user_pool / BigDecimal(t[:users])).round(2)

  t[:fraud_blocked_attempts].times do |i|
    begin
      epi.issue_voluntary_reward(
        idempotency_key: "fraud_sim_#{t[:users]}_#{i}",
        user_id: "u_sim_#{i % t[:users]}",
        program_type: :opt_in_rewarded_ad,
        reward_amount: "0.10",
        available_user_pool: total_user_pool,
        user_opted_in: true,
        impression_id: "sim_imp_#{i}",
        is_bot: true
      )
    rescue SecurityError
    end
  end

  fc = epi.forecast_ecosystem_economics(
    active_users: t[:users],
    monthly_ad_demand: t[:ad_revenue],
    monthly_operating_costs: t[:op_cost],
    months: 6
  )

  individual_start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  cents = (total_user_pool * 100).floor
  base, remainder = cents.divmod(t[:users])
  individual_total = 0
  t[:users].times do |i|
    individual_total += base + (i < remainder ? 1 : 0)
  end
  individual_ms = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - individual_start) * 1000
  raise "Allocation mismatch" unless individual_total == cents
  w1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  c1 = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)

  {
    participating_users: t[:users],
    individual_financial_improvement: { avg_reward_per_user: per_user_reward.to_s("F"), individual_calculations: t[:users], individual_calculation_ms: individual_ms.round(2), allocated_cents: individual_total },
    collective_rewards: {
      total_user_reward_pool: total_user_pool.to_s("F"),
      creator_allocation: alloc[:creator_allocation].to_s("F"),
      other_beneficiaries_allocation: alloc[:other_beneficiaries_allocation].to_s("F")
    },
    operating_sustainability: {
      lightek_operating_allocation: alloc[:lightek_operating_allocation].to_s("F"),
      six_month_sustainable: fc[:sustainable],
      six_month_cumulative_platform_margin: fc[:cumulative_platform_net_margin].to_s("F")
    },
    fraud_resistance: {
      fraud_attempts_blocked: epi.cyber_alerts.length,
      invalid_impression_rate: rev[:invalid_impression_rate].to_s("F")
    },
    computational_efficiency: {
      wall_time_ms: ((w1 - w0) * 1000.0).round(2),
      cpu_time_ms: ((c1 - c0) * 1000.0).round(2),
      rss_mb: rss_mb,
      hardware_target: "MACBOOK_PRO_2013_8GB"
    }
  }
end

puts JSON.pretty_generate({ module: "advertising_and_economic_participation_intelligence", results: results })
