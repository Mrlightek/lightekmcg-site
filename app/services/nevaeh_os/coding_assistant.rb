# frozen_string_literal: true

require_relative "../ai_coder/engineering"

module NevaehOs
  module CodingAssistant
    class Rejected < ArgumentError; end

    MAX_PROMPT = 12_000
    MAX_HISTORY = 32_000

    module_function

    def call(prompt:, history: nil, client: nil, rules: nil, &on_update)
      unless prompt.is_a?(String) && prompt.length <= MAX_PROMPT && !prompt.strip.empty? && !prompt.include?("\0")
        raise ArgumentError, "Enter a coding prompt of 1–#{MAX_PROMPT} characters."
      end

      client ||= AiCoder::LocalStreamService.new
      rules ||= AiCoder::Rules.new
      engineering = AiCoder::Engineering.new
      messages = history_messages(history) + [ { role: "user", content: prompt } ]
      2.times do |attempt|
        content = client.call(messages: messages, rules: rules.prompt, &on_update)
        content = AiCoder::LocalStreamService.qualify_fences(content, prompt: prompt)
        files, findings = inspect_reply(content, rules)
        engineering.validate(content: content, files: files, findings: findings, attempt: attempt)
        if findings.empty?
          return { "text" => content, "files" => files.map { |file| file.transform_keys(&:to_s) },
            "metadata" => { "model" => client.model, "rules_sha256" => rules.fingerprint, "revision_attempts" => attempt, "engineering" => engineering.receipt(files) } }
        end

        raise Rejected, "Coding rules rejected this reply. #{findings.first(4).join('. ')}." if attempt.positive?

        on_update&.call("Checking the coding rules and revising the draft…")
        messages += [
          { role: "assistant", content: content[0, 16_000] },
          { role: "user", content: "Correct the following lint findings and return the complete revised answer:\n#{findings.first(12).join("\n")}" }
        ]
      end
    end

    def inspect_reply(content, rules)
      return [ [], [ "Remove null characters from the reply" ] ] if content.include?("\0")
      files = AiCoder::LocalStreamService.extract_artifacts(content)
      [ files, rules.lint(files) ]
    rescue AiCoder::LocalStreamService::FormatError => error
      [ [], [ error.message ] ]
    end

    def history_messages(history)
      return [] unless history.is_a?(Array)

      budget = MAX_HISTORY
      messages = []
      history.last(3).reverse_each do |turn|
        next unless turn.is_a?(Array) && turn.length == 2 && turn.all?(String)
        question, answer = turn
        next if question.empty? || question.length > MAX_PROMPT || answer.empty?
        bytes = question.bytesize + answer.bytesize
        break if bytes > budget
        budget -= bytes
        messages.unshift({ role: "user", content: question }, { role: "assistant", content: answer })
      end
      messages
    end
  end
end
