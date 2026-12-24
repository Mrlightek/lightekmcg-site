# frozen_string_literal: true

module Studio
  module Compute
    # Opt-in owned Linux host. The existing desktop/local engine is unchanged.
    class CloudIngest
      class Blocked < StandardError; end
      QUEUE = "studio_ingest"
      KINDS = %w[image audio video].freeze

      def self.enabled? = ENV["STUDIO_CLOUD_BACKBONE"] == "1"
      def self.route?(asset) = enabled? && KINDS.include?(asset.kind) && asset.file.attached? && asset.file.blob.service_name == "studio_minio"

      def self.enqueue!(asset)
        cloud = route?(asset)
        if asset.file.attached? && asset.file.blob.service_name == "studio_minio"
          raise Blocked, "Cloud ingestion is disabled" unless cloud
          authorize!(asset)
        end
        StudioAssetIngestJob.set(queue: cloud ? QUEUE : "studio").perform_later(asset.id)
      rescue Blocked, ::Gatekeeper::AuthorizationDenied, LightekPwa::Policy::Denied
        asset.update!(status: "failed", error_message: "Cloud media admission denied.") unless asset.status == "ready"
        raise
      end

      def self.authorize!(asset)
        raise Blocked, "Cloud ingestion requires a site-owned source" unless asset.site && asset.file.attached?
        raise Blocked, "Legacy media requires an explicit private storage migration" unless asset.file.blob.service_name == "studio_minio"
        LightekPwa::Policy.new(user: asset.owner, site: asset.site).authorize_capability!("studio.workspace.asset.import")
        if defined?(LightekPwa::Network)
          LightekPwa::Network.require_studio_write!(user: asset.owner, site: asset.site, capability: "studio.workspace.asset.import")
        end
        Studio::Gatekeeper::Client.authorize!(capability: "studio.workspace.asset.import", subject: asset,
          context: { user_id: asset.owner_id, site_id: asset.site_id, asset_id: asset.id, blob_id: asset.file.blob.id })
      end

      def self.image
        pin = ENV.fetch("STUDIO_MEDIA_WORKER_IMAGE", "")
        raise Blocked, "WORKER_UNVERIFIED: configure an inspected local image ID" unless pin.match?(/\Asha256:[a-f0-9]{64}\z/)
        pin
      end

      def self.run!(asset)
        raise Blocked, "Cloud worker not enabled on this host" unless enabled? && ENV["STUDIO_CLOUD_INGEST_WORKER"] == "1"
        raise Blocked, "Cloud ingestion requires production Linux" unless Rails.env.production? && RUBY_PLATFORM.include?("linux")
        authorize!(asset)
        CpuProfile.with_slot do
          # While holding the existing per-host heavy slot, inspect local image
          # and reserve scratch before starting work. Neither downloads nor fallback.
          pin = image
          actual = MediaProcess.run!(["docker", "image", "inspect", "--format", "{{.Id}}", pin], timeout: 10).strip
          raise Blocked, "WORKER_UNVERIFIED: image identity mismatch" unless actual == pin
          MediaProcess.run!(["python3", Rails.root.join("lib/scripts/studio_cloud_admission.py").to_s,
            MediaProcess.temp_root, asset.file.blob.byte_size.to_s], timeout: 10)
          MediaProcess.temporary_directory("cloud-probe-") do |root|
            MediaProcess.run!(["python3", Rails.root.join("lib/scripts/studio_cloud_media_probe.py").to_s,
              root, "--docker-image", pin], timeout: 100)
          end
          authorize!(asset) # Current rights, not only enqueue-time permissions.
          yield
        end
      end
    end
  end
end
