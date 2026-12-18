# frozen_string_literal: true

require "digest"

module NevaehOs
  # Reuse the existing durable task-dialogue and turn store for unfinished
  # read-only calculations. Explicit continuation selects the same actor/site;
  # no previous assistant text, live records, or inferred permissions are inputs.
  module BrainScenario
    SOURCE = "native_brain_scenario"
    CONTINUE = /\A(?:(?:please|nevaeh,)\s+)*(continue|correct|cancel) (?:that |the |my )?(?:operating )?scenario(?:\s+#?([1-9]\d{0,17}))?(?:\s*[:,]\s*(.*))?[.!?]?\z/im

    module_function

    def continuation(text)
      CONTINUE.match(text.strip)
    end

    def fingerprint
      paths = %w[app/services/nevaeh_os/brain_scenario.rb app/services/nevaeh_os/brain_language.rb app/services/nevaeh_os/brain_operations.rb vendor/lightek_cognition/lib/brain.rb]
      Digest::SHA256.hexdigest(paths.map { |path| File.read(Rails.root.join(path)) }.join("\n"))
    end

    def valid_plan?(plan)
      return false unless plan.is_a?(Array) && plan.one? && plan.first.is_a?(Hash)

      row = plan.first
      return false unless row.keys.sort == %w[capability inputs] && BrainLanguage::FIELDS.key?(row["capability"])
      inputs = row["inputs"]
      inputs.is_a?(Hash) && (inputs.keys - BrainLanguage::FIELDS.fetch(row["capability"])).empty? &&
        inputs.all? { |key, value| key == "months" ? value.is_a?(Integer) && value.between?(1, 24) : value.is_a?(String) && value.match?(/\A\d{1,12}(?:\.\d{1,6})?\z/) }
    end

    def authorize!(actor, site, cap, agent)
      raise LightekPwa::Policy::Denied, "An active account is required" unless LightekPeople::LifecycleAccess.active?(actor.reload)
      Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
      LightekPwa::Policy.new(user: actor, site: site).authorize!(cap.start_with?("money.") ? "money" : nil)
    rescue LightekAgency::PackagePolicy::Denied
      raise LightekPwa::Policy::Denied, "The selected calculation is outside this account's enabled package."
    end

    def start(actor:, site:, cap:, payload:, request_key:, text:)
      key!(request_key)
      plan = [{"capability" => cap, "inputs" => payload}]
      actor.with_lock do
        row = NevaehTaskDialogue.find_or_initialize_by(user: actor, request_key: request_key)
        if row.persisted?
          unless row.native_brain? && row.context["site_id"] == site.id && row.request_text == text
            raise ArgumentError, "This request key belongs to a different task."
          end
          raise ArgumentError, "This scenario expired or was cancelled; start a new request." if row.expires_at <= Time.current || row.status == "cancelled"
          raise ArgumentError, "The calculation contract changed; start a new scenario." unless row.catalog_sha256 == fingerprint
          return row
        end
        row.assign_attributes(request_text: text, plan: plan, context: {"site_id" => site.id},
          interpretation: {"source" => SOURCE}, catalog_sha256: fingerprint, expires_at: 1.day.from_now)
        row.save!
        row
      end
    end

    def resume(actor:, site:, agent:, match:, request_key:, mode:)
      raise ArgumentError, "Switch to Converse or Operate to update a saved scenario." unless %w[converse operate 0 1].include?(mode.to_s)
      key!(request_key)
      verb, id, supplied = match.captures
      verb = verb.downcase
      scope = NevaehTaskDialogue.where(user: actor).where("interpretation ->> 'source' = ?", SOURCE)
        .where("context ->> 'site_id' = ?", site.id.to_s)
      row = if id
        scope.find(id)
      else
        candidates = scope.where(status: "collecting").where("expires_at > ?", Time.current).order(:id).limit(2).to_a
        raise ArgumentError, "Choose a saved scenario by ID, or start a new calculation." unless candidates.one?
        candidates.first
      end
      cap = row.plan.first.fetch("capability")
      authorize!(actor, site, cap, agent)
      row.with_lock do
        digest = Digest::SHA256.hexdigest(JSON.generate([verb, supplied.to_s]))
        if (prior = row.turns.find_by(request_key: request_key))
          raise ArgumentError, "This reply key belongs to different inputs." unless prior.input_sha256 == digest
          return prior.response
        end
        raise ArgumentError, "The scenario expired; start a new request." if row.expires_at <= Time.current
        raise ArgumentError, "The calculation contract changed; start a new scenario." unless row.catalog_sha256 == fingerprint
        raise ArgumentError, "The scenario was cancelled; start a new request." if row.status == "cancelled"
        raise ArgumentError, "This scenario is full; start a new request." if row.turns.count >= 100

        inputs = row.plan.first.fetch("inputs").dup
        if verb == "cancel"
          row.update!(status: "cancelled")
          reply = BrainConversation.response("Scenario ##{row.id} cancelled. Nothing was executed.", cap, {scenario_id: row.id}, "cancelled")
        else
          additions = BrainLanguage::FIELDS.fetch(cap).to_h { |field| [field, BrainLanguage.extract(supplied.to_s, field)] }.compact
          conflicts = additions.keys.select { |field| inputs.key?(field) && inputs[field] != additions[field] }
          if conflicts.any? && verb != "correct"
            raise ArgumentError, "To change saved values, use Correct scenario ##{row.id}: followed by the corrected labeled values."
          end
          inputs.merge!(additions)
          if BrainLanguage.missing(cap, inputs).any?
            reply = clarification(cap, inputs, row.id)
            status = "collecting"
          else
            result = Brain.call(actor: actor, site: site, capability: cap, payload: inputs)
            reply = BrainConversation.response(BrainConversation.describe(cap, result, include_details: false), cap, result.merge(scenario_id: row.id))
            status = "ready"
          end
          row.update!(plan: [{"capability" => cap, "inputs" => inputs}], status: status)
        end
        row.turns.create!(request_key: request_key, input_sha256: digest,
          input: {"action" => verb, "text" => supplied.to_s}, response: reply)
        reply
      end
    end

    def clarification(cap, payload, id = nil)
      details = BrainLanguage.clarification(cap, payload)
      labels = details.fetch(:missing_inputs).map { |field| field.fetch(:label) }
      message = "I'll use #{details.fetch(:systems).join(', ')} for this calculation. These are caller-supplied assumptions, not live measurements."
      if labels.any?
        details[:next_required_input] = details.fetch(:missing_inputs).first
        message += " Next, please provide #{labels.first}."
        remaining = labels.length - 1
        message += " #{remaining} more #{remaining == 1 ? 'value is' : 'values are'} needed after that." if remaining.positive?
      end
      if id
        details[:scenario_id] = id
        message += " I saved scenario ##{id} for 24 hours. Reply Continue scenario ##{id}: followed by labeled values. You can give one value at a time, or include several labeled values."
      else
        message += " Restate the request with all values; remaining inputs: #{labels.join('; ')}."
      end
      BrainConversation.response(message + " Include units where needed and use USD for money. No action is authorized.", cap, details, "needs_input")
    end

    def key!(value)
      raise ArgumentError, "Request key required" unless value.to_s.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
    end
  end
end
