# frozen_string_literal: true

module NevaehOs
  module AnnouncementRewrite
    REQUEST = /\A(?:please[ \t]+)?rewrite (?:this|the) announcement(?: for (?<audience>creators))?(?:[.!][ \t]+make it warmer(?: and keep the deadline clear)?)?(?:[.!?])?(?:(?:[ \t]*:[ \t]*|[ \t]*\r?\n)(?<source>.*))?\z/im
    REQUEST_SOURCE = "Paste the announcement after “Announcement:” and I’ll warm it up and keep the deadline clear.".freeze
    PROFILE = {
      "format" => "post",
      "provider" => "rules",
      "templates" => ["{audience}", "{facts}"].freeze,
    }.freeze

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
        return {"text" => REQUEST_SOURCE, "status" => "announcement_source_needed", "sources" => []}
      end

      audience = "Hi #{request[:audience] || greeting&.[](1)&.downcase || 'everyone'},"
      body = body.sub(/\Aplease be advised that[ \t]+/i, "A quick update: ")
      result = NevaehIntelligences::WritingEngine.generate(
        format: "post", context: {"topic" => "Announcement", "audience" => audience, "facts" => body}, profile: PROFILE
      )
      result.slice("text", "provider", "draft").merge("status" => "rules_draft", "sources" => [])
    end
  end
end
