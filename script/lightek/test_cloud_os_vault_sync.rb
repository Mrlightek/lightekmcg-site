# Standalone, deterministic contract tests using generated test keys, no live Vault or network.
require "minitest/autorun"
require "minitest/mock"
require "openssl"
require "base64"
require "fiddle"
require "ostruct"
module Gatekeeper
  module Hosting
    module ImageBuilds
      REPOSITORY = "Mrlightek/lightekmcg-site"
    end
    module Access
      def self.super_admin?(actor) = actor.role == "super_admin"
    end
  end
end
module LightekVault
  class Secret
    def self.active = self
    def self.find_by!(slug:, provider:)
      raise "unexpected provider" unless provider == "github"
      Struct.new(:slug).new(slug)
    end
  end
  class Service
    class AccessDenied < StandardError; end
    class << self
      attr_accessor :records, :checkouts, :audits
      def checkout!(slug:, consumer:, purpose:, requested_by:)
        checkouts << [ slug, consumer, purpose, requested_by ]
        raise AccessDenied, "denied" unless records.key?(slug)
        records.fetch(slug).transform_values { |v| String.new(v) }
      end
      def audit!(**args) = audits << args
    end
  end
end
require_relative "../../app/services/gatekeeper/hosting/github_client"
require_relative "../../app/services/gatekeeper/hosting/github_secret_box"
require_relative "../../app/services/gatekeeper/hosting/build_setup"

