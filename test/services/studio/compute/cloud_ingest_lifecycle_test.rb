# frozen_string_literal: true

require "test_helper"
require "digest"
require "stringio"

class StudioCloudIngestLifecycleTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper

  Cloud = Studio::Compute::CloudIngest
  Lifecycle = Studio::Compute::CloudIngestLifecycle

  setup do
    @env = ENV.to_h.slice("STUDIO_CLOUD_BACKBONE", "STUDIO_CLOUD_HOST_MODE")
    ENV["STUDIO_CLOUD_BACKBONE"] = "1"
    ENV["STUDIO_CLOUD_HOST_MODE"] = "dedicated"
    @owner = User.create!(first_name: "Cloud", last_name: "Owner", role: "super_admin",
      email_address: "cloud-#{SecureRandom.hex(8)}@example.test", password: "cloud-testing-password")
    @stranger = User.create!(first_name: "Cloud", last_name: "Other", role: "client",
      email_address: "cloud-#{SecureRandom.hex(8)}@example.test", password: "cloud-testing-password")
    @site = DymondSite::Site.create!(name: "Cloud fixture", host: "cloud-#{SecureRandom.hex(8)}.example.test", tenant: @owner)
    @capability = NevaehCapability.find_or_initialize_by(slug: Cloud::CAPABILITY)
    @capability.assign_attributes(name: "Studio asset import", domain: "studio", intent_name: "studio_workspace_asset_import",
      handler: "Studio::Workers::Workspace", queue: "default", priority: 5, gatekeeper_capability: Cloud::CAPABILITY, enabled: true)
    @capability.save!
    @asset = StudioAsset.create!(owner: @owner, site: @site, name: "queue fixture", kind: "video", request_key: SecureRandom.uuid)
    # Queue/auth tests do not claim an actual MinIO or codec run. Attach a
    # synthetic test-Disk blob, then model its private service identity only.
    @blob = ActiveStorage::Blob.create_and_upload!(io: StringIO.new("queue fixture"), filename: "fixture.mp4",
      content_type: "video/mp4", identify: false, metadata: { "lightek_user_id" => @owner.id, "lightek_site_id" => @site.id })
    @asset.file.attach(@blob)
    @blob.update_columns(service_name: "studio_minio")
    @asset.reload
  end

  teardown do
    @blob&.update_columns(service_name: "test")
    %w[STUDIO_CLOUD_BACKBONE STUDIO_CLOUD_HOST_MODE].each { |key| @env.key?(key) ? ENV[key] = @env[key] : ENV.delete(key) } if @env
  end

  test "real Gatekeeper reserves one attempt and fences duplicate deliveries" do
    attempt = Lifecycle.reserve!(@asset, actor: @owner)
    dispatch = Lifecycle.event(attempt)["dispatch_id"]
    assert_nil Lifecycle.reserve!(@asset, actor: @owner)
    assert_nil Lifecycle.claim!(@asset, attempt["id"], SecureRandom.uuid)
    claimed = Lifecycle.claim!(@asset, attempt["id"], dispatch)
    assert_equal "leasing", Lifecycle.state(claimed)
    assert Cloud.authorize!(@asset, claimed, phase: "execute").allowed?
    assert_nil Lifecycle.claim!(@asset, attempt["id"], dispatch)
    @capability.update!(enabled: false)
    assert_raises(::Gatekeeper::AuthorizationDenied) { Cloud.authorize!(@asset, claimed, phase: "execute") }
    assert_equal "leasing", Lifecycle.snapshot(@asset.reload)[:state]
  end

  test "cross-tenant actor cannot reserve private ingest" do
    assert_raises(::Gatekeeper::AuthorizationDenied) { Lifecycle.reserve!(@asset, actor: @stranger) }
    assert_nil Lifecycle.current(@asset.reload)
  end

  test "unclaimed expiry allows explicit retry but never overwrites old events" do
    attempt = Lifecycle.reserve!(@asset, actor: @owner)
    travel Lifecycle::QUEUE_TTL + 1.second do
      Lifecycle.reconcile!
      assert_equal "dead_letter", Lifecycle.snapshot(@asset.reload)[:state]
      assert Lifecycle.snapshot(@asset)[:retry_allowed]
      old = Lifecycle.current(@asset)
      fresh = Lifecycle.reserve!(@asset, actor: @owner, retry_failed: true)
      refute_equal old["id"], fresh["id"]
      assert_equal old, Lifecycle.history(@asset.reload).first
      assert_nil Lifecycle.claim!(@asset, attempt["id"], Lifecycle.event(attempt)["dispatch_id"])
    end
  end

  test "expired worker lease is uncertain and cannot automatically retry" do
    attempt = Lifecycle.reserve!(@asset, actor: @owner)
    Lifecycle.claim!(@asset, attempt["id"], Lifecycle.event(attempt)["dispatch_id"])
    travel Lifecycle::LEASE_TTL + 1.second do
      Lifecycle.reconcile!
      assert_equal "WORKER_LEASE_UNCERTAIN", Lifecycle.snapshot(@asset.reload)[:blocker]
      refute Lifecycle.snapshot(@asset)[:retry_allowed]
      assert_raises(Cloud::Blocked) { Lifecycle.reserve!(@asset, actor: @owner, retry_failed: true) }
    end
  end

  test "Mac VM mode cannot admit real queue work" do
    ENV["STUDIO_CLOUD_HOST_MODE"] = "mac_vm"
    assert_raises(Cloud::Blocked) { Cloud.enqueue!(@asset, actor: @owner) }
    assert_nil Lifecycle.current(@asset.reload)
    assert_equal "CLOUD_DISPATCH_BLOCKED", @asset.error_message
  end

  test "contention retry creates a fresh fenced dispatch without replaying old events" do
    first = Lifecycle.reserve!(@asset, actor: @owner)
    dispatch = Lifecycle.event(first)["dispatch_id"]
    Lifecycle.claim!(@asset, first["id"], dispatch)
    Cloud.retry_busy!(@asset, first["id"], dispatch)
    retrying = Lifecycle.current(@asset.reload)
    assert_equal "retrying", Lifecycle.state(retrying)
    refute_equal dispatch, Lifecycle.event(retrying)["dispatch_id"]
    assert_nil Lifecycle.claim!(@asset, first["id"], dispatch)
  end

  test "container bounds must be measured and bounded" do
    refute Cloud.bounds_verified?(nil)
    limits = { "memory_bytes" => 2 * 1024**3, "swap_bytes" => 0, "cpu_quota" => 100_000, "cpu_period" => 100_000, "pids" => 128 }
    assert Cloud.bounds_verified?(limits)
    refute Cloud.bounds_verified?(limits.merge("swap_bytes" => 1))
    refute Cloud.bounds_verified?(limits.merge("cpu_quota" => 200_000))
  end

  test "no receipt means no succeeded state" do
    attempt = Lifecycle.reserve!(@asset, actor: @owner)
    dispatch = Lifecycle.event(attempt)["dispatch_id"]
    Lifecycle.claim!(@asset, attempt["id"], dispatch)
    @asset.with_lock { Lifecycle.append!(@asset, attempt, "running", dispatch: dispatch, expires: Lifecycle::LEASE_TTL) }
    assert_raises(Cloud::Blocked) do
      @asset.with_lock { Lifecycle.append!(@asset, attempt, "succeeded", dispatch: dispatch) }
    end
    assert_equal "running", Lifecycle.snapshot(@asset.reload)[:state]
  end
end
