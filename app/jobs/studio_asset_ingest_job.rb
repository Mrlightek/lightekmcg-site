class StudioAssetIngestJob < ApplicationJob
  queue_as :studio
  def perform(id)
    asset = StudioAsset.find(id)
    failure = nil
    asset.with_lock do
      return if asset.status == "ready"
      begin
        if Studio::Compute::CloudIngest.route?(asset)
          if queue_name != Studio::Compute::CloudIngest::QUEUE
            Studio::Compute::CloudIngest.enqueue!(asset)
          else
            Studio::Compute::CloudIngest.run!(asset) { Studio::Assets::Ingestor.call(asset, cloud_admitted: true) }
          end
        else
          raise Studio::Compute::CloudIngest::Blocked, "Cloud mode changed; reconcile the queued job" if queue_name == Studio::Compute::CloudIngest::QUEUE || (asset.file.attached? && asset.file.blob.service_name == "studio_minio")
          Studio::Assets::Ingestor.call(asset)
        end
      rescue StandardError => error
        # Commit the ingestor's failure status before Active Job retries.
        asset.update!(status: "failed", error_message: "Cloud worker admission or media processing failed; check operator diagnostics.") if asset.status != "failed"
        failure = error
      end
    end
    raise failure if failure
  end
end
