# frozen_string_literal: true

class StudioPortraitIllustrationJob < ApplicationJob
  queue_as :studio
  self.enqueue_after_transaction_commit = true

  def perform(id)
    asset = StudioAsset.find(id)
    claimed = false
    asset.with_lock do
      return unless asset.status == "processing" && asset.metadata["artwork_phase"] == "queued"

      asset.update!(metadata: asset.metadata.merge("artwork_phase" => "illustrating"))
      claimed = true
    end
    raise ArgumentError, "Local illustration requires the development administrator" unless NevaehOs::LocalBlenderPreview.available_to?(asset.owner)

    Studio::MediaProcess.temporary_directory("portrait-illustration-") do |root|
      work = Pathname.new(root)
      settings = asset.metadata.fetch("portrait_illustration")
      blob = Studio::NativeBlender::Artwork.illustration_reference(asset)
      raise ArgumentError, "The original illustration reference is unavailable" unless blob
      blob.open { |source| FileUtils.cp(source.path, work.join("source").to_s) }
      Studio::MediaProcess.run!([ ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg"), "-v", "error", "-y",
        "-protocol_whitelist", "file,pipe", "-max_pixels", "16777216", "-i", work.join("source").to_s,
        "-frames:v", "1", "-vf", "scale=768:768:force_original_aspect_ratio=decrease", "-threads", "1", work.join("reference.png").to_s ], timeout: 30)
      work.join("direction.txt").write(settings.fetch("direction"))
      style = settings.fetch("style", "balanced")
      work.join("strength.txt").write(Studio::NativeBlender::Artwork::ILLUSTRATION_STRENGTHS.fetch(style))
      addon = NevaehOs::LocalBlenderPreview.stage_addon!(work)
      Studio::MediaProcess.run!([ Studio::NativeBlender::Runtime.executable, "--background", "--factory-startup",
        "--disable-autoexec", "--python-exit-code", "1", "--python",
        Rails.root.join("blender/illustrate_portrait.py").to_s, "--", work.to_s, addon.to_s ], timeout: 2760)
      image = work.join("illustration.png").open("rb") do |file|
        ActiveStorage::Blob.create_and_upload!(io: file, filename: "illustration.png", content_type: "image/png", identify: false)
      end
      asset.with_lock do
        asset.file.attach(image)
        asset.update!(status: "ready", error_message: nil, metadata: asset.metadata.merge("artwork_phase" => "ready"))
      end
    end
  rescue StandardError => error
    if claimed
      message = error.is_a?(Errno::ENOENT) ? "Studio could not start Blender or FFmpeg. Check the local executable paths." : error.message
      asset.update!(status: "failed", error_message: message.first(1000), metadata: asset.metadata.merge("artwork_phase" => "failed"))
    end
    raise
  end
end
