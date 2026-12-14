# frozen_string_literal: true

module NevaehOs
  # Translate supported conversational outcomes into the existing, reviewable
  # Goal contract. User prose never becomes an operation name or instruction.
  module Objectives
    BUSINESS = /\A(?:review|check) (?:my |our |the )?business operations\b.*\bexecutive brief(?:ing)?[.!]?\z/i
    INVESTIGATION = /\A(?:investigate|find out why|check why)\b.*\b(?:website|page)\b.*\z/i
    DESIGN = /\A(?:create|make|build) (?:me )?(?:a )?(?:website draft|draft (?:website )?page)\b.*\b(?:using|from|with)\b.*\b(?:design|layout)\b.*\z/i

    module_function

    def reply(actor:, text:, context:, host:, origin:, mode:, request_key:)
      return unless text.is_a?(String) && text.bytesize <= 1000 && !text.match?(/[\x00-\x1f\x7f]/)

      prompt = text.strip.sub(/\Aplease\s+/i, "")
      # Preserve other conversation routes for requests outside these objective families.
      return if prompt.match?(/\b(?:do not|don't|without|never)\b/i)

      if BUSINESS.match?(prompt)
        lead = id(prompt, /\bsales lead\s+#?(\d+)\b/i)
        slot = id(prompt, /\b(?:marketing (?:publication )?slot|publication slot)\s+#?(\d+)\b/i)
        return question("Which sales lead and marketing publication slot should I review? Include their IDs.") unless lead && slot

        title = "Review business operations and prepare an executive briefing"
        inputs = { "lead_id" => lead, "slot_id" => slot }
        first = step("review", "Check the sales and marketing records", %w[sales_lead_status marketing_publication_status], inputs)
        last = step("brief", "Verify and write the executive briefing", %w[business_brief],
          inputs.merge("business_evidence" => reference("review", "result.outcome")))
      elsif DESIGN.match?(prompt)
        design = id(prompt, /\b(?:design|layout)\s+#?(\d+)\b/i)
        name = prompt[/\b(?:titled|called|named)\s+"([^"]+)"/i, 1]
        return question("Which saved Studio design and draft title should I use? For example, use design #12 and title it with double quotes.") unless design && name

        title = "Create an unpublished page from a retained Studio design"
        inputs = { "design_id" => design }
        slug = prompt[/\bslug\s+([a-z0-9-]+)\b/, 1] || name.parameterize
        first = step("design", "Retrieve the released Studio design", %w[cms_design], inputs)
        last = step("draft", "Create and verify the unpublished CMS page", %w[cms_designed_draft], inputs.merge(
          "page_title" => name, "page_slug" => slug, "source_digest" => reference("design", "result.outcome.cms_design.digest")))
      elsif INVESTIGATION.match?(prompt) && prompt.match?(/\b(?:missing|not visible|not showing|unavailable|unpublished)\b/i)
        slug = prompt[/\bpage\s+(?:\/|slug\s+)([a-z0-9]+(?:-[a-z0-9]+)*)\b/, 1]
        return question("Which page is missing? Include its slug, for example “page /about”.") unless slug

        title = "Investigate a page missing from the public website"
        inputs = { "page_slug" => slug }
        first = step("inspect", "Read the saved CMS publication state", %w[cms_page_state], inputs)
        last = step("diagnose", "Verify whether the CMS explains the missing page", %w[cms_page_diagnosis],
          inputs.merge("source_digest" => reference("inspect", "result.outcome.cms_page_state.digest")))
      else
        return
      end

      site = site_for(actor, prompt, context, host)
      [ first, last ].each do |row|
        command = row.fetch("command")
        command["site_id"] = site.id
        # Validate the shape now. The existing Goal resolver supplies live
        # receipt references at dispatch, before the worker authorizes again.
        inputs = command.fetch("inputs")
        placeholders = { "source_digest" => "0" * 64, "business_evidence" => {
          "sales_lead_status" => {}, "marketing_publication_status" => {}
        } }
        sample = inputs.to_h do |key, value|
          [ key, reference?(value) ? placeholders.fetch(key) : value ]
        end
        normalized = Reasoning.command(site: site, payload: command.slice("objective", "targets", "inputs").merge("inputs" => sample))
        command["inputs"] = inputs.to_h do |key, value|
          [ key, reference?(value) ? value : normalized.fetch("inputs").fetch(key) ]
        end
      end
      values = { "title" => title, "steps" => [ first, last ] }
      labels = values.fetch("steps").map { |row| row.fetch("label") }
      if %w[operate 1].include?(mode.to_s)
        coordinator = Agents.resolve!("nevaeh", actor)
        action = Dispatch.submit!(actor: actor, command: { "kind" => "goal", "values" => values,
          "agent_id" => coordinator.id, "host" => host, "origin" => origin },
          request_key: request_key)
        { "text" => "I’ve submitted this plan for review in Workforce & Goals. Start it there when you’re ready.",
          "status" => action.status, "action_id" => action.id, "steps" => labels }
      else
        { "text" => "#{labels.join('. ')}. Switch to Operate to save the plan for review.",
          "status" => "planned", "steps" => labels }
      end
    rescue ActiveRecord::RecordNotFound
      question("Choose a website available to your signed-in account.")
    rescue ArgumentError, Gatekeeper::AuthorizationDenied => error
      question(error.message)
    end

    def result_text(receipt)
      return unless receipt[:status] == "completed"

      final = receipt.fetch(:steps).last
      return unless final&.dig(:command, "kind") == "reasoning"

      outcome = final.dig(:evidence, "result", "outcome")
      return unless outcome.is_a?(Hash)

      if (briefing = outcome["business_brief"])
        briefing.fetch("text")
      elsif (diagnosis = outcome["cms_page_diagnosis"])
        diagnosis.fetch("cause")
      elsif (draft = outcome["cms_designed_draft"])
        "Created CMS draft ##{draft.fetch('page_id')} from #{draft.dig('source', 'release')}."
      end
    end

    def id(prompt, pattern)
      value = prompt[pattern, 1]
      value.to_i if Reasoning::ID.match?(value.to_s)
    end

    def site_for(actor, prompt, context, host)
      explicit = id(prompt, /\b(?:website|site)\s+#?(\d+)\b/i)
      sites = LightekSettings::WebsiteIdentity.sites_for(actor)
      selected = explicit || context&.fetch("site_id", nil)
      return sites.find(selected) if selected

      site = sites.find_by(host: host.to_s.downcase)
      return site if site

      candidates = sites.limit(2).to_a
      raise ArgumentError, "Which website should I use? Include its site ID." unless candidates.one?

      candidates.first
    end

    def step(key, label, targets, inputs)
      { "key" => key, "label" => label, "agent" => "nevaeh",
        "command" => { "kind" => Reasoning::KIND, "objective" => label, "targets" => targets.sort, "inputs" => inputs },
        "expectations" => [
          { "path" => "result.success", "equals" => true },
          { "path" => "result.reuse_state", "equals" => "committed" }
        ] }
    end

    def reference?(value) = value.is_a?(Hash) && value.key?("$step")
    def reference(step, path) = { "$step" => step, "path" => path }
    def question(text) = { "text" => text, "status" => "needs_input" }
  end
end
