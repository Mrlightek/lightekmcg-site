# frozen_string_literal: true

class StudioCloudIngestJob < ApplicationJob
  queue_as :studio_ingest

  # UUID fencing makes broker replay harmless. Only the lifecycle explicitly
  # schedules safe retries (CPU contention before media execution).
  def perform(asset_id, attempt_id, dispatch_id)
    Studio::Compute::CloudIngest.perform!(StudioAsset.find(asset_id), attempt_id, dispatch_id)
  end
end
