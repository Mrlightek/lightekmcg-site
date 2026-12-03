# frozen_string_literal: true

require "json"
require "net/http"
require "openssl"
require "uri"

module Llm
  class Client
    Result = Data.define(:content, :tool_calls, :usage, :raw_response)

    def self.chat(...)
      new.chat(...)
    end

    def initialize(config: Rails.configuration.x.llm)
      @config = config
    end

    def chat(messages:, system_prompt: nil, temperature: 0.2, json_mode: false, tools: nil)
      uri = completion_uri
      request = Net::HTTP::Post.new(uri)
      request["Content-Type"] = "application/json"
      request["Accept"] = "application/json"
      request["Authorization"] = "Bearer #{@config.api_key}" unless @config.api_key.to_s.empty?
      request_messages = system_prompt ? [{ role: "system", content: system_prompt }, *messages] : messages
      payload = { model: @config.model, messages: request_messages, temperature: temperature, stream: false }
      payload[:response_format] = { type: "json_object" } if json_mode
      payload[:tools] = tools if tools
      request.body = JSON.generate(payload)

      response = perform_request(uri, request)
      raise ResponseError, "LLM endpoint returned HTTP #{response.code}" unless response.code == "200"

      parse_result(response.body)
    end

    private

    def completion_uri
      uri = URI.parse(@config.base_url.to_s)
      unless uri.is_a?(URI::HTTP) && uri.hostname && !uri.userinfo && !uri.query && !uri.fragment
        raise ConnectionError, "LLM_BASE_URL must be an HTTP(S) base URL without credentials, query, or fragment"
      end

      uri.path = "#{uri.path.sub(%r{/+\z}, "")}/chat/completions"
      uri
    rescue URI::InvalidURIError
      raise ConnectionError, "LLM_BASE_URL must be a valid HTTP(S) base URL", cause: nil
    end

    def perform_request(uri, request)
      seconds = Float(@config.timeout, exception: false)
      unless seconds&.finite? && seconds.positive?
        raise ConnectionError, "LLM_TIMEOUT must be a positive number of seconds"
      end

      http = Net::HTTP.new(uri.hostname, uri.port, nil)
      http.use_ssl = uri.scheme == "https"
      http.open_timeout = http.read_timeout = http.write_timeout = seconds
      http.max_retries = 0
      http.start { |connection| connection.request(request) }
    rescue Net::OpenTimeout, Net::ReadTimeout, Net::WriteTimeout
      raise ConnectionError, "LLM request timed out", cause: nil
    rescue SocketError, SystemCallError, IOError, OpenSSL::SSL::SSLError
      raise ConnectionError, "Could not connect to the LLM endpoint", cause: nil
    rescue Net::HTTPBadResponse, Net::HTTPHeaderSyntaxError, Net::ProtocolError
      raise ResponseError, "LLM endpoint returned an invalid HTTP response", cause: nil
    end

    def parse_result(body)
      data = JSON.parse(body.to_s)
      choices = data["choices"] if data.is_a?(Hash)
      first = choices.first if choices.is_a?(Array)
      message = first["message"] if first.is_a?(Hash)
      raise ResponseError, "LLM response is missing an assistant message" unless message.is_a?(Hash)

      content = message["content"]
      tool_calls = message.fetch("tool_calls", []) || []
      usage = data["usage"]
      unless (content.nil? || content.is_a?(String)) && tool_calls.is_a?(Array) &&
          (content || tool_calls.any?) && (usage.nil? || usage.is_a?(Hash))
        raise ResponseError, "LLM response has invalid completion fields"
      end

      Result.new(content: content, tool_calls: tool_calls, usage: usage, raw_response: data)
    rescue JSON::ParserError
      raise ResponseError, "LLM endpoint returned malformed JSON", cause: nil
    end
  end
end
