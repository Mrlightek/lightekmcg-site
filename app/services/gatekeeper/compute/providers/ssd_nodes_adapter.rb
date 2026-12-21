# frozen_string_literal: true

module Gatekeeper
  module Compute
    module Providers
      class SsdNodesAdapter < Provider
        include HttpSupport
        BASE = "https://api.ssdnodes.com"
        CAPABILITIES = %w[nodes images reboot_node shutdown_node start_node].freeze

        # Bounded first page; individual IDs can always be inspected directly.
        def nodes
          rows = request(:get, "/servers?page_id=1&items_per_page=100")
          rows.map do |row|
            { "id" => resource_id(row.fetch("id")), "label" => row.fetch("domain"), "billing_status" => row["domainstatus"] }
          end
        end

        def node(id)
          key = resource_id(id)
          row = single(request(:get, "/servers/#{key}"))
          { "id" => key, "label" => row.fetch("name"), "status" => row.fetch("state"),
            "ipv4" => [ row.fetch("ip") ], "memory" => row["mem"], "vcpus" => row["cpu"], "disk" => row["disk"] }
        end

        def images = request(:get, "/operating-systems").map { |row| row.slice("id", "operatingsystem") }
        def reboot_node(id) = power(id, "restart")
        def shutdown_node(id) = power(id, "stop")
        def start_node(id) = power(id, "start")

        def healthcheck
          request(:get, "/servers?page_id=1&items_per_page=1")
          { ok: true, provider: provider.slug, adapter: self.class.name }
        end

        private

        def resource_id(id)
          raise ConfigurationError, "Invalid SSD Nodes resource ID" unless id.to_s.match?(/\A[1-9]\d{0,17}\z/)
          id.to_s
        end

        def request(method, path)
          credential = vault_payload
          token = credential["token"] || credential["value"]
          raise ConfigurationError, "SSD Nodes Vault credential requires a token" unless token.is_a?(String) && token.present?
          rows = json_request(method: method, url: BASE + path, headers: { "Authorization" => "Bearer #{token}" })
          unless rows.is_a?(Array) && rows.all? { |row| row.is_a?(Hash) && row["status"] != "error" }
            raise ConfigurationError, "SSD Nodes rejected the request or returned an invalid response"
          end
          rows
        rescue HttpSupport::RequestError => error
          raise HttpSupport::RequestError.new(error.status, "SSD Nodes HTTP #{error.status}"), cause: nil
        end

        def single(rows)
          raise ConfigurationError, "Expected one SSD Nodes response" unless rows.one?
          rows.first
        end

        def power(id, action)
          row = single(request(:post, "/servers/#{resource_id(id)}/action/#{action}"))
          raise ConfigurationError, "SSD Nodes did not acknowledge the action" unless row["status"] == "success"
          { "accepted" => true }
        end
      end
    end
  end
end
