# frozen_string_literal: true

module Studio
  module VoiceProfiles
    FORMATS = {
      "audio/wav" => "wav", "audio/x-wav" => "wav", "audio/mpeg" => "mp3",
      "audio/mp4" => "mov", "audio/x-m4a" => "mov", "video/mp4" => "mov",
      "audio/ogg" => "ogg", "application/ogg" => "ogg", "audio/flac" => "flac",
      "audio/x-flac" => "flac", "video/webm" => "matroska", "audio/webm" => "matroska"
    }.freeze
    PURPOSE = "studio_voice_sample"
    SAMPLE_RATE = 24_000
    REFERENCE_SECONDS = 15

    module_function

    def scope(user_id, site_id)
      StudioVoiceProfile.where(owner_id: user_id, site_id: site_id)
    end

    def receipt(profile)
      { id: profile.id, name: profile.name, voice: "profile-#{profile.id}" }
    end

    def list(access:)
      scope(access.user.id, access.site_id).order(:name, :id).map { |profile| receipt(profile) }
    end

    def remove(access:, id:)
      profile = scope(access.user.id, access.site_id).find_by(id: id)
      if profile
        LightekPwa::SourceRuntime.writable!(record: profile.site)
        profile.destroy!
      end
      { id: id }
    end

    def create!(user:, site:, file:, name:, permission:, key:)
      raise ArgumentError, "Confirm that the speaker authorized this recording for voice generation." unless permission == "true"
      raise ArgumentError, "Enter a voice profile name of up to 80 characters." unless name.is_a?(String) && name.strip.length.between?(1, 80)
      raise ArgumentError, "A valid voice profile request key is required." unless key.is_a?(String) && key.match?(/\A[a-zA-Z0-9_-]{8,100}\z/)
      raise ArgumentError, "Choose a voice recording under 15 MB." unless file.respond_to?(:tempfile) && file.size.between?(1, 15.megabytes)

      profiles = scope(user.id, site.id)
      existing = profiles.find_by(request_key: key)
      return receipt(existing) if existing

      demuxer = FORMATS[Marcel::MimeType.for(file.tempfile)]
      raise ArgumentError, "Choose a WAV, MP3, M4A, OGG, FLAC or WebM recording." unless demuxer

      MediaProcess.temporary_directory("studio-voice-profile-") do |root|
        FileUtils.cp(file.tempfile.path, File.join(root, "sample"))
        normalized = normalize!(root, demuxer)
        user.with_lock do
          existing = profiles.find_by(request_key: key)
          return receipt(existing) if existing

          LightekPwa::SourceRuntime.writable!(record: site)
          name = name.strip
          raise ArgumentError, "A voice with that name already exists." if profiles.where("LOWER(name) = LOWER(?)", name).exists?

          profile = profiles.create!(name: name, request_key: key, permission_confirmed_at: Time.current)
          normalized.open("rb") do |io|
            blob = ActiveStorage::Blob.create_and_upload!(io: io, filename: "voice-reference.wav", content_type: "audio/wav", identify: false)
            profile.reference.attach(blob)
          end
          receipt(profile)
        end
      end
    end

    def normalize!(root, demuxer)
      run!(root, [ "ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file", "-f", demuxer,
        "-i", "sample", "-map", "0:a:0", "-map_metadata", "-1", "-af", "silenceremove=start_periods=1:start_duration=0.1:start_threshold=-45dB",
        "-t", REFERENCE_SECONDS.to_s, "-ac", "1", "-ar", SAMPLE_RATE.to_s, "-c:a", "pcm_s16le", "reference.wav" ], timeout: 30)
      path = Pathname(File.join(root, "reference.wav"))
      duration = run!(root, [ "ffprobe", "-v", "error", "-show_entries", "stream=duration", "-of", "csv=p=0", "reference.wav" ], timeout: 15)
      return path if Float(duration.strip, exception: false).to_f.between?(3, REFERENCE_SECONDS)

      raise ArgumentError, "Provide at least three seconds of clear speech."
    rescue RuntimeError, Timeout::Error, Errno::ENOENT
      raise ArgumentError, "Studio could not read this recording. Try a clear WAV or M4A sample."
    end

    def voice_id(voice)
      voice[/\Aprofile-([1-9][0-9]{0,18})\z/, 1] if voice.is_a?(String)
    end

    def synthesize!(asset, root)
      id = voice_id(asset.metadata.fetch("voice"))
      profile = scope(asset.owner_id, asset.site_id).find_by(id: id)
      raise ArgumentError, "This voice profile was removed or is unavailable." unless profile

      profile.with_lock do
        unless profile.permission_confirmed_at && profile.reference.attached?
          raise ArgumentError, "This voice profile has no authorized reference recording."
        end

        File.open(File.join(root, "reference.wav"), "wb") do |file|
          profile.reference.download { |chunk| file.write(chunk) }
        end
        command = if Rails.env.production?
          [ "/opt/lightek-voice/venv/bin/python", "/opt/lightek-voice/clone.py" ]
        else
          [ ENV.fetch("LIGHTEK_VOICE_PYTHON", "python3"), Rails.root.join("docker/studio-media/voice/clone.py").to_s ]
        end
        run!(root, command + [ "--reference", "reference.wav", "--output", "voice.wav" ],
          timeout: 180, stdin_data: asset.metadata.fetch("transcript"))
      end
    rescue ActiveRecord::RecordNotFound
      raise ArgumentError, "This voice profile was removed or is unavailable."
    rescue RuntimeError, Timeout::Error, Errno::ENOENT
      raise ArgumentError, "Studio could not generate this voice take. Try a shorter line or another reference recording."
    end

    def run!(root, command, **options)
      command = if Rails.env.production?
        MediaProcess.container(command, root: root, image: NativeBlender::Runtime.image(:media),
          stdin: options.key?(:stdin_data), memory: "768m")
      else
        # All file arguments to the utilities above are relative to the job directory.
        command.map { |arg| %w[sample reference.wav voice.wav].include?(arg) ? File.join(root, arg) : arg }
      end
      MediaProcess.run!(command, **options)
    end
  end
end
