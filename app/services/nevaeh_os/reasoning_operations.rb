# frozen_string_literal: true

module NevaehOs
  # Explicit adapter for capabilities with a synchronous executor and a live verifier.
  class ReasoningOperations
    STUDIO_LOOKUP = "studio.workspace.library.lookup"
    STUDIO_RESOURCES = "studio.workspace.library.resources"
    CMS_DRAFT = "site.page.create"
    SAVED_READS = {
      "sales_lead_status" => { slug: "sales.lead.status", inputs: %w[lead_id] },
      "hosting_server_status" => { slug: "hosting.server.status", inputs: %w[node_id] },
      "customer_case_status" => { slug: "support.customer_case.status", inputs: %w[case_id] },
      "release_readiness" => { slug: "release.assurance.readiness", inputs: %w[candidate_id] },
      "marketing_publication_status" => { slug: "marketing.publication.status", inputs: %w[slot_id] }
    }.freeze
    BRAIN_READS = { "brain_lti_gcd" => { slug: "nevaeh.brain.lti.gcd", inputs: %w[gcd_a gcd_b] } }.freeze
    OPERATIONS = {
      "studio_resource" => { slug: STUDIO_LOOKUP, inputs: %w[resource_id] },
      "studio_assembly" => { slug: STUDIO_RESOURCES, inputs: %w[assembly_name parts] },
      "draft_page" => { slug: CMS_DRAFT, inputs: %w[page_title page_slug] }
    }.merge(SAVED_READS, BRAIN_READS, ObjectiveOperations::OPERATIONS).freeze
    VERSION = 1

    def initialize(actor:, site:, targets:, inputs:, action: nil)
      @actor, @site, @targets, @inputs, @action = actor, site, targets, inputs, action
    end

    def authorize!
      @targets.each do |target|
        slug = OPERATIONS.fetch(target).fetch(:slug)
        if ObjectiveOperations::OPERATIONS.key?(target)
          objective_operations.authorize!(target)
        elsif slug == CMS_DRAFT
          WebsitePages.authorize!(@actor, page_command)
        elsif BRAIN_READS.key?(target)
          authorize_brain!
        elsif SAVED_READS.key?(target)
          saved_record(target)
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
        [ target, {
          "capability" => slug, "registry_binding" => registered.slug, "registry_id" => registered.id,
          "gatekeeper" => registered.gatekeeper_capability.presence || registered.slug,
          "binding_updated_at" => registered.updated_at.utc.iso8601(6),
          "inputs" => OPERATIONS.fetch(target).fetch(:inputs), "structured_contract" => definition
        } ]
      end
    end

    def registry
      LightekReasoning::ExecutionRegistry.new(max_steps: OPERATIONS.length).tap do |registry|
        @targets.each do |target|
          operation = OPERATIONS.fetch(target)
          registry.register(name: operation.fetch(:slug), required_params: operation.fetch(:inputs), produces: [ target ]) do
            # Inputs are pinned to the authorized objective. A stored plan cannot supply parameters.
            perform(target)
          end
        end
      end
    end

    def valid_plan?(steps, targets: @targets)
      return false unless steps.is_a?(Array) && steps.size == targets.size
      return false unless steps.all? { |step| step.is_a?(Hash) && (step.keys - %w[id op output_key]).empty? }

      outputs = steps.map { |step| step["output_key"] }
      outputs.sort == targets && steps.all? do |step|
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

        [ target, verify(target, item) ]
      end
      { externally_validated: true, valid: true, evidence: evidence }
    rescue ActiveRecord::RecordNotFound, KeyError, ArgumentError, NevaehIntelligences::StructuredTicket::Invalid => error
      { externally_validated: true, valid: false, reason: error.class.name }
    end

    private

    def objective_operations
      @objective_operations ||= ObjectiveOperations.new(actor: @actor, site: @site, inputs: @inputs, action: @action,
        saved_snapshot: method(:saved_snapshot))
    end

    def binding(slug)
      registry = NevaehOrchestration::CapabilityRegistry
      operating = [ SAVED_READS, BRAIN_READS, ObjectiveOperations::OPERATIONS ].any? { |operations| operations.values.any? { |operation| operation[:slug] == slug } }
      if slug == CMS_DRAFT || operating
        capability = registry.fetch!(Dispatch::CAPABILITY)
        unless capability.handler == "NevaehOs::Worker" && capability.subject_type == "NevaehOsAction" &&
          capability.gatekeeper_capability == Dispatch::CAPABILITY
          raise ArgumentError, "Operating capability binding changed"
        end
      else
        capability = registry.fetch!(slug)
        unless capability.handler == "Studio::Workers::Workspace" &&
          [ nil, slug ].include?(capability.gatekeeper_capability.presence) && NevaehOrchestration::NativeContracts.workspace_action(slug)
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
      slug = OPERATIONS.fetch(target).fetch(:slug)
      return authorized_snapshot(target, slug) if SAVED_READS.key?(target)

      gatekeeper!(slug)
      return objective_operations.perform(target) if ObjectiveOperations::OPERATIONS.key?(target)

      case target
      when "brain_lti_gcd"
        authorize_brain!
        calculation = Brain.call(actor: @actor, site: @site, capability: BrainOperations::GCD,
          payload: { "a" => @inputs.fetch("gcd_a"), "b" => @inputs.fetch("gcd_b") })
        { "gcd" => calculation.fetch(:gcd) }
      when "studio_resource"
        get_resource(@inputs.fetch("resource_id")).slice("id", "kind", "revision", "uuid")
      when "studio_assembly"
        workspace(STUDIO_RESOURCES, "action" => "combine", "name" => @inputs.fetch("assembly_name"),
          "parts" => @inputs.fetch("parts")).slice("id", "kind", "revision")
      when "draft_page"
        WebsitePages.create!(actor: @actor, command: page_command).slice("site_id", "page_id")
      end
    end

    def authorize_brain!
      raise ArgumentError, "An active account is required" unless LightekPeople::LifecycleAccess.active?(@actor.reload)
      LightekPwa::Policy.sites_for(@actor).find(@site.id)
      LightekPwa::Policy.new(user: @actor, site: @site).authorize!
    end

    def require_site_owner!
      unless @site.reload.tenant_type == "User" && @site.tenant_id == @actor.id
        raise ActiveRecord::RecordNotFound, "The account record is outside this site"
      end
    end

    def saved_record(target)
      raise ArgumentError, "An active account is required" unless LightekPeople::LifecycleAccess.active?(@actor.reload)

      case target
      when "sales_lead_status", "marketing_publication_status"
        operation = SAVED_READS.fetch(target)
        PlatformActions.authorize!(@actor, "intent" => operation.fetch(:slug),
          "payload" => @inputs.slice(*operation.fetch(:inputs)).merge("site_id" => @site.id))
      when "hosting_server_status"
        values = @inputs.slice("node_id")
        node = HostingActions.authorize!(@actor, "hosting.server.status", values)
        @site.reload
        unless @site.tenant_type == "User" && node.owner_type == "User" && node.owner_id == @site.tenant_id
          raise ActiveRecord::RecordNotFound, "The server is outside this site"
        end
        node
      when "customer_case_status"
        require_site_owner!
        NevaehCustomerService::Cases.customer_scope(@actor).find(@inputs.fetch("case_id"))
      when "release_readiness"
        require_site_owner!
        candidate = ReleaseAssurance::Candidate.where(operator: @actor).find(@inputs.fetch("candidate_id"))
        ReleaseAssurance::Policy.authorize!(@actor, candidate)
        candidate
      end
    rescue LightekAgency::PackagePolicy::Denied, ReleaseAssurance::Policy::Denied => error
      raise ArgumentError, error.message
    end

    # Worker already authorized the parent operating capability. Recheck its
    # registry binding and the domain scope instead of redispatching the parent.
    def authorized_snapshot(target, slug)
      binding(slug)
      saved_snapshot(target)
    end

    def saved_snapshot(target)
      record = saved_record(target)
      case target
      when "sales_lead_status"
        PlatformActions.lead_receipt(record)
      when "hosting_server_status"
        operation = "hosting.server.status"
        HostingActions.perform!(operation, record, @inputs.slice("node_id"), actor: @actor)
          .slice("id", "status").merge("updated_at" => record.updated_at&.utc&.iso8601(6))
      when "customer_case_status"
        record.attributes.slice("id", "number", "status").merge("updated_at" => record.updated_at&.utc&.iso8601(6))
      when "release_readiness"
        result = ReleaseAssurance::Readiness.new(record).evaluation
        { "id" => record.id, "source_sha" => record.source_sha, "digest" => result.fetch(:digest),
          "approved" => result.fetch(:approved), "blockers" => result.fetch(:blockers), "evidence_ids" => result.fetch(:evidence_ids) }
      when "marketing_publication_status"
        PlatformActions.publication_receipt(record)
      end
    end

    def verify(target, outcome)
      slug = OPERATIONS.fetch(target).fetch(:slug)
      if SAVED_READS.key?(target)
        live = authorized_snapshot(target, slug)
        raise ArgumentError, "Saved operation result has changed" unless live == outcome

        return { "source" => slug, "site_id" => @site.id, "record" => live }
      end

      gatekeeper!(slug)
      return objective_operations.verify(target, outcome) if ObjectiveOperations::OPERATIONS.key?(target)

      case target
      when "brain_lti_gcd"
        authorize_brain!
        expected = @inputs.fetch("gcd_a").gcd(@inputs.fetch("gcd_b"))
        raise ArgumentError, "Independent GCD verification failed" unless outcome == { "gcd" => expected }

        { "gcd" => expected, "verification" => "Ruby Integer#gcd", "site_id" => @site.id }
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
