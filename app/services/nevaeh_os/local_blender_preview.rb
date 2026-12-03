# frozen_string_literal: true

require "digest"
require "fileutils"
require "pathname"

module NevaehOs
  class LocalBlenderPreview
    KIND = "local_blender_preview"
    ADDON_SHA256 = "f7761198904fa2551390b9ca698daaed5784c571ff24b6534c55ab6fa13f1f1a"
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
      archive_path
      { "kind" => KIND, "source_name" => source.basename.to_s, "source_revision" => revision(source) }
    end

    def self.run!(action)
      authorize!(action.user)
      source = source_path
      expected = action.command.fetch("source_revision")
      raise ArgumentError, "The saved Blender scene changed. Submit a new preview." unless revision(source) == expected

      Studio::MediaProcess.temporary_directory("lightek-addon-preview-") do |directory|
        work = Pathname.new(directory)
        copy = work.join("input.blend")
        archive = work.join("addon.zip")
        FileUtils.cp(source, copy)
        FileUtils.cp(archive_path, archive)
        raise ArgumentError, "The saved Blender scene changed. Submit a new preview." unless revision(source) == expected
        unless Digest::SHA256.file(archive).hexdigest == ADDON_SHA256
          raise ArgumentError, "Select the verified Lightek Studio Blender 3.2.0 ZIP."
        end

        blender = ENV["BLENDER_BIN"].presence || "blender"
        script = Rails.root.join("blender/desktop_addon_preview.py")
        Studio::MediaProcess.run!([
          "/usr/bin/env", "-i", "PATH=#{ENV.fetch('PATH', '/usr/bin:/bin')}", "HOME=#{work}",
          blender, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
          "--python", script.to_s, "--", archive.to_s, copy.to_s, work.to_s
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

        { "text" => "Blender preview ready for #{action.command.fetch('source_name')}." }
      end
    rescue Timeout::Error
      raise ArgumentError, "Blender did not finish the preview within two minutes."
    rescue RuntimeError, SystemCallError => error
      Rails.logger.warn("Local Blender preview failed: #{error.class}")
      raise ArgumentError, "Blender could not render the preview. Check BLENDER_BIN and use a saved scene with a camera and packed resources."
    end

    def self.source_path
      path = configured_file("LIGHTEK_BLENDER_PREVIEW_SOURCE", ".blend")
      unless path.size.between?(1, MAX_SOURCE_BYTES)
        raise ArgumentError, "Use a saved Blender scene no larger than 512 MB."
      end

      path
    end

    def self.archive_path
      path = configured_file("LIGHTEK_BLENDER_ADDON_ZIP", ".zip")
      unless path.size.between?(1, 5 * 1024 * 1024)
        raise ArgumentError, "Select the verified Lightek Studio Blender 3.2.0 ZIP."
      end

      path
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
      Digest::SHA256.hexdigest([path.to_s, info.size, info.mtime.to_r, info.ino].join("\0"))
    end

    private_class_method :archive_path, :source_path, :configured_file, :revision
  end
end
