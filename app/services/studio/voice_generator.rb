# frozen_string_literal: true

module Studio
  module VoiceGenerator
    CAPABILITY = "studio.workspace.voice.generate"
    MAX_CHARACTERS = 500
    DEFAULT_SPEED = 170

    module_function

    def start(access:, payload:)
      scene = access.scene!(payload.fetch("scene_id"))
      project = scene.studio_project
      raise ActiveRecord::RecordNotFound unless project.site_id == access.site_id

      key = payload.fetch("request_key")
      unless key.is_a?(String) && key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
        raise ArgumentError, "A valid voice request key is required."
      end

      text = payload.fetch("text", "")
      unless text.is_a?(String) && text.length <= MAX_CHARACTERS && !text.include?("\0") && !text.strip.empty?
        raise ArgumentError, "Enter between 1 and #{MAX_CHARACTERS} characters of dialogue."
      end
      voice = payload["voice"]
      unless ScreenplayEngine::NeuralVoice::STUDIO_VOICES.include?(voice) ||
          VoiceProfiles.scope(access.user.id, access.site_id).exists?(id: VoiceProfiles.voice_id(voice))
        raise ArgumentError, "Choose an available Studio voice."
      end

      metadata = { "voice_generator" => true, "synthetic_voice" => true, "voice" => voice, "transcript" => text.strip }
      asset = access.user.with_lock do
        existing = StudioAsset.find_by(owner: access.user, request_key: "voice-#{key}")
        if existing
          unless existing.studio_project_id == project.id && existing.site_id == project.site_id &&
              existing.metadata.slice(*metadata.keys) == metadata
            raise ArgumentError, "This voice request key already belongs to a different take."
          end
          existing
        else
          check_capacity!(access)
          StudioAsset.create!(owner: access.user, site_id: project.site_id, studio_project: project,
            request_key: "voice-#{key}", name: "Voice take · #{text.squish.truncate(72)}",
            kind: "audio", status: "uploaded", metadata: metadata)
        end
      end
      queue(asset)
    end

    def retry(access:, asset:)
      raise ActiveRecord::RecordNotFound unless asset.owner_id == access.user.id && asset.site_id == access.site_id

      access.user.with_lock do
        asset.with_lock do
          raise ArgumentError, "Only failed voice takes can be retried." unless asset.status == "failed"

          check_capacity!(access)
          asset.update!(status: "uploaded", error_message: nil)
        end
      end
      queue(asset)
    end

    def check_capacity!(access)
      pending = StudioAsset.where(owner: access.user, site_id: access.site_id, status: "uploaded")
        .where("metadata ->> 'voice_generator' = 'true'")
      raise ArgumentError, "Wait for your current voice take to finish." if pending.exists?
    end

    def queue(asset)
      # A replay can enqueue again if the first enqueue failed. The worker locks the asset before synthesizing.
      StudioVoiceGenerationJob.perform_later(asset.id) if asset.status == "uploaded"
      { asset_id: asset.id, status: asset.status }
    end

    def generate!(asset)
      Studio::MediaProcess.temporary_directory("studio-voice-") do |root|
        path = File.join(root, "voice.wav")
        if VoiceProfiles.voice_id(asset.metadata.fetch("voice"))
          VoiceProfiles.synthesize!(asset, root)
        else
          ScreenplayEngine::AudioSynthesizer.synthesize!(text: asset.metadata.fetch("transcript"),
            path: path, voice: asset.metadata.fetch("voice"), speed: DEFAULT_SPEED)
        end
        command = [ "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path ]
        if Rails.env.production?
          command[-1] = "/work/voice.wav"
          command = Studio::MediaProcess.container(command, root: root, image: Studio::NativeBlender::Runtime.image(:media))
        end
        duration = Float(JSON.parse(Studio::MediaProcess.run!(command, timeout: 30)).fetch("format").fetch("duration"))
        unless duration.between?(0.1, Studio::Compute::Guardrails::SPEECH_SECONDS)
          raise ArgumentError, "Use a shorter line. Each voice take must be between 0.1 and 30 seconds."
        end

        LightekPwa::SourceRuntime.writable!
        blob = File.open(path, "rb") do |file|
          ActiveStorage::Blob.create_and_upload!(io: file, filename: "voice-take-#{asset.id}.wav",
            content_type: "audio/wav", identify: false)
        end
        asset.file.attach(blob)
        asset.proxy.attach(blob)
        asset.update!(status: "ready", metadata: asset.metadata.merge("duration" => duration, "has_audio" => true))
      end
    end
  end
end
