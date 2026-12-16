# frozen_string_literal: true
module LI
  # Signatures: Ed25519 (OpenSSL) when available; HMAC-SHA256 shared-secret fallback for old runtimes.
  module Crypto
    def self.ed25519? = OpenSSL::PKey.respond_to?(:generate_key) && begin
      OpenSSL::PKey.generate_key("ED25519") && true
    rescue StandardError
      false
    end

    def self.secure_eq(a, b)
      a.bytesize == b.bytesize && OpenSSL.fixed_length_secure_compare(a, b)
    rescue StandardError
      a == b
    end

    class Signer
      attr_reader :scheme

      def self.generate(scheme: nil)
        scheme ||= Crypto.ed25519? ? "ed25519" : "hmac-sha256"
        new(scheme, scheme == "ed25519" ? OpenSSL::PKey.generate_key("ED25519") : OpenSSL::Random.random_bytes(32).unpack1("H*"))
      end

      def initialize(scheme, key) = (@scheme = scheme; @key = key)

      def sign(msg)
        if @scheme == "ed25519" then @key.sign(nil, msg).unpack1("H*")
        else OpenSSL::HMAC.hexdigest("SHA256", @key, msg)
        end
      end

      # public descriptor given to the other party at enrolment
      def public_descriptor
        { "scheme" => @scheme, "key" => @scheme == "ed25519" ? @key.public_to_pem : @key }
      end
    end

    class Verifier
      def initialize(desc)
        @scheme = desc["scheme"]
        @key = @scheme == "ed25519" ? OpenSSL::PKey.read(desc["key"]) : desc["key"]
      end

      def verify?(msg, sig_hex)
        return false unless sig_hex.is_a?(String) && sig_hex =~ /\A[0-9a-f]+\z/
        if @scheme == "ed25519" then @key.verify(nil, [sig_hex].pack("H*"), msg)
        else Crypto.secure_eq(OpenSSL::HMAC.hexdigest("SHA256", @key, msg), sig_hex)
        end
      rescue StandardError
        false
      end
    end
  end
end
