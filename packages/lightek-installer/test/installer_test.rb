# frozen_string_literal: true

require "minitest/autorun"
require "stringio"
require "tmpdir"
require_relative "../lib/lightek_installer/cli"

class InstallerTest < Minitest::Test
  License = LightekInstaller::License
  Installation = LightekInstaller::Installation
  IMAGE = "ghcr.io/mrlightek/lightekmcg-site/customer@sha256:#{"a" * 64}"
  CLAIMS = { "order_id" => 42, "domain" => "customer.example.com", "image" => IMAGE }

  class TestInstallation < Installation
    attr_reader :commands

    def initialize(directory)
      super
      @commands = []
    end

    private

    def compose!(*args)
      @commands << args
    end

    def bootstrap_owner!(state, password)
      raise "Missing setup password" if password.empty?

      @commands << [ "bootstrap", state.fetch("email") ]
    end
  end

  def test_license_is_bound_to_signed_claims
    Dir.mktmpdir do |dir|
      key = OpenSSL::PKey.generate_key("ED25519")
      public_key = File.join(dir, "public.pem")
      license = File.join(dir, "license.json")
      File.write(public_key, key.public_to_pem)
      envelope = JSON.parse(License.issue(key, **CLAIMS.transform_keys(&:to_sym)))
      File.write(license, JSON.generate(envelope))
      assert_equal CLAIMS.merge("version" => 1), License.read(license, public_key_path: public_key)

      envelope["payload"] = Base64.strict_encode64(JSON.generate(CLAIMS.merge("version" => 1, "domain" => "other.example.com")))
      File.write(license, JSON.generate(envelope))
      assert_raises(License::Invalid) { License.read(license, public_key_path: public_key) }
    end
  end

  def test_rejects_unpinned_images_and_non_public_domains
    key = OpenSSL::PKey.generate_key("ED25519")
    fields = CLAIMS.transform_keys(&:to_sym)
    assert_raises(License::Invalid) { License.issue(key, **fields.merge(image: "ghcr.io/mrlightek/lightekmcg-site/customer:latest")) }
    assert_raises(License::Invalid) { License.issue(key, **fields.merge(domain: "127.0.0.1")) }
  end

  def test_installation_reuses_keys_and_owner_on_retry
    Dir.mktmpdir do |dir|
      installation = TestInstallation.new(dir)
      options = { license: CLAIMS, email: "owner@example.com", port: 3000 }
      integrations = File.join(dir, "integrations.env")
      File.write(integrations, "MAIL_DELIVERY_METHOD=lightek_https\n", perm: 0o600)
      installation.install(**options) { "initial-password" }
      state_path = File.join(dir, "installation.json")
      state = File.binread(state_path)
      compose = JSON.parse(File.binread(File.join(dir, "compose.json")))
      assert_equal 0o600, File.stat(state_path).mode & 0o777
      assert_equal IMAGE, compose.dig("services", "worker", "image")
      assert_equal [ integrations ], compose.dig("services", "web", "env_file")
      assert_equal [ integrations ], compose.dig("services", "worker", "env_file")
      assert_equal [ "127.0.0.1:3000:3000" ], compose.dig("services", "web", "ports")
      assert_nil compose.dig("services", "db", "ports")
      assert_nil compose.dig("services", "redis", "ports")
      assert_includes installation.commands, %w[run --rm --no-deps -T web bin/rails db:prepare]
      assert_includes installation.commands, %w[bootstrap owner@example.com]

      installation.commands.clear
      installation.install(**options) { flunk "Owner setup ran twice" }
      assert_equal state, File.binread(state_path)
      assert_raises(Installation::Failed) { installation.install(**options.merge(port: 3001)) { flunk } }
    end
  end

  def test_managed_entry_point_uses_existing_purchase_page
    output = StringIO.new
    cli = LightekInstaller::CLI.new(output: output)
    assert_equal 0, cli.run([ "managed" ])
    assert_includes output.string, "https://lightekmcg.com/my/installations"
  end
end
