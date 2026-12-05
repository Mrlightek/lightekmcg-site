# frozen_string_literal: true

class StudioGreasePencilArtworkJob < ApplicationJob
  queue_as :studio
  self.enqueue_after_transaction_commit = true

  def perform(id)
    asset = StudioAsset.find(id)
    claimed = false
    asset.with_lock do
      return unless asset.status == "processing" && asset.metadata["artwork_phase"] == "queued"

      asset.update!(metadata: asset.metadata.merge("artwork_phase" => "tracing"))
      claimed = true
    end
    settings = asset.metadata.fetch("grease_pencil_build")
    Studio::MediaProcess.temporary_directory("grease-pencil-") do |root|
      settings.fetch("layers").each_with_index do |layer, index|
        blob = asset.pipeline_sidecars.blobs.find(layer.fetch("blob_id"))
        prepare_image(blob, root, index, settings["look"].in?(%w[photo portrait]) ? 2048 : 512)
      end
      File.write(File.join(root, "artwork.json"), JSON.generate(settings.except("layers").merge("layers" =>
        settings.fetch("layers").map { |layer| layer.slice("name") })))
      script = "trace_studio_artwork.py"
      arguments = []
      if settings["look"] == "portrait"
        unless NevaehOs::LocalBlenderPreview.available_to?(asset.owner)
          raise LightekPwa::Policy::Denied, "Portrait performance builds are available to the local development administrator"
        end
        script = "build_portrait_performance.py"
        arguments << NevaehOs::LocalBlenderPreview.stage_addon!(Pathname.new(root)).to_s
      end
      FileUtils.cp(Rails.root.join("blender", script), File.join(root, script))
      executable = Rails.env.production? ? "blender" : Studio::NativeBlender::Runtime.executable
      run(root, [executable, "--background", "--factory-startup", "--disable-autoexec", "--threads", "1",
        "--python-exit-code", "1", "--python", File.join(root, script), "--",
        File.join(root, "artwork.json"), File.join(root, "artwork.blend"), *arguments], :asset, 90)
      project_blob = File.open(File.join(root, "artwork.blend"), "rb") do |project|
        ActiveStorage::Blob.create_and_upload!(io: project, filename: "artwork.blend",
          content_type: "application/x-blender", identify: false)
      end
      asset.with_lock do
        asset.native.attach(project_blob)
        asset.update!(status: "ready", error_message: nil, metadata: asset.metadata.merge("artwork_phase" => "ready"))
      end
    end
  rescue StandardError => error
    if claimed
      message = error.is_a?(Errno::ENOENT) ? "Studio could not start Blender or FFmpeg. Check the executable paths and retry." : error.message
      asset.update!(status: "failed", error_message: message.first(1000), metadata: asset.metadata.merge("artwork_phase" => "failed"))
    end
    raise
  end

  private

  def prepare_image(blob, root, index, edge)
    input = File.join(root, "input")
    blob.open { |file| FileUtils.cp(file.path, input) }
    binary = Rails.env.production? ? "ffmpeg" : ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg")
    run(root, [binary, "-v", "error", "-y", "-protocol_whitelist", "file,pipe", "-max_pixels", "16777216",
      "-i", input, "-frames:v", "1", "-vf", "scale=#{edge}:#{edge}:force_original_aspect_ratio=decrease,setsar=1",
      "-pix_fmt", "rgba", "-threads", "1", File.join(root, "layer_#{index}.png")], :media, 30)
  end

  def run(root, command, role, timeout)
    if Rails.env.production?
      command = Studio::MediaProcess.container(command.map { |value| value.sub(/\A#{Regexp.escape(root)}\//, "/work/") },
        root: root, image: Studio::NativeBlender::Runtime.image(role), pull: false)
    end
    Studio::MediaProcess.run!(command, timeout: timeout)
  end
end
