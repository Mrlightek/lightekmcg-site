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

  desc "Compare the configured model on a draft and follow-up edit"
  task check: :environment do
    puts "Model #{Rails.configuration.x.llm.model}"
    failures = 0
    run = lambda do |label, prompt, history = [], &accept|
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      result = NevaehOs::LlmReply.draft(prompt, history: history)
      elapsed = Process.clock_gettime(Process::CLOCK_MONOTONIC) - started
      abort "No model reply for #{label}. Check the configured Ollama endpoint with llm:ping." unless result

      passed = result["draft"] && accept.call(result.fetch("text"))
      failures += 1 unless passed
      puts format("%s  %s  %.2fs", passed ? "PASS" : "FAIL", label, elapsed)
      puts result.fetch("text")
      puts
      [result.fetch("text"), passed]
    end

    run.call("Assistant identity", "Reply with just your name.") do |text|
      text.match?(/\ANevaeh[.!]?\z/i)
    end

    prompt = "Write exactly two sentences welcoming a new Lightek customer."
    original, usable = run.call("Two-sentence welcome", prompt) do |text|
      text.split(/(?<=[.!?])\s+/).length == 2 && text.match?(/\bLightek\b/i)
    end

    if usable
      first = original.split(/(?<=[.!?])\s+/, 2).first
      run.call("Targeted Studio revision",
        "Make the second sentence mention Studio and keep the first sentence unchanged.", [[prompt, original]]) do |text|
        before, after = text.split(/(?<=[.!?])\s+/, 2)
        before == first && after && after.match?(/\bStudio\b/i) && !after.match?(/\A["“'‘]/)
      end
    else
      puts "SKIP  Targeted Studio revision requires a valid welcome draft."
    end

    abort "#{failures} model check(s) failed." if failures.positive?
  end
end
