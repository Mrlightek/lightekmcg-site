# frozen_string_literal: true

require Rails.root.join("vendor/lfi_participation/lib/nevaeh/lfi/economic_participation").to_s

module NevaehOs
  module ParticipationGoal
    CAPABILITY = "money.participation.goal"
    AMOUNTS = %w[current_progress target_objective avg_reward_per_unit].freeze
    COUNTS = %w[max_units_per_period periods_remaining].freeze
    DECIMAL = /\A\d{1,10}(?:\.\d{1,2})?\z/
    COUNT = /\A\d{1,6}\z/

    module_function

    def call(payload)
      categories = payload.fetch("opt_out_categories", [])
      unless payload.keys.difference(AMOUNTS + COUNTS + %w[opt_out_categories]).empty? &&
          AMOUNTS.all? { |key| payload[key].is_a?(String) && DECIMAL.match?(payload[key]) } &&
          COUNTS.all? { |key| [ Integer, String ].any? { |type| payload[key].is_a?(type) } && COUNT.match?(payload[key].to_s) } &&
          categories.is_a?(Array) && categories.size <= 12 && categories.all? { |v| v.is_a?(String) && v.match?(/\A[a-z0-9_-]{1,40}\z/) }
        raise ArgumentError, "Use nonnegative USD decimal strings, whole-number limits and optional category codes"
      end

      projection = ::Nevaeh::LFI::EconomicParticipationIntelligence.new.calculate_objective_participation_gap(**payload.symbolize_keys)
      projection.transform_values { |value| value.is_a?(BigDecimal) ? value.to_s("F") : value }
        .merge(projected: true, funded_reward: false)
    end
  end
end
