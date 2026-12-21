# frozen_string_literal: true

require "test_helper"

class SsdNodesAdapterTest < ActiveSupport::TestCase
  test "documented inventory and power requests use fixed origin and reject upstream errors" do
    provider = ComputeProvider.new(name: "SSD Nodes", slug: "ssdnodes", adapter_type: "builtin",
      capabilities: { "start_node" => true, "provision_node" => true })
    adapter = provider.adapter
    refute provider.capability?("provision_node")
    assert_raises(Gatekeeper::Compute::Provider::UnsupportedCapability) { adapter.provision_node }
    responses = [
      [ { "name" => "test-node", "state" => "running", "ip" => "192.0.2.10" } ],
      [ { "status" => "success" } ],
      [ { "status" => "error", "message" => "denied" } ]
    ]
    requests = []
    adapter.stub(:vault_payload, { "token" => "synthetic" }) do
      adapter.stub(:json_request, ->(**args) { requests << args; responses.shift }) do
        assert_equal [ "192.0.2.10" ], adapter.node("12").fetch("ipv4")
        assert_equal({ "accepted" => true }, adapter.reboot_node("12"))
        assert_raises(Gatekeeper::Compute::Provider::ConfigurationError) { adapter.start_node("12") }
        assert_raises(Gatekeeper::Compute::Provider::ConfigurationError) { adapter.node("../12") }
      end
    end
    assert_equal [ :get, :post, :post ], requests.map { |request| request.fetch(:method) }
    assert_equal "https://api.ssdnodes.com/servers/12/action/restart", requests[1].fetch(:url)
  end
end
