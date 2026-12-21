require "application_system_test_case"

class SupportsTest < ApplicationSystemTestCase
  setup do
    sign_in_browser_user
    visit supports_path
  end

  test "support hub loads ticket categories" do
    assert_selector "#view-hub.active .cat-card", minimum: 1
  end

  test "switch between personal tickets and knowledge base" do
    click_button "MY TICKETS", exact: true
    assert_selector "#view-tracker.active"
    click_button "KNOWLEDGE BASE", exact: true
    assert_selector "#view-hub.active"
  end

  test "cancel composing before submission" do
    first(".cat-card").click
    assert_selector "#ticket-subject"
    click_button "ALL CATEGORIES"
    assert_selector "#view-hub.active"
  end

  test "submit and reopen a ticket" do
    title = "Website support #{SecureRandom.hex(4)}"
    first(".cat-card").click
    fill_in "ticket-subject", with: title
    fill_in "ticket-desc", with: "Please help me locate my current website settings."
    find("button.submit-btn").click
    assert_selector "#view-confirm.active"
    assert Marlon::Ticket.exists?(title: title)
    visit supports_path
    click_button "MY TICKETS", exact: true
    assert_text title
  end
end
