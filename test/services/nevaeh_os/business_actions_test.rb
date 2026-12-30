require "test_helper"

# Runs actual domain service transactions in a disposable Rails test DB.
# Provider events are signed with a throwaway secret and posted to the actual
# Dymond Bank engine callback. No network charge or real Vault access.
require "openssl"
class NevaehBusinessActionsTest < ActionDispatch::IntegrationTest
  self.fixture_table_names = []
  include ActiveJob::TestHelper
  setup do
    raise "Test database required" unless Rails.env.test?
    @password = SecureRandom.hex(24)
    @actor = user("merchant")
    @buyer = user("buyer")
    @other = user("foreign")
    @site = DymondSite::Site.create!(name: "Business pilot", host: "business-#{SecureRandom.hex(5)}.example.test", tenant: @actor)
    @foreign = DymondSite::Site.create!(name: "Foreign", host: "foreign-#{SecureRandom.hex(5)}.example.test", tenant: @other)
    @product = LightekCommerce::Product.create!(site: @site, slug: "detail", name: "Detailing", product_type: "service", billing_interval: "one_time", published: true, price_cents: 12500)
    @resource = LightekReservations::Resource.create!(site: @site, product: @product, name: "Detailing", kind: "service", published: true, timezone: "UTC", capacity: 1, duration_minutes: 60, notice_minutes: 0)
  end

  def user(label)
    User.create!(email_address: "#{label}-#{SecureRandom.hex(5)}@example.test", first_name: "Test", last_name: "Business", role: "client", password: @password)
  end

  def call(key, values = nil, action_id: SecureRandom.random_number(1_000_000_000), **fields)
    values ||= fields
    command = NevaehOs::PlatformActions.command(key, values.stringify_keys)
    return NevaehOs::PlatformActions.perform!(actor: @actor, command: command, action_id: action_id) unless @dispatch_workflow

    @request_keys ||= {}
    request_key = @request_keys[action_id] ||= "business-#{SecureRandom.uuid}"
    action = NevaehOs::Dispatch.submit!(actor: @actor, command: command, request_key: request_key)
    assert DymondDispatch::WorkItem.exists?(subject_type: "NevaehOsAction", subject_id: action.id, kind: NevaehOs::Dispatch::CAPABILITY)
    NevaehOs::Worker.perform("execute", { "action_id"=>action.id })
    receipt = NevaehOs::Receipts.for(action.reload)
    assert_equal "completed", receipt.fetch(:status)
    receipt.fetch(:result)
  end

  def converted_lead
    created = call("business.lead.create", site_id: @site.id, name: "Pilot buyer", company: "Pilot household", email: @buyer.email_address)
    lead = call("business.lead.status", site_id: @site.id, lead_id: created.fetch("lead_id"))
    qualified = call("business.lead.qualify", site_id: @site.id, lead_id: lead.fetch("lead_id"), lock_version: lead.fetch("lock_version"))
    call("business.lead.convert", site_id: @site.id, lead_id: qualified.fetch("lead_id"), lock_version: qualified.fetch("lock_version"),
      name: "Detailing", amount: "125.00", currency: "USD", close_on: Date.current.iso8601)
  end

  def booking_values(deal)
    day = Date.current + 3
    slots = call("business.booking.slots", site_id: @site.id, resource_id: @resource.id, date: day.iso8601).fetch("slots")
    assert slots.any?, "Published service must have an available slot"
    { site_id: @site.id, lead_id: deal.fetch("lead_id"), opportunity_id: deal.fetch("opportunity_id"), resource_id: @resource.id,
      starts_at: slots.first, expected_price_cents: @product.price_cents, confirmed: true }
  end

  test "CRM to booking to processor settlement and completed service on one order" do
    @dispatch_workflow = true
    deal = converted_lead
    snapshot = call("business.workspace", site_id: @site.id)
    assert snapshot.fetch("customers").any? { |c| c.fetch("email") == @buyer.email_address }
    values = booking_values(deal)
    action_id = 123456789
    booked = call("business.booking.create", values, action_id: action_id)
    canonical_action = NevaehOsAction.find_by!(user: @actor, request_key: @request_keys.fetch(action_id))
    assert_no_difference("LightekCommerce::Order.count") do
      canonical_replay = NevaehOs::PlatformActions.perform!(actor: @actor, command: canonical_action.command, action_id: canonical_action.id)
      assert_equal booked.fetch("reservation_id"), canonical_replay.fetch("reservation_id")
    end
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
    session = {
      id: order.payment_reference, object: "checkout.session", livemode: false, currency: "usd", mode: "payment", payment_status: "paid", status: "complete",
      metadata: { lightek_commerce_order_id: order.id.to_s, lightek_site_id: @site.id.to_s, lightek_host_key: order.payment_namespace },
      amount_subtotal: subtotal, amount_total: subtotal, total_details: { amount_tax: 0, amount_shipping: 0 }
    }
    secret = SecureRandom.hex(32)
    payload = { id: "evt_test_business_#{order.id}", object: "event", livemode: false,
      type: "checkout.session.completed", data: { object: session } }.to_json
    # Exercise the canonical mounted Dymond Bank route, not the legacy
    # Commerce endpoint. Only the credential provider is substituted.
    DymondBank::StripeCredentials.stub(:webhook_secret, secret) do
      post_stripe(payload, stripe_signature(payload, "wrong-secret"))
      assert_response :unauthorized
      assert_equal "pending_payment", order.reload.status

      wrong_total = session.merge(amount_total: subtotal + 1)
      wrong_payload = { id: "evt_test_business_wrong_#{order.id}", object: "event", livemode: false,
        type: "checkout.session.completed", data: { object: wrong_total } }.to_json
      post_stripe(wrong_payload, stripe_signature(wrong_payload, secret))
      assert_response :unprocessable_entity
      assert_equal "pending_payment", order.reload.status
      assert_equal "held", LightekReservations::Reservation.find(booked.fetch("reservation_id")).status

      post_stripe(payload, stripe_signature(payload, secret))
      assert_response :ok
      assert_equal true, JSON.parse(response.body).fetch("received")
      paid_at = order.reload.paid_at
      assert paid_at
      assert_equal subtotal, order.total_cents
      assert_no_difference("LightekCommerce::Order.count") do
        post_stripe(payload, stripe_signature(payload, secret))
        assert_response :ok
      end
      assert_equal paid_at, order.reload.paid_at
    end
    paid_at = order.reload.paid_at
    paid = call("business.booking.status", site_id: @site.id, reservation_id: booked.fetch("reservation_id"))
    assert paid.fetch("payment_verified")
    assert_equal "confirmed", paid.fetch("reservation_status")
    call("business.booking.check_in", site_id: @site.id, reservation_id: booked.fetch("reservation_id"), confirmed: true)
    done = call("business.booking.complete", site_id: @site.id, reservation_id: booked.fetch("reservation_id"), confirmed: true)
    assert_equal "completed", done.fetch("reservation_status")
    assert_equal "fulfilled", done.fetch("order_status")
    assert_equal order.id, done.fetch("order_id")
    assert_equal done.fetch("reference"), order.reload.fulfillment_reference
    assert_equal paid_at, order.paid_at
    assert_equal subtotal, done.fetch("total_cents")
    assert_equal "fulfilled", call("business.order.status", site_id: @site.id, order_id: order.id).fetch("order_status")
  end

  def post_stripe(payload, signature)
    post "/billing/webhooks/stripe", params: payload,
      headers: { "CONTENT_TYPE"=>"application/json", "Stripe-Signature"=>signature }
  end

  def stripe_signature(payload, secret)
    timestamp = Time.current.to_i
    digest = OpenSSL::HMAC.hexdigest("SHA256", secret, "#{timestamp}.#{payload}")
    "t=#{timestamp},v1=#{digest}"
  end

  test "saved Nevaeh dispatch and worker persist a real receipt and replay the same request" do
    command = NevaehOs::PlatformActions.command("business.lead.create", {
      "site_id"=>@site.id, "name"=>"Queued buyer", "company"=>"Queued business", "email"=>@buyer.email_address })
    request_key = "business-#{SecureRandom.uuid}"
    action = NevaehOs::Dispatch.submit!(actor: @actor, command: command, request_key: request_key)
    assert action.persisted?
    work_item = DymondDispatch::WorkItem.find_by!(subject_type: "NevaehOsAction", subject_id: action.id, kind: NevaehOs::Dispatch::CAPABILITY)
    assert work_item.persisted?
    assert_difference("LightekSales::Lead.count", 1) do
      NevaehOs::Worker.perform("execute", { "action_id"=>action.id })
    end
    receipt = NevaehOs::Receipts.for(action.reload)
    assert_equal "completed", receipt.fetch(:status)
    assert_equal @site.id, LightekSales::Lead.find(receipt.fetch(:result).fetch("lead_id")).site_id
    assert_no_difference("LightekSales::Lead.count") do
      replay = NevaehOs::Dispatch.submit!(actor: @actor, command: command, request_key: request_key)
      assert_equal action.id, replay.id
      assert_equal receipt.fetch(:result), NevaehOs::Worker.perform("execute", { "action_id"=>replay.id })
    end
  end

  test "native session requires authentication and CSRF and authorizes receipts" do
    controller = Api::Nevaeh::BusinessController
    previous = controller.allow_forgery_protection
    controller.allow_forgery_protection = true
    https!
    get "/api/nevaeh/business/session", headers: { "ACCEPT"=>"application/json" }
    assert_response :redirect
    sign_in_website_user(@actor, @password)
    get "/api/nevaeh/business/session", headers: { "ACCEPT"=>"application/json" }
    assert_response :ok
    handshake = JSON.parse(response.body)
    assert_equal @actor.id, handshake.fetch("actor_id")
    assert_equal true, handshake.fetch("authenticated")
    csrf = handshake.fetch("csrf_token")
    assert csrf.present?
    request_key = "business-#{SecureRandom.uuid}"
    request = { request_key: request_key, capability: "business.sites", payload: {} }
    assert_no_difference("NevaehOsAction.count") do
      post "/api/nevaeh/business/execute", params: request, as: :json
      assert_response :forbidden
    end
    headers = { "X-CSRF-Token"=>csrf }
    post "/api/nevaeh/business/execute", params: request, headers: headers, as: :json
    assert_response :accepted
    submitted = JSON.parse(response.body)
    action = NevaehOsAction.find(submitted.fetch("action_id"))
    assert_equal @actor.id, action.user_id
    NevaehOs::Worker.perform("execute", { "action_id"=>action.id })
    post "/api/nevaeh/business/execute", params: { request_key: request_key, capability: "business.receipt" }, headers: headers, as: :json
    assert_response :ok
    receipt = JSON.parse(response.body)
    assert_equal "completed", receipt.fetch("status")
    assert_equal request_key, receipt.fetch("request_key")
    sites = receipt.fetch("result").fetch("sites").map { |row| row.fetch("id") }
    assert_includes sites, @site.id
    refute_includes sites, @foreign.id
  ensure
    controller.allow_forgery_protection = previous
  end

  test "changed service price cannot create a booking order" do
    values = booking_values(converted_lead)
    @product.update!(price_cents: @product.price_cents + 100)
    assert_no_difference("LightekCommerce::Order.count") do
      assert_raises(LightekReservations::Booking::Invalid) { call("business.booking.create", values) }
    end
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
