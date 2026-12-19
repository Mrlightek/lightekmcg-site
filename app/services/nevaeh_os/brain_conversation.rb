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
      "nerd-gang" => BrainOperations::COLLECTIVE,
      "engineering" => LtiEngineering::CATALOG, "subnet" => LtiEngineering::SUBNET,
      "capacity" => LtiEngineering::CAPACITY, "hardware" => LtiEngineering::HARDWARE,
      "growth" => LtiEngineering::GROWTH, "maintenance" => LtiEngineering::MAINTENANCE
    }.freeze

    module_function

    def reply(actor:, text:, context:, host:, mode:, request_key:, agent: nil)
      return unless text.is_a?(String) && text.length <= 4_000

      prompt = text.strip.sub(/\A(?:hey |hi )?nevaeh[,:]\s*/i, "").sub(/\Aplease\s+/i, "")
      if (local = /\A(?:prepare|spin up|create) (?:a )?(?:local )?server ([a-z0-9][a-z0-9-]{2,31}) on (?:my mac|utm) with ([1-4]) (?:gib|gb) (?:of )?ram and (\d{2}) (?:gib|gb) (?:of )?(?:disk|storage)(?: and ([1-4]) (?:cpus|cores))?( and enroll)?[.!?]?\z/i.match(prompt))
        cap = Gatekeeper::CloudProvisioning::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        return response("Switch to Converse or Operate to prepare a server.", cap, nil, "planned") unless %w[converse operate 0 1].include?(mode.to_s)
        request = Gatekeeper::LocalUtmProvisioning.prepare!(actor: actor, label: local[1].downcase,
          memory_mib: local[2].to_i * 1024, disk_gib: local[3].to_i, cpu_count: (local[4] || "2").to_i, request_key: request_key, enroll: local[5].present?)
        result = Gatekeeper::LocalUtmProvisioning.summary(request)
        return response("Local server #{request.node_label}: #{request.execution_status.humanize.downcase}. Review the plan before creation. No provider purchase. Enrollment: #{result.fetch(:enrollment_status).humanize.downcase}.", cap, result, result.fetch(:status))
      end

      if (tracking_local = /\A(?:track|review) local server ([a-z0-9][a-z0-9-]{2,31})[.!?]?\z/i.match(prompt))
        cap = Gatekeeper::CloudProvisioning::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        Gatekeeper::CloudFleet.authorize!(actor)
        request = Gatekeeper::LocalUtmProvisioning.scope(actor).where(node_label: tracking_local[1].downcase).order(id: :desc).first
        raise ArgumentError, "No local server request found." unless request
        result = Gatekeeper::LocalUtmProvisioning.summary(request)
        return response("Local server #{request.node_label}: #{request.execution_status.humanize.downcase}. Enrollment: #{result.fetch(:enrollment_status).humanize.downcase}. Review its receipt.", cap, result, result.fetch(:status))
      end

      if (named = /\A(?:how is|check health of|check the health of|show status of) server ([a-z0-9][a-z0-9.-]{0,62})[?!]?\z/i.match(prompt))
        cap = Gatekeeper::CloudFleet::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        node = Gatekeeper::CloudFleet.owned_node_by_name!(actor: actor, name: named[1])
        result = Gatekeeper::CloudFleet.snapshot(actor: actor, node_id: node.id)
        return response(Gatekeeper::CloudFleet.describe(result), cap, result.merge(review_path: Rails.application.routes.url_helpers.dashboard_cloud_fleet_path), result.fetch(:status))
      end

      if (check = /\A(?:prepare |request )?check (?:for )?(updates|inventory|backups)(?: on| for) server ([a-z0-9][a-z0-9.-]{0,62})[?!]?\z/i.match(prompt))
        cap = Gatekeeper::CloudActions::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        node = Gatekeeper::CloudFleet.owned_node_by_name!(actor: actor, name: check[2])
        return response("Switch to Converse or Operate to prepare a check.", cap, nil, "planned") unless %w[converse operate 0 1].include?(mode.to_s)
        action = {"updates" => "patch-check", "inventory" => "inventory", "backups" => "backup-check"}.fetch(check[1].downcase)
        op = Gatekeeper::CloudActions.prepare!(actor: actor, node_id: node.id, action: action, request_key: request_key)
        result = Gatekeeper::CloudActions.summary(op)
        message = op.status == "queued" ? "Check for #{check[1].downcase} on #{node.name} is ready for your approval. Nothing has run yet." : "Existing check for #{node.name}: #{result.fetch(:state).humanize}. Review the receipt."
        return response(message, cap, result, result.fetch(:status))
      end

      if (repair = /\A(?:repair|recover|renew) (?:server )?enrollment (?:for|on) (?:server )?([a-z0-9][a-z0-9-]{2,31})[?!]?\z/i.match(prompt))
        cap = Gatekeeper::CloudProvisioning::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        request = Gatekeeper::CloudProvisioning.request_by_name!(actor: actor, label: repair[1])
        result = Gatekeeper::CloudProvisioning.summary(request)
        message = if result.fetch(:enrollment_repair_available)
          "The first-boot credential for #{request.node_label} expired. Open the server receipt to approve a renewed enrollment configuration for that same machine. Guest administrator access is required."
        else
          "Enrollment for #{request.node_label}: #{result.fetch(:enrollment_status).humanize.downcase}. Credential renewal is not available in this state. Review the original receipt."
        end
        return response(message + " No credential was issued and no server was purchased.", cap, result, result.fetch(:status))
      end

      if (tracking = /\A(?:track|review|show status of) (?:server )?(?:setup|provisioning) for ([a-z0-9][a-z0-9-]{2,31})[?!]?\z/i.match(prompt))
        cap = Gatekeeper::CloudProvisioning::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        request = Gatekeeper::CloudProvisioning.request_by_name!(actor: actor, label: tracking[1])
        result = Gatekeeper::CloudProvisioning.summary(request)
        return response("Server #{request.node_label}: approval #{request.approval_status.humanize.downcase}; allocation #{request.execution_status.humanize.downcase}; enrollment #{result.fetch(:enrollment_status).humanize.downcase}. Review the receipt for details.", cap, result, result.fetch(:status))
      end

      if (guide = cloud_guide(prompt))
        cap = guide.fetch(:capability)
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        Gatekeeper::CloudFleet.authorize!(actor)
        result = {status: guide.fetch(:status), review_path: Rails.application.routes.url_helpers.dashboard_cloud_fleet_path(anchor: guide.fetch(:anchor)), action_authorized: false}
        return response(guide.fetch(:text), cap, result, result.fetch(:status))
      end

      if (review = /\A(?:nevaeh,\s*)?review server provisioning\s+#?([1-9]\d{0,17})[.!?]?\z/i.match(text.strip))
        cap = Gatekeeper::CloudProvisioning::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        Gatekeeper::CloudFleet.authorize!(actor)
        request = ProvisioningRequest.where(owner: actor).find(review[1])
        Gatekeeper::CloudProvisioning.authorize_request!(actor, request)
        result = Gatekeeper::CloudProvisioning.summary(request)
        return response("Provisioning request ##{request.id}: #{request.execution_status}; enrollment: #{result.fetch(:enrollment_status)}.", cap, result, result.fetch(:status))
      end

      if Gatekeeper::CloudProvisioning::HELP.match?(text.strip)
        cap = Gatekeeper::CloudProvisioning::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        Gatekeeper::CloudFleet.authorize!(actor)
        match = Gatekeeper::CloudProvisioning::COMMAND.match(text.strip)
        unless match
          return response("I can help set up your server. Choose its location, size, operating system and monthly budget in guided setup. I’ll prepare a quote for your approval. Nothing has been purchased.", cap,
            {status: "cloud_setup_guide", review_path: Rails.application.routes.url_helpers.setup_dashboard_cloud_fleet_path, allocation_authorized: false}, "cloud_setup_guide")
        end
        return response("Switch to Converse or Operate to prepare a provisioning request.", cap, nil, "planned") unless %w[converse operate 0 1].include?(mode.to_s)
        request = Gatekeeper::CloudProvisioning.prepare!(actor: actor, inputs: match.named_captures.compact.transform_values(&:downcase), request_key: request_key)
        result = Gatekeeper::CloudProvisioning.summary(request)
        return response("Provisioning request ##{request.id}: #{request.approval_status}. Review the provider, image and estimated monthly cost before authorizing allocation. Enrollment: #{result.fetch(:enrollment_status)}. A fresh agent heartbeat is required to verify enrollment.", cap, result, result.fetch(:status))
      end

      if (action = Gatekeeper::CloudActions::COMMAND.match(text.strip))
        cap = Gatekeeper::CloudActions::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        Gatekeeper::CloudFleet.authorize!(actor)
        return response("Switch to Converse or Operate to prepare a cloud action.", cap, nil, "planned") unless %w[converse operate 0 1].include?(mode.to_s)
        op = Gatekeeper::CloudActions.prepare!(actor: actor, node_id: action[2].to_i, action: action[1].downcase, request_key: request_key, patch_target: action[3])
        result = Gatekeeper::CloudActions.summary(op)
        return response("Cloud action ##{op.id}: #{result[:state].humanize}. Open Lightek Cloud fleet to review and confirm; preparing an action does not execute it.", cap, result, result.fetch(:status))
      end

      if (placement = Gatekeeper::CloudPlacement::COMMAND.match(text.strip)) || (migration = Gatekeeper::CloudPlacement::MIGRATION.match(text.strip))
        cap = Gatekeeper::CloudPlacement::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        if placement
          result = Gatekeeper::CloudPlacement.review(actor: actor, site_id: placement[1].to_i)
          message = "Eligible pools in placement order: #{result[:eligible_pool_ids].join(', ').presence || 'none'}. Open the existing hosting controls to enable capacity-aware placement. No new servers will be bought."
        else
          result = Gatekeeper::CloudPlacement.migration(actor: actor, backend_id: migration[1].to_i)
          message = "Backend ##{result[:backend_id]}: #{result[:backend_status]}, checkpoint #{result[:checkpoint] || 'none'}. Open the existing recovery controls to retry or review retained-source rollback. No transfer was started."
        end
        return response(message, cap, result, result.fetch(:status))
      end

      if (cloud = Gatekeeper::CloudFleet::COMMAND.match(text.strip))
        cap = Gatekeeper::CloudFleet::CAPABILITY
        Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
        result = Gatekeeper::CloudFleet.snapshot(actor: actor, node_id: cloud[1]&.to_i)
        return response(Gatekeeper::CloudFleet.describe(result), cap, result.merge(review_path: Rails.application.routes.url_helpers.dashboard_cloud_fleet_path), result.fetch(:status))
      end

      if BrainMission::PREPARE.match?(text.strip) || (mission = BrainMission::REVIEW.match(text.strip))
        site = site_for(actor, context, host)
        result = if mission
          BrainMission.review(actor: actor, site: site, agent: agent, session_id: mission[1].to_i)
        else
          BrainMission.prepare(actor: actor, site: site, agent: agent, request_key: request_key, mode: mode)
        end
        return response(result.fetch(:text), BrainOperations::EVALUATE, result, result.fetch(:status))
      end

      if (continuation = BrainScenario.continuation(text))
        site = site_for(actor, context, host)
        return BrainScenario.resume(actor: actor, site: site, agent: agent, match: continuation, request_key: request_key, mode: mode)
      end

      cap, payload, natural = recognize(text.strip)
      return unless cap

      if [BrainOperations::KNOWLEDGE, LEARN].include?(cap) && %w[decide reflect 2 3].include?(mode.to_s)
        return response("Switch to Converse or Operate to execute this stateful request.", cap, nil, "planned")
      end

      Agents.authorize!({"kind" => "capability", "intent" => cap, "agent_id" => agent.id}, actor) if agent
      Agents.authorize!({"kind" => "capability", "intent" => Gatekeeper::CloudFleet::CAPABILITY, "agent_id" => agent.id}, actor) if agent && [LtiEngineering::GROWTH, LtiEngineering::MAINTENANCE].include?(cap)
      site = site_for(actor, context, host)
      if natural == :evidence
        result = BrainEvidence.call(actor: actor, site: site, selection: payload)
        return response(describe_evidence(result), cap, result)
      end
      if natural && BrainLanguage.missing(cap, payload).any?
        BrainScenario.authorize!(actor, site, cap, agent)
        if %w[converse operate 0 1].include?(mode.to_s)
          scenario = BrainScenario.start(actor: actor, site: site, cap: cap, payload: payload, request_key: request_key, text: text)
          saved_inputs = scenario.plan.first.fetch("inputs")
          if BrainLanguage.missing(cap, saved_inputs).empty?
            result = Brain.call(actor: actor, site: site, capability: cap, payload: saved_inputs)
            return response(describe(cap, result), cap, result.merge(scenario_id: scenario.id))
          end
          return BrainScenario.clarification(cap, saved_inputs, scenario.id)
        end
        return BrainScenario.clarification(cap, payload)
      end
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
      response(message, cap, result, cap == LtiEngineering::MAINTENANCE ? result.fetch(:status) : "grounded")
    rescue JSON::ParserError
      response("Provide a JSON object after the /brain command.", cap, nil, "needs_input")
    rescue ArgumentError => error
      response(error.message, cap, nil, "needs_input")
    end

    # Fixed destinations only; never interpret generated URLs or commands.
    def cloud_guide(prompt)
      case prompt
      when /\A(?:connect|register|add) (?:an? |my )?(?:existing |owned )?server[.!?]?\z/i
        {capability: Gatekeeper::CloudFleet::CAPABILITY, status: "cloud_connect_guide", anchor: "cloud-connect",
          text: "Connect your existing server to Gatekeeper monitoring. Registration alone does not grant remote access."}
      when /\A(?:check|review) (?:my |our |the )?server health[.!?]?\z/i
        {capability: Gatekeeper::CloudActions::CAPABILITY, status: "cloud_check_guide", anchor: "cloud-checks",
          text: "Choose an enrolled server and the check you need. Gatekeeper will prepare it for approval; no change will run yet."}
      when /\A(?:track|review|show) (?:my |our |the )?server (?:setup|provisioning) requests[.!?]?\z/i
        {capability: Gatekeeper::CloudProvisioning::CAPABILITY, status: "cloud_tracking_guide", anchor: "cloud-provisioning-requests",
          text: "Open your server setup requests to see approval, allocation and enrollment separately."}
      end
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
      if prompt.match?(/\A(?:show|list|describe|review) (?:your )?lti engineering(?: divisions| capabilities)?(?: and capabilities)?[?!.]*\z/i)
        return [LtiEngineering::CATALOG, {}]
      end
      if (match = /\A(?:prepare|review|show) (?:a |the )?(?:lightek )?(?:fleet |cloud )?maintenance (?:plan|review)(?: for node #?([1-9]\d{0,17}))?[?!.]*\z/i.match(prompt))
        return [LtiEngineering::MAINTENANCE, match[1] ? {"node_id" => match[1].to_i} : {}]
      end
      if (match = /\A(?:assess|review|plan) (?:our |the |lightek(?:'s)? )?infrastructure for ([1-9]\d{0,9}) (?:new|additional) customers[?!.]*\z/i.match(prompt)) ||
          (match = /\Awe(?:'re| are) expecting ([1-9]\d{0,9}) (?:new|additional) customers next month[.!] make sure our infrastructure can handle it[?!.]*\z/i.match(prompt))
        return [LtiEngineering::GROWTH, {"additional_customers" => match[1].to_i}]
      end
      if (match = /\A(?:design|calculate|check) (?:an? )?(?:ipv4 )?subnet ((?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}) for (\d{1,10}) hosts[?!.]*\z/i.match(prompt))
        return [LtiEngineering::SUBNET, {"cidr" => match[1], "required_hosts" => match[2].to_i}]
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
      calculation = BrainLanguage.recognize(prompt)
      selection = BrainEvidence.recognize(prompt)
      if selection && (BrainEvidence::LIVE.match?(prompt) || !calculation || calculation[1].empty?)
        return [Brain::PLAN, selection, :evidence]
      end
      calculation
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

    def describe_evidence(result)
      lines = ["I reviewed the selected live operating evidence for website ##{result.fetch(:site_id)}. I kept each source's scope and dates separate."]
      result.fetch(:evidence).each do |domain, row|
        system = row.fetch(:system)
        if row[:reason]
          lines << "#{system}: #{row.fetch(:reason)}"
        elsif domain == "finance"
          lines << "LFI: Employer book ##{row.fetch(:book_id)}, #{row.fetch(:first)} to #{row.fetch(:last)}: categorized income #{usd(BigDecimal(row.fetch(:income_cents).to_s) / 100)}, expenses #{usd(BigDecimal(row.fetch(:expense_cents).to_s) / 100)}; recorded result #{usd(BigDecimal(row.fetch(:profit_cents).to_s) / 100)}. #{row.fetch(:uncategorized_count)} uncategorized entries. #{row.fetch(:basis)}"
        elsif domain == "capacity"
          lines << "LTI: #{row.fetch(:observations).size} recent server samples. #{row.fetch(:basis)}"
        elsif domain == "advertising"
          lines << "LMI: Website comparison ##{row.fetch(:comparison_id)}. #{row.fetch(:recommendation).fetch('title')}. #{row.fetch(:roas_reason)}"
        end
      end
      lines.concat(result.fetch(:recommendations).map { |item| "Recommendation: #{item}" })
      lines << result.fetch(:missing_forecast_inputs)
      lines << "No accounts, campaigns, infrastructure or production settings were changed."
      lines.join("\n\n") + "\n\n" + JSON.pretty_generate(result)
    end

    def usd(value)
      format("$%.2f", BigDecimal(value.to_s))
    end

    def describe(cap, result)
      case cap
      when Brain::PROFILE
        "I'm #{result.fetch(:name)}. My foundational orientation is #{result.fetch(:foundational_orientation)} within #{result.fetch(:religion)}; #{result.fetch(:ultimate_origin)} is my ultimate origin in that worldview. I distinguish foundational faith from experimental evidence. My decision values are #{result.fetch(:decision_values).join(', ')}."
      when BrainOperations::CATALOG
        lines = result.map { |entry| "#{entry.fetch(:system)} — #{entry.fetch(:task)} [#{entry.fetch(:status)}]" }
        "Here are my installed native intelligence paths:\n\n#{lines.join("\n")}\n\nMission 001 is not complete: the repository experiment, durable improvement approval and rollback, and authenticated distributed mission adapters still require integration and verification. Use /brain catalog or /brain COMMAND with typed inputs."
      when LtiEngineering::CATALOG
        lines = result.map do |division|
          connected = division.fetch(:contracts).map { |entry| "#{entry.fetch(:name)} [#{entry.fetch(:status)}]" }
          "#{division.fetch(:name)}: #{connected.empty? ? 'No native contracts connected yet' : connected.join('; ')}. Gaps: #{division.fetch(:integration_gaps).join('; ')}."
        end
        "LTI engineering divisions (installed contracts, not proof of live execution):\n\n#{lines.join("\n\n")}\n\nLTI analyzes and proposes; Gatekeeper executes only separately authorized actions. No LLM inference."
      when LtiEngineering::SUBNET
        "LTI calculated #{result.fetch(:cidr)} with #{result.fetch(:usable_hosts)} usable hosts. " \
          "#{result.fetch(:fits_requirement) ? 'The subnet fits your requirements.' : "Use a /#{result.fetch(:recommended_prefix)} or larger subnet after checking address allocation."} No network changes were made.\n\n#{JSON.pretty_generate(result)}"
      when LtiEngineering::CAPACITY
        "LTI projects #{result.fetch(:projected_peak_percent)}% peak demand after assumed optimization. " \
          "#{result.fetch(:threshold_exceeded) ? 'Investigate sustained capacity pressure.' : 'The model stays within the 85% threshold.'} This is a scenario, not proof of capacity or permission to buy hardware.\n\n#{JSON.pretty_generate(result)}"
      when LtiEngineering::HARDWARE
        "The supplied resources #{result.fetch(:meets_supplied_requirements) ? 'meet' : 'do not meet'} the supplied requirements. Hardware identity and physical compatibility are not verified.\n\n#{JSON.pretty_generate(result)}"
      when LtiEngineering::MAINTENANCE
        lines = ["LTI reviewed maintenance receipts for #{result.fetch(:inspected_nodes)} of #{result.fetch(:registered_nodes)} registered nodes. This is a read-only draft; no approvals or commands were created."]
        result.fetch(:findings).each do |row|
          patch = row[:patch_evidence] || {}
          count = patch[:available_update_count]
          lines << "Node ##{row.fetch(:id)} #{row.fetch(:name)}: #{row.fetch(:assessment).humanize}#{count.nil? ? '' : " (#{count} catalog updates)"}. #{row.fetch(:next_step)}"
        end
        lines << "Security severity, dependencies, workload recovery and rollout readiness are not verified. Review Lightek Cloud fleet."
        lines.join("\n")
      when LtiEngineering::GROWTH
        "LTI reviewed #{result.fetch(:inspected_nonretired_nodes)} non-retired registered nodes for #{result.fetch(:additional_customers)} additional customers. " \
          "#{result.fetch(:complete_cpu_memory_disk_nodes)} supplied fresh CPU, memory and disk observations. A customer count and point-in-time metrics do not establish capacity. " \
          "I will not recommend hardware purchases until workload, performance and financial evidence are aligned. No changes were made.\n\n" +
          result.fetch(:next_steps).map { |step| "#{step.fetch(:system)}: #{step.fetch(:action)}" }.join("\n") + "\n\n#{JSON.pretty_generate(result)}"
      when BrainOperations::GCD
        "LTI calculated the greatest common divisor: #{result.fetch(:gcd)} (#{result.fetch(:euclidean_steps)} Euclidean reduction steps)."
      when Brain::PLAN
        capacity = result.fetch(:capacity)
        energy = result.fetch(:energy)
        advertising = result.fetch(:advertising)
        finance = result.fetch(:finance)
        lines = [
          "I combined LTI, LSI, LMI and LFI into a read-only operating scenario using your supplied assumptions.",
          "LTI: Projected peak utilization after optimization is #{format('%.1f', capacity.fetch(:effective_peak_utilization_after_optimization) * 100)}%. " +
            (capacity.fetch(:new_hardware_recommended) ? "Review hardware capacity before purchasing." : "The model does not recommend new hardware."),
          "LSI: #{energy.fetch(:daily_energy_wh)} Wh per day; estimated electricity #{usd(energy.fetch(:monthly_electricity_cost_usd))} per month. " +
            (energy.fetch(:battery_sufficient) ? "Modeled battery capacity is sufficient." : "Modeled battery capacity is insufficient."),
          "LMI: Advertising contribution is #{usd(advertising.fetch(:net_margin_contribution_usd))} per month; ROAS #{advertising.fetch(:roas) || 'undefined'}.",
          "LFI: Projected ending cash after #{finance.fetch(:months)} months is #{usd(finance.fetch(:ending_cash))}. " +
            (finance.fetch(:negative_cash_risk) ? "The projection flags a cash shortfall." : "No modeled negative-cash risk."),
          *result.fetch(:judgment).fetch(:recommendations).map { |entry| "Recommendation: #{entry.fetch(:recommendation)}" },
          "Assumptions: #{result.fetch(:assumptions)} This is a projection, not verified revenue or live infrastructure data. No funds moved and no production changes."
        ]
        lines.join("\n\n") + "\n\n" + JSON.pretty_generate(result)
      when BrainOperations::POWER
        "LSI estimates #{result.fetch(:power_draw_w)} W of power and #{result.fetch(:daily_energy_wh)} Wh per day. " \
          "Required battery capacity: #{result.fetch(:required_battery_capacity_wh)} Wh. " \
          "#{result.fetch(:battery_sufficient) ? 'The supplied capacity is sufficient in this model.' : 'The supplied capacity is insufficient in this model.'} " \
          "This is a calculation, not a measured load or physical certification.\n\n#{JSON.pretty_generate(result)}"
      when BrainOperations::AD
        "LMI calculates a return on ad spend of #{result.fetch(:roas) || 'undefined'} and a net margin contribution of " \
          "#{usd(result.fetch(:net_margin_contribution_usd))}, based on your inputs, not verified revenue.\n\n#{JSON.pretty_generate(result)}"
      when BrainOperations::CASH
        "LFI projects #{usd(result.fetch(:ending_cash))} ending cash after #{result.fetch(:months)} months. " \
          "#{result.fetch(:negative_cash_risk) ? 'The scenario flags negative-cash risk.' : 'The scenario does not flag negative cash.'} " \
          "No accounts were changed.\n\n#{JSON.pretty_generate(result)}"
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

