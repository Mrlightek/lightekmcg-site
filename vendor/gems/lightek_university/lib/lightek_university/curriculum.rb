# frozen_string_literal: true

module LightekUniversity
  class Curriculum
    STAGES = {
      1 => "Provision & Prototype", 2 => "Critique & Telemetry",
      3 => "Shipped Artifact", 4 => "Network / Creator Showcase"
    }.freeze

    def self.default
      @default ||= new(File.join(ROOT, "curriculum"))
    end

    attr_reader :digest

    def initialize(root)
      @root = root
      bytes = Files.read(root, "index.json", limit: 1024 * 1024)
      @index = Canonical.parse(bytes).fetch("tracks")
      @digest = Canonical.sha256(bytes)
      @by_id = @index.values.flatten.to_h { |spec| [spec.fetch("lab_id"), spec] }
    end

    def catalog
      Canonical.parse(Canonical.json(@index))
    end

    def fetch(lab_id)
      specification = @by_id.fetch(lab_id) { raise ValidationError, "Unknown curriculum lab #{lab_id}" }
      Manifest.new(File.join(@root, specification.fetch("manifest")), root: @root).tap do |lab|
        unless lab.digest == specification.fetch("manifest_sha256") && lab.data.fetch("lab_id") == lab_id
          raise ValidationError, "Curriculum manifest digest or ID mismatch"
        end
      end
    end

    def requirements(track)
      @index.fetch(track) { raise ValidationError, "Unknown track #{track}" }.map do |spec|
        spec.slice("stage", "lab_id", "lab_version", "manifest_sha256")
      end
    end
  end
end
