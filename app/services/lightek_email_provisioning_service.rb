class LightekEmailProvisioningService
  DOMAIN = ENV.fetch('LIGHTEK_EMAIL_DOMAIN', 'lightekmcg.com').freeze
  WORKSPACE_STORAGE_BYTES = 30_000_000_000
  class Unavailable < StandardError; end
  def self.domain!
    raise Unavailable, 'Member email is not open yet' unless LightekPwa::LaunchSettings.enabled?('member_mail_enabled')
    verified_domain!
  end
  def self.verified_domain!
    domain = LightekMail::Domain.find_by(name: DOMAIN)
    raise Unavailable, 'The Lightek mail domain must be verified by the platform owner' unless domain&.verified_at && domain.user.role == 'super_admin'
    domain
  end
  def self.provision_for!(user)
    # Old Susu entry points may call this before email confirmation. Do not
    # advertise a usable address when no real mailbox has been provisioned.
    return nil unless user.lightek_email_confirmed_at
    provision!(user, domain: domain!)
  end

  def self.provision_for_paid_agency!(user, expected_email:)
    provision!(user, domain: verified_domain!, expected_email: expected_email)
  end

  def self.provision!(user, domain:, expected_email: nil)
    account = nil
    domain.with_lock do
      user.with_lock do
        if expected_email
          unless user.email_address == expected_email && user.white_label? && user.access_active? && !user.password_setup_required?
            raise Unavailable, 'The verified agency owner has changed'
          end
          user.update!(lightek_email_confirmed_at: Time.current) unless user.lightek_email_confirmed_at?
        end
        account = LightekMail::Account.mailboxes.find_by(user: user, brand_member: true, domain: domain)
        storage_limit = workspace_subscriber?(user) ? WORKSPACE_STORAGE_BYTES : 250.megabytes
        unless account
          base = (user.full_name.presence || "member#{user.id}").parameterize(separator: '.').first(45)
          base = "member#{user.id}" if base.blank? || %w[admin administrator support postmaster abuse security hostmaster webmaster billing noreply].include?(base)
          suffix = 1
          loop do
            address = "#{base}#{suffix == 1 ? '' : suffix}@#{DOMAIN}"
            used = LightekMail::Account.where(address: address).or(LightekMail::Account.where(original_address: address)).exists? || User.where.not(id: user.id).exists?(lightek_email_address: address)
            unless used
              user.update!(lightek_email_address: address)
              account = LightekMail::Account.create!(user: user, domain: domain, address: address,
                display_name: user.full_name.first(120), enabled: true, brand_member: true,
                storage_limit: storage_limit, minute_limit: 2, hour_limit: 10, daily_limit: 20)
              break
            end
            suffix += 1
          end
        end
        if storage_limit == WORKSPACE_STORAGE_BYTES && account.storage_limit == 250.megabytes
          account.update!(storage_limit: storage_limit)
        end
      end
    end
    account.address
  end
  def self.workspace_subscriber?(user)
    return true if defined?(LightekPwa::Purchase) && LightekPwa::Purchase.table_exists? &&
      LightekPwa::Purchase.where(user: user).any?(&:entitled?)
    return false unless defined?(LightekCommerce::Installations) && LightekCommerce::Order.table_exists? &&
      LightekCommerce::Subscription.table_exists?

    LightekCommerce::Installations.scope_for(user).where(status: %w[paid fulfilled]).where.not(paid_at: nil)
      .includes(items: :product).any? do |order|
        subscription = order.commerce_subscription
        owner = order.hosting_owner_id ? order.hosting_owner_id == user.id : order.customer_email == user.email_address
        owner && subscription&.status == "active" && subscription.current_period_end&.future? &&
          order.items.one? && order.items.first.purchase_snapshot.to_h["workspace_seats"].to_i.positive?
      end
  end
  private_class_method :provision!, :workspace_subscriber?

  def self.confirm!(user)
    domain!.with_lock do
      user.update!(lightek_email_confirmed_at: Time.current)
      provision_for!(user)
    end
  end
end
