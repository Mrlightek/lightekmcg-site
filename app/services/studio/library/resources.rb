# frozen_string_literal: true

require "base64"
require "digest"
require "active_support/core_ext/digest/uuid"
require "stringio"

module Studio
  module Library
    class Resources
      SCHEMA = "lightek.studio-resource/1"
      STILL = "lightek.still-asset/1"
      KINDS = %w[component recipe anatomy pigmentation material hairstyle wardrobe pose animation procedure outcome assembly].freeze
      SHA256 = /\A[0-9a-f]{64}\z/
      UUID = /\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/
      FILENAME = /\A[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,149}\z/
      NAMESPACE = Digest::UUID.uuid_v5(Digest::UUID::URL_NAMESPACE, "urn:lightek:chibi_cpu:still-asset")
      CATALOG_FILTER = %q(kind = 'resource' OR metadata @> '{"source_schema":"lightek.still-asset/1"}').freeze

      def initialize(access)
        @owner = access.user
        @site_id = access.site_id
        @owned = StudioAsset.where(owner: @owner, site_id: @site_id)
      end

      def call(payload, read_only: false)
        action = payload.fetch("action")
        if read_only && !%w[search get].include?(action)
          raise ArgumentError, "Only search and get are supported by Studio library lookup"
        end
        case action
        when "search" then search(payload)
        when "get" then retrieve(payload)
        when "put", "combine" then save(payload)
        when "import_still" then import_still(payload)
        else raise ArgumentError, "Unknown Studio library action"
        end
      end

      def self.file_entries(manifest)
        files = manifest["files"]
        refs = manifest["references"]
        unless files.is_a?(Hash) && refs.is_a?(Array) && refs.all? { |entry| entry.is_a?(Hash) && entry["origin"].is_a?(Hash) }
          raise ArgumentError, "Invalid still files or references"
        end
        originals = refs.filter_map do |entry|
          { "path" => entry["source_stored"], "sha256" => entry.dig("origin", "source_sha256") } if entry["source_stored"]
        end
        entries = files.values + refs + originals
        unless (1..16).cover?(entries.size) && entries.all? { |entry| entry.is_a?(Hash) &&
          entry["path"].is_a?(String) && FILENAME.match?(entry["path"]) && SHA256.match?(entry["sha256"].to_s) } &&
          entries.pluck("path").uniq.size == entries.size
          raise ArgumentError, "Invalid still file entries"
        end
        entries
      end

      private

      def catalog = @owned.where(CATALOG_FILTER)

      def search(payload)
        query, kind = payload.fetch("query", ""), payload["kind"]
        unless query.is_a?(String) && query.length <= 200 && (kind.nil? || (KINDS + [ "still" ]).include?(kind))
          raise ArgumentError, "Invalid Studio library search"
        end
        scope = catalog
        if kind
          clause = kind == "still" ? { "source_schema" => STILL } : { "resource_kind" => kind }
          scope = scope.where("metadata @> ?", clause.to_json)
        end
        if query.strip.present?
          term = "%#{StudioAsset.sanitize_sql_like(query.strip)}%"
          scope = scope.where("name ILIKE :term OR metadata::text ILIKE :term", term: term)
        end
        { "items" => scope.order(:name, :id).limit(50).map { |asset| describe(asset, detail: false) } }
      end

      def lookup(id)
        if id.to_s.match?(/\A[1-9]\d{0,17}\z/)
          catalog.find(id)
        elsif id.is_a?(String) && UUID.match?(id)
          catalog.find_by!("metadata @> ?", { "uuid" => id }.to_json)
        elsif id.is_a?(String) && SHA256.match?(id)
          catalog.find_by!("metadata @> ?", { "request_hashes" => [ id ] }.to_json)
        else
          raise ArgumentError, "Choose an asset ID, UUID or request digest"
        end
      end

      def retrieve(payload)
        id = payload.fetch("id")
        asset = lookup(id)
        result = describe(asset)
        if asset.kind == "image"
          result["manifest"] = asset.metadata.dig("chibi_runs", id) || result["manifest"]
          if payload["include_image"] == true
            raise ArgumentError, "Still unavailable or too large" unless asset.file.attached? && asset.file.byte_size <= 12.megabytes

            png = asset.file.download
            unless Digest::SHA256.hexdigest(png) == result.dig("manifest", "files", "final", "sha256")
              raise ArgumentError, "Stored still checksum mismatch"
            end
            result["png_base64"] = Base64.strict_encode64(png)
          end
        end
        result
      end

      def describe(asset, detail: true)
        meta = asset.metadata
        base = { "id" => asset.id, "name" => asset.name, "kind" => meta.fetch("resource_kind", "still") }
        if asset.kind == "resource"
          base.merge("schema" => SCHEMA, "revision" => meta.fetch("revision")).tap do |row|
            row["data"] = meta.fetch("resource") if detail
          end
        else
          base.merge("uuid" => meta["uuid"], "request_hashes" => meta["request_hashes"]).tap do |row|
            row["manifest"] = meta["chibi_manifest"] if detail
          end
        end
      end

      def save(payload)
        name, kind, data = payload.values_at("name", "kind", "data")
        unless name.is_a?(String) && (1..160).cover?(name.strip.size)
          raise ArgumentError, "Enter a resource name up to 160 characters"
        end
        @owner.with_lock do
          if payload["action"] == "combine"
            slots = payload["parts"]
            unless !payload.key?("id") && slots.is_a?(Hash) && (1..50).cover?(slots.size) &&
              slots.keys.all? { |slot| slot.match?(/\A[a-z][a-z0-9_-]{0,39}\z/) }
              raise ArgumentError, "Choose 1 to 50 named resource slots"
            end

            kind = "assembly"
            data = { "parts" => slots.transform_values { |id| describe(lookup(id)) } }
          end
          validate_resource!(kind, data)
          asset = if payload.key?("id")
            @owned.where(kind: "resource").find(payload["id"])
          else
            @owned.new(kind: "resource", request_key: SecureRandom.uuid)
          end
          previous = asset.metadata
          if asset.persisted? && (payload["revision"] != previous["revision"] || kind != previous["resource_kind"])
            raise ArgumentError, "Resource changed. Reload it before saving."
          end

          asset.update!(name: name.strip, status: "ready", metadata: {
            "source_schema" => SCHEMA, "resource_kind" => kind, "resource" => data, "revision" => previous.fetch("revision", 0) + 1
          })
          describe(asset)
        end
      end

      def validate_resource!(kind, data)
        unless KINDS.include?(kind) && data.is_a?(Hash) && data.to_json.bytesize <= 2.megabytes
          raise ArgumentError, "Choose a Studio resource kind and object payload"
        end
        if kind == "procedure" && !%w[steps evidence].all? { |key| data[key].is_a?(Array) && data[key].any? }
          raise ArgumentError, "A reusable procedure needs steps and validation evidence"
        end
        if kind == "outcome" && (!%w[success failure].include?(data["status"]) ||
          !data["approach"].is_a?(String) || data["approach"].blank?)
          raise ArgumentError, "An outcome needs an approach and success or failure status"
        end
      end

      def import_still(payload)
        manifest, uploaded = payload.values_at("manifest", "files")
        final = validate_manifest!(manifest, uploaded)
        files = self.class.file_entries(manifest).to_h do |entry|
          path = entry.fetch("path")
          raw = uploaded[path]
          raise ArgumentError, "Missing or oversized still file #{path}" unless raw.is_a?(String) && raw.bytesize <= 16.megabytes

          bytes = Base64.strict_decode64(raw)
          unless Digest::SHA256.hexdigest(bytes) == entry["sha256"] && (!entry.key?("bytes") || bytes.bytesize == entry["bytes"])
            raise ArgumentError, "Still file checksum mismatch: #{path}"
          end

          [ path, bytes ]
        end
        png = files.delete(final["path"])
        unless png.start_with?("\x89PNG\r\n\x1a\n".b) && png.byteslice(12, 4) == "IHDR" &&
          png.byteslice(16, 8)&.unpack("NN") == final.values_at("width", "height")
          raise ArgumentError, "The primary file must be a PNG with the manifest dimensions"
        end

        request = manifest["request_hash"]
        @owner.with_lock do
          key = "chibi-#{@site_id}-#{manifest['uuid']}"
          asset = @owned.find_or_initialize_by(request_key: key)
          hashes = asset.metadata.fetch("request_hashes", [])
          if asset.new_record?
            name = manifest.dig("studio", "suggested_name").to_s.strip.first(160).presence || "Chibi still"
            asset.assign_attributes(name: name, kind: "image", status: "ready",
              metadata: { "source_schema" => STILL, "uuid" => manifest["uuid"], "chibi_manifest" => manifest,
                          "width" => final["width"], "height" => final["height"], "request_hashes" => [ request ] })
            asset.file.attach(io: StringIO.new(png), filename: final["path"], content_type: "image/png", identify: false)
            asset.proxy.attach(asset.file.blob)
            asset.thumbnail.attach(asset.file.blob)
            attach_sidecars(asset, files)
            asset.save!
          elsif !hashes.include?(request)
            attach_sidecars(asset, files, prefix: "#{request}-")
            asset.update!(metadata: asset.metadata.merge("request_hashes" => hashes + [ request ],
              "chibi_runs" => asset.metadata.fetch("chibi_runs", {}).merge(request => manifest)))
          end
          describe(asset)
        end
      end

      def attach_sidecars(asset, files, prefix: "")
        return if files.empty?

        asset.pipeline_sidecars.attach(files.map do |name, bytes|
          { io: StringIO.new(bytes), filename: "#{prefix}#{name}", content_type: "application/octet-stream", identify: false }
        end)
      end

      def validate_manifest!(manifest, uploaded)
        objects = %w[generator files prompt parameters execution machine studio]
        unless manifest.is_a?(Hash) && manifest["schema"] == STILL && manifest.to_json.bytesize <= 2.megabytes &&
          SHA256.match?(manifest["request_hash"].to_s) && uploaded.is_a?(Hash) && uploaded.size <= 16 &&
          uploaded.values.all? { |value| value.is_a?(String) } && uploaded.values.sum(&:bytesize) <= 32.megabytes &&
          objects.all? { |key| manifest[key].is_a?(Hash) } && manifest.dig("generator", "tool") == "chibi_cpu" &&
          manifest.dig("execution", "returncode") == 0 && manifest["models"].is_a?(Array) && manifest["models"].any?
          raise ArgumentError, "Invalid chibi still manifest"
        end
        final = manifest["files"]["final"]
        unless final.is_a?(Hash) && final["path"].to_s.end_with?(".png") &&
          final.values_at("width", "height").all? { |value| value.is_a?(Integer) && (1..8192).cover?(value) } &&
          manifest["uuid"] == Digest::UUID.uuid_v5(NAMESPACE, "sha256:#{final['sha256']}")
          raise ArgumentError, "Invalid still content identity or dimensions"
        end

        final
      end
    end
  end
end
