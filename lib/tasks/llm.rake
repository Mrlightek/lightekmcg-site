# frozen_string_literal: true

namespace :llm do
  desc "Verify the configured LLM with a short completion"
  task ping: :environment do
    result = Llm::Client.chat(messages: [ { role: "user", content: "Reply with only the word READY." } ])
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
      [ result.fetch("text"), passed ]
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
        "Make the second sentence mention Studio and keep the first sentence unchanged.", [ [ prompt, original ] ]) do |text|
        before, after = text.split(/(?<=[.!?])\s+/, 2)
        before == first && after && after.match?(/\bStudio\b/i) && !after.match?(/\A["“'‘]/)
      end
    else
      puts "SKIP  Targeted Studio revision requires a valid welcome draft."
    end

    abort "#{failures} model check(s) failed." if failures.positive?
  end

  desc "Compare the configured model on documented Studio workflows"
  task studio_check: :environment do
    questions = [
      {
        question: "How do I use Rhubarb lip sync on a recording in Studio? Include the control names in order.",
        path: "docs/studio/character-lip-sync.md",
        ordered: [ /direct this take/i, /analyze recording for lip sync/i, /timed mouth shapes/i ]
      },
      {
        question: "In Studio parallax, which setting controls drawing order and which sets how far a layer moves with the camera?",
        path: "docs/studio/ai-studio.md",
        required: [
          /(?:z[- ]index[^.!?\n]{0,30}(?:controls|sets|determines)\s+(?:the\s+)?(?:drawing|stacking|layer)\s+order|(?:drawing|stacking|layer)\s+order[^.!?\n]{0,30}\bis\s+z[- ]index)/i,
          /(?:\bdepth\b[^.!?\n]{0,35}(?:controls|sets|determines|affects)\s+(?:the\s+)?(?:camera displacement|how far (?:a |the )?layers? move)|(?:camera displacement|how far (?:a |the )?layers? move)[^.!?\n]{0,30}\bis\s+depth)/i
        ],
        forbidden: [ /\bcamera angle\b/i, /\b(?:away from|closer to) (?:the )?(?:viewer|camera)\b/i ]
      },
      {
        question: "How do I import footage and insert a clip into the Studio timeline? Include the names of the production and insertion controls.",
        path: "docs/studio/media-workbench.md",
        ordered: [ /new production/i, /media pool/i, /insert selected clip/i ]
      }
    ]

    puts "Model #{Rails.configuration.x.llm.model}"
    failures = questions.count do |test|
      question = test.fetch(:question)
      documented = NevaehOs::StudioGuidance.answer(question)
      source = documented&.fetch("sources")&.first
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      result = NevaehOs::LlmReply.grounded(question, source: source) if source
      elapsed = Process.clock_gettime(Process::CLOCK_MONOTONIC) - started
      text = result&.fetch("text").to_s
      positions = test.fetch(:ordered, []).map { |pattern| text.index(pattern) }
      passed = result&.dig("inference", "provider") == "self_hosted_llm" &&
        source&.fetch(:path) == test.fetch(:path) &&
        positions.none?(&:nil?) && positions == positions.sort &&
        test.fetch(:required, []).all? { |pattern| text.match?(pattern) } &&
        test.fetch(:forbidden, []).none? { |pattern| text.match?(pattern) }

      puts format("%s  %.2fs  %s", passed ? "PASS" : "FAIL", elapsed, test.fetch(:question))
      puts "Source #{source.fetch(:path)} · #{source.fetch(:sha256)[0, 12]}" if source
      puts text unless text.empty?
      puts
      !passed
    end

    abort "#{failures} Studio workflow check(s) failed." if failures.positive?
  end
end
