# frozen_string_literal: true

require "digest"
require "fileutils"
require "pathname"

module NevaehOs
  class LocalBlenderPreview
    KIND = "local_blender_preview"
    ADDON_SHA256 = %w[
      54ed2079eee067f5b0f19425d34727ae7fabbc3a1431ee3511f0eef852d23df4
      912548a6b9b7b119e0082f79910ab1edc5ba7e233e8bd0afc511e8811c894184
      dc8de2c75d3a2f3b1fcad9c2225a93f3d4e4c1e704b3047933a1bb9a26df8286
      9d24779bff2600cf089a55407e53f52967e9252a237dcedbe82409ca9bf0be00
      c18fd0d9e3c57eeda4404e3d2bb45d4b0c8f72522c4ef05447b876a6e35db6a6
      c554e2805b819c7ecc59a01699a2301b364c412176ce871b60ded126d987411b
      d759d2cb1905dae701505c02581431b85de1a06c36f25850d2724a68fab6b09d
      239869937bdb32e25757838dc84ea64b0385605c00708c033ce62edc831b9257
      f7761198904fa2551390b9ca698daaed5784c571ff24b6534c55ab6fa13f1f1a
      f8fd504143819c3e925beae802e9fe8e24d6b1fceb03a81fc2f6e26d470ab291
    ].freeze
    INSTALLED_ADDON_SHA256 = %w[
      c0f144597e878c0cc0a165a76f68f95826cfcd7a40561ded22a66397ff33dee2
      a2bcea48a3651bdf51bb15554481095942dabbfcc3c5e114ce95e68cb3b4a30b
      ea652d20493ce2acb64efe9af588b14e162bce3267e56546156086e2889cf981
      83c5e6beb7f0a5cce82a5673b08527cf1f07f3819bf3d2d787e71c956f6f7f66
      8e3992eda71054190441920186963aefe549c2d3b02c3d3e1996a6ee510d0fd6
      e4459dad9dbf1ef3c1b8128165ed09efc1f8a9b341dad364a68999905eb8a4ad
      c0d5da995619255e0babeacb25d10d21512da8f76360767134ce2a4a20f9d558
      79b9b8599ce5409693c7ea6a400ac24d529f55df0f4a3f1c0b650a9f935e649b
      23209f76e1ac0be05341d40e0b2567120df846ad8ef382f5c618444b1bf0b565
      974015ba16afc9f402c8669d3a2148fb9183ae7dfa072d3447c8263fbd0ef305
    ].freeze
    MAX_ADDON_BYTES = 5 * 1024 * 1024
    DEFAULT_SCENE = "the Studio Camera Demo"
    MAX_SOURCE_BYTES = 512 * 1024 * 1024
    MAX_PREVIEW_BYTES = 20 * 1024 * 1024

    def self.available_to?(actor)
      Rails.env.development? && actor.role == "super_admin"
    end

    def self.authorize!(actor)
      unless available_to?(actor)
        raise ArgumentError, "The Blender add-on preview is available to the local development administrator."
      end
    end

    def self.prepare!(actor)
      authorize!(actor)
      source = source_path
      addon_path
      {
        "kind" => KIND,
        "source_name" => source ? source.basename.to_s : DEFAULT_SCENE,
        "source_revision" => source && revision(source)
      }
    end

    def self.run!(action)
      authorize!(action.user)
      expected = action.command.fetch("source_revision")
      if expected
        source = source_path
        raise ArgumentError, "The saved Blender scene changed. Submit a new preview." unless source && revision(source) == expected
      end

      Studio::MediaProcess.temporary_directory("lightek-addon-preview-") do |directory|
        work = Pathname.new(directory)
        copy = work.join("input.blend") if source
        if copy
          FileUtils.cp(source, copy)
          raise ArgumentError, "The saved Blender scene changed. Submit a new preview." unless revision(source) == expected
        end
        addon = stage_addon!(work)

        blender = Studio::NativeBlender::Runtime.executable
        script = Rails.root.join("blender/desktop_addon_preview.py")
        Studio::MediaProcess.run!([
          "/usr/bin/env", "-i", "PATH=#{ENV.fetch('PATH', '/usr/bin:/bin')}", "HOME=#{work}",
          blender, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
          "--python", script.to_s, "--", addon.to_s, copy ? copy.to_s : "", work.to_s
        ], timeout: 120)

        output = work.join("preview.mp4")
        unless output.file? && output.size.between?(1, MAX_PREVIEW_BYTES)
          raise ArgumentError, "Blender did not produce a usable preview within the 20 MB limit."
        end

        blob = output.open("rb") do |file|
          ActiveStorage::Blob.create_and_upload!(io: file, filename: "blender-preview.mp4",
            content_type: "video/mp4", service_name: "local", identify: false)
        end
        action.blender_preview.attach(blob)
        unless action.blender_preview.attached? && blob.service.exist?(blob.key)
          raise ArgumentError, "The Blender preview could not be retrieved from local storage."
        end

        source_name = source ? action.command.fetch("source_name") : DEFAULT_SCENE
        { "text" => "Blender preview ready for #{source_name}." }
      end
    rescue Timeout::Error
      raise ArgumentError, "Blender did not finish the preview within two minutes."
    rescue RuntimeError, SystemCallError => error
      Rails.logger.warn("Local Blender preview failed: #{error.class}")
      raise ArgumentError, "Blender could not render the preview. Check BLENDER_BIN. For a custom scene, use a saved .blend with a camera and packed resources."
    end

    def self.source_path
      return if ENV["LIGHTEK_BLENDER_PREVIEW_SOURCE"].blank?

      path = configured_file("LIGHTEK_BLENDER_PREVIEW_SOURCE", ".blend")
      unless path.size.between?(1, MAX_SOURCE_BYTES)
        raise ArgumentError, "Use a saved Blender scene no larger than 512 MB."
      end

      path
    end

    def self.addon_path
      directory = ENV["LIGHTEK_BLENDER_ADDON_DIR"].presence
      if !directory && ENV["LIGHTEK_BLENDER_ADDON_ZIP"].present?
        return configured_file("LIGHTEK_BLENDER_ADDON_ZIP", ".zip")
      end

      path = Pathname.new(directory || File.join(Dir.home,
        "Library", "Application Support", "Blender", "3.6", "scripts", "addons", "lightek_blender_tools"))
      unless path.absolute? && path.directory? && path.join("__init__.py").file?
        raise ArgumentError, "Install the verified Lightek Studio add-on in Blender 3.6 or set LIGHTEK_BLENDER_ADDON_DIR to its installed folder."
      end

      path.realpath
    end

    def self.stage_addon!(work)
      source = addon_path
      if source.directory?
        return stage_installed_addon!(source, work.join("addon", "lightek_blender_tools"))
      end

      archive = work.join("addon.zip")
      raise ArgumentError, "Select a verified Lightek Studio Blender add-on ZIP." unless source.size.between?(1, MAX_ADDON_BYTES)

      FileUtils.cp(source, archive)
      unless ADDON_SHA256.include?(Digest::SHA256.file(archive).hexdigest)
        raise ArgumentError, "Select a verified Lightek Studio Blender add-on ZIP."
      end

      archive
    end

    def self.stage_installed_addon!(source, destination)
      entries = Dir.glob("**/*", base: source.to_s).sort
      digest = Digest::SHA256.new
      bytes = 0
      entries.each do |relative|
        next if relative.split("/").include?("__pycache__")

        input = source.join(relative)
        raise ArgumentError, "Use an installed add-on folder without symbolic links." if input.symlink?
        next if input.directory?

        unless input.file? && (bytes += input.size) <= MAX_ADDON_BYTES
          raise ArgumentError, "The installed add-on does not match a verified Lightek Studio Blender release."
        end

        output = destination.join(relative)
        FileUtils.mkdir_p(output.dirname)
        FileUtils.cp(input, output)
        digest.update("#{relative}\0#{Digest::SHA256.file(output).hexdigest}\n")
      end
      unless INSTALLED_ADDON_SHA256.include?(digest.hexdigest)
        raise ArgumentError, "The installed add-on does not match a verified Lightek Studio Blender release."
      end

      destination
    end

    def self.configured_file(key, extension)
      path = Pathname.new(ENV.fetch(key, ""))
      unless path.absolute? && path.extname.downcase == extension && path.file? && path.readable?
        raise ArgumentError, "Set #{key} to the absolute path of the local #{extension} file."
      end

      path.realpath
    end

    def self.revision(path)
      info = path.stat
      Digest::SHA256.hexdigest([ path.to_s, info.size, info.mtime.to_r, info.ino ].join("\0"))
    end

    private_class_method :addon_path, :stage_installed_addon!, :source_path, :configured_file, :revision
  end
end
