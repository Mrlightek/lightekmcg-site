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

    def chat(messages:, system_prompt: nil, temperature: 0.2, json_mode: false, tools: nil, max_tokens: nil, &on_text)
      uri = completion_uri
      request = Net::HTTP::Post.new(uri)
      request["Content-Type"] = "application/json"
      streaming = on_text && !tools
      request["Accept"] = streaming ? "text/event-stream" : "application/json"
      request["Authorization"] = "Bearer #{@config.api_key}" unless @config.api_key.to_s.empty?
      request_messages = system_prompt ? [{ role: "system", content: system_prompt }, *messages] : messages
      payload = { model: @config.model, messages: request_messages, temperature: temperature, stream: !!streaming }
      payload[:response_format] = { type: "json_object" } if json_mode
      payload[:tools] = tools if tools
      payload[:max_tokens] = max_tokens if max_tokens
      request.body = JSON.generate(payload)

      perform_request(uri, request) do |response|
        raise ResponseError, "LLM endpoint returned HTTP #{response.code}" unless response.code == "200"

        if streaming && response["Content-Type"].to_s.start_with?("text/event-stream")
          parse_stream(response, &on_text)
        else
          parse_result(response.body)
        end
      end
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
      http.start { |connection| connection.request(request) { |response| return yield(response) } }
    rescue Net::OpenTimeout, Net::ReadTimeout, Net::WriteTimeout
      raise ConnectionError, "LLM request timed out", cause: nil
    rescue SocketError, SystemCallError, IOError, OpenSSL::SSL::SSLError
      raise ConnectionError, "Could not connect to the LLM endpoint", cause: nil
    rescue Net::HTTPBadResponse, Net::HTTPHeaderSyntaxError, Net::ProtocolError
      raise ResponseError, "LLM endpoint returned an invalid HTTP response", cause: nil
    end

    def parse_stream(response)
      # An HTTP chunk may split an SSE line or a multibyte character.
      buffer = +"".b
      text = +""
      finished = false
      last_update = nil
      response.read_body do |chunk|
        buffer << chunk.b
        while (line_end = buffer.index("\n"))
          line = buffer.slice!(0, line_end + 1)
          next unless line.start_with?("data:")

          event = line.delete_prefix("data:").strip
          if event == "[DONE]"
            finished = true
            next
          end

          payload = JSON.parse(event)
          raise ResponseError, "LLM endpoint reported a stream error" if !payload.is_a?(Hash) || payload["error"]
          choices = payload["choices"]
          choice = choices.is_a?(Array) ? choices.first : nil
          next unless choice.is_a?(Hash)

          delta = choice["delta"]
          if delta.is_a?(Hash) && (delta["tool_calls"] || delta["function_call"])
            raise ResponseError, "LLM endpoint returned an unexpected tool call"
          end
          finished ||= !choice["finish_reason"].nil?
          content = delta.is_a?(Hash) ? delta["content"] : nil
          next unless content.is_a?(String) && !content.empty?

          text << content
          now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          if !last_update || now - last_update >= 0.08
            yield text.dup
            last_update = now
          end
        end
      end
      raise ResponseError, "LLM stream ended before completion" unless finished

      Result.new(content: text, tool_calls: [], usage: nil, raw_response: nil)
    rescue JSON::ParserError
      raise ResponseError, "LLM endpoint returned malformed stream JSON", cause: nil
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
