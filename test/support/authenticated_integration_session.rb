# frozen_string_literal: true

module AuthenticatedIntegrationSession
  def sign_in_with_password(session, user, password:)
    mfa = LightekIdentity::Mfa
    return submit_password(session, user, password) unless mfa.required?(user)

    key = Base64.strict_encode64(SecureRandom.random_bytes(32))
    LightekVault::MasterKey.stub(:resolve!, key) do
      secret = mfa.begin!(user)
      enrollment_code = mfa.code(secret, Time.current.to_i / 30)
      recovery_code = mfa.verify!(user, enrollment_code, enrolling: true).first

      submit_password(session, user, password)
      assert_equal "/identity/challenge", URI.parse(session.response.location).path
      session.post("/identity/challenge", params: { otp: recovery_code })
      assert session.response.redirect?, "Expected the MFA challenge to redirect"
      assert user.sessions.where.not(mfa_verified_at: nil).exists?, "Expected a verified MFA session"
    end
  end

  private

  def submit_password(session, user, password)
    session.post("/session", params: { email_address: user.email_address, password: password })
    assert session.response.redirect?, "Expected password authentication to redirect"
  end
end
