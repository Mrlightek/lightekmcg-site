# frozen_string_literal: true

require_relative "studio_authoring_checks"
require File.join(ROOT, "app/services/studio/performance/carry")
require File.join(ROOT, "app/services/studio/performance/grasp")
require File.join(ROOT, "app/services/studio/performance/mechanics")
require File.join(ROOT, "app/services/studio/performance/cast")
require File.join(ROOT, "app/services/studio/performance/audio_envelope")
require File.join(ROOT, "app/services/studio/performance/take")
require File.join(ROOT, "app/jobs/studio_character_create_job")
require File.join(ROOT, "app/jobs/studio_blender_preview_job")
require File.join(ROOT, "app/services/studio/workers/scene_object_mutation")
require File.join(ROOT, "app/services/studio/native_blender/artwork")
require File.join(ROOT, "app/jobs/studio_grease_pencil_artwork_job")
class StudioPerformanceTest < StudioAuthoringTest
  StudioAuthoringTest.instance_methods(false).grep(/^test_/).each { |method| undef_method(method) }
  def ready_actor
    asset=StudioAsset.new(owner: @alice, site: @site, name: "Performer", kind: "blend", status: "ready", request_key: SecureRandom.uuid,
      metadata: { "scenes"=>[ { "name"=>"Cast", "objects"=>[ { "name"=>"Face", "definition"=>{ "native_type"=>"MESH", "shape_keys"=>[ { "name"=>"Basis" }, { "name"=>"Open" }, { "name"=>"Smile" } ] } }, { "name"=>"Rig", "definition"=>{ "native_type"=>"ARMATURE", "bones"=>[ { "name"=>"Head" } ] } } ] } ] })
    asset.file.attach(io: StringIO.new("source"), filename: "actor.blend", content_type: "application/x-blender", identify: false);asset.native.attach(asset.file.blob);asset.save!
    result=action("cast_register", asset_id: asset.id, name: "Reusable", profile: { source_scene: "Cast", bindings: { jaw_open: { object: "Face", key: "Open" }, smile: { object: "Face", key: "Smile" } }, bones: { head: { object: "Rig", bone: "Head" } } }, request_key: SecureRandom.uuid)
    StudioAsset.find(result[:asset_id])
  end
  def placed_actor
    @actor||=ready_actor
    result=action("cast_place", asset_id: @actor.id, scene_id: @scene.id, lock_version: @scene.reload.lock_version, request_key: SecureRandom.uuid)
    SceneObject.find(result["object_id"])
  end
  def recording
    @recording||=Dir.mktmpdir("voice-fixture-") do |root|
      path=File.join(root, "voice.wav")
      Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=180:duration=0.5", "-f", "lavfi", "-i", "anullsrc=r=8000:cl=mono:d=0.5", "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1", "-ac", "1", "-ar", "8000", path ])
      asset=StudioAsset.new(owner: @alice, site: @site, name: "Dialogue", kind: "audio", status: "ready", request_key: SecureRandom.uuid, metadata: { "duration"=>1, "has_audio"=>true })
      asset.file.attach(io: File.open(path), filename: "dialogue.wav", content_type: "audio/wav", identify: false);asset.save!;asset
    end
  end
  def save_take(object, **values)
    action("performance_save", scene_id: @scene.id, object_id: object.id, lock_version: @scene.reload.lock_version, audio_asset_id: recording.id, source_in: 0, source_out: 1, start: 0, request_key: SecureRandom.uuid, **values)
  end
  def test_performance_cast_registration_placement_and_native_sources_are_reusable
    actor=ready_actor
    assert actor.metadata["character_profile"]
    key=SecureRandom.uuid
    args={ asset_id: actor.id, scene_id: @scene.id, lock_version: @scene.lock_version, request_key: key }
    first=action("cast_place", **args);assert_equal first, action("cast_place", **args)
    second=action("cast_place", **args.merge(lock_version: @scene.reload.lock_version, request_key: SecureRandom.uuid))
    refute_equal first["object_id"], second["object_id"]
    assert_equal actor.native.blob.id, SceneObject.find(first["object_id"]).definition.dig("character_profile", "source_blob_id")
    assert_equal 1, @scene.scene_objects.where(object_type: "camera").count
    assert_raises(ArgumentError) { Studio::Performance::Cast.profile(actor, { "source_scene"=>"Cast", "bindings"=>{ "jaw_open"=>{ "object"=>"Face", "key"=>"Missing" } } }) }
  end
  def test_performance_save_analyzes_audio_keeps_silence_and_preserves_the_character
    object=placed_actor;blob_id=@actor.native.blob.id
    result=save_take(object, expressions: [ { control: "smile", start: 0.1, end: 0.8, value: 0.7 } ], gestures: [ { kind: "nod", start: 0, end: 1, strength: 0.4 } ])
    take=object.reload.definition["performance"]
    assert_equal 1, take["duration"]
    assert take["mouth_frames"].first(10).any? { |sample|sample["value"]>0.5 }
    assert take["mouth_frames"].last(8).all? { |sample|sample["value"]==0 }
    assert_equal 1, take["expressions"].length;assert_equal 1, take["gestures"].length
    assert_equal blob_id, @actor.reload.native.blob.id
    key=take["take_id"]
    assert_equal result, save_take(object, request_key: key, expressions: [ { control: "smile", start: 0.1, end: 0.8, value: 0.7 } ], gestures: [ { kind: "nod", start: 0, end: 1, strength: 0.4 } ])
    assert_raises(ArgumentError) { save_take(object, request_key: key, start: 0.2) }
  end
  def test_performance_rejects_foreign_assets_bad_timing_unknown_controls_and_stale_writes
    object=placed_actor
    assert_raises(ArgumentError) { save_take(object, source_out: 31) }
    assert_raises(ArgumentError) { save_take(object, expressions: [ { control: "execute_python", start: 0, end: 1, value: 1 } ]) }
    assert_raises(ArgumentError) { save_take(object, expressions: [ { control: "smile", start: 0, end: 0.8 }, { control: "smile", start: 0.5, end: 1 } ]) }
    assert_raises(ArgumentError) { save_take(object, lock_version: 0) }
    @alice.update!(role: "member")
    recording.update!(owner: @bob, site: @other_site)
    assert_raises(ActiveRecord::RecordNotFound) { save_take(object) }
    assert_nil object.reload.definition["performance"]
  end
  def test_performance_operations_pin_sources_and_preview_is_bounded
    object=placed_actor;save_take(object)
    result=action("performance_preview", scene_id: @scene.id)
    op=StudioOperation.find(result[:operation_id]);assert_equal 2, op.performance_sources.count
    assert_equal op.id, action("performance_preview", scene_id: @scene.id)[:operation_id]
    assert op.manifest.dig("outputs", "animation")
    assert op.manifest.dig("scene", "settings", "resolution_x")<=320
    assert op.manifest.dig("scene", "settings", "frame_end")<=72
    assert_equal 180, Blender::Runner.new(op).send(:timeout_seconds)
    action("performance_remove", scene_id: @scene.id, object_id: object.id, lock_version: @scene.reload.lock_version)
    assert action("performance_preview", scene_id: @scene.id, operation_id: op.id)[:stale]
    assert_nil object.reload.definition["performance"]
    assert op.reload.manifest.dig("scene", "objects").any? { |item|item.dig("definition", "performance") }
  end
  def test_performance_builtin_creation_idempotency_and_failed_validation
    key=SecureRandom.uuid
    first=action("cast_create", name: "Marlon's performer", skin: "#925e43", wardrobe: "#64388b", hair: "#211916", request_key: key)
    assert_equal first, action("cast_create", name: "Marlon's performer", skin: "#925e43", wardrobe: "#64388b", hair: "#211916", request_key: key)
    assert_equal "processing", StudioAsset.find(first[:asset_id]).status
    styled=action("cast_create", name: "Host", hair_style: "high_top", request_key: SecureRandom.uuid)
    assert_equal "high_top", StudioAsset.find(styled[:asset_id]).metadata.dig("performer_build", "hair_style")
    assert_raises(ArgumentError) { action("cast_create", hair_style: "unknown", request_key: SecureRandom.uuid) }
    assert_raises(ArgumentError) { action("cast_create", skin: "ruby:execute", request_key: SecureRandom.uuid) }
  end
  def test_performance_failed_build_can_be_retried_and_build_queue_is_bounded
    result=action("cast_create", name: "Retry", request_key: SecureRandom.uuid)
    asset=StudioAsset.find(result[:asset_id]);asset.update!(status: "failed", error_message: "Temporary worker failure")
    retried=action("cast_retry", asset_id: asset.id);assert_equal "processing", retried[:status]
    assert_nil asset.reload.error_message
    assert_raises(ArgumentError) { action("cast_retry", asset_id: asset.id) }
    3.times { action("cast_create", request_key: SecureRandom.uuid) }
    assert_raises(ArgumentError) { action("cast_create", request_key: SecureRandom.uuid) }
  end
  def test_performance_foreign_cast_and_foreign_project_are_rejected
    actor=ready_actor
    @alice.update!(role: "member")
    actor.update!(owner: @bob, site: @other_site)
    assert_raises(ActiveRecord::RecordNotFound) { action("cast_place", asset_id: actor.id, scene_id: @scene.id, lock_version: @scene.lock_version, request_key: SecureRandom.uuid) }
    assert_raises(ActiveRecord::RecordNotFound) { action("cast_register", asset_id: actor.id, profile: {}, request_key: SecureRandom.uuid) }
    actor.update!(owner: @alice, site: @site)
    foreign=StudioProject.create!(owner: @bob, site: @other_site, name: "Private").studio_scenes.first
    assert_raises(ActiveRecord::RecordNotFound) { action("cast_place", asset_id: actor.id, scene_id: foreign.id, lock_version: 0, request_key: SecureRandom.uuid) }
  end
  def test_performance_cast_browser_sends_bindings_without_mesh_or_graph_samples
    actor=ready_actor
    scenes=actor.metadata["scenes"].deep_dup
    scenes[0]["objects"][0]["definition"]["mesh"]={ "vertices"=>[ [ 1, 2, 3 ] ] }
    scenes[0]["objects"][0]["definition"]["graphs"]=[ { "nodes"=>[ 1, 2, 3 ] } ]
    actor.update!(metadata: actor.metadata.merge("scenes"=>scenes))
    %w[performance visual].each do |surface|
      record=action("assets_list", surface: surface)[:assets].find { |item| item[:id]==actor.id }
      shape=record[:metadata]["scenes"][0]["objects"][0]["definition"]
      assert shape["shape_keys"].any?;refute shape.key?("mesh");refute shape.key?("graphs")
      assert_equal actor.metadata["character_profile"], record[:metadata]["character_profile"]
    end
  end
  def test_performance_dashboard_lists_productions_cast_and_opens_native_workspace
    actor=ready_actor
    client=session_for
    client.get "/dashboard/studio-broadcasting", headers: headers.merge("Accept"=>"text/html")
    assert_equal 200, client.response.status, client.response.body
    assert_includes client.response.body, "Production library"
    assert_includes client.response.body, actor.name
    client.get "/dashboard/studio-broadcasting/workspace/#{@scene.id}", params: { workspace: "performance" }, headers: headers.merge("Accept"=>"text/html")
    assert_equal 200, client.response.status, client.response.body
    refute_includes client.response.body, "<iframe"
    assert_includes client.response.body, "lightek-studio-dashboard"
    assert_includes client.response.body, "studio-dashboard.js"
    assert_includes client.response.body, "studio-toolbox.js"
    client.get "/dashboard/studio-broadcasting/workspace/#{@scene.id}", params: { workspace: "edit", advanced: "0" }, headers: headers.merge("Accept"=>"text/html")
    assert_equal 200, client.response.status, client.response.body
    assert_includes client.response.body, "data-unified-studio"
    foreign=StudioProject.create!(owner: @bob, site: @other_site, name: "Private").studio_scenes.first
    client.get "/dashboard/studio-broadcasting/workspace/#{foreign.id}", headers: headers.merge("Accept"=>"text/html")
    assert_equal 404, client.response.status
  end
  def test_performance_generic_object_mutations_cannot_inject_character_bindings_or_takes
    assert_raises(ArgumentError) { Studio::Workers::SceneObjectMutation.perform("create", user_id: @alice.id, site_id: @site.id, scene_id: @scene.id, name: "Spoof", object_type: "imported_asset", definition: { performance: { audio_path: "/etc/passwd" } }) }
    assert_raises(ArgumentError) { Studio::Workers::SceneObjectMutation.perform("transform", user_id: @alice.id, site_id: @site.id, scene_id: @scene.id, object_id: 123, attributes: { definition: { character_profile: { source_blob_id: 123 } } }) }
    assert_equal 0, @scene.scene_objects.count
  end
  def test_performance_episode_copies_preserve_cast_and_keep_direction_independent
    object=placed_actor;save_take(object)
    source=object.reload.definition.deep_dup
    template=action("template_save", project_id: @project.id, name: "My show", request_key: SecureRandom.uuid)
    episode=action("template_use", project_id: template[:project_id], name: "My show — Episode 2", request_key: SecureRandom.uuid)
    copy=StudioScene.find(episode[:scene_id]);project=copy.studio_project
    assert_equal "My show — Episode 2", project.name
    copied=copy.scene_objects.find_by!(object_type: "imported_asset")
    assert_equal source["character_profile"], copied.definition["character_profile"]
    assert_equal source["performance"], copied.definition["performance"]
    assert_nil copy.settings["cast_receipts"];assert_nil copy.settings["performance_receipts"]
    copied.update!(definition: copied.definition.except("performance"))
    assert_equal source["performance"], object.reload.definition["performance"]
  end
  def test_delayed_character_receives_a_retry_without_creating_a_new_asset
    result=action("cast_create", name: "Queued character", request_key: SecureRandom.uuid)
    asset=StudioAsset.find(result[:asset_id])
    assert_raises(ArgumentError) { action("cast_retry", asset_id: asset.id) }
    asset.update_columns(updated_at: 3.minutes.ago)
    assert Studio::Performance::Cast.inventory(asset.reload)["performer_delayed"]
    assert_equal asset.id, action("cast_retry", asset_id: asset.id)[:asset_id]
    refute Studio::Performance::Cast.inventory(asset.reload)["performer_delayed"]
  end

  def test_character_photo_is_pinned_reusable_and_scoped_to_uploader
    photo=ActiveStorage::Blob.create_and_upload!(io: StringIO.new("photo fixture"), filename: "portrait.png",
      content_type: "image/png", identify: false, metadata: { "lightek_user_id"=>@alice.id, "lightek_site_id"=>@site.id })
    key=SecureRandom.uuid
    payload={ name: "Portrait actor", photo_signed_id: photo.signed_id, request_key: key }
    result=action("cast_create", **payload)
    original=StudioAsset.find(result[:asset_id])
    assert_equal photo.id, original.character_photo.blob.id
    assert original.metadata["photo_character"]
    assert_equal result, action("cast_create", **payload)
    assert_raises(ArgumentError) { action("cast_create", name: "Another character", request_key: key) }
    assert_raises(ArgumentError) { action("cast_create", **payload.merge(user_id: @bob.id, site_id: @other_site.id, request_key: SecureRandom.uuid)) }
    original.update!(status: "ready")
    copied=action("cast_create", name: "Portrait variation", copy_photo_from: original.id, request_key: SecureRandom.uuid)
    assert_equal photo.id, StudioAsset.find(copied[:asset_id]).character_photo.blob.id
    assert_raises(ActiveRecord::RecordNotFound) { action("cast_create", name: "Foreign copy", copy_photo_from: original.id, user_id: @bob.id, site_id: @other_site.id, request_key: SecureRandom.uuid) }
  end

  def test_image_layers_build_a_downloadable_grease_pencil_project
    skip "Set LIGHTEK_TEST_BLENDER=1" unless ENV["LIGHTEK_TEST_BLENDER"] == "1"

    png = Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=0x120E11:s=128x128",
      "-vf", "drawbox=x=30:y=30:w=60:h=60:color=0x3F3034:t=fill", "-frames:v", "1", "-threads", "1",
      "-f", "image2pipe", "-vcodec", "png", "-" ])
    sources = %w[Foreground Background].map do |name|
      asset = StudioAsset.new(owner: @alice, site: @site, name: name, kind: "image",
        status: "ready", request_key: SecureRandom.uuid)
      asset.file.attach(io: StringIO.new(png.b), filename: "#{name}.png", content_type: "image/png", identify: false)
      asset.save!
      asset
    end
    payload = { name: "Scene artwork", mode: "2_5d", rig: true, role: "background",
      image_ids: sources.map(&:id), request_key: SecureRandom.uuid }
    result = action("artwork_create", **payload)
    assert_equal result, action("artwork_create", **payload)
    assert_raises(ArgumentError) { action("artwork_create", **payload.merge(image_ids: sources.reverse.map(&:id))) }

    artwork = StudioAsset.find(result.fetch(:asset_id))
    assert_equal sources.map { |asset| asset.file.blob.id }, artwork.pipeline_sidecars.blobs.pluck(:id)
    Rails.stub(:root, Pathname.new(ROOT)) { StudioGreasePencilArtworkJob.perform_now(artwork.id) }
    assert_equal "ready", artwork.reload.status
    assert_nil artwork.metadata["character_profile"]
    listed = action("assets_list", surface: "character_design", asset_ids: [ artwork.id ]).fetch(:assets).first
    assert listed[:metadata]["grease_pencil"]
    assert listed[:native_url]

    artwork.native.blob.open do |project|
      script = <<~PYTHON
        import bpy
        from math import isclose
        objects = bpy.data.objects
        front, back = objects["Foreground"], objects["Background"]
        assert front.type in {"GPENCIL", "GREASEPENCIL"} and back.type == front.type
        assert bpy.context.view_layer.objects.active == front
        assert all(space.region_3d.view_perspective == "CAMERA"
                   for screen in bpy.data.screens for area in screen.areas if area.type == "VIEW_3D"
                   for space in [area.spaces.active] if space.region_3d)
        if front.type == "GPENCIL":
            points = [point.co for layer in front.data.layers for frame in layer.frames
                      for stroke in frame.strokes for point in stroke.points]
        else:
            points = [point.vector for layer in front.data.layers for frame in layer.frames
                      for point in frame.drawing.attributes["position"].data]
        positions = [front.matrix_world @ point for point in points]
        assert len(positions) >= 4 and all(abs(point.x) < 0.4 and abs(point.y) < 0.4 for point in positions)
        assert front.parent.type == "ARMATURE" and back.parent == front.parent
        assert front.parent_bone != back.parent_bone
        assert isclose(front.matrix_world.translation.z - back.matrix_world.translation.z, 0.2, abs_tol=1e-4)
        assert all(objects[name + " · photo reference"].data.packed_file for name in ("Foreground", "Background"))
        start = front.matrix_world.translation.copy()
        control = front.parent.pose.bones[front.parent_bone]
        control.keyframe_insert("location", frame=1)
        control.location.x += 0.5
        control.keyframe_insert("location", frame=12)
        bpy.context.scene.frame_set(12)
        assert isclose(front.matrix_world.translation.x - start.x, 0.5, abs_tol=1e-4)
        assert isclose(back.matrix_world.translation.x, 0, abs_tol=1e-4)
        print("ARTWORK_VERIFIED")
      PYTHON
      output = Studio::MediaProcess.run!([ Studio::NativeBlender::Runtime.executable, "--background", project.path,
        "--disable-autoexec", "--threads", "1", "--python-exit-code", "1", "--python-expr", script ], timeout: 20)
      assert_includes output, "ARTWORK_VERIFIED"
    end
  end

  def test_illustrated_artwork_pins_the_reference_and_requires_approval_for_rigging
    require File.join(ROOT, "app/services/nevaeh_os/local_blender_preview")
    require File.join(ROOT, "app/jobs/studio_portrait_illustration_job")
    @alice.update!(role: "super_admin")
    source = StudioAsset.new(owner: @alice, site: @site, name: "Reference", kind: "image",
      status: "ready", request_key: SecureRandom.uuid)
    source.file.attach(io: StringIO.new("test"), filename: "reference.png", content_type: "image/png", identify: false)
    source.save!
    input = { image_id: source.id, direction: "Soft lighting", request_key: SecureRandom.uuid }
    queued = action("artwork_illustrate", **input)
    assert_equal queued, action("artwork_illustrate", **input)
    illustration = StudioAsset.find(queued.fetch(:asset_id))
    assert_equal source.file.blob.id, illustration.pipeline_sidecars.blobs.first.id
    assert_equal "closer", illustration.metadata.dig("portrait_illustration", "style")
    illustration.file.attach(source.file.blob)
    illustration.update!(status: "ready")
    revision = action("artwork_illustrate", revision_of_illustration_id: illustration.id, style: "balanced",
      direction: "Preserve her hair", request_key: SecureRandom.uuid)
    updated = StudioAsset.find(revision.fetch(:asset_id))
    assert_equal source.file.blob.id, Studio::NativeBlender::Artwork.illustration_reference(updated).id
    assert_equal illustration.id, updated.metadata.dig("portrait_illustration", "revision_of_id")
    assert_equal "balanced", updated.metadata.dig("portrait_illustration", "style")
    args = { name: "Fit approved artwork", role: "character", mode: "2_5d", look: "portrait", rig: true,
      image_ids: [ illustration.id ], mouth_marks: [ [ 0.41, 0.61 ], [ 0.6, 0.61 ], [ 0.5, 0.598 ], [ 0.5, 0.624 ] ],
      request_key: SecureRandom.uuid }
    error = assert_raises(ArgumentError) { action("artwork_create", **args) }
    assert_includes error.message, "approve"
    accepted = action("artwork_create", **args.merge(approved_illustration_id: illustration.id))
    assert_equal illustration.id, StudioAsset.find(accepted.fetch(:asset_id)).metadata.dig("grease_pencil_build", "layers", 0, "source_id")
  end

  def test_character_design_archive_is_scoped_reversible_and_keeps_asset_links
    actor = ready_actor
    portrait = StudioAsset.create!(owner: @alice, site: @site, name: "Old illustration",
      kind: "image", status: "failed", request_key: SecureRandom.uuid)
    pending = StudioAsset.create!(owner: @alice, site: @site, name: "In progress",
      kind: "image", status: "processing", request_key: SecureRandom.uuid)
    foreign = StudioAsset.create!(owner: @bob, site: @site, name: "Other owner's portrait",
      kind: "image", status: "ready", request_key: SecureRandom.uuid)
    assert_raises(ArgumentError) { action("assets_archive", asset_ids: [ portrait.id, pending.id ], archived: true) }
    assert_raises(ActiveRecord::RecordNotFound) { action("assets_archive", asset_ids: [ portrait.id, foreign.id ], archived: true) }
    refute portrait.reload.metadata.key?("character_design_archived_at")

    ids = [ portrait.id, actor.id ]
    native_id = actor.native.blob.id
    receipt = action("assets_archive", asset_ids: ids, archived: true)
    assert_equal ids, receipt[:asset_ids]
    assert_equal receipt, action("assets_archive", asset_ids: ids, archived: true)
    active = action("assets_list", surface: "character_design").fetch(:assets)
    archived = action("assets_list", surface: "character_design", archived: true).fetch(:assets)
    assert_empty active.map { |asset| asset[:id] } & ids
    assert_equal ids.sort, archived.map { |asset| asset[:id] }.sort
    assert_equal native_id, actor.reload.native.blob.id
    assert_equal "ready", actor.status
    assert_includes action("assets_list", asset_ids: [ actor.id ]).fetch(:assets).map { |asset| asset[:id] }, actor.id

    action("assets_archive", asset_ids: [ actor.id ], archived: false)
    assert_includes action("assets_list", surface: "character_design").fetch(:assets).map { |asset| asset[:id] }, actor.id
    refute actor.reload.metadata.key?("character_design_archived_at")
  end

  def test_dashboard_build_uses_the_installed_portrait_rig_and_animates_the_mouth
    skip "Use Blender 3.6 and set LIGHTEK_BLENDER_ADDON_DIR to the verified release" unless ENV["LIGHTEK_TEST_PORTRAIT_ADDON"] == "1"
    %w[nevaeh_os/local_blender_preview screenplay_engine/audio_synthesizer screenplay_engine/neural_voice
      studio/performance/lip_sync].each { |service| require File.join(ROOT, "app/services", service) }

    png = Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=orange:s=128x128",
      "-frames:v", "1", "-threads", "1", "-f", "image2pipe", "-vcodec", "png", "-" ])
    image = StudioAsset.new(owner: @alice, site: @site, name: "Test portrait", kind: "image",
      status: "ready", request_key: SecureRandom.uuid)
    image.file.attach(io: StringIO.new(png.b), filename: "portrait.png", content_type: "image/png", identify: false)
    image.save!
    payload = { name: "Portrait performance", mode: "2_5d", look: "portrait", rig: true, role: "character",
      dialogue: "Give me a minute.", image_ids: [ image.id ], mouth_marks: [ [ 0.41, 0.61 ], [ 0.6, 0.61 ], [ 0.5, 0.598 ], [ 0.5, 0.624 ] ],
      request_key: SecureRandom.uuid }
    @alice.update!(role: "super_admin")
    assert_raises(ArgumentError) { action("artwork_create", **payload.merge(mouth_marks: [ [ 0.1, 0.1 ] ])) }
    asset = StudioAsset.find(action("artwork_create", **payload).fetch(:asset_id))
    Rails.stub(:root, Pathname.new(ROOT)) { StudioGreasePencilArtworkJob.perform_now(asset.id) }
    assert_equal "ready", asset.reload.status
    metadata = action("assets_list", surface: "character_design", asset_ids: [ asset.id ]).fetch(:assets).first.fetch(:metadata)
    assert metadata["portrait_performance"]
    assert metadata["portrait_preview"]
    assert asset.performance_driver.attached?
    assert_equal "video/mp4", asset.proxy.blob.content_type
    asset.proxy.blob.open do |preview|
      streams = Studio::MediaProcess.run!([ "ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", preview.path ], timeout: 10)
      assert_equal %w[video audio], streams.lines.map(&:strip)
    end
    refute metadata["grease_pencil"]

    asset.native.blob.open do |file|
      script = <<~PYTHON
        import bpy
        scene = bpy.context.scene
        rig = next(obj for obj in scene.objects if obj.get("lightek_portrait_rig"))
        mouth = next(obj for obj in rig.children if "Jaw Open" in obj)
        surface = next(obj for obj in rig.children if obj.type == "MESH")
        assert any(image.packed_file for image in bpy.data.images)
        scene.frame_set(1)
        assert all(key.value == 0 for key in surface.data.shape_keys.key_blocks if key.name.startswith("Viseme "))
        assert any(sound.packed_file for sound in bpy.data.sounds)
        assert scene.frame_end > 24
        active = False
        for frame in range(13, scene.frame_end + 1):
            scene.frame_set(frame)
            active = active or any(key.value > 0.9 for key in surface.data.shape_keys.key_blocks if key.name.startswith("Viseme "))
        assert active
        scene.frame_set(12)
        assert abs(rig.pose.bones["head"].rotation_euler.y) > 0.04
        assert all("FaceMouth" not in obj.name for obj in scene.objects)
        print("PORTRAIT_PERFORMANCE_VERIFIED")
      PYTHON
      output = Studio::MediaProcess.run!([ Studio::NativeBlender::Runtime.executable, "--background", file.path,
        "--disable-autoexec", "--threads", "1", "--python-exit-code", "1", "--python-expr", script ], timeout: 20)
      assert_includes output, "PORTRAIT_PERFORMANCE_VERIFIED"
    end
  end

  def test_portrait_mount_pins_the_existing_body_and_validates_shading
    require File.join(ROOT, "app/services/nevaeh_os/local_blender_preview")
    @alice.update!(role: "super_admin")
    image = StudioAsset.new(owner: @alice, site: @site, name: "Mounted face", kind: "image",
      status: "ready", request_key: SecureRandom.uuid)
    image.file.attach(io: StringIO.new("test"), filename: "face.png", content_type: "image/png", identify: false)
    image.save!
    body = ready_actor
    args = { name: "Mounted portrait", role: "character", mode: "2_5d", look: "portrait", rig: true,
      image_ids: [ image.id ], mouth_marks: [ [ 0.41, 0.61 ], [ 0.6, 0.61 ], [ 0.5, 0.598 ], [ 0.5, 0.624 ] ],
      face_body_id: body.id, portrait_toon: { strength: 40, ink_width: 3 }, request_key: SecureRandom.uuid }
    assert_raises(ArgumentError) { action("artwork_create", **args.merge(portrait_toon: { strength: 40, ink_width: 9 })) }
    receipt = action("artwork_create", **args)
    assert_equal receipt, action("artwork_create", **args)
    mounted = StudioAsset.find(receipt.fetch(:asset_id))
    assert_equal [ image.file.blob.id, body.native.blob.id ].sort, mounted.pipeline_sidecars.blobs.ids.sort
    assert_equal({ "object" => "Rig", "bone" => "Head" }, mounted.metadata.dig("grease_pencil_build", "face_body", "head"))
    assert_equal({ "strength" => 40, "ink_width" => 3 }, mounted.metadata.dig("grease_pencil_build", "portrait_toon"))
  end

  def test_photo_artwork_preserves_the_whole_photo_and_alpha_without_template_geometry
    skip "Set LIGHTEK_TEST_BLENDER=1" unless ENV["LIGHTEK_TEST_BLENDER"] == "1"

    png = Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-f", "lavfi", "-i",
      "color=red@0.5:s=128x64,format=rgba", "-frames:v", "1", "-threads", "1",
      "-f", "image2pipe", "-vcodec", "png", "-" ])
    source = StudioAsset.new(owner: @alice, site: @site, name: "Color portrait", kind: "image",
      status: "ready", request_key: SecureRandom.uuid)
    source.file.attach(io: StringIO.new(png.b), filename: "photo.png", content_type: "image/png", identify: false)
    source.save!
    result = action("artwork_create", name: "Preserved photo", mode: "2d", look: "photo", rig: true,
      role: "character", image_ids: [ source.id ], request_key: SecureRandom.uuid)

    artwork = StudioAsset.find(result.fetch(:asset_id))
    Rails.stub(:root, Pathname.new(ROOT)) { StudioGreasePencilArtworkJob.perform_now(artwork.id) }
    assert_equal "ready", artwork.reload.status
    listed = action("assets_list", surface: "character_design", asset_ids: [ artwork.id ]).fetch(:assets).first
    assert listed[:metadata]["photo_artwork"]
    assert_equal source.id, listed[:metadata]["photo_source_id"]
    refute listed[:metadata]["grease_pencil"]
    artwork.native.blob.open do |project|
      script = <<~PYTHON
        import bpy, math
        scene = bpy.context.scene
        assert sorted(obj.type for obj in scene.objects) == ["ARMATURE", "CAMERA", "MESH"]
        plane = bpy.data.objects["Color portrait"]
        assert math.isclose(plane.dimensions.x / plane.dimensions.y, 2.0)
        assert len(plane.data.polygons) == 1
        assert plane.parent.type == "ARMATURE"
        nodes = plane.active_material.node_tree.nodes
        image = next(node.image for node in nodes if node.type == "TEX_IMAGE")
        assert image.packed_file and image.size[0] / image.size[1] == 2
        r, g, b, alpha = image.pixels[:4]
        assert r > .9 and g < .05 and b < .05 and .45 < alpha < .55
        assert any(link.from_socket.name == "Alpha" and link.to_node.type == "MIX_SHADER"
                   for link in plane.active_material.node_tree.links)
        print("PRESERVED_PHOTO_VERIFIED")
      PYTHON
      output = Studio::MediaProcess.run!([ Studio::NativeBlender::Runtime.executable, "--background", project.path,
        "--disable-autoexec", "--threads", "1", "--python-exit-code", "1", "--python-expr", script ], timeout: 20)
      assert_includes output, "PRESERVED_PHOTO_VERIFIED"
    end
  end

  def test_portrait_build_revisions_keep_an_independent_registered_cast_version
    skip "Set LIGHTEK_TEST_BLENDER=1" unless ENV["LIGHTEK_TEST_BLENDER"] == "1"

    png = Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=orange:s=128x128",
      "-frames:v", "1", "-threads", "1", "-f", "image2pipe", "-vcodec", "png", "-" ])
    source = StudioAsset.new(owner: @alice, site: @site, name: "Portrait reference", kind: "image", status: "ready", request_key: SecureRandom.uuid)
    source.file.attach(io: StringIO.new(png.b), filename: "portrait.png", content_type: "image/png", identify: false)
    source.save!
    initial = action("cast_create", name: "Character workbench", style: "illustrated", hair_style: "high_top",
      portrait_asset_id: source.id, request_key: SecureRandom.uuid)
    Rails.stub(:root, Pathname.new(ROOT)) { StudioCharacterCreateJob.perform_now(initial.fetch(:asset_id)) }
    original = StudioAsset.find(initial.fetch(:asset_id))
    assert_equal "ready", original.status
    assert original.metadata.dig("character_profile", "bindings", "jaw_open")
    assert_equal source.id, original.metadata.fetch("portrait_asset_id")
    same_key = SecureRandom.uuid
    changes = { name: "Character workbench revision", wardrobe: "#785152", revision_of_asset_id: original.id, request_key: same_key }
    result = action("cast_create", **changes)
    assert_equal result, action("cast_create", **changes)
    assert_raises(ArgumentError) { action("cast_create", **changes.merge(wardrobe: "#123456")) }
    Rails.stub(:root, Pathname.new(ROOT)) { StudioCharacterCreateJob.perform_now(result.fetch(:asset_id)) }
    revised = StudioAsset.find(result.fetch(:asset_id))
    assert_equal "ready", revised.status
    assert_equal original.id, revised.metadata.fetch("revision_of_asset_id")
    assert_equal original.character_photo.blob.id, revised.character_photo.blob.id
    assert_equal "#785152", revised.metadata.dig("performer_build", "wardrobe")
    assert_equal "#64388b", original.reload.metadata.dig("performer_build", "wardrobe")
    refute_equal original.native.blob.id, revised.native.blob.id
    list = action("assets_list", surface: "character_design", asset_ids: [ source.id, original.id, revised.id ])
    listed = list.fetch(:assets).find { |entry| entry[:id] == revised.id }
    assert listed[:metadata]["can_revise"]
    assert listed[:metadata]["registered_cast"]
    assert listed[:native_url]
  end

  def test_performance_real_native_character_animated_movie_and_audible_voice
    skip "Set LIGHTEK_TEST_BLENDER=1" unless ENV["LIGHTEK_TEST_BLENDER"]=="1"
    image=Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=orange:s=256x256",
      "-frames:v", "1", "-threads", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1" ])
    photo=ActiveStorage::Blob.create_and_upload!(io: StringIO.new(image.b), filename: "portrait.png", content_type: "image/png",
      identify: false, metadata: { "lightek_user_id"=>@alice.id, "lightek_site_id"=>@site.id })
    result=action("cast_create", name: "Lightek photo performer", photo_signed_id: photo.signed_id, hair_style: "high_top", request_key: SecureRandom.uuid)
    Rails.stub(:root, Pathname(ROOT)) { StudioCharacterCreateJob.perform_now(result[:asset_id]) }
    actor=StudioAsset.find(result[:asset_id]);assert_equal "ready", actor.status;assert actor.metadata["character_profile"]
    assert actor.metadata["photo_character"]
    assert Studio::Performance::Cast.inventory(actor)["scenes"].flat_map { |scene| scene["objects"] }.any? { |object| object["name"]=="Face portrait" }
    placed=action("cast_place", scene_id: @scene.id, asset_id: actor.id, lock_version: @scene.reload.lock_version, request_key: SecureRandom.uuid)
    object=SceneObject.find(placed["object_id"])
    second=action("cast_place", scene_id: @scene.id, asset_id: actor.id, lock_version: @scene.reload.lock_version, request_key: SecureRandom.uuid)
    SceneObject.find(second["object_id"]).update!(definition: object.definition.merge("location"=>[ 2, 0, 0 ]))
    save_take(object, source_in: 0.25, source_out: 1, start: 0.125, expressions: [ { control: "smile", start: 0.1, end: 0.7, value: 0.8 } ], gestures: [ { kind: "nod", start: 0, end: 0.75, strength: 0.4 } ])
    @scene.reload.update!(settings: @scene.settings.merge("resolution_x"=>128, "resolution_y"=>128, "render_engine"=>"CYCLES", "samples"=>1, "fps"=>8, "frame_start"=>1, "frame_end"=>8))
    manifest=Blender::ManifestBuilder.new(@scene).call;manifest["outputs"]={ "blend"=>true, "animation"=>true }
    op=@project.studio_operations.create!(studio_scene: @scene, operation_type: "build_scene", provider: "blender", capability: "studio.render.preview", status: "pending", intent: { "user_id"=>@alice.id }, manifest: manifest)
    recording.file.attach(io: StringIO.new("replacement after render was queued"), filename: "changed.wav", content_type: "audio/wav", identify: false)
    Dir.mktmpdir("performance-render-") do |root|
      old=ENV["BLENDER_OUTPUT_ROOT"];ENV["BLENDER_OUTPUT_ROOT"]=root
      Rails.stub(:root, Pathname(ROOT)) do
        rendered=Studio::Providers::BlenderProvider.new(op).call
        movie=rendered.output_directory.join("movie.mp4").to_s
        probe=JSON.parse(Studio::MediaProcess.run!([ "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", movie ]))
        assert probe["streams"].any? { |stream|stream["codec_type"]=="audio" }
        assert probe["streams"].any? { |stream|stream["codec_name"]=="h264" }
        assert_in_delta 1, probe["format"]["duration"].to_f, 0.15
        samples=Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-i", movie, "-vn", "-f", "s16le", "-ac", "1", "-ar", "8000", "-" ]).b.unpack("s<*")
        assert_operator samples.map(&:abs).max, :>, 100
        pixels=Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-i", movie, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-" ]).b.bytes
        assert_operator pixels.sum.to_f/pixels.length, :>, 10, "The movie must contain visible picture"
        hashes=Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-i", movie, "-an", "-f", "framemd5", "-" ]).lines.reject { |line|line.start_with?("#") }.map { |line|line.split(",").last&.strip }.compact
        assert_operator hashes.uniq.length, :>, 1, "The rendered performance must visibly animate"
        if ENV["STUDIO_PERFORMANCE_PROOF"]
          FileUtils.mkdir_p(ENV["STUDIO_PERFORMANCE_PROOF"])
          FileUtils.cp(movie, File.join(ENV["STUDIO_PERFORMANCE_PROOF"], "performance.mp4"))
          Studio::MediaProcess.run!([ "ffmpeg", "-v", "error", "-y", "-i", movie, "-frames:v", "1", File.join(ENV["STUDIO_PERFORMANCE_PROOF"], "frame.png") ])
        end
        script="import bpy,json; s=bpy.context.scene; mouths=[o for o in s.objects if o.type=='MESH' and o.data.shape_keys and 'jaw_open' in o.data.shape_keys.key_blocks]; s.frame_set(2); print('PERFORMANCE_PROOF='+json.dumps({'mouths':[o.data.shape_keys.key_blocks['jaw_open'].value for o in mouths],'independent':mouths[0].data!=mouths[1].data,'packed':all(t.sound.packed_file is not None for t in s.sequence_editor.sequences if t.type=='SOUND'),'trim':[t.frame_final_start-t.frame_start for t in s.sequence_editor.sequences if t.type=='SOUND'],'animated':any(o.type=='ARMATURE' and o.animation_data for o in s.objects)}))"
        output=Studio::MediaProcess.run!([ "blender", "--background", rendered.output_directory.join("scene.blend").to_s, "--disable-autoexec", "--python-expr", script ], timeout: 60)
        proof=JSON.parse(output.lines.find { |line|line.start_with?("PERFORMANCE_PROOF=") }.delete_prefix("PERFORMANCE_PROOF="))
        assert_equal 2, proof["mouths"].length;assert proof["independent"];assert proof["mouths"].any? { |value|value>0.1 };assert proof["mouths"].any?(&:zero?);assert proof["packed"];assert proof["animated"];assert_equal [ 2 ], proof["trim"]
      end
    ensure
      ENV["BLENDER_OUTPUT_ROOT"]=old
    end
  end
end
