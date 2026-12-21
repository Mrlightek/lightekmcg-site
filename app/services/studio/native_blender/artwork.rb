# frozen_string_literal: true

module Studio
  module NativeBlender
    class Artwork
      MODES = %w[2d 2_5d].freeze
      ROLES = %w[character prop background].freeze
      ILLUSTRATION_STRENGTHS = { "closer" => 0.25, "balanced" => 0.37 }.freeze

      def self.illustration_reference(asset)
        settings = asset.metadata["portrait_illustration"]
        return unless asset.kind == "image" && settings.is_a?(Hash)

        asset.pipeline_sidecars.blobs.find_by(id: settings["blob_id"])
      end

      def self.face_body(access, id)
        asset = StudioAsset.for_actor(access).where(site_id: access.site_id, status: "ready", kind: "blend").find(id)
        profile = asset.metadata["character_profile"]
        head = profile&.dig("bones", "head")
        unless head && asset.native.attached? && !asset.bundle.attached? &&
               asset.native.blob.id == profile["source_blob_id"] && asset.native.blob.byte_size.between?(1, 256.megabytes)
          raise ArgumentError, "Choose a packed Cast body with a registered head bone"
        end

        [ asset.native.blob, { "asset_id" => asset.id, "blob_id" => asset.native.blob.id,
          "objects" => profile.fetch("objects"), "head" => head } ]
      end

      def self.illustrate(access:, payload:)
        unless NevaehOs::LocalBlenderPreview.available_to?(access.user)
          raise LightekPwa::Policy::Denied, "Local illustration requires the development administrator"
        end
        key = payload.fetch("request_key", "").to_s
        raise ArgumentError, "An illustration request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        direction = payload.fetch("direction", "").to_s.strip
        raise ArgumentError, "Keep the art direction under 400 characters" if direction.length > 400 || direction.include?("\0")
        style = payload.fetch("style", "closer")
        raise ArgumentError, "Choose an illustration style" unless ILLUSTRATION_STRENGTHS.key?(style)

        images = StudioAsset.for_actor(access).where(owner: access.user, site_id: access.site_id, kind: "image")
        if payload["revision_of_illustration_id"].present?
          parent = images.where(status: %w[ready failed]).find(payload["revision_of_illustration_id"])
          blob = illustration_reference(parent)
          raise ArgumentError, "The original illustration reference is unavailable" unless blob

          source_id = parent.metadata.fetch("portrait_illustration").fetch("source_id")
          name = parent.name
        else
          source = images.where(status: "ready").find(payload.fetch("image_id"))
          blob = Studio::Performance::Cast.library_photo(access, source.id)
          source_id = source.id
          name = "#{source.name} · Illustration".first(160)
        end
        settings = { "source_id" => source_id, "blob_id" => blob.id, "direction" => direction, "style" => style }
        settings["revision_of_id"] = parent.id if parent
        asset = access.user.with_lock do
          existing = StudioAsset.find_by(owner: access.user, request_key: key)
          if existing
            unless existing.site_id == access.site_id && existing.metadata["portrait_illustration"] == settings
              raise ArgumentError, "This request key belongs to another asset"
            end
            next existing
          end
          pending = StudioAsset.where(owner: access.user, status: "processing").where("metadata ->> 'portrait_illustration' IS NOT NULL")
          raise ArgumentError, "Wait for the current illustrated portrait to finish" if pending.exists?

          output = StudioAsset.new(owner: access.user, site_id: access.site_id, name: name,
            kind: "image", status: "processing", request_key: key, metadata: { "portrait_illustration" => settings, "artwork_phase" => "queued" })
          output.pipeline_sidecars.attach(blob)
          output.save!
          raise ArgumentError, "The illustration worker could not accept the job" unless StudioPortraitIllustrationJob.perform_later(output.id)
          output
        end
        { asset_id: asset.id, status: asset.status }
      end

      def self.create(access:, payload:)
        name = payload.fetch("name", "").to_s.strip
        mode = payload.fetch("mode", "").to_s
        role = payload.fetch("role", "").to_s
        look = payload.fetch("look", "trace")
        rig = payload["rig"]
        ids = payload["image_ids"]
        key = payload.fetch("request_key", "").to_s
        raise ArgumentError, "Name the artwork (up to 160 characters)" unless name.length.between?(1, 160)
        raise ArgumentError, "Choose 2D or 2.5D and an artwork role" unless MODES.include?(mode) && ROLES.include?(role)
        raise ArgumentError, "Choose photo layers, Grease Pencil strokes or a performance rig" unless %w[photo trace portrait].include?(look)
        raise ArgumentError, "Choose whether to include pose controls" unless [ true, false ].include?(rig)
        unless ids.is_a?(Array) && ids.length.between?(1, 4) && ids.uniq.length == ids.length &&
               ids.all? { |id| id.is_a?(Integer) && id.positive? }
          raise ArgumentError, "Choose one to four different ready images"
        end
        raise ArgumentError, "An artwork request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)

        marks = nil
        if look == "portrait"
          unless NevaehOs::LocalBlenderPreview.available_to?(access.user)
            raise LightekPwa::Policy::Denied, "Portrait performance builds are available to the local development administrator"
          end
          raise ArgumentError, "Choose a single portrait for the performance rig" unless ids.one? && role == "character"
          marks = payload["mouth_marks"]
          unless marks.is_a?(Array) && marks.length == 4 && marks.all? { |point|
            point.is_a?(Array) && point.length == 2 && point.all? { |value| value.is_a?(Numeric) && value.finite? && value > 0 && value < 1 }
          }
            raise ArgumentError, "Mark both lip corners and the upper and lower inner lip"
          end
        end

        sources = StudioAsset.for_actor(access).where(owner: access.user, site_id: access.site_id,
          kind: "image", status: "ready").find(ids)
        if look == "portrait" && sources.first.metadata["portrait_illustration"] &&
           payload["approved_illustration_id"] != sources.first.id
          raise ArgumentError, "Review the illustration and approve it before building the portrait rig"
        end
        blobs = sources.map { |source| Studio::Performance::Cast.library_photo(access, source.id) }
        layers = sources.zip(blobs).map { |source, blob| { "source_id" => source.id, "blob_id" => blob.id, "name" => source.name } }
        settings = { "name" => name, "mode" => mode, "role" => role, "rig" => rig, "layers" => layers }
        settings["look"] = look unless look == "trace"
        settings["mouth_marks"] = marks if marks
        if payload["face_body_id"].present?
          raise ArgumentError, "A Cast body requires a portrait performance rig" unless look == "portrait"

          body_blob, settings["face_body"] = face_body(access, payload["face_body_id"])
          blobs << body_blob
        end
        if payload["portrait_toon"].present?
          raise ArgumentError, "The Eevee portrait look requires a portrait performance rig" unless look == "portrait"

          toon = payload["portrait_toon"]
          unless toon.is_a?(Hash) && toon.keys.sort == %w[ink_width strength] &&
                 toon["strength"].is_a?(Integer) && toon["strength"].between?(0, 100) &&
                 toon["ink_width"].is_a?(Integer) && toon["ink_width"].between?(0, 8)
            raise ArgumentError, "Use shading strength from 0 to 100 and ink width from 0 to 8 pixels"
          end
          settings["portrait_toon"] = toon.slice("strength", "ink_width")
        end
        if look == "portrait" && payload["dialogue"].present?
          dialogue = payload["dialogue"].to_s.strip
          raise ArgumentError, "Enter a spoken line up to 100 characters" unless dialogue.length.between?(1, 100) && !dialogue.include?("\0")
          settings["dialogue"] = dialogue
        end
        asset = access.user.with_lock do
          stored = StudioAsset.find_by(owner: access.user, request_key: key)
          if stored
            unless stored.site_id == access.site_id && stored.metadata["grease_pencil_build"] == settings
              raise ArgumentError, "This request key belongs to another asset"
            end
            next stored
          end

          pending = StudioAsset.where(owner: access.user, status: "processing").where("metadata ->> 'grease_pencil_build' IS NOT NULL").count
          raise ArgumentError, "Wait for your current artwork builds to finish" if pending >= 4

          built = StudioAsset.new(owner: access.user, site_id: access.site_id, name: name, kind: "blend",
            status: "processing", request_key: key, metadata: { "grease_pencil_build" => settings, "artwork_phase" => "queued" })
          built.pipeline_sidecars.attach(blobs)
          built.save!
          raise ArgumentError, "The artwork worker could not accept the job" unless StudioGreasePencilArtworkJob.perform_later(built.id)
          built
        end
        { asset_id: asset.id, status: asset.status }
      end

      def self.retry(access:, payload:)
        access.user.with_lock do
          asset = StudioAsset.for_actor(access).where(owner: access.user, site_id: access.site_id).find(payload.fetch("asset_id"))
          asset.with_lock do
            unless asset.metadata["grease_pencil_build"] && asset.status == "failed"
              raise ArgumentError, "Only failed artwork builds can be retried"
            end
            asset.update!(status: "processing", error_message: nil, metadata: asset.metadata.merge("artwork_phase" => "queued"))
            raise ArgumentError, "The artwork worker could not accept the job" unless StudioGreasePencilArtworkJob.perform_later(asset.id)
          end
          { asset_id: asset.id, status: asset.status }
        end
      end
    end
  end
end
