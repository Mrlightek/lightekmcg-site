# frozen_string_literal: true

require "json"
require_relative "../bin/lmi_entrypoint"

stack = LightekMarketingIntelligence.build
fnd = stack[:foundations]
cpr = stack[:creative_pr_revenue]
exp = stack[:experiential_nerd_gang]

# 1. Launching Lightek Business OS ($1,000 budget tier + creative + CRM/Commerce)
p_biz_os = fnd.develop_strategic_plan(
  business_name: "Lightek Business OS",
  product_summary: "Modular operations, workflow, and reporting suite",
  target_market: "Growing independent businesses",
  competitors: ["Legacy fragmented suites"],
  budget_tier: :budget_1000
)
c_biz_os = cpr.build_creative_package(
  campaign_name: "Lightek Business OS Launch",
  audience: "Independent operators",
  core_message: "Unify daily operations without bloated software",
  offer: "Guided setup walkthrough",
  call_to_action: "Request a live demo",
  publish_to_cms: true
)

# 2. Acquiring customers for Lightek Commerce (ad economics + sales pipeline)
econ_commerce = fnd.compute_ad_economics(
  spend_usd: 400.0,
  impressions: 20_000,
  clicks: 600,
  conversions: 24,
  gross_revenue_usd: 2_400.0,
  average_order_value_usd: 100.0,
  repeat_purchases_per_customer: 2.0,
  gross_margin_rate: 0.75
)
opp_commerce = cpr.process_sales_opportunity(
  lead_id: "lead_com_1",
  organization_or_buyer: "Merchant Collective",
  fit_score: 0.85,
  intent_score: 0.8,
  estimated_deal_usd: 2400.0
)

# 3. Promoting an original Lightek Studio animated series
p_series = fnd.develop_strategic_plan(
  business_name: "Lightek Studio Original Series",
  product_summary: "Episode 1 release of original animated series",
  target_market: "Animation & storytelling viewers",
  budget_tier: :budget_100
)
c_series = cpr.build_creative_package(
  campaign_name: "Animated Series Premiere",
  audience: "Animation viewers",
  core_message: "Original episodic storytelling crafted for replayability",
  offer: "Episode 1 premiere + behind-the-scenes notes",
  call_to_action: "Watch Episode 1",
  video_duration_sec: 45
)

# 4. Helping an independent creator grow their audience ($0 budget first)
p_creator = fnd.develop_strategic_plan(
  business_name: "Independent Creator Channel",
  product_summary: "Weekly educational breakdowns and practical guides",
  target_market: "Hands-on learners",
  budget_tier: :zero
)

# 5. Helping a small business acquire its first ten customers ($20 budget + direct outreach)
p_first10 = fnd.develop_strategic_plan(
  business_name: "Local Service Small Business",
  product_summary: "Reliable local service package",
  target_market: "Neighborhood households and local shops",
  budget_tier: :budget_20
)

# 6. Recruiting voluntary Nerd Gang members (ethical, non-coercive, clear values)
pr_recruit = cpr.prepare_pr_brief(
  kind: :community,
  organization: "Nerd Gang Digital",
  verified_facts: ["Voluntary membership with zero exit penalties", "Skill-based collaboration across chapters"],
  speculative_outlook: ["Projected chapter growth depends on voluntary member participation"]
)

# 7. Introducing Dymond Bank financial services using accurate, compliant messaging
pr_bank = cpr.prepare_pr_brief(
  kind: :announcement,
  organization: "Dymond Bank",
  verified_facts: ["Transparent account terms and fee disclosures provided prior to enrollment"],
  speculative_outlook: ["Individual savings outcomes vary by deposit behavior and account terms"],
  compliance_notes: ["Avoid guaranteed return claims; keep disclosures accurate and compliant"]
)

# 8. Launching a technology product in a Caribbean market (regional/cultural adaptation)
p_caribbean = fnd.develop_strategic_plan(
  business_name: "Lightek Field Tool",
  product_summary: "Low-bandwidth-resilient operational software",
  target_market: "Caribbean regional enterprises",
  budget_tier: :budget_1000,
  regional_context: "Caribbean regional market (bandwidth & multi-island logistics considerations)"
)

# 9. Recovering from an unsuccessful marketing campaign using experiential knowledge
fail_exp = exp.run_campaign_experiment(
  experiment_id: "exp_fail_1",
  strategy_key: "broad_unsegmented_ad",
  audience_segment: "general_cold_audience",
  condition_signature: "high_cpc_low_intent",
  projected_conversion_rate: 0.04,
  observed_conversion_rate: 0.005,
  control_conversion_rate: 0.015,
  causal_control_verified: true
)
avoid_repeat = exp.run_campaign_experiment(
  experiment_id: "exp_fail_2",
  strategy_key: "broad_unsegmented_ad",
  audience_segment: "general_cold_audience",
  condition_signature: "high_cpc_low_intent",
  projected_conversion_rate: 0.04,
  observed_conversion_rate: 0.02,
  control_conversion_rate: 0.015
)
win_exp = exp.run_campaign_experiment(
  experiment_id: "exp_win_1",
  strategy_key: "targeted_problem_led_outreach",
  audience_segment: "qualified_operators",
  condition_signature: "clear_roi_demo",
  projected_conversion_rate: 0.05,
  observed_conversion_rate: 0.065,
  control_conversion_rate: 0.02,
  causal_control_verified: true
)
adapted = exp.adapt_learning_to_market(
  learning_key: "targeted_problem_led_outreach::clear_roi_demo",
  target_audience: "caribbean_operators",
  target_condition: "localized_demo"
)

# 10. Coordinating a marketing mission across multiple human and machine members with HQ approval
ng_mission = exp.coordinate_nerd_gang_mission(
  mission_id: "mkt_mis_01",
  title: "Q4 Product Launch Coordination",
  human_contributors: ["hum_cmo_lead", "hum_copy_editor"],
  machine_contributors: ["srv_analytics_node", "srv_formatter_node"],
  tasks: ["Segment audience cohorts", "Draft & review campaign copy", "Verify compliance checklist"],
  hq_approved_publication: true,
  hq_approved_expenditure: true,
  hq_approved_external_comms: true,
  hq_approved_shared_knowledge: true
)

puts JSON.pretty_generate({
  note: "All metrics and campaign results below use synthetic/simulated campaign data for testing.",
  demo_1_business_os_plan: p_biz_os[:plan_id],
  demo_2_commerce_economics_and_opp: { roas: econ_commerce[:roas], qualified: opp_commerce[:qualified] },
  demo_3_animated_series_creative: c_series[:creative_id],
  demo_4_zero_budget_creator_channels: p_creator[:recommended_channels],
  demo_5_20_dollar_budget_cap: p_first10[:budget_cap_usd],
  demo_6_nerd_gang_pr_fabricated_claims: pr_recruit[:fabricated_claims_included],
  demo_7_dymond_bank_pr_kind: pr_bank[:kind],
  demo_8_caribbean_market_context: p_caribbean[:regional_context],
  demo_9_recovery_and_adaptation: {
    first_status: fail_exp[:status],
    second_status: avoid_repeat[:status],
    win_status: win_exp[:status],
    adapted_status: adapted[:epistemic_status]
  },
  demo_10_nerd_gang_hq_approvals: ng_mission[:hq_approvals]
})
