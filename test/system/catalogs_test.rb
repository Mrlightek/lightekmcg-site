require "application_system_test_case"

class CatalogsTest < ApplicationSystemTestCase
  setup do
    sign_in_browser_user
    @catalog = catalogs(:one)
  end

  test "visiting the index" do
    visit catalogs_url
    assert_current_path marketplace_path
  end

  test "should create catalog" do
    visit new_catalog_url

    click_on "Create Catalog"

    assert_text "Catalog was successfully created"
    click_on "Back"
  end

  test "should update Catalog" do
    visit catalog_url(@catalog)
    click_on "Edit this catalog", match: :first

    click_on "Update Catalog"

    assert_text "Catalog was successfully updated"
    click_on "Back"
  end

  test "should destroy Catalog" do
    visit catalog_url(@catalog)
    assert_difference("Catalog.count", -1) do
      click_on "Destroy this catalog", match: :first
      assert_current_path marketplace_path
    end
  end
end
