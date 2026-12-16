# frozen_string_literal: true

require "securerandom"
require_relative "foundations_and_strategy"

module LightekCognition
  module Marketing
    class CreativePrRevenue
      attr_reader :creative_assets, :pr_records, :sales_pipeline, :reasoning_ops

      def initialize(
        foundations:,
        studio_hook: nil,
        cms_hook: nil,
        crm_hook: nil,
        commerce_hook: nil,
        accounting_hook: nil,
        financial_intelligence_hook: nil
      )
        @foundations = foundations
        @studio_hook = studio_hook
        @cms_hook = cms_hook
        @crm_hook = crm_hook
        @commerce_hook = commerce_hook
        @accounting_hook = accounting_hook
        @financial_intelligence_hook = financial_intelligence_hook

        @creative_assets = []
        @pr_records = []
        @sales_pipeline = []
        @reasoning_ops = 0
      end

      # Creative Intelligence -> Lightek Studio & Lightek CMS hooks (no custom image/video/site builder)
      def build_creative_package(
        campaign_name:,
        audience:,
        core_message:,
        offer:,
        call_to_action:,
        video_duration_sec: 30,
        publish_to_cms: false
      )
        @reasoning_ops += 1
        pkg = {
          creative_id: "crt_#{SecureRandom.hex(5)}",
          campaign_name: campaign_name.to_s,
          audience: audience.to_s,
          concept: "#{core_message} tailored for #{audience}",
          theme: "Practical clarity and measurable progress",
          brand_narrative: "Helping #{audience} achieve #{core_message} with #{offer}",
          headlines: [
            "#{core_message} — Built for #{audience}",
            "Start with #{offer}"
          ],
          slogans: ["Clear principles. Measurable results."],
          video_script_and_storyboard: [
            { scene: 1, duration_sec: (video_duration_sec * 0.3).round(1), visual: "Problem context for #{audience}", audio: core_message.to_s },
            { scene: 2, duration_sec: (video_duration_sec * 0.4).round(1), visual: "Solution walkthrough (#{offer})", audio: "How it works in practice" },
            { scene: 3, duration_sec: (video_duration_sec * 0.3).round(1), visual: "Action prompt", audio: call_to_action.to_s }
          ],
          visual_design_brief: "High-contrast typography, clean layout, zero fabricated badges or fake quotes",
          social_posts: ["#{core_message}. #{offer}. #{call_to_action}."],
          promotional_offer: offer.to_s,
          call_to_action: call_to_action.to_s,
          epistemic_status: :hypothetical_plan
        }
        @creative_assets << pkg

        @studio_hook.call(:creative_package_ready, pkg) if @studio_hook.respond_to?(:call)
        if publish_to_cms && @cms_hook.respond_to?(:call)
          @cms_hook.call(:publish_campaign_page, { creative_id: pkg[:creative_id], headlines: pkg[:headlines], cta: pkg[:call_to_action] })
        end
        pkg
      end

      # PR Intelligence: strictly separates verified facts from speculation;
      # never fabricates testimonials, endorsements, engagement, or media coverage.
      def prepare_pr_brief(
        kind:,
        organization:,
        verified_facts:,
        speculative_outlook: [],
        authorized_sentiment_samples: [],
        compliance_notes: []
      )
        @reasoning_ops += 1
        facts = Array(verified_facts).map(&:to_s)
        raise ArgumentError, "verified_facts must contain at least one verified fact" if facts.empty?

        sentiments = Array(authorized_sentiment_samples).map { |s| Float(s) }
        avg_sentiment = sentiments.empty? ? nil : (sentiments.sum / sentiments.length).round(4)

        brief = {
          pr_id: "pr_#{SecureRandom.hex(5)}",
          kind: kind.to_sym, # :press_release, :media_outreach, :reputation, :crisis, :announcement, :community, :event, :partnership, :credibility
          organization: organization.to_s,
          verified_facts: facts,
          speculative_outlook: Array(speculative_outlook).map(&:to_s),
          authorized_sentiment_sample_count: sentiments.length,
          authorized_average_sentiment_score: avg_sentiment,
          compliance_notes: Array(compliance_notes).map(&:to_s),
          fabricated_claims_included: false,
          epistemic_status: :verified_facts_with_explicit_speculation_boundary
        }
        @pr_records << brief
        brief
      end

      # Sales & Revenue Intelligence connected to CRM, Commerce, accounting, and financial intelligence
      def process_sales_opportunity(
        lead_id:,
        organization_or_buyer:,
        fit_score:,
        intent_score:,
        estimated_deal_usd:,
        referral_source: nil,
        existing_customer_retention_lift_pct: 0.0
      )
        @reasoning_ops += 1
        fit = Float(fit_score).clamp(0.0, 1.0)
        intent = Float(intent_score).clamp(0.0, 1.0)
        qualified = (fit >= 0.6 && intent >= 0.5)
        priority_score = ((fit * 0.55) + (intent * 0.45)).round(4)
        deal_val = Float(estimated_deal_usd).round(2)

        opp = {
          opportunity_id: "opp_#{SecureRandom.hex(5)}",
          lead_id: lead_id.to_s,
          buyer: organization_or_buyer.to_s,
          qualified: qualified,
          priority_score: priority_score,
          marketing_to_sales_handoff_ready: qualified,
          estimated_deal_usd: deal_val,
          referral_source: referral_source&.to_s,
          retention_lift_pct: Float(existing_customer_retention_lift_pct).round(2),
          epistemic_status: :calculated_model
        }
        @sales_pipeline << opp

        @crm_hook.call(:lead_qualified_handoff, opp) if qualified && @crm_hook.respond_to?(:call)
        @commerce_hook.call(:offer_opportunity_ready, opp) if qualified && @commerce_hook.respond_to?(:call)
        @accounting_hook.call(:revenue_forecast_entry, opp) if qualified && @accounting_hook.respond_to?(:call)
        @financial_intelligence_hook.call(:pipeline_value_updated, opp) if @financial_intelligence_hook.respond_to?(:call)
        opp
      end
    end
  end
end
