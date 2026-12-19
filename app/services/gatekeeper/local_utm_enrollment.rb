# frozen_string_literal: true

require "digest"
require "ipaddr"
require "securerandom"

module Gatekeeper
  # The local NAT source is shared, not a provider-assigned instance IP.
  # Separate, explicitly selected development-only trust contract.
  module LocalUtmEnrollment
    KEY = "native_local_utm_enrollment"
    PRIVATE_NETWORKS = %w[10.0.0.0/8 172.16.0.0/12 192.168.0.0/16].map { |cidr| IPAddr.new(cidr) }.freeze
    module_function

    def configuration!
      config = CloudBootstrap.configuration!
      source = ENV.fetch("LIGHTEK_UTM_BOOTSTRAP_SOURCE_IP", "")
      subnet = ENV.fetch("LIGHTEK_UTM_GUEST_SUBNET", "")
      ip = IPAddr.new(source)
      network = IPAddr.new(subnet)
      unless !source.include?("/") && subnet.include?("/") && network.ipv4? &&
          (16..30).cover?(network.prefix) && PRIVATE_NETWORKS.any? { |range| range.include?(network) }
        raise ArgumentError, "Configure an exact bootstrap source IP and private UTM guest subnet."
      end
      config = config.merge("source_ip" => ip.to_s, "guest_subnet" => "#{network}/#{network.prefix}")
      if (ca = ENV["LIGHTEK_UTM_BOOTSTRAP_CA"]).present?
        raise ArgumentError, "Configure an absolute reviewed PEM certificate." unless ca.start_with?("/") && File.file?(ca) && File.size(ca) <= 16_384
        config["ca_sha256"] = Digest::SHA256.file(ca).hexdigest
      end
      config
    rescue IPAddr::InvalidAddressError, SystemCallError
      raise ArgumentError, "Configure an exact bootstrap source IP and private UTM guest subnet."
    end

    def selected?(request)
      request.metadata.to_h.dig(LocalUtmProvisioning::KEY, "enrollment_config").present?
    end

    def issue!(request)
      return {} unless selected?(request)
      config = configuration!
      raise ArgumentError, "Reviewed enrollment configuration changed." unless request.metadata.dig(LocalUtmProvisioning::KEY, "enrollment_config") == config
      token = SecureRandom.hex(32)
      request.with_lock do
        raise ArgumentError, "Enrollment requires a newly approved local allocation." unless
          request.approval_status == "approved" && request.execution_status == "provisioning" &&
          !request.metadata.key?(KEY)
        request.update!(metadata: request.metadata.merge(KEY => {
          "digest" => Digest::SHA256.hexdigest(token), "expires_at" => (Time.current + CloudBootstrap::TTL).iso8601,
          "state" => "waiting_for_guest"}))
      end
      {"bootstrap" => config.except("source_ip", "guest_subnet").merge(
        "kind" => "local_utm", "request_id" => request.id, "bootstrap_token" => token)}
    end

    def exchange!(request_id:, token:, remote_ip:, guest_ip:)
      raise CloudBootstrap::Denied unless token.to_s.match?(/\A[0-9a-f]{64}\z/)
      request = ProvisioningRequest.find_by(id: request_id)
      raise CloudBootstrap::Denied unless request&.owner_type == "User"
      owner = request.owner
      raise CloudBootstrap::Denied unless owner && LocalUtmProvisioning.enabled?(owner)
      owner.with_lock do
        request.with_lock do
          config = request.metadata.dig(LocalUtmProvisioning::KEY, "enrollment_config")
          data = request.metadata.to_h[KEY]
          raise CloudBootstrap::Denied unless config && config == configuration! &&
            request.owner == owner && LightekPeople::LifecycleAccess.active?(owner) &&
            request.approval_status == "approved" && request.destroyed_at.blank? &&
            data.is_a?(Hash) && data["state"] == "waiting_for_guest" &&
            data["digest"].is_a?(String) &&
            ActiveSupport::SecurityUtils.secure_compare(data["digest"], Digest::SHA256.hexdigest(token)) &&
            Time.iso8601(data.fetch("expires_at")).future? && IPAddr.new(remote_ip.to_s) == IPAddr.new(config.fetch("source_ip"))
          address = IPAddr.new(guest_ip.to_s)
          network = IPAddr.new(config.fetch("guest_subnet"))
          raise CloudBootstrap::Denied unless !guest_ip.to_s.include?("/") && address.ipv4? && network.include?(address) &&
            ![network.to_range.first, network.to_range.last].include?(address) &&
            address.to_s != ENV["GATEKEEPER_LOCAL_NODE_IP"].to_s
          raise CloudBootstrap::Pending if request.execution_status == "provisioning"
          receipt = request.metadata.dig(LocalUtmProvisioning::KEY, "receipt")
          raise CloudBootstrap::Denied unless request.execution_status == "succeeded" &&
            receipt.is_a?(Hash) && receipt["request_id"] == request.id &&
            receipt["vm_id"].to_s.match?(/\A[0-9a-f-]{36}\z/) && %w[starting started].include?(receipt["state"]) &&
            request.gatekeeper_node.nil? && request.compute_provider_id.nil? &&
            !GatekeeperNode.exists?(name: request.node_label) &&
            !GatekeeperNode.where(ip_address: address.to_s).where.not(status: "decommissioned").exists?
          node = GatekeeperNode.create!(owner: owner, name: request.node_label, ip_address: address.to_s,
            ssh_user: "lightek-monitor", provider: "lightek-owned", purpose: "owned_compute", status: "unknown",
            metadata: {"cloud_registration" => "local_utm_bootstrap", "monitoring_only" => true,
              "provisioning_request_id" => request.id, "utm_vm_id" => receipt.fetch("vm_id")})
          device = NetworkManagedDevice.create!(gatekeeper_node: node, owner: owner, name: node.name,
            identifier: "cloud-#{SecureRandom.uuid}", device_type: "server", management_protocol: "agent",
            status: "registered", ip_address: address.to_s)
          credential = device.rotate_enrollment_token!
          device.update!(managed_monitoring_enabled: true)
          request.update!(gatekeeper_node: node, metadata: request.metadata.merge(KEY => data.except("digest").merge(
            "state" => "credentials_issued", "device_id" => device.id, "issued_at" => Time.current.iso8601)))
          GatekeeperOperation.create!(gatekeeper_node: node, capability: "local_utm_bootstrap",
            requested_by: owner.email_address, parameters: {"provisioning_request_id" => request.id, "device_id" => device.id},
            result: {"binding" => "approved_local_bootstrap", "remote_execution" => false},
            status: "succeeded", started_at: Time.current, completed_at: Time.current)
          {"identifier" => device.identifier, "token" => credential}
        end
      end
    rescue IPAddr::InvalidAddressError, KeyError, ArgumentError, ActiveRecord::RecordInvalid, ActiveRecord::RecordNotUnique
      raise CloudBootstrap::Denied
    end

    def status(request)
      return "not_requested" unless selected?(request)
      return "allocation_incomplete" if %w[failed cancelled].include?(request.execution_status)
      state = request.metadata.to_h[KEY]
      return "awaiting_allocation" unless state
      if state["state"] == "credentials_issued"
        node = request.gatekeeper_node
        return "verified" if node && node.cloud_device&.id == state["device_id"] &&
          CloudFleet.project(node, Time.current).dig(:telemetry, :status) == "agent_reported"
        return "credentials_issued_awaiting_fresh_telemetry"
      end
      return "expired_review_required" if Time.iso8601(state.fetch("expires_at")) <= Time.current
      state.fetch("state")
    end
  end
end
