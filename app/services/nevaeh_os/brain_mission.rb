# frozen_string_literal: true

require "digest"

module NevaehOs
  # First bounded repository experiment. The source target and transformation
  # are reviewed code, not prompt-controlled paths or arbitrary evaluation.
  # AI Coder owns the durable artifacts and isolated execution receipt.
  module BrainMission
    SOURCE = "app/services/nevaeh_os/brain_language.rb"
    CHECK = "mission_001_check.rb"
    PREPARE = /\A(?:nevaeh,\s*)?(?:prepare|start) LTI Mission 001 (?:experiment|candidate)[.!?]?\z/i
    REVIEW = /\A(?:nevaeh,\s*)?review LTI Mission 001 experiment\s+#?([1-9]\d{0,17})[.!?]?\z/i
    ANCHOR = "      label, kind, description = SPECS.fetch(field)\n"
    INSERT = <<~'RUBY'.freeze
      if kind == :battery
        kwh = Regexp.new("\\b(?:#{label})#{SEPARATOR}(#{NUMBER})\\s*(?:kWh|kilowatt[- ]hours?)#{END_VALUE}",
          Regexp::IGNORECASE, timeout: 0.025)
        prompt = prompt.gsub(kwh) do
          watts = BigDecimal(Regexp.last_match(1).delete(",")) * 1000
          "battery capacity #{watts.to_s('F').sub(/\.0+\z/, '')} Wh"
        end
      end
    RUBY

    module_function

    def authorize!(actor, site, agent)
      raise LightekPwa::Policy::Denied, "A super administrator must authorize repository experiments." unless actor.reload.role == "super_admin"
      BrainEvidence.authorize!(actor, site)
      Agents.authorize!({ "kind" => "capability", "intent" => BrainOperations::EVALUATE, "agent_id" => agent.id }, actor) if agent
    end

    def prepare(actor:, site:, agent:, request_key:, mode:)
      authorize!(actor, site, agent)
      unless %w[converse operate 0 1].include?(mode.to_s)
        return { status: "planned", text: "Switch to Converse or Operate to save a review-only experiment." }
      end
      BrainScenario.key!(request_key)
      actor.with_lock do
        previous = CodingMessage.joins(:coding_session).where(coding_sessions: { user_id: actor.id }, role: "assistant")
          .where("coding_messages.metadata ->> 'mission_request_key' = ?", request_key).first
        if previous
          raise ArgumentError, "This experiment belongs to a different website." unless previous.metadata["mission_site_id"] == site.id
          return summary(previous)
        end

        original = File.read(Rails.root.join(SOURCE))
        candidate = candidate_for(original)
        check = harness(original, candidate)
        session = actor.coding_sessions.create!(title: "LTI Mission 001 — battery unit compatibility", language_stack: [ "ruby" ])
        session.coding_messages.create!(role: "user", content: "Prepare a review-only improvement of the native battery-unit parser.")
        message = session.coding_messages.create!(role: "assistant",
          content: "Repository candidate: accept explicitly labeled kWh and kilowatt-hours as Wh, while retaining existing Wh parsing and rejecting incompatible units. Run mission_001_check.rb in the isolated sandbox. The candidate source file is not a standalone executable and has not been applied.",
          code_artifacts: [
            { "filename" => SOURCE, "language" => "ruby", "code" => candidate },
            { "filename" => CHECK, "language" => "ruby", "code" => check }
          ],
          metadata: { "mission" => "LTI-001-unit-compatibility", "mission_request_key" => request_key, "mission_site_id" => site.id,
            "baseline_sha256" => sha(original), "candidate_sha256" => sha(candidate), "check_sha256" => sha(check),
            "approved" => false, "repository_changed" => false })
        summary(message)
      end
    end

    def candidate_for(source)
      unless source.scan(ANCHOR).size == 1 && !source.include?("kilowatt[- ]hours?")
        raise ArgumentError, "The repository target changed; this reviewed transformation needs a fresh inspection."
      end
      source.sub(ANCHOR) { ANCHOR + INSERT.lines.map { |line| "      " + line }.join }
    end

    def sha(source)
      Digest::SHA256.hexdigest(source)
    end

    def isolated_source(namespace, source)
      # Contract names only; no substitute implementations of the parser.
      declarations = <<~RUBY
        module LightekCognition
          module Brain
            FIELDS = #{LightekCognition::Brain::FIELDS.inspect}.freeze
          end
        end
        module NevaehOs
          module Brain
            PLAN = #{Brain::PLAN.inspect}
          end
          module BrainOperations
            POWER = #{BrainOperations::POWER.inspect}
            AD = #{BrainOperations::AD.inspect}
            CASH = #{BrainOperations::CASH.inspect}
          end
        end
      RUBY
      "module #{namespace}\n#{declarations}\n#{source}\nend\n"
    end

    def harness(original, candidate)
      baseline = isolated_source("Baseline", original)
      proposed = isolated_source("Candidate", candidate)
      checks = <<~'RUBY'
        require "json"
        before = Baseline::NevaehOs::BrainLanguage
        after = Candidate::NevaehOs::BrainLanguage
        baseline_rejected = before.extract("battery capacity 1 kWh.", "battery_wh").nil?
        raise "Baseline no longer exhibits the identified gap" unless baseline_rejected

        # Independent expected values and both existing and changed inputs.
        cases = [
          ["battery capacity 1 kWh.", "1000"],
          ["battery capacity 1.25 kWh.", "1250"],
          ["battery capacity 0.75 kilowatt-hours.", "750"],
          ["battery capacity 600 Wh.", "600"],
          ["battery capacity 1 kW.", nil],
          ["battery capacity -1 kWh.", nil],
          ["battery capacity 1 kWh and battery capacity 1000 Wh.", "1000"]
        ]
        cases.each do |prompt, expected|
          actual = after.extract(prompt, "battery_wh")
          raise "Candidate check failed: #{prompt}" unless actual == expected
        end
        begin
          after.extract("battery capacity 1 kWh and battery capacity 999 Wh.", "battery_wh")
          raise "Conflicting values were accepted"
        rescue ArgumentError => error
          raise unless error.message.include?("Conflicting values")
        end
        puts JSON.generate({baseline_rejected: true, candidate_checks: cases.size + 1, passed: true})
      RUBY
      baseline + proposed + checks
    end

    def experiment_path(session_id)
      Rails.application.routes.url_helpers.dashboard_nevaeh_coding_session_path(session_id)
    end

    def summary(message)
      { status: "candidate_prepared", text: "Prepared a real repository candidate in AI Coder session ##{message.coding_session_id}. Run #{CHECK} in the existing isolated sandbox; then ask Review LTI Mission 001 experiment ##{message.coding_session_id}. No repository source was changed.",
        coding_session_id: message.coding_session_id, message_id: message.id, experiment_path: experiment_path(message.coding_session_id),
        baseline_sha256: message.metadata.fetch("baseline_sha256"), candidate_sha256: message.metadata.fetch("candidate_sha256"),
        sandbox_enabled: AiCoder::SandboxRunner.enabled?, approved: false, repository_changed: false, mission_001_completed: false }
    end

    def review(actor:, site:, agent:, session_id:)
      authorize!(actor, site, agent)
      session = actor.coding_sessions.find(session_id)
      message = session.coding_messages.where(role: "assistant").find_by!("metadata ->> 'mission' = ?", "LTI-001-unit-compatibility")
      raise ActiveRecord::RecordNotFound unless message.metadata["mission_site_id"] == site.id

      check = message.code_artifacts.find { |file| file["filename"] == CHECK }
      candidate = message.code_artifacts.find { |file| file["filename"] == SOURCE }
      metadata = message.metadata
      unless check && candidate && sha(check.fetch("code")) == metadata["check_sha256"] && sha(candidate.fetch("code")) == metadata["candidate_sha256"]
        raise ArgumentError, "The retained artifacts no longer match the experiment."
      end
      execution = metadata.dig("executions", CHECK)
      return summary(message).merge(status: "awaiting_sandbox") unless execution

      begin
        proof = JSON.parse(execution.fetch("stdout"))
      rescue JSON::ParserError, KeyError
        proof = {}
      end
      passed = execution["exit_code"] == 0 && proof == { "baseline_rejected" => true, "candidate_checks" => 8, "passed" => true }
      source_current = sha(File.read(Rails.root.join(SOURCE))) == metadata["baseline_sha256"]
      opportunities = if passed
        LightekCognition::LRSI::Engine.new.discover_improvements(objective_id: "lti_001_unit_compatibility",
          weaknesses: [ { dimension: :reasoning_accuracy, root_cause: "Explicit kWh quantities were not normalized by the baseline parser." } ])
      else
        []
      end
      { status: passed && source_current ? "evaluated_candidate" : "not_accepted",
        text: passed && source_current ? "The sandbox observed the baseline gap and passed all eight candidate checks. The candidate is available for owner review, not promotion." : "The candidate has failed validation or its repository source is stale. Review the retained execution evidence.",
        coding_session_id: session.id, message_id: message.id, experiment_path: experiment_path(session.id), execution: execution,
        baseline_rejected: passed, held_out_checks_passed: passed ? 8 : 0, source_current: source_current,
        improvement_opportunities: opportunities, approved: false, retained_as_release: false, repository_changed: false, mission_001_completed: false }
    end
  end
end
