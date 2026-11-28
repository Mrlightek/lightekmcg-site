# frozen_string_literal: true

require "base64"
require "json"
require "openssl"

module LightekInstaller
  module License
    class Invalid < StandardError; end

    IMAGE = %r{\Aghcr\.io/mrlightek/lightekmcg-site/customer@sha256:[a-f0-9]{64}\z}
    HOST_LABEL = /\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\z/
    MAX_BYTES = 8192

    def self.issue(key, order_id:, domain:, image:)
      claims = validate({ "version" => 1, "order_id" => order_id, "domain" => domain, "image" => image })
      payload = JSON.generate(claims)
      JSON.generate({ "payload" => Base64.strict_encode64(payload), "signature" => Base64.strict_encode64(key.sign(nil, payload)) })
    end

    def self.read(path, public_key_path:)
      bytes = File.binread(path, MAX_BYTES + 1)
      raise Invalid, "Invalid Lightek self-hosted license." if bytes.bytesize > MAX_BYTES

      envelope = JSON.parse(bytes)
      raise Invalid, "Invalid Lightek self-hosted license." unless envelope.is_a?(Hash)

      key = OpenSSL::PKey.read(File.binread(public_key_path))
      raise Invalid, "Invalid Lightek release verification key." unless key.oid == "ED25519"
      payload = Base64.strict_decode64(envelope.fetch("payload"))
      signature = Base64.strict_decode64(envelope.fetch("signature"))
      raise Invalid, "The license signature could not be verified." unless key.verify(nil, signature, payload)

      validate(JSON.parse(payload))
    rescue Errno::ENOENT
      raise Invalid, "License or Lightek release verification key missing."
    rescue ArgumentError, TypeError, KeyError, JSON::ParserError, OpenSSL::PKey::PKeyError
      raise Invalid, "Invalid Lightek self-hosted license."
    end

    def self.validate(claims)
      unless claims.is_a?(Hash) && claims["version"] == 1 &&
          claims["order_id"].is_a?(Integer) && claims["order_id"].positive? &&
          hostname?(claims["domain"]) && IMAGE.match?(claims["image"].to_s)
        raise Invalid, "License must identify an order, a public hostname, and a digest-pinned Lightek customer image."
      end

      claims
    end

    def self.hostname?(value)
      return false unless value.is_a?(String) && value.bytesize <= 253

      labels = value.split(".", -1)
      labels.length >= 2 && labels.all? { |label| HOST_LABEL.match?(label) } &&
        !labels.last.match?(/\A\d+\z/) && !%w[local localhost internal].include?(labels.last) &&
        !value.end_with?(".home.arpa")
    end
  end
end
