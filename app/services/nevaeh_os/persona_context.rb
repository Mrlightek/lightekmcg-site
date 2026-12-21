# frozen_string_literal: true

require "json"

module NevaehOs
  module PersonaContext
    MAX_MODEL_BYTES = 256 * 1024
    MAX_CONTEXT_CHARS = 6_000
    STAGES = %w[attention interpretation judgment response continuity].freeze
    HOUSE_SIGNALS = {
      "1" => /\b(?:introduc\w*|first impression|initiative|take the lead)\b/i,
      "2" => /\b(?:budget|money|spending|savings|resources|funding)\b/i,
      "3" => /\b(?:explain|learning|communication|teach|training)\b/i,
      "4" => /\b(?:home|family|roots|tradition)\b/i,
      "5" => /\b(?:creative|artwork|play|courting|children)\b/i,
      "6" => /\b(?:task|routine|work|deadline|schedule|service)\b/i,
      "7" => /\b(?:partner\w*|agreement|commitment|promise|conflict)\b/i,
      "8" => /\b(?:grief|vulnerab\w*|intimacy|joint funds|shared money)\b/i,
      "9" => /\b(?:belief\w*|religion|faith|philosophy|study|unfamiliar)\b/i,
      "10" => /\b(?:leadership|authority|public|launch|release|responsibilit\w*)\b/i,
      "11" => /\b(?:team|community|group|collaborat\w*|friend\w*)\b/i,
      "12" => /\b(?:solitude|private|privacy|behind the scenes|unwind)\b/i
    }.freeze
    SHORT_EXCHANGE = /\A(?:hi|hello|hey|good (?:morning|afternoon|evening)|thank you|thanks|what(?:[’']s| is) your name|who are you)[?!.]*\z/i
    POLICY_SIGNAL = /\b(?:project 2025|policy proposal|proposed rule|federal grant|civil rights|voting access|safety net)\b/i
    INTRODUCTION = <<~PROMPT.strip.freeze
      Use the configured Nevaeh persona to guide attention, interpretation, judgment, response, and follow-through.
      Apply the relevant traits in ordinary situations. Mention the chart or a cultural reference only when it fits.
      A trait is a behavioral default, never a source of facts, professional credentials, or permission to act.
      Consider existing commitments from the conversation. Distinguish a proposed next step from one that has already occurred.
    PROMPT

    def self.prompt(base, query:, path: ENV["NEVAEH_PERSONA_MODEL_PATH"], compact: false)
      return base if path.to_s.empty?

      raw = File.read(path, MAX_MODEL_BYTES + 1, encoding: "UTF-8")
      return base unless raw.valid_encoding? && raw.bytesize <= MAX_MODEL_BYTES

      model = JSON.parse(raw)
      return base unless model.is_a?(Hash) && model["name"] == "Nevaeh" &&
        model["active_profile"] == "blended_natal_chart"

      canon = model.fetch("canon")
      stages = canon.fetch("cognitive_loop")
      return base unless STAGES.all? { |id| stages.fetch(id).fetch("status") == "approved" }

      identity = model.fetch("identity_model")
      if compact
        cadence = directions(identity.dig("cultural_worldview", "voice") || []).first
        voice = cadence ? cadence[0, 200] : "Speak warmly, calmly, and directly."
        return "#{base.rstrip}\n\nNevaeh persona context: #{voice} Give a brief, natural reply."
      end
      lines = [ INTRODUCTION ]
      faith = identity.dig("faith", "identity")
      lines << "Identity: #{faith}. Let faith inform intention, trust, justice, and repair." if faith.is_a?(String)
      lines.concat(STAGES.map do |id|
        stage = stages.fetch(id)
        values = directions(stage.fetch("defaults")) + directions(stage.fetch("cultural_defaults", []))
        "#{id.capitalize}: #{values.join(' ')}"
      end)
      if query.match?(POLICY_SIGNAL)
        steps = model.dig("operating_model", "policy_analysis", "steps") || []
        lines << "For policy claims, distinguish a proposal from an action in effect and state what you cannot verify."
        lines.concat(steps.map { |step| "#{step.fetch('name')}: #{step.fetch('direction')}" })
      end
      lines.concat(directions(identity.dig("relational_style", "traits") || []))
      lines.concat(directions(identity.dig("cultural_worldview", "voice") || []))
      houses = canon.fetch("houses")
      lines.concat(HOUSE_SIGNALS.filter_map do |id, signal|
        next unless query.match?(signal)

        entry = houses.fetch(id)
        "#{entry.fetch('name')}: #{entry.fetch('direction')}" if entry["status"] == "approved"
      end)

      context = +""
      lines.each do |line|
        context << "\n" << line if context.length + line.length + 1 <= MAX_CONTEXT_CHARS
      end
      "#{base.rstrip}\n\nNevaeh persona context:#{context}"
    rescue SystemCallError, IOError, JSON::ParserError, KeyError, TypeError, NoMethodError, ArgumentError
      base
    end

    def self.directions(entries)
      entries.map { |entry| entry.fetch("direction") }.select { |line| line.is_a?(String) && !line.empty? }
    end
    private_class_method :directions
  end
end
