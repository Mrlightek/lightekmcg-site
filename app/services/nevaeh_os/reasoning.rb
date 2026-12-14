# frozen_string_literal: true

require "digest"
require "json"

module NevaehOs
  class Reasoning
    KIND = "reasoning"
    SOLVE = "nevaeh.reasoning.solve"
    STATUS = "nevaeh.reasoning.status"
    RECEIPT_SCHEMA = "lightek.reasoning.receipt/1"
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
        slug = inputs["page_slug"]
        unless slug.is_a?(String) && slug.length <= 160 && SLUG.match?(slug)
          raise ArgumentError, "Use an explicit lowercase draft page slug"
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
      raise ArgumentError, "Reasoning action contains unsupported fields" unless command == normalized

      ReasoningOperations.new(actor: actor, site: site, targets: normalized.fetch("targets"), inputs: normalized.fetch("inputs")).authorize!
      site
    end

    def initialize(action:, actor:)
      @action, @actor = action, actor
      @command = action.command
      @target_names = @command.fetch("targets")
      @inputs = @command.fetch("inputs")
      @validation_ms = 0.0
    end

    # The OS worker holds the action lock and commits the result with the domain changes.
    def call
      started = clock
      require Rails.root.join("vendor/nevaeh_reasoning/lib/nevaeh").to_s
      site = self.class.authorize!(@actor, @command)
      @ops = ReasoningOperations.new(actor: @actor, site: site, targets: @target_names, inputs: @inputs, action: @action)
      @actor.with_lock do
        @ops.authorize!
        @dependencies = @ops.dependencies
        @contract = Digest::SHA256.hexdigest(JSON.generate([ReasoningOperations::VERSION, @dependencies]))
        lookup_started = clock
        scope = validated_receipts
        exact = first_applicable(scope.where("command -> 'inputs' = ?::jsonb", @inputs.to_json))
        reusable = exact || first_applicable(scope)
        @lookup_ms = elapsed(lookup_started)
        if exact
          previous = exact.result.fetch("outcome")
          verification = boundary.external_validate(execution: { final_state: previous })
          if verification[:valid]
            trace_retrieval(exact)
            return receipt(started, "validated_outcome", exact, exact.result.fetch("procedure"), previous, verification)
          end
        end

        execute_and_verify(started, reusable)
      end
    end

    private

    def validated_receipts
      NevaehOsAction.where(user: @actor, status: "completed")
        .where("command @> ?", @command.slice("kind", "site_id", "targets").to_json)
        .where("result ->> 'contract' = ? AND result ->> 'success' = 'true'", @contract)
        .order(id: :desc)
    end

    def first_applicable(scope)
      scope.limit(10).find do |row|
          row.result["schema"] == RECEIPT_SCHEMA && row.command["targets"] == @target_names &&
            @ops.valid_plan?(row.result["procedure"]) && row.result["outcome"].is_a?(Hash)
        end
    end

    def execute_and_verify(started, reusable)
      mode = reusable ? "validated_procedure" : "reasoned"
      output = {}
      verification = { valid: false, reason: "no_verified_outcome" }
      procedure, execution = nil, nil
      NevaehOsAction.transaction(requires_new: true) do
        registry = @ops.registry
        if reusable
          procedure = reusable.result.fetch("procedure")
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

        unless execution[:all_steps_succeeded] && @ops.valid_plan?(procedure) && verification[:valid]
          verification = { valid: false, reason: verification[:reason] || "plan_or_execution_rejected" }
          raise ActiveRecord::Rollback
        end
      end
      @execution_ms = execution&.fetch(:elapsed_ms, 0) || 0
      receipt(started, mode, reusable, procedure, output, verification)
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
          evidence: ["nevaeh_capability:#{data.fetch('registry_id')}"] }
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

    def receipt(started, mode, previous, procedure, outcome, verification)
      valid = verification[:valid] == true
      {
        "schema" => RECEIPT_SCHEMA, "success" => valid, "mode" => mode, "contract" => @contract,
        "reused_receipt_id" => previous&.id, "procedure" => procedure, "dependencies" => @dependencies,
        "outcome" => valid ? outcome : {}, "evidence" => valid ? verification.fetch(:evidence) : {},
        "error" => valid ? nil : "Reasoning outcome was not validated (#{verification[:reason]})",
        "trace" => @trace, "metrics" => {
          "retrieval_ms" => @lookup_ms, "solver_ms" => @solver_ms || 0, "execution_ms" => @execution_ms || 0,
          "validation_ms" => @validation_ms.round(3), "total_ms" => elapsed(started)
        }
      }
    end

    def clock = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    def elapsed(started) = ((clock - started) * 1000).round(3)
  end
end
