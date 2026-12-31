# frozen_string_literal: true

module Studio
  module Workers
    class Workspace
      ACTIONS = %w[sequence_catalog sequence_prepare sequence_status sequence_retry sequence_quote character_scene_catalog character_template_use character_scene_prepare character_scene_status character_scene_retry character_scene_quote workflow_status workflow_plan workflow_save workflow_quote workflow_create look_status look_save material_save motion_save performance_analyze performance_analysis ai_setup_status ai_setup_install shots_save shots_list starter_scene_create starter_scene_status ai_status ai_generate ai_jobs social_accounts social_options project_create artifact_use music_save music_place cast_create cast_retry artwork_create artwork_retry artwork_illustrate cast_register cast_place performance_save performance_remove performance_preview content_generate writing_profiles scene_save project_delete template_save template_use render_quote render_resume render_checkout operations_list artifact_reuse artifact_publish director_execute visual_save asset_import assets_list assets_archive voice_generate voice_profiles voice_profile_remove timeline_save timeline_quote asset_place asset_use asset_publish asset_retry library_lookup library_resources library_apply blender_template_use blender_camera_create blender_camera_save blender_demo_import blender_prepare blender_preset_use blender_object_save blender_preview blender_runtime_status blender_library_install blender_create blender_asset_save blender_authoring_edit blender_authoring_preview].freeze
      def self.perform(action, payload = {}) = new(action, payload).perform
      def initialize(action, payload)
        @action = action.to_s
        @payload = payload.to_h.deep_stringify_keys
        @access = Studio::PwaAccess.new(@payload)
      end
      def perform
        LightekPwa::Policy.new(user: @access.user, site: DymondSite::Site.find(@access.site_id)).authorize!("studio") if @access.site_id
        raise ArgumentError, "Unsupported Studio workspace action" unless ACTIONS.include?(@action)
        if @access.site_id && defined?(LightekPwa::Network)
          LightekPwa::Network.require_studio_write!(user: @access.user, site: DymondSite::Site.find(@access.site_id),
            capability: "studio.workspace.#{@action.tr('_', '.')}")
        end
        Studio::Compute::Guardrails.preflight!("studio.workspace.#{@action.tr('_', '.')}", @payload)
        public_send(@action)
      end

      def library_lookup = Studio::Library::Resources.new(@access).call(@payload, read_only: true)
      def library_resources = Studio::Library::Resources.new(@access).call(@payload)

      def sequence_catalog = Studio::Performance::Sequence.catalog(access: @access, scene_id: @payload.fetch("scene_id"))
      def sequence_prepare = Studio::Performance::Sequence.start(access: @access, payload: @payload)
      def sequence_status
        @payload["operation_id"] ? Studio::Performance::Sequence.receipt(access: @access, id: @payload["operation_id"]) : Studio::Performance::Sequence.latest(access: @access, scene_id: @payload.fetch("scene_id"))
      end
      def sequence_retry = Studio::Performance::Sequence.retry(access: @access, id: @payload.fetch("operation_id"))
      def sequence_quote = Studio::Performance::Sequence.quote(access: @access, payload: @payload)

      def character_scene_catalog = Studio::Performance::SceneTemplates.catalog(access: @access, scene_id: @payload.fetch("scene_id"))
      def character_template_use = Studio::Performance::SceneTemplates.launch(access: @access, payload: @payload)
      def character_scene_prepare = Studio::Performance::CharacterScene.start(access: @access, payload: @payload)
      def character_scene_status
        @payload["operation_id"] ? Studio::Performance::CharacterScene.receipt(access: @access, id: @payload["operation_id"]) : Studio::Performance::CharacterScene.latest(access: @access, scene_id: @payload.fetch("scene_id"), script: @payload["script"]==true)
      end
      def character_scene_retry = Studio::Performance::CharacterScene.retry(access: @access, id: @payload.fetch("operation_id"))
      def character_scene_quote = Studio::Performance::CharacterScene.quote(access: @access, payload: @payload)

      def shots_save = Studio::Shots::Board.save(access: @access, payload: @payload)
      def shots_list = Studio::Shots::Board.list(access: @access, scene_id: @payload.fetch("scene_id"))

      def starter_scene_create
        Studio::NativeBlender::StarterCast.start(access: @access, payload: @payload)
      end
      def starter_scene_status
        Studio::NativeBlender::StarterCast.status(access: @access, asset_id: @payload["asset_id"])
      end

      def ai_status
        site=Studio::Ai::Setup.site_for(@access, @payload.fetch("scene_id"))
        identity = site.manifest.to_h["studio_ai_worker"] || { "mode"=>"local" }
        inventory=begin
          Studio::Ai::Runtime.new(site: site, identity: identity).inventory(telemetry: true)
        rescue ArgumentError, URI::InvalidURIError, KeyError, ActiveRecord::RecordNotFound, LightekVault::Service::AccessDenied,
               LightekVault::Crypto::DecryptionError, LightekVault::MasterKey::ConfigurationError
          { connected: false, recipes: [], models: [], reason_code: "worker_configuration_invalid",
            reason: "Studio could not load this website's saved Genesis worker configuration or credential. An infrastructure operator must check the worker assignment and Vault access." }
        end
        worker_id=Studio::Ai::Runtime.selection_id(identity)
        device=inventory.dig(:device, :type)
        worker=worker_id && inventory[:connected] && %w[cpu cuda].include?(device) ?
          [ { id: worker_id, label: worker_id == Studio::Ai::Runtime::LOCAL_WORKER_ID ? "Local Genesis worker" : "Genesis worker",
            video: device=="cuda", image: inventory[:models].grep(Studio::Ai::Runtime::SD15_CHECKPOINT).any? } ] : []
        inventory.merge(genesis_workers: worker, render_pools: Studio::Compute::ProceduralMovie.pools(site),
          performances: Studio::Ai::Performances.inventory)
      end
      def workflow_create = Studio::Workflows::Production.start(access: @access, payload: @payload)
      def workflow_plan = Studio::Workflows::Production.plan(access: @access, payload: @payload)
      def workflow_save = Studio::Workflows::Production.save(access: @access, payload: @payload)
      def workflow_quote = Studio::Workflows::Production.start(access: @access, payload: @payload, final: true)
      def workflow_status
        scene=Studio::Workflows::Production.scene!(@access, @payload.fetch("scene_id"))
        queue=Studio::Compute::Queue.dedicated? ? Studio::Compute::Queue.dedicated_name : "studio"
        Studio::Layered::Runtime.status.merge(queue: queue, assets: Studio::Layered::Composition.catalog,
          composition: scene.settings["composition_2d"], lock_version: scene.lock_version)
      end
      def ai_setup_status = Studio::Ai::Setup.status(access: @access, payload: @payload)
      def ai_setup_install = Studio::Ai::Setup.start(access: @access, payload: @payload)
      def ai_generate
        return Studio::Ai::Performances.start(access: @access, payload: @payload) if Studio::Ai::Performances::RECIPES.key?(@payload["recipe"])
        Studio::Ai::Generation.start(access: @access, payload: @payload)
      end
      def ai_jobs
        Studio::Ai::Generation.list(access: @access, scene_id: @payload.fetch("scene_id"))
      end

      def project_create
        key=@payload.fetch("request_key").to_s
        name=@payload.fetch("name").to_s.strip
        raise ArgumentError, "Name your production (up to 120 characters)" unless name.present? && name.length<=120
        raise ArgumentError, "A project request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        format=Studio::Editing::Timeline.format(@payload.fetch("format", "landscape"))
        animation=@payload["studio_entry"]=="stage"
        raise ArgumentError, "Choose a video format for animation" if animation && format["output"]!="video"
        @access.user.with_lock do
          project=StudioProject.find_by(owner: @access.user, request_key: key)
          if project
            raise ArgumentError, "This creation request belongs to another workspace" unless project.site_id==@access.site_id.to_i
          else
            project=StudioProject.create!(owner: @access.user, site_id: @access.site_id, name: name, request_key: key)
            scene=project.studio_scenes.first!
            settings=scene.settings.merge("compute_profile"=>"cpu_economy", "render_engine"=>"CYCLES",
              "timeline"=>format.merge("export_preset"=>"review", "clips"=>[]))
            if animation
              settings.merge!("studio_entry"=>"stage", "resolution_x"=>format.fetch("width"),
                "resolution_y"=>format.fetch("height"), "fps"=>format.fetch("fps"))
            end
            scene.update!(name: animation ? "Scene 1" : "Sequence 01", settings: settings)
          end
          { project_id: project.id, scene_id: project.studio_scenes.first!.id }
        end
      end

      def music_place = Studio::Music::Composition.place(access: @access, payload: @payload)
      def music_save = Studio::Music::Composition.save(access: @access, payload: @payload)

      def cast_retry = Studio::Performance::Cast.retry(access: @access, payload: @payload)
      def artwork_illustrate = Studio::NativeBlender::Artwork.illustrate(access: @access, payload: @payload)
      def artwork_create = Studio::NativeBlender::Artwork.create(access: @access, payload: @payload)
      def artwork_retry = Studio::NativeBlender::Artwork.retry(access: @access, payload: @payload)
      def cast_create = Studio::Performance::Cast.create(access: @access, payload: @payload)
      def cast_register = Studio::Performance::Cast.register(access: @access, payload: @payload)
      def cast_place = Studio::Performance::Cast.place(access: @access, payload: @payload)
      def performance_analyze = Studio::Performance::LipSync.start(access: @access, payload: @payload)
      def performance_analysis
        scene=@access.scene!(@payload.fetch("scene_id"))
        Studio::Performance::LipSync.receipt(Studio::Performance::LipSync.find(access: @access, scene: scene, id: @payload.fetch("operation_id")))
      end
      def look_status = Studio::NativeBlender::Appearance.status(access: @access, payload: @payload)
      def look_save = Studio::NativeBlender::Appearance.save(access: @access, payload: @payload)
      def material_save = Studio::NativeBlender::Appearance.save(access: @access, payload: @payload, material: true)
      def motion_save = Studio::Performance::MotionPlan.save(access: @access, payload: @payload)
      def performance_save = Studio::Performance::Take.save(access: @access, payload: @payload)
      def performance_remove = Studio::Performance::Take.remove(access: @access, payload: @payload)

      def performance_preview
        scene=@access.scene!(@payload.fetch("scene_id"))
        if @payload["operation_id"]
          operation=scene.studio_operations.where(capability: "studio.workspace.performance.preview").find(@payload["operation_id"])
        else
          scene_playback=@payload["scene_playback"]==true
          script_preview=scene_playback && scene.settings["script_preview"]==true
          max_seconds=script_preview ? Studio::Performance::ScriptPreview::DURATION : 8
          seconds=Float(@payload.fetch("preview_seconds", script_preview ? max_seconds : 3))
          unless seconds.finite? && (script_preview ? seconds==max_seconds : seconds.between?(0.25, max_seconds))
            raise ArgumentError, script_preview ? "Render the full 20-second script preview" : "Choose a preview lasting 0.25–8 seconds"
          end
          starts=scene.scene_objects.flat_map do |object|
            [ object.definition.dig("performance", "start"), *Array(object.definition["motion_clips"]).map { |clip| clip["start"] } ].compact
          end
          raise ArgumentError, "Save a character performance first" if !scene_playback && starts.empty?
          raise ArgumentError, "Add a character or set before playing the scene" if scene_playback && scene.scene_objects.empty?
          @access.user.with_lock do
            revision=scene.settings.fetch("native_revision", 0)
            operation=scene.studio_operations.where(capability: "studio.workspace.performance.preview", status: %w[pending running]).detect do |preview|
              (preview.metadata["scene_playback"]==true)==scene_playback && preview.metadata.fetch("preview_seconds", 3)==seconds && preview.metadata["native_revision"]==revision
            end
            unless operation
              recent=StudioOperation.where(studio_project_id: @access.projects.select(:id), capability: "studio.workspace.performance.preview").where("created_at > ?", 1.minute.ago).count
              raise ArgumentError, "Wait before requesting another performance preview" if recent>=4
              manifest=Blender::ManifestBuilder.new(scene).call.deep_dup
              settings=manifest["scene"]["settings"]
              fps=settings.fetch("fps", 24).to_f/settings.fetch("fps_base", 1)
              last=settings.fetch("frame_end", 250)
              first=scene_playback ? settings.fetch("frame_start", 1) : 1+(starts.min*fps).round
              first=[ first, last ].min
              width=settings.fetch("resolution_x", 1280);height=settings.fetch("resolution_y", 720)
              edge=script_preview ? 512 : 320
              factor=edge.to_f/[ width, height ].max
              settings.merge!("resolution_x"=>((width*factor/2).round*2).clamp(64, edge),
                "resolution_y"=>((height*factor/2).round*2).clamp(64, edge), "samples"=>(script_preview ? 4 : 8),
                "frame_start"=>first, "frame_end"=>[ first+(seconds*fps).round-1, last ].min, "frame_current"=>first)
              manifest["outputs"]={ "animation"=>true, "blend"=>true }
              operation=scene.studio_operations.create!(studio_project: scene.studio_project, production: scene.production, operation_type: "build_scene", provider: "blender", capability: "studio.workspace.performance.preview", status: "pending", intent: { "user_id"=>@access.user.id }, manifest: manifest, metadata: { "performance_preview"=>true, "draft_preview"=>true, "scene_playback"=>scene_playback, "preview_seconds"=>seconds, "native_revision"=>revision })
              StudioBlenderPreviewJob.perform_later(operation.id)
            end
          end
        end
        artifact=operation.artifacts.find_by(kind: "video")
        { operation_id: operation.id, status: operation.status, error: operation.error_message, stale: operation.metadata["native_revision"]!=scene.settings.fetch("native_revision", 0),
          url: artifact&.file&.attached? ? Rails.application.routes.url_helpers.rails_blob_path(artifact.file, only_path: true) : nil }
      end

      def writing_profiles
        { profiles: NevaehWritingProfile.where(enabled: true).includes(:language_model).order(:name).limit(100).select { |p| p.provider != "neural" || p.language_model&.available_to?(@access.user) }.map { |profile| { id: profile.id, name: profile.name, format: profile.format, provider: profile.provider } } }
      end

      def content_generate
        @access.scene!(@payload.fetch("scene_id"))
        profile = NevaehWritingProfile.where(enabled: true).find(@payload["profile_id"]) if @payload["profile_id"].present?
        NevaehIntelligences::WritingEngine.generate(format: @payload.fetch("format"), context: @payload.fetch("context"), profile: profile&.contract, actor: @access.user)
      end

      def scene_save
        scene = @access.scene!(@payload.fetch("scene_id"))
        workspace = @payload.fetch("workspace").to_h.deep_stringify_keys
        raise ArgumentError, "Workspace is too large" if workspace.to_json.bytesize > 250_000
        # Optimistic locking prevents silently overwriting a second open editor.
        scene.lock_version = Integer(@payload.fetch("lock_version"))
        scene.settings = scene.settings.to_h.merge("workspace" => workspace.slice("story", "visual", "delivery", "layout", "presets"))
        scene.save!
        { scene_id: scene.id, lock_version: scene.lock_version, workspace: scene.settings["workspace"] }
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "This scene changed in another editor. Refresh before saving again."
      end

      def visual_save
        scene = @access.scene!(@payload.fetch("scene_id"))
        scene.lock_version = Integer(@payload.fetch("lock_version"))
        settings = @payload.fetch("render_settings").to_h
        profile=settings.fetch("compute_profile", scene.settings.fetch("compute_profile", "custom"))
        raise ArgumentError, "Choose CPU economy or custom rendering" unless %w[cpu_economy custom].include?(profile)
        engine = settings.fetch("render_engine")
        raise ArgumentError, "Unsupported render engine" unless %w[BLENDER_EEVEE_NEXT CYCLES].include?(engine)
        width, height = Integer(settings.fetch("resolution_x")), Integer(settings.fetch("resolution_y"))
        raise ArgumentError, "Resolution must be between 64 and 4096 pixels" unless width.between?(64, 4096) && height.between?(64, 4096)
        scene.transaction do
          scene.settings = scene.settings.to_h.merge("compute_profile"=>profile, "render_engine" => engine, "resolution_x" => width, "resolution_y" => height,
            "transparent_background" => ActiveModel::Type::Boolean.new.cast(settings["transparent_background"]))
          timeline={}
          %w[frame_start frame_end frame_current fps samples].each { |key| timeline[key]=Integer(settings[key]) if settings.key?(key) }
          raise ArgumentError, "Use an FPS from 1 to 120" if timeline["fps"] && !timeline["fps"].between?(1, 120)
          raise ArgumentError, "Use 1–256 preview samples" if timeline["samples"] && !timeline["samples"].between?(1, 256)
          first=timeline.fetch("frame_start", scene.settings.fetch("frame_start", 1));last=timeline.fetch("frame_end", scene.settings.fetch("frame_end", 250))
          frame=timeline.fetch("frame_current", scene.settings.fetch("frame_current", first))
          raise ArgumentError, "Choose an ordered Blender frame range and a frame within it" unless first.between?(-1000000, 1000000) && last.between?(first, 1000000) && frame.between?(first, last)
          scene.settings=scene.settings.merge(timeline)
          if @payload["object_id"].present?
            object = scene.scene_objects.find(@payload["object_id"])
            properties = @payload.fetch("properties", {}).to_h
            definition = object.definition.to_h.deep_dup
            if object.object_type == "camera"
              definition["lens"] = bounded_number(properties.fetch("lens"), 2, 250)
            elsif object.object_type.end_with?("_light")
              definition["energy"] = bounded_number(properties.fetch("energy"), 0, 1_000_000)
              definition["color"] = color(properties.fetch("color"), 3)
              definition["size"] = bounded_number(properties.fetch("size", 5), 0.001, 1000) if object.object_type == "area_light"
            else
              definition["material"] = definition.fetch("material", {}).merge("color" => color(properties.fetch("color"), 4))
            end
            object.update!(definition: definition)
          end
          scene.save!
        end
        { scene_id: scene.id, lock_version: scene.lock_version }
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "This scene changed in another editor. Refresh before saving again."
      end

      def project_delete
        project = @access.projects.find(@payload.fetch("project_id"))
        project.with_lock { project.destroy! }
        { deleted_project_id: project.id }
      end

      def template_save
        source = @access.projects.find(@payload.fetch("project_id"))
        copy_project(source, template: true)
      end

      def template_use
        source = @access.projects.where(is_template: true).find(@payload.fetch("project_id"))
        copy_project(source, template: false)
      end

      def render_quote
        scene = @access.scene!(@payload.fetch("scene_id"))
        return Studio::Compute::ProceduralMovie.quote(scene: scene, actor: @access.user, site_id: @access.site_id, payload: @payload) if @payload.key?("scene_preset")
        operation=nil
        if @payload["shot_id"].present?
          key=@payload.fetch("request_key").to_s
          raise ArgumentError, "A shot quote request key is required" unless Studio::Shots::Board::KEY.match?(key)
          scene.with_lock do
            manifest, metadata=Studio::Shots::Board.snapshot(scene, @payload["shot_id"])
            Studio::Compute::Guardrails.economy_manifest!(manifest)
            Studio::Compute::Federation::Contract.validate!(manifest) if ENV["STUDIO_CPU_REMOTE"] == "1" && Studio::Compute::CpuProfile.economy?(manifest)
            operation=scene.studio_operations.where("metadata ->> 'shot_request_key' = ?", key).first
            if operation
              raise ArgumentError, "This quote request belongs to a different shot revision" unless operation.metadata["shot_fingerprint"]==metadata["shot_fingerprint"] && operation.metadata["shot_id"]==metadata["shot_id"]
            else
              raise ArgumentError, "The scene changed. Save or refresh the storyboard before quoting." unless scene.lock_version==Integer(@payload.fetch("lock_version"))
              operation=scene.studio_operations.create!(studio_project: scene.studio_project, production: scene.production, operation_type: "build_scene", provider: "blender", capability: "studio.render.preview", status: "awaiting_payment", intent: { "user_id"=>@access.user.id }, manifest: manifest, metadata: metadata.merge("shot_request_key"=>key))
            end
          end
        else
          manifest=Blender::ManifestBuilder.new(scene).call
          if @payload.fetch("output", "still")=="movie"
            first=Integer(scene.settings.fetch("frame_start", 1));last=Integer(scene.settings.fetch("frame_end", 250))
            raise ArgumentError, "Export a shot of 1–2400 frames at a time" unless first>=1 && (last-first+1).between?(1, 2400)
            manifest["outputs"]={ "blend"=>true, "animation"=>true, "bundle"=>scene.blender_bundle.attached? }
          end
          Studio::Compute::Guardrails.economy_manifest!(manifest)
          Studio::Compute::Federation::Contract.validate!(manifest) if ENV["STUDIO_CPU_REMOTE"] == "1" && Studio::Compute::CpuProfile.economy?(manifest)
          operation=scene.studio_operations.create!(studio_project: scene.studio_project, production: scene.production, operation_type: "build_scene", provider: "blender", capability: "studio.render.preview", status: "awaiting_payment", intent: { "user_id"=>@access.user.id }, manifest: manifest)
        end
        Studio::Billing::Quote.call(operation: operation, rail: :stripe_card) if operation.cost_quote.blank?
        { operation_id: operation.id, quote: operation.reload.cost_quote, status: operation.status, operation_type: operation.operation_type }
      end

      def render_resume
        operation=StudioOperation.where(studio_project_id: @access.projects.where(site_id: @access.site_id).select(:id)).find(@payload.fetch("operation_id"))
        Studio::Compute::Lease.reconcile!(StudioOperation.where(id: operation.id))
        enqueue=false
        operation.with_lock do
          eligible=(operation.provider=="blender" && operation.manifest.dig("outputs", "animation") && Studio::Compute::CpuProfile.economy?(operation.manifest)) ||
            (operation.provider=="layered_2d" && operation.manifest.dig("composition_2d", "version")==1)
          raise ArgumentError, "Only a paid CPU render can retry" unless eligible && operation.paid? && !operation.metadata["draft_preview"]
          return { operation_id: operation.id, status: operation.status } if %w[pending running completed].include?(operation.status)
          raise ArgumentError, "Only failed renders can resume" unless operation.status=="failed"
          metadata = operation.metadata.deep_dup
          metadata["remote_cpu"]["resume_requested"] = true if metadata["remote_cpu"].is_a?(Hash)
          operation.update!(status: "pending", error_message: nil, completed_at: nil, metadata: metadata)
          enqueue=true
        end
        ExecuteStudioOperationJob.perform_later(operation.id) if enqueue
        { operation_id: operation.id, status: operation.status }
      end

      def render_checkout
        projects = @access.projects
        projects = projects.where(site_id: @access.site_id) if @payload["scope_site"]
        operation = StudioOperation.where(studio_project_id: projects.select(:id)).find(@payload.fetch("operation_id"))
        raise ArgumentError, "Render is not awaiting payment" unless operation.status == "awaiting_payment"
        # Origin is injected by the controller; the client cannot choose redirects.
        return_url = if @payload["scope_site"]
          "#{@payload.fetch('origin')}/dashboard/studio-broadcasting/workspace/#{operation.studio_scene_id}?site_id=#{@access.site_id}#/studio/#{operation.studio_scene_id}/deliver"
        else
          "#{@payload.fetch('origin')}/lightek/index.html#/studio/#{operation.studio_scene_id}/publish"
        end
        checkout = Studio::Billing::Checkout.call(operation: operation, payer: @access.user, success_url: return_url, cancel_url: return_url)
        { checkout_url: checkout.respond_to?(:url) ? checkout.url : checkout.fetch(:url) }
      end

      def artifact_reuse
        reuse_artifact
      end

      def reuse_artifact(allow_campaign_draft: false)
        project=@access.projects.find(@payload.fetch("project_id"))
        operation=project.studio_operations.where(status: "completed").joins(:artifacts).where(artifacts: { id: @payload.fetch("artifact_id") }).first!
        private_source=operation.metadata["draft_preview"]==true
        if private_source && !(allow_campaign_draft && operation.capability=="marketing.campaign.produce")
          raise ArgumentError, "Export the full clip before sharing this draft"
        end
        artifact=operation.artifacts.find(@payload.fetch("artifact_id"))
        raise ArgumentError, "Choose a completed image, video or audio artifact" unless artifact.file.attached? && %w[preview image video audio].include?(artifact.kind)
        asset=nil
        @access.user.with_lock do
          key="render-artifact-#{artifact.id}"
          asset=StudioAsset.find_by(owner_id: @access.user.id, request_key: key)
          unless asset
            asset=StudioAsset.new(owner: @access.user, site_id: @access.site_id, studio_project: project, name: (operation.metadata["shot_name"].presence || artifact.filename.to_s).first(160),
              request_key: key, kind: artifact.kind=="preview" ? "image" : artifact.kind, status: "uploaded",
              metadata: private_source ? { "private_social_source"=>true } : {})
            asset.file.attach(artifact.file.blob)
            asset.save!
            Studio::Compute::CloudIngest.enqueue!(asset)
          end
        end
        { asset_id: asset.id, status: asset.status }
      end

      # A single retryable handoff from a completed production shot to its scene edit.
      private :reuse_artifact

      def artifact_use
        scene=@access.scene!(@payload.fetch("scene_id"))
        project=scene.studio_project
        operation=project.studio_operations.where(status: "completed").joins(:artifacts).where(artifacts: { id: @payload.fetch("artifact_id") }).first!
        raise ArgumentError, "Draft previews are for review. Export the full shot before adding it to the episode." if operation.metadata["draft_preview"]
        if @payload["shot_id"].present?
          _, metadata=Studio::Shots::Board.snapshot(scene, @payload["shot_id"])
          raise ArgumentError, "Render the current storyboard shot before adding it to the edit." unless operation.studio_scene_id==scene.id && operation.metadata["shot_id"]==metadata["shot_id"] && operation.metadata["shot_fingerprint"]==metadata["shot_fingerprint"]
        end
        key=@payload.fetch("request_key").to_s
        raise ArgumentError, "A render handoff request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        @payload["project_id"]=project.id
        result=artifact_reuse
        asset=StudioAsset.for_actor(@access).where(site_id: @access.site_id).find(result.fetch(:asset_id))
        return result.merge(error: asset.error_message) if asset.status=="failed"
        return result unless asset.status=="ready"
        @payload.merge!("asset_id"=>asset.id, "placement"=>"append")
        asset_use(append_picture: asset.kind!="audio")
        # The idempotency receipt omits the timeline; return the current edit on retries.
        { status: "ready", asset_id: asset.id, scene_id: scene.id, lock_version: scene.reload.lock_version, timeline: scene.settings.fetch("timeline") }
      end

      def social_accounts
        project = @access.projects.where(site_id: @access.site_id).find(@payload.fetch("project_id"))
        Studio::Broadcasting::Access.authorize!(@access.user, project.site)
        connections = LightekMarketing::SocialConnection.where(site_id: project.site_id, enabled: true, provider: %w[tiktok instagram])
        { connections: connections.order(:id).map { |row| { id: row.id, provider: row.provider, label: row.account_label } },
         youtube_enabled: LightekPwa::YoutubePublishing.central_enabled?(project.site) || LightekReservations::Federation::Client.config(project.site).present?,
         youtube_origin: "https://#{project.site.host}" }
      end

      def social_options
        project = @access.projects.where(site_id: @access.site_id).find(@payload.fetch("project_id"))
        connection = Studio::Publishers::SocialTransport.connection!(@payload.fetch("connection_id"), actor: @access.user, project: project)
        { options: Studio::Publishers::TikTok.options!(connection: connection, actor: @access.user, project: project) }
      end

      def artifact_publish
        project = @access.projects.find(@payload.fetch("project_id"))
        publication = nil
        project.with_lock do
          key = @payload.fetch("request_key").to_s
          raise ArgumentError, "Request key required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
          platform=@payload.fetch("platform", "lightek_social")
          raise ArgumentError, "Choose a supported publishing destination" unless %w[lightek_social lightek_streaming octavia tiktok instagram].include?(platform)
          metadata = { "user_id" => @access.user.id, "site_id" => @access.site_id, "request_key" => key,
            "audience" => @payload.fetch("audience", "everyone"), "title" => @payload["title"], "content" => @payload["content"], "community_slug" => @payload["community_slug"] }
          if platform == "lightek_social" && @payload["youtube_preparation"] == true
            raise ArgumentError, "Review the clip before preparing it for YouTube" unless @payload["reviewed"] == true
            metadata["youtube_preparation"] = true
            if @payload.key?("youtube_made_for_kids")
              made_for_kids=@payload["youtube_made_for_kids"]
              raise ArgumentError, "Confirm distribution rights and choose the YouTube audience" unless @payload["youtube_consent"]==true && [ true, false ].include?(made_for_kids)
              metadata["youtube_submission"]={ "consent"=>true, "made_for_kids"=>made_for_kids }
            end
          end
          if %w[tiktok instagram].include?(platform)
            raise ArgumentError, "Review the video and social settings before submitting" unless @payload["reviewed"]==true
            connection=Studio::Publishers::SocialTransport.connection!(@payload.fetch("connection_id"), actor: @access.user, project: project)
            raise ArgumentError, "Choose a matching social account" unless connection.provider==platform
            metadata.merge!("reviewed"=>true, "connection_id"=>connection.id, "tiktok_settings"=>@payload["tiktok_settings"])
          end
          fingerprint=Digest::SHA256.hexdigest(@payload.except("user_id", "site_id", "origin", "request_key").to_json)
          metadata["input_fingerprint"]=fingerprint
          publication = project.studio_publications.find_by(request_key: key)
          publication ||= project.studio_publications.where(platform: platform, artifact_id: @payload.fetch("artifact_id")).detect { |pub| pub.metadata["input_fingerprint"]==fingerprint } if %w[tiktok instagram].include?(platform)
          raise ArgumentError, "This request key belongs to different publishing inputs" if publication && publication.metadata["input_fingerprint"] && publication.metadata["input_fingerprint"]!=fingerprint
          unless publication
            operation = project.studio_operations.where(status: "completed").joins(:artifacts).where(artifacts: { id: @payload.fetch("artifact_id") }).first!
            raise ArgumentError, "Export the full clip before sharing this draft" if operation.metadata["draft_preview"]
            artifact = operation.artifacts.find(@payload.fetch("artifact_id"))
            metadata["sources"] = Array(operation.manifest["credits"])
            raise ArgumentError, "OTT publishing requires a video master" if platform!="lightek_social" && !artifact.file.blob.content_type.start_with?("video/")
            time = @payload["publish_at"].present? ? Time.iso8601(@payload["publish_at"]) : nil
            publication = project.studio_publications.create!(artifact: artifact, production: operation.production,
              platform: platform, request_key: key, status: time&.future? ? "scheduled" : "draft", scheduled_at: time,
              metadata: metadata)
            if ActiveModel::Type::Boolean.new.cast(@payload["spatial"])
              scene=operation.studio_scene || @access.scene!(@payload.fetch("scene_id"))
              Studio::Spatial::Publication.capture!(publication, access: @access, scene: scene, remix: ActiveModel::Type::Boolean.new.cast(@payload["allow_remix"]), rights_confirmed: ActiveModel::Type::Boolean.new.cast(@payload["spatial_rights"]))
            end
          end
        end
        StudioPublicationDispatchJob.perform_later(publication.id)
        { publication_id: publication.id, status: publication.status }
      end

      def timeline_save
        scene=@access.scene!(@payload.fetch("scene_id"))
        raw=@payload.fetch("timeline").to_h.deep_stringify_keys
        ids=Array(raw["clips"]).map { |c|Integer(c.fetch("asset_id")) }
        assets=StudioAsset.for_actor(@access).where(id: ids).index_by(&:id)
        timeline=Studio::Editing::Timeline.normalize(raw, assets: assets, allow_empty: true)
        scene.lock_version=Integer(@payload.fetch("lock_version"))
        scene.update!(settings: scene.settings.to_h.merge("timeline"=>timeline))
        { timeline: timeline, scene_id: scene.id, lock_version: scene.lock_version }
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "The scene changed in another editor. Refresh before saving."
      end

      def timeline_quote
        scene=@access.scene!(@payload.fetch("scene_id"))
        source_asset_id=@payload["source_asset_id"]
        source_artifact_id=@payload["source_artifact_id"]
        social=@payload["social_prepare"]==true
        raise ArgumentError, "Choose one source clip" if source_asset_id && source_artifact_id
        if source_artifact_id
          source=scene.studio_operations.where(status: "completed").joins(:artifacts).where(artifacts: { id: source_artifact_id, kind: "video" }).first!
          if source.metadata["draft_preview"] && source.capability!="marketing.campaign.produce"
            raise ArgumentError, "Export the full clip before preparing it for social publishing"
          end
          @payload=@payload.merge("project_id"=>scene.studio_project_id, "artifact_id"=>source_artifact_id)
          imported=reuse_artifact(allow_campaign_draft: social)
          return imported unless imported[:status]=="ready"
          source_asset_id=imported.fetch(:asset_id)
        end
        if source_asset_id
          asset=StudioAsset.for_actor(@access).where(site_id: @access.site_id, status: "ready", kind: "video").find(source_asset_id)
          duration=asset.metadata["duration"].to_f
          raise ArgumentError, "Choose a clip between one frame and ten minutes long" unless duration.between?(1.0/30, 600)
          timeline=Studio::Editing::Timeline.format("portrait").merge("fit"=>"cover", "clips"=>[ { "asset_id"=>asset.id, "out"=>duration } ])
          assets={ asset.id=>asset }
        else
          timeline=scene.settings.fetch("timeline")
          assets=StudioAsset.for_actor(@access).where(site_id: @access.site_id, id: timeline.fetch("clips").map { |c|c.fetch("asset_id") }).index_by(&:id)
        end
        timeline=Studio::Editing::Timeline.normalize(timeline, assets: assets)
        operation=nil
        scene.with_lock do
          metadata={}
          if social
            raise ArgumentError, "Choose a clip for the publishing queue" unless source_asset_id
            metadata["social_source"]=source_artifact_id ? "render-#{Integer(source_artifact_id)}" : Integer(source_asset_id).to_s
            operation=scene.studio_operations.where(capability: "studio.workspace.timeline.quote", status: %w[awaiting_payment pending running completed])
              .where("metadata ->> 'social_source' = ? AND CAST(intent ->> 'user_id' AS TEXT) = ?", metadata["social_source"], @access.user.id.to_s).recent_first.first
          end
          operation ||= scene.studio_operations.create!(studio_project: scene.studio_project, production: scene.production, operation_type: "edit_media", provider: "ffmpeg", capability: "studio.workspace.timeline.quote", status: "awaiting_payment", intent: { "user_id"=>@access.user.id }, manifest: { "timeline"=>timeline }, metadata: metadata)
          Studio::Billing::Quote.call(operation: operation, rail: :stripe_card) if operation.status=="awaiting_payment" && operation.cost_quote.blank?
        end
        { operation_id: operation.id, quote: operation.reload.cost_quote, status: operation.status, operation_type: operation.operation_type }
      end

      def asset_place
        scene=@access.scene!(@payload.fetch("scene_id"))
        asset=StudioAsset.for_actor(@access).where(status: "ready", kind: %w[blend glb]).find(@payload.fetch("asset_id"))
        category=@payload.fetch("category", "prop")
        raise ArgumentError, "Choose a supported production role" unless %w[character environment prop vehicle architecture geometry].include?(category)
        object=scene.scene_objects.create!(name: asset.name, object_type: "imported_asset", position: scene.scene_objects.maximum(:position).to_i+1,
          definition: { "asset_id"=>asset.id, "category"=>category, "asset_proxy_url"=>"/api/lightek/pwa/assets/#{asset.id}/proxy", "location"=>[ 0, 0, 0 ], "rotation"=>[ 0, 0, 0 ], "scale"=>[ 1, 1, 1 ] })
        { scene_id: scene.id, object_id: object.id }
      end

      def assets_list
        scope=listed_assets.order(id: :desc)
        if @payload.key?("asset_ids")
          ids=@payload.fetch("asset_ids")
          raise ArgumentError, "Request at most 64 media references" unless ids.is_a?(Array) && ids.length<=64
          ids=ids.map { |value|id=Integer(value);raise ArgumentError, "Use positive whole asset IDs" unless id>0 && Float(value)==id;id }
          scope=scope.where(site_id: @access.site_id, id: ids)
        end
        scope=scope.where(kind: "image", status: "ready").joins(proxy_attachment: :blob).where(active_storage_blobs: { content_type: %w[image/png image/jpeg image/webp] }).where("active_storage_blobs.byte_size BETWEEN 1 AND ?", 10.megabytes).includes(proxy_attachment: :blob) if @payload["surface"]=="ai_input"
        if @payload["surface"]=="ai_performance"
          scope=scope.where(site_id: @access.site_id, status: "ready", kind: %w[image video audio]).joins(proxy_attachment: :blob)
            .where(active_storage_blobs: { content_type: Studio::Ai::Performances::MIME_EXTENSIONS.keys })
            .where("active_storage_blobs.byte_size BETWEEN 1 AND ?", Studio::Ai::Performances::LIMIT)
        end
        scope=scope.where("id < ?", Integer(@payload["before"])) if @payload["before"].present?
        scope=scope.where(site_id: @access.site_id) if @payload["scope_site"]
        scope=scope.where(kind: %w[blend audio video]) if @payload["surface"]=="performance"
        design = @payload["surface"] == "character_design"
        if design
          archived = @payload["archived"] == true
          scope = scope.where(site_id: @access.site_id, kind: %w[image blend])
            .where("studio_assets.metadata ->> 'character_design_archived_at' IS #{archived ? 'NOT NULL' : 'NULL'}")
            .includes(:file_attachment, :native_attachment, :bundle_attachment, :proxy_attachment, :thumbnail_attachment, :character_photo_attachment)
        end
        records=scope.limit(101).to_a
        more=records.length>100
        records=records.first(100)
        catalogs = if design
          {}
        else
          { creation_recipes: Studio::NativeBlender::Create.items, media_presets: Studio::NativeBlender::MediaPresets.items,
            builtins: Studio::Library::Catalog.items, camera_presets: Studio::NativeBlender::CameraSettings.presets,
            blender_demos: Studio::NativeBlender::DemoCatalog.items }
        end
        catalogs.merge(next_before: (records.last.id if more), assets: records.map { |asset|
          { id: asset.id, name: asset.name, kind: asset.kind, status: asset.status, error: asset.error_message, metadata: asset_list_metadata(asset, design: design),
            url: asset.file.attached? ? "/api/lightek/pwa/assets/#{asset.id}/original" : nil, bundle_url: asset.bundle.attached? ? "/api/lightek/pwa/assets/#{asset.id}/bundle" : nil, native_url: asset.native.attached? ? "/api/lightek/pwa/assets/#{asset.id}/native" : nil, proxy_url: asset.proxy.attached? ? "/api/lightek/pwa/assets/#{asset.id}/proxy" : nil,
            thumbnail_url: asset.thumbnail.attached? ? "/api/lightek/pwa/assets/#{asset.id}/thumbnail" : nil }.merge(cloud_queue_projection(asset)) })
      end

      def assets_archive
        ids = @payload["asset_ids"]
        archive = @payload["archived"]
        unless @access.site_id && [ true, false ].include?(archive) && ids.is_a?(Array) &&
               ids.length.between?(1, 100) && ids.all? { |id| id.is_a?(Integer) && id.positive? } && ids.uniq == ids
          raise ArgumentError, "Select up to 100 finished assets to archive or restore"
        end

        StudioAsset.transaction do
          records = listed_assets.where(owner: @access.user, site_id: @access.site_id,
            kind: %w[image blend], id: ids).order(:id).lock.to_a
          raise ActiveRecord::RecordNotFound unless records.length == ids.length
          unless records.all? { |asset| %w[ready failed].include?(asset.status) }
            raise ArgumentError, "Wait until the selected assets have finished processing"
          end

          archived_at = Time.current.iso8601
          records.each do |asset|
            metadata = asset.metadata
            next if metadata["character_design_archived_at"].present? == archive

            updated = archive ? metadata.merge("character_design_archived_at" => archived_at) :
              metadata.except("character_design_archived_at")
            asset.update!(metadata: updated)
          end
        end
        { asset_ids: ids, archived: archive }
      end

      def listed_assets
        StudioAsset.for_actor(@access)
          .where("COALESCE(CAST(studio_assets.metadata ->> 'private_social_source' AS TEXT), 'false') NOT IN ('true', '1')")
      end
      private :listed_assets

      def asset_list_metadata(asset, design:)
        if design
          metadata = asset.metadata.slice("performer_build", "photo_character", "performer_phase", "revision_of_asset_id", "portrait_asset_id", "ai_phase", "artwork_phase")
          if (build = asset.metadata["grease_pencil_build"])
            metadata["photo_artwork"] = build["look"] == "photo"
            metadata["portrait_performance"] = build["look"] == "portrait"
            metadata["portrait_preview"] = metadata["portrait_performance"] && asset.proxy.attached?
            metadata["face_body_asset_id"] = build.dig("face_body", "asset_id") if metadata["portrait_performance"]
            metadata["grease_pencil"] = !metadata["photo_artwork"] && !metadata["portrait_performance"]
            metadata["photo_source_id"] = build.dig("layers", 0, "source_id") if metadata["photo_artwork"] || metadata["portrait_performance"]
          end
          if asset.kind == "image"
            illustration = asset.metadata["portrait_illustration"]
            metadata["reference_asset_id"] = illustration&.fetch("source_id", nil) || asset.metadata.dig("ai_input_source", "asset_id")
            metadata["portrait_illustration"] = illustration.present?
            if illustration
              metadata["illustration_direction"] = illustration["direction"]
              metadata["illustration_revision_of_id"] = illustration["revision_of_id"]
            end
          end
          metadata.merge("registered_cast" => asset.metadata["character_profile"].present?,
            "can_organize" => asset.owner_id == @access.user.id && %w[ready failed].include?(asset.status),
            "face_mount_body" => asset.metadata.dig("character_profile", "bones", "head").present? && !asset.bundle.attached?,
            "can_revise" => asset.owner_id == @access.user.id && asset.status == "ready" &&
              asset.metadata["performer_build"].present? && asset.metadata["character_profile"].present? && asset.character_photo.attached?)
        elsif %w[performance visual].include?(@payload["surface"])
          Studio::Performance::Cast.inventory(asset)
        else
          asset.metadata.except(Studio::Compute::CloudIngest::Lifecycle::KEY, "cloud_ingest_evidence")
        end
      end
      private :asset_list_metadata

      def cloud_queue_projection(asset)
        return {} unless Studio::Compute::CloudIngest.private?(asset)
        queue = Studio::Compute::CloudIngest::Lifecycle.snapshot(asset)
        # Do not expose actor identities, lease/dispatch IDs or private inputs.
        # Receipt contains IDs and digests only, never URLs or source bytes.
        { queue: queue, capabilities: {
          view: true, edit: false, render: false, publish: false, share: false,
          retry: Studio::Compute::CloudIngest.retry_permitted?(asset, @access.user)
        } }
      end
      private :cloud_queue_projection

      def blender_template_use
        Studio::NativeBlender::NativeTemplate.call(access: @access, payload: @payload)
      end

      def blender_preset_use
        Studio::NativeBlender::PresetUse.call(access: @access, payload: @payload)
      end

      def blender_authoring_edit
        Studio::NativeBlender::Authoring.call(access: @access, payload: @payload)
      end

      def blender_create
        Studio::NativeBlender::Create.call(access: @access, payload: @payload)
      end

      def blender_asset_save
        scene=@access.scene!(@payload.fetch("scene_id"))
        key=@payload.fetch("request_key").to_s
        raise ArgumentError, "An asset request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        operation=nil;asset=nil
        @access.user.with_lock do
          asset=StudioAsset.find_by(owner_id: @access.user.id, request_key: key)
          if asset
            raise ArgumentError, "Request key belongs to another asset" unless asset.site_id==@access.site_id && asset.metadata["saved_scene_id"]==scene.id
            return { asset_id: asset.id, status: asset.status }
          end
          scene.with_lock do
            raise ArgumentError, "The scene changed. Refresh before saving an asset." unless scene.lock_version==Integer(@payload.fetch("lock_version"))
            manifest=::Blender::ManifestBuilder.new(scene).call.deep_dup
            raise ArgumentError, "Save at most 500 scene objects at a time" if manifest.dig("scene", "objects").length>500
            manifest["outputs"]={ "blend"=>true, "bundle"=>scene.blender_bundle.attached? }
            asset=StudioAsset.create!(owner: @access.user, site_id: @access.site_id, studio_project: scene.studio_project,
              name: (@payload["name"].presence || scene.name).to_s.first(160), kind: "blend", status: "processing", request_key: key,
              metadata: { "saved_scene_id"=>scene.id, "sources"=>manifest["credits"] })
            operation=scene.studio_operations.create!(studio_project: scene.studio_project, production: scene.production,
              operation_type: "build_scene", provider: "blender", capability: "studio.workspace.blender.asset.save", status: "pending",
              intent: { "user_id"=>@access.user.id }, manifest: manifest, metadata: { "asset_id"=>asset.id, "asset_source_export"=>true })
          end
        end
        StudioAssetSaveJob.perform_later(operation.id)
        { asset_id: asset.id, status: asset.status, operation_id: operation.id }
      end

      def blender_runtime_status
        Studio::NativeBlender::Runtime.status
      end

      def blender_library_install
        keys=@payload["keys"] || Studio::NativeBlender::DemoCatalog.items.first(12).map { |item| item["key"] }
        raise ArgumentError, "Choose 1–12 official demos" unless keys.is_a?(Array) && keys.length.between?(1, 12)
        keys.each { |key| Studio::NativeBlender::DemoCatalog.fetch(key) }
        original=@payload
        begin
          results=keys.uniq.map do |key|
            @payload=original.merge("demo_key"=>key)
            blender_demo_import
          end
        ensure
          @payload=original
        end
        { imports: results }
      end

      def blender_object_save
        Studio::NativeBlender::ObjectEdit.call(access: @access, payload: @payload)
      end

      def blender_authoring_preview = blender_preview

      def blender_preview
        preview_capability=@action=="blender_authoring_preview" ? "studio.workspace.blender.authoring.preview" : "studio.workspace.blender.preview"
        scene=@access.scene!(@payload.fetch("scene_id"))
        if @action=="blender_preview" && @payload.key?("scene_preset")
          return Studio::Compute::ProceduralMovie.preview(scene: scene, access: @access, payload: @payload)
        end
        scope=scene.studio_operations.where(capability: preview_capability).where("metadata ->> 'procedural_preview_key' IS NULL")
        if @payload["operation_id"]
          operation=scope.find(@payload["operation_id"])
        else
          @access.user.with_lock do
            operation=scope.where(status: %w[pending running]).first
            unless operation
              count=StudioOperation.where(capability: preview_capability, studio_project_id: @access.projects.select(:id)).where("created_at > ?", 1.minute.ago).limit(100).to_a.count { |row| row.intent["user_id"].to_i==@access.user.id }
              raise ArgumentError, "Wait for the current draft renders before requesting another preview" if count>=6
              manifest=::Blender::ManifestBuilder.new(scene).call.deep_dup
              frame=Integer(@payload.fetch("frame", scene.settings.fetch("frame_current", 1)))
              raise ArgumentError, "Choose a frame in this Blender scene" unless frame.between?(scene.settings.fetch("frame_start", 1), scene.settings.fetch("frame_end", 250))
              manifest["scene"]["settings"]["frame_current"]=frame
              manifest["authoring_object_id"]=scene.scene_objects.find(@payload["object_id"]).id if @action=="blender_authoring_preview" && @payload["object_id"].present?
              manifest["outputs"]=@action=="blender_authoring_preview" ? { "glb"=>true, "preview"=>true, "authoring"=>true } : { "preview"=>true }
              width=scene.settings.fetch("resolution_x", 1280).to_f;height=scene.settings.fetch("resolution_y", 720).to_f
              factor=320/[ width, height ].max
              manifest["scene"]["settings"].merge!("resolution_x"=>(width*factor).round.clamp(64, 320), "resolution_y"=>(height*factor).round.clamp(64, 320), "resolution_percentage"=>100, "samples"=>2)
              operation=scene.studio_operations.create!(studio_project: scene.studio_project, production: scene.production, operation_type: "build_scene", provider: "blender", capability: preview_capability, status: "pending", intent: { "user_id"=>@access.user.id }, manifest: manifest, metadata: { "draft_preview"=>true, "native_revision"=>scene.settings.fetch("native_revision", 0) })
              StudioBlenderPreviewJob.perform_later(operation.id)
            end
          end
        end
        artifact=operation.artifacts.find_by(kind: "preview")
        inventory=operation.artifacts.find_by(kind: "authoring")
        authoring_data=inventory&.file&.attached? && inventory.file.blob.byte_size<5000000 ? JSON.parse(inventory.file.blob.download) : {}
        proxy=operation.artifacts.find_by(kind: "glb")
        { authoring: authoring_data, proxy_url: proxy&.file&.attached? ? Rails.application.routes.url_helpers.rails_blob_path(proxy.file, only_path: true) : nil, native_revision: operation.metadata["native_revision"], operation_id: operation.id, status: operation.status, frame: operation.manifest.dig("scene", "settings", "frame_current"), error: operation.error_message, url: artifact&.file&.attached? ? Rails.application.routes.url_helpers.rails_blob_path(artifact.file, only_path: true) : nil }
      end

      def blender_prepare
        asset=StudioAsset.for_actor(@access).where(kind: "blend").find(@payload.fetch("asset_id"))
        asset.with_lock do
          raise ArgumentError, "This Blender import is already processing" if %w[uploaded processing].include?(asset.status)
          asset.update!(status: "uploaded", error_message: nil)
        end
        Studio::Compute::CloudIngest.enqueue!(asset)
        { asset_id: asset.id, status: asset.status }
      end

      def blender_demo_import
        demo=Studio::NativeBlender::DemoCatalog.fetch(@payload.fetch("demo_key"))
        asset=nil
        @access.user.with_lock do
          asset=StudioAsset.find_or_initialize_by(owner_id: @access.user.id, request_key: "blender-demo-#{@access.site_id}-#{demo.fetch('key')}")
          unless asset.persisted?
            asset.assign_attributes(site_id: @access.site_id, name: demo.fetch("name"), kind: "blend", status: "uploaded", metadata: { "demo_key"=>demo["key"], "source"=>demo })
            asset.save!
          end
          asset.update!(status: "uploaded", error_message: nil) if asset.status=="failed"
        end
        StudioBlenderDemoImportJob.perform_later(asset.id) if asset.status=="uploaded"
        { asset_id: asset.id, status: asset.status }
      end

      def blender_camera_create
        scene=@access.scene!(@payload.fetch("scene_id"))
        key=@payload.fetch("request_key").to_s
        raise ArgumentError, "A camera request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        settings=Studio::NativeBlender::CameraSettings.preset(@payload.fetch("preset"))
        result=nil
        scene.with_lock do
          journal=scene.settings.fetch("library_requests", {})
          return journal[key] if journal[key]
          scene.lock_version=Integer(@payload.fetch("lock_version"))
          object=scene.scene_objects.create!(name: @payload["name"].presence || Studio::NativeBlender::CameraSettings::PRESETS.fetch(@payload["preset"]).first, object_type: "camera", position: scene.scene_objects.maximum(:position).to_i+1,
            definition: settings.merge("location"=>[ 6, -8, 4 ], "rotation"=>[ 72, 0, 0 ], "scale"=>[ 1, 1, 1 ], "look_at"=>[ 0, 0, 1.5 ]))
          result={ "scene_id"=>scene.id, "object_id"=>object.id, "lock_version"=>scene.lock_version+1 }
          scene.settings=scene.settings.merge("active_camera_object_id"=>object.id, "active_camera"=>object.name, "library_requests"=>journal.to_a.last(99).to_h.merge(key=>result))
          scene.settings=scene.settings.merge("render_engine"=>"CYCLES") if settings["camera_type"]=="PANO"
          scene.save!
        end
        result
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "The scene changed. Refresh before adding a camera."
      end

      def blender_camera_save
        scene=@access.scene!(@payload.fetch("scene_id"))
        result=nil
        scene.with_lock do
          scene.lock_version=Integer(@payload.fetch("lock_version"))
          camera=scene.scene_objects.where(object_type: "camera").find(@payload.fetch("object_id"))
          values=Studio::NativeBlender::CameraSettings.normalize(@payload.fetch("properties"), base: camera.definition)
          camera.update!(definition: camera.definition.merge(values))
          if ActiveModel::Type::Boolean.new.cast(@payload["active"])
            scene.settings=scene.settings.merge("active_camera_object_id"=>camera.id, "active_camera"=>camera.definition["blender_object_name"].presence || camera.name)
            scene.settings=scene.settings.merge("render_engine"=>"CYCLES") if values["camera_type"]=="PANO"
          end
          scene.settings=scene.settings.merge("blender_camera_revision"=>scene.settings.fetch("blender_camera_revision", 0).to_i+1)
          scene.save!
          result={ scene_id: scene.id, object_id: camera.id, lock_version: scene.lock_version }
        end
        result
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "The scene changed. Refresh before saving the camera."
      end

      def library_apply
        Studio::Library::Apply.call(access: @access, payload: @payload)
      end

      def voice_generate = Studio::VoiceGenerator.start(access: @access, payload: @payload)
      def voice_profiles = Studio::VoiceProfiles.list(access: @access)
      def voice_profile_remove = Studio::VoiceProfiles.remove(access: @access, id: @payload.fetch("id"))

      def asset_retry
        asset=StudioAsset.for_actor(@access).find(@payload.fetch("asset_id"))
        return Studio::VoiceGenerator.retry(access: @access, asset: asset) if asset.metadata["voice_generator"]
        if Studio::Compute::CloudIngest.private?(asset)
          raise ActiveRecord::RecordNotFound unless asset.site_id.to_s == @access.site_id.to_s
          Studio::Compute::CloudIngest.enqueue!(asset, actor: @access.user, retry_failed: true)
          return { asset_id: asset.id, status: asset.reload.status, queue: Studio::Compute::CloudIngest::Lifecycle.snapshot(asset) }
        end

        asset.with_lock do
          raise ArgumentError, "Only failed imports can be retried" unless asset.status=="failed"
          if asset.metadata["saved_scene_id"] && !asset.file.attached?
            operation=asset.studio_project.studio_operations.where(capability: "studio.workspace.blender.asset.save").detect { |row| row.metadata["asset_id"]==asset.id }
            raise ArgumentError, "The saved source operation is unavailable" unless operation && operation.status=="failed"
            operation.update!(status: "pending", error_message: nil)
            asset.update!(status: "processing", error_message: nil)
            StudioAssetSaveJob.perform_later(operation.id)
            return { asset_id: asset.id, status: asset.status }
          end
          asset.update!(status: "uploaded", error_message: nil)
        end
        asset.metadata["demo_key"] ? StudioBlenderDemoImportJob.perform_later(asset.id) : Studio::Compute::CloudIngest.enqueue!(asset)
        { asset_id: asset.id, status: asset.status }
      end

      def asset_use(append_picture: false)
        scene=@access.scene!(@payload.fetch("scene_id"))
        asset=StudioAsset.for_actor(@access).where(status: "ready", kind: %w[image audio video]).find(@payload.fetch("asset_id"))
        key=@payload.fetch("request_key").to_s
        raise ArgumentError, "A library request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        result=nil
        scene.with_lock do
          journal=scene.settings.fetch("library_requests", {})
          return journal[key] if journal[key]
          scene.lock_version=Integer(@payload.fetch("lock_version"))
          timeline=scene.settings.fetch("timeline", { "output"=>"video", "width"=>1280, "height"=>720, "clips"=>[] }).deep_dup
          placement=@payload.fetch("placement", "append")
          raise ArgumentError, "Choose append or overlay placement" unless %w[append overlay].include?(placement)
          ending_clips=timeline["clips"]
          if append_picture
            picture_ids=StudioAsset.for_actor(@access).where(id: ending_clips.map { |clip|clip["asset_id"] }, kind: %w[video image]).pluck(:id)
            ending_clips=ending_clips.select { |clip|picture_ids.include?(clip["asset_id"]) }
            occupied=timeline["clips"].map { |clip|clip.fetch("track", 0) }
            picture_track=ending_clips.last&.fetch("track", 0) || (0..15).find { |track|!occupied.include?(track) }
            raise ArgumentError, "Free a picture track before adding this shot" unless picture_track
          end
          ending=ending_clips.map { |clip| clip.fetch("start", 0)+(clip.fetch("out")-clip.fetch("in", 0))/clip.fetch("speed", 1) }.max || 0
          duration=asset.kind=="image" ? 5 : [ asset.metadata["duration"].to_f, 600 ].min
          raise ArgumentError, "This media has no usable duration. Retry its import." unless duration>0
          timeline["clips"]<<{ "asset_id"=>asset.id, "in"=>0, "out"=>duration, "start"=>placement=="overlay" ? 0 : ending,
            "track"=>placement=="overlay" ? timeline["clips"].map { |clip| clip.fetch("track", 0) }.max.to_i+1 : append_picture ? picture_track : 0, "gain"=>1 }
          assets=StudioAsset.for_actor(@access).where(id: timeline["clips"].map { |clip| clip["asset_id"] }).index_by(&:id)
          normalized=Studio::Editing::Timeline.normalize(timeline, assets: assets)
          result={ "scene_id"=>scene.id, "lock_version"=>scene.lock_version+1, "timeline"=>normalized }
          # Retain only the receipt, not a duplicate copy of the timeline per click.
          receipt=result.except("timeline")
          scene.settings=scene.settings.merge("timeline"=>normalized, "library_requests"=>journal.to_a.last(99).to_h.merge(key=>receipt))
          scene.save!
        end
        result
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "The scene changed. Refresh before adding media."
      end

      def asset_publish
        scene=@access.scene!(@payload.fetch("scene_id"))
        asset=StudioAsset.for_actor(@access).where(status: "ready", kind: %w[image audio video]).find(@payload.fetch("asset_id"))
        raise ArgumentError, "Private Cloud Studio assets cannot be published yet" if Studio::Compute::CloudIngest.private?(asset)
        raise ArgumentError, "Export the full clip before sharing this draft" if asset.metadata["private_social_source"]
        source=asset.proxy.attached? ? asset.proxy.blob : asset.file.blob
        platform=@payload.fetch("platform", "lightek_social")
        if platform!="lightek_social" && source.content_type!="video/mp4"
          raise ArgumentError, "OTT needs an MP4 video master. Add this asset to a timeline and export it first."
        end
        project=scene.studio_project
        artifact=nil
        project.with_lock do
          operation=project.studio_operations.where(operation_type: "asset_source", studio_scene_id: scene.id)
            .where("CAST(metadata ->> 'asset_id' AS TEXT) = ?", asset.id.to_s).first
          unless operation
            operation=project.studio_operations.create!(studio_scene: scene, production: scene.production, operation_type: "asset_source", provider: "library",
              capability: "studio.workspace.asset.publish", status: "completed", intent: { "user_id"=>@access.user.id }, metadata: { "asset_id"=>asset.id })
            artifact=operation.artifacts.create!(kind: asset.kind, filename: source.filename.to_s)
            artifact.file.attach(source)
          end
          artifact||=operation.artifacts.first!
        end
        @payload=@payload.merge("project_id"=>project.id, "artifact_id"=>artifact.id, "title"=>@payload["title"].presence || asset.name)
        artifact_publish
      end

      def asset_import
        project=@access.projects.where(site_id: @access.site_id).find(@payload["project_id"]) if @payload["project_id"]
        asset = nil
        @access.user.with_lock do
          key = @payload.fetch("request_key").to_s
          raise ArgumentError, "Invalid import request key" unless key.match?(/\A[a-zA-Z0-9-]{16,100}\z/)
          asset = StudioAsset.where(owner_id: @access.user.id, site_id: @access.site_id).find_by(request_key: key)
          if asset && project && asset.studio_project_id!=project.id
            raise ArgumentError, "This upload belongs to another project"
          end
          unless asset
            blob=ActiveStorage::Blob.find_signed(@payload["signed_id"].to_s)
            raise ArgumentError, "This upload expired. Choose the file again." unless blob
            raise ArgumentError, "Upload belongs to another account" unless blob.metadata["lightek_user_id"]==@access.user.id && blob.metadata["lightek_site_id"]==@access.site_id
            kind=blob.metadata["studio_kind"] || { "image"=>"image", "video"=>"video", "audio"=>"audio" }[blob.content_type.to_s.split("/").first]
            raise ArgumentError, "Unsupported asset type" unless %w[blend glb image audio video].include?(kind)
            asset=StudioAsset.new(owner: @access.user, site_id: @access.site_id, studio_project: project, name: @payload.fetch("name", blob.filename.to_s), kind: kind, request_key: key)
            asset.file.attach(blob)
            asset.save!
          end
        end
        Studio::Compute::CloudIngest.enqueue!(asset, actor: @access.user) unless asset.status=="ready"
        result = { asset_id: asset.id, status: asset.reload.status }
        result[:queue] = Studio::Compute::CloudIngest::Lifecycle.snapshot(asset) if Studio::Compute::CloudIngest.private?(asset)
        result
      end

      def director_execute
        scene = @access.scene!(@payload.fetch("scene_id"))
        instruction = @payload.fetch("instruction").to_s.first(2_000)
        action, arguments = Studio::Director::PwaIntent.resolve(instruction: instruction, scene: scene, object_id: @payload["object_id"])
        slug = "studio.scene_object.#{action}"
        arguments.merge!("scene_id" => scene.id, "user_id" => @access.user.id, "site_id" => @access.site_id)
        receipt = ::Nevaeh.handle(event_type: "#{slug}.requested", source: "lightek_pwa_director",
          actor: @access.user, payload: arguments, capability_hint: slug, instruction: instruction,
          args: [ action, arguments ], context: { "client" => "lightek_pwa", "scene_id" => scene.id }, correlation_id: SecureRandom.uuid)
        { work_item_id: receipt.work_item.id, capability: slug, status: receipt.work_item.status }
      end

      def operations_list
        projects=@access.projects
        projects=projects.where(site_id: @access.site_id) if @payload["activity_scene_id"]
        project=projects.find(@payload.fetch("project_id"))
        Studio::Compute::Lease.reconcile!(project.studio_operations)
        activity = if @payload["activity_scene_id"]
          scene=project.studio_scenes.where(id: @access.scene!(@payload["activity_scene_id"]).id).first!
          Studio::Workers::Activity.for_scene(@access, scene)
        end
        { activity: activity, publications: project.studio_publications.order(id: :desc).limit(30).map { |publication|
            { id: publication.id, status: publication.status, scheduled_at: publication.scheduled_at&.iso8601,
              error: publication.error_message, post_id: publication.metadata.to_h["post_id"], youtube_preparation: publication.metadata["youtube_preparation"]==true,
              youtube_status: publication.metadata["youtube_upload_id"] && LightekPwa::YoutubeUpload.find_by(id: publication.metadata["youtube_upload_id"])&.status,
              youtube_submitted: publication.metadata["youtube_submission"].present?, remote_id: publication.metadata.dig("social_submission", "media_id") || publication.metadata.dig("social_submission", "remote_id"), platform: publication.platform } },
          operations: project.studio_operations.where.not(operation_type: "speech_analysis").order(id: :desc).limit(30).map do |operation|
          { id: operation.id, type: operation.operation_type, status: operation.status, error: operation.error_message,
            layered_scene: !!operation.metadata["layered_scene"], layered_metrics: operation.metadata["layered_metrics"],
            campaign_draft: operation.capability=="marketing.campaign.produce",
            social_source: operation.intent["user_id"]==@access.user.id ? operation.metadata["social_source"] : nil,
            quote: operation.status=="awaiting_payment" ? operation.cost_quote : nil,
            cpu_progress: operation.metadata["cpu_render_progress"], cpu_resumable: operation.status=="failed" && ((operation.provider=="blender" && operation.manifest.dig("outputs", "animation") && Studio::Compute::CpuProfile.economy?(operation.manifest)) || (operation.provider=="layered_2d" && operation.manifest.dig("composition_2d", "version")==1)) && !operation.metadata["draft_preview"] && operation.paid?,
            output: operation.manifest.to_h["timeline"]&.slice("output", "width", "height", "fps", "export_preset", "fit"),
            shot: operation.metadata.slice("shot_id", "shot_name"), scene_id: operation.studio_scene_id, draft_preview: !!operation.metadata["draft_preview"],
            procedural_preview: operation.metadata["procedural_preview_key"].present?,
            artifacts: operation.artifacts.select { |artifact| artifact.file.attached? }.map do |artifact|
              { id: artifact.id, kind: artifact.kind, filename: artifact.filename,
                url: Rails.application.routes.url_helpers.rails_blob_path(artifact.file, only_path: true) }
            end }
        end }
      end

      private

      def bounded_number(value, minimum, maximum)
        number = Float(value)
        raise ArgumentError, "Value is outside its supported range" unless number.finite? && number.between?(minimum, maximum)
        number
      end

      def color(value, length)
        values = Array(value)
        raise ArgumentError, "Invalid color" unless values.length == length
        values.map { |v| bounded_number(v, 0, 1) }
      end

      def copy_project(source, template:)
        @access.user.with_lock do
          key = @payload.fetch("request_key").to_s
          raise ArgumentError, "Request key required" if key.blank? || key.length > 100
          existing = @access.projects.find_by(request_key: key)
          return { project_id: existing.id, scene_id: existing.studio_scenes.order(:id).first&.id } if existing
          project = StudioProject.create!(owner: @access.user, site_id: @access.site_id, is_template: template,
            name: @payload.fetch("name", source.name), description: source.description, request_key: key)
          # The project callback creates a default scene; replace it with the
          # original hierarchy, without creating a second Scene 1.
          project.studio_scenes.destroy_all
          productions = source.productions.to_h do |production|
            copy = production.dup
            copy.studio_project = project
            copy.save!
            [ production.id, copy ]
          end
          source.studio_scenes.each do |scene|
            copy = scene.dup
            copy.studio_project = project
            copy.production = productions[scene.production_id]
            copy.save!
            copy.blender_source.attach(scene.blender_source.blob) if scene.blender_source.attached?
            copy.blender_bundle.attach(scene.blender_bundle.blob) if scene.blender_bundle.attached?
            object_ids={}
            scene.scene_objects.each do |object|
              child = object.dup
              child.studio_scene = copy
              child.save!
              object_ids[object.id]=child.id
            end
            copy.scene_objects.each do |object|
              if (aim=object.definition["attention_plan"]) && aim["target_object_id"]
                object.update!(definition: object.definition.merge("attention_plan"=>aim.merge("target_object_id"=>object_ids.fetch(aim.fetch("target_object_id")))))
              end
              if (plan=object.definition["mechanics_plan"])
                refs=plan["support_object_ids"]&.transform_values { |id| object_ids.fetch(id) }
                copied_plan=plan.merge("target_object_id"=>object_ids.fetch(plan.fetch("target_object_id")))
                copied_plan["support_object_ids"]=refs if refs
                object.update!(definition: object.definition.merge("mechanics_plan"=>copied_plan))
              end
              if (contact=object.definition["prop_contact"])
                object.update!(definition: object.definition.merge("prop_contact"=>contact.merge("target_object_id"=>object_ids.fetch(contact.fetch("target_object_id")))))
              end
              next unless object.definition["listener_reactions"]
              cues=object.definition["listener_reactions"].map { |cue| cue.merge("speaker_object_id"=>object_ids.fetch(cue.fetch("speaker_object_id"))) }
              object.update!(definition: object.definition.merge("listener_reactions"=>cues))
            end
            settings=copy.settings.except("library_requests", "json_preset_requests", "cast_receipts", "performance_receipts", "motion_receipts", "look_receipts")
            settings["active_camera_object_id"]=object_ids[scene.settings["active_camera_object_id"]] if scene.settings["active_camera_object_id"]
            if settings["camera_cuts"]
              settings["camera_cuts"]=settings["camera_cuts"].map { |cut| cut.merge("camera_id"=>object_ids.fetch(cut.fetch("camera_id"))) }
            end
            settings=Studio::Shots::Board.copy_settings(settings, object_ids) if settings["shot_board"]
            copy.update!(settings: settings)
          end
          { project_id: project.id, scene_id: project.studio_scenes.order(:id).first&.id, is_template: template }
        end
      end
    end
  end
end
