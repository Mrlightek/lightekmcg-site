# frozen_string_literal: true

module Gatekeeper
  # Read-only evidence review. Reuse the fleet authorization, device binding,
  # and maintenance receipts; never create approvals or infer a security result
  # from a cached package count.
  module CloudMaintenanceReview
    FRESHNESS = 24.hours
    module_function

    def call(actor:, node_id: nil, now: Time.current)
      fleet = CloudFleet.snapshot(actor: actor, node_id: node_id, now: now)
      ids = fleet.fetch(:nodes).map { |row| row.fetch(:id) }
      owned = Hosting::Access.nodes(actor).where(id: ids, owner_type: "User", owner_id: actor.id)
        .includes(:cloud_device).index_by(&:id)
      rows = fleet.fetch(:nodes).map do |row|
        review_node(row, owned[row.fetch(:id)], actor, now)
      end
      {status: "maintenance_evidence_review", as_of: now.iso8601,
        registered_nodes: fleet.fetch(:total_nodes), inspected_nodes: rows.length,
        additional_nodes_not_inspected: fleet.fetch(:additional_nodes),
        evidence_freshness_hours: FRESHNESS.in_hours.to_i,
        findings: rows, finding_counts: rows.group_by { |row| row.fetch(:assessment) }.transform_values(&:length),
        security_advisories_verified: false, dependency_plan_verified: false,
        recovery_verified: false, rollout_ready: false,
        authorization: "read_only", approvals_created: false, provider_requests_sent: false,
        production_changes: false,
        review_path: Rails.application.routes.url_helpers.dashboard_cloud_fleet_path(anchor: "cloud-maintenance-review")}
    end

    def review_node(row, node, actor, now)
      base = row.slice(:id, :name, :provider, :recorded_state, :management_path)
      base[:telemetry_status] = row.dig(:telemetry, :status)
      if CloudFleet::INACTIVE.include?(row.fetch(:recorded_state))
        return base.merge(assessment: "inactive", next_step: "No maintenance proposed for retired/deleting nodes.")
      end
      unless node
        return base.merge(assessment: "outside_owned_scope", next_step: "Use the responsible owner's authorized maintenance process.")
      end
      unless base[:telemetry_status] == "agent_reported"
        return base.merge(assessment: "monitoring_unavailable", next_step: "Verify current agent enrollment and heartbeat before requesting checks.")
      end
      begin
        # Reuse the eligibility check used by the actual approval workflow.
        CloudActions.binding!(actor, node, "patch-check")
      rescue ArgumentError
        return base.merge(assessment: "management_unavailable", next_step: "Review node management eligibility before requesting checks.")
      end
      device = node.cloud_device
      patch = latest_receipt(device, actor, "check_patch_status", now)
      recovery = latest_receipt(device, actor, ItDeviceMaintenanceAction::RECOVERY_CHECK, now)
      assessment, step = if patch[:state] != "fresh_report"
        ["patch_evidence_#{patch[:state]}", %w[scheduled awaiting_report running awaiting_customer_consent].include?(patch[:state]) ?
          "Wait for or reconcile the existing check receipt; do not duplicate it." :
          "Prepare cloud patch-check on node ##{node.id}"]
      elsif patch[:result_status] == "warning" && patch[:available_update_count].to_i.positive?
        ["updates_reported", "Review exact package/version candidates, trusted advisories, dependencies, service impact and recovery before preparing any patch."]
      elsif patch[:result_status] == "ok" && patch[:available_update_count] == 0
        ["no_updates_in_report", "No updates in the reported catalog; refresh and review security advisories before accepting compliance."]
      else
        ["patch_inventory_inconclusive", "Review the endpoint patch inventory source before relying on it."]
      end
      base.merge(assessment: assessment, patch_evidence: patch, recovery_sample_evidence: recovery,
        next_step: step, recovery_step: recovery[:state] == "fresh_report" && recovery[:result_status] == "verified" ?
          "A backup sample matched its digest; verify a workload-specific recovery point before patching." :
          "Verify a recoverable workload-specific backup or VM snapshot before patching.",
        security_severity: "not_assessed", deployment_authorized: false)
    end

    def latest_receipt(device, actor, code, now)
      # Only the current enrolled identity, within the signed-in owner's scope.
      receipt = ItDeviceMaintenanceAction.where(network_managed_device: device, owner_id: actor.id, action_code: code)
        .where("created_at >= ? AND created_at <= ?", device.enrolled_at, now)
        .order(created_at: :desc, id: :desc).first
      return {state: "missing"} unless receipt

      out = {receipt_id: receipt.id, state: receipt.display_status(now: now)}
      return out unless receipt.status == "reported"
      out[:reported_at] = receipt.reported_at&.iso8601
      unless receipt.reported_at&.between?(device.enrolled_at, now) &&
          receipt.reported_at >= receipt.created_at && receipt.reported_at >= now - FRESHNESS
        return out.merge(state: "stale_report")
      end
      data = receipt.result.to_h
      out.merge!(state: "fresh_report", result_status: data["status"])
      if code == "check_patch_status" && data["available_update_count"].is_a?(Integer) &&
          data["available_update_count"].between?(0, 999_999)
        out[:available_update_count] = data["available_update_count"]
      end
      out
    end
  end
end
