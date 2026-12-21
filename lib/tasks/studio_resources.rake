# frozen_string_literal: true

require "pathname"

namespace :studio do
  desc "Import verified CPU stills from a local JSON/NDJSON export (MANIFEST=... USER_ID=... [SITE_ID=...])"
  task import_stills: :environment do
    manifest = Pathname(ENV.fetch("MANIFEST")).realpath
    library = manifest.dirname.parent
    entries = if manifest.extname == ".json"
      JSON.parse(manifest.read).fetch("assets")
    else
      File.foreach(manifest).filter_map { |line| JSON.parse(line) if line.present? }
    end
    user_id = Integer(ENV.fetch("USER_ID"))
    site_id = Integer(ENV["SITE_ID"]) if ENV["SITE_ID"].present?
    entries.each do |record|
      base = record.fetch("base_dir")
      raise ArgumentError, "Invalid still directory" unless base.match?(Studio::Library::Resources::FILENAME)

      directory = library.join(base)
      raise ArgumentError, "Asset directory leaves the exported library" if directory.symlink? || directory.realpath.parent != library

      files = Studio::Library::Resources.file_entries(record).to_h do |entry|
        name = entry.fetch("path")
        path = directory.join(name)
        if path.symlink? || !path.file? || path.size > 12.megabytes
          raise ArgumentError, "Unavailable or oversized asset file #{name}"
        end

        [ name, Base64.strict_encode64(path.binread) ]
      end
      result = Studio::Workers::Workspace.perform("library_resources",
        user_id: user_id, site_id: site_id, action: "import_still", manifest: record.except("base_dir"), files: files)
      puts "Imported #{result.fetch('uuid')} as StudioAsset #{result.fetch('id')}"
    end
  end
end
