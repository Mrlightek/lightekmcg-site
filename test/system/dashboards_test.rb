require "application_system_test_case"

class DashboardsTest < ApplicationSystemTestCase
  setup { sign_in_browser_user }

  test "visiting the client workspace" do
    visit dashboard_client_home_path
    assert_selector "main[data-client-home] h1", text: "Your workspace"
    assert_text "Your services"
    assert_text "Your account"
  end

  { "Sign-in security" => :identity_security_path, "All my applications" => :installations_path,
    "My reservations" => :my_reservations_path }.each do |label, route|
    test "open #{label} from workspace" do
      visit dashboard_client_home_path
      within("main[data-client-home]") { click_link label }
      assert_current_path public_send(route)
    end
  end
end
