# frozen_string_literal: true

module NevaehOs
  module StudioGuidance
    WORKFLOWS = [
      {
        title: "Speech-driven character performances",
        path: "docs/studio/character-lip-sync.md",
        heading: "# Speech-driven character performances",
        paragraphs: 3,
        terms: /\blip[ -]sync\b|\brhubarb\b|\bmouth (?:cues|shapes)\b/i
      },
      {
        title: "Preview and export a 2D scene",
        path: "docs/studio/ai-studio.md",
        heading: "### Preview and export a 2D scene",
        paragraphs: 2,
        terms: /\b(?:parallax|2d scene)\b.*\b(?:export|deliver)\b|\b(?:export|deliver)\b.*\b(?:parallax|2d scene)\b/i
      },
      {
        title: "Preview a 2D scene",
        path: "docs/studio/ai-studio.md",
        heading: "### Preview and export a 2D scene",
        paragraphs: 1,
        terms: /\bpreview\b.*\b(?:parallax|2d scene)\b|\b(?:parallax|2d scene)\b.*\bpreview\b/i
      },
      {
        title: "Native 2D scenes and parallax",
        path: "docs/studio/ai-studio.md",
        heading: "## Native 2D scenes and parallax",
        paragraphs: 1,
        paragraph_start: "**Z-index controls drawing order.",
        terms: /\bparallax\b|\bz[ -]index\b/i
      },
      {
        title: "Save and export a Studio timeline",
        path: "docs/studio/production-suite.md",
        heading: "## Edit and finish",
        paragraphs: 1,
        paragraph_start: "**Save timeline** persists edits.",
        terms: /\b(?:export|render|deliver)\b.*\b(?:timeline|edit|clip|sequence|video)\b|\b(?:timeline|edit|clip|sequence|video)\b.*\bexport\b/i
      },
      {
        title: "Save an edit in Lightek Media Studio",
        path: "docs/studio/media-workbench.md",
        heading: "## Start an edit",
        paragraphs: 1,
        paragraph_start: "Use **Save changes** to persist the edit.",
        terms: /\b(?:save|persist)\b.*\b(?:edit|changes|timeline|production|sequence)\b/i
      },
      {
        title: "Start an edit in Lightek Media Studio",
        path: "docs/studio/media-workbench.md",
        heading: "## Start an edit",
        paragraphs: 2,
        terms: /\bstart an edit\b|\b(?:insert|add|import|place)\b.*\b(?:clip|footage|media|recording)\b.*\b(?:timeline|sequence)\b/i
      }
    ].freeze
    QUESTION = /\A(?:in (?:lightek )?(?:media )?studio(?: parallax)?[,\s]+)?(?:please\s+)?(?:how|what|where|which|can I|explain|show me how|walk me through)\b/i

    def self.answer(query, studio_context: false)
      source = source_for(query, studio_context: studio_context)
      return unless source

      { "text" => source.fetch(:excerpt), "status" => "grounded", "sources" => [ source ] }
    end

    def self.source_for(query, studio_context:)
      return unless query.strip.match?(QUESTION)
      return unless studio_context || query.match?(/\b(?:studio|rhubarb)\b/i)

      workflow = WORKFLOWS.find { |entry| query.match?(entry.fetch(:terms)) }
      return unless workflow

      excerpt(workflow)
    end

    def self.excerpt(workflow)
      doc = NevaehIntelligences::SoftwareLibrary.new.document(workflow.fetch(:path))
      return unless doc

      heading = workflow.fetch(:heading)
      lines = doc.fetch(:body).lines
      start = lines.index { |line| line.strip == heading }
      return unless start

      section = lines.drop(start + 1).take_while { |line| !line.start_with?("#") }.join.strip
      paragraphs = section.split(/\n\s*\n/)
      if (prefix = workflow[:paragraph_start])
        paragraphs = paragraphs.drop_while { |paragraph| !paragraph.start_with?(prefix) }
      end
      passage = paragraphs.first(workflow.fetch(:paragraphs)).join("\n\n")
      return if passage.empty? || passage.length > 3200

      { title: workflow.fetch(:title), path: doc.fetch(:path), sha256: doc.fetch(:sha256), excerpt: passage }
    end
    private_class_method :source_for, :excerpt
  end
end
