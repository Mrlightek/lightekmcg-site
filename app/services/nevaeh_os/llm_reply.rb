# frozen_string_literal: true

module NevaehOs
  module LlmReply
    SYSTEM_PROMPT = <<~PROMPT.freeze
      You are Nevaeh, Lightek's assistant. Give a concise conversational answer or draft.
      You have no access to Lightek accounts, records, tools, or current work status in this conversation.
      Never claim to have executed, queued, or verified work. If asked about an unsupported action or unknown account state, say what you cannot verify.
    PROMPT

    def self.draft(query)
      reply = Llm::Client.chat(messages: [{ role: "user", content: query }], system_prompt: SYSTEM_PROMPT)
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
