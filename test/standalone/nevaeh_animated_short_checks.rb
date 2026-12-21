# frozen_string_literal: true

require_relative "nevaeh_stage_rehearsal_checks"
require_relative "studio_character_scene_checks"
require File.join(ROOT, "app/services/nevaeh_os/animated_short")

class NevaehAnimatedShortChecks < NevaehStageRehearsalChecks
  SCRIPT = <<~TEXT.freeze
    Produce an animated short called The Happily Ever After Fee
    Cast MAYA: Maya Rig
    Cast DRE: Dre Rig
    MAYA: They charged for the happy ending?
    DRE: Nah. That was the free trial.
  TEXT

  def self.runnable_methods = instance_methods(false).grep(/^test_/).map(&:to_s)

  def submit(text: SCRIPT, key: SecureRandom.uuid, mode: "converse")
    NevaehOs::Conversation.new(actor: @alice, host: @site.host).ask(text: text, request_key: key, mode: mode,
      page_context: { "path" => "/dashboard/studio-broadcasting/workspace", "site_id" => @site.id })
  end

  def execute(reply)
    action = NevaehOsAction.find(reply.fetch("action_id"))
    NevaehOs::Worker.perform("execute", { "action_id" => action.id })
    action.reload
  end

  def register_fixture(name)
    ready_actor.tap { |asset| asset.update!(name: name) }
  end

  def test_short_creates_an_owned_production_and_prepares_both_speakers_through_dispatch
    maya = register_fixture("Maya Rig")
    dre = register_fixture("Dre Rig")
    key = SecureRandom.uuid
    previous_count = StudioProject.count
    assert_equal "planned", submit(mode: "decide").fetch("status")
    assert_equal previous_count, StudioProject.count

    queued = submit(key: key)
    action = execute(queued)
    receipt = NevaehOs::Receipts.for(action)
    source = StudioScene.find(receipt.dig(:result, "scene_id"))
    assert_equal "dispatched", receipt[:status]
    assert_equal "The Happily Ever After Fee", source.production.name
    assert_equal @alice.id, source.studio_project.owner_id
    assert_equal @site.id, source.studio_project.site_id
    assert_equal SCRIPT.lines.last(2).map(&:strip).join("\n"), source.settings.dig("workspace", "story", "scriptDraft")
    operation = StudioOperation.find(receipt.dig(:downstream, :id))
    assert_equal %w[MAYA DRE], operation.manifest.dig("inputs", "characters").map { |cast| cast.fetch("name") }
    assert_equal [ 0, 1 ], operation.manifest.dig("inputs", "turns").map { |turn| turn.fetch("speaker") }
    assert_equal [ maya.id, dre.id ], operation.manifest.dig("inputs", "characters").map { |row| row.fetch("cast_asset_id") }
    assert_equal [ maya.native.blob.id, dre.native.blob.id ].sort, operation.performance_sources.blobs.pluck(:id).sort
    assert_equal action.id, submit(key: key).fetch("action_id")
    assert_equal previous_count + 1, StudioProject.count
    assert_raises(ArgumentError) { submit(key: key, text: SCRIPT.sub("free trial", "opening offer")) }
    assert_raises(LightekPwa::Policy::Denied) do
      NevaehOs::AnimatedShort.receipt(actor: @alice, site: @other_site, operation_id: operation.id)
    end
    operation.update!(status: "failed", error_message: "Render tool unavailable")
    failed = NevaehOs::Receipts.for(action)
    assert_equal "failed", failed[:status]
    assert_includes failed.dig(:result, "text"), "Render tool unavailable"
    refute failed.dig(:result, "preview_url")
  end

  def test_invalid_script_never_submits_or_creates_a_production
    before = [ NevaehOsAction.count, StudioProject.count ]
    assert_raises(ArgumentError) { submit(text: SCRIPT.lines.first) }
    assert_raises(ArgumentError) { submit(text: SCRIPT.sub("DRE:", "MAYA:")) }
    assert_raises(ArgumentError) { submit(text: SCRIPT.sub("DRE:", "DRE says")) }
    assert_equal before, [ NevaehOsAction.count, StudioProject.count ]
  end

  def test_unassigned_missing_ambiguous_or_duplicate_cast_cannot_queue_a_short
    before = [ NevaehOsAction.count, StudioProject.count ]
    assert_raises(ArgumentError) { submit(text: SCRIPT.lines.reject { |line| line.start_with?("Cast ") }.join) }
    assert_match(/needs a ready speaking Cast asset/, assert_raises(ArgumentError) { submit }.message)
    maya = register_fixture("Maya Rig")
    register_fixture("Maya Rig")
    register_fixture("Dre Rig")
    assert_match(/More than one Cast asset/, assert_raises(ArgumentError) { submit }.message)
    duplicated = SCRIPT.sub("Maya Rig", "##{maya.id}").sub("Dre Rig", "##{maya.id}")
    assert_match(/different saved Cast asset/, assert_raises(ArgumentError) { submit(text: duplicated) }.message)
    assert_equal before, [ NevaehOsAction.count, StudioProject.count ]

    explicit = SCRIPT.sub("Maya Rig", "##{maya.id}")
    assert submit(text: explicit).fetch("action_id")
  end

  def test_changed_cast_profile_fails_without_creating_a_production
    maya = register_fixture("Maya Rig")
    register_fixture("Dre Rig")
    before = StudioProject.count
    queued = submit
    profile = maya.metadata.fetch("character_profile").merge("motions" => [ { "name" => "Changed" } ])
    maya.update!(metadata: maya.metadata.merge("character_profile" => profile))

    assert_match(/selected Cast asset changed/, assert_raises(ArgumentError) { execute(queued) }.message)
    assert_equal "failed", NevaehOsAction.find(queued.fetch("action_id")).status
    assert_equal before, StudioProject.count
  end

  def test_chat_handles_a_real_animated_short_to_playable_video
    skip "Set LIGHTEK_TEST_CHARACTER_SCENE=1 with native tools" unless ENV["LIGHTEK_TEST_CHARACTER_SCENE"] == "1"

    cast_ids = Rails.stub(:root, Pathname.new(ROOT)) do
      [ "Maya Rig", "Dre Rig" ].map do |name|
        created = Studio::Workers::Workspace.perform("cast_create", { "user_id" => @alice.id, "site_id" => @site.id,
          "name" => name, "style" => "illustrated", "request_key" => SecureRandom.uuid })
        StudioCharacterCreateJob.perform_now(created.fetch(:asset_id))
        created.fetch(:asset_id)
      end
    end
    source_count = StudioAsset.where(kind: "blend").count
    action = execute(submit)
    operation = StudioOperation.find(action.result.fetch("animated_short_operation_id"))
    Rails.stub(:root, Pathname.new(ROOT)) { StudioCharacterSceneJob.perform_now(operation.id) }
    assert_equal source_count, StudioAsset.where(kind: "blend").count
    assert_equal cast_ids, operation.reload.metadata.fetch("cast_asset_ids")
    receipt = NevaehOs::Receipts.for(action)
    result = receipt.fetch(:result)
    assert_equal "completed", receipt[:status], result["error"]
    assert result.fetch("preview_url")
    prepared_scene = StudioScene.find(result.fetch("scene_id"))
    assert_equal operation.production_id, prepared_scene.production_id
    assert_equal %w[DRE MAYA], prepared_scene.scene_objects.select { |row| row.definition["dialogue_initialized"] }.map(&:name).sort
    assert_equal 3, prepared_scene.settings.fetch("camera_cuts").size
    child = StudioOperation.find(operation.reload.metadata.fetch("preview_id"))
    child.artifacts.find_by!(kind: "video").file.blob.open do |file|
      info = JSON.parse(Studio::MediaProcess.run!([ "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", file.path ]))
      assert_equal %w[audio video], info.fetch("streams").map { |stream| stream.fetch("codec_type") }.sort
      assert_in_delta prepared_scene.settings.fetch("frame_end") / 12.0, info.dig("format", "duration").to_f, 0.1
    end
  end
end
