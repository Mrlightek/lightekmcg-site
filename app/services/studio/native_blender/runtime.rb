# frozen_string_literal: true

module Studio
  module NativeBlender
    class Runtime
      DEFAULT_IMAGE="lightek/studio-media:20261114".freeze
      def self.image(role = :asset)
        ENV[{ render: "STUDIO_RENDER_WORKER_IMAGE", media: "STUDIO_MEDIA_WORKER_IMAGE" }.fetch(role, "STUDIO_ASSET_WORKER_IMAGE")].presence || ENV["STUDIO_ASSET_WORKER_IMAGE"].presence || DEFAULT_IMAGE
      end
      def self.executable
        configured = ENV["BLENDER_BIN"].presence
        return configured if configured

        if !Rails.env.production? && macos?
          [ "/Applications", File.join(Dir.home, "Applications") ].each do |directory|
            binary = File.join(directory, "Blender.app", "Contents", "MacOS", "Blender")
            return binary if File.file?(binary) && File.executable?(binary)
          end
        end
        "blender"
      end

      def self.macos? = RUBY_PLATFORM.include?("darwin")
      private_class_method :macos?

      def self.status
        # Blender appends release labels such as "LTS" to its display version.
        # Keep those labels in the health message and expose a numeric version for comparison.
        if Rails.env.production?
          output=Studio::MediaProcess.run!([ "docker", "run", "--rm", "--name", "lightek-blender-health-#{SecureRandom.hex(8)}",
            "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--pids-limit", "128", "--memory", "2g", "--cpus", Studio::MediaProcess.cpu_limit, "--user", "#{Process.uid}:#{Process.gid}",
            "--tmpfs", "/tmp:rw,nosuid,size=512m", image, "blender", "--background", "--factory-startup", "--disable-autoexec",
            "--python-exit-code", "1", "--python-expr", 'import bpy, numpy; assert bpy.app.version >= (4, 4, 0); print("LIGHTEK_BLENDER_RUNTIME_READY=" + bpy.app.version_string)' ], timeout: 20)
          release=output.lines.find { |line| line.start_with?("LIGHTEK_BLENDER_RUNTIME_READY=") }&.strip&.split("=", 2)&.last
          version=numeric_version(release)
          raise "Blender startup was not confirmed" unless version
          { ready: true, message: "Blender #{release} ready", version: version, image: image }
        else
          release=Studio::MediaProcess.run!([ executable, "--version" ], timeout: 8).lines.first.to_s.strip
          version=numeric_version(release)
          raise "Blender startup was not confirmed" unless version
          { ready: true, message: release, version: version }
        end
      rescue Studio::MediaProcess::BlenderCapacity, Studio::Compute::CpuProfile::Busy => error
        { ready: false, message: error.message, image: image }
      rescue StandardError
        { ready: false, message: "The Blender worker is unavailable. The deployment must install the Studio media runtime before native imports and renders can run.", image: image }
      end

      def self.numeric_version(release)
        release.to_s[/\A(?:Blender\s+)?(\d+\.\d+(?:\.\d+)?)(?=\s|\z)/, 1]
      end
      private_class_method :numeric_version
    end
  end
end
