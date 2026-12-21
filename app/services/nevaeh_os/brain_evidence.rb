# frozen_string_literal: true

module NevaehOs
  # Read-only evidence from the existing system of record. Never blend employer
  # books, site attribution and account devices into an invented profit figure.
  module BrainEvidence
    module_function

    LIVE = /\A(?:please\s+)?(?:review|analyze|check|assess|show)\s+(?:my |our |the )?live\b/i
    OWN_ACCOUNT = /\A(?:please\s+)?(?:review|analyze|check|assess|show)\s+my live\b/i
    BROAD = /\A(?:please\s+)?analyze\b.*\boperating expenses\b.*\binfrastructure utilization\b.*\badvertising performance\b/i

    def recognize(prompt)
      return unless LIVE.match?(prompt) || BROAD.match?(prompt)

      domains = []
      domains << "finance" if prompt.match?(/\b(?:accounting|operating expenses|finance|profitability)\b/i)
      domains << "capacity" if prompt.match?(/\b(?:infrastructure|servers?|capacity|utilization)\b/i)
      domains << "advertising" if prompt.match?(/\b(?:advertising|marketing|campaigns?)\b/i)
      domains << "energy" if prompt.match?(/\b(?:energy|electricity|power)\b/i)
      if prompt.match?(/\boperating evidence\b/i) || BROAD.match?(prompt)
        domains = %w[finance capacity advertising energy]
      end
      return if domains.empty?

      book_id = prompt[/\b(?:accounting )?book\s+#?([1-9]\d{0,17})\b/i, 1]
      comparison_id = prompt[/\bcomparison\s+#?([1-9]\d{0,17})\b/i, 1]
      { "domains" => domains, "book_id" => book_id&.to_i, "comparison_id" => comparison_id&.to_i,
        "account_scope" => OWN_ACCOUNT.match?(prompt) }
    end

    def authorize!(actor, site)
      raise LightekPwa::Policy::Denied, "An active account is required" unless LightekPeople::LifecycleAccess.active?(actor.reload)
      session = Current.session
      unless session && session.user_id == actor.id && session.connect_delegation.blank? &&
          LightekIdentity::Mfa.enabled?(actor) && LightekIdentity::Mfa.fresh?(session)
        raise LightekPwa::Policy::Denied, "A fresh direct authenticator session is required to review live operating records. Verify your sign-in security and try again."
      end
      LightekPwa::Policy.new(user: actor, site: site).authorize!("money")
    rescue LightekAgency::PackagePolicy::Denied
      raise LightekPwa::Policy::Denied, "Live operating evidence is outside this account's enabled package."
    end

    def call(actor:, site:, selection:)
      authorize!(actor, site)
      now = Time.current
      domains = selection.fetch("domains")
      employer, basis = account_context(actor, site, explicit: selection["account_scope"] == true)
      evidence = domains.to_h do |domain|
        result = case domain
        when "finance"
          accounting(actor, employer, selection["book_id"], now, basis: basis)
        when "capacity"
          capacity(actor, employer, now, basis: basis)
        when "advertising"
          advertising(actor, site, selection["comparison_id"], now)
        when "energy"
          { status: "not_connected", system: "LSI", reason: "No reviewed voltage, current, energy tariff or battery measurement contract is connected." }
        end
        [ domain, result ]
      end
      recommendations = evidence.values.flat_map { |row| Array(row[:recommendations]) }
      { status: "evidence_review", site_id: site.id, as_of: now.iso8601,
        selected_domains: domains, evidence: evidence, recommendations: recommendations,
        forecast: "not_calculated", missing_forecast_inputs: "Account-wide books, website cohorts and point-in-time device observations cannot be silently joined into a forecast. Supply aligned scenario assumptions.",
        authorization: "read_only", funds_moved: false, production_changes: false }
    end

    # A platform binding is an explicit existing administrative relationship,
    # not permission to read a different operator's records. Account requests
    # use the signed-in actor; website advertising remains scoped to the site.
    def account_context(actor, site, explicit:)
      return [ actor, "explicit_signed_in_account" ] if explicit
      return [ site.tenant, "website_user_tenant" ] if site.tenant.is_a?(User)

      operator = LightekPwa::Policy.platform_operator(site)
      return [ actor, "registered_platform_operator" ] if operator == actor

      [ nil, nil ]
    end

    def accounting(actor, employer, book_id, now, basis:)
      return unavailable("LFI", "No authorized employer is associated with this website. Say Review my live accounting to inspect your own account books.") unless employer.is_a?(User)

      access = LightekAccounting::Access.new(actor: actor, employer: employer).require!(:read)
      unless employer.can_access_feature?("commerce_workspace") || employer.can_access_feature?("bookkeeping_workspace")
        return unavailable("LFI", "The employer has no active accounting workspace entitlement.")
      end
      books = access.books.order(:id)
      if book_id
        book = access.book!(book_id)
      else
        choices = books.limit(2).to_a
        return unavailable("LFI", "No accounting book is configured for this employer.") if choices.empty?
        return unavailable("LFI", "Several employer books exist; identify the accounting book by ID.") if choices.size > 1

        book = choices.first
      end
      first = now.in_time_zone(book.timezone).to_date.prev_month.beginning_of_month
      last = first.end_of_month
      scope = book.transactions.where(posted_on: first..last)
      count = scope.limit(5001).count
      return unavailable("LFI", "This period exceeds the interactive review limit; use the accounting report.") if count > 5000
      return unavailable("LFI", "There are no posted records for the previous calendar month.") if count.zero?

      report = LightekAccounting::Reports.profit_loss(book: book, first: first, last: last)
      recommendations = []
      if report.fetch("uncategorized_count").positive?
        recommendations << "Review uncategorized accounting entries before drawing a profitability conclusion."
      end
      if report.fetch("profit_cents").negative?
        recommendations << "Review categorized operating costs and revenue before committing additional spending."
      end
      { status: "observed_records", system: "LFI", source: "LightekAccounting::Reports.profit_loss",
        employer_id: employer.id, book_id: book.id, account_scope_basis: basis, scope: "employer book, not a site-specific ledger",
        first: first.iso8601, last: last.iso8601, timezone: book.timezone, currency: book.currency,
        posted_count: count, income_cents: report.fetch("income_cents"), expense_cents: report.fetch("expense_cents"),
        profit_cents: report.fetch("profit_cents"), uncategorized_count: report.fetch("uncategorized_count"),
        expense_categories: report.fetch("groups").select { |row| row.fetch("kind") == "expense" }
          .sort_by { |row| -row.fetch("actual_cents") }.first(5).map { |row| row.slice("name", "actual_cents") },
        basis: "Posted categorized book records; not proof of reconciliation, bank balance, or fully allocated costs.",
        recommendations: recommendations }
    rescue LightekAccounting::Access::Denied, LightekPeople::Access::Denied, ActiveRecord::RecordNotFound
      unavailable("LFI", "The requested employer book is not accessible.")
    rescue LightekVault::MasterKey::ConfigurationError, LightekVault::Crypto::DecryptionError, SecurityError
      unavailable("LFI", "The original accounting encryption key or record context must be verified before reading these books.")
    end

    def capacity(actor, employer, now, basis:)
      return unavailable("LTI", "Device telemetry is account-owned. Say Review my live infrastructure utilization to inspect your own enrolled servers.") unless employer == actor

      devices = NetworkManagedDevice.where(owner: actor, device_type: "server", status: "active", managed_monitoring_enabled: true)
        .where.not(enrolled_at: nil).order(:id).limit(26).to_a
      rows = devices.first(25).filter_map do |device|
        next unless device.last_seen_at && device.last_seen_at.between?(now - NetworkManagedDevice::HEARTBEAT_TIMEOUT, now)
        next unless device.health_telemetry_at && device.health_telemetry_at.between?(now - 15.minutes, now)
        next unless device.health_telemetry_at >= device.enrolled_at

        begin
          metrics = ItServices::DeviceTelemetry.normalize!(device.health_telemetry.to_h)
        rescue ArgumentError
          next
        end
        next unless metrics.key?("cpu_percent") && metrics.key?("memory_percent")

        { device_id: device.id, observed_at: device.health_telemetry_at.iso8601,
          cpu_percent: metrics.fetch("cpu_percent"), memory_percent: metrics.fetch("memory_percent") }
      end
      return unavailable("LTI", "No fresh, enrolled, monitoring-enabled server has both CPU and memory observations.") if rows.empty?

      { status: "agent_reported", system: "LTI", source: "NetworkManagedDevice.health_telemetry",
        account_scope_basis: basis, scope: "actor-owned servers, not verified site allocation", observations: rows,
        inspected_count: [ devices.size, 25 ].min, additional_servers_not_inspected: devices.size > 25,
        basis: "Recent agent-reported point samples; not independently verified peaks or historical demand.",
        recommendations: [ "Collect sustained utilization and optimization headroom before recommending hardware purchases." ] }
    end

    def advertising(actor, site, comparison_id, now)
      LightekGrowth::Workspace.new(actor: actor, site: site)
      comparisons = LightekGrowth::Comparison.where(site: site)
      comparison = comparison_id ? comparisons.find(comparison_id) : comparisons.order(created_at: :desc, id: :desc).first
      return unavailable("LMI", "No tracked campaign comparison exists for this website.") unless comparison

      observed = LightekGrowth::Performance::Measurement.new(comparison: comparison, measured_at: now).call
      recommendation = observed.fetch("recommendation")
      { status: "observed_records", system: "LMI", source: "LightekGrowth::Performance::Measurement",
        comparison_id: comparison.id, scope: "one website comparison, not all advertising",
        first: observed.fetch("window_from"), last: observed.fetch("window_to"), as_of: observed.fetch("as_of"),
        mature: observed.fetch("mature"), basis: observed.fetch("basis"),
        arms: observed.fetch("arms").map { |arm| arm.slice("label", "campaign_id", "stages", "money", "version_current", "payment_rate") },
        recommendation: recommendation.slice("key", "title", "reason", "next_change"),
        roas: nil, roas_reason: "The comparison does not establish advertising spend or gross margin.",
        recommendations: [ recommendation.fetch("title"), recommendation.fetch("next_change") ] }
    rescue ActiveRecord::RecordNotFound, LightekAgency::PackagePolicy::Denied, ArgumentError
      unavailable("LMI", "The requested campaign comparison is inaccessible or lacks a valid measurement contract.")
    end

    def unavailable(system, reason)
      { status: "unavailable", system: system, reason: reason }
    end
  end
end
