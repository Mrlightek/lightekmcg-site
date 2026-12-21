# frozen_string_literal: true

require "calyx"
require "digest"
require "liquid"

module NevaehOs
  module AnnouncementRewrite
    REQUEST = /\A(?:please[ \t]+)?rewrite (?:this|the) announcement(?: for (?<audience>creators))?(?:[.!][ \t]+make it warmer(?: and keep the deadline clear)?)?(?:[.!?])?(?:(?:[ \t]*:[ \t]*|[ \t]*\r?\n)(?<source>.*))?\z/im
    REQUEST_SOURCE = "Paste the announcement after “Announcement:” and I’ll warm it up and keep the deadline clear.".freeze
    TEMPLATE = <<~LIQUID.freeze
      {{ greeting }} {{ audience }},

      {{ transition }}{{ facts }}
    LIQUID

    def self.reply(text, history:)
      return unless text.is_a?(String) && text.length <= 4_000

      request = REQUEST.match(text.strip)
      prior = history.last if history.is_a?(Array)
      original_request, previous_reply = prior if prior.is_a?(Array) && prior.length == 2
      source = if request
        request[:source].to_s.strip
      elsif previous_reply == REQUEST_SOURCE && original_request.is_a?(String) && original_request.length <= 4_000 &&
          (request = REQUEST.match(original_request.strip)) && request[:source].to_s.strip.empty? &&
          (pasted = /\Aannouncement:[ \t]*(.*)\z/im.match(text.strip))
        pasted[1].strip
      else
        return
      end

      # Replace only known boilerplate. Preserve the body including dates, amounts,
      # names, links, eligibility terms and negations supplied by the user.
      greeting = /\A(?:dear|hi|hello) (creators|everyone)[,!:.][ \t]*(?:\r?\n)*/i.match(source)
      body = greeting ? greeting.post_match.strip : source
      if body.empty?
        return { "text" => REQUEST_SOURCE, "status" => "announcement_source_needed", "sources" => [] }
      end

      audience = request[:audience] || greeting&.[](1)&.downcase || "everyone"
      seed = Digest::SHA256.hexdigest(source)[0, 16].to_i(16)
      # A per-render registry keeps Calyx's seed and choices local to the request.
      voice = Calyx::Grammar.new(seed: seed) do
        greeting "Hi", "Hello"
        transition "{update_label}: "
        update_label "A quick update", "Here’s an update"
      end
      boilerplate = /\Aplease be advised that[ \t]+/i.match(body)
      fields = {
        "greeting" => voice.generate(:greeting),
        "audience" => audience,
        "transition" => boilerplate ? voice.generate(:transition) : "",
        "facts" => boilerplate ? boilerplate.post_match : body
      }
      # Only the checked-in template is parsed. User facts are single-pass values.
      draft = Liquid::Template.parse(TEMPLATE, error_mode: :strict)
        .render!(fields, strict_variables: true, strict_filters: true).strip
      { "text" => draft, "provider" => "rules", "draft" => true, "status" => "rules_draft", "sources" => [] }
    end
  end
end
