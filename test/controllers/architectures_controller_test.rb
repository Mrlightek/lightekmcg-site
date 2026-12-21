require "test_helper"

class ArchitecturesControllerTest < ActionDispatch::IntegrationTest
  setup do
    password = SecureRandom.hex(20)
    user = User.create!(email_address: "web-#{SecureRandom.hex(8)}@example.test",
      first_name: "Website", last_name: "Tester", role: "client", password: password)
    sign_in_website_user(user, password)
    @architecture = architectures(:one)
  end

  test "should get index" do
    get architectures_url
    assert_response :success
  end

  test "should get new" do
    get new_architecture_url
    assert_response :success
  end

  test "should create architecture" do
    assert_difference("Architecture.count") do
      post architectures_url, params: { architecture: {} }
    end

    assert_redirected_to architecture_url(Architecture.last)
  end

  test "should show architecture" do
    get architecture_url(@architecture)
    assert_response :success
  end

  test "should get edit" do
    get edit_architecture_url(@architecture)
    assert_response :success
  end

  test "should update architecture" do
    patch architecture_url(@architecture), params: { architecture: {} }
    assert_redirected_to architecture_url(@architecture)
  end

  test "should destroy architecture" do
    assert_difference("Architecture.count", -1) do
      delete architecture_url(@architecture)
    end

    assert_redirected_to architectures_url
  end
end
