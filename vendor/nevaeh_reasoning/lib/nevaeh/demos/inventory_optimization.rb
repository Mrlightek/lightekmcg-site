# frozen_string_literal: true

require_relative "../../nevaeh"

module LightekReasoning
  module Demos
    # Demonstrates inventory optimization using Wilson EOQ, safety stock,
    # and reorder point formulas grounded in executable first principles.
    class InventoryOptimization
      def initialize(engine = LightekReasoning::Engine.new)
        @engine = engine
      end

      def optimize(sku_spec:)
        sku_id = sku_spec[:sku_id] || "sku_item"
        trace = @engine.new_trace(sku_id)
        ledger = @engine.new_ledger

        annual_demand = (sku_spec[:annual_demand] || 1200.0).to_f
        order_cost = (sku_spec[:order_cost] || 50.0).to_f
        holding_cost_per_unit_year = (sku_spec[:holding_cost] || 5.0).to_f
        lead_time_days = (sku_spec[:lead_time_days] || 7.0).to_f
        daily_demand_std = (sku_spec[:daily_demand_std] || 2.0).to_f
        service_z = (sku_spec[:service_z] || 1.65).to_f

        ledger.add(
          Epistemic::Claim.new(
            id: "sku_params",
            statement: "D=#{annual_demand}, S=#{order_cost}, H=#{holding_cost_per_unit_year}, L=#{lead_time_days}d",
            status: :fact,
            validation_state: :verified,
            evidence: ["erp_sku_parameters"]
          )
        )
        ledger.add(
          Epistemic::Claim.new(
            id: "stationary_demand_assumption",
            statement: "Stationary demand rate and deterministic lead time L=#{lead_time_days}d",
            status: :assumption,
            validation_state: :assumed_unverified,
            assumptions: ["constant_holding_rate", "stationary_demand"]
          )
        )

        fp = @engine.first_principles.reason(
          problem_spec: {
            domain_tags: %w[inventory cost holding order eoq],
            variables: {
              "demand" => annual_demand,
              "order_cost" => order_cost,
              "holding_cost" => holding_cost_per_unit_year
            },
            facts: ["annual_demand=#{annual_demand}", "order_cost=#{order_cost}", "holding_cost=#{holding_cost_per_unit_year}"],
            assumptions: ["constant_holding_rate", "lead_time_days=#{lead_time_days}"]
          },
          trace: trace
        )

        unless fp[:invariants_hold]
          ledger.add(
            Epistemic::Claim.new(
              id: "invalid_eoq_inputs",
              statement: "EOQ parameters violated domain constraints",
              status: :conclusion,
              validation_state: :failed,
              checks_failed: fp[:invariant_checks].reject { |c| c[:passed] }.map { |c| c[:name] }
            )
          )
          return {
            sku_id: sku_id,
            status: :infeasible_constraints,
            verification_status: fp[:verification_status],
            ledger: ledger.to_h,
            trace: trace.to_h
          }
        end

        eoq = fp[:executed_principles].first[:computed_outputs][:optimal_quantity]
        safety_stock = service_z * daily_demand_std * Math.sqrt([lead_time_days, 0.0].max)
        daily_demand = annual_demand / 365.0
        reorder_point = (daily_demand * lead_time_days) + safety_stock

        passed_names = fp[:invariant_checks].select { |c| c[:passed] }.map { |c| c[:name] }
        ledger.add(
          Epistemic::Claim.new(
            id: "eoq_policy",
            statement: "EOQ=#{eoq.round(2)}, SafetyStock=#{safety_stock.round(2)}, ROP=#{reorder_point.round(2)}",
            status: :conclusion,
            validation_state: :verified,
            evidence: ["marginal_tradeoff_and_convexity", "safety_stock_formula"],
            assumptions: ["constant_holding_rate", "lead_time_days=#{lead_time_days}"],
            checks_passed: passed_names
          )
        )

        {
          sku_id: sku_id,
          status: :solved,
          eoq: eoq.round(4),
          safety_stock: safety_stock.round(4),
          reorder_point: reorder_point.round(4),
          verification_status: fp[:verification_status],
          ledger: ledger.to_h,
          trace: trace.to_h
        }
      end
    end
  end
end
