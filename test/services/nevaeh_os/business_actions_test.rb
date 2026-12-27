require "test_helper"

# Runs actual domain service transactions in a disposable Rails test DB.
# Provider event below is a synthetic authenticated-boundary fixture, not a charge.
class NevaehBusinessActionsTest < ActiveSupport::TestCase
  self.fixture_table_names = []
  include ActiveJob::TestHelper
  setup do
    raise "Test database required" unless Rails.env.test?
    @actor = user("merchant")
    @buyer = user("buyer")
    @other = user("foreign")
    @site = DymondSite::Site.create!(name: "Business pilot", host: "business-#{SecureRandom.hex(5)}.example.test", tenant: @actor)
    @foreign = DymondSite::Site.create!(name: "Foreign", host: "foreign-#{SecureRandom.hex(5)}.example.test", tenant: @other)
    @product = LightekCommerce::Product.create!(site: @site, slug: "detail", name: "Detailing", product_type: "service", billing_interval: "one_time", published: true, price_cents: 12500)
    @resource = LightekReservations::Resource.create!(site: @site, product: @product, name: "Detailing", kind: "service", published: true, timezone: "UTC", capacity: 1, duration_minutes: 60, notice_minutes: 0)
  end

  def user(label)
    User.create!(email_address: "#{label}-#{SecureRandom.hex(5)}@example.test", first_name: "Test", last_name: "Business", role: "client", password: SecureRandom.hex(24))
  end

  def call(key, values = nil, action_id: SecureRandom.random_number(1_000_000_000), **fields)
    values ||= fields
    command = NevaehOs::PlatformActions.command(key, values.stringify_keys)
    NevaehOs::PlatformActions.perform!(actor: @actor, command: command, action_id: action_id)
  end

  def converted_lead
    created = call("business.lead.create", site_id: @site.id, name: "Pilot buyer", company: "Pilot household", email: @buyer.email_address)
    lead = call("business.lead.status", site_id: @site.id, lead_id: created.fetch("lead_id"))
    qualified = call("business.lead.qualify", site_id: @site.id, lead_id: lead.fetch("lead_id"), lock_version: lead.fetch("lock_version"))
    call("business.lead.convert", site_id: @site.id, lead_id: qualified.fetch("lead_id"), lock_version: qualified.fetch("lock_version"),
      name: "Detailing", amount: "125.00", currency: "USD", close_on: Date.current.iso8601)
  end

  def booking_values(deal)
    { site_id: @site.id, lead_id: deal.fetch("lead_id"), opportunity_id: deal.fetch("opportunity_id"), resource_id: @resource.id,
      starts_at: 3.days.from_now.iso8601, expected_price_cents: @product.price_cents, confirmed: true }
  end

  test "CRM to booking to processor settlement and completed service on one order" do
    deal = converted_lead
    snapshot = call("business.workspace", site_id: @site.id)
    assert snapshot.fetch("customers").any? { |c| c.fetch("email") == @buyer.email_address }
    values = booking_values(deal)
    action_id = 123456789
    booked = call("business.booking.create", values, action_id: action_id)
    replay = call("business.booking.create", values, action_id: action_id)
    assert_equal booked.fetch("reservation_id"), replay.fetch("reservation_id")
    assert_equal booked.fetch("order_id"), replay.fetch("order_id")
    assert_equal "held", booked.fetch("reservation_status")
    refute booked.fetch("payment_verified")
    assert_raises(LightekReservations::Booking::Invalid) do
      call("business.booking.check_in", site_id: @site.id, reservation_id: booked.fetch("reservation_id"), confirmed: true)
    end
    order = LightekCommerce::Order.find(booked.fetch("order_id"))
    order.update!(payment_reference: "cs_test_business_#{order.id}")
    subtotal = order.subtotal_cents + order.buyer_fee_cents
    session = Stripe::StripeObject.construct_from({
      id: order.payment_reference, currency: "usd", mode: "payment", payment_status: "paid", status: "complete",
      metadata: { lightek_commerce_order_id: order.id.to_s, lightek_site_id: @site.id.to_s, lightek_host_key: order.payment_namespace },
      amount_subtotal: subtotal, amount_total: subtotal, total_details: { amount_tax: 0, amount_shipping: 0 }
    })
    event = Struct.new(:type, :data).new("checkout.session.completed", Struct.new(:object).new(session))
    # Shared callback dispatch after signature verification; no Stripe network call.
    DymondBank::StripeWebhookService.process!(event)
    DymondBank::StripeWebhookService.process!(event)
    paid = call("business.booking.status", site_id: @site.id, reservation_id: booked.fetch("reservation_id"))
    assert paid.fetch("payment_verified")
    assert_equal "confirmed", paid.fetch("reservation_status")
    call("business.booking.check_in", site_id: @site.id, reservation_id: booked.fetch("reservation_id"), confirmed: true)
    done = call("business.booking.complete", site_id: @site.id, reservation_id: booked.fetch("reservation_id"), confirmed: true)
    assert_equal "completed", done.fetch("reservation_status")
    assert_equal "fulfilled", done.fetch("order_status")
    assert_equal order.id, done.fetch("order_id")
    assert_equal "fulfilled", call("business.order.status", site_id: @site.id, order_id: order.id).fetch("order_status")
  end

  test "foreign site and unknown action rejected" do
    assert_raises(ActiveRecord::RecordNotFound) { call("business.workspace", site_id: @foreign.id) }
    assert_raises(ArgumentError) { call("business.order.mark_paid", site_id: @site.id, order_id: 1) }
  end

  test "issued quote prevents a second order via business booking" do
    deal = converted_lead
    draft = call("business.quote.draft", site_id: @site.id, opportunity_id: deal.fetch("opportunity_id"),
      title: "Detailing quote", customer_email: @buyer.email_address, expires_on: (Date.current + 5).iso8601, quantities: { @product.id.to_s=>1 })
    call("business.quote.issue", site_id: @site.id, quote_id: draft.fetch("quote_id"), lock_version: draft.fetch("lock_version"))
    assert_no_difference("LightekCommerce::Order.count") do
      assert_raises(ArgumentError) { call("business.booking.create", booking_values(deal)) }
    end
  end
end
