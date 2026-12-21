# frozen_string_literal: true

require "minitest/autorun"
require "pathname"
require "tmpdir"

module Rails
  Env = Struct.new(:development?)
  def self.root = Pathname.new(File.expand_path("../..", __dir__))
  def self.env = (@env ||= Env.new(true))
end

require_relative "../../app/services/nevaeh_os/blender_bridge"
require_relative "../../app/services/nevaeh_os/command"
require_relative "../../app/services/nevaeh_os/receipts"

class NevaehBlenderBridgeChecks < Minitest::Test
  Bridge = NevaehOs::BlenderBridge
  Command = NevaehOs::Command
  User = Struct.new(:id, :role)
  Action = Struct.new(:id, :user, :request_key, :command, :result, :status, :error, :created_at, keyword_init: true)

  def setup
    @admin = User.new(7, "super_admin")
  end

  def with_session
    Dir.mktmpdir do |home|
      old_home = ENV["HOME"]
      ENV["HOME"] = home
      bridge = Bridge.root
      Bridge.publish(bridge.join("session.json"), { "id" => "a" * 32, "version" => [ 3, 3, 0 ], "heartbeat" => Time.now.to_i })
      yield bridge
    ensure
      ENV["HOME"] = old_home
    end
  end

  def action_for(text)
    action = Action.new(id: 9, user: @admin, request_key: "test-action", status: "completed",
      command: Bridge.prepare!(@admin, Command.parse(text)))
    action.result = Bridge.enqueue!(action)
    action
  end

  def test_catalog_has_the_registered_release_and_filters_by_label
    assert_equal 202, Bridge.catalog.fetch("operators").size
    assert_equal 199, Bridge.catalog([ 3, 4, 8 ]).fetch("operators").size
    assert_includes Bridge.catalog_reply(@admin, "apply lens to shot")["text"], "/blender run apply_lens_kit"
    assert_equal 192, Bridge.catalog([ 3, 4, 7 ]).fetch("operators").size
    assert_includes Bridge.catalog_reply(@admin, "build date night house")["text"], "/blender run production_date_house"
    assert_equal 183, Bridge.catalog([ 3, 4, 6 ]).fetch("operators").size
    assert_includes Bridge.catalog_reply(@admin, "build dream home example")["text"], "/blender run reference_showcase"
    assert_equal 178, Bridge.catalog([ 3, 4, 5 ]).fetch("operators").size
    assert_includes Bridge.catalog_reply(@admin, "build sign from recipe")["text"], "/blender run sign_build"
    assert_equal 172, Bridge.catalog([ 3, 4, 4 ]).fetch("operators").size
    assert_includes Bridge.catalog_reply(@admin, "stage set in scene")["text"], "/blender run set_stage_scene"
    assert_equal 171, Bridge.catalog([ 3, 4, 3 ]).fetch("operators").size
    assert_includes Bridge.catalog_reply(@admin, "open lightek studio workspace")["text"], "/blender run open_studio_workspace"
    assert_includes Bridge.catalog_reply(@admin, "")["text"], "/blender tools character_studio"
    assert_includes Bridge.catalog_reply(@admin, "lip sync")["text"], "/blender run cutout_mouth"
    assert_includes Bridge.catalog_reply(@admin, "portrait_studio")["text"], "/blender run portrait_build"
    assert_equal "local_blender_preview", Command.parse("/blender preview")["kind"]
  end

  def test_named_operator_and_typed_options_use_immutable_request
    with_session do |bridge|
      action = action_for('Blender: Build 2D / 2.5D Character {"return_to_viewport":true}')
      path = bridge.join(action.result.fetch("bridge_id"), "request.json")
      initial = path.binread
      request = JSON.parse(initial)
      assert_equal "studio_build_character", request["operator"]
      assert_equal({ "return_to_viewport" => true }, request["options"])
      assert_equal "a" * 32, request["session"]
      assert_equal action.result, Bridge.enqueue!(action)
      assert_equal initial, path.binread
      assert_equal "dispatched", NevaehOs::Receipts.for(action)[:status]
      Bridge.publish(path.dirname.join("result.json"), { "id" => request["id"], "status" => "opened", "text" => "Finish in Blender." })
      receipt = NevaehOs::Receipts.for(action)
      assert_equal "opened", receipt[:status]
      assert_equal "Finish in Blender.", receipt[:result]["text"]
    end
  end

  def test_toolbox_lists_the_connected_version_without_disclosing_session_identity
    with_session do
      connected = Bridge.toolbox(@admin)
      assert_equal [ 3, 3, 0 ], connected[:version]
      assert connected[:available]
      assert connected[:connected]
      assert_includes connected[:operators].map { |tool| tool[:key] }, "studio_build_character"
      refute_includes JSON.generate(connected), "a" * 32

      viewer = Bridge.toolbox(User.new(8, "client"))
      assert_equal [ 3, 4, 9 ], viewer[:version]
      refute viewer[:available]
      refute viewer[:connected]
    end
  end

  def test_disconnected_window_cannot_receive_a_prepared_request
    with_session do |bridge|
      action = Action.new(id: 9, user: @admin, request_key: "test-action",
        command: Bridge.prepare!(@admin, Command.parse("/blender run build_camera")))
      bridge.join("session.json").unlink
      assert_raises(ArgumentError) { Bridge.enqueue!(action) }
      assert_raises(ArgumentError) { Bridge.prepare!(@admin, Command.parse("/blender run build_camera")) }
    end
  end

  def test_rejects_unsupported_inputs_and_wrong_role_or_environment
    with_session do
      assert_raises(ArgumentError) { Bridge.prepare!(@admin, Command.parse("/blender run wm.save_as_mainfile")) }
      assert_raises(ArgumentError) { Bridge.prepare!(@admin, Command.parse('/blender run build_camera {"bad":[]}')) }
      assert_raises(ArgumentError) { Bridge.catalog_reply(User.new(8, "client"), "") }
      Rails.env[:development?] = false
      assert_raises(ArgumentError) { Bridge.prepare!(@admin, Command.parse("/blender run build_camera")) }
    ensure
      Rails.env[:development?] = true
    end
  end
end
