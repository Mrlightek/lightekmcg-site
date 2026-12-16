# frozen_string_literal: true

class StudioVoiceGenerationJob < ApplicationJob
  queue_as :studio
  self.enqueue_after_transaction_commit = true

  def perform(id)
    asset = StudioAsset.find_by(id: id)
    return unless asset&.metadata&.fetch("voice_generator", false)

    asset.with_lock do
      return unless asset.status == "uploaded"

      begin
        # A failed attachment or update must roll back before writing the failure receipt.
        StudioAsset.transaction(requires_new: true) do
          if (site = asset.site)
            LightekPwa::SourceRuntime.with_site(site) do
              LightekPwa::SourceRuntime.writable!
              LightekPwa::Policy.new(user: asset.owner, site: site).authorize!("studio")
              LightekPwa::Network.require_studio_write!(user: asset.owner, site: site,
                capability: Studio::VoiceGenerator::CAPABILITY)
              Studio::VoiceGenerator.generate!(asset)
            end
          else
            Studio::VoiceGenerator.generate!(asset)
          end
        end
      rescue StandardError => error
        message = if error.is_a?(ArgumentError) || error.is_a?(LightekPwa::Policy::Denied) ||
            error.is_a?(LightekPwa::SourceRuntime::ReadOnly)
          error.message
        else
          "The Studio voice worker could not finish this take. Try again."
        end
        asset.reload.update!(status: "failed", error_message: message)
        Rails.logger.warn("Studio voice take #{asset.id} failed (#{error.class})")
      end
    end
  end
end
