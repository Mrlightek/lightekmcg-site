class StudioAssetIngestJob < ApplicationJob
  queue_as :studio

  def perform(id)
    asset = StudioAsset.find(id)
    failure = nil
    asset.with_lock do
      return if asset.status == "ready"
      if Studio::Compute::CloudIngest.private?(asset)
        # Existing private jobs predate UUID fencing. Require an explicit retry
        # rather than processing them outside the dedicated queue.
        unless Studio::Compute::CloudIngest::Lifecycle.current(asset)
          asset.update!(status: "failed", error_message: "LEGACY_CLOUD_JOB_REQUIRES_RETRY")
        end
        return
      end
      begin
        Studio::Assets::Ingestor.call(asset)
      rescue StandardError => error
        failure = error
      end
    end
    raise failure if failure
  end
end
