# frozen_string_literal: true

module Studio
  module NativeBlender
    class Artwork
      MODES = %w[2d 2_5d].freeze
      ROLES = %w[character prop background].freeze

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
        raise ArgumentError, "Choose photo layers or Grease Pencil strokes" unless %w[photo trace].include?(look)
        raise ArgumentError, "Choose whether to include pose controls" unless [true, false].include?(rig)
        unless ids.is_a?(Array) && ids.length.between?(1, 4) && ids.uniq.length == ids.length &&
               ids.all? { |id| id.is_a?(Integer) && id.positive? }
          raise ArgumentError, "Choose one to four different ready images"
        end
        raise ArgumentError, "An artwork request key is required" unless key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)

        sources = StudioAsset.for_actor(access).where(owner: access.user, site_id: access.site_id,
          kind: "image", status: "ready").find(ids)
        blobs = sources.map { |source| Studio::Performance::Cast.library_photo(access, source.id) }
        layers = sources.zip(blobs).map { |source, blob| {"source_id" => source.id, "blob_id" => blob.id, "name" => source.name} }
        settings = {"name" => name, "mode" => mode, "role" => role, "rig" => rig, "layers" => layers}
        settings["look"] = look if look == "photo"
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
            status: "processing", request_key: key, metadata: {"grease_pencil_build" => settings, "artwork_phase" => "queued"})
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
