# frozen_string_literal: true

module Gatekeeper
  # A native command creates a review receipt. Only a fresh direct operator
  # confirmation can claim it; ambiguous upstream outcomes are never retried.
  module CloudActions
    COMMAND = /\A(?:nevaeh,\s*)?prepare cloud (start|stop|restart|inventory|patch-check|backup-check|deploy-patch) (?:on )?node\s+#?([1-9]\d{0,17})(?: target ([a-z0-9][a-z0-9+.-]{1,127}=[0-9][a-zA-Z0-9.+:~\-]{0,127}))?[.!?]?\z/i
    POWER = {"start" => "start_node", "stop" => "shutdown_node", "restart" => "reboot_node"}.freeze
    CHECKS = {"inventory" => "refresh_inventory", "patch-check" => "check_patch_status", "backup-check" => "check_backup_status"}.freeze
    PATCH = "deploy-patch"
    CAPABILITY = "nevaeh.brain.lti.cloud_action"
    RECORD = "cloud_action_review"
    module_function

    def prepare!(actor:, node_id:, action:, request_key:, patch_target: nil)
      CloudFleet.authorize!(actor)
      raise ArgumentError, "Invalid request identity" unless request_key.to_s.match?(/\A[0-9a-f-]{36}\z/i)
      node = Hosting::Access.nodes(actor).find(node_id)
      actor.with_lock do
        node.with_lock do
          binding = binding!(actor, node, action, patch_target: patch_target)
          prior = GatekeeperOperation.where(capability: RECORD, requested_by: actor.email_address)
            .where("parameters ->> 'request_key' = ?", request_key).first
          if prior
            raise ArgumentError, "Request identity was already used for another action" unless prior.gatekeeper_node_id == node.id && prior.parameters["action"] == action && prior.parameters["patch_target"] == patch_target
            return prior
          end
          GatekeeperOperation.create!(gatekeeper_node: node, capability: RECORD, requested_by: actor.email_address,
            status: "queued", parameters: binding.merge("action" => action, "request_key" => request_key, "actor_id" => actor.id),
            result: {"state" => "awaiting_owner_approval"})
        end
      end
    end

    def binding!(actor, node, action, patch_target: nil)
      if action == PATCH
        raise ArgumentError, "Use an exact package=version target" unless patch_target.is_a?(String) && ItDeviceMaintenanceAction::PATCH_TARGET.match?(patch_target)
        raise ArgumentError, "Patch preparation is limited to owned non-production nodes" unless node.provider == "lightek-owned" && node.compute_provider_id.nil? && node.metadata.to_h["role"] != "production"
      elsif patch_target
        raise ArgumentError, "Unexpected patch target"
      end
      raise ArgumentError, "Choose an account-owned server available for management" unless node.owner == actor &&
        !node.local? && node.metadata.to_h["local_node"] != true && !%w[decommissioned deleting delete_failed provisioning].include?(node.status)
      binding = {"node_id" => node.id, "node_name" => node.name, "owner_id" => node.owner_id, "address" => node.ip_address}
      if POWER.key?(action)
        provider = node.compute_provider
        raise ArgumentError, "Provider power control is not available" unless provider&.status == "active" &&
          provider.health_status == "healthy" && %w[linode ssdnodes].include?(provider.slug) && provider.adapter_type == "builtin" &&
          provider.adapter_class.blank? && provider.capability?(POWER.fetch(action)) && node.provider_resource_id.to_s.match?(/\A[1-9]\d{0,17}\z/)
        if action != "start"
          # Do not interrupt registered workloads until a separate drain and
          # maintenance-window workflow is implemented.
          busy = node.gatekeeper_projects.exists? || GatekeeperInstallation.where(gatekeeper_node: node, enabled: true).exists? ||
            GatekeeperHostedApplication.where(gatekeeper_node: node).where.not(status: "deleted").exists? ||
            GatekeeperApplicationLaunch.where(gatekeeper_node: node).where.not(status: "deleted").exists? ||
            LightekPwa::SharedPool.where(node: node).exists? || node.metadata.to_h["role"] == "production"
          raise ArgumentError, "Server has registered workloads or is production; drain it through an authorized maintenance workflow first" if busy
        end
        binding.merge("provider_id" => provider.id, "resource_id" => node.provider_resource_id.to_s)
      elsif CHECKS.key?(action) || action == PATCH
        if action == PATCH
          busy = node.gatekeeper_projects.exists? || GatekeeperInstallation.where(gatekeeper_node: node, enabled: true).exists? ||
            GatekeeperHostedApplication.where(gatekeeper_node: node).where.not(status: "deleted").exists? ||
            GatekeeperApplicationLaunch.where(gatekeeper_node: node).where.not(status: "deleted").exists? ||
            LightekPwa::SharedPool.where(node: node).exists?
          raise ArgumentError, "Patch preparation requires an idle owned lab node" if busy
        end
        device = node.cloud_device
        raise ArgumentError, "Fresh opted-in agent telemetry is required" unless device && device.owner_id == actor.id &&
          CloudFleet.project(node, Time.current).dig(:telemetry, :status) == "agent_reported"
        binding.merge("device_id" => device.id, "enrolled_at" => device.enrolled_at.iso8601(6)).tap do |bound|
          bound["patch_target"] = patch_target if action == PATCH
        end
      else
        raise ArgumentError, "Unsupported cloud action"
      end
    end

    def confirm!(actor:, operation_id:, confirmation:)
      CloudFleet.authorize!(actor)
      op = GatekeeperOperation.where(capability: RECORD, requested_by: actor.email_address).find(operation_id)
      claimed = false
      op.with_lock do
        params = op.parameters.to_h
        raise ArgumentError, "This action is not awaiting approval" unless op.status == "queued" &&
          op.result["state"] == "awaiting_owner_approval" && params["actor_id"] == actor.id
        raise ArgumentError, "Approval expired; prepare a fresh action" unless op.created_at >= 15.minutes.ago
        raise ArgumentError, "Type the exact action, server name and target if shown" unless confirmation == confirmation_phrase(params)
        op.update!(status: "running", started_at: Time.current, result: {"state" => "claimed", "approved_by_id" => actor.id})
      end
      claimed = true
      node = op.gatekeeper_node
      node.with_lock do
        params = op.parameters
        action = params.fetch("action")
        current = binding!(actor, node, action, patch_target: params["patch_target"])
        raise ArgumentError, "Server binding changed; prepare a new action" unless current == params.except("action", "request_key", "actor_id")
        if POWER.key?(action)
          raise ArgumentError, "Another server operation is running" if node.gatekeeper_operations.where(status: "running").where.not(id: op.id).exists?
          provider = node.compute_provider
          adapter = provider.adapter(requested_by: actor.email_address, operation_id: op.id)
          resource = adapter.node(current.fetch("resource_id"))
          raise ArgumentError, "Provider resource identity differs" unless resource.fetch("id").to_s == current.fetch("resource_id") &&
            Array(resource["ipv4"]).map(&:to_s).include?(node.ip_address.to_s)
          adapter.public_send(POWER.fetch(action), current.fetch("resource_id"))
          receipt = {"state" => "provider_request_accepted", "live_state_verified" => false}
        elsif action == PATCH
          maintenance = ItServices::EndpointMaintenance.approve!(device: node.cloud_device, actor: actor,
            code: ItDeviceMaintenanceAction::PATCH_DEPLOYMENT, patch_target: params.fetch("patch_target"),
            scheduled_at: (Time.current + 2.minutes).iso8601)
          receipt = {"state" => "agent_patch_approved_pending_consent", "maintenance_action_id" => maintenance.id, "live_state_verified" => false}
        else
          maintenance = ItServices::EndpointMaintenance.approve!(device: node.cloud_device, actor: actor, code: CHECKS.fetch(action))
          receipt = {"state" => "agent_check_approved", "maintenance_action_id" => maintenance.id, "live_state_verified" => false}
        end
        op.update!(status: "succeeded", completed_at: Time.current, result: receipt.merge("approved_by_id" => actor.id))
      end
      op
    rescue StandardError => error
      if claimed
        op.update!(status: "failed", completed_at: Time.current, error_class: error.class.name,
          result: {"state" => "outcome_unverified", "retry_automatically" => false})
        return op
      end
      raise
    end

    def confirmation_phrase(params)
      [params.fetch("action"), params.fetch("node_name"), params["patch_target"]].compact.join(" ")
    end

    def summary(op)
      {status: "cloud_action_review", operation_id: op.id, action: op.parameters.fetch("action"), node_id: op.gatekeeper_node_id,
        state: op.result.fetch("state"), execution_status: op.status,
        review_path: Rails.application.routes.url_helpers.dashboard_cloud_fleet_path(anchor: "cloud-action-#{op.id}")}
    end
  end
end
