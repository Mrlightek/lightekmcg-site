# frozen_string_literal: true

module NevaehOs
  # Goal-only contracts for bounded summaries, saved CMS evidence and delegated
  # drafts. Reconstruction of a new draft uses the same native CMS composer.
  class ObjectiveOperations
    OPERATIONS = {
      "business_brief" => { slug: "nevaeh.goal.business_brief", inputs: %w[lead_id slot_id business_evidence] },
      "cms_page_state" => { slug: "nevaeh.goal.cms_page_state", inputs: %w[page_slug] },
      "cms_page_diagnosis" => { slug: "nevaeh.goal.cms_page_diagnosis", inputs: %w[page_slug source_digest] },
      "cms_design" => { slug: "nevaeh.goal.cms_design", inputs: %w[design_id] },
      "cms_designed_draft" => { slug: "website.marketing.compose", inputs: %w[design_id source_digest page_title page_slug] }
    }.freeze

    def initialize(actor:, site:, inputs:, action:, saved_snapshot:)
      @actor, @site, @inputs, @action, @saved_snapshot = actor, site, inputs, action, saved_snapshot
    end

    def authorize!(target)
      raise ArgumentError, "An active account is required" unless LightekPeople::LifecycleAccess.active?(@actor.reload)

      case target
      when "business_brief"
        @saved_snapshot.call("sales_lead_status")
        @saved_snapshot.call("marketing_publication_status")
      when "cms_page_state", "cms_page_diagnosis"
        WebsitePages.authorize!(@actor, page_access)
      when "cms_design"
        LightekSettings::WebsiteIdentity.sites_for(@actor).find(@site.id)
        design_document
      when "cms_designed_draft"
        delegated_draft
        design_document
      end
    end

    def perform(target)
      case target
      when "business_brief" then business_brief
      when "cms_page_state" then page_state
      when "cms_page_diagnosis" then diagnosis
      when "cms_design" then design_snapshot.first
      when "cms_designed_draft"
        command, source = draft_inputs
        result = WebsiteMarketing.perform!(actor: @actor, command: command, action_id: @action.id)
        result.slice("site_id", "page_id", "design_release", "published", "change_id").merge("source" => source)
      end
    end

    def verify(target, outcome)
      if target == "cms_designed_draft"
        verify_draft(outcome)
      else
        live = perform(target)
        raise ArgumentError, "The saved evidence changed" unless live == outcome

        live
      end
    end

    private

    def business_brief
      evidence = %w[sales_lead_status marketing_publication_status].to_h { |key| [ key, @saved_snapshot.call(key) ] }
      raise ArgumentError, "The business records changed; run a fresh review" unless @inputs.fetch("business_evidence") == evidence

      lead, slot = evidence.values_at("sales_lead_status", "marketing_publication_status")
      brief = "Executive briefing\nSales lead ##{lead.fetch('lead_id')} is #{lead.fetch('lead_status')}. " \
        "Marketing slot ##{slot.fetch('slot_id')} is #{slot.fetch('publication_status')}, scheduled for #{slot.fetch('scheduled_at')}."
      { "text" => brief, "scope" => "Specified sales and marketing records", "records" => evidence }
    end

    def page_access
      { "kind" => "website_page", "site_id" => @site.id, "values" => { "title" => "CMS investigation", "slug" => @inputs.fetch("page_slug") } }
    end

    def page_state
      site = WebsitePages.authorize!(@actor, page_access)
      page = site.pages.lock.find_by(slug: @inputs.fetch("page_slug"))
      values = { "site_id" => site.id, "slug" => @inputs.fetch("page_slug"), "page_id" => page&.id,
        "state" => page ? (page.published? ? "published" : "unpublished") : "missing" }
      values.merge("digest" => PageWorkers.digest(values))
    end

    def diagnosis
      state = page_state
      check_digest!(state)
      cause = case state.fetch("state")
      when "unpublished" then "The saved CMS page is unpublished."
      when "missing" then "The CMS has no page at this slug."
      else
        raise ArgumentError, "The page is published. The saved CMS records do not establish the reported cause."
      end
      state.merge("cause" => cause, "scope" => "Saved CMS routing and publication state")
    end

    def design_document
      document = LightekDesign::StudioDocument.find_for!(@inputs.fetch("design_id"), @actor)
      unless LightekDesign::StudioDocument.metadata(document).fetch("owner_id").to_s == @actor.id.to_s
        raise ActiveRecord::RecordNotFound, "The design belongs to a different account"
      end
      document
    end

    def design_snapshot
      document = design_document
      document.lock!
      metadata = LightekDesign::StudioDocument.metadata(document)
      raise ArgumentError, "Choose an active saved design" if metadata["archived"]
      selected = Array(metadata["releases"]).last || raise(ArgumentError, "Release the saved design before using it for this objective")
      release = DymondSite::SiteTemplate.lock.find_by!(key: selected.fetch("key"))
      definition = release.settings.fetch("lightek_studio_release")
      unless definition.values_at("owner_id", "document_id", "version").map(&:to_s) ==
        [ @actor.id, document.id, selected.fetch("version") ].map(&:to_s)
        raise ArgumentError, "The retained design release failed its ownership or revision check"
      end
      sections = definition.fetch("sections").map { |row| row.slice("block", "anchor", "data", "style") }
      if sections.empty? || sections.any? { |row| !LightekDesign::StudioBlocks.definitions.key?(row["block"]) || %w[html starter].include?(row["block"]) }
        raise ArgumentError, "Choose a released design made from supported native content blocks"
      end
      snapshot = { "design_id" => document.id, "release" => release.key, "version" => definition.fetch("version"),
        "digest" => PageWorkers.digest([ release.key, sections ]) }
      [ snapshot, sections ]
    end

    def check_digest!(snapshot)
      raise ArgumentError, "The source changed after the preceding step; run a fresh goal" unless snapshot.fetch("digest") == @inputs.fetch("source_digest")
    end

    def delegated_draft
      command = WebsiteMarketing.bind(@actor, { "kind" => "website_marketing", "operation" => "compose",
        "site_id" => @site.id, "values" => {} })
      WebsiteMarketing.authorize!(@actor, command)
      command
    rescue LightekAgency::PackagePolicy::Denied => error
      raise ArgumentError, error.message
    end

    def draft_inputs
      command = delegated_draft
      source, sections = design_snapshot
      check_digest!(source)
      command["values"] = { "title" => @inputs.fetch("page_title"), "slug" => @inputs.fetch("page_slug"),
        "published" => false, "sections" => sections }
      [ command, source ]
    end

    def verify_draft(outcome)
      command, source = draft_inputs
      values = command.fetch("values")
      site = WebsiteMarketing.authorize!(@actor, command)
      page = site.pages.lock.find(outcome.fetch("page_id"))
      change = LightekGrowth::WebsiteChange.find_by!(id: outcome.fetch("change_id"), site_id: site.id, actor_id: @actor.id, operation: "compose")
      release_key = outcome.fetch("design_release")
      release = DymondSite::SiteTemplate.find_by!(key: release_key).settings.fetch("lightek_studio_release")
      actual = page.sections.order(:position, :id).pluck(:kind, :data)
      expected = release.fetch("sections").map { |row| row.values_at("kind", "data") }
      normalized = WebsiteMarketing.page_document(values.fetch("title"), values.fetch("sections")).fetch("sections")
      fields = %w[block anchor data style]
      unless outcome.values_at("site_id", "source", "published") == [ site.id, source, false ] &&
        change.result.values_at("page_id", "design_release") == [ page.id, release_key ] &&
        site.manifest.to_h.dig("lightek_design_imports", release_key) == page.id &&
        release.fetch("owner_id") == @actor.id && !page.published? && page.title == values.fetch("title") &&
        page.slug == values.fetch("slug") && actual == expected &&
        release.fetch("sections").map { |row| row.slice(*fields) } == normalized.map { |row| row.slice(*fields) }
        raise ArgumentError, "The CMS page is no longer the verified unpublished draft"
      end

      outcome.merge("slug" => page.slug, "section_count" => actual.size)
    end
  end
end
