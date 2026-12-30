require "test_helper"

class StudioLiveAccessTest < ActiveSupport::TestCase
  test "subscriber playback checks current receipts on every request" do
    creator = User.new(id: 981001)
    viewer = User.new(id: 981002)
    site = DymondSite::Site.new(id: 981003)
    operation = StudioLiveOperation.new(metadata: { "supporters_only" => true })
    assert Studio::Live::Sessions.playback_allowed?(operation, site, creator, creator)
    refute Studio::Live::Sessions.playback_allowed?(operation, site, creator, nil)
    refute Studio::Live::Sessions.playback_allowed?(operation, site, creator, viewer)
    operation.metadata = {}
    assert Studio::Live::Sessions.playback_allowed?(operation, site, creator, nil)
  end
end
