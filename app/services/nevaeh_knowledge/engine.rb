# frozen_string_literal: true

require Rails.root.join("vendor/lightek_intelligence/lib/li").to_s

module NevaehKnowledge
  module Engine
    HEX = /\A[0-9a-f]{64}\z/
    UUID = /\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/
    MAX_BYTES = 65_536
    MAX_CAPSULES = 500

    module_function

    def public_key!(pem)
      unless pem.is_a?(String) && pem.bytesize < 512 && pem.match?(/\A-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+\/=\n]+-----END PUBLIC KEY-----\n?\z/)
        raise ArgumentError, "An Ed25519 public key is required"
      end

      key = OpenSSL::PKey.read(pem)
      raise ArgumentError, "An Ed25519 public key is required" unless key.respond_to?(:oid) && key.oid == "ED25519"

      key
    rescue OpenSSL::PKey::PKeyError
      raise ArgumentError, "An Ed25519 public key is required"
    end

    def descriptor(pem)
      { "scheme" => "ed25519", "key" => public_key!(pem).public_to_pem }
    end

    def signer(pem)
      key = OpenSSL::PKey.read(pem)
      raise ArgumentError, "An Ed25519 private key is required" unless key.oid == "ED25519" && key.private_to_der.present?

      LI::Crypto::Signer.new("ed25519", key)
    end

    def generate_key
      OpenSSL::PKey.generate_key("ED25519")
    end

    def steward!(actor)
      unless actor&.role == "super_admin" && LightekPeople::LifecycleAccess.active?(actor)
        raise CanCan::AccessDenied, "An active release steward is required"
      end
    end

    def active!(actor)
      raise CanCan::AccessDenied unless actor && LightekPeople::LifecycleAccess.active?(actor)
    end
  end
end
