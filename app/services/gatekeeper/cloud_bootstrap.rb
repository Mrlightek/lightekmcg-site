# frozen_string_literal: true
require "base64"
require "digest"
require "securerandom"
require "uri"
require "ipaddr"
require "yaml"

module Gatekeeper
  module CloudBootstrap
    KEY = "native_cloud_bootstrap"
    TTL = 30.minutes
    class Denied < StandardError; end
    class Pending < StandardError; end
    module_function

    def configuration!
      endpoint = ENV["LIGHTEK_CLOUD_AGENT_ENDPOINT"].to_s
      package = ENV["LIGHTEK_CLOUD_AGENT_PACKAGE_URL"].to_s
      sha = ENV["LIGHTEK_CLOUD_AGENT_PACKAGE_SHA256"].to_s
      unless valid_https?(endpoint) && URI.parse(endpoint).path == "/gatekeeper/device" &&
          valid_https?(package) && sha.match?(/\A[0-9a-f]{64}\z/)
        raise ArgumentError, "Automatic enrollment requires a reviewed HTTPS endpoint and agent package SHA256"
      end
      {"endpoint" => endpoint, "package" => package, "sha256" => sha}
    end

    def valid_https?(value)
      uri = URI.parse(value)
      uri.scheme == "https" && uri.host.present? && !uri.userinfo && !uri.query && !uri.fragment &&
        value.match?(/\Ahttps:\/\/[A-Za-z0-9.:-]+\/[A-Za-z0-9._\/~+-]+\z/)
    rescue URI::InvalidURIError
      false
    end

    def selected?(request)
      request.metadata.to_h.dig(CloudProvisioning::KEY, "inputs", "enroll") == "and enroll"
    end

    # Called only after the existing irrevocable allocation claim. Store only
    # a digest; the agent token never appears in provider user data.
    def allocation_options!(request)
      return {} unless selected?(request)
      config = configuration!
      raise ArgumentError, "Enrollment configuration changed" unless request.metadata.dig(CloudProvisioning::KEY, "bootstrap_config") == config
      token = SecureRandom.hex(32)
      request.with_lock do
        unless request.approval_status == "approved" && request.execution_status == "provisioning" &&
            request.metadata["allocation_attempted"] == true && !request.metadata.key?(KEY)
          raise ArgumentError, "Bootstrap requires a newly claimed allocation"
        end
        request.update!(metadata: request.metadata.merge(KEY => {"digest" => Digest::SHA256.hexdigest(token),
          "expires_at" => (Time.current + TTL).iso8601, "state" => "waiting_for_instance"}))
      end
      payload = config.merge("request_id" => request.id, "bootstrap_token" => token)
      script = Rails.root.join("packages/lightek-linux/cloud-bootstrap.py").read
      config_path = "/root/.lightek-bootstrap.json"
      cloud = {"write_files" => [
        {"path" => config_path, "permissions" => "0600", "content" => payload.to_json},
        {"path" => "/root/.lightek-bootstrap.py", "permissions" => "0700", "content" => script}],
        "runcmd" => [["/usr/bin/python3", "-I", "/root/.lightek-bootstrap.py", config_path]]}
      {metadata: {user_data: Base64.strict_encode64("#cloud-config\n" + YAML.dump(cloud))}}
    end

    def exchange!(request_id:, token:, remote_ip:)
      raise Denied unless token.to_s.match?(/\A[0-9a-f]{64}\z/)
      request = ProvisioningRequest.find_by(id: request_id)
      raise Denied unless request
      request.with_lock do
        data = request.metadata.to_h[KEY]
        raise Denied unless selected?(request) && request.approval_status == "approved" &&
          data.is_a?(Hash) && data["state"] == "waiting_for_instance" &&
          data["digest"].is_a?(String) && ActiveSupport::SecurityUtils.secure_compare(data["digest"], Digest::SHA256.hexdigest(token)) &&
          Time.iso8601(data.fetch("expires_at")) > Time.current
        raise Pending if request.execution_status == "provisioning"
        node = request.gatekeeper_node
        raise Denied unless request.execution_status == "succeeded" && request.owner_type == "User" &&
          LightekPeople::LifecycleAccess.active?(request.owner) && node && node.owner == request.owner &&
          node.compute_provider_id == request.compute_provider_id &&
          node.provider_resource_id == request.metadata["provider_resource_id"] &&
          node.metadata["provisioning_request_id"] == request.id &&
          !CloudFleet::INACTIVE.include?(node.status)
        raise Denied unless [node.ip_address, node.public_ipv6].compact.any? { |ip| IPAddr.new(ip.to_s) == IPAddr.new(remote_ip.to_s) }
        node.with_lock do
          raise Denied if node.cloud_device
          device = NetworkManagedDevice.create!(gatekeeper_node: node, owner: request.owner, name: node.name,
            identifier: "cloud-#{SecureRandom.uuid}", device_type: "server", management_protocol: "agent",
            status: "registered", ip_address: node.ip_address)
          credential = device.rotate_enrollment_token!
          device.update!(managed_monitoring_enabled: true)
          request.update!(metadata: request.metadata.merge(KEY => data.except("digest").merge(
            "state" => "credentials_issued", "device_id" => device.id, "issued_at" => Time.current.iso8601)))
          {"identifier" => device.identifier, "token" => credential}
        end
      end
    rescue IPAddr::InvalidAddressError, KeyError, ArgumentError
      raise Denied
    end

    # Renew only an expired, unconsumed bootstrap on the original allocated node.
    # Never call the provider or rotate an existing agent credential in this flow.
    def repairable?(request)
      node = request.gatekeeper_node
      state = request.metadata.to_h[KEY]
      selected?(request) && request.approval_status == "approved" &&
        request.execution_status == "succeeded" && request.destroyed_at.blank? &&
        request.owner_type == "User" && node && node.owner == request.owner &&
        node.compute_provider_id == request.compute_provider_id &&
        node.provider_resource_id.present? && node.provider_resource_id == request.metadata["provider_resource_id"] &&
        node.metadata["provisioning_request_id"] == request.id && !CloudFleet::INACTIVE.include?(node.status) &&
        state.is_a?(Hash) && state["state"] == "waiting_for_instance" &&
        Time.iso8601(state.fetch("expires_at")) <= Time.current && !node.cloud_device
    rescue KeyError, ArgumentError
      false
    end

    def renew!(actor:, request:, confirmation:)
      CloudProvisioning.authorize_request!(actor, request)
      request.with_lock do
        CloudProvisioning.authorize_request!(actor, request)
        raise ArgumentError, "Use the exact server label to confirm enrollment repair" unless confirmation == request.node_label
        raise ArgumentError, "Only expired unconsumed enrollment can be renewed" unless repairable?(request)
        config = configuration!
        raise ArgumentError, "Enrollment configuration changed; contact the administrator" unless request.metadata.dig(CloudProvisioning::KEY, "bootstrap_config") == config
        node = request.gatekeeper_node
        node.with_lock do
          raise ArgumentError, "Server binding or enrollment changed" unless repairable?(request)
          token = SecureRandom.hex(32)
          now = Time.current
          data = request.metadata.fetch(KEY)
          request.update!(metadata: request.metadata.merge(KEY => data.merge(
            "digest" => Digest::SHA256.hexdigest(token), "expires_at" => (now + TTL).iso8601,
            "renewed_at" => now.iso8601)))
          GatekeeperOperation.create!(gatekeeper_node: node, capability: "cloud_bootstrap_renewal",
            requested_by: actor.email_address, parameters: {"provisioning_request_id" => request.id},
            result: {"expires_at" => (now + TTL).iso8601, "provider_request_sent" => false},
            status: "succeeded", started_at: now, completed_at: now)
          config.merge("request_id" => request.id, "bootstrap_token" => token)
        end
      end
    end

    def status(request)
      return "not_requested" unless selected?(request)
      state = request.metadata.to_h[KEY]
      return "awaiting_allocation" unless state
      if state["state"] == "credentials_issued"
        node = request.gatekeeper_node
        return "verified" if node && node.cloud_device&.id == state["device_id"] &&
          CloudFleet.project(node, Time.current).dig(:telemetry, :status) == "agent_reported"
        return "credentials_issued_awaiting_fresh_telemetry"
      end
      return "expired_repair_required" if Time.iso8601(state.fetch("expires_at")) <= Time.current
      state.fetch("state")
    end
  end
end
