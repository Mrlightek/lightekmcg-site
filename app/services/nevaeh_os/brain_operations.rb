# frozen_string_literal: true

require Rails.root.join("vendor/lightek_cognition/modules/lightek_recursive_self_improvement/lib/lightek/lrsi/engine").to_s
require Rails.root.join("app/services/nevaeh_knowledge/engine").to_s

module NevaehOs
  # Bounded native calculators and existing authorized knowledge services.
  # These are not general-purpose code execution or approval endpoints.
  module BrainOperations
    CATALOG = "nevaeh.brain.catalog"
    GCD = "nevaeh.brain.lti.gcd"
    POWER = "nevaeh.brain.lsi.power"
    AD = "money.brain.lmi.ad_economics"
    CASH = "money.brain.lfi.cashflow"
    EVALUATE = "nevaeh.brain.lrsi.evaluate_gcd"
    KNOWLEDGE = "nevaeh.brain.li.solve"
    COLLECTIVE = "nevaeh.brain.nerd_gang.status"
    CAPABILITIES = ([CATALOG, GCD, POWER, AD, CASH, EVALUATE, KNOWLEDGE, COLLECTIVE] + LtiEngineering::CAPABILITIES).freeze

    module_function

    def call(actor:, site:, capability:, payload:, policy:)
      policy.authorize!(capability.start_with?("money.") ? "money" : nil)
      case capability
      when CATALOG
        fields!(payload, [])
        catalog
      when LtiEngineering::CATALOG
        fields!(payload, [])
        LtiEngineering.catalog
      when LtiEngineering::SUBNET
        LtiEngineering.subnet(payload)
      when LtiEngineering::CAPACITY
        LtiEngineering.capacity(payload)
      when LtiEngineering::HARDWARE
        LtiEngineering.hardware(payload)
      when LtiEngineering::GROWTH
        LtiEngineering.growth_review(actor, payload)
      when LtiEngineering::MAINTENANCE
        LtiEngineering.maintenance_review(actor, payload)
      when GCD
        fields!(payload, %w[a b])
        LightekCognition::LTI::Engine.new.optimize_algorithm_gcd(
          a: integer!(payload["a"], 1, 1_000_000_000), b: integer!(payload["b"], 1, 1_000_000_000))
      when POWER
        fields!(payload, %w[voltage_v current_a active_hours_per_day battery_wh])
        LightekCognition::Scientific::EngineeringDemonstrations.new.compute_power_and_battery(
          voltage_v: decimal!(payload["voltage_v"], 100_000),
          current_a: decimal!(payload["current_a"], 100_000),
          active_hours_per_day: decimal!(payload["active_hours_per_day"], 24),
          battery_wh: decimal!(payload["battery_wh"], 100_000_000))
      when AD
        fields!(payload, %w[spend_usd gross_revenue_usd gross_margin_rate])
        LightekCognition::Marketing::FoundationsAndStrategy.new.compute_ad_economics(
          spend_usd: money!(payload["spend_usd"]), gross_revenue_usd: money!(payload["gross_revenue_usd"]),
          gross_margin_rate: decimal!(payload["gross_margin_rate"], 1)).slice(
            :spend_usd, :roas, :net_margin_contribution_usd, :epistemic_status)
      when CASH
        fields!(payload, %w[monthly_income monthly_expenses starting_cash months])
        LightekCognition::Brain.json_values(LightekCognition::LFI::AnalyticalSuite.new.forecast_cashflow(
          monthly_income: money!(payload["monthly_income"]), monthly_expenses: money!(payload["monthly_expenses"]),
          starting_cash: money!(payload["starting_cash"]), months: integer!(payload["months"], 1, 24)))
      when EVALUATE
        fields!(payload, %w[a b])
        evaluate_gcd(integer!(payload["a"], 1, 10_000), integer!(payload["b"], 1, 10_000))
      when KNOWLEDGE
        fields!(payload, %w[client_key problem])
        raise LightekPwa::Policy::Denied, "Use a direct authenticated session for private LI knowledge" if Current.session&.connect_delegation.present?
        raise ArgumentError, "Use a valid LI client identity" unless NevaehKnowledge::Engine::UUID.match?(payload["client_key"].to_s)
        raise ArgumentError, "Use a numeric knowledge problem" unless payload["problem"].is_a?(Hash) && JSON.generate(payload["problem"]).bytesize <= 3000

        problem = NevaehKnowledge::ClientSession.problem!(payload["problem"])
        result = NevaehKnowledge::ClientSession.solve!(actor: actor, client_key: payload["client_key"], problem: problem)
        { value: LI::Capsule.fmt(result.value), strategy: result.strategy, operations: result.ops,
          capsule_id: result.capsule_id, shared: false }
      when COLLECTIVE
        fields!(payload, [])
        # Existing server identities, not fabricated prototype members or consent.
        { visible_installations: LightekPwa::Policy.remote_installations_for(actor).count,
          owned_li_clients: NevaehKnowledge::Client.where(user_id: actor.id).count,
          mission_dispatch: "not_connected", status: "inventory_only" }
      else
        raise ArgumentError, "Unknown brain capability"
      end
    rescue LI::Error
      raise ArgumentError, "Invalid or unavailable LI knowledge"
    end

    def catalog
      [
        { system: "LTI", capability: LtiEngineering::CATALOG, status: "engineering_contract_registry", task: "Show LTI engineering divisions and capabilities" },
        { system: "LTI", capability: LtiEngineering::SUBNET, status: "native_calculation", task: "Design IPv4 subnet and validate host capacity" },
        { system: "LTI", capability: LtiEngineering::CAPACITY, status: "native_calculation", task: "Model peak utilization under supplied growth and optimization assumptions" },
        { system: "LTI", capability: LtiEngineering::HARDWARE, status: "native_calculation", task: "Compare supplied hardware resources to required resources" },
        { system: "LTI + Gatekeeper", capability: LtiEngineering::MAINTENANCE, status: "authorized_evidence_review", task: "Prepare Lightek fleet maintenance plan (read-only review; no approvals created)" },
        { system: "LTI + Gatekeeper", capability: LtiEngineering::GROWTH, status: "authorized_evidence_review", task: "Assess infrastructure for 5000 new customers (fresh MFA; no unsupported forecast)" },
        { system: "LTI + Gatekeeper", capability: Gatekeeper::CloudProvisioning::CAPABILITY, status: "owner_approval_required", task: "Spin up server NAME on linode region REGION plan PLAN image IMAGE budget NUMBER cents" },
        { system: "LTI + Gatekeeper", capability: Gatekeeper::CloudFleet::CAPABILITY, status: "authorized_fleet_review", task: "Review Lightek cloud fleet (super administrator with fresh MFA)" },
        { system: "LTI + Gatekeeper", capability: Gatekeeper::CloudActions::CAPABILITY, status: "owner_approval_required", task: "Prepare cloud inventory, patch-check, backup-check, deploy-patch, start, stop or restart on node #ID" },
        { system: "LTI + Gatekeeper", capability: Gatekeeper::CloudPlacement::CAPABILITY, status: "authorized_placement_and_recovery_review", task: "Review cloud placement for website #ID or review cloud migration #ID" },
        { system: "LTI", capability: GCD, status: "native_calculation", task: "Calculate greatest common divisor" },
        { system: "LTI + experiential learning", capability: BrainConversation::LEARN, status: "authorized_dispatch", task: "Independently verify a GCD and retain the reasoning receipt (/brain learn)" },
        { system: "LSI", capability: POWER, status: "native_calculation", task: "Model power and battery requirements" },
        { system: "LMI", capability: AD, status: "native_calculation", task: "Model advertising economics (money access required)" },
        { system: "LFI", capability: CASH, status: "native_calculation", task: "Forecast cashflow (money access required)" },
        { system: "LTI + LSI + LMI + LFI", capability: Brain::PLAN, status: "native_calculation", task: "Compose a cross-domain operating scenario" },
        { system: "LRSI", capability: EVALUATE, status: "bounded_evaluation", task: "Measure an algorithm and propose improvements; no version promotion" },
        { system: "LI", capability: KNOWLEDGE, status: "owned_client_required", task: "Solve a typed problem using an existing private knowledge client" },
        { system: "Experiential learning", capability: Brain::EXPERIENCE, status: "authorized_receipt_projection", task: "Recall validated and failed execution receipts" },
        { system: "Nerd Gang", capability: COLLECTIVE, status: "inventory_only", task: "Inspect accessible installation and LI client counts; mission enrollment and dispatch still required" },
        { system: "LCI", capability: nil, status: "not_supplied", task: "No connected implementation" }
      ]
    end

    # Real bounded task evaluation. No invented scores for the other LRSI
    # assessment dimensions; no hq_approved flags, sandbox claims or promotion.
    def evaluate_gcd(a, b)
      engine = LightekCognition::LTI::Engine.new
      baseline = measure_gcd(a, b, engine)
      held_out = [[97, 89], [84, 36], [999, 333], [256, 128]].reject { |pair| pair.sort == [a, b].sort }
        .map { |x, y| measure_gcd(x, y, engine) }
      evidence = [baseline, *held_out]
      verified = evidence.all? { |row| row[:verified] }
      improved = evidence.sum { |row| row[:candidate_steps] } < evidence.sum { |row| row[:baseline_steps] }
      opportunities = if verified && improved
        LightekCognition::LRSI::Engine.new.discover_improvements(
          objective_id: "bounded_gcd_comparison",
          weaknesses: [{ dimension: :computational_efficiency, root_cause: "descending divisor search repeats divisibility checks" }])
      else
        []
      end
      { status: verified ? "evaluated" : "failed_validation", trial: baseline, held_out: held_out,
        objective: "bounded algorithm comparison", iteration_counts_improved: improved,
        improvement_opportunities: opportunities, approved: false, retained: false,
        repository_changed: false, mission_001_completed: false }
    end

    def measure_gcd(a, b, engine)
      steps = 0
      divisor = [a, b].min
      start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      loop do
        steps += 1
        break if (a % divisor).zero? && (b % divisor).zero?
        divisor -= 1
      end
      baseline_ms = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000
      start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      candidate = engine.optimize_algorithm_gcd(a: a, b: b)
      candidate_ms = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000
      { a: a, b: b, gcd: candidate.fetch(:gcd), baseline_steps: steps,
        candidate_steps: candidate.fetch(:euclidean_steps), baseline_ms: baseline_ms.round(4),
        candidate_ms: candidate_ms.round(4), verified: candidate.fetch(:gcd) == divisor && divisor == a.gcd(b) }
    end

    def fields!(payload, expected)
      raise ArgumentError, "Supply exactly: #{expected.join(', ')}" unless payload.is_a?(Hash) && payload.keys.sort == expected.sort
    end

    def integer!(value, minimum, maximum)
      raise ArgumentError, "Use an integer between #{minimum} and #{maximum}" unless value.is_a?(Integer) && value.between?(minimum, maximum)
      value
    end

    def decimal!(value, maximum)
      string = value.to_s
      raise ArgumentError, "Use a bounded nonnegative decimal" unless string.match?(/\A\d{1,9}(?:\.\d{1,4})?\z/)
      number = BigDecimal(string)
      raise ArgumentError, "Value exceeds #{maximum}" if number > maximum
      number
    end

    def money!(value)
      raise ArgumentError, "Use a nonnegative decimal amount, up to two decimal places" unless value.to_s.match?(/\A\d{1,9}(?:\.\d{1,2})?\z/)
      BigDecimal(value.to_s)
    end
  end
end
