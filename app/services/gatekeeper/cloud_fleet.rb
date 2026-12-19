# frozen_string_literal: true
require "ipaddr"

module Gatekeeper
  module CloudFleet
    CAPABILITY = "nevaeh.brain.lti.cloud_fleet"
    COMMAND = /\A(?:nevaeh,\s*)?(?:review|show|assess|check|analyze) (?:my |our |the )?(?:lightek )?(?:cloud fleet|cloud infrastructure)(?:\s+node\s+#?([1-9]\d{0,17}))?[.!?]?\z/i
    INACTIVE = %w[decommissioned deleting delete_failed].freeze
    LIMIT = 100
    module_function

    def authorize!(actor)
      session = Current.session
      unless Hosting::Access.super_admin?(actor) && session && session.user_id == actor.id &&
          session.connect_delegation.blank? && LightekIdentity::Mfa.enabled?(actor) && LightekIdentity::Mfa.fresh?(session)
        raise LightekPwa::Policy::Denied, "Cloud fleet management requires an active super administrator with a fresh direct authenticator session."
      end
    end

    def owned_node_by_name!(actor:, name:)
      authorize!(actor)
      matches = Hosting::Access.nodes(actor).where(owner: actor).where("LOWER(name) = ?", name.to_s.downcase).limit(2).to_a
      raise ArgumentError, "No unique owned server matches that name. Review Lightek Cloud to choose a server." unless matches.one?
      matches.first
    end

    def register_owned!(actor:, name:, address:)
      authorize!(actor)
      raise ArgumentError, "Choose a server name using letters, numbers and hyphens" unless name.to_s.match?(/\A[a-zA-Z0-9][a-zA-Z0-9-]{0,62}\z/)
      begin
        raise ArgumentError, "Enter one guest IP address" if address.to_s.include?("/")
        ip = IPAddr.new(address.to_s)
        raise ArgumentError, "Enter the guest IP, not localhost" if ip.loopback? || ip.to_i.zero?
      rescue IPAddr::InvalidAddressError
        raise ArgumentError, "Enter a valid guest IPv4 or IPv6 address"
      end
      actor.with_lock do
        raise ArgumentError, "Address already registered; link the existing node instead" if GatekeeperNode.where(ip_address: ip.to_s).where.not(status: "decommissioned").exists?
        node = GatekeeperNode.create!(owner: actor, name: name, ip_address: ip.to_s, ssh_user: "lightek-monitor",
          provider: "lightek-owned", purpose: "owned_compute", status: "unknown",
          metadata: {"cloud_registration" => "operator_registered_guest", "monitoring_only" => true})
        device = NetworkManagedDevice.create!(gatekeeper_node: node, owner: actor, name: name,
          identifier: "cloud-#{SecureRandom.uuid}", device_type: "server", management_protocol: "agent",
          status: "registered", ip_address: ip.to_s)
        token = device.rotate_enrollment_token!
        device.update!(managed_monitoring_enabled: true)
        audit!(actor, node, device, "cloud_register_owned")
        {node: node, device: device, token: token}
      end
    end

    def link!(actor:, node_id:, device_id:)
      authorize!(actor)
      node = Hosting::Access.nodes(actor).find(node_id)
      node.with_lock do
        raise ArgumentError, "Choose an active node owned by your account" unless node.owner == actor && !INACTIVE.include?(node.status)
        device = NetworkManagedDevice.where(owner: actor, device_type: "server").find(device_id)
        device.with_lock do
          raise ArgumentError, "Choose an opted-in enrolled server agent" unless device.managed_monitoring_enabled? && device.enrolled_at? && device.status != "retired"
          raise ArgumentError, "Agent already linked to another node" if device.gatekeeper_node_id.present? && device.gatekeeper_node_id != node.id
          raise ArgumentError, "Node already has a different agent" if node.cloud_device && node.cloud_device.id != device.id
          unless device.gatekeeper_node_id == node.id
            device.update!(gatekeeper_node: node)
            audit!(actor, node, device, "cloud_link_agent")
          end
        end
      end
      node
    end

    def audit!(actor, node, device, capability)
      now = Time.current
      GatekeeperOperation.create!(gatekeeper_node: node, capability: capability,
        requested_by: actor.email_address, parameters: {"device_id" => device.id},
        result: {"binding" => "operator_registered", "remote_execution" => false},
        status: "succeeded", started_at: now, completed_at: now)
    end

    def snapshot(actor:, node_id: nil, now: Time.current)
      authorize!(actor)
      scope = Hosting::Access.nodes(actor)
      scope = scope.where(id: scope.find(node_id).id) if node_id
      total = scope.count
      groups = scope.group(:compute_provider_id, :provider).count
      slugs = ComputeProvider.where(id: groups.keys.map(&:first).compact.uniq).pluck(:id, :slug).to_h
      providers = groups.each_with_object(Hash.new(0)) { |((id, label), count), h| h[slugs[id] || label.presence || "unclassified"] += count }
      rows = scope.includes(:compute_provider, cloud_device: :owner).order(:id).limit(LIMIT).map { |node| project(node, now) }
      {status: "cloud_fleet_review", as_of: now.iso8601, total_nodes: total,
        provider_counts: providers, status_counts: scope.group(:status).count, nodes: rows,
        additional_nodes: total > LIMIT, authorization: "read_only", provider_requests_sent: false,
        production_changes: false, recommendations: recommendations(rows)}
    end

    def project(node, now)
      device = node.cloud_device
      evidence = if INACTIVE.include?(node.status)
        {status: "inactive_node"}
      elsif !device
        {status: "not_linked"}
      elsif node.owner_type != "User" || device.owner_id.blank? || device.owner_id != node.owner_id || device.device_type != "server"
        {status: "binding_mismatch"}
      elsif !device.managed_monitoring_enabled? || !device.enrolled_at? || !LightekPeople::LifecycleAccess.active?(device.owner)
        {status: "monitoring_unavailable"}
      elsif device.status != "active" || !device.last_seen_at&.between?(now - NetworkManagedDevice::HEARTBEAT_TIMEOUT, now) ||
          !device.health_telemetry_at&.between?(now - 15.minutes, now) || device.health_telemetry_at < device.enrolled_at
        {status: "stale_or_offline"}
      else
        begin
          metrics = ItServices::DeviceTelemetry.normalize!(device.health_telemetry.to_h).slice("cpu_percent", "memory_percent", "disk_percent")
          metrics.key?("cpu_percent") && metrics.key?("memory_percent") ?
            {status: "agent_reported", observed_at: device.health_telemetry_at.iso8601, metrics: metrics} : {status: "incomplete_metrics"}
        rescue ArgumentError
          {status: "incomplete_metrics"}
        end
      end
      {id: node.id, name: node.name, provider: node.compute_provider&.slug || node.provider.presence || "unclassified",
        recorded_state: node.status, last_provider_check: node.last_healthcheck_at&.iso8601,
        telemetry: evidence, management_path: Rails.application.routes.url_helpers.dashboard_server_path(node)}
    end

    def recommendations(rows)
      rows.filter_map do |row|
        next if INACTIVE.include?(row[:recorded_state])
        telemetry = row.fetch(:telemetry)
        if telemetry[:status] != "agent_reported"
          {node_id: row[:id], action: "verify_monitoring", reason: telemetry[:status]}
        elsif telemetry.fetch(:metrics).values.any? { |value| value >= 85 }
          {node_id: row[:id], action: "investigate_sustained_utilization", reason: "One sample is at least 85%; investigate before changing capacity."}
        end
      end
    end

    def describe(result)
      lines = ["Gatekeeper has #{result.fetch(:total_nodes)} registered servers. Recorded states and agent-reported telemetry are separate."]
      result.fetch(:nodes).each do |row|
        metrics = row.dig(:telemetry, :metrics)&.map { |key, value| "#{key.delete_suffix('_percent')} #{value}%" }&.join(", ")
        lines << "Node ##{row[:id]} #{row[:name]} (#{row[:provider]}): #{row[:recorded_state]}; #{metrics || row.dig(:telemetry, :status)}."
      end
      lines << "Only the first #{LIMIT} nodes are shown; request a node by ID." if result[:additional_nodes]
      lines << "No server purchases, power changes, deployments or remote commands were authorized."
      lines.join("\n")
    end
  end
end