class CloudOsVaultSyncContractTest < Minitest::Test
  Hosting = Gatekeeper::Hosting
  Service = Hosting::BuildSetup
  VAULT = LightekVault::Service
  BASE = "/repos/#{Hosting::GithubClient::CLOUD_OS_REPOSITORY}"
  class FakeClient
    attr_reader :requests, :names, :variable, :closed, :sealed
    attr_accessor :identity
    def initialize(public_key)
      @public_key = public_key
      @requests = []
      @names = []
      @identity = { "id" => Service::CLOUD_OS_REPOSITORY_ID.to_i, "full_name" => Hosting::GithubClient::CLOUD_OS_REPOSITORY,
                    "private" => true, "visibility" => "private", "archived" => false }
    end
    def call(method, path, body: nil, missing: false)
      @requests << [ method, path, body&.dup ]
      raise "unexpected target" unless path == BASE || path.start_with?(BASE + "/")
      case [ method, path ]
      when [ :get, BASE ] then identity
      when [ :get, BASE + "/actions/secrets?per_page=100&page=1" ] then { "secrets" => names.map { |name| { "name" => name } } }
      when [ :get, BASE + "/actions/variables/LIGHTEK_CI_APP_ID" ] then variable
      when [ :get, BASE + "/actions/secrets/public-key" ] then { "key" => @public_key, "key_id" => "test-key-id" }
      when [ :post, BASE + "/actions/variables" ] then @variable = { "value" => body.fetch(:value).dup }
      when [ :put, BASE + "/actions/secrets/LIGHTEK_CI_APP_PRIVATE_KEY" ]
        raise "wrong key id" unless body.fetch(:key_id) == "test-key-id"
        @sealed = body.fetch(:encrypted_value).dup
        @names << "LIGHTEK_CI_APP_PRIVATE_KEY"
        {}
      else raise "unexpected API call #{method} #{path}"
      end
    end
    def close = @closed = true
  end
  def setup
    @actor = OpenStruct.new(role: "super_admin", email_address: "test@example.invalid")
    @pem = OpenSSL::PKey::RSA.generate(2048).to_pem
    @sodium = Fiddle.dlopen("libsodium.so.23")
    Fiddle::Function.new(@sodium["sodium_init"], [], Fiddle::TYPE_INT).call
    @public = "\0".b * 32
    @private = "\0".b * 32
    Fiddle::Function.new(@sodium["crypto_box_keypair"], [ Fiddle::TYPE_VOIDP, Fiddle::TYPE_VOIDP ], Fiddle::TYPE_INT).call(@public, @private)
    @api = FakeClient.new(Base64.strict_encode64(@public))
    VAULT.records = { "management" => { "token" => "not-a-real-token" }, "existing-ci" => { "app_id" => "123456", "private_key" => @pem } }
    VAULT.checkouts = []
    VAULT.audits = []
  end
  def sync
    fake = @api
    Hosting::GithubClient.stub(:new, ->(payload, repository:) {
      assert_equal Hosting::GithubClient::CLOUD_OS_REPOSITORY, repository
      assert_equal "not-a-real-token", payload["token"]
      fake
    }) do
      Service.sync_cloud_os!(actor: @actor, connection_slug: "management", dependency_slug: "existing-ci")
    end
  end
  def writes
    @api.requests.select { |method, _, _| [ :put, :post ].include?(method) }
  end
  def test_recipient_sealed_encryption_and_idempotent_retry
    result = sync
    assert_equal "synchronized", result["status"]
    assert_equal 2, writes.size
    refute_includes result.to_s, @pem
    refute_includes VAULT.audits.to_s, @pem
    assert_equal [ "management", "existing-ci" ], VAULT.checkouts.map(&:first)
    assert VAULT.checkouts.all? { |_, consumer, purpose| consumer == Service::CONSUMER && purpose == Service::PURPOSE }
    ciphertext = Base64.strict_decode64(@api.sealed)
    recovered = "\0".b * @pem.bytesize
    decrypt = Fiddle::Function.new(@sodium["crypto_box_seal_open"], [ Fiddle::TYPE_VOIDP, Fiddle::TYPE_VOIDP, Fiddle::TYPE_LONG_LONG, Fiddle::TYPE_VOIDP, Fiddle::TYPE_VOIDP ], Fiddle::TYPE_INT)
    assert_equal 0, decrypt.call(recovered, ciphertext, ciphertext.bytesize, @public, @private)
    assert_equal @pem, recovered
    assert_equal true, @api.closed
    assert_equal "already_configured", sync["status"]
    assert_equal 2, writes.size
    assert_equal 1, VAULT.checkouts.count { |slug, *_| slug == "existing-ci" }
  ensure
    recovered&.clear
  end
  def test_public_or_wrong_identity_never_reads_ci_key
    @api.identity["private"] = false
    assert_raises(Service::CloudOsSyncError) { sync }
    assert_empty writes
    assert_equal [ "management" ], VAULT.checkouts.map(&:first)
    @api.identity["private"] = true
    @api.identity["id"] = 1
    assert_raises(Service::CloudOsSyncError) { sync }
    assert_empty writes
  end
  def test_denied_actor_and_missing_vault_policy
    @actor.role = "admin"
    assert_raises(Service::CloudOsSyncError) { sync }
    assert_empty VAULT.checkouts
    @actor.role = "super_admin"
    VAULT.records.delete("existing-ci")
    assert_raises(VAULT::AccessDenied) { sync }
    assert_empty writes
  end
  def test_opaque_partial_pair_and_wrong_id_are_not_overwritten
    @api.names << "LIGHTEK_CI_APP_ID"
    assert_raises(Service::CloudOsSyncError) { sync }
    assert_empty writes
    @api.names.clear
    @api.instance_variable_set(:@variable, { "value" => "98765" })
    assert_raises(Service::CloudOsSyncError) { sync }
    assert_empty writes
  end
  def test_invalid_key_and_same_credential_fail_closed
    VAULT.records["existing-ci"]["private_key"] = "invalid test key"
    assert_raises(Service::CloudOsSyncError) { sync }
    assert_empty writes
    assert_raises(Service::CloudOsSyncError) { Service.sync_cloud_os!(actor: @actor, connection_slug: "management", dependency_slug: "management") }
  end
  def test_client_rejects_other_repository
    assert_raises(Hosting::GithubClient::Error) { Hosting::GithubClient.new({}, repository: "Mrlightek/other") }
  end
end
