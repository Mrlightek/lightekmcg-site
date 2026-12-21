require "fileutils"
require "json"
require "open3"
require "timeout"

module Blender
  class Runner
    Result = Data.define(
      :output_directory,
      :stdout,
      :stderr,
      :generated_outputs
    )

    class ExecutionError < StandardError; end

    EXPECTED_OUTPUTS = {
      "blend" => "scene.blend",
      "bundle" => "project.zip",
      "glb" => "scene.glb",
      "preview" => "preview.png",
      "animation" => "movie.mp4",
      "authoring" => "authoring.json"
    }.freeze

    def initialize(execution_record, asset_paths: {}, template_path: nil, template_bundle: nil, performance_paths: {})
      @execution_record = execution_record
      @asset_paths = asset_paths
      @template_path = template_path
      @template_bundle = template_bundle
      @performance_paths = performance_paths
    end

    def call
      Studio::Compute::Guardrails.economy_manifest!(execution_record.manifest)
      return Studio::Compute::CpuProfile.with_slot { execute } if Studio::Compute::CpuProfile.economy?(execution_record.manifest)
      execute
    end

    def clear_checkpoints!
      FileUtils.rm_rf(output_directory.join("cpu-frames")) if Studio::Compute::CpuProfile.economy?(execution_record.manifest)
    rescue SystemCallError
      Rails.logger.warn("CPU checkpoint cleanup needs attention for operation #{execution_record.id}")
    end

    def execute
      prepare_output_directory
      write_manifest

      @worker_started=Process.clock_gettime(Process::CLOCK_MONOTONIC)
      options={ timeout: timeout_seconds, cancel_if: -> { cancelled? } }
      options[:on_tick]= -> { record_progress } if Studio::Compute::CpuProfile.economy?(execution_record.manifest)
      stdout = Studio::MediaProcess.run!(command, **options)
      Studio::Compute::Lease.check!
      record_progress
      write_log(stdout, "")

      result_payload = read_result_payload!

      unless result_payload["status"] == "succeeded"
        raise ExecutionError,
              result_payload["error"].presence ||
              "Studio Render Engine reported failure"
      end

      generated_outputs = validate_expected_outputs!

      Result.new(
        output_directory: output_directory,
        stdout: stdout,
        stderr: "",
        generated_outputs: generated_outputs
      )
    rescue Timeout::Error
      raise ExecutionError,
            "Studio Render Engine exceeded the #{timeout_seconds}-second limit"
    rescue RuntimeError => error
      write_log(stdout, error.message)
      raise ExecutionError, error.message
    ensure
      record_progress
    end

    private

    attr_reader :execution_record

    def cancelled?
      return true if execution_record.respond_to?(:status) && execution_record.reload.status == "cancelled"
      Studio::Compute::Lease.check!
      false
    end

    def prepare_output_directory
      FileUtils.mkdir_p(output_directory, mode: 0700)
      File.chmod(0700, output_directory)
    end

    def write_manifest
      manifest=execution_record.manifest.deep_dup
      # Paths are supplied by the authorized provider, never by a client.
      manifest.delete("native_template_path")
      if @template_path
        path=output_directory.join("native-source.blend")
        if @template_bundle
          bundle=output_directory.join("native-bundle.zip")
          FileUtils.cp(@template_bundle, bundle)
          base=output_directory.join("native-bundle")
          Studio::MediaProcess.run!([ "python3", Rails.root.join("blender/extract_demo.py").to_s, bundle.to_s, base.to_s ], timeout: 90)
          relative=manifest.dig("scene", "settings", "native_bundle_path").to_s
          candidate=base.join(relative).cleanpath
          raise ExecutionError, "Native bundle source path is invalid" if relative.empty? || Pathname(relative).absolute? || !candidate.to_s.start_with?(base.to_s+"/") || candidate.extname!=".blend"
          path=candidate
        end
        FileUtils.cp(@template_path, path)
        relative=path.relative_path_from(output_directory)
        manifest["native_template_path"]=Rails.env.production? ? "/work/#{relative}" : path.to_s
      elsif manifest.dig("scene", "settings", "native_blender_asset_id")
        raise ExecutionError, "Native Blender source was not resolved by the provider"
      end
      Array(manifest.dig("scene", "objects")).each do |object|
        next unless object["type"]=="imported_asset"
        definition=object.fetch("definition")
        definition.delete("asset_path")
        Array(definition["performance_takes"].presence || [ definition["performance"] ].compact).each do |take|
          take.delete("audio_path")
          source=@performance_paths.fetch(take.fetch("audio_blob_id"))
          voice=output_directory.join("voice-#{take['audio_blob_id']}#{File.extname(source)}")
          FileUtils.cp(source, voice) unless voice.exist?
          take["audio_path"]=Rails.env.production? ? "/work/#{voice.basename}" : voice.to_s
        end
        next if definition["native_source_preview"]
        id=definition.fetch("asset_id").to_i
        entry=@asset_paths.fetch(id)
        entry={ path: entry, format: "glb" } if entry.is_a?(String)
        path=output_directory.join("input-#{id}.#{entry.fetch(:format)}")
        FileUtils.cp(entry.fetch(:path), path)
        definition["asset_path"]=Rails.env.production? ? "/work/#{path.basename}" : path.to_s
        definition["asset_format"]=entry.fetch(:format)
        definition["asset_scene"]=entry[:scene]
      end
      File.write(manifest_path, JSON.pretty_generate(manifest))
    end

    def write_log(stdout, stderr)
      File.binwrite(
        output_directory.join("blender.log"),
        stdout.to_s.b + stderr.to_s.b
      )
    end

    def command
      script=Rails.root.join("blender/runner.py").to_s
      if Rails.env.production?
        image=Studio::NativeBlender::Runtime.image(:render)
        [ "docker", "run", "--rm", "--name", "lightek-render-#{SecureRandom.hex(8)}", "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "256", "--memory", Studio::Compute::CpuProfile.economy?(execution_record.manifest) ? Studio::Compute::Guardrails::CPU_MEMORY : "4g", "--cpus", Studio::Compute::CpuProfile.economy?(execution_record.manifest) ? "1" : Studio::MediaProcess.cpu_limit, "--user", "#{Process.uid}:#{Process.gid}", "--tmpfs", "/tmp:rw,nosuid,size=1g",
          "-v", "#{output_directory}:/work:rw", "-v", "#{Rails.root.join("blender")}:/engine:ro", image, "blender", "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", "/engine/runner.py", "--", "/work/manifest.json", "/work" ]
      else
        [ render_engine_binary, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", script, "--", manifest_path.to_s, output_directory.to_s ]
      end
    end

    def render_engine_binary
      ENV["STUDIO_RENDER_ENGINE_BIN"].presence ||
        ENV["BLENDER_BIN"].presence ||
        "blender"
    end

    def output_directory
      @output_directory ||=
        Pathname(
          ENV.fetch(
            "BLENDER_OUTPUT_ROOT",
            Rails.root.join("storage/blender_jobs")
          )
        ).join(
          execution_namespace,
          execution_record.id.to_s
        )
    end

    def execution_namespace
      execution_record.class.name.underscore.pluralize
    end

    def manifest_path
      output_directory.join("manifest.json")
    end

    def result_path
      output_directory.join("render_result.json")
    end

    def read_result_payload!
      unless result_path.exist?
        raise ExecutionError,
              "Studio Render Engine did not produce render_result.json"
      end

      payload = JSON.parse(result_path.read)

      unless payload.is_a?(Hash)
        raise ExecutionError,
              "Studio Render Engine result payload is invalid"
      end

      payload
    rescue JSON::ParserError => error
      raise ExecutionError,
            "Studio Render Engine result payload could not be parsed: #{error.message}"
    end

    def validate_expected_outputs!
      requested = execution_record.manifest.fetch("outputs", {})

      unless requested.is_a?(Hash)
        raise ExecutionError,
              "Studio manifest outputs must be an object"
      end

      expected =
        EXPECTED_OUTPUTS.filter_map do |key, filename|
          filename if requested[key]
        end

      missing =
        expected.reject do |filename|
          path = output_directory.join(filename)
          path.exist? && path.size.positive?
        end

      if missing.any?
        raise ExecutionError,
              "Studio Render Engine did not produce required outputs: #{missing.join(', ')}"
      end

      expected
    end

    def record_progress
      return unless execution_record.respond_to?(:metadata) && Studio::Compute::CpuProfile.economy?(execution_record.manifest)
      Studio::Compute::Lease.heartbeat!
      path=output_directory.join("cpu-progress.json");return unless path.file? && path.size<8192
      progress=JSON.parse(path.read).slice("profile", "phase", "completed_frames", "total_frames", "reused_frames", "elapsed_seconds", "cpu_seconds", "blender_peak_rss_bytes")
      progress["worker_elapsed_seconds"]=(Process.clock_gettime(Process::CLOCK_MONOTONIC)-@worker_started).round(3) if @worker_started
      execution_record.with_lock { Studio::Compute::Lease.check!; execution_record.update!(metadata: execution_record.metadata.merge("cpu_render_progress"=>progress)) }
    rescue JSON::ParserError, Errno::ENOENT
      nil
    end

    def timeout_seconds
      return 180 if execution_record.respond_to?(:metadata) && execution_record.metadata["director_rehearsal"]
      if execution_record.respond_to?(:metadata) && execution_record.metadata["performance_preview"]
        pickup=Array(execution_record.manifest.dig("scene", "objects")).any? { |row| row.dig("definition", "mechanics_plan", "driver")=="grasp" && row.dig("definition", "mechanics_plan", "version")==4 }
        return pickup ? 600 : 180
      end
      return 120 if execution_record.respond_to?(:metadata) && execution_record.metadata["asset_source_export"]
      return 60 if execution_record.respond_to?(:metadata) && execution_record.metadata["draft_preview"]
      return Studio::Compute::Guardrails::CPU_TIMEOUT if Studio::Compute::CpuProfile.economy?(execution_record.manifest)
      ENV.fetch(
        "STUDIO_RENDER_TIMEOUT_SECONDS",
        ENV.fetch("BLENDER_TIMEOUT_SECONDS", 900)
      ).to_i
    end
  end
end
