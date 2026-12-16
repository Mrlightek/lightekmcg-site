# frozen_string_literal: true

require "minitest/autorun"
require_relative "../bin/lmi_entrypoint"

class TestLightekMarketingIntelligence < Minitest::Test
  def setup
    @li_events = []
    @fin_events = []
    @studio_events = []
    @cms_events = []
    @crm_events = []
    @commerce_events = []
    @acct_events = []
    @ng_events = []

    @stack = LightekMarketingIntelligence.build(
      lightek_intelligence_hook: ->(e, p) { @li_events << [e, p] },
      financial_intelligence_hook: ->(e, p) { @fin_events << [e, p] },
      studio_hook: ->(e, p) { @studio_events << [e, p] },
      cms_hook: ->(e, p) { @cms_events << [e, p] },
      crm_hook: ->(e, p) { @crm_events << [e, p] },
      commerce_hook: ->(e, p) { @commerce_events << [e, p] },
      accounting_hook: ->(e, p) { @acct_events << [e, p] },
      nerd_gang_hook: ->(e, p) { @ng_events << [e, p] }
    )
    @fnd = @stack[:foundations]
    @cpr = @stack[:creative_pr_revenue]
    @exp = @stack[:experiential_nerd_gang]
  end

  def test_foundations_budgets_channels_creative_pr_sales_experiential_and_nerd_gang
    assert_equal 12, @fnd.list_foundations.length
    assert_equal 10, @fnd.list_channels.length

    # Budget tiers: $0, $20, $100, $1,000, established department
    p0 = @fnd.develop_strategic_plan(business_name: "B0", product_summary: "P0", target_market: "M0", budget_tier: :zero)
    assert_equal 0.0, p0[:budget_cap_usd]

    p20 = @fnd.develop_strategic_plan(business_name: "B20", product_summary: "P20", target_market: "M20", budget_tier: :budget_20)
    assert_equal 20.0, p20[:budget_cap_usd]

    p100 = @fnd.develop_strategic_plan(business_name: "B100", product_summary: "P100", target_market: "M100", budget_tier: :budget_100)
    assert_equal 100.0, p100[:budget_cap_usd]

    p1000 = @fnd.develop_strategic_plan(business_name: "B1000", product_summary: "P1000", target_market: "M1000", budget_tier: :budget_1000)
    assert_equal 1000.0, p1000[:budget_cap_usd]

    p_est = @fnd.develop_strategic_plan(business_name: "Best", product_summary: "Pest", target_market: "Mest", budget_tier: :established_department)
    assert_nil p_est[:budget_cap_usd]

    # Ad economics & hooks
    econ = @fnd.compute_ad_economics(spend_usd: 200.0, impressions: 10_000, clicks: 400, conversions: 20, gross_revenue_usd: 1000.0, average_order_value_usd: 50.0)
    assert_in_delta 20.0, econ[:cpm_usd], 0.01
    assert_in_delta 0.5, econ[:cpc_usd], 0.01
    assert_in_delta 10.0, econ[:cpa_usd], 0.01
    assert_equal 5.0, econ[:roas]
    refute_empty @fin_events

    # Creative -> Studio & CMS hooks
    @cpr.build_creative_package(campaign_name: "Launch", audience: "Builders", core_message: "Ship fast", offer: "Free trial", call_to_action: "Start now", publish_to_cms: true)
    assert_equal 1, @studio_events.length
    assert_equal 1, @cms_events.length

    # PR brief separates facts & speculation without fabricated claims
    pr = @cpr.prepare_pr_brief(kind: :press_release, organization: "Lightek", verified_facts: ["Release v1 shipped"], speculative_outlook: ["Adoption expected over time"])
    refute pr[:fabricated_claims_included]

    # Sales opportunity -> CRM, Commerce, Accounting
    opp = @cpr.process_sales_opportunity(lead_id: "l1", organization_or_buyer: "Acme", fit_score: 0.9, intent_score: 0.8, estimated_deal_usd: 5000.0)
    assert opp[:qualified]
    assert_equal 1, @crm_events.length
    assert_equal 1, @commerce_events.length
    assert_equal 1, @acct_events.length

    # Experiential learning: failure avoidance, success retention, adaptation
    r1 = @exp.run_campaign_experiment(experiment_id: "e1", strategy_key: "s_fail", audience_segment: "a1", condition_signature: "c1", projected_conversion_rate: 0.05, observed_conversion_rate: 0.01, control_conversion_rate: 0.02)
    assert_equal :unsuccessful_condition_recorded, r1[:status]
    r2 = @exp.run_campaign_experiment(experiment_id: "e2", strategy_key: "s_fail", audience_segment: "a1", condition_signature: "c1", projected_conversion_rate: 0.05, observed_conversion_rate: 0.03, control_conversion_rate: 0.02)
    assert_equal :avoided_previously_unsuccessful_condition, r2[:status]

    r3 = @exp.run_campaign_experiment(experiment_id: "e3", strategy_key: "s_win", audience_segment: "a1", condition_signature: "c2", projected_conversion_rate: 0.04, observed_conversion_rate: 0.05, control_conversion_rate: 0.02, causal_control_verified: true)
    assert_equal :validated_success, r3[:status]
    assert_equal 6, @li_events.length

    adp = @exp.adapt_learning_to_market(learning_key: "s_win::c2", target_audience: "a2", target_condition: "c3")
    assert_equal false, adp[:automatic_transfer_assumed]

    # Nerd Gang mission with HQ approvals
    ng = @exp.coordinate_nerd_gang_mission(
      mission_id: "ng_1",
      title: "Campaign Mission",
      human_contributors: ["h1"],
      machine_contributors: ["m1"],
      tasks: ["Task A"],
      hq_approved_publication: true,
      hq_approved_expenditure: true,
      hq_approved_external_comms: true,
      hq_approved_shared_knowledge: true
    )
    assert_equal true, ng[:hq_approvals][:publication]
    assert_equal 1, @ng_events.length
  end
end
