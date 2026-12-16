# frozen_string_literal: true

module LightekUniversity
  module Storage
    class FileStore
      def initialize(root)
        @root = File.expand_path(root)
        FileUtils.mkdir_p(File.join(@root, "evidence"), mode: 0o700)
      end

      def persist_evidence(digest:, files:)
        unless /\A[a-f0-9]{64}\z/.match?(digest) && Canonical.sha256(files.fetch("telemetry.json")) == digest
          raise ValidationError, "Evidence digest mismatch"
        end

        parent = File.join(@root, "evidence")
        target = File.join(parent, digest)
        Dir.mktmpdir(".pending-", parent) do |temporary|
          staging = File.join(temporary, "evidence")
          Dir.mkdir(staging, 0o700)
          files.each { |name, bytes| Files.write(staging, name, bytes, durable: true) }
          Dir.glob("#{staging}/**/").reverse_each { |directory| Files.sync_directory(directory) }
          Files.sync_directory(staging)
          begin
            File.rename(staging, target)
          rescue Errno::EEXIST, Errno::ENOTEMPTY
            files.each do |name, bytes|
              unless Files.read(target, name) == bytes
                raise ValidationError, "Stored evidence differs for #{name}"
              end
            end
          end
          Files.sync_directory(parent)
          Files.sync_directory(@root)
        end
        target
      end

      def read_ledger
        filename = File.join(@root, "ledger.jsonl")
        File.binread(filename)
      rescue Errno::ENOENT
        "".b
      end

      def with_ledger
        lock = File.join(@root, "ledger.lock")
        File.open(lock, File::RDWR | File::CREAT | File::NOFOLLOW, 0o600) do |file|
          file.flock(File::LOCK_EX)
          raw = read_ledger
          line, result = yield(raw)
          append(raw, line) if line
          result
        end
      end

      private

      def append(raw, line)
        Dir.mktmpdir(".ledger-", @root) do |directory|
          Files.write(directory, "ledger.jsonl", raw + line.b, durable: true)
          File.rename(File.join(directory, "ledger.jsonl"), File.join(@root, "ledger.jsonl"))
          Files.sync_directory(@root)
        end
      end
    end
  end
end
