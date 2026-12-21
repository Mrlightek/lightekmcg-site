# frozen_string_literal: true

class StudioGreasePencilArtworkJob < ApplicationJob
  queue_as :studio
  self.enqueue_after_transaction_commit = true

  def perform(id)
    asset = StudioAsset.find(id)
    claimed = false
    speech = nil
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
      manifest = settings.except("layers").merge("layers" => settings.fetch("layers").map { |layer| layer.slice("name") })
      speech = prepare_dialogue(root, settings["dialogue"]) if settings["dialogue"]
      manifest["speech"] = speech.fetch(:sync) if speech
      File.write(File.join(root, "artwork.json"), JSON.generate(manifest))
      script = "trace_studio_artwork.py"
      arguments = []
      if settings["look"] == "portrait"
        unless NevaehOs::LocalBlenderPreview.available_to?(asset.owner)
          raise LightekPwa::Policy::Denied, "Portrait performance builds are available to the local development administrator"
        end
        script = "build_portrait_performance.py"
        arguments << NevaehOs::LocalBlenderPreview.stage_addon!(Pathname.new(root)).to_s
        if (body = settings["face_body"])
          asset.pipeline_sidecars.blobs.find(body.fetch("blob_id")).open do |source|
            FileUtils.cp(source.path, File.join(root, "body.blend"))
          end
        end
        %w[portrait_look.py cel_look.py].each do |support|
          FileUtils.cp(Rails.root.join("blender", support), File.join(root, support))
        end
      end
      FileUtils.cp(Rails.root.join("blender", script), File.join(root, script))
      executable = Rails.env.production? ? "blender" : Studio::NativeBlender::Runtime.executable
      run(root, [ executable, "--background", "--factory-startup", "--disable-autoexec", "--threads", "1",
        "--python-exit-code", "1", "--python", File.join(root, script), "--",
        File.join(root, "artwork.json"), File.join(root, "artwork.blend"), *arguments ], :asset, 90)
      movie = render_portrait(root, executable, speech.fetch(:wav)) if speech
      project_blob = File.open(File.join(root, "artwork.blend"), "rb") do |project|
        ActiveStorage::Blob.create_and_upload!(io: project, filename: "artwork.blend",
          content_type: "application/x-blender", identify: false)
      end
      asset.with_lock do
        asset.native.attach(project_blob)
        if movie
          asset.proxy.attach(movie)
          asset.performance_driver.attach(speech.fetch(:blob))
        end
        asset.update!(status: "ready", error_message: nil, metadata: asset.metadata.merge("artwork_phase" => "ready"))
      end
    end
  rescue StandardError => error
    if claimed
      message = error.is_a?(Errno::ENOENT) ? "Studio could not start Blender or FFmpeg. Check the executable paths and retry." : error.message
      asset.update!(status: "failed", error_message: message.first(1000), metadata: asset.metadata.merge("artwork_phase" => "failed"))
    end
    raise
  ensure
    # The completed asset retains its source audio for the native project.
    speech&.fetch(:blob)&.purge if speech && !asset&.performance_driver&.attached?
  end

  private

  def prepare_dialogue(root, text)
    wav = File.join(root, "dialogue.wav")
    if RUBY_PLATFORM.include?("darwin")
      NevaehOs::SpeechPlaylist.render_macos!(text: text, wav: wav, speed: 158, cancel: -> { false })
    else
      ScreenplayEngine::AudioSynthesizer.synthesize!(text: text, path: wav, voice: "en-us+f3")
    end
    probe = ENV.fetch("LIGHTEK_FFPROBE", "ffprobe")
    duration = Float(Studio::MediaProcess.run!([ probe, "-v", "error", "-show_entries", "format=duration",
      "-of", "csv=p=0", wav ], timeout: 10))
    raise ArgumentError, "Use a line of dialogue that fits within six seconds" unless duration.finite? && duration.between?(0.25, 6.0)

    blob = File.open(wav, "rb") do |audio|
      ActiveStorage::Blob.create_and_upload!(io: audio, filename: "dialogue.wav", content_type: "audio/wav", identify: false)
    end
    sync = Studio::Performance::LipSync.call(blob, first: 0, duration: duration, recognizer: "pocketSphinx", dialogue: text)
    { wav: wav, blob: blob, sync: sync }
  rescue StandardError
    blob&.purge
    raise
  end

  def render_portrait(root, executable, wav)
    prefix = File.join(root, "frame_")
    run(root, [ executable, "--background", File.join(root, "artwork.blend"), "--disable-autoexec",
      "--threads", "2", "-o", prefix, "-F", "PNG", "-a" ], :asset, 600)
    movie = File.join(root, "portrait-preview.mp4")
    run(root, [ ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg"), "-v", "error", "-y", "-framerate", "24", "-i", "#{prefix}%04d.png",
      "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-af", "adelay=500:all=1,apad", "-shortest", "-movflags", "+faststart", movie ], :media, 90)
    File.open(movie, "rb") do |file|
      ActiveStorage::Blob.create_and_upload!(io: file, filename: "portrait-preview.mp4", content_type: "video/mp4", identify: false)
    end
  end

  def prepare_image(blob, root, index, edge)
    input = File.join(root, "input")
    blob.open { |file| FileUtils.cp(file.path, input) }
    binary = Rails.env.production? ? "ffmpeg" : ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg")
    run(root, [ binary, "-v", "error", "-y", "-protocol_whitelist", "file,pipe", "-max_pixels", "16777216",
      "-i", input, "-frames:v", "1", "-vf", "scale=#{edge}:#{edge}:force_original_aspect_ratio=decrease,setsar=1",
      "-pix_fmt", "rgba", "-threads", "1", File.join(root, "layer_#{index}.png") ], :media, 30)
  end

  def run(root, command, role, timeout)
    if Rails.env.production?
      command = Studio::MediaProcess.container(command.map { |value| value.sub(/\A#{Regexp.escape(root)}\//, "/work/") },
        root: root, image: Studio::NativeBlender::Runtime.image(role), pull: false)
    end
    Studio::MediaProcess.run!(command, timeout: timeout)
  end
end
