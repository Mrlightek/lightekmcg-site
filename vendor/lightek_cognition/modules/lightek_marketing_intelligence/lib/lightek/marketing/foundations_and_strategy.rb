# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"

module LightekCognition
  module Marketing
    # Reusable marketing foundations, strategic CMO intelligence, advertising channel math,
    # and budget-tiered strategy planning ($0, $20, $100, $1,000, and established department).
    # Explicitly distinguishes :hypothetical_plan, :simulated_result, and :verified_outcome.
    class FoundationsAndStrategy
      FOUNDATIONS = %i[
        consumer_behavior_psychology
        market_research_segmentation
        brand_identity_positioning
        competitive_analysis
        product_differentiation
        pricing_psychology
        customer_acquisition_retention
        customer_journeys_decisions
        marketing_funnels
        cultural_regional_differences
        community_driven_marketing
        ethical_persuasion_trust
      ].freeze

      CHANNELS = %i[
        social_media
        search_engines
        email
        websites
        video_streaming
        radio_television
        digital_signage
        print_outdoor
        community_events
        affiliate_referral
      ].freeze

      attr_reader :knowledge_cache, :reasoning_ops, :avoided_recomputations

      def initialize(financial_intelligence_hook: nil, lightek_intelligence_hook: nil)
        @financial_intelligence_hook = financial_intelligence_hook
        @lightek_intelligence_hook = lightek_intelligence_hook
        @knowledge_cache = {}
        @reasoning_ops = 0
        @avoided_recomputations = 0
      end

      def list_foundations
        @reasoning_ops += 1
        FOUNDATIONS
      end

      def list_channels
        @reasoning_ops += 1
        CHANNELS
      end

      # Calculate advertising & unit economics metrics cleanly without external dependencies.
      def compute_ad_economics(
        spend_usd:,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        gross_revenue_usd: 0.0,
        average_order_value_usd: 0.0,
        repeat_purchases_per_customer: 1.0,
        gross_margin_rate: 0.7
      )
        @reasoning_ops += 1
        spend = Float(spend_usd)
        imp = Integer(impressions)
        clk = Integer(clicks)
        conv = Integer(conversions)
        rev = Float(gross_revenue_usd)
        aov = Float(average_order_value_usd)
        repeats = Float(repeat_purchases_per_customer)
        margin = Float(gross_margin_rate).clamp(0.0, 1.0)

        cpm = imp > 0 ? ((spend / imp.to_f) * 1000.0).round(4) : 0.0
        cpc = clk > 0 ? (spend / clk.to_f).round(4) : 0.0
        cpa = conv > 0 ? (spend / conv.to_f).round(4) : 0.0
        ctr = imp > 0 ? ((clk.to_f / imp.to_f) * 100.0).round(4) : 0.0
        conv_rate = clk > 0 ? ((conv.to_f / clk.to_f) * 100.0).round(4) : 0.0
        ltv = (aov * repeats * margin).round(2)
        roas = spend > 0 ? (rev / spend).round(4) : (rev > 0 ? :organic_positive : 0.0)
        net_profit_usd = (rev * margin - spend).round(2)

        metrics = {
          spend_usd: spend.round(2),
          cpm_usd: cpm,
          cpc_usd: cpc,
          cpa_usd: cpa,
          ctr_pct: ctr,
          conversion_rate_pct: conv_rate,
          customer_lifetime_value_usd: ltv,
          cac_usd: cpa,
          roas: roas,
          net_margin_contribution_usd: net_profit_usd,
          epistemic_status: :calculated_model
        }

        if @financial_intelligence_hook.respond_to?(:call)
          @financial_intelligence_hook.call(:ad_economics_evaluated, metrics)
        end
        metrics
      end

      # Strategic CMO analysis & budget-aware plan ($0, $20, $100, $1,000, or :established_department).
      # Prioritizes revenue generation before increasing ad spend when budgets are tight.
      def develop_strategic_plan(
        business_name:,
        product_summary:,
        target_market:,
        competitors: [],
        budget_tier: :zero,
        regional_context: nil,
        cache_key: nil
      )
        @reasoning_ops += 1
        key = (cache_key || Digest::SHA256.hexdigest("#{business_name}:#{target_market}:#{budget_tier}:#{regional_context}")[0, 12]).to_s
        if @knowledge_cache.key?(key)
          @avoided_recomputations += 1
          return @knowledge_cache[key]
        end

        tier = budget_tier.to_sym
        budget_cap_usd, channel_mix, acquisition_focus, revenue_first_actions = case tier
        when :zero, :no_budget, 0
          [
            0.0,
            %i[community_events email websites],
            "Direct outreach, helpful community participation, partner referrals, and clear landing pages",
            ["Validate high-intent prospects directly", "Deliver immediate service/product value to earn referrals before spending"]
          ]
        when :budget_20, 20
          [
            20.0,
            %i[social_media email websites],
            "Micro-test one targeted audience post/boost ($20 cap) paired with direct follow-up and referral ask",
            ["Confirm offer-to-buyer fit via direct outreach first", "Cap paid test to $20 with strict stop-loss if zero conversions"]
          ]
        when :budget_100, 100
          [
            100.0,
            %i[search_engines social_media email affiliate_referral],
            "Split $100 across high-intent search/social test and referral/partner incentives tied to closed sales",
            ["Pre-sell or collect deposits/pre-orders to fund expansion", "Track CPA against gross margin before scaling"]
          ]
        when :budget_1000, 1000
          [
            1000.0,
            %i[search_engines social_media video_streaming email affiliate_referral community_events],
            "Multi-channel funnel validation with retargeting, landing page conversion optimization, and referral loop",
            ["Reinvest early gross profit into winning channel", "Prune underperforming ad sets quickly"]
          ]
        when :established_department
          [
            nil,
            CHANNELS,
            "Full-funnel orchestration across brand, demand capture, retention, cross-sell, PR, and partner ecosystems",
            ["Protect contribution margin and LTV:CAC across segments", "Coordinate regional/cultural localization and lifecycle retention"]
          ]
        else
          raise ArgumentError, "Unsupported budget_tier: #{budget_tier}"
        end

        plan = {
          plan_id: "mkt_plan_#{SecureRandom.hex(5)}",
          business_name: business_name.to_s,
          product_summary: product_summary.to_s,
          target_market: target_market.to_s,
          regional_context: regional_context&.to_s,
          budget_tier: tier,
          budget_cap_usd: budget_cap_usd,
          potential_customers: ["Early adopters facing immediate operational pain in #{target_market}"],
          underserved_markets: ["Segments ignored by generic or overpriced incumbents (#{regional_context || 'core segment'})"],
          competitive_weaknesses: Array(competitors).map { |c| "Incumbent '#{c}' slow adaptation or high friction" },
          unfulfilled_customer_needs: ["Clear value proof, fast onboarding, and trustworthy ongoing support"],
          recommended_channels: channel_mix,
          positioning_angle: "Focused, trustworthy solution for #{target_market}: #{product_summary}",
          affordable_acquisition_strategy: acquisition_focus,
          organic_growth_opportunities: ["Peer referrals, educational guides, and community showcase"],
          cross_sell_and_retention_actions: ["Onboarding check-ins, usage milestones, and logical expansion tiers"],
          revenue_before_ad_spend_actions: revenue_first_actions,
          foundations_applied: %i[
            consumer_behavior_psychology
            market_research_segmentation
            brand_identity_positioning
            competitive_analysis
            product_differentiation
            customer_acquisition_retention
            marketing_funnels
          ],
          epistemic_status: :hypothetical_plan,
          created_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }

        @knowledge_cache[key] = plan
        if @lightek_intelligence_hook.respond_to?(:call)
          @lightek_intelligence_hook.call(:strategic_plan_cached, { key: key, business_name: business_name, budget_tier: tier })
        end
        plan
      end
    end
  end
end
