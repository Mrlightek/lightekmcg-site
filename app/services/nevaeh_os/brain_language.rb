# frozen_string_literal: true

require "bigdecimal"

module NevaehOs
  # The native brain's read-only conversational vocabulary. A goal selects an
  # installed calculation contract; typed measurements remain caller assumptions.
  # No model, command execution, database lookup or permission inference here.
  module BrainLanguage
    NUMBER = '(?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,4})?'
    END_VALUE = '(?=\s*(?:\z|[:;!?\n]|,(?!\d)|\.(?!\d)|and\b))'
    SEPARATOR = '\s*(?:(?:is|are|of|at)\s+|[:=]\s*)?'
    REQUEST = /\A(?:(?:please|can you|could you|would you)\s+)*(?:calculate|forecast|project|estimate|model|analyze|assess|evaluate|prepare|what (?:is|will|would))\b/i
    TOPICS = {
      capacity: /\b(?:infrastructure (?:utilization|capacity)|server (?:utilization|capacity)|hardware (?:capacity|requirements)|cpu utilization|memory utilization)\b/i,
      energy: /\b(?:power (?:draw|consumption|requirements)|energy (?:use|consumption|requirements|costs?)|battery (?:capacity|requirements|sufficiency)|electricity (?:costs?|requirements))\b/i,
      ads: /\b(?:advertising (?:economics|performance|profitability|returns?|spend)|ad (?:economics|performance|profitability|returns?|spend)|roas|return on ad spend)\b/i,
      cash: /\b(?:cash[ -]?flow|cash (?:balance|forecast)|ending cash|projected cash|operating expenses)\b/i
    }.freeze
    PLAN_GOAL = /\b(?:operating (?:plan|scenario)|business (?:operating scenario|forecast)|cross[- ](?:domain|intelligence) (?:plan|scenario))\b/i

    # Units are deliberately explicit for physical quantities and percentages.
    # USD is the existing native engine's currency; no currency conversion.
    SPECS = {
      "starting_cash" => [ "starting cash|initial cash|opening cash", :money, "starting cash (USD)" ],
      "monthly_income" => [ "monthly income", :money, "monthly income (USD)" ],
      "monthly_expenses" => [ "monthly expenses", :money, "monthly expenses (USD)" ],
      "other_monthly_income" => [ "other monthly income|monthly non-ad income", :money, "other monthly income (USD)" ],
      "other_monthly_expenses" => [ "other monthly expenses|monthly non-ad expenses", :money, "other monthly expenses (USD, excluding cloud and electricity)" ],
      "monthly_ad_spend" => [ "monthly (?:ad|advertising) spend", :money, "monthly ad spend (USD)" ],
      "monthly_ad_revenue" => [ "monthly (?:gross )?(?:ad|advertising) revenue", :money, "monthly gross ad revenue (USD)" ],
      "monthly_cloud_cost" => [ "monthly cloud cost", :money, "monthly cloud cost (USD)" ],
      "cpu_utilization" => [ "cpu utilization", :fraction, "CPU utilization (%)" ],
      "memory_utilization" => [ "memory utilization|ram utilization", :fraction, "memory utilization (%)" ],
      "growth_factor" => [ "(?:projected )?growth factor", :factor, "growth factor (e.g. 1.5x)" ],
      "optimization_headroom_pct" => [ "optimization headroom", :percentage, "optimization headroom (%)" ],
      "voltage_v" => [ "voltage", :voltage, "voltage (V)" ],
      "current_a" => [ "current(?: draw)?", :current, "current draw (A)" ],
      "active_hours_per_day" => [ "active (?:time|hours)|runtime|operating time", :hours, "active time (hours per day)" ],
      "battery_wh" => [ "battery capacity", :battery, "battery capacity (Wh)" ],
      "electricity_usd_kwh" => [ "electricity (?:price|rate|cost)", :electricity, "electricity rate (USD per kWh)" ],
      "gross_margin_rate" => [ "gross margin(?: rate)?", :fraction, "gross margin (%)" ],
      "spend_usd" => [ "(?:(?:monthly )?(?:ad|advertising) )?spend", :money, "ad spend (USD)" ],
      "gross_revenue_usd" => [ "(?:gross )?(?:ad|advertising) revenue|gross revenue", :money, "gross ad revenue (USD)" ],
      "months" => [ "forecast period|time horizon|over|for|next", :months, "forecast period (whole months)" ]
    }.freeze
    FIELDS = {
      Brain::PLAN => LightekCognition::Brain::FIELDS,
      BrainOperations::POWER => %w[voltage_v current_a active_hours_per_day battery_wh],
      BrainOperations::AD => %w[spend_usd gross_revenue_usd gross_margin_rate],
      BrainOperations::CASH => %w[monthly_income monthly_expenses starting_cash months]
    }.freeze
    SYSTEMS = {
      Brain::PLAN => %w[LTI LSI LMI LFI],
      BrainOperations::POWER => %w[LSI],
      BrainOperations::AD => %w[LMI],
      BrainOperations::CASH => %w[LFI]
    }.freeze
    SUFFIXES = {
      money: '(?:\s*(?:USD|dollars?))?(?:\s+per month)?',
      electricity: '\s*(?:USD\s*)?(?:/|per)\s*kWh',
      fraction: '\s*(?:%|percent)',
      percentage: '\s*(?:%|percent)',
      factor: '(?:\s*(?:x|times))?',
      voltage: '\s*(?:V|volts?)',
      current: '\s*(?:A|amps?|amperes?)',
      hours: '\s*(?:h|hours?)\s*(?:/day|per day|daily)',
      battery: '\s*(?:Wh|watt[- ]hours?)',
      months: '\s+months?'
    }.freeze

    module_function

    def recognize(prompt)
      return unless REQUEST.match?(prompt)

      topics = TOPICS.keys.select { |topic| TOPICS.fetch(topic).match?(prompt) }
      capability = if PLAN_GOAL.match?(prompt) || topics.size >= 2
        Brain::PLAN
      elsif topics == [ :energy ]
        BrainOperations::POWER
      elsif topics == [ :ads ]
        BrainOperations::AD
      elsif topics == [ :cash ] && prompt.match?(/\b(?:cash[ -]?flow|cash (?:balance|forecast)|ending cash|projected cash)\b/i)
        BrainOperations::CASH
      end
      return unless capability

      # A calculation is not consent to an embedded operational action. This
      # route has no write capability even when the prompt contains one.
      payload = FIELDS.fetch(capability).to_h { |field| [ field, extract(prompt, field) ] }.compact
      [ capability, payload, true ]
    end

    def extract(prompt, field)
      label, kind, description = SPECS.fetch(field)
      prefix = %i[money electricity].include?(kind) ? '(?:\$\s*|USD\s+)?' : ""
      pattern = Regexp.new("\\b(?:#{label})#{SEPARATOR}#{prefix}(#{NUMBER})#{SUFFIXES.fetch(kind)}#{END_VALUE}",
        Regexp::IGNORECASE, timeout: 0.025)
      values = prompt.scan(pattern).flatten.map do |raw|
        value = raw.delete(",")
        if kind == :fraction
          (BigDecimal(value) / 100).to_s("F")
        elsif kind == :months
          raise ArgumentError, "Use whole months" unless value.match?(/\A\d+\z/)
          value.to_i
        else
          value
        end
      end.uniq
      raise ArgumentError, "Conflicting values for #{description}; specify one value." if values.size > 1

      values.first
    end

    def missing(capability, payload)
      FIELDS.fetch(capability).reject { |field| payload.key?(field) }
    end

    def clarification(capability, payload)
      fields = missing(capability, payload)
      {
        systems: SYSTEMS.fetch(capability),
        accepted_inputs: payload,
        missing_inputs: fields.map { |field| { field: field, label: SPECS.fetch(field).last } },
        input_provenance: "caller_supplied_assumptions",
        live_data_connected: false,
        action_authorized: false
      }
    end
  end
end
