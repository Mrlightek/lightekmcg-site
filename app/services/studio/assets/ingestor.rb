require "open3"
require "timeout"
require "tmpdir"
require "fileutils"
require "stringio"
require "digest"
module Studio
  module Assets
    class Ingestor
      def self.call(asset, source_path: nil, source_root: nil, posed_viewport: false, cloud_admitted: false)
        new(asset, source_path: source_path, source_root: source_root, posed_viewport: posed_viewport, cloud_admitted: cloud_admitted).call
      end
      def initialize(asset, source_path: nil, source_root: nil, posed_viewport: false, cloud_admitted: false)
        @asset, @source_path, @source_root = asset, source_path, source_root
        @posed_viewport = posed_viewport
        @cloud_admitted = cloud_admitted
      end
      def call
        if @asset.file.attached? && @asset.file.blob.service_name == "studio_minio"
          raise Studio::Compute::CloudIngest::Blocked, "Private media requires admitted cloud worker" unless @cloud_admitted && Studio::Compute::CloudIngest.route?(@asset)
        end
        return BundleImport.call(@asset) if !@source_path && @asset.kind=="blend" && @asset.file.filename.extension.to_s.downcase=="zip"
        @asset.update!(status: "processing", error_message: nil)
        with_source do |source|
          Studio::MediaProcess.temporary_directory("lightek-asset-") do |root|
            extension = phone_image? ? ".heic" : File.extname(@asset.file.filename.to_s)
            input = @source_path || File.join(root, "source#{extension}")
            FileUtils.cp(source.path, input) unless @source_path
            if @cloud_admitted
              @cloud_evidence = { "source" => file_evidence(input, @asset.file.blob), "artifacts" => {} }
            end
            if %w[blend glb].include?(@asset.kind)
              convert_model(input, root)
              @asset.proxy.attach(io: File.open(File.join(root, "asset.glb")), filename: "asset.glb", content_type: "model/gltf-binary") if File.file?(File.join(root, "asset.glb"))
              @asset.thumbnail.attach(io: File.open(File.join(root, "preview.png")), filename: "preview.png", content_type: "image/png") if File.file?(File.join(root, "preview.png"))
              @asset.native.attach(io: File.open(File.join(root, "native.blend")), filename: "#{@asset.file.filename.base}.blend", content_type: "application/x-blender") if File.file?(File.join(root, "native.blend"))
              @asset.metadata = @asset.metadata.merge(JSON.parse(File.read(File.join(root, "asset.json"))))
            else
              image_proxy = phone_image? ? convert_phone_image(input, root) : nil
              input = image_proxy if image_proxy
              stdout = run!([ ENV.fetch("LIGHTEK_FFPROBE", "ffprobe"), "-v", "error", "-protocol_whitelist", "file,pipe", "-show_streams", "-show_format", "-of", "json", input ], timeout: 30, root: root)
              data = JSON.parse(stdout)
              streams = Array(data["streams"])
              raise ArgumentError, "Unsupported media container" if data.dig("format", "format_name").to_s.match?(/hls|concat|dash/)
              stream = streams.find { |s| s["codec_type"] == (@asset.kind == "audio" ? "audio" : "video") }
              raise ArgumentError, "No compatible media stream found" unless stream
              @asset.metadata = @asset.metadata.merge("duration" => data.dig("format", "duration").to_f,
                "width" => stream["width"], "height" => stream["height"], "has_audio" => streams.any? { |s|s["codec_type"]=="audio" })
              if image_proxy
                attach_generated(@asset.proxy, image_proxy, "photo.jpg", "image/jpeg", "proxy")
              else
                @asset.proxy.attach(@asset.file.blob)
                @cloud_evidence["artifacts"]["proxy"] = @cloud_evidence["source"].dup if @cloud_admitted
              end
              if @cloud_admitted && @asset.kind == "audio"
                sample = File.join(root, "audio_sample.pcm")
                run!([ ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg"), "-v", "error", "-xerror", "-protocol_whitelist", "file,pipe",
                  "-i", input, "-map", "0:a:0", "-t", "1", "-ac", "1", "-ar", "8000", "-f", "s16le", sample ], timeout: 30, root: root)
                raise "Audio decode produced no samples" unless File.size(sample).positive? && File.size(sample).even?
                @cloud_evidence["decoded_audio_sample"] = { "bytes" => File.size(sample), "sha256" => Digest::SHA256.file(sample).hexdigest }
              end
              if @asset.kind != "audio"
                preview=File.join(root, "preview.png")
                run!([ ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg"), "-v", "error", "-y", "-protocol_whitelist", "file,pipe", "-i", input, "-frames:v", "1", "-vf", "scale=480:-2", preview ], root: root)
                attach_generated(@asset.thumbnail, preview, "preview.png", "image/png", "thumbnail")
              end
            end
            @asset.metadata = @asset.metadata.merge("cloud_ingest_evidence" => @cloud_evidence) if @cloud_admitted
            @asset.save!
          end
        end
        @asset.update!(status: "ready")
        @asset
      rescue StandardError => error
        @asset.update!(status: "failed", error_message: Studio::Compute::CloudIngest.route?(@asset) ? "Cloud media processing failed; check operator diagnostics." : error.message.to_s.first(1000))
        raise
      end
      private
      def file_evidence(path, blob)
        { "blob_id" => blob.id, "bytes" => File.size(path), "sha256" => Digest::SHA256.file(path).hexdigest }
      end

      def attach_generated(attachment, path, filename, content_type, kind)
        if Studio::Compute::CloudIngest.route?(@asset)
          raise "Empty derivative" unless File.size(path).positive?
          run!([ ENV.fetch("LIGHTEK_FFMPEG", "ffmpeg"), "-v", "error", "-xerror", "-protocol_whitelist", "file,pipe",
            "-i", path, "-frames:v", "1", "-f", "null", "-" ], timeout: 30, root: File.dirname(path))
          expected = Digest::SHA256.file(path).hexdigest
          blob = File.open(path, "rb") do |io|
            ActiveStorage::Blob.create_and_upload!(io: io, filename: filename,
              content_type: content_type, identify: false, service_name: "studio_minio")
          end
          digest = Digest::SHA256.new
          blob.download { |chunk| digest.update(chunk) }
          raise "Derivative integrity check failed" unless digest.hexdigest == expected
          attachment.attach(blob)
          @cloud_evidence["artifacts"][kind] = file_evidence(path, blob)
          @asset.metadata = @asset.metadata.merge("cloud_derivative_sha256" =>
            @asset.metadata.fetch("cloud_derivative_sha256", {}).merge(filename => expected))
        else
          attachment.attach(io: StringIO.new(File.binread(path)), filename: filename, content_type: content_type, identify: false)
        end
      end

      def with_source
        if @source_path
          yield Struct.new(:path).new(@source_path)
        else
          attachment=@asset.kind=="blend" && @asset.native.attached? ? @asset.native : @asset.file
          attachment.blob.open(tmpdir: Studio::MediaProcess.temp_root) { |source| yield source }
        end
      end
      def phone_image?
        @asset.kind=="image" && Studio::Assets::Upload::PHONE_IMAGE_TYPES.include?(@asset.file.blob.content_type)
      end

      def convert_phone_image(input, root)
        output=File.join(root, "photo.jpg")
        command=[ ENV.fetch("LIGHTEK_IMAGE_CONVERT", "convert"), "-limit", "thread", "1", "-limit", "memory", "256MiB",
          "-limit", "map", "256MiB", "-limit", "disk", "512MiB", "-limit", "width", "20000", "-limit", "height", "20000",
          "heic:#{input}[0]", "-auto-orient", "-resize", "4096x4096>", "-strip", "-quality", "86", output ]
        run!(command, timeout: 30, root: root)
        output
      end

      def convert_model(input, root)
        script = Rails.root.join("blender/import_asset.py").to_s
        viewport_options = @posed_viewport ? [ "posed" ] : []
        if Rails.env.production?
          image = Studio::NativeBlender::Runtime.image
          FileUtils.mkdir_p(File.join(root, "out"))
          # Uploaded Blender files execute in a networkless, unprivileged worker
          # with only this asset mounted, without application files or secrets.
          input_root=@source_root || File.dirname(input)
          input_relative=Pathname(input).relative_path_from(Pathname(input_root)).to_s
          Studio::MediaProcess.run!([ "docker", "run", "--rm", "--name", "lightek-asset-#{SecureRandom.hex(8)}", "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "128", "--memory", "2g", "--cpus", Studio::MediaProcess.cpu_limit, "--user", "#{Process.uid}:#{Process.gid}", "--tmpfs", "/tmp:rw,nosuid,size=512m", "-v", "#{input_root}:/source:ro", "-v", "#{Rails.root.join("blender")}:/input:ro", "-v", "#{root}/out:/output:rw", image, "blender", "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", "/input/import_asset.py", "--", "/source/#{input_relative}", "/output", @asset.kind, *viewport_options ], timeout: 240)
          %w[asset.glb preview.png asset.json native.blend].each { |name| FileUtils.mv(File.join(root, "out", name), File.join(root, name)) if File.file?(File.join(root, "out", name)) }
        else
          command = ENV["STUDIO_BPY_PYTHON"].present? ? [ ENV["STUDIO_BPY_PYTHON"], script ] : [ Studio::NativeBlender::Runtime.executable, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", script ]
          run!(command+[ "--", input, root, @asset.kind, *viewport_options ], timeout: 240)
        end
      rescue RuntimeError, Timeout::Error => error
        # A viewport conversion must not discard a successfully packed native
        # Blender source. Its import remains usable with an explicit warning.
        output=Rails.env.production? ? File.join(root, "out") : root
        raise unless @asset.kind=="blend" && File.file?(File.join(output, "native.blend")) && File.file?(File.join(output, "asset.json"))
        metadata=JSON.parse(File.read(File.join(output, "asset.json")))
        metadata["warnings"]=Array(metadata["warnings"])+[ "Native source retained; preview generation did not finish: #{error.message.to_s.first(250)}" ]
        File.write(File.join(output, "asset.json"), JSON.generate(metadata))
        if output!=root
          %w[asset.glb preview.png asset.json native.blend].each { |name| FileUtils.mv(File.join(output, name), File.join(root, name)) if File.file?(File.join(output, name)) }
        end
      end

      def run!(command, timeout: 90, root: nil)
        if Rails.env.production? && root
          mapped=command.map { |argument|argument.sub(/\A((?:heic:)?)#{Regexp.escape(root)}\//, '\1/work/') }
          cloud = Studio::Compute::CloudIngest.route?(@asset)
          image = cloud ? Studio::Compute::CloudIngest.image : Studio::NativeBlender::Runtime.image(:media)
          command=Studio::MediaProcess.container(mapped, root: root, image: image, pull: !cloud)
          if cloud
            index = command.index("--memory")
            command.insert(index + 2, "--memory-swap", command[index + 1])
            command[command.index("--cpus") + 1] = "1"
          end
        end
        Studio::MediaProcess.run!(command, timeout: timeout)
      end
    end
  end
end
