# frozen_string_literal: true

require "minitest/autorun"
require_relative "../../app/services/llm/response_error"
require_relative "../../app/services/nevaeh_os/coding_assistant"

class NevaehCodingAssistantTest < Minitest::Test
  Assistant = NevaehOs::CodingAssistant
  Reply = Struct.new(:content, :tool_calls)

  def model(answer, chunks: [], tools: [], &inspect_request)
    Object.new.tap do |client|
      client.define_singleton_method(:chat) do |**options, &stream|
        inspect_request&.call(options)
        chunks.each { |chunk| stream&.call(chunk) }
        Reply.new(answer, tools)
      end
    end
  end

  def test_streams_explanation_as_text_and_validates_final_code_artifact
    answer = JSON.generate(text: "Use a <main> element.", files: [{ name: "index.html", content: "<main>Hi</main>" }])
    chunks = ['{"text":"Use a ', '{"text":"Use a <main> element.", "files":[', answer]
    live = []
    client = model(answer, chunks: chunks) do |request|
      assert_equal ["user", "assistant", "user"], request.fetch(:messages).map { |row| row.fetch(:role) }
      assert_equal 5_000, request.fetch(:max_tokens)
      assert request.fetch(:json_mode)
      refute request.key?(:tools)
    end

    result = Assistant.call(prompt: "Write a page", history: [["What is HTML?", "Markup."]], client: client) do |text|
      live << text
    end

    assert_equal ["Use a ", "Use a <main> element."], live
    assert_equal [{ "name" => "index.html", "language" => "HTML", "content" => "<main>Hi</main>" }], result.fetch("files")
  end

  def test_partial_json_ignores_incomplete_escape_and_non_text_fields
    assert_equal "Hello ", Assistant.partial_text('{"text":"Hello \u00')
    assert_equal "Hello ©", Assistant.partial_text('{"text":"Hello \u00a9')
    assert_nil Assistant.partial_text('{"files":[{"content":"code"}],"text":"Hi')
    assert_nil Assistant.partial_text('{"text":"\ud83d')
  end

  def test_rejects_unsafe_or_ambiguous_artifacts_and_unexpected_tool_use
    ["../main.rb", "sub/main.rb", "x\n.rb"].each do |name|
      answer = JSON.generate(text: "Code.", files: [{ name: name, content: "puts 1" }])
      assert_raises(Llm::ResponseError) { Assistant.call(prompt: "Write Ruby", client: model(answer)) }
    end

    duplicate = JSON.generate(text: "Code.", files: [{ name: "main.rb", content: "" }, { name: "Main.rb", content: "" }])
    assert_raises(Llm::ResponseError) { Assistant.call(prompt: "Write Ruby", client: model(duplicate)) }
    assert_raises(Llm::ResponseError) { Assistant.call(prompt: "Write Ruby", client: model("{}", tools: [{}])) }
    assert_raises(ArgumentError) { Assistant.call(prompt: " \n", client: model("{}")) }
  end

  def test_uses_only_complete_recent_turns_within_budget
    history = [["earlier", "turn"], ["oversize", "a" * 73_000], ["latest", "code"]]
    assert_equal ["latest", "code"], Assistant.history_messages(history).map { |row| row.fetch(:content) }
  end
end
