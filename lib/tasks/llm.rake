# frozen_string_literal: true

namespace :llm do
  desc "Verify the configured LLM with a short completion"
  task ping: :environment do
    result = Llm::Client.chat(messages: [{ role: "user", content: "Reply with only the word READY." }])
    abort "LLM ping failed. The model returned no text." if result.content.blank?

    puts "#{Rails.configuration.x.llm.model} replied: #{result.content.strip[0, 200]}"
  rescue Llm::ConnectionError, Llm::ResponseError => error
    abort "LLM ping failed. #{error.message}"
  end
end
