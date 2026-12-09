# frozen_string_literal: true

require "test_helper"

class CodingSessionChannelTest < ActionCable::Channel::TestCase
  test "requires both an authorized account and a valid signed stream name" do
    owner = create_user
    other = create_user
    coding_session = owner.coding_sessions.create!(title: "Private code")
    signed_name = Turbo::StreamsChannel.signed_stream_name(coding_session.stream_name)

    stub_connection current_user: other
    subscribe signed_stream_name: signed_name
    assert subscription.rejected?

    stub_connection current_user: owner
    subscribe signed_stream_name: "forged"
    assert subscription.rejected?

    subscribe signed_stream_name: signed_name
    assert subscription.confirmed?
    assert_has_stream coding_session.stream_name
  end

  private

  def create_user
    User.create!(email_address: "coding-cable-#{SecureRandom.hex(8)}@example.test",
      first_name: "Code", last_name: "Learner", password: SecureRandom.hex(20), role: "client")
  end
end
