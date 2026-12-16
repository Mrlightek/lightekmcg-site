# frozen_string_literal: true

module NevaehOs
  # Native-first chat adapter for explicit, bounded brain tasks. Ordinary
  # conversation and the existing KB, goals, page actions and workers keep
  # their current route; never derive authorization from a prompt.
  module BrainConversation
    LEARN = "nevaeh.brain.lti.learn_gcd"
    COMMANDS = {
      "catalog" => BrainOperations::CATALOG, "profile" => Brain::PROFILE,
      "experience" => Brain::EXPERIENCE, "plan" => Brain::PLAN,
      "lti" => BrainOperations::GCD, "lsi" => BrainOperations::POWER,
      "lmi" => BrainOperations::AD, "lfi" => BrainOperations::CASH,
      "lrsi" => BrainOperations::EVALUATE, "learn" => LEARN, "li" => BrainOperations::KNOWLEDGE,
      "nerd-gang" => BrainOperations::COLLECTIVE
    }.freeze

    module_function

    def reply(actor:, text:, context:, host:, mode:, request_key:, agent: nil)
      return unless text.is_a?(String) && text.length <= 4_000

      cap, payload = recognize(text.strip)
      return unless cap

      if [BrainOperations::KNOWLEDGE, LEARN].include?(cap) && %w[decide reflect 2 3].include?(mode.to_s)
        return response("Switch to Converse or Operate to execute this stateful request.", cap, nil, "planned")
      end

      Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
      site = site_for(actor, context, host)
      if cap == LEARN
        BrainOperations.fields!(payload, %w[a b])
        command = Reasoning.command(site: site, payload: {
          "objective" => "Calculate and independently verify a GCD",
          "targets" => ["brain_lti_gcd"],
          "inputs" => {"gcd_a" => payload["a"], "gcd_b" => payload["b"]}
        })
        action = Dispatch.submit!(actor: actor, command: command, request_key: request_key)
        return response("Submitted the LTI calculation for independent verification. Follow action ##{action.id} in Activity; a queued result is not proof of completion.", cap, {"action_id" => action.id}, action.status).merge("action_id" => action.id)
      end
      result = Brain.call(actor: actor, site: site, capability: cap, payload: payload)
      message = if cap == Brain::PROFILE && text.strip.match?(/\Awhat(?: is|['’]s) your name[?!.]*\z/i)
        "I’m #{result.fetch(:name)}."
      else
        describe(cap, result)
      end
      response(message, cap, result)
    rescue JSON::ParserError
      response("Provide a JSON object after the /brain command.", cap, nil, "needs_input")
    rescue ArgumentError => error
      response(error.message, cap, nil, "needs_input")
    end

    def recognize(text)
      if (match = %r{\A/brain(?:\s+([a-z-]+))?(?:\s+(.+))?\z}im.match(text))
        command = match[1].to_s.downcase.presence || "catalog"
        cap = COMMANDS.fetch(command) { raise ArgumentError, "Choose /brain #{COMMANDS.keys.join(', ')}" }
        return [cap, match[2] ? JSON.parse(match[2], max_nesting: 12) : {}]
      end

      prompt = text.sub(/\A(?:hey |hi )?nevaeh[,:]\s*/i, "")
      if prompt.match?(/\A(?:what(?: is|['’]s) your (?:name|faith|religion|foundational identity)|who are you)[?!.]*\z/i)
        return [Brain::PROFILE, {}]
      end
      inventory = /\A(?:identify|list|show|describe) (?:me )?your (?:available )?intelligence systems(?:, explain what each contributes to your reasoning,)?(?: and assess your readiness (?:for|to complete) (?:LTI )?Mission 001)?[?!.]*(?: Distinguish capabilities you can actually execute from capabilities you only have knowledge of[?!.]*)?\z/i
      readiness = /\A(?:what intelligence systems (?:do you have|are available)|(?:assess|show|check) (?:your )?readiness (?:for|to complete) (?:LTI )?Mission 001)[?!.]*\z/i
      if prompt.match?(inventory) || prompt.match?(readiness)
        return [BrainOperations::CATALOG, {}]
      end
      if prompt.match?(/\A(?:show|recall|review) (?:your |my )?(?:validated )?(?:experience|reasoning receipts)[?!.]*\z/i)
        return [Brain::EXPERIENCE, {}]
      end
      if prompt.match?(/\A(?:show|check|report) (?:the )?nerd gang (?:status|readiness)[?!.]*\z/i)
        return [BrainOperations::COLLECTIVE, {}]
      end
      if (match = /\A(?:calculate|find|compute) (?:the )?(?:gcd|greatest common divisor) (?:of|for) (\d{1,10}) (?:and|&) (\d{1,10})[?!.]*\z/i.match(prompt))
        return [BrainOperations::GCD, {"a" => match[1].to_i, "b" => match[2].to_i}]
      end
      if (match = /\A(?:learn|retain) (?:the )?gcd (?:of|for) (\d{1,10}) (?:and|&) (\d{1,10})[?!.]*\z/i.match(prompt))
        return [LEARN, {"a" => match[1].to_i, "b" => match[2].to_i}]
      end
      if (match = /\A(?:evaluate|benchmark|compare) (?:the )?gcd (?:of|for) (\d{1,5}) (?:and|&) (\d{1,5})[?!.]*\z/i.match(prompt))
        return [BrainOperations::EVALUATE, {"a" => match[1].to_i, "b" => match[2].to_i}]
      end
      nil
    end

    def site_for(actor, context, host)
      sites = LightekPwa::Policy.sites_for(actor)
      return sites.find(context["site_id"]) if context&.key?("site_id")

      site = sites.find_by(host: host.to_s.downcase)
      return site if site

      candidates = sites.limit(2).to_a
      return candidates.first if candidates.one?

      raise ArgumentError, "Open the intended website workspace before using my brain capabilities."
    end

    def response(text, capability, result, status = "grounded")
      { "text" => text, "status" => status, "draft" => false, "provider" => "native",
        "sources" => [], "brain_capability" => capability, "brain_result" => result.is_a?(Array) ? result.map(&:deep_stringify_keys) : result&.deep_stringify_keys }
    end

    def describe(cap, result)
      case cap
      when Brain::PROFILE
        "I'm #{result.fetch(:name)}. My foundational orientation is #{result.fetch(:foundational_orientation)} within #{result.fetch(:religion)}; #{result.fetch(:ultimate_origin)} is my ultimate origin in that worldview. I distinguish foundational faith from experimental evidence. My decision values are #{result.fetch(:decision_values).join(', ')}."
      when BrainOperations::CATALOG
        lines = result.map { |entry| "#{entry.fetch(:system)} — #{entry.fetch(:task)} [#{entry.fetch(:status)}]" }
        "Here are my installed native intelligence paths:\n\n#{lines.join("\n")}\n\nMission 001 is not complete: the repository experiment, durable improvement approval and rollback, and authenticated distributed mission adapters still require integration and verification. Use /brain catalog or /brain COMMAND with typed inputs."
      when BrainOperations::GCD
        "LTI calculated the greatest common divisor: #{result.fetch(:gcd)} (#{result.fetch(:euclidean_steps)} Euclidean reduction steps)."
      when BrainOperations::EVALUATE
        trial = result.fetch(:trial)
        "LTI and LRSI evaluated the GCD algorithm: #{trial.fetch(:gcd)}. The trial used #{trial.fetch(:baseline_steps)} baseline iterations versus #{trial.fetch(:candidate_steps)} Euclidean iterations. Independent verification: #{trial.fetch(:verified)}; held-out cases: #{result.fetch(:held_out).count { |row| row[:verified] }}/#{result.fetch(:held_out).size}. No code was changed, approved or promoted.\n\n#{JSON.pretty_generate(result)}"
      when Brain::EXPERIENCE
        "I found #{result.fetch(:episodes).size} accessible historical execution receipts. They require live revalidation before reuse.\n\n#{JSON.pretty_generate(result)}"
      when BrainOperations::KNOWLEDGE
        "LI returned #{result[:value] || 'no solved value'} using #{result[:strategy]}. Nothing was shared or promoted.\n\n#{JSON.pretty_generate(result)}"
      else
        "Native result (no LLM inference):\n\n#{JSON.pretty_generate(result)}"
      end
    end
  end
end
