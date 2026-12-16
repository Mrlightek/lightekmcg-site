# frozen_string_literal: true

require "digest"
require "json"

module LightekUniversity
  module Canonical
    module_function

    def json(value)
      case value
      when Hash
        "{" + value.keys.sort.map { |key| JSON.generate(key) + ":" + json(value.fetch(key)) }.join(",") + "}"
      when Array
        "[" + value.map { |entry| json(entry) }.join(",") + "]"
      else
        JSON.generate(value)
      end
    end

    def sha256(bytes)
      Digest::SHA256.hexdigest(bytes)
    end

    def digest(value)
      sha256(json(value))
    end

    def parse(bytes)
      text = bytes.dup.force_encoding(Encoding::UTF_8)
      raise JSON::ParserError, "Expected UTF-8 JSON" unless text.valid_encoding?

      JSON.parse(text)
    end
  end
end
