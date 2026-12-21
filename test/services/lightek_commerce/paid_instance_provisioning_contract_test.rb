require "test_helper"

class PaidInstanceProvisioningContractTest < ActiveSupport::TestCase
  test "managed instance requires a configured plan" do
    product = LightekCommerce::Product.new(name: "Lightek website",
      slug: "lightek-website", price_cents: 2500, inventory_quantity: 10,
      product_type: "lightek_instance")
    refute product.valid?
    assert product.errors[:subscription_plan_id].present?
  end

  test "managed instance has no physical shipping charge" do
    item = Struct.new(:product).new(Struct.new(:product_type).new("lightek_instance"))
    order = Struct.new(:items, :shipping_quote).new([ item ], nil)
    assert_equal({}, LightekCommerce::StripeCheckout.shipping_parameters(order))
  end

  test "unpaid orders do not invoke customer provisioning" do
    order = Struct.new(:paid_at?, :status, :purpose).new(false, "pending_payment", "purchase")
    LightekCommerce::Order.stub(:find, order) do
      LightekCommerce::PaidInstanceProvisioning.stub(:call!, ->(**_) { flunk "Cloud provisioned before payment" }) do
        assert_nil LightekCommerce::PaidInstanceProvisioningJob.new.perform(123)
      end
    end
  end

  test "lock contention raises retryable error instead of dropping paid provisioning" do
    connection = Object.new
    def connection.select_value(_sql)
      false
    end
    ActiveRecord::Base.stub(:connection, connection) do
      assert_raises(LightekCommerce::PaidInstanceProvisioning::NotReady) do
        LightekCommerce::PaidInstanceProvisioningJob.new.perform(123)
      end
    end
  end
end
