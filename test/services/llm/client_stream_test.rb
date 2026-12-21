# frozen_string_literal: true

require "minitest/autorun"
require "ostruct"
require_relative "../../../app/services/llm/client"
require_relative "../../../app/services/llm/connection_error"
require_relative "../../../app/services/llm/response_error"

class LlmClientStreamTest < Minitest::Test
  Response = Struct.new(:code, :content_type, :chunks) do
    def [](header) = content_type
    def body = chunks.join
    def read_body(&block) = chunks.each(&block)
  end

  class Client < Llm::Client
    attr_reader :request

    def initialize(response)
      super(config: OpenStruct.new(base_url: "http://127.0.0.1:11435/v1", model: "test"))
      @response = response
    end

    private

    def perform_request(_uri, request)
      @request = request
      yield @response
    end
  end

  def test_emits_partial_text_and_reassembles_split_unicode
    first = event("Café")
    split = first.b.index("é".b) + 1
    client = Client.new(Response.new("200", "text/event-stream; charset=utf-8", [
      first.byteslice(0, split), first.byteslice(split..), event(" ready."), "data: [DONE]\n\n"
    ]))
    parts = []

    result = client.chat(messages: []) { |partial| parts << partial }

    assert_equal [ "Café" ], parts
    assert_equal "Café ready.", result.content
    assert_equal true, JSON.parse(client.request.body).fetch("stream")
  end

  def test_rejects_unfinished_stream
    client = Client.new(Response.new("200", "text/event-stream", [ event("A partial reply") ]))
    assert_raises(Llm::ResponseError) { client.chat(messages: []) { |_| } }
  end

  def test_accepts_json_when_provider_responds_without_streaming
    body = JSON.generate("choices" => [ { "message" => { "content" => "Complete." } } ])
    client = Client.new(Response.new("200", "application/json", [ body ]))

    result = client.chat(messages: []) { flunk "Buffered replies do not emit partial text" }

    assert_equal "Complete.", result.content
  end

  def test_structured_requests_are_buffered
    body = JSON.generate("choices" => [ { "message" => { "content" => "{}" } } ])
    client = Client.new(Response.new("200", "application/json", [ body ]))

    client.chat(messages: [], json_mode: true) { flunk "Structured requests do not stream" }

    assert_equal false, JSON.parse(client.request.body).fetch("stream")
  end

  private

  def event(content)
    "data: #{JSON.generate('choices' => [ { 'delta' => { 'content' => content } } ])}\n\n"
  end
end
