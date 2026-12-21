# frozen_string_literal: true

module Studio
  module Performance
    class Cast
      CONTROLS=(%w[jaw_open smile blink brow_raise mouth_wide mouth_round] + %w[a b c d e f g h x].map { |shape|"viseme_#{shape}" }).freeze
      GESTURES=%w[head left_arm right_arm].freeze
      QUEUE_GRACE=2.minutes
      def self.inventory(asset)
        asset.metadata.slice("character_profile", "performer_build", "photo_character", "performer_phase", "duration", "has_audio", "source_scene", "missing_dependencies").merge("performer_delayed"=>delayed_build?(asset), "scenes"=>Array(asset.metadata["scenes"]).map do |scene|
          { "name"=>scene["name"], "objects"=>Array(scene["objects"]).map do |object|
            { "name"=>object["name"], "definition"=>object.fetch("definition", {}).slice("native_type", "shape_keys", "motion_actions").merge("bones"=>Array(object.dig("definition", "bones")).map { |bone| bone.slice("name") }) }
          end }
        end)
      end

      def self.profile(asset, raw)
        raw=raw.to_h.deep_stringify_keys
        source=Array(asset.metadata["scenes"]).find { |s|s["name"]==raw.fetch("source_scene") }
        raise ArgumentError, "Choose a scene from a prepared, packed Blender character" unless asset.kind=="blend" && asset.status=="ready" && asset.native.attached? && source && Array(asset.metadata["missing_dependencies"]).empty?
        raise ArgumentError, "Pack this character into a standalone .blend before adding it to Cast" if asset.bundle.attached?
        objects=Array(source["objects"]).select { |o|%w[MESH ARMATURE EMPTY CURVE FONT].include?(o.dig("definition", "native_type")) }
        raise ArgumentError, "Use a character with 1–256 objects" unless objects.length.between?(1, 256)
        bindings=raw.fetch("bindings").to_h.slice(*CONTROLS).transform_values do |binding|
          binding=binding.to_h.slice("object", "key")
          object=objects.find { |o|o["name"]==binding["object"] }
          raise ArgumentError, "Choose an available facial shape key" unless object && Array(object.dig("definition", "shape_keys")).any? { |key|key["name"]==binding["key"] && key["name"]!="Basis" }
          binding
        end
        raise ArgumentError, "Bind a jaw-open shape key before saving a speaking character" unless bindings["jaw_open"]
        raise ArgumentError, "Each face control needs its own shape key" unless bindings.values.uniq.length==bindings.length
        bones=raw.fetch("bones", {}).to_h.slice(*GESTURES).transform_values do |binding|
          binding=binding.to_h.slice("object", "bone")
          object=objects.find { |o|o["name"]==binding["object"] }
          raise ArgumentError, "Choose an available character bone" unless object && Array(object.dig("definition", "bones")).any? { |bone|bone["name"]==binding["bone"] }
          binding
        end
        raise ArgumentError, "Each gesture needs its own bone" unless bones.values.uniq.length==bones.length
        source_fps=Float(source.dig("settings", "fps") || 24)/Float(source.dig("settings", "fps_base") || 1)
        raise ArgumentError, "The character source frame rate is invalid" unless source_fps.finite? && source_fps.between?(1, 120)
        motions=objects.flat_map do |object|
          next [] unless object.dig("definition", "native_type")=="ARMATURE"
          Array(object.dig("definition", "motion_actions")).map { |action|action.slice("id", "name", "source", "slot", "frame_start", "frame_end").merge("rig"=>object["name"], "fps"=>source_fps) }
        end.first(64)
        reach=raw.fetch("reach_bindings", {}).to_h.slice("left", "right").transform_values do |binding|
          binding=binding.to_h.slice("rig", "upper", "forearm", "hand", "wrist_anchor", "contact_anchor")
          rig=objects.find { |object| object["name"]==binding["rig"] && object.dig("definition", "native_type")=="ARMATURE" }
          hand=objects.find { |object| object["name"]==binding["hand"] && object.dig("definition", "native_type")=="MESH" }
          chain=rig && Array(rig.dig("definition", "bones"))
          lower=chain && chain.find { |bone| bone["name"]==binding["forearm"] }
          raise ArgumentError, "Bind a hand mesh and a connected two-bone arm from this source" unless hand && lower && lower["parent"]==binding["upper"] && chain.any? { |bone| bone["name"]==binding["upper"] }
          %w[wrist_anchor contact_anchor].each do |key|
            vector=binding[key]
            raise ArgumentError, "Use three finite hand-local anchor values within two units" unless vector.is_a?(Array) && vector.size==3 && vector.all? { |v| v.is_a?(Numeric) && v.finite? && v.abs<=2 }
          end
          binding
        end
        attention=raw["attention_binding"]
        if attention.present?
          head=bones["head"];anchor=attention["eye_anchor"]
          raise ArgumentError, "Calibrate attention to the registered head and eye position" unless attention.keys.sort==%w[eye_anchor head rig] && head && attention["rig"]==head["object"] && attention["head"]==head["bone"] && anchor.is_a?(Array) && anchor.size==3 && anchor.all? { |value| value.is_a?(Numeric) && value.finite? && value.abs<=5 }
        end
        views=raw["views"]
        if views.present?
          meshes=objects.select { |row| row.dig("definition", "native_type")=="MESH" }.map { |row| row["name"] }
          raise ArgumentError, "Register distinct source front and side drawing sets" unless views.keys.sort==%w[front side version] && views["version"]==1 && %w[front side].all? { |key| views[key].is_a?(Array) && views[key].any? && (views[key]-meshes).empty? } && (views["front"] & views["side"]).empty?
        end
        { "version"=>2, "views"=>views, "attention_binding"=>attention, "motions"=>motions, "source_scene"=>source["name"], "source_blob_id"=>asset.native.blob.id, "objects"=>objects.map { |o|o["name"] }, "bindings"=>bindings, "bones"=>bones, "reach_bindings"=>reach, "mechanics"=>Mechanics.register(objects, raw["mechanics"]) }
      end

      def self.register(access:, payload:)
        source=StudioAsset.for_actor(access).where(site_id: access.site_id).find(payload.fetch("asset_id"))
        values=profile(source, payload.fetch("profile"))
        key=payload.fetch("request_key").to_s
        raise ArgumentError, "A cast request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        actor=nil
        access.user.with_lock do
          actor=StudioAsset.find_by(owner: access.user, request_key: key)
          if actor
            raise ArgumentError, "This request key belongs to another character" unless actor.site_id==access.site_id && actor.metadata["cast_source_asset_id"]==source.id && actor.metadata["character_profile"]==values
          else
            actor=StudioAsset.new(owner: access.user, site_id: access.site_id, name: payload.fetch("name", source.name).to_s.first(160), kind: "blend", status: "ready", request_key: key,
              metadata: source.metadata.merge("character_profile"=>values, "cast_source_asset_id"=>source.id))
            actor.file.attach(source.native.blob);actor.native.attach(source.native.blob)
            actor.proxy.attach(source.proxy.blob) if source.proxy.attached?
            actor.thumbnail.attach(source.thumbnail.blob) if source.thumbnail.attached?
            actor.save!
          end
        end
        { asset_id: actor.id, name: actor.name }
      end

      def self.creation_photo(access, payload)
        if payload["photo_signed_id"].present?
          photo=ActiveStorage::Blob.find_signed!(payload["photo_signed_id"])
          unless photo.metadata["lightek_user_id"]==access.user.id && photo.metadata["lightek_site_id"]==access.site_id
            raise ArgumentError, "Choose a photo you uploaded in this workspace"
          end
        elsif payload["copy_photo_from"].present?
          original=StudioAsset.for_actor(access).where(site_id: access.site_id, status: "ready").find(payload["copy_photo_from"])
          raise ArgumentError, "That character has no saved photo" unless original.character_photo.attached?
          photo=original.character_photo.blob
        else
          return
        end
        unless %w[image/jpeg image/png image/webp].include?(photo.content_type) && photo.byte_size.between?(1, 10.megabytes)
          raise ArgumentError, "Choose a JPEG, PNG or WebP photo up to 10 MB"
        end
        photo
      end

      def self.library_photo(access, id)
        asset=StudioAsset.for_actor(access).where(site_id: access.site_id, kind: "image", status: "ready").find(id)
        original=asset.file.blob if asset.file.attached?
        if original && %w[image/jpeg image/png image/webp].include?(original.content_type) && original.byte_size.between?(1, 10.megabytes)
          return original
        end
        proxy=asset.proxy.blob if asset.proxy.attached?
        unless proxy && %w[image/jpeg image/png image/webp].include?(proxy.content_type) && proxy.byte_size.between?(1, 10.megabytes)
          raise ArgumentError, "Choose a processed JPEG, PNG or WebP portrait up to 10 MB"
        end
        proxy
      end

      def self.hair_style(value)
        style=value.to_s
        raise ArgumentError, "Choose curls, close cut or high top" unless %w[curls close high_top].include?(style)
        style
      end

      def self.create(access:, payload:, photo: nil)
        parent = nil
        if payload["revision_of_asset_id"].present?
          parent = StudioAsset.for_actor(access).where(owner: access.user, site_id: access.site_id, kind: "blend", status: "ready").find(payload["revision_of_asset_id"])
          build = parent.metadata["performer_build"]
          unless build.is_a?(Hash) && parent.character_photo.attached? && parent.metadata["character_profile"]
            raise ArgumentError, "Choose a finished portrait-based Cast build to make a new version."
          end

          payload = build.merge("name" => parent.name).merge(payload)
          photo ||= parent.character_photo.blob unless payload["portrait_asset_id"].present? || payload["photo_signed_id"].present?
        end
        values=%w[skin wardrobe hair].to_h do |field|
          value=payload.fetch(field, { "skin"=>"#925e43", "wardrobe"=>"#64388b", "hair"=>"#211916" }[field]).to_s
          raise ArgumentError, "Choose six-digit colors" unless value.match?(/\A#[0-9a-fA-F]{6}\z/)
          [ field, value ]
        end
        values["hair_style"]=hair_style(payload["hair_style"]) if payload.key?("hair_style")
        if payload.key?("style")
          raise ArgumentError, "Choose toon, illustrated or physical" unless %w[toon illustrated physical].include?(payload["style"])
          values["style"]=payload["style"]
        end
        key=payload.fetch("request_key").to_s
        raise ArgumentError, "A performer request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        if payload["portrait_asset_id"].present?
          raise ArgumentError, "Choose one portrait source" if payload["photo_signed_id"].present? || payload["copy_photo_from"].present?

          photo ||= library_photo(access, payload["portrait_asset_id"])
        end
        photo||=creation_photo(access, payload)
        raise ArgumentError, "The calibrated physical performer uses its own face geometry" if photo && values["style"]=="physical"
        asset=nil
        access.user.with_lock do
          asset=StudioAsset.find_by(owner: access.user, request_key: key)
          if asset
            raise ArgumentError, "This request key belongs to another build" unless asset.site_id==access.site_id && asset.metadata["performer_build"]==values && asset.metadata["character_photo_blob_id"]==photo&.id && asset.metadata["revision_of_asset_id"]==parent&.id
          else
            pending=StudioAsset.where(owner: access.user, status: "processing").where("metadata ->> 'performer_build' IS NOT NULL").count
            raise ArgumentError, "Wait for your current performer builds to finish" if pending>=4
            metadata={ "performer_build"=>values, "performer_phase"=>"queued" }
            metadata.merge!("character_photo_blob_id"=>photo.id, "photo_character"=>true) if photo
            metadata["revision_of_asset_id"] = parent.id if parent
            metadata["portrait_asset_id"] = Integer(payload["portrait_asset_id"]) if payload["portrait_asset_id"].present?
            metadata["portrait_asset_id"] ||= parent.metadata["portrait_asset_id"] if parent && photo&.id == parent.character_photo.blob.id
            asset=StudioAsset.new(owner: access.user, site_id: access.site_id, name: payload.fetch("name", "Lightek performer").to_s.first(160), kind: "blend", status: "processing", request_key: key, metadata: metadata)
            asset.character_photo.attach(photo) if photo
            asset.save!
            StudioCharacterCreateJob.perform_later(asset.id)
          end
        end
        { asset_id: asset.id, status: asset.status }
      end

      def self.delayed_build?(asset)
        phase=asset.metadata["performer_phase"]
        asset.status=="processing" && asset.metadata["performer_build"].present? &&
          ((phase=="queued" && asset.updated_at < QUEUE_GRACE.ago) || (phase.nil? && asset.updated_at < 20.minutes.ago))
      end

      def self.retry(access:, payload:)
        asset=StudioAsset.for_actor(access).find(payload.fetch("asset_id"))
        asset.with_lock do
          unless asset.metadata["performer_build"] && (asset.status=="failed" || delayed_build?(asset))
            raise ArgumentError, "Retry is available if this character fails or stays queued"
          end
          asset.update!(status: "processing", error_message: nil,
            metadata: asset.metadata.merge("performer_phase"=>"queued", "performer_queued_at"=>Time.current.iso8601(6)))
          StudioCharacterCreateJob.perform_later(asset.id)
        end
        { asset_id: asset.id, status: asset.status }
      end

      def self.place(access:, payload:)
        actor=StudioAsset.for_actor(access).where(status: "ready", kind: "blend").find(payload.fetch("asset_id"))
        profile=actor.metadata["character_profile"] || raise(ArgumentError, "Save the asset to Cast first")
        scene=access.scene!(payload.fetch("scene_id"));key=payload.fetch("request_key").to_s
        raise ArgumentError, "A placement request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        result=nil
        scene.with_lock do
          receipts=scene.settings.fetch("cast_receipts", {})
          if receipts[key]
            raise ArgumentError, "This placement key belongs to another character" unless receipts[key]["asset_id"]==actor.id
            return receipts[key]
          end
          scene.lock_version=Integer(payload.fetch("lock_version"))
          raise ArgumentError, "Use at most sixteen Cast members in one scene" if scene.scene_objects.count { |item| item.definition["character_profile"] }>=16
          object=scene.scene_objects.create!(name: actor.name, object_type: "imported_asset", position: scene.scene_objects.maximum(:position).to_i+1,
            definition: { "asset_id"=>actor.id, "asset_proxy_url"=>"/api/lightek/pwa/assets/#{actor.id}/proxy", "category"=>"character", "location"=>[ 0, 0, 0 ], "rotation"=>[ 0, 0, 0 ], "scale"=>[ 1, 1, 1 ], "character_profile"=>profile.deep_dup })
          unless scene.scene_objects.exists?(object_type: "camera")
            scene.scene_objects.create!(name: "Performance portrait", object_type: "camera", definition: { "location"=>[ 0, -5, 1.8 ], "look_at"=>[ 0, 0, 1.4 ], "lens"=>55 })
          end
          unless scene.scene_objects.where(object_type: %w[area_light point_light sun_light]).exists?
            Studio::Library::Catalog.lights.each { |light| scene.scene_objects.create!(name: light["name"], object_type: light["type"], definition: light["definition"]) }
          end
          result={ "scene_id"=>scene.id, "object_id"=>object.id, "asset_id"=>actor.id, "lock_version"=>scene.lock_version+1 }
          scene.update!(settings: scene.settings.merge("cast_receipts"=>receipts.to_a.last(99).to_h.merge(key=>result), "native_revision"=>scene.settings.fetch("native_revision", 0).to_i+1))
        end
        result
      rescue ActiveRecord::StaleObjectError
        raise ArgumentError, "The scene changed. Refresh before placing the character."
      end
    end
  end
end
