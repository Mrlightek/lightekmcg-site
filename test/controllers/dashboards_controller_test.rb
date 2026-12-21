require "test_helper"

class DashboardsControllerTest < ActionDispatch::IntegrationTest
  test "anonymous visitors must sign in" do
    get dashboard_client_home_path
    assert_redirected_to new_session_url
  end

  test "client sign in opens a private account workspace" do
    password = SecureRandom.hex(20)
    user = User.create!(first_name: "Dashboard", last_name: "Client", role: "client",
      email_address: "dashboard-#{SecureRandom.hex(6)}@example.test", password: password)
    sign_in_website_user(user, password)
    assert_redirected_to dashboard_client_home_url
    follow_redirect!
    assert_response :success
    assert_match(/no-store/, response.headers.fetch("Cache-Control"))
    assert_select "main[data-client-home] h1", text: "Your workspace"
    [ installations_path, my_reservations_path, it_service_billing_path,
      dashboard_customer_service_path, identity_security_path, dashboard_settings_home_path ].each do |path|
      assert_select "main a[href=?]", path
    end
    delete session_path
    get dashboard_client_home_path
    assert_redirected_to new_session_url
  end
end
