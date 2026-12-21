require "test_helper"

class AboutsControllerTest < ActionDispatch::IntegrationTest
  setup do
    password = SecureRandom.hex(20)
    user = User.create!(email_address: "web-#{SecureRandom.hex(8)}@example.test",
      first_name: "Website", last_name: "Tester", role: "client", password: password)
    sign_in_website_user(user, password)
    @about = abouts(:one)
  end

  test "should get index" do
    get abouts_url
    assert_response :success
  end

  test "should get new" do
    get new_about_url
    assert_response :success
  end

  test "should create about" do
    assert_difference("About.count") do
      post abouts_url, params: { about: {} }
    end

    assert_redirected_to about_url(About.last)
  end

  test "should show about" do
    get about_url(@about)
    assert_response :success
  end

  test "should get edit" do
    get edit_about_url(@about)
    assert_response :success
  end

  test "should update about" do
    patch about_url(@about), params: { about: {} }
    assert_redirected_to about_url(@about)
  end

  test "should destroy about" do
    assert_difference("About.count", -1) do
      delete about_url(@about)
    end

    assert_redirected_to abouts_url
  end
end
