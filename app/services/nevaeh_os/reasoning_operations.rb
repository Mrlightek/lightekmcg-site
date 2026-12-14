# frozen_string_literal: true

module NevaehOs
  # Explicit adapter for capabilities with a synchronous executor and a live verifier.
  class ReasoningOperations
    STUDIO_LOOKUP = "studio.workspace.library.lookup"
    STUDIO_RESOURCES = "studio.workspace.library.resources"
    CMS_DRAFT = "site.page.create"
    OPERATIONS = {
      "studio_resource" => { slug: STUDIO_LOOKUP, inputs: %w[resource_id] },
      "studio_assembly" => { slug: STUDIO_RESOURCES, inputs: %w[assembly_name parts] },
      "draft_page" => { slug: CMS_DRAFT, inputs: %w[page_title page_slug] }
    }.freeze
    VERSION = 1

    def initialize(actor:, site:, targets:, inputs:, action: nil)
      @actor, @site, @targets, @inputs, @action = actor, site, targets, inputs, action
    end

    def authorize!
      @targets.each do |target|
        slug = OPERATIONS.fetch(target).fetch(:slug)
        if slug == CMS_DRAFT
          WebsitePages.authorize!(@actor, page_command)
        else
          binding(slug)
          LightekPwa::Policy.new(user: @actor, site: @site).authorize_capability!(slug)
          LightekPwa::Network.require_studio_write!(user: @actor, site: @site, capability: slug)
        end
      end
    end

    def dependencies
      @targets.to_h do |target|
        slug = OPERATIONS.fetch(target).fetch(:slug)
        registered = binding(slug)
        definition = slug == CMS_DRAFT ? NevaehIntelligences::StructuredTicket::ACTIONS.fetch(slug) : nil
        [target, {
          "capability" => slug, "registry_binding" => registered.slug, "registry_id" => registered.id,
          "gatekeeper" => registered.gatekeeper_capability.presence || registered.slug,
          "binding_updated_at" => registered.updated_at.utc.iso8601(6),
          "inputs" => OPERATIONS.fetch(target).fetch(:inputs), "structured_contract" => definition
        }]
      end
    end

    def registry
      LightekReasoning::ExecutionRegistry.new(max_steps: OPERATIONS.length).tap do |registry|
        @targets.each do |target|
          operation = OPERATIONS.fetch(target)
          registry.register(name: operation.fetch(:slug), required_params: operation.fetch(:inputs), produces: [target]) do
            # Inputs are pinned to the authorized objective. A stored plan cannot supply parameters.
            perform(target)
          end
        end
      end
    end

    def valid_plan?(steps)
      return false unless steps.is_a?(Array) && steps.size == @targets.size
      return false unless steps.all? { |step| step.is_a?(Hash) && (step.keys - %w[id op output_key]).empty? }

      outputs = steps.map { |step| step["output_key"] }
      outputs.sort == @targets && steps.all? do |step|
        target = step.fetch("output_key")
        step["op"] == OPERATIONS.fetch(target).fetch(:slug) && step["id"] == "derived_#{target}"
      end
    rescue ArgumentError, KeyError
      false
    end

    def validate(outputs)
      evidence = @targets.to_h do |target|
        item = outputs.fetch(target)
        raise ArgumentError, "Missing outcome for #{target}" unless item.is_a?(Hash)

        [target, verify(target, item)]
      end
      { externally_validated: true, valid: true, evidence: evidence }
    rescue ActiveRecord::RecordNotFound, KeyError, ArgumentError, NevaehIntelligences::StructuredTicket::Invalid => error
      { externally_validated: true, valid: false, reason: error.class.name }
    end

    private

    def binding(slug)
      registry = NevaehOrchestration::CapabilityRegistry
      if slug == CMS_DRAFT
        capability = registry.fetch!(Dispatch::CAPABILITY)
        unless capability.handler == "NevaehOs::Worker" && capability.subject_type == "NevaehOsAction" &&
          capability.gatekeeper_capability == Dispatch::CAPABILITY
          raise ArgumentError, "Operating capability binding changed"
        end
      else
        capability = registry.fetch!(slug)
        unless capability.handler == "Studio::Workers::Workspace" &&
          [nil, slug].include?(capability.gatekeeper_capability.presence) && NevaehOrchestration::NativeContracts.workspace_action(slug)
          raise ArgumentError, "Studio capability binding changed"
        end
      end
      capability
    rescue NevaehOrchestration::CapabilityRegistry::CapabilityNotFound,
      NevaehOrchestration::CapabilityRegistry::CapabilityDisabled
      raise ArgumentError, "A requested reasoning capability is unavailable"
    end

    def gatekeeper!(slug)
      capability = binding(slug)
      Gatekeeper.authorize_capability!(
        capability: capability.gatekeeper_capability.presence || capability.slug, subject: @action,
        context: { source: "nevaeh_reasoning", actor_id: @actor.id, site_id: @site.id, operation: slug }
      )
    end

    def workspace(slug, payload)
      action = NevaehOrchestration::NativeContracts.workspace_action(slug)
      Studio::Workers::Workspace.perform(action, payload.merge("user_id" => @actor.id, "site_id" => @site.id))
    end

    def get_resource(id)
      workspace(STUDIO_LOOKUP, "action" => "get", "id" => id)
    end

    def page_command
      { "kind" => "website_page", "site_id" => @site.id,
        "values" => { "title" => @inputs.fetch("page_title"), "slug" => @inputs.fetch("page_slug") } }
    end

    def perform(target)
      gatekeeper!(OPERATIONS.fetch(target).fetch(:slug))
      case target
      when "studio_resource"
        get_resource(@inputs.fetch("resource_id")).slice("id", "kind", "revision", "uuid")
      when "studio_assembly"
        workspace(STUDIO_RESOURCES, "action" => "combine", "name" => @inputs.fetch("assembly_name"),
          "parts" => @inputs.fetch("parts")).slice("id", "kind", "revision")
      when "draft_page"
        WebsitePages.create!(actor: @actor, command: page_command).slice("site_id", "page_id")
      end
    end

    def verify(target, outcome)
      slug = OPERATIONS.fetch(target).fetch(:slug)
      gatekeeper!(slug)
      case target
      when "studio_resource"
        live = get_resource(@inputs.fetch("resource_id")).slice("id", "kind", "revision", "uuid")
        raise ArgumentError, "Studio resource changed" unless live == outcome
        live
      when "studio_assembly"
        live = get_resource(outcome.fetch("id"))
        parts = @inputs.fetch("parts").transform_values { |id| get_resource(id) }
        unless live.slice("id", "kind", "revision") == outcome && live["kind"] == "assembly" &&
          live["name"] == @inputs.fetch("assembly_name") && live.dig("data", "parts") == parts
          raise ArgumentError, "Studio assembly no longer matches its components"
        end
        outcome.merge("components" => parts.transform_values { |part| part.slice("id", "kind", "revision", "uuid") })
      when "draft_page"
        website = WebsitePages.authorize!(@actor, page_command)
        raise ArgumentError, "Unexpected draft site" unless outcome.fetch("site_id") == @site.id
        # Hold the page through receipt commit so a concurrent publish cannot
        # invalidate the draft between live verification and acceptance.
        page = website.pages.lock.find(outcome.fetch("page_id"))
        raise ArgumentError, "The CMS page is already published" if page.published?

        inputs = WebsitePages.inputs(page_command)
        NevaehIntelligences::StructuredActions.verify!(CMS_DRAFT, inputs, outcome, actor: @actor)
        outcome.merge("slug" => inputs.fetch("slug"), "published" => false)
      end
    end
  end
end
