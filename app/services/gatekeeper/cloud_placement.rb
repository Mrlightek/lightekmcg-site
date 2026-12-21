# frozen_string_literal: true

module Gatekeeper
  # Rank only installed, isolated pools with recent complete device evidence.
  # No provider purchase or migration is implied by placement.
  module CloudPlacement
    COMMAND = /\A(?:nevaeh,\s*)?review cloud placement for website\s+#?([1-9]\d{0,17})[.!?]?\z/i
    MIGRATION = /\A(?:nevaeh,\s*)?review cloud migration\s+#?([1-9]\d{0,17})[.!?]?\z/i
    CAPABILITY = "nevaeh.brain.lti.cloud_placement"
    MAX_UTILIZATION = 80
    module_function

    def score(pool, now: Time.current)
      return unless pool.status == "ready" && pool.launch&.status == "ready" &&
        pool.node&.status == "healthy" && pool.node.owner == pool.operator &&
        pool.max_members.positive? && pool.occupied < pool.max_members
      pool.isolated!
      evidence = CloudFleet.project(pool.node, now).fetch(:telemetry)
      return unless evidence[:status] == "agent_reported"
      metrics = evidence.fetch(:metrics)
      values = %w[cpu_percent memory_percent disk_percent].map { |key| metrics[key] }
      return unless values.all? { |value| value.is_a?(Numeric) && value >= 0 && value < MAX_UTILIZATION }
      [ values.max, pool.occupied.fdiv(pool.max_members), pool.id ]
    rescue LightekPwa::MemberBackends::Unavailable
      nil
    end

    def eligible?(pool) = score(pool).present?

    def rank(pools)
      now = Time.current
      pools.filter_map { |pool| (value = score(pool, now: now)) && [ value, pool ] }.sort_by(&:first).map(&:last)
    end

    def site!(actor, site_id)
      CloudFleet.authorize!(actor)
      site = LightekPwa::Policy.sites_for(actor).find(site_id)
      raise LightekPwa::Policy::Denied, "Only the bound platform operator may manage these pools" unless LightekPwa::Policy.platform_operator(site) == actor
      site
    end

    def review(actor:, site_id:)
      site = site!(actor, site_id)
      pools = LightekPwa::SharedPool.where(site: site, operator: actor, status: "ready").includes(:launch, node: :cloud_device).order(:id).to_a
      ranked = rank(pools)
      { status: "cloud_placement_review", site_id: site.id,
        routing: site.manifest.to_h.dig("pwa_pool_routing", "mode") || "default",
        eligible_pool_ids: ranked.map(&:id), excluded_pool_ids: pools.map(&:id) - ranked.map(&:id),
        pools: pools.map { |pool| { id: pool.id, reserved_members: pool.occupied, member_limit: pool.max_members,
          approved_monthly_cost_ceiling_cents: pool.monthly_cost_ceiling_cents, cost_basis: "approved_ceiling_not_actual_bill" } },
        review_path: Rails.application.routes.url_helpers.dashboard_pwa_revenue_path(site_id: site.id),
        authorization: "read_only", purchases: false, migrations: false }
    end

    def migration(actor:, backend_id:)
      CloudFleet.authorize!(actor)
      backend = LightekPwa::MemberBackend.joins(:shared_pool).where(lightek_pwa_shared_pools: { operator_id: actor.id }).find(backend_id)
      site = site!(actor, backend.site_id)
      { status: "cloud_migration_review", site_id: site.id, backend_id: backend.id,
        backend_status: backend.status, checkpoint: backend.migration_receipt.to_h["state"],
        review_path: Rails.application.routes.url_helpers.dashboard_pwa_revenue_path(site_id: site.id, anchor: "cloud-backend-#{backend.id}"),
        authorization: "read_only", transfer_started: false }
    end
  end
end
