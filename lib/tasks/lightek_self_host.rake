# frozen_string_literal: true

namespace :lightek do
  namespace :self_host do
    desc "Issue a release license for a verified paid Lightek self-hosted order"
    task issue_license: :environment do
      require Rails.root.join("packages/lightek-installer/lib/lightek_installer/license")

      order_id = Integer(ENV.fetch("ORDER_ID"), 10)
      product_id = Integer(ENV.fetch("LIGHTEK_SELF_HOST_PRODUCT_ID"), 10)
      private_key = OpenSSL::PKey.read(File.binread(ENV.fetch("LIGHTEK_SELF_HOST_SIGNING_KEY_FILE")))
      raise "Use an Ed25519 signing key" unless private_key.oid == "ED25519"

      order = LightekCommerce::Order.visible.find(order_id)
      order.with_lock do
        item = order.items.sole
        product = item.product
        valid = order.payment_provider == "stripe" && order.payment_reference.present? &&
          order.paid_at? && order.total_cents.positive? && %w[paid fulfilled].include?(order.status) &&
          !order.refunds.exists? && item.quantity == 1 && item.unit_price_cents.positive? &&
          product.id == product_id && product.product_type == "digital" && product.billing_interval == "one_time" &&
          product.site_id == order.site_id && order.site.tenant&.role == "super_admin"
        raise "Order does not contain a verified paid Lightek self-hosted license purchase" unless valid

        license = LightekInstaller::License.issue(private_key, order_id: order.id,
          domain: LightekSettings::SiteDomain.public_hostname!(ENV.fetch("LIGHTEK_SELF_HOST_DOMAIN")),
          image: ENV.fetch("LIGHTEK_SELF_HOST_IMAGE"))
        File.open(ENV.fetch("LIGHTEK_SELF_HOST_LICENSE_OUTPUT"), File::WRONLY | File::CREAT | File::EXCL, 0o600) do |file|
          file.puts(license)
        end
      end
      puts "Signed release license issued for order #{order.id}."
    end
  end
end
