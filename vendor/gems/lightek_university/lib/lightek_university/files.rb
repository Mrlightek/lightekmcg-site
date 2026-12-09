# frozen_string_literal: true

require "fileutils"

module LightekUniversity
  module Files
    LIMIT = 64 * 1024 * 1024
    RELATIVE = /\A(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\z/

    module_function

    def read(root, relative, limit: LIMIT)
      raise ValidationError, "Invalid relative path" unless RELATIVE.match?(relative)

      parts = relative.split("/")
      filename = root
      parts[0...-1].each do |part|
        filename = File.join(filename, part)
        raise ValidationError, "Expected real directory" unless File.lstat(filename).directory?
      end

      filename = File.join(filename, parts.last)
      raise ValidationError, "Expected regular file" unless File.lstat(filename).file?

      File.open(filename, File::RDONLY | File::NOFOLLOW | File::NONBLOCK) do |file|
        info = file.stat
        unless info.file? && info.nlink == 1 && info.size <= limit
          raise ValidationError, "Invalid file or file size"
        end

        file.binmode
        bytes = file.read(info.size + 1) || "".b
        raise ValidationError, "File size changed during read" unless bytes.bytesize == info.size

        bytes
      end
    end

    def write(root, relative, bytes, durable: false)
      raise ValidationError, "Invalid relative path" unless RELATIVE.match?(relative)

      filename = File.join(root, relative)
      FileUtils.mkdir_p(File.dirname(filename), mode: 0o700)
      File.open(filename, File::WRONLY | File::CREAT | File::EXCL, 0o600) do |file|
        file.binmode
        file.write(bytes)
        file.fsync if durable
      end
    end

    def sync_directory(directory)
      File.open(directory, "r", &:fsync)
    end
  end
end
