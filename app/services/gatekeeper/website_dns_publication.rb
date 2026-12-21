# frozen_string_literal: true

require "resolv"
require "ipaddr"

module Gatekeeper
  # Publish the allocated public IPv4 before running the website packager.
  # DNS providers must be explicitly configured; never claim a record was
  # published when only an internal dashboard row exists.
  class WebsiteDnsPublication
    class NotConfigured < StandardError; end
    class Conflict < StandardError; end
    class NotPropagated < StandardError; end

    # Both pre-allocation checks and publication resolve the Network Controllers
    # service here. Website-owner credentials never configure DNS management.
    def self.service_for!(hostname:)
      zone, name = target_for!(hostname: hostname)
      [ Godaddy::DnsService.new(zone: zone), name ]
    end

    def self.target_for!(hostname:)
      host = hostname.to_s.downcase.strip
      zones = Godaddy::DnsService.zones.map(&:downcase).uniq.sort_by { |zone| -zone.length }
      zone = zones.find { |candidate| host.end_with?(".#{candidate}") }
      raise NotConfigured, "No managed authoritative DNS zone for #{host}" unless zone

      name = host.delete_suffix(".#{zone}")
      raise ArgumentError, "Invalid DNS record name" unless name.match?(/\A[a-z0-9-]+(?:\.[a-z0-9-]+)*\z/)

      [ zone, name ]
    end

    def self.preflight!(hostname:)
      dns, = service_for!(hostname:)
      dns.verify_access!
    end

    def self.call!(hostname:, ipv4:, replace: true, expected_target: nil)
      host = hostname.to_s.downcase.strip
      address = IPAddr.new(ipv4.to_s)
      raise ArgumentError, "Expected public IPv4" unless address.ipv4? && !address.private? && !address.loopback? && !address.link_local?

      # Paid Lightek subdomains are created automatically under the platform zone.
      # The domain is owned by the platform; it is not a customer-purchased domain.
      # Use the same managed zones as Dashboard > Network > Controllers.
      # The provisioning secret is for the website owner, not DNS administration.
      if expected_target
        zone, name = target_for!(hostname: host)
        raise Conflict, "Staging DNS target changed" unless expected_target == [ zone, name ]

        dns = Godaddy::DnsService.new(zone: zone)
      else
        dns, name = service_for!(hostname: host)
      end
      records = dns.records.select { |record| record["name"].to_s.downcase == name }
      raise Conflict, "Staging hostname already has DNS records" if !replace && records.any?

      existing = records.select { |record| record["type"].to_s.upcase == "A" }
      if existing.empty?
        created = dns.create_record!("name" => name, "type" => "A", "data" => ipv4.to_s, "ttl" => 600)
        if block_given?
          record_id = created.is_a?(Hash) && (created["recordId"].presence || created["id"].presence)
          raise Conflict, "DNS provider did not return a staging record ID; reconcile through Gatekeeper" unless record_id

          yield({ "zone" => zone, "name" => name, "record_id" => record_id, "ipv4" => ipv4.to_s })
        end
      elsif existing.one? && existing.first["data"].to_s == ipv4.to_s
        # The only existing A record already points to this instance.
      elsif replace && existing.one? && (existing.first["recordId"].presence || existing.first["id"].presence).present?
        dns.update_record!(existing.first["recordId"].presence || existing.first.fetch("id"), "name" => name, "type" => "A", "data" => ipv4.to_s, "ttl" => 600)
      else
        # A matching record among several conflicting A records is NOT success.
        # Leaving old instance IPs published would route customers incorrectly.
        raise Conflict, "Multiple or unidentifiable A records exist for #{host}"
      end

      deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 180
      loop do
        addresses = Resolv.getaddresses(host)
        return { "hostname" => host, "ipv4" => ipv4.to_s, "provider" => "godaddy", "verified" => true } if addresses.include?(ipv4.to_s)
        raise NotPropagated, "DNS for #{host} does not resolve to allocated node #{ipv4}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
        sleep 5
      end
    end
  end
end
