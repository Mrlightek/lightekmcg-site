# frozen_string_literal: true

require "ostruct"
require "minitest/mock"

module AdParticipationFixture
  PASSWORD = "synthetic-ad-participation-password"
  ADS = DymondBank::BroadcastAdvertising
  REWARDS = ADS::Participation

  def participation_fixture
    raise "Synthetic fixture requires Rails test" unless Rails.env.test?

    steward = participation_user("super_admin")
    station, producer, advertiser, customer = Array.new(4) { participation_user("client") }
    site = DymondSite::Site.create!(tenant: station, name: "Synthetic ads", host: "rewards-#{SecureRandom.hex(6)}.example.test")
    network_site = DymondSite::Site.create!(tenant: advertiser, name: "Synthetic network", host: "network-#{SecureRandom.hex(6)}.example.test")
    network = Studio::Advertising::Network.create!(site: network_site, name: "Synthetic campaign")
    creative = StudioAsset.create!(name: "Test ad", owner: advertiser, site: network_site, kind: "video", status: "ready",
      request_key: SecureRandom.uuid, metadata: { duration: 5 })
    creative.proxy.attach(io: StringIO.new("synthetic fixture"), filename: "test.mp4", content_type: "video/mp4", identify: false)
    campaign = Studio::Advertising::Campaign.create!(network: network, asset: creative, blob_id: creative.proxy.blob.id,
      name: "Synthetic booked placement", seconds: 5, rate_cents: 1_000, network_bps: 1_000, producer_bps: 2_000, platform_bps: 3_000)
    placement = Studio::Advertising::Placement.create!(campaign: campaign, station_site: site, producer: producer,
      row_index: 0, delivered_at: Time.current, **campaign.split)
    payment = Studio::Advertising::Payment.reserve!(placement)
    payment.update!(state: "captured", captured_at: Time.current, charge_reference: "synthetic_#{SecureRandom.hex(8)}")
    bank_platform = DymondBank::Platform.create!(name: "Synthetic platform")
    source = DymondBank::Account.create!(accountable: bank_platform, account_type: "platform")
    destination = DymondBank::Account.create!(accountable: customer)
    deposit_key = "synthetic-ad-#{payment.public_key}"
    source.credit!(300, reference: deposit_key)
    deposit = source.transactions.create!(payable: payment, transaction_type: "charge", status: "succeeded", currency: "usd",
      amount_cents: 300, net_cents: 300, processor_name: "stripe", processor_ref: payment.charge_reference, idempotency_key: deposit_key)
    { steward: steward, site: site, customer: customer, source: source, destination: destination, deposit: deposit, payment: payment }
  end

  def participation_user(role)
    User.create!(role: role, first_name: "Synthetic", last_name: "Participant",
      email_address: "lfi-#{SecureRandom.hex(10)}@example.test", password: PASSWORD)
  end

  def fund_participation(fixture)
    payment = fixture.fetch(:payment)
    charge = OpenStruct.new(id: payment.charge_reference, paid: true, captured: true, disputed: false, amount_refunded: 0,
      balance_transaction: OpenStruct.new(net: 1_000, currency: "usd", status: "available"))
    ADS::Funding.stub(:load_intent!, OpenStruct.new(latest_charge: charge)) do
      REWARDS.fund!(actor: fixture.fetch(:steward), payment: payment, funding_transaction: fixture.fetch(:deposit),
        protected_cost_cents: 20, customer_bps: 5_000)
    end
  end

  def reserve_participation(fixture, pool, amount, request: SecureRandom.uuid, evidence: "synthetic:#{SecureRandom.hex(12)}")
    REWARDS.reserve!(actor: fixture.fetch(:steward), pool: pool, customer: fixture.fetch(:customer),
      account: fixture.fetch(:destination), amount_cents: amount, request_key: request, eligibility_key: evidence)
  end
end
