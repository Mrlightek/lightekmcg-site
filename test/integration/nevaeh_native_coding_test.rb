# frozen_string_literal: true

require "test_helper"
require "minitest/mock"
require_relative "../support/authenticated_integration_session"

class NevaehNativeCodingTest < ActionDispatch::IntegrationTest
  include AuthenticatedIntegrationSession

  setup do
    @password = "synthetic-native-coding-password"
    @actor = User.create!(role: "super_admin", first_name: "Synthetic", last_name: "Coder",
      email_address: "coder-#{SecureRandom.hex(8)}@example.test", password: @password)
    @site = DymondSite::Site.create!(tenant: @actor, name: "Coding review",
      host: "coder-#{SecureRandom.hex(6)}.example.test")
    host! @site.host
  end

  test "native coding persists a candidate with Ollama disabled and keeps it private" do
    old = ENV["LLM_ENABLED"]
    ENV["LLM_ENABLED"] = "false"
    get "/dashboard/nevaeh/coding/models", as: :json
    refute response.successful?
    sign_in_with_password(self, @actor, password: @password)
    get "/dashboard/nevaeh/coding/models", as: :json
    assert_response :ok
    assert_equal [ "lightek-native" ], response.parsed_body.fetch("models")
    post "/dashboard/nevaeh/coding/sessions", as: :json
    assert_response :created
    id = response.parsed_body.dig("session", "id")
    post "/dashboard/nevaeh/coding", params: { session_id: id, model: "lightek-native",
      prompt: "build gcd", request_id: SecureRandom.uuid }, as: :json
    assert_response :ok
    session = @actor.coding_sessions.find(id)
    stored = session.coding_messages.where(role: "assistant").sole
    assert_equal "gcd.rb", stored.code_artifacts.first.fetch("filename")
    assert_equal "lightek-native", stored.metadata.fetch("model")
    assert_equal false, stored.metadata.dig("engineering", "auto_merge")
    assert_equal false, stored.metadata.dig("engineering", "candidates", 0, "isolated_verification", "tests_passed")
    other = User.create!(role: "client", first_name: "Other", last_name: "Coder",
      email_address: "other-#{SecureRandom.hex(8)}@example.test", password: SecureRandom.hex(20))
    private_session = other.coding_sessions.create!(title: "Private")
    get "/dashboard/nevaeh/coding/sessions/#{private_session.id}", as: :json
    assert_response :not_found
  ensure
    ENV["LLM_ENABLED"] = old
  end
end
