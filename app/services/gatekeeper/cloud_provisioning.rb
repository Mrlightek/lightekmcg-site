# frozen_string_literal: true
require "digest"

module Gatekeeper
  # Native provisioning review. Reuses the existing request, Vault, provider
  # allocation and node-registration path; the prompt cannot authorize spend.
  module CloudProvisioning
    CAPABILITY = "nevaeh.brain.lti.cloud_provision"
    KEY = "native_cloud_provisioning"
    COMMAND = /\A(?:nevaeh,\s*)?(?:prepare|spin up|create) (?:a )?(?:cloud )?server (?<label>[a-z0-9][a-z0-9-]{2,31}) (?:on|using) (?<provider>[a-z0-9-]{2,32}) region (?<region>[a-z0-9-]{2,64}) plan (?<plan>[a-z0-9-]{2,64}) image (?<image>[a-z0-9\/._-]{2,100}) (?:monthly )?budget (?<budget>[1-9]\d{0,5}) cents(?: (?<enroll>and enroll))?\z/i
    HELP = /\A(?:nevaeh,\s*)?(?:(?:i (?:want|need) to|help me|can you|please) )?(?:prepare|spin up|create|provision|set up) (?:a |an |new )?(?:new )?(?:cloud )?server\b/i
    EXPIRES = 15.minutes
    module_function

    def prepare!(actor:, inputs:, request_key:)
      CloudFleet.authorize!(actor)
      raise ArgumentError, "Invalid request identity" unless request_key.to_s.match?(/\A[0-9a-f-]{36}\z/i)
      data = inputs.transform_keys(&:to_s).compact
      raise ArgumentError, "Provide exact server fields" unless [%w[budget image label plan provider region], %w[budget enroll image label plan provider region]].include?(data.keys.sort)
      raise ArgumentError, "Invalid enrollment option" if data.key?("enroll") && data["enroll"] != "and enroll"
      data["budget"] = Integer(data.fetch("budget"))
      raise ArgumentError, "Invalid server specification" unless COMMAND.match?(
        "Spin up server #{data.fetch('label')} on #{data.fetch('provider')} region #{data.fetch('region')} plan #{data.fetch('plan')} image #{data.fetch('image')} budget #{data.fetch('budget')} cents")
      raise ArgumentError, "Only Linode allocation is currently supported; SSD Nodes and UTM require verified provisioning adapters" unless data["provider"] == "linode"
      raise ArgumentError, "Budget must be an explicit positive monthly amount in cents" unless (1..999_999).cover?(data.fetch("budget"))
      provider = ComputeProvider.find_by(slug: "linode")
      validate_provider!(provider)
      fingerprint = provider_fingerprint(provider)
      bootstrap_config = CloudBootstrap.configuration! if data["enroll"]
      estimate = quote!(provider, actor, data)
      actor.with_lock do
        provider.with_lock do
          validate_provider!(provider)
          raise ArgumentError, "Provider configuration changed during quote" unless provider_fingerprint(provider) == fingerprint
          prior = ProvisioningRequest.where(owner: actor).where("metadata -> '#{KEY}' ->> 'request_key' = ?", request_key).first
          if prior
            raise ArgumentError, "Request identity already used for another server" unless prior.metadata.fetch(KEY).fetch("inputs") == data
            return prior
          end
          label = data.fetch("label")
          if GatekeeperNode.exists?(name: label) || ProvisioningRequest.where(node_label: label).where.not(execution_status: "cancelled").exists?
            raise ArgumentError, "A server or provisioning request already holds this label"
          end
          ProvisioningRequest.create!(owner: actor, compute_provider: provider, requested_node_count: 1,
            selected_region: data.fetch("region"), selected_plan: data.fetch("plan"), selected_image: data.fetch("image"),
            node_label: label, estimated_monthly_cost_cents: estimate, approval_status: "pending",
            execution_status: "awaiting_approval", approval_reason: "Explicit owner review required",
            metadata: {KEY => {"inputs" => data, "request_key" => request_key, "actor_id" => actor.id,
              "provider_id" => provider.id, "provider_fingerprint" => fingerprint, "quote_cents" => estimate, "quoted_at" => Time.current.iso8601, "bootstrap_config" => bootstrap_config}})
        end
      end
    end

    # The visual guide and native quote use the same reviewed catalog boundary.
    def catalog!(actor:, provider: ComputeProvider.find_by(slug: "linode"), region: nil)
      CloudFleet.authorize!(actor)
      validate_provider!(provider)
      Compute::LinodeCatalogService.call(provider: provider, requested_by: actor.email_address, region: region)
    rescue Compute::LinodeCatalogService::WrongProvider, Compute::LinodeCatalogService::NoMatchingPlan,
      Compute::Provider::ConfigurationError, Compute::Provider::UnsupportedCapability,
      Compute::Providers::HttpSupport::RequestError, LightekVault::Service::AccessDenied,
      Net::OpenTimeout, Net::ReadTimeout, SocketError
      raise ArgumentError, "Provider catalog unavailable; verify the configured provider and Vault access"
    end

    def quote!(provider, actor, data)
      catalog = catalog!(actor: actor, provider: provider, region: data.fetch("region"))
      plan = catalog.fetch("plans").find { |row| row["id"] == data.fetch("plan") }
      region = catalog.fetch("regions").any? { |row| row["id"] == data.fetch("region") && row["status"] == "ok" }
      image = catalog.fetch("images").any? { |row| row["id"] == data.fetch("image") && row["status"] == "available" }
      if data["enroll"]
        region = region && catalog.fetch("regions").any? { |row| row["id"] == data["region"] && Array(row["capabilities"]).include?("Metadata") }
        image = image && data["image"] == "linode/ubuntu24.04" && catalog.fetch("images").any? { |row| row["id"] == data["image"] && Array(row["capabilities"]).include?("cloud-init") }
        raise ArgumentError, "Automatic enrollment currently requires Ubuntu 24.04 and a cloud-init capable region" unless region && image
      end
      amount = plan && plan["monthly_cents"]
      unless region && image && amount.is_a?(Integer) && amount.positive? && amount <= data.fetch("budget")
        raise ArgumentError, "The selected region, image or plan is unavailable, unpriced or above your monthly budget"
      end
      amount
    end

    def validate_provider!(provider)
      unless provider&.slug == "linode" && provider.status == "active" && provider.health_status == "healthy" &&
          provider.adapter_type == "builtin" && [nil, "Gatekeeper::Compute::Providers::LinodeAdapter"].include?(provider.adapter_class.presence) &&
          provider.capability?("provision_node") && provider.credential_configured?
        raise ArgumentError, "An active, healthy Linode provider with verified provisioning capability is required"
      end
    end

    def provider_fingerprint(provider)
      Digest::SHA256.hexdigest([provider.id, provider.slug, provider.adapter_type, provider.adapter_class,
        provider.api_base_url, provider.credential_secret_slug].to_json)
    end

    def request_by_name!(actor:, label:)
      CloudFleet.authorize!(actor)
      request = ProvisioningRequest.where(owner: actor, node_label: label.downcase)
        .where("metadata -> 'native_cloud_provisioning' IS NOT NULL").order(id: :desc).first
      raise ArgumentError, "No server setup request matches that name in your account." unless request
      authorize_request!(actor, request)
      request
    end

    def quote_expired?(request, now: Time.current)
      quoted_at = request.metadata.to_h.dig(KEY, "quoted_at")
      !quoted_at.is_a?(String) || Time.iso8601(quoted_at) < now - EXPIRES
    rescue ArgumentError
      true
    end

    def authorize_request!(actor, request)
      CloudFleet.authorize!(actor)
      data = request.metadata.to_h.fetch(KEY) { raise ArgumentError, "Not a native provisioning request" }
      raise ArgumentError, "Provisioning request belongs to another owner" unless request.owner == actor && data["actor_id"] == actor.id
      data
    end

    def validate_binding!(actor, request)
      data = authorize_request!(actor, request)
      inputs = data.fetch("inputs")
      validate_provider!(request.compute_provider)
      if inputs["enroll"] && data["bootstrap_config"] != CloudBootstrap.configuration!
        raise ArgumentError, "Enrollment configuration changed; prepare a new request"
      end
      unless request.compute_provider_id == data.fetch("provider_id") && provider_fingerprint(request.compute_provider) == data.fetch("provider_fingerprint") &&
          request.node_label == inputs.fetch("label") && request.selected_region == inputs.fetch("region") &&
          request.selected_plan == inputs.fetch("plan") && request.selected_image == inputs.fetch("image") &&
          request.requested_node_count == 1 && request.estimated_monthly_cost_cents == data.fetch("quote_cents") &&
          !quote_expired?(request)
        raise ArgumentError, "Provisioning quote expired or configuration changed; prepare a new request"
      end
      data
    end

    def approve_and_execute!(actor:, request:, confirmation:)
      data = validate_binding!(actor, request)
      raise ArgumentError, "Type the exact server label to authorize the quoted billable allocation" unless confirmation == request.node_label
      amount = quote!(request.compute_provider, actor, data.fetch("inputs"))
      request.with_lock do
        data = validate_binding!(actor, request)
        unless request.approval_status == "pending" && request.execution_status == "awaiting_approval" &&
            amount == data.fetch("quote_cents") && !request.gatekeeper_node_id && !request.metadata["allocation_attempted"]
          raise ArgumentError, "Already decided or quote changed; review the existing request"
        end
        request.update!(approval_status: "approved", execution_status: "ready", approved_at: Time.current,
          approved_by: actor.email_address, approval_reason: "Explicit owner-approved native provisioning")
      end
      Compute::ProvisioningExecutionService.call(request: request, requested_by: actor.email_address, native_actor: actor)
    end

    def summary(request)
      {status: "cloud_provision_review", provisioning_request_id: request.id, provider: request.compute_provider.slug,
        label: request.node_label, region: request.selected_region, plan: request.selected_plan, image: request.selected_image,
        estimated_monthly_cost_cents: request.estimated_monthly_cost_cents, approval_status: request.approval_status,
        execution_status: request.execution_status, review_path: Rails.application.routes.url_helpers.dashboard_provisioning_request_path(request),
        allocation_authorized: request.approval_status == "approved", enrollment_status: CloudBootstrap.status(request),
        agent_enrollment_verified: CloudBootstrap.status(request) == "verified", enrollment_repair_available: CloudBootstrap.repairable?(request) == true}
    end
  end
end
