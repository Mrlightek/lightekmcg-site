# frozen_string_literal: true
require "open3"
require "rbconfig"

module Gatekeeper
  module LocalUtmProvisioning
    KEY = "native_local_utm"
    EXPIRES = 15.minutes
    module_function

    def enabled?(actor)
      Rails.env.development? && RbConfig::CONFIG["host_os"].include?("darwin") &&
        ENV["LIGHTEK_UTM_LOCAL_ENABLED"] == "1" && actor &&
        ENV["LIGHTEK_UTM_OWNER_ID"] == actor.id.to_s
    end

    def authorize!(actor)
      CloudFleet.authorize!(actor)
      raise ArgumentError, "Local UTM provisioning is not configured for this development owner." unless enabled?(actor)
    end

    def scope(actor)
      ProvisioningRequest.where(owner: actor).where("metadata -> 'native_local_utm' IS NOT NULL")
    end

    def host_call(operation, plan = nil)
      keys = %w[HOME PATH USER LOGNAME LANG TMPDIR LIGHTEK_UTM_LOCAL_ENABLED LIGHTEK_UTM_IMAGE LIGHTEK_UTM_IMAGE_SHA256 LIGHTEK_UTM_QEMU_IMG LIGHTEK_UTM_SSH_PUBLIC_KEY LIGHTEK_UTM_BOOTSTRAP_CA]
      env = ENV.to_h.slice(*keys)
      python = ENV.fetch("LIGHTEK_UTM_PYTHON", "/usr/bin/python3")
      raise ArgumentError, "Configure an absolute Python executable." unless python.start_with?("/") && File.executable?(python)
      stdout, _, status = Open3.capture3(env, python, "-I", Rails.root.join("packages/lightek-utm/host.py").to_s,
        operation, stdin_data: plan ? JSON.generate(plan) : "", unsetenv_others: true)
      raise ArgumentError, "Local UTM operation incomplete. Review the host before retrying." unless status.success?
      JSON.parse(stdout)
    rescue SystemCallError, JSON::ParserError
      raise ArgumentError, "Local UTM host check failed."
    end

    def prepare!(actor:, label:, memory_mib:, disk_gib:, cpu_count:, request_key:, enroll: false)
      authorize!(actor)
      raise ArgumentError, "Use a 3–32 character lowercase server name." unless label.to_s.match?(/\A[a-z0-9][a-z0-9-]{2,31}\z/)
      raise ArgumentError, "Invalid request identity." unless request_key.to_s.match?(/\A[0-9a-f-]{36}\z/i)
      plan = {"label" => label, "memory_mib" => Integer(memory_mib), "disk_gib" => Integer(disk_gib), "cpu_count" => Integer(cpu_count)}
      raise ArgumentError, "Choose 1–4 GiB RAM, 10–64 GiB disk, and 1–4 CPUs." unless
        (1024..4096).cover?(plan["memory_mib"]) && (10..64).cover?(plan["disk_gib"]) && (1..4).cover?(plan["cpu_count"])
      enrollment_config = enroll ? LocalUtmEnrollment.configuration! : nil
      evidence = host_call("preflight")
      raise ArgumentError, "Requested resources exceed the host budget." unless
        plan["memory_mib"] <= evidence.fetch("host_memory_mib") / 2 &&
        plan["disk_gib"] * 1024**3 >= evidence.fetch("image_virtual_bytes") &&
        evidence.fetch("free_disk_gib") >= 2 * plan["disk_gib"] + 2
      plan["image_sha256"] = evidence.fetch("image_sha256")
      plan["ssh_key_sha256"] = evidence.fetch("ssh_key_sha256")
      actor.with_lock do
        prior = scope(actor).where("metadata -> 'native_local_utm' ->> 'request_key' = ?", request_key).first
        if prior
          raise ArgumentError, "Request identity already used." unless prior.metadata.fetch(KEY).fetch("plan") == plan && prior.metadata.dig(KEY, "enrollment_config") == enrollment_config
          return prior
        end
        if GatekeeperNode.exists?(name: label) || ProvisioningRequest.where(node_label: label).where.not(execution_status: "cancelled").exists?
          raise ArgumentError, "A server or request already has this name."
        end
        ProvisioningRequest.create!(owner: actor, requested_node_count: 1, node_label: label,
          selected_region: "local-mac", selected_plan: "utm", selected_image: "lightek-cloud",
          estimated_monthly_cost_cents: 0, approval_status: "pending", execution_status: "awaiting_approval",
          approval_reason: "Explicit local owner approval required",
          metadata: {KEY => {"plan" => plan, "host" => evidence, "request_key" => request_key,
            "enrollment_config" => enrollment_config, "expires_at" => (Time.current + EXPIRES).iso8601}})
      end
    end

    def approve!(actor:, request:, confirmation:)
      authorize!(actor)
      request.with_lock do
        data = request.metadata.fetch(KEY)
        raise ArgumentError, "Request is no longer pending." unless request.owner == actor &&
          request.approval_status == "pending" && request.execution_status == "awaiting_approval"
        raise ArgumentError, "Confirm the exact server name before expiration." unless
          confirmation == request.node_label && Time.iso8601(data.fetch("expires_at")).future?
        request.update!(approval_status: "approved", execution_status: "queued",
          approved_by: actor.email_address, approved_at: Time.current,
          metadata: request.metadata.deep_merge(KEY => {"session_id" => Current.session.id}))
      end
      Gatekeeper::LocalUtmJob.perform_later(request.id)
    end

    def execute!(request)
      data = request.metadata.fetch(KEY)
      actor = request.owner
      session = Session.find_by(id: data["session_id"], user_id: actor.id)
      claimed = false
      Current.set(session: session) do
        request.with_lock do
          return unless request.execution_status == "queued" && request.approval_status == "approved"
          claimed = true
          authorize!(actor)
          raise ArgumentError, "Approval expired." unless Time.iso8601(data.fetch("expires_at")).future?
          request.update!(execution_status: "provisioning")
        end
        evidence = host_call("preflight")
        %w[image_sha256 image_virtual_bytes ssh_key_sha256 utm_version].each do |field|
          raise ArgumentError, "Reviewed host configuration changed." unless evidence.fetch(field) == data.fetch("host").fetch(field)
        end
        bootstrap = LocalUtmEnrollment.issue!(request)
        result = host_call("create", data.fetch("plan").merge("request_id" => request.id).merge(bootstrap))
        raise ArgumentError, "Unexpected host receipt." unless result["request_id"] == request.id &&
          result["vm_id"].to_s.match?(/\A[0-9a-f-]{36}\z/) && %w[starting started].include?(result["state"]) &&
          result["guest_enrollment_verified"] == false
        request.update!(execution_status: "succeeded", metadata: request.metadata.deep_merge(KEY => {"receipt" => result}))
      end
    rescue StandardError
      if claimed
        request.update!(execution_status: "failed", metadata: request.metadata.deep_merge(KEY => {
          "failure" => "Creation was not verified. Inspect UTM; do not retry an uncertain allocation."}))
      else
        raise
      end
    end

    def cancel!(actor:, request:)
      authorize!(actor)
      request.with_lock do
        raise ArgumentError, "Only pending requests can be cancelled." unless request.owner == actor &&
          request.approval_status == "pending" && request.execution_status == "awaiting_approval"
        request.update!(approval_status: "rejected", execution_status: "cancelled")
      end
    end

    def summary(request)
      {status: "local_utm_request", provisioning_request_id: request.id, approval_status: request.approval_status,
        execution_status: request.execution_status, enrollment_status: LocalUtmEnrollment.status(request),
        agent_enrollment_verified: LocalUtmEnrollment.status(request) == "verified", node_id: request.gatekeeper_node_id,
        review_path: Rails.application.routes.url_helpers.dashboard_local_utm_request_path(request)}
    end
  end
end

