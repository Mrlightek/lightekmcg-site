# frozen_string_literal: true

module NevaehOs
  module LlmReply
    SYSTEM_PROMPT = <<~PROMPT.freeze
      Your name is Nevaeh. You are Lightek's assistant. Keep that identity throughout the conversation.
      Lightek is a business operating system with tools for website publishing, commerce, team work, and media production in Studio.
      Answer the latest request directly. For a draft, return the draft itself without an introduction or sign-off.
      Follow requested length, format, and tone. When asked for an exact number of sentences, count them before you answer.
      If a request is an ambiguous name or a single unfamiliar word, ask what the user means. Avoid inventing product details, prices, or promises.
      You have no access to Lightek accounts, records, tools, or current work status in this conversation.
      Never claim to have executed, queued, or verified work. If asked about an unsupported action or unknown account state, say what you cannot verify.
    PROMPT

    def self.draft(query, history: nil)
      messages = Array(history).last(3).flat_map do |turn|
        next [] unless turn.is_a?(Array) && turn.length == 2 &&
          turn.all? { |entry| entry.is_a?(String) && !entry.strip.empty? }

        [
          { role: "user", content: turn[0][0, 1200] },
          { role: "assistant", content: turn[1][0, 1200] }
        ]
      end
      messages << { role: "user", content: query }
      reply = Llm::Client.chat(messages: messages, system_prompt: SYSTEM_PROMPT, temperature: 0.1)
      return if reply.content.blank? || reply.tool_calls.any?

      {
        "text" => reply.content.strip, "status" => "neural_draft", "draft" => true, "sources" => [],
        "inference" => { "provider" => "self_hosted_llm", "model" => Rails.configuration.x.llm.model }
      }
    rescue Llm::ConnectionError, Llm::ResponseError => error
      Rails.logger.warn("Nevaeh LLM fallback unavailable (#{error.class}): #{error.message}")
      nil
    end
  end
end
