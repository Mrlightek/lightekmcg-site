require "active_support/core_ext/integer/time"

Rails.application.configure do
# Prepare the ingress controller used to receive mail
# config.action_mailbox.ingress = :relay

# Settings specified here will take precedence over those in config/application.rb.

# Postfix server for Action Mailbox
config.action_mailbox.ingress = :postfix

  # Configure Action Mailbox to expect this password from Postfix
  config.action_mailbox.ingress = :relay

  # Code is not reloaded between requests.
  config.enable_reloading = false

  # Eager load code on boot for better performance and memory savings (ignored by Rake tasks).
  config.eager_load = true

  # Full error reports are disabled.
  config.consider_all_requests_local = false

  # Turn on fragment caching in view templates.
  config.action_controller.perform_caching = true

  # Cache assets for far-future expiry since they are all digest stamped.
  config.public_file_server.headers = { "cache-control" => "public, max-age=#{1.year.to_i}" }

  # Enable serving of images, stylesheets, and JavaScripts from an asset server.
  # config.asset_host = "http://assets.example.com"

  # Store uploaded files on the local file system (see config/storage.yml for options).
  config.active_storage.service = :local

  # Assume all access to the app is happening through a SSL-terminating reverse proxy.
  config.assume_ssl = true

  # Force all access to the app over SSL, use Strict-Transport-Security, and use secure cookies.
  config.force_ssl = true

  # Skip http-to-https redirect for the default health check endpoint.
  # config.ssl_options = { redirect: { exclude: ->(request) { request.path == "/up" } } }

  # Log to STDOUT with the current request id as a default log tag.
  config.log_tags = [ :request_id ]
  config.logger   = ActiveSupport::TaggedLogging.logger(STDOUT)

  # Change to "debug" to log everything (including potentially personally-identifiable information!)
  config.log_level = ENV.fetch("RAILS_LOG_LEVEL", "info")

  # Prevent health checks from clogging up the logs.
  config.silence_healthcheck_path = "/up"

  # Don't log any deprecations.
  config.active_support.report_deprecations = false

  # Replace the default in-process memory cache store with a durable alternative.
  config.cache_store = :redis_cache_store, {
  url: ENV.fetch("REDIS_URL"),
  namespace: "lightekmcg-site-cache"
}

  # Replace the default in-process and non-durable queuing backend for Active Job.
  config.active_job.queue_adapter = :sidekiq

  # Ignore bad email addresses and do not raise email delivery errors.
  # Set this to true and configure the email server for immediate delivery to raise delivery errors.
  # config.action_mailer.raise_delivery_errors = false

  # Set host to be used by links generated in mailer templates.
  config.action_mailer.default_url_options = { host: "example.com" }

  # Specify outgoing SMTP server. Remember to add smtp/* credentials via rails credentials:edit.
  # config.action_mailer.smtp_settings = {
  #   user_name: Rails.application.credentials.dig(:smtp, :user_name),
  #   password: Rails.application.credentials.dig(:smtp, :password),
  #   address: "smtp.example.com",
  #   port: 587,
  #   authentication: :plain
  # }

  # Enable locale fallbacks for I18n (makes lookups for any locale fall back to
  # the I18n.default_locale when a translation cannot be found).
  config.i18n.fallbacks = true

  # Do not dump schema after migrations.
  config.active_record.dump_schema_after_migration = false

  # Only use :id for inspections in production.
  config.active_record.attributes_for_inspect = [ :id ]

  # Enable DNS rebinding protection and other `Host` header attacks.
  # config.hosts = [
  #   "example.com",     # Allow requests from example.com
  #   /.*\.example\.com/ # Allow requests from subdomains like `www.example.com`
  # ]
  #
  # Skip DNS rebinding protection for the default health check endpoint.
  # config.host_authorization = { exclude: ->(request) { request.path == "/up" } }

  # SUSU / TRANSACTIONAL MAIL DELIVERY
  #
  # Native SMTP reuses Lightek Mail transport; the HTTPS client relay uses Vault.
  # MAIL_DELIVERY_METHOD is configuration only; it contains no credentials.
  # Legacy gmail_api selections migrate to the existing Lightek SMTP transport.
  # Keep explicit HTTPS client relay and custom SMTP installations supported.
  case ENV.fetch("MAIL_DELIVERY_METHOD", "lightek_smtp")
  when "test"
    raise ArgumentError, "The test mail adapter is only available on a staging target or local Cloud OS lab" unless ENV["LIGHTEK_RELEASE_ASSURANCE_TARGET"] == "1" || ENV["LIGHTEK_CLOUD_OS_LOCAL_LAB"] == "1"

    config.action_mailer.delivery_method = :test
    config.action_mailer.perform_deliveries = false
  when "lightek_smtp", "gmail_api"
    config.action_mailer.delivery_method = :lightek_smtp
    config.action_mailer.perform_deliveries = true
    config.action_mailer.raise_delivery_errors = true
  when "lightek_https"
    config.action_mailer.delivery_method = :lightek_https
    config.action_mailer.perform_deliveries = true
    config.action_mailer.raise_delivery_errors = true
  when "smtp"
    config.action_mailer.delivery_method = :smtp
    config.action_mailer.perform_deliveries = true
    config.action_mailer.raise_delivery_errors = true
    config.action_mailer.smtp_settings = {
      address: ENV.fetch("SMTP_ADDRESS"),
      port: ENV.fetch("SMTP_PORT", "587").to_i,
      domain: ENV.fetch("SMTP_DOMAIN", "lightekmcg.com"),
      user_name: ENV["SMTP_USERNAME"],
      password: ENV["SMTP_PASSWORD"],
      authentication: ENV.fetch("SMTP_AUTHENTICATION", "plain"),
      enable_starttls_auto: ENV.fetch("SMTP_STARTTLS", "true") == "true"
    }
  else
    raise ArgumentError,
          "Unsupported MAIL_DELIVERY_METHOD: #{ENV['MAIL_DELIVERY_METHOD'].inspect}"
  end

  config.action_mailer.default_url_options = {
    host: ENV.fetch("APP_HOST", "lightekmcg.com"),
    protocol: ENV.fetch("APP_PROTOCOL", "https")
  }
end
