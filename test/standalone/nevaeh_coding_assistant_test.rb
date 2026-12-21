# frozen_string_literal: true

require "minitest/autorun"
require "tmpdir"
require_relative "../../app/services/ai_coder/local_stream_service"
require_relative "../../app/services/ai_coder/syntax_checker"
require_relative "../../app/services/ai_coder/rules"
require_relative "../../app/services/nevaeh_os/coding_assistant"

class NevaehCodingAssistantTest < Minitest::Test
  Assistant = NevaehOs::CodingAssistant
  Stream = AiCoder::LocalStreamService
  Config = Struct.new(:base_url, :model, :timeout)
  Response = Struct.new(:chunks) do
    def read_body(&block) = chunks.each(&block)
  end

  def test_fences_extract_nested_paths_and_keep_source_bytes
    answer = "Intro.\n\n````Ruby:app/services/main.rb\r\nputs 1\r\n````\n\nNext."
    assert_equal [ { filename: "app/services/main.rb", language: "Ruby", code: "puts 1\r\n" } ], Stream.extract_artifacts(answer)
    assert_match(/Intro\..*Next\./m, Stream.prose(answer))
    assert_empty Stream.extract_artifacts("Explain this line in plain English.")
  end

  def test_rejects_ambiguous_fences_and_unsafe_paths
    %w[../main.rb /main.rb app/../main.rb app//main.rb].each do |path|
      assert_raises(Stream::FormatError) { Stream.extract_artifacts("```ruby:#{path}\nputs 1\n```") }
    end
    assert_raises(Stream::FormatError) { Stream.extract_artifacts("```ruby:main.rb\nputs 1") }
    assert_raises(Stream::FormatError) { Stream.extract_artifacts("```ruby\nputs 1\n```") }
    assert_raises(Stream::FormatError) do
      Stream.extract_artifacts("```ruby:Main.rb\n1\n```\n```ruby:main.rb\n2\n```")
    end
  end

  def test_only_qualifies_bare_fences_with_unambiguous_paths
    ruby = "```ruby\nputs 1\n```"
    resolved = Stream.qualify_fences(ruby, prompt: "Write app/controllers/demo.rb")
    assert_equal "app/controllers/demo.rb", Stream.extract_artifacts(resolved).first.fetch(:filename)
    ambiguous = Stream.qualify_fences(ruby, prompt: "Compare one.rb and two.rb")
    assert_raises(Stream::FormatError) { Stream.extract_artifacts(ambiguous) }
    html = Stream.qualify_fences("```html\n<h1>Demo</h1>\n```", prompt: "Create a web preview")
    assert_equal "index.html", Stream.extract_artifacts(html).first.fetch(:filename)
  end

  def test_ndjson_stream_reassembles_utf8_flushes_final_text_and_batches
    client = Stream.new(config: Config.new("http://localhost:11434", "test-model", 4))
    event = ->(text, done = false) { JSON.generate(message: { content: text }, done: done) + "\n" }
    first = event.call("é").b
    split = first.index("é".b) + 1
    response = Response.new([ first.byteslice(0, split), first.byteslice(split..), event.call("2") + event.call("3"), event.call("", true) ])
    updates = []
    assert_equal "é23", client.send(:read_stream, response) { |text| updates << text }
    assert_equal [ "é", "é23" ], updates
    assert_raises(Stream::Error) { client.send(:read_stream, Response.new([ event.call("unfinished") ])) }
  end

  def test_correction_pass_uses_configured_architecture_and_persists_only_valid_output
    with_rules do |rules|
      replies = [
        "```ruby:app/controllers/demo.rb\n# TODO finish\nprint ActiveRecord::Base.connection\n```",
        "```ruby:app/controllers/demo.rb\n# frozen_string_literal: true\nputs 1\n```"
      ]
      requests = []
      updates = []
      client = fake_model(replies, requests)
      result = Assistant.call(prompt: "Write Ruby", client: client, rules: rules) { |text| updates << text }
      assert_equal 1, result.dig("metadata", "revision_attempts")
      assert_equal rules.fingerprint, result.dig("metadata", "rules_sha256")
      assert_equal "app/controllers/demo.rb", result.dig("files", 0, "filename")
      assert_includes requests.last.fetch(:messages).last.fetch(:content), "no-direct-db"
      assert_includes updates, "Checking the coding rules and revising the draft…"
      assert_equal 2, requests.size
    end
  end

  def test_stops_after_one_failed_correction
    with_rules do |rules|
      requests = []
      client = fake_model([ "```ruby:app/main.rb\nx =\n```" ] * 2, requests)
      failure = assert_raises(Assistant::Rejected) { Assistant.call(prompt: "Write Ruby", client: client, rules: rules) }
      assert_includes failure.message, "invalid source syntax"
      assert_equal 2, requests.size
      assert_raises(ArgumentError) { Assistant.call(prompt: " ", client: client, rules: rules) }
    end
  end

  private

  def fake_model(replies, requests)
    Object.new.tap do |client|
      client.define_singleton_method(:model) { "test-model" }
      client.define_singleton_method(:call) do |**request, &stream|
        requests << request
        replies.shift.tap { |reply| stream&.call(reply) }
      end
    end
  end

  def with_rules
    Dir.mktmpdir do |directory|
      path = File.join(directory, "rules.yml")
      File.write(path, <<~YAML)
        rules:
          - id: no-direct-db
            match: app/controllers/**/*.rb
            forbid: ActiveRecord::Base.connection
      YAML
      yield AiCoder::Rules.new(path: path)
    end
  end
end
