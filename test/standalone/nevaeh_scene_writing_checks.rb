# frozen_string_literal: true

require_relative "nevaeh_stage_rehearsal_checks"
require File.join(ROOT, "app/services/llm/connection_error")
require File.join(ROOT, "app/services/llm/response_error")
require File.join(ROOT, "app/services/llm/client")
require File.join(ROOT, "app/services/nevaeh_os/scene_script_draft")

class NevaehSceneWritingChecks < NevaehStageRehearsalChecks
  def self.runnable_methods = instance_methods(false).grep(/^test_/).map(&:to_s)

  def test_new_production_and_additional_scene_are_persisted_and_request_safe
    input = {"site_id" => @site.id, "production_name" => "The Night Shift",
      "scene_name" => "At the loading dock", "request_key" => SecureRandom.uuid}
    assert_equal "/dashboard/", stage.page!("/dashboard/")
    before = StudioProject.count
    created = stage.create_scene!(input)
    assert_equal created, stage.create_scene!(input)
    assert_equal before + 1, StudioProject.count
    assert_raises(ArgumentError) { stage.create_scene!(input.merge("production_name" => "A renamed show")) }
    assert_equal "The Night Shift", Production.find(created[:production_id]).name

    added = {"production_id" => created[:production_id], "scene_name" => "Office", "request_key" => SecureRandom.uuid}
    after = stage.create_scene!(added)
    assert_equal after, stage.create_scene!(added)
    assert_raises(ArgumentError) { stage.create_scene!(added.merge("scene_name" => "Street")) }
    first = StudioScene.find(created[:scene_id])
    second = StudioScene.find(after[:scene_id])
    assert_equal [first.id, second.id], first.production.studio_scenes.order(:id).ids
    assert_equal first.studio_project_id, second.studio_project_id
    assert_raises(ActiveRecord::RecordNotFound) { NevaehOs::Stage.new(@bob).create_scene!(added) }
  end

  def test_draft_and_revise_return_text_for_review_until_a_separate_save
    target = stage.create_scene!("site_id" => @site.id, "production_name" => "Test episode",
      "scene_name" => "Elevator", "request_key" => SecureRandom.uuid)
    scene = StudioScene.find(target.fetch(:scene_id))
    version = scene.lock_version
    args = target.transform_keys(&:to_s).merge("direction" => "Maya hears someone upstairs.")
    prior_enabled = ENV["LLM_ENABLED"]
    ENV["LLM_ENABLED"] = "true"
    calls = []
    completion = lambda do |messages:, **|
      calls << JSON.parse(messages.first.fetch(:content))
      Llm::Client::Result.new(content: "INT. ELEVATOR - NIGHT\n\nMAYA listens.", tool_calls: [], usage: nil, raw_response: nil)
    end
    Llm::Client.stub(:chat, completion) do
      first = stage.draft_script!(args)
      revised = stage.draft_script!(args.merge("direction" => "Hold in silence before the elevator doors open.",
        "script" => first.fetch(:script)))
      assert_equal scene.id, revised[:scene_id]
      assert_nil scene.reload.settings.dig("workspace", "story", "scriptDraft")
      assert_equal version, scene.lock_version
      assert_equal "Elevator", calls.first.fetch("scene")
      assert_equal first.fetch(:script), calls.last.fetch("current_script")
      assert_raises(ActiveRecord::RecordNotFound) { NevaehOs::Stage.new(@bob).draft_script!(args) }
      assert_raises(ArgumentError) { stage.draft_script!(args.merge("direction" => "")) }

      stage.save_script!(args.merge("lock_version" => version, "script" => revised.fetch(:script)))
      assert_equal revised[:script], scene.reload.settings.dig("workspace", "story", "scriptDraft")
      assert_raises(ActiveRecord::StaleObjectError) { stage.save_script!(args.merge("lock_version" => version, "script" => "Stale editor text")) }
    end
  ensure
    ENV["LLM_ENABLED"] = prior_enabled
  end
end
