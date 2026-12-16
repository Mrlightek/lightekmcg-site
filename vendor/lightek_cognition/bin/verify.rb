# frozen_string_literal: true

require "json"
require "digest"
require "rbconfig"

root = File.expand_path("..", __dir__)
manifest = JSON.parse(File.read(File.join(root, "source_manifest.json")))
manifest.each_value do |archive|
  archive.fetch("files").each do |file|
    path = File.join(root, file.fetch("path"))
    abort "Source digest mismatch: #{path}" unless Digest::SHA256.file(path).hexdigest == file.fetch("sha256")
  end
end

tests = Dir.glob(File.join(root, "modules", "*", "test", "test_*.rb")).sort
abort "Expected seven supplied suites" unless tests.size == 7
tests << File.join(root, "test", "brain_test.rb")
tests.each do |path|
  puts "Verifying #{path}"
  abort "Failed #{path}" unless system(RbConfig.ruby, path)
end
