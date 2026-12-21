# frozen_string_literal: true

require "test_helper"
require "minitest/mock"

class CodingSessionTest < ActiveSupport::TestCase
  include ActionCable::TestHelper

  setup do
    @user = User.create!(email_address: "coding-#{SecureRandom.hex(8)}@example.test",
      first_name: "Code", last_name: "Learner", password: SecureRandom.hex(20), role: "client")
    @session = @user.coding_sessions.create!(title: "My code")
  end

  test "validates roles, status and JSON shapes" do
    refute @session.update(status: "unknown")
    refute @session.update(status: "active", language_stack: { ruby: true })
    refute @session.coding_messages.build(role: "admin", content: "text").valid?
    refute @session.coding_messages.build(role: "assistant", content: "text", metadata: []).valid?
    refute @session.coding_messages.build(role: "assistant", content: "text",
      code_artifacts: [ { "name" => "../main.rb", "language" => "Ruby", "content" => "puts 1" } ]).valid?
    assert @session.coding_messages.build(role: "system", content: "Internal context").valid?
  end

  test "broadcasts persisted messages and escaped partial text to the session" do
    source = { "name" => "index.html", "language" => "HTML", "content" => "<h1>Demo</h1>" }
    frames = capture_broadcasts(@session.stream_name) do
      @session.coding_messages.create!(role: "assistant", content: "<img src=x>", code_artifacts: [ source ])
      CodingMessage.broadcast_chunk(@session, "b5738291-ee00-42da-9f27-6331ac90718f", "<strong>Draft</strong>")
    end

    assert_equal 2, frames.size
    assert_includes frames.first, 'action="append"'
    assert_includes frames.first, "&lt;img"
    assert_includes frames.last, 'action="update"'
    assert_includes frames.last, "&lt;strong&gt;Draft&lt;/strong&gt;"
  end
  test "persists both sides of a turn and keeps code in its originating session" do
    source = { "filename" => "app/main.rb", "language" => "ruby", "code" => "puts 42" }
    request_id = "b5738291-ee00-42da-9f27-6331ac90718f"
    fake = lambda do |prompt:, history:, &stream|
      assert_equal "Write a number printer", prompt
      assert_empty history
      stream.call("Writing a Ruby example.")
      { "text" => "Prints a number.", "files" => [ source ], "metadata" => { "model" => "test-model" } }
    end

    NevaehOs::CodingAssistant.stub(:call, fake) do
      result = NevaehOs::CodingConversation.call(user: @user, session: @session,
        prompt: "Write a number printer", request_id: request_id)
      assert_equal %w[user assistant], result.fetch("messages").map { |message| message.fetch("role") }
      assert_equal [ source ], @session.coding_messages.order(:id).last.code_artifacts
      assert_equal [ "ruby" ], @session.reload.language_stack
      assert_equal @session.stream_name, Turbo::StreamsChannel.verified_stream_name(result.fetch("stream"))
    end

    wrong_account = User.create!(email_address: "coding-other-#{SecureRandom.hex(8)}@example.test",
      first_name: "Other", last_name: "Learner", password: SecureRandom.hex(20), role: "client")
    assert_raises(ActiveRecord::RecordNotFound) do
      NevaehOs::CodingConversation.call(user: wrong_account, session: @session,
        prompt: "Read their project", request_id: request_id)
    end
  end

  test "stores per-file execution results on the generated message" do
    files = [
      { "filename" => "main.rb", "language" => "ruby", "code" => "puts 42" },
      { "filename" => "other.py", "language" => "python", "code" => "print(7)" }
    ]
    message = @session.coding_messages.create!(role: "assistant", content: "Two files.",
      code_artifacts: files, metadata: { "model" => "test-model" })
    runner = Object.new
    runner.define_singleton_method(:call) do |filename:, source:|
      raise "Source not passed through verbatim" unless files.any? { |file| file.values_at("filename", "code") == [ filename, source ] }

      { "stdout" => source, "stderr" => "", "exit_code" => 0, "duration_ms" => 17 }
    end

    first = message.run_artifact!("main.rb", runner: runner)
    second = message.run_artifact!("other.py", runner: runner)
    assert_equal({ "main.rb" => first, "other.py" => second }, message.reload.metadata.fetch("executions"))
    assert_equal "test-model", message.metadata.fetch("model")
    assert_equal [ first, second ], message.display_artifacts.pluck("execution")
    assert_raises(ActiveRecord::RecordNotFound) { message.run_artifact!("missing.rb", runner: runner) }
  end
end
