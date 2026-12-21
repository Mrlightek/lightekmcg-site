require "test_helper"
require "capybara"
require "capybara/selenium/driver_specializations/chrome_driver"

# Capybara 3.40 uses a wildcard origin when resetting Chrome. Newer Chrome
# rejects it. Dispose of that browser profile to preserve session isolation.
module ChromeSystemTestReset
  def reset!
    super
  rescue Selenium::WebDriver::Error::InvalidArgumentError => error
    raise unless error.message.include?("* is not a valid URL")

    quit
  end
end

if Capybara::VERSION == "3.40.0"
  Capybara::Selenium::Driver::ChromeDriver.prepend(ChromeSystemTestReset)
end

class ApplicationSystemTestCase < ActionDispatch::SystemTestCase
  driven_by :selenium, using: :headless_chrome, screen_size: [ 1400, 1400 ]
  def sign_in_browser_user
    password = SecureRandom.hex(20)
    user = User.create!(email_address: "browser-#{SecureRandom.hex(8)}@example.test",
      first_name: "Browser", last_name: "Tester", role: "client", password: password)
    visit new_session_path
    find("input[name=email_address]").set(user.email_address)
    find("input[name=password]").set(password).send_keys(:enter)
    assert_no_current_path new_session_path
  end
end
