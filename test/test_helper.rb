ENV["RAILS_ENV"] ||= "test"
# Use a process-local key only for the disposable test database.
if ENV["RAILS_ENV"] == "test" && ENV["GITHUB_ACTIONS"] == "true"
  require "securerandom"
  ENV["LIGHTEK_VAULT_MASTER_KEY"] ||= SecureRandom.base64(32)
end
require_relative "../config/environment"
require "rails/test_help"
begin
  require "minitest/mock"
rescue LoadError
  require_relative "support/provisioning_stub"
end

module ActiveSupport
  class TestCase
    # Run tests in parallel with specified workers
    parallelize(workers: :number_of_processors)

    # Setup all fixtures in test/fixtures/*.yml for all tests in alphabetical order.
    fixtures :all

    # Add more helper methods to be used by all tests here...
  end
end

module WebsiteSessionHelper
  def sign_in_website_user(user, password)
    mfa = LightekIdentity::Mfa
    if mfa.required?(user)
      @test_authenticators ||= {}
      secret = @test_authenticators[user.id] ||= begin
        key = mfa.begin!(user)
        enrolled = 1.minute.ago
        mfa.verify!(user, mfa.code(key, enrolled.to_i / 30), enrolling: true, now: enrolled)
        key
      end
    end
    post session_path, params: { email_address: user.email_address, password: password }
    if secret
      assert_redirected_to identity_challenge_path
      factor = LightekIdentity::Factor.find_by!(user: user)
      counter = [ Time.current.to_i / 30, factor.last_counter + 1 ].max
      post identity_challenge_path, params: { otp: mfa.code(secret, counter) }
      assert user.sessions.where.not(mfa_verified_at: nil).exists?
    end
  end
end

ActionDispatch::IntegrationTest.include WebsiteSessionHelper
