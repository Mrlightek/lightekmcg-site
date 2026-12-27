# frozen_string_literal: true

require "digest"

module NevaehOs
  # Native business presentation binds to the SAME platform actions and domain
  # records as the Dashboard. No new order, customer, catalog or ledger model.
  module BusinessActions
    SALES = {
      "business.lead.create" => "sales.lead.create",
      "business.lead.status" => "sales.lead.status",
      "business.lead.convert" => "sales.lead.convert",
      "business.quote.draft" => "sales.quote.draft",
      "business.quote.issue" => "sales.quote.issue",
      "business.quote.status" => "sales.quote.status",
      "business.order.status" => "commerce.order.status",
      "business.booking.slots" => "reservations.availability.list"
    }.freeze
    INPUTS = {
      "business.sites" => {},
      "business.workspace" => { "site_id"=>:id },
      "business.lead.create" => { "site_id"=>:id, "name"=>160, "company"=>160, "email"=>254 },
      "business.lead.status" => { "site_id"=>:id, "lead_id"=>:id },
      "business.lead.qualify" => { "site_id"=>:id, "lead_id"=>:id, "lock_version"=>:version },
      "business.lead.convert" => { "site_id"=>:id, "lead_id"=>:id, "lock_version"=>:version, "name"=>160, "amount"=>:amount, "currency"=>3, "close_on"=>:date },
      "business.quote.draft" => { "site_id"=>:id, "opportunity_id"=>:id, "title"=>160, "customer_email"=>254, "expires_on"=>:date, "quantities"=>:quote_quantities },
      "business.quote.issue" => { "site_id"=>:id, "quote_id"=>:id, "lock_version"=>:version },
      "business.quote.status" => { "site_id"=>:id, "quote_id"=>:id },
      "business.booking.slots" => { "site_id"=>:id, "resource_id"=>:id, "date"=>:date },
      "business.booking.create" => { "site_id"=>:id, "lead_id"=>:id, "opportunity_id"=>:id, "resource_id"=>:id, "starts_at"=>40, "expected_price_cents"=>:version, "confirmed"=>:confirmation },
      "business.booking.status" => { "site_id"=>:id, "reservation_id"=>:id },
      "business.booking.check_in" => { "site_id"=>:id, "reservation_id"=>:id, "confirmed"=>:confirmation },
      "business.booking.complete" => { "site_id"=>:id, "reservation_id"=>:id, "confirmed"=>:confirmation },
      "business.order.status" => { "site_id"=>:id, "order_id"=>:id }
    }.transform_values(&:freeze).freeze
    ROLES = %w[super_admin admin white_label client].freeze

    module_function

    def sites(actor)
      raise ArgumentError, "Business operator access required" unless ROLES.include?(actor.role) && LightekPeople::LifecycleAccess.active?(actor)
      owned = LightekSettings::WebsiteIdentity.sites_for(actor)
      LightekSales::Access.sites_for(actor).where(id: owned.select(:id))
    end

    def site!(actor, id)
      site = sites(actor).find(id)
      # A disabled package must remain disabled even when reached from native UI.
      %w[commerce reservations marketing].each do |feature|
        LightekAgency::PackagePolicy.authorize!(actor, feature)
        LightekAgency::PackagePolicy.authorize!(site.tenant, feature)
      end
      site
    end

    def resources(site)
      # Pilot supports ordinary, published, one-time service bookings only.
      LightekReservations::Resource.available.where(site: site, kind: "service")
        .where(product_id: LightekCommerce::Product.where(site: site, published: true, product_type: "service", billing_interval: "one_time", currency: "usd").where("price_cents > 0").select(:id))
        .where.not(id: LightekSessions::Room.where(purpose: "production").select(:resource_id))
    end

    def booking!(site, id)
      LightekReservations::Reservation.joins(:resource)
        .where(lightek_reservation_resources: { site_id: site.id }).find(id).tap do |booking|
        raise ArgumentError, "Only ordinary service appointments are supported" if booking.package_snapshot["kind"] != "service" || booking.order&.site_id != site.id ||
          (defined?(ItServices::CompletedAppointmentSettlement) && ItServices::CompletedAppointmentSettlement.required?(booking))
      end
    end

    def mapped_command(key, values)
      PlatformActions.command(SALES.fetch(key), values)
    end

    def authorize!(actor, key, values)
      return sites(actor) if key == "business.sites"
      site = site!(actor, values.fetch("site_id"))
      if SALES.key?(key)
        resources(site).find(values.fetch("resource_id")) if key == "business.booking.slots"
        target = PlatformActions.authorize!(actor, mapped_command(key, values))
        return target
      end
      case key
      when "business.workspace" then site
      when "business.lead.qualify"
        LightekSales::Workspace.new(actor: actor, site: site).find("lead", values.fetch("lead_id"))
      when "business.booking.create"
        lead = LightekSales::Workspace.new(actor: actor, site: site).find("lead", values.fetch("lead_id"))
        raise ArgumentError, "Choose a converted lead and its own opportunity" unless lead.converted_at? && lead.opportunity_id.to_s == values.fetch("opportunity_id").to_s
        resources(site).find(values.fetch("resource_id"))
        site
      when "business.booking.status", "business.booking.check_in", "business.booking.complete"
        booking!(site, values.fetch("reservation_id"))
      else
        raise ArgumentError, "Unknown business action"
      end
    end

    def perform!(actor, key, values, action_id:)
      target = authorize!(actor, key, values)
      feature = case key
      when "business.lead.create", "business.lead.qualify", "business.lead.convert" then "marketing"
      when "business.quote.draft", "business.quote.issue" then "commerce"
      when "business.booking.create", "business.booking.check_in", "business.booking.complete" then "reservations"
      end
      usage = feature && actor.role != "super_admin" ? LightekAgency::PackagePolicy.reserve_write!(user: actor, feature: feature) : []
      begin
        execute!(actor, key, values, target, action_id)
      rescue StandardError
        LightekAgency::PackagePolicy.release_write!(usage)
        raise
      end
    end

    def execute!(actor, key, values, target, action_id)
      return PlatformActions.perform!(actor: actor, command: mapped_command(key, values), action_id: action_id) if SALES.key?(key)
      case key
      when "business.sites"
        { "sites"=>target.order(:name, :id).limit(100).filter_map do |site|
          begin
            site!(actor, site.id)
            { "id"=>site.id, "name"=>site.name, "host"=>site.host }
          rescue LightekAgency::PackagePolicy::Denied
            nil
          end
        end }
      when "business.workspace"
        workspace(actor, target)
      when "business.lead.qualify"
        raise ArgumentError, "Only an active lead may be qualified" unless %w[new contacted qualified].include?(target.status)
        lead = LightekSales::Workspace.new(actor: actor, site: target.site).save!("lead", { "status"=>"qualified" },
          id: target.id, lock_version: values.fetch("lock_version"))
        PlatformActions.lead_receipt(lead)
      when "business.booking.create"
        reserve!(actor, target, values, action_id)
      when "business.booking.status"
        booking_receipt(target)
      when "business.booking.check_in", "business.booking.complete"
        state = key.end_with?("check_in") ? "checked_in" : "completed"
        LightekReservations::Booking.transition!(reservation: target, actor: actor, status: state) unless target.status == state
        booking_receipt(target.reload)
      end
    end

    def workspace(actor, site)
      sales = LightekSales::Workspace.new(actor: actor, site: site)
      sales.revalidate!
      {
        "site_id"=>site.id, "site_name"=>site.name,
        "customers"=>sales.scope("contact").order(:id).limit(50).map { |c| { "id"=>c.id, "name"=>c.name, "email"=>c.email } },
        "leads"=>sales.scope("lead").order(id: :desc).limit(50).map { |l| { "id"=>l.id, "name"=>l.name, "email"=>l.email, "status"=>l.status, "lock_version"=>l.lock_version, "opportunity_id"=>l.opportunity_id } },
        "opportunities"=>sales.scope("opportunity").order(id: :desc).limit(50).map { |o| { "id"=>o.id, "name"=>o.name, "stage"=>o.stage, "contact_id"=>o.contact_id } },
        "quotes"=>LightekSales::Quote.where(site: site).order(id: :desc).limit(50).map { |q| { "id"=>q.id, "title"=>q.title, "status"=>q.status, "lock_version"=>q.lock_version, "order_id"=>q.order_id, "total_cents"=>q.total_cents } },
        "products"=>LightekCommerce::Product.where(site: site, published: true, product_type: "service", billing_interval: "one_time", currency: "usd").order(:name).limit(50).map { |p| { "id"=>p.id, "name"=>p.name, "price_cents"=>p.price_cents } },
        "resources"=>resources(site).includes(:product).limit(50).map { |r| { "id"=>r.id, "name"=>r.name, "price_cents"=>r.price_cents, "timezone"=>r.timezone } },
        "bookings"=>LightekReservations::Reservation.joins(:resource).where(lightek_reservation_resources: { site_id: site.id }).where(resource_id: resources(site).select(:id)).includes(:order).order(id: :desc).limit(50).map { |r| booking_receipt(r) },
        "orders"=>LightekCommerce::Order.visible.where(site: site).order(id: :desc).limit(50).map { |o| { "id"=>o.id, "status"=>o.status, "total_cents"=>o.total_cents, "paid_at"=>o.paid_at&.iso8601 } }
      }
    end

    def reserve!(actor, site, values, action_id)
      site.with_lock do
        site!(actor.reload, site.id)
        sales = LightekSales::Workspace.new(actor: actor, site: site)
        lead = sales.find("lead", values.fetch("lead_id"))
        raise ArgumentError, "Lead is not linked to the selected opportunity" unless lead.converted_at? && lead.opportunity_id.to_s == values.fetch("opportunity_id").to_s
        # A quote checkout creates its own separate order. Never create a second
        # order for that quote; this pilot is a distinct booking sales path.
        if LightekSales::Quote.where(site: site, opportunity_id: lead.opportunity_id, status: %w[issued accepted]).exists?
          raise ArgumentError, "This deal already has an issued or accepted quote. Use its checkout instead."
        end
        resource = resources(site).find(values.fetch("resource_id"))
        raise ArgumentError, "Service price changed; refresh and review" unless resource.price_cents.to_s == values.fetch("expected_price_cents").to_s
        customer = User.find_by(email_address: lead.email)
        raise ArgumentError, "The customer must have an active Lightek account" unless customer && LightekPeople::LifecycleAccess.active?(customer)
        hex = Digest::SHA256.hexdigest("lightek-business-booking:#{action_id}")[0, 32]
        checkout_key = [hex[0, 8], hex[8, 4], hex[12, 4], hex[16, 4], hex[20, 12]].join("-")
        booking = LightekReservations::Booking.reserve!(customer: customer, resource: resource,
          starts_at: values.fetch("starts_at"), checkout_key: checkout_key, quantity: 1)
        booking_receipt(booking).merge("lead_id"=>lead.id, "opportunity_id"=>lead.opportunity_id)
      end
    end

    def booking_receipt(booking)
      order = booking.order
      { "reservation_id"=>booking.id, "reference"=>booking.reference, "reservation_status"=>booking.status,
        "experience"=>booking.package_snapshot["name"], "starts_at"=>booking.starts_at.iso8601,
        "ends_at"=>booking.ends_at.iso8601, "order_id"=>order&.id, "order_status"=>order&.status,
        "paid_at"=>order&.paid_at&.iso8601, "paid"=>!!booking.paid?,
        "payment_verified"=>!!booking.paid?, "total_cents"=>order&.total_cents }
    end
  end
end
