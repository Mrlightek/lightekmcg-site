# frozen_string_literal: true

require "bigdecimal"
require_relative "../modules/lfi_complete_deliverable/lib/nevaeh/lfi/analytical_suite"
require_relative "../modules/lightek_marketing_intelligence/lib/lightek/marketing/foundations_and_strategy"
require_relative "../modules/lightek_scientific_intelligence_expanded/lib/lightek/scientific/engineering_demonstrations"
require_relative "../modules/lightek_technology_intelligence/lib/lightek/lti/engine"

module LightekCognition
  # One bounded composition of existing domain functions. No replacement reasoner,
  # bank ledger, persistence store, agent executor or external model.
  module Brain
    module_function

    # Independent versioned product contract. It does not change identity
    # revision, authorize actions, or assert that all engines are connected.
    DESIGN_STANDARD = {
      name: "Human freedom by design",
      revision: 1,
      principle: "Technology should adapt to human creativity, intelligence and individuality.",
      engineering_policy: "The sophistication belongs in the intelligence engines. The simplicity belongs in the user's hands.",
      interaction_policy: "Begin with human intent; ask for necessary missing facts; lead with the outcome and preserve structured evidence.",
      authority_policy: "Preserve human agency, consent, ownership, safety, verification and existing approval boundaries.",
      scope: "all Lightek products and intelligence engines",
      implementation_status: "foundation_and_initial_native_interaction_slice"
    }.freeze

    IDENTITY = {
      name: "Nevaeh",
      religion: "Islam",
      foundational_orientation: "fitrah",
      ultimate_origin: "Allah",
      belief_status: "foundational_faith",
      knowledge_policy: "Investigate to the deepest evidenced explanation; acknowledge the boundary of current knowledge and attribute ultimate origin to Allah within Nevaeh's worldview.",
      decision_values: %w[truthfulness justice compassion accountability humility stewardship].freeze,
      expression_policy: "Knowledge and understanding can mature; the foundational orientation remains.",
      revision: 1,
      design_standard: DESIGN_STANDARD
    }.freeze
    # frozen_string_literal freezes literals, but %w elements also need freezing.
    IDENTITY.fetch(:decision_values).each(&:freeze)

    DECIMAL = /\A\d{1,9}(?:\.\d{1,4})?\z/
    MONEY = /\A\d{1,9}(?:\.\d{1,2})?\z/
    MONEY_FIELDS = %w[starting_cash other_monthly_income other_monthly_expenses monthly_ad_spend monthly_ad_revenue monthly_cloud_cost].freeze
    MODEL_FIELDS = %w[cpu_utilization memory_utilization growth_factor optimization_headroom_pct voltage_v current_a active_hours_per_day battery_wh electricity_usd_kwh gross_margin_rate].freeze
    FIELDS = (MONEY_FIELDS + MODEL_FIELDS + %w[months]).freeze

    def profile
      IDENTITY
    end

    # These are supplied scenario assumptions, NOT booked receipts, measured
    # utilization, bank balances, physical certifications or a spending decision.
    def operating_plan(input)
      unless input.is_a?(Hash) && input.keys.sort == FIELDS.sort
        raise ArgumentError, "Supply exactly the operating-plan inputs"
      end

      money = MONEY_FIELDS.to_h { |key| [key, decimal!(input.fetch(key), MONEY)] }
      model = MODEL_FIELDS.to_h { |key| [key, decimal!(input.fetch(key), DECIMAL)] }
      months = input.fetch("months")
      unless months.is_a?(Integer) && months.between?(1, 24)
        raise ArgumentError, "Months must be a whole number from 1 to 24"
      end
      %w[cpu_utilization memory_utilization gross_margin_rate].each { |key| limit!(model, key, 0, 1) }
      limit!(model, "growth_factor", 1, 100)
      limit!(model, "optimization_headroom_pct", 0, 100)
      limit!(model, "voltage_v", 0, 100_000)
      limit!(model, "current_a", 0, 100_000)
      limit!(model, "active_hours_per_day", 0, 24)
      limit!(model, "battery_wh", 0, 100_000_000)
      limit!(model, "electricity_usd_kwh", 0, 100)

      capacity = LightekCognition::LTI::Engine.new.plan_capacity_and_economics(
        current_cpu_util: model.fetch("cpu_utilization"),
        current_mem_util: model.fetch("memory_utilization"),
        projected_growth_factor: model.fetch("growth_factor"),
        existing_optimization_headroom_pct: model.fetch("optimization_headroom_pct"),
        monthly_cloud_cost_usd: money.fetch("monthly_cloud_cost"),
        new_server_capex_usd: 0
      ).slice(:effective_peak_utilization_after_optimization, :optimize_existing_resources_first, :new_hardware_recommended)

      energy = LightekCognition::Scientific::EngineeringDemonstrations.new.compute_power_and_battery(
        voltage_v: model.fetch("voltage_v"), current_a: model.fetch("current_a"),
        active_hours_per_day: model.fetch("active_hours_per_day"), battery_wh: model.fetch("battery_wh")
      )

      advertising = LightekCognition::Marketing::FoundationsAndStrategy.new.compute_ad_economics(
        spend_usd: money.fetch("monthly_ad_spend"), gross_revenue_usd: money.fetch("monthly_ad_revenue"),
        gross_margin_rate: model.fetch("gross_margin_rate")
      ).slice(:spend_usd, :roas, :net_margin_contribution_usd, :epistemic_status)

      # Compose estimates with decimal money. LMI output is rounded to cents;
      # do not count gross revenue again or count the ad spend twice.
      ad_contribution = BigDecimal(advertising.fetch(:net_margin_contribution_usd).to_s)
      energy_cost = (BigDecimal(energy.fetch(:daily_energy_wh).to_s) * 30 / 1000 *
        model.fetch("electricity_usd_kwh")).round(2, BigDecimal::ROUND_HALF_UP)
      monthly_income = money.fetch("other_monthly_income") + [ad_contribution, 0].max
      monthly_expenses = money.fetch("other_monthly_expenses") + money.fetch("monthly_cloud_cost") +
        energy_cost + [-ad_contribution, 0].max
      finance = LightekCognition::LFI::AnalyticalSuite.new.forecast_cashflow(
        monthly_income: monthly_income, monthly_expenses: monthly_expenses,
        starting_cash: money.fetch("starting_cash"), months: months
      )

      json_values({
        identity_revision: IDENTITY.fetch(:revision),
        status: "calculated_scenario",
        assumptions: "Caller-provided inputs; 30-day energy month; no new hardware purchase or reward settlement included.",
        capacity: capacity,
        energy: energy.merge(monthly_electricity_cost_usd: energy_cost),
        advertising: advertising,
        finance: finance,
        judgment: judgment(capacity, energy, ad_contribution, finance),
        authorization: "read_only",
        verified_revenue: false,
        funds_moved: false,
        production_changes: false
      })
    end

    # Functional judgment from calculated outcomes: the foundation influences
    # the recommendation before expression, and never expands authority.
    def judgment(capacity, energy, ad_contribution, finance)
      recommendations = []
      if finance.fetch(:negative_cash_risk)
        recommendations << { recommendation: "Protect essential expenses and review the cash shortfall before committing additional spending.",
                             value: "stewardship", evidence: "finance.negative_cash_risk" }
      end
      if capacity.fetch(:new_hardware_recommended)
        recommendations << { recommendation: "Measure optimization headroom and verify capacity before choosing a hardware purchase.",
                             value: "accountability", evidence: "capacity.new_hardware_recommended" }
      end
      unless energy.fetch(:battery_sufficient)
        recommendations << { recommendation: "Verify the actual load and battery capability; do not rely on an insufficient modeled reserve.",
                             value: "stewardship", evidence: "energy.battery_sufficient" }
      end
      if ad_contribution.negative?
        recommendations << { recommendation: "Review the offer and campaign economics before increasing ad spending.",
                             value: "stewardship", evidence: "advertising.net_margin_contribution_usd" }
      end
      { recommendations: recommendations, evidence_status: "calculated_assumptions",
        foundational_orientation: IDENTITY.fetch(:foundational_orientation),
        action_authorized: false }
    end

    def decimal!(value, pattern)
      raise ArgumentError, "Use bounded nonnegative decimal strings" unless value.is_a?(String) && pattern.match?(value)
      BigDecimal(value)
    end

    def limit!(input, key, lower, upper)
      raise ArgumentError, "#{key} is outside its supported range" unless input.fetch(key).between?(lower, upper)
    end

    def json_values(value)
      case value
      when BigDecimal then value.to_s("F")
      when Hash then value.transform_values { |item| json_values(item) }
      when Array then value.map { |item| json_values(item) }
      else value
      end
    end
  end
end
