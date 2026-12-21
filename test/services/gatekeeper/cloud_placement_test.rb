# frozen_string_literal: true

require "test_helper"

class CloudPlacementTest < ActiveSupport::TestCase
  Pool = Struct.new(:id, :status, :launch, :node, :operator, :max_members, :occupied) do
    def isolated! = true
  end
  Node = Struct.new(:status, :owner, :metrics)
  test "only healthy isolated pools with all fresh metrics below threshold are ranked" do
    operator = Object.new
    launch = Struct.new(:status).new("ready")
    pool = ->(id, cpu, disk, occupied = 1) {
      Pool.new(id, "ready", launch, Node.new("healthy", operator,
        { "cpu_percent" => cpu, "memory_percent" => 25, "disk_percent" => disk }), operator, 10, occupied)
    }
    Gatekeeper::CloudFleet.stub(:project, ->(node, _now) { { telemetry: { status: "agent_reported", metrics: node.metrics } } }) do
      assert_equal [ 2, 1 ], Gatekeeper::CloudPlacement.rank([
        pool.call(1, 70, 40), pool.call(2, 30, 25), pool.call(3, 80, 10),
        pool.call(4, 20, nil), pool.call(5, 20, 25, 10) ]).map(&:id)
    end
    Gatekeeper::CloudFleet.stub(:project, { telemetry: { status: "stale_or_offline" } }) do
      refute Gatekeeper::CloudPlacement.eligible?(pool.call(1, 20, 20))
    end
  end
end
