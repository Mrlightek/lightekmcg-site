# frozen_string_literal: true

require "rails"
require "active_support/core_ext/numeric/bytes"
require "minitest/autorun"

class DiscountCsvAutoloadFixture < Rails::Application; end
module LightekCommerce; end

class CommerceDiscountCsvAutoloadTest < Minitest::Test
  def test_rails_loader_resolves_the_discount_csv_service
    root = File.expand_path("../..", __dir__)
    load File.join(root, "config/initializers/inflections.rb")

    loader = Rails.autoloaders.main
    services = File.join(root, "app/services/lightek_commerce")
    loader.push_dir(services, namespace: LightekCommerce)
    loader.setup
    loader.load_file(File.join(services, "discount_csv.rb"))

    assert_respond_to LightekCommerce::DiscountCSV, :import!
    assert_respond_to LightekCommerce::DiscountCSV, :export
  end
end
