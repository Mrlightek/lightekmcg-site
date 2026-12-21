# frozen_string_literal: true

require "test_helper"

class GatekeeperDeviceApiTest < ActionDispatch::IntegrationTest
  PASSWORD = "Test-password-123!"

  def setup
    @device = NetworkManagedDevice.create!(
      name: "Test router", identifier: "router-#{SecureRandom.hex(8)}",
      device_type: "router", management_protocol: "agent")
    @token = @device.rotate_enrollment_token!
  end

  def send_action(action, token: @token, device: @device, **attributes)
    post gatekeeper_device_path,
      params: { method_type: action, identifier: device.identifier }.merge(attributes),
      headers: { "Authorization" => "Bearer #{token}" },
      as: :json
  end

  test "device enrolls then heartbeats with a valid token" do
    send_action("device_enroll")
    assert_response :success
    assert @device.reload.enrolled_at.present?

    send_action("device_heartbeat")
    assert_response :success
    assert @device.reload.last_seen_at.present?
  end

  test "rejects invalid bearer token" do
    send_action("device_enroll", token: "incorrect")
    assert_response :unauthorized
    assert_nil @device.reload.enrolled_at
  end

  test "does not allow heartbeat before enrollment" do
    send_action("device_heartbeat")
    assert_response :forbidden
  end

  test "offline enrolled device recovers on authenticated heartbeat" do
    send_action("device_enroll")
    assert_response :success
    @device.update!(status: "offline", last_seen_at: 10.minutes.ago)

    send_action("device_heartbeat")
    assert_response :success
    assert_equal "active", @device.reload.status
    assert_operator @device.last_seen_at, :>, 1.minute.ago
  end

  test "maintenance status prevents heartbeat" do
    send_action("device_enroll")
    @device.update!(status: "maintenance")
    send_action("device_heartbeat")
    assert_response :forbidden
    assert_equal "maintenance", @device.reload.status
  end

  test "retired devices cannot enroll again" do
    @device.update!(status: "retired")
    send_action("device_enroll")
    assert_response :forbidden
  end

  test "unknown methods cannot execute" do
    send_action("delete_all_devices")
    assert_response :bad_request
  end

  test "scheduled checks reach only the intended device and accept a result once within the window" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner)
    post session_path, params: { email_address: owner.email_address, password: PASSWORD }
    assert_response :redirect
    post managed_device_monitoring_it_service_requests_path, params: { device_id: @device.id, enabled: "true" }
    assert_redirected_to it_service_requests_path
    assert @device.reload.managed_monitoring_enabled?
    other = NetworkManagedDevice.create!(name: "Other device", identifier: "other-#{SecureRandom.hex(8)}",
      device_type: "computer", owner: create_user)
    other_token = other.rotate_enrollment_token!
    send_action("device_enroll", device: other, token: other_token)
    other.update!(managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    check = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
      code: "refresh_inventory", scheduled_at: start.iso8601)
    result = { action_id: check.id, nonce: check.request_nonce,
      result: { status: "ok", observation: "Platform: Linux" } }

    send_action("device_heartbeat")
    assert_empty response.parsed_body.fetch("maintenance_actions")
    send_action("device_maintenance_report", **result)
    assert_response :unprocessable_entity

    travel_to start do
      send_action("device_heartbeat", device: other, token: other_token)
      assert_empty response.parsed_body.fetch("maintenance_actions")
      send_action("device_maintenance_report", device: other, token: other_token, **result)
      assert_response :not_found

      send_action("device_heartbeat")
      assert_equal [ check.id ], response.parsed_body.fetch("maintenance_actions").pluck("id")
      send_action("device_maintenance_report", **result)
      assert_response :success
      assert_equal "reported", check.reload.status
      send_action("device_maintenance_report", **result)
      assert_response :unprocessable_entity
    end
  end

  test "expired, cancelled and revoked checks cannot report" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    approve = -> { ItServices::EndpointMaintenance.approve!(device: @device,
      actor: operator, code: "refresh_inventory") }
    expired, cancelled, revoked = Array.new(3) { approve.call }
    expired.update!(expires_at: 1.second.ago)
    ItServices::EndpointMaintenance.cancel!(device: @device, action_id: cancelled.id,
      actor: owner, owner_only: true)

    [ expired, cancelled ].each do |check|
      send_action("device_maintenance_report", action_id: check.id, nonce: check.request_nonce,
        result: { status: "ok", observation: "Platform: Linux" })
      assert_response :unprocessable_entity
    end

    post session_path, params: { email_address: owner.email_address, password: PASSWORD }
    assert_response :redirect
    post managed_device_monitoring_it_service_requests_path, params: { device_id: @device.id, enabled: "false" }
    assert_redirected_to it_service_requests_path
    assert_equal "cancelled", revoked.reload.status
    send_action("device_maintenance_report", action_id: revoked.id, nonce: revoked.request_nonce,
      result: { status: "ok", observation: "Platform: Linux" })
    assert_response :forbidden
    @device.rotate_enrollment_token!
    send_action("device_heartbeat")
    assert_response :unauthorized
  end

  test "customer cannot consent or cancel a check for a different tenant" do
    owner = create_user
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: false)
    other = create_user
    post session_path, params: { email_address: other.email_address, password: PASSWORD }
    assert_response :redirect

    post managed_device_monitoring_it_service_requests_path, params: { device_id: @device.id, enabled: "true" }
    assert_response :not_found
    assert_not @device.reload.managed_monitoring_enabled?
    post cancel_device_check_it_service_requests_path, params: { device_id: @device.id, action_id: 1 }
    assert_response :not_found
  end

  test "customer sees their own maintenance history without device credentials" do
    owner = create_user
    operator = create_user(role: "super_admin")
    @device.update!(owner: owner)
    send_action("device_enroll")
    @device.update!(managed_monitoring_enabled: true)
    check = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator, code: "refresh_inventory")
    other_device = NetworkManagedDevice.create!(name: "Private customer workstation",
      identifier: "other-#{SecureRandom.hex(8)}", device_type: "computer", owner: create_user,
      enrolled_at: Time.current, status: "active", managed_monitoring_enabled: true)
    ItServices::EndpointMaintenance.approve!(device: other_device, actor: operator, code: "check_endpoint_protection")
    post session_path, params: { email_address: owner.email_address, password: PASSWORD }
    assert_response :redirect

    get it_service_requests_path
    assert_response :success
    assert_select "td", "Refresh inventory"
    refute_includes response.body, other_device.name
    refute_includes response.body, check.request_nonce
  end

  test "backup recovery requires customer consent and a single Gatekeeper claim" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    digest = Digest::SHA256.hexdigest("known backup sample")
    recovery = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
      code: "verify_backup_recovery", scheduled_at: start.iso8601, expected_recovery_digest: digest)
    attributes = { action_id: recovery.id, nonce: recovery.request_nonce }

    travel_to start do
      send_action("device_heartbeat")
      assert_empty response.parsed_body.fetch("maintenance_actions")
      send_action("device_maintenance_claim", **attributes)
      assert_response :unprocessable_entity

      other = create_user
      post session_path, params: { email_address: other.email_address, password: PASSWORD }
      post consent_to_device_recovery_it_service_requests_path, params: { device_id: @device.id, action_id: recovery.id }
      assert_response :not_found
      assert_nil recovery.reload.owner_consented_at

      post session_path, params: { email_address: owner.email_address, password: PASSWORD }
      post consent_to_device_recovery_it_service_requests_path, params: { device_id: @device.id, action_id: recovery.id }
      assert_redirected_to it_service_requests_path
      assert_not_nil recovery.reload.owner_consented_at

      send_action("device_heartbeat")
      offered = response.parsed_body.fetch("maintenance_actions").sole
      assert_equal recovery.id, offered.fetch("id")
      assert_not_includes offered.values, digest
      send_action("device_maintenance_report", **attributes, result: { status: "restored", sha256: digest })
      assert_response :unprocessable_entity

      send_action("device_maintenance_claim", **attributes.merge(nonce: "x" * 48))
      assert_response :unprocessable_entity
      send_action("device_maintenance_claim", **attributes)
      assert_response :success
      send_action("device_maintenance_claim", **attributes)
      assert_response :unprocessable_entity

      send_action("device_maintenance_report", **attributes, result: { status: "verified", sha256: digest })
      assert_response :unprocessable_entity
      send_action("device_maintenance_report", **attributes, result: { status: "restored", sha256: digest })
      assert_response :success
      assert_equal "verified", recovery.reload.result.fetch("status")
      send_action("device_maintenance_report", **attributes, result: { status: "restored", sha256: digest })
      assert_response :unprocessable_entity
    end
  end

  test "unexpected restored bytes remain a mismatch" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    recovery = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
      code: "verify_backup_recovery", scheduled_at: start.iso8601, expected_recovery_digest: "a" * 64)
    ItServices::EndpointMaintenance.consent!(device: @device, action_id: recovery.id, actor: owner)
    attributes = { action_id: recovery.id, nonce: recovery.request_nonce }

    travel_to start do
      send_action("device_maintenance_claim", **attributes)
      assert_response :success
      send_action("device_maintenance_report", **attributes, result: { status: "restored", sha256: "b" * 64 })
      assert_response :success
      assert_equal "mismatch", recovery.reload.result.fetch("status")
    end
  end

  test "an exact APT patch requires owner authorization and validates the installed version" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    patch = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
      code: "deploy_apt_patch", scheduled_at: start.iso8601, patch_target: "libexample=1:2.0-2")
    credentials = { action_id: patch.id, nonce: patch.request_nonce }

    travel_to start do
      send_action("device_maintenance_claim", **credentials)
      assert_response :unprocessable_entity
      post session_path, params: { email_address: owner.email_address, password: PASSWORD }
      post consent_to_device_recovery_it_service_requests_path,
        params: { device_id: @device.id, action_id: patch.id }
      assert_nil patch.reload.owner_consented_at
      post consent_to_device_patch_it_service_requests_path,
        params: { device_id: @device.id, action_id: patch.id }
      assert_redirected_to it_service_requests_path
      send_action("device_maintenance_claim", **credentials)
      assert_response :success
      assert_equal patch.patch_target, response.parsed_body.fetch("patch_target")
      send_action("device_maintenance_claim", **credentials)
      assert_response :unprocessable_entity
      send_action("device_maintenance_report", **credentials,
        result: { status: "installed", target: "libexample=0.9" })
      assert_response :unprocessable_entity
      send_action("device_maintenance_report", **credentials,
        result: { status: "installed", target: patch.patch_target })
      assert_response :success
      assert_equal "verified", patch.reload.result.fetch("status")
    end
  end

  test "staged recovery binds consent and evidence to the approved archive" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    digest = "a" * 64
    restore = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
      code: "stage_backup_restore", scheduled_at: start.iso8601, expected_recovery_digest: digest)
    auth = { action_id: restore.id, nonce: restore.request_nonce }

    travel_to start do
      post session_path, params: { email_address: owner.email_address, password: PASSWORD }
      post consent_to_device_recovery_it_service_requests_path, params: { device_id: @device.id, action_id: restore.id }
      assert_nil restore.reload.owner_consented_at
      post consent_to_device_recovery_it_service_requests_path,
        params: { device_id: @device.id, action_id: restore.id, staged: "1" }
      assert_redirected_to it_service_requests_path
      send_action("device_maintenance_claim", **auth)
      assert_response :success
      assert_equal digest, response.parsed_body.fetch("restore_digest")

      evidence = { status: "staged", sha256: digest, file_count: 2,
        byte_count: 12, staging_reference: "lightek-restore-#{"b" * 32}" }
      send_action("device_maintenance_report", **auth, result: evidence.merge(file_count: 1025))
      assert_response :unprocessable_entity
      send_action("device_maintenance_report", **auth, result: evidence)
      assert_response :success
      assert_equal "verified", restore.reload.result.fetch("status")
    end
  end

  test "native patch reports stay bound to the consented platform and exact target" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    targets = { "deploy_windows_patch" => "a1234567-1234-1234-1234-123456789abc=1",
      "deploy_macos_patch" => "Security Update|macos-build|25F81" }
    targets.each do |code, target|
      assert_raises(ArgumentError) do
        ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
          code: code, scheduled_at: start.iso8601, patch_target: "other-package=2.0")
      end
      action = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
        code: code, scheduled_at: start.iso8601, patch_target: target)
      ItServices::EndpointMaintenance.consent!(device: @device, action_id: action.id, actor: owner, code: code)
      travel_to start do
        send_action("device_maintenance_claim", action_id: action.id, nonce: action.request_nonce)
        assert_response :success
        assert_equal target, response.parsed_body.fetch("patch_target")
      end
      travel_to(start + 30.minutes) do
        credentials = { action_id: action.id, nonce: action.request_nonce }
        send_action("device_maintenance_report", **credentials, result: { status: "installed", target: "other-package=2.0" })
        assert_response :unprocessable_entity
        send_action("device_maintenance_report", **credentials, result: { status: "installed", target: target })
        assert_response :success
        assert_equal "verified", action.reload.result.fetch("status")
      end
    end
  end

  test "live restore requires distinct consent and an exact rollback receipt" do
    owner = create_user
    operator = create_user(role: "super_admin")
    send_action("device_enroll")
    @device.update!(owner: owner, managed_monitoring_enabled: true)
    start = 1.hour.from_now.change(usec: 0)
    digest = "3" * 64
    action = ItServices::EndpointMaintenance.approve!(device: @device, actor: operator,
      code: "cutover_backup_restore", scheduled_at: start.iso8601, expected_recovery_digest: digest)
    credentials = { action_id: action.id, nonce: action.request_nonce }

    travel_to start do
      post session_path, params: { email_address: owner.email_address, password: PASSWORD }
      post consent_to_device_recovery_it_service_requests_path,
        params: { device_id: @device.id, action_id: action.id, staged: "1" }
      assert_nil action.reload.owner_consented_at
      post consent_to_device_recovery_it_service_requests_path,
        params: { device_id: @device.id, action_id: action.id, code: "cutover_backup_restore" }
      assert_redirected_to it_service_requests_path
      send_action("device_maintenance_claim", **credentials)
      assert_response :success
      assert_equal digest, response.parsed_body.fetch("restore_digest")
      evidence = { status: "activated", sha256: digest, rollback_reference: "lightek-restore-#{"a" * 32}" }
      send_action("device_maintenance_report", **credentials, result: evidence.merge(sha256: "4" * 64))
      assert_response :unprocessable_entity
      send_action("device_maintenance_report", **credentials, result: evidence)
      assert_response :success
      assert_equal "verified", action.reload.result.fetch("status")
    end
  end

  private

  def create_user(role: "client")
    User.create!(email_address: "it-endpoint-#{SecureRandom.hex(8)}@example.test",
      first_name: "Endpoint", last_name: "Test", password: PASSWORD, role: role)
  end
end
