require "digest"
module Gatekeeper
  module Fleet
    class Inventory
      # Both the paid-instance installer and the standalone website installer register nodes.
      def self.sync!
        failures = []
        GatekeeperNode.find_each do |node|
          node.with_lock { sync_node!(node) }
        rescue ArgumentError, KeyError, ActiveRecord::RecordInvalid => error
          failures << node.id
          Rails.logger.warn("[Fleet] Inventory sync could not register node #{node.id}: #{error.class}")
        end
        failures
      end

      def self.sync_node!(node)
        return if %w[decommissioned deleting delete_failed].include?(node.status)
        metadata = node.metadata.to_h
        metadata.fetch("website_deployments", {}).each do |domain, deployment|
          next unless deployment["deployment_adapter"] == "native_rails" && deployment["fleet_config"].present?
          next if GatekeeperProject.exists?(domain: domain)
          config = deployment.fetch("fleet_config")
          GatekeeperProject.create!(gatekeeper_node: node, name: "site-#{Digest::SHA256.hexdigest(domain).first(16)}",
            domain: domain, repository: Adapters::MAIN_REPOSITORY, app_root: config.fetch("app_root"),
            app_user: config.fetch("app_user"), ruby_version: "3.3.6", status: "healthy",
            metadata: { "fleet_deployment" => { "adapter" => "native_rails", "config" => config } })
        end
        return if node.local?
        node.gatekeeper_projects.find_each do |project|
          profile = project.metadata.to_h.fetch("fleet_deployment", {})
          adapter = profile.fetch("adapter", "native_rails")
          component = profile.fetch("component", "lightek_app")
          next if component == "lightek_app" && (metadata["role"] == "production" || metadata["local_node"])
          installation = GatekeeperInstallation.find_or_initialize_by(gatekeeper_node: node, domain: project.domain, component: component)
          raise ArgumentError, "Installation #{project.domain} belongs to another node" if installation.persisted? && installation.gatekeeper_node_id != node.id
          if installation.new_record? || installation.gatekeeper_project_id.nil?
            config = if adapter == "native_rails"
              { "app_root" => project.app_root, "app_user" => project.app_user,
                "env_file" => "/etc/lightek/#{project.name}.env",
                "ruby_bin" => "/home/#{project.app_user}/.rbenv/versions/#{project.ruby_version}/bin",
                "worker_mode" => "systemd", "worker_service" => project.sidekiq_service,
                "health_url" => project.health_url, "revision_url" => "https://#{project.domain}/__lightek/release" }
            else
              {}
            end
            installation.assign_attributes(gatekeeper_node: node, gatekeeper_project: project,
              adapter: adapter, repository: project.repository, deployment_config: config.merge(profile.fetch("config", {})))
            installation.current_version ||= project.deployed_sha
          end
          bind_account!(installation, node, metadata.fetch("website_deployments", {}).fetch(project.domain, {})["owner_id"]) if component == "lightek_app"
          installation.account_id ||= node.owner_id if node.owner_type == "User"
          installation.save!
        end
        receipt = metadata.fetch("website_deployment", {})
        return if metadata["role"] == "production" || metadata["local_node"]
        domains = metadata.fetch("website_deployments", {}).keys
        url = receipt["url"].to_s
        domains << url.delete_prefix("https://").delete_suffix("/") if url.start_with?("https://")
        domains.uniq.each do |domain|
          installation = GatekeeperInstallation.find_or_initialize_by(gatekeeper_node: node, domain: domain, component: "lightek_app")
          raise ArgumentError, "Installation #{domain} is already bound to another node" if installation.persisted? && installation.gatekeeper_node_id != node.id
          installation.gatekeeper_node = node
          config = metadata.fetch("website_deployments", {}).fetch(domain, {})
          if installation.new_record?
            # Website metadata alone does not imply that Rails runs in Docker.
            installation.adapter = config.fetch("deployment_adapter", "native_rails")
            installation.deployment_config = config.fetch("fleet_config", {})
          end
          bind_account!(installation, node, config["owner_id"])
          installation.current_version ||= (receipt["source_sha"] || receipt["release"]) if url == "https://#{domain}"
          installation.save!
        end
      end

      def self.bind_account!(installation, node, recorded_owner)
        return if recorded_owner.blank?
        return unless installation.account_id.nil? || (node.owner_type == "User" && installation.account_id == node.owner_id)
        return if installation.gatekeeper_update_targets.where(status: %w[reserved queued running failed]).exists?

        installation.account_id = recorded_owner if User.exists?(recorded_owner)
      end
      private_class_method :bind_account!
    end
  end
end
