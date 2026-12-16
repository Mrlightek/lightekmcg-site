# frozen_string_literal: true

require "digest"
require "json"

module NevaehOs
  class Reasoning
    KIND = "reasoning"
    SOLVE = "nevaeh.reasoning.solve"
    STATUS = "nevaeh.reasoning.status"
    RECEIPT_SCHEMA = "lightek.reasoning.receipt/2"
    WORKER_FIELDS = %w[agent_id documentation_contract documentation_read experience_contract manager_context report_dependencies].freeze
    PAGE_SIZE = 16
    MAX_PAGES = 8
    LOOKUP_SECONDS = 2.0
    REUSABLE = <<~SQL.squish.freeze
      status = 'completed' AND command ->> 'kind' = 'reasoning'
      AND result ->> 'schema' = 'lightek.reasoning.receipt/2'
      AND result ->> 'reuse_state' = 'committed'
      AND result ->> 'success' = 'true'
    SQL
    ID = /\A[1-9][0-9]{0,17}\z/
    RESOURCE_ID = /\A(?:[1-9][0-9]{0,17}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{64})\z/
    SLOT = /\A[a-z][a-z0-9_-]{0,39}\z/
    SLUG = /\A[a-z0-9]+(?:-[a-z0-9]+)*\z/

    def self.command(site:, payload:)
      unless payload.is_a?(Hash) && (payload.keys - %w[request_key objective targets inputs]).empty?
        raise ArgumentError, "Use an objective, targets, inputs and request key"
      end
      targets, inputs = payload.values_at("targets", "inputs")
      definitions = ReasoningOperations::OPERATIONS
      unless targets.is_a?(Array) && (1..definitions.size).cover?(targets.size) &&
        targets.uniq == targets && targets.all? { |name| definitions.key?(name) } && inputs.is_a?(Hash)
        raise ArgumentError, "Choose distinct registered reasoning targets and their inputs"
      end
      allowed = targets.flat_map { |name| definitions.fetch(name).fetch(:inputs) }.uniq
      raise ArgumentError, "Inputs do not match the selected reasoning targets" unless inputs.keys.sort == allowed.sort

      normalized = normalize_inputs(inputs)
      { "kind" => KIND, "site_id" => site.id, "objective" => text!(payload["objective"], 1000),
        "targets" => targets.sort, "inputs" => normalized }
    end

    def self.normalize_inputs(inputs)
      values = inputs.dup
      %w[gcd_a gcd_b].each do |field|
        next unless inputs.key?(field)

        values[field] = BrainOperations.integer!(inputs[field], 1, 1_000_000_000)
      end
      id_fields = ReasoningOperations::SAVED_READS.values.map { |operation| operation.fetch(:inputs).first } + %w[design_id]
      id_fields.each do |field|
        next unless inputs.key?(field)

        value = inputs[field]
        unless (value.is_a?(String) || value.is_a?(Integer)) && ID.match?(value.to_s)
          raise ArgumentError, "Use a positive #{field}"
        end
        values[field] = value.to_i
      end
      values["resource_id"] = resource_id!(inputs["resource_id"]) if inputs.key?("resource_id")
      if inputs.key?("parts")
        parts = inputs["parts"]
        unless parts.is_a?(Hash) && (1..12).cover?(parts.size) && parts.keys.all? { |key| key.is_a?(String) && SLOT.match?(key) }
          raise ArgumentError, "Choose 1 to 12 named Studio components"
        end
        values["parts"] = parts.transform_values { |value| resource_id!(value) }
        values["assembly_name"] = text!(inputs["assembly_name"], 160)
      end
      if inputs.key?("page_title")
        values["page_title"] = text!(inputs["page_title"], 160)
      end
      if inputs.key?("page_slug")
        slug = inputs["page_slug"]
        unless slug.is_a?(String) && slug.length <= 160 && SLUG.match?(slug)
          raise ArgumentError, "Use an explicit lowercase draft page slug"
        end
      end
      if inputs.key?("source_digest") && !(inputs["source_digest"].is_a?(String) && inputs["source_digest"].match?(/\A[0-9a-f]{64}\z/))
        raise ArgumentError, "Use a verified source digest"
      end
      if inputs.key?("business_evidence")
        evidence = inputs.fetch("business_evidence")
        unless evidence.is_a?(Hash) && evidence.keys.sort == %w[marketing_publication_status sales_lead_status] &&
          evidence.values.all? { |row| row.is_a?(Hash) } && evidence.to_json.bytesize <= 3000
          raise ArgumentError, "Use the verified business snapshots"
        end
      end
      values
    end

    def self.resource_id!(value)
      unless (value.is_a?(String) || value.is_a?(Integer)) && RESOURCE_ID.match?(value.to_s)
        raise ArgumentError, "Use a valid Studio resource ID, UUID or still digest"
      end
      value.to_s
    end

    def self.text!(value, max)
      unless value.is_a?(String) && value.strip.length.between?(1, max) && !value.match?(/[\x00-\x1f\x7f]/)
        raise ArgumentError, "Use plain text of 1–#{max} characters"
      end
      value.strip
    end

    def self.authorize!(actor, command)
      raise ArgumentError, "Invalid reasoning site" unless ID.match?(command["site_id"].to_s)
      site = DymondSite::Site.find(command.fetch("site_id"))
      normalized = self.command(site: site, payload: command.slice("objective", "targets", "inputs"))
      worker = command.key?("agent_id") && Agents.authorize!(command, actor)
      if worker && worker.system_key != "nevaeh"
        raise ArgumentError, "Only the core Nevaeh coordinator can run reasoning goals"
      end
      raise ArgumentError, "Reasoning action contains unsupported fields" unless (worker ? command.except(*WORKER_FIELDS) : command) == normalized
      if objective_targets?(normalized.fetch("targets")) && !worker
        raise ArgumentError, "Run this objective from a reviewed Workforce goal"
      end

      ReasoningOperations.new(actor: actor, site: site, targets: normalized.fetch("targets"), inputs: normalized.fetch("inputs")).authorize!
      site
    end

    def self.objective_targets?(targets)
      targets.any? { |target| ObjectiveOperations::OPERATIONS.key?(target) }
    end

    # The worker writes the validated receipt and domain records in the same
    # transaction. Only its outermost commit can promote a receipt for reuse.
    def self.promote_after_commit(action, result)
      return unless result["schema"] == RECEIPT_SCHEMA && result["reuse_state"] == "pending_commit"

      ActiveRecord.after_all_transactions_commit do
        # Rails ignores non-joinable outer transactions when scheduling this
        # callback. Do not activate inside one even if a savepoint committed.
        next if NevaehOsAction.connection_pool.with_connection(&:transaction_open?)

        changed = NevaehOsAction.where(id: action.id, user_id: action.user_id, status: "completed")
          .where("result ->> 'schema' = ? AND result ->> 'reuse_state' = 'pending_commit' AND result ->> 'success' = 'true'", RECEIPT_SCHEMA)
          .update_all(%q{result = jsonb_set(result, '{reuse_state}', '"committed"')})
        result["reuse_state"] = "committed" if changed == 1
      rescue ActiveRecord::ActiveRecordError => error
        # The original write already committed. The pending receipt stays out
        # of retrieval and the worker can retry promotion on a redelivery.
        Rails.logger.error("Reasoning receipt #{action.id} promotion failed: #{error.class.name}")
      end
    end

    def initialize(action:, actor:)
      @action, @actor = action, actor
      @command = action.command
      @target_names = @command.fetch("targets")
      @inputs = @command.fetch("inputs")
      @validation_ms = 0.0
      @lookup_ms = 0.0
    end

    # The OS worker holds the action lock and commits the result with the domain changes.
    def call
      started = clock
      require Rails.root.join("vendor/nevaeh_reasoning/lib/nevaeh").to_s
      site = self.class.authorize!(@actor, @command)
      if self.class.objective_targets?(@target_names)
        run = NevaehAgentRun.find_by!(actor: @actor, nevaeh_os_action_id: @action.id)
        step = NevaehGoalStep.find_by!(nevaeh_agent_run_id: run.id)
        unless step.nevaeh_goal.user_id == @actor.id && step.nevaeh_goal.status.in?(%w[running paused]) && run.snapshot == @command
          raise ArgumentError, "This action is not part of an approved goal execution"
        end
      end
      @ops = ReasoningOperations.new(actor: @actor, site: site, targets: @target_names, inputs: @inputs, action: @action)
      @actor.with_lock do
        @ops.authorize!
        @dependencies = @ops.dependencies
        @contract = contract_for(@target_names)
        scope = validated_receipts
        exact_scope = scope.where("md5((command -> 'inputs')::text) = md5((?::jsonb)::text)", @inputs.to_json)
          .where("command -> 'inputs' = ?::jsonb", @inputs.to_json)
        reusable = verification = nil
        exact = first_applicable(exact_scope) do |candidate|
          reusable ||= candidate
          verification = boundary.external_validate(execution: { final_state: candidate.result.fetch("outcome") })
          verified?(verification)
        end
        if exact
          trace_retrieval(exact)
          return receipt(started, "validated_outcome", exact, exact.result.fetch("procedure"), exact.result.fetch("outcome"), verification)
        end
        reusable ||= first_applicable(scope)

        composition = compose_procedure unless reusable
        execute_and_verify(started, reusable, composition)
      end
    end

    private

    def contract_for(targets)
      Digest::SHA256.hexdigest(JSON.generate([ ReasoningOperations::VERSION, @dependencies.slice(*targets) ]))
    end

    def compose_procedure
      return if @target_names.one?

      sources = {}
      deadline = clock + LOOKUP_SECONDS
      plan = @target_names.map do |target|
        targets = [ target ]
        source = first_applicable(validated_receipts(targets, contract_for(targets)), targets: targets, deadline: deadline)
        return unless source

        sources[target] = source.id
        source.result.fetch("procedure").first
      end
      return unless @ops.valid_plan?(plan)

      { plan: plan, sources: sources }
    end

    def validated_receipts(targets = @target_names, contract = @contract)
      NevaehOsAction.where(user: @actor).where(REUSABLE)
        .where("command ->> 'site_id' = ? AND command -> 'targets' = ?::jsonb", @command.fetch("site_id").to_s, targets.to_json)
        .where("result ->> 'contract' = ?", contract)
        .order(id: :desc)
    end

    def first_applicable(scope, targets: @target_names, deadline: clock + LOOKUP_SECONDS)
      cursor = nil
      MAX_PAGES.times do
        break if clock >= deadline

        batch = cursor ? scope.where("id < ?", cursor) : scope
        started = clock
        rows = batch.limit(PAGE_SIZE).to_a
        @lookup_ms += elapsed(started)
        rows.each do |row|
          return nil if clock >= deadline
          next unless applicable?(row, targets)
          return row unless block_given?
          return row if yield(row)
        end
        break if rows.length < PAGE_SIZE

        cursor = rows.last.id
      end
      nil
    end

    def applicable?(row, targets)
      result = row.result
      @ops.valid_plan?(result["procedure"], targets: targets) &&
        complete?(result["outcome"], targets) && complete?(result["evidence"], targets)
    end

    def complete?(payload, targets = @target_names)
      payload.is_a?(Hash) && payload.keys.sort == targets &&
        payload.values.all? { |item| item.is_a?(Hash) && item.present? }
    end

    def verified?(verification)
      verification[:externally_validated] == true && verification[:valid] == true && complete?(verification[:evidence])
    end

    def execute_and_verify(started, reusable, composition)
      mode = if reusable
        "validated_procedure"
      elsif composition
        "composed_procedure"
      else
        "reasoned"
      end
      output = {}
      verification = { valid: false, reason: "no_verified_outcome" }
      procedure, execution = nil, nil
      NevaehOsAction.transaction(requires_new: true) do
        registry = @ops.registry
        if reusable || composition
          procedure = reusable ? reusable.result.fetch("procedure") : composition.fetch(:plan)
          trace = LightekReasoning::ReasoningTrace.new(problem_id: @action.id)
          execution = registry.execute_plan(steps: procedure, initial_state: @inputs, trace: trace)
          output = execution.fetch(:final_state).slice(*@target_names)
          verification = boundary.external_validate(execution: execution)
          export(trace, mode, verification, execution: execution)
        else
          reasoner = LightekReasoning::Engine.new(boundary: boundary, execution_registry: registry)
          solver_started = clock
          result = reasoner.solve_structured_problem(
            problem_id: @action.id.to_s, objective: @command.fetch("objective"),
            knowns: @inputs, unknowns: @target_names, knowledge_queries: @target_names
          )
          @solver_ms = elapsed(solver_started)
          execution = result.fetch(:execution)
          procedure = result.dig(:planning, :operation_plan).map(&:stringify_keys)
          verification = result.fetch(:external_validation)
          output = execution.fetch(:final_state).slice(*@target_names)
          if result.dig(:verification, :checks_failed).present?
            verification = { valid: false, reason: "engine_checks_failed" }
          end
        end

        unless execution[:all_steps_succeeded] == true && @ops.valid_plan?(procedure) && complete?(output) && verified?(verification)
          verification = { valid: false, reason: verification[:reason] || "plan_or_execution_rejected" }
          raise ActiveRecord::Rollback
        end
      end
      @execution_ms = execution&.fetch(:elapsed_ms, 0) || 0
      receipt(started, mode, reusable, procedure, output, verification, sources: composition&.fetch(:sources))
    end

    def boundary
      @boundary ||= LightekReasoning::ExternalBoundary.new(
        knowledge_provider: method(:knowledge),
        validator_hook: method(:verify),
        trace_sink: method(:capture_trace)
      )
    end

    def knowledge(keys)
      facts = keys.uniq.filter_map do |target|
        data = @dependencies[target.to_s]
        next unless data

        { statement: "The installed capability #{data.fetch('capability')} supplies #{target}.",
          evidence: [ "nevaeh_capability:#{data.fetch('registry_id')}" ] }
      end
      { facts: facts, rules: [], source: "lightek_capability_registry" }
    end

    def verify(payload)
      started = clock
      state = payload.dig(:execution, :final_state) || {}
      @ops.validate(state.slice(*@target_names))
    ensure
      @validation_ms += elapsed(started)
    end

    def export(trace, mode, verification, execution: nil)
      boundary.export_packet(problem_id: @action.id, ledger: LightekReasoning::Epistemic::Ledger.new,
        trace: trace, outputs: { status: verification[:valid] ? :externally_verified : :failed,
                                 planning: { source: mode }, execution: execution, verification: { valid: verification[:valid] } })
    end

    def trace_retrieval(previous)
      trace = LightekReasoning::ReasoningTrace.new(problem_id: @action.id)
      trace.record(algorithm: "validated_receipt_reuse", inputs: { receipt_id: previous.id })
      export(trace, "validated_outcome", { valid: true })
    end

    def capture_trace(packet)
      trace = packet.fetch(:trace)
      @trace = { "schema" => packet.fetch(:schema_version), "engine_status" => packet.fetch(:outcome_status).to_s,
                 "steps" => trace.fetch(:steps).map { |step| step.fetch(:algorithm) },
                 "operations" => Array(packet.dig(:lifecycle, :execution, :steps)).map do |step|
                   { "capability" => step[:op], "status" => step[:status].to_s }
                 end,
                 "epistemic_summary" => packet.fetch(:epistemic_summary).stringify_keys }
    end

    def receipt(started, mode, previous, procedure, outcome, verification, sources: nil)
      valid = verified?(verification)
      disposition = if !valid
        "rolled_back"
      elsif mode == "validated_outcome"
        "live_recheck"
      else
        "validated_execution"
      end
      {
        "schema" => RECEIPT_SCHEMA, "success" => valid, "mode" => mode, "contract" => @contract,
        "reuse_state" => valid ? "pending_commit" : "ineligible",
        "reused_receipt_id" => previous&.id, "procedure_sources" => sources, "procedure" => valid ? procedure : nil, "dependencies" => @dependencies,
        "outcome" => valid ? outcome : {}, "evidence" => valid ? verification.fetch(:evidence) : {},
        "error" => valid ? nil : "Reasoning outcome was not validated (#{verification[:reason]})",
        "trace" => (@trace || {}).merge("disposition" => disposition), "metrics" => {
          "retrieval_ms" => @lookup_ms.round(3), "solver_ms" => @solver_ms || 0, "execution_ms" => @execution_ms || 0,
          "validation_ms" => @validation_ms.round(3), "total_ms" => elapsed(started)
        }
      }
    end

    def clock = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    def elapsed(started) = ((clock - started) * 1000).round(3)
  end
end
