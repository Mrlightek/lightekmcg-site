# frozen_string_literal: true

require "base64"
require "digest"
require "fileutils"
require "json"
require "open3"
require "securerandom"
require "tempfile"

module LightekInstaller
  class Installation
    class Failed < StandardError; end

    OWNER_BOOTSTRAP = <<~'RUBY_RUNNER'.freeze
      require "json"
      data = JSON.parse(STDIN.read)
      email = data.fetch("owner_email")
      User.transaction do
        User.connection.execute("SELECT pg_advisory_xact_lock(1292006124)")
        if User.exists?
          owner = User.find_by(email_address: email, role: "super_admin")
          site = DymondSite::Site.find_by(host: data.fetch("domain"))
          abort "Existing administrator or site does not match this installation." unless owner && site&.tenant == owner
        else
          LightekWebsite::Bootstrap.call(data)
          User.find_by!(email_address: email, role: "super_admin").update!(password_setup_required: false)
        end
      end
    RUBY_RUNNER

    def initialize(directory)
      @directory = File.expand_path(directory)
      @state_path = File.join(@directory, "installation.json")
      @compose_path = File.join(@directory, "compose.json")
      @integrations_path = File.join(@directory, "integrations.env")
    end

    def install(license:, email:, port:)
      FileUtils.mkdir_p(@directory, mode: 0o700)
      raise Failed, "Use a private directory owned by your current user." unless private_directory?

      File.open(File.join(@directory, ".install.lock"), File::RDWR | File::CREAT | File::NOFOLLOW, 0o600) do |lock|
        raise Failed, "An install is already running in this directory." unless lock.flock(File::LOCK_EX | File::LOCK_NB)

        verify_integrations_file!
        config = license.slice("order_id", "domain", "image").merge("email" => email, "port" => port)
        state = load_or_create(config)
        write_json(@compose_path, compose_definition(state))

        compose!("pull")
        compose!("up", "-d", "--wait", "db", "redis")
        rails!("db:prepare")
        unless state["bootstrapped"]
          password = yield
          bootstrap_owner!(state, password)
          state["bootstrapped"] = true
          write_json(@state_path, state)
        end
        rails!("assets:precompile")
        compose!("up", "-d", "--wait", "--wait-timeout", "180", "web", "worker")
      end
    end

    def status
      raise Failed, "No Lightek installation exists in this directory." unless File.file?(@state_path) && File.file?(@compose_path)

      compose!("ps")
    end

    private

    def private_directory?
      stat = File.lstat(@directory)
      stat.directory? && stat.uid == Process.uid && (stat.mode & 0o077).zero?
    end

    def verify_integrations_file!
      stat = File.lstat(@integrations_path)
      unless stat.file? && stat.uid == Process.uid && (stat.mode & 0o077).zero?
        raise Failed, "integrations.env must be a private regular file owned by your current user."
      end
    rescue Errno::ENOENT
      nil
    end

    def load_or_create(config)
      if File.file?(@state_path) && !File.symlink?(@state_path)
        state = JSON.parse(File.binread(@state_path))
        raise Failed, "Existing settings differ. Reuse the original license, owner email and port." unless state.slice(*config.keys) == config

        return state
      end

      unless (Dir.children(@directory) - [ ".install.lock", "integrations.env" ]).empty?
        raise Failed, "Choose an empty private directory for a new installation."
      end

      state = config.merge(
        "postgres_password" => SecureRandom.hex(32),
        "secret_key_base" => SecureRandom.hex(64),
        "lockbox_key" => SecureRandom.hex(32),
        "vault_key" => Base64.strict_encode64(SecureRandom.random_bytes(32))
      )
      write_json(@state_path, state)
      state
    end

    def compose_definition(state)
      host = state.fetch("domain")
      shared = {
        "image" => state.fetch("image"),
        "restart" => "unless-stopped",
        "environment" => {
          "RAILS_ENV" => "production",
          "RAILS_LOG_TO_STDOUT" => "true",
          "RAILS_SERVE_STATIC_FILES" => "true",
          "APP_HOST" => host,
          "LIGHTEK_DEPLOYED_SITE_HOST" => host,
          "LIGHTEK_RELEASE" => state.fetch("image").split("@sha256:").last,
          "DATABASE_URL" => "postgresql://lightek:#{state.fetch('postgres_password')}@db:5432/lightek",
          "REDIS_URL" => "redis://redis:6379/0",
          "SECRET_KEY_BASE" => state.fetch("secret_key_base"),
          "LOCKBOX_MASTER_KEY" => state.fetch("lockbox_key"),
          "LIGHTEK_VAULT_MASTER_KEY" => state.fetch("vault_key")
        },
        "volumes" => [ "storage:/app/storage", "assets:/app/public/assets" ],
        "depends_on" => { "db" => { "condition" => "service_healthy" }, "redis" => { "condition" => "service_healthy" } }
      }
      shared["env_file"] = [ @integrations_path ] if File.file?(@integrations_path)
      {
        "services" => {
          "db" => {
            "image" => "postgres:16-bookworm", "restart" => "unless-stopped",
            "environment" => { "POSTGRES_USER" => "lightek", "POSTGRES_DB" => "lightek", "POSTGRES_PASSWORD" => state.fetch("postgres_password") },
            "healthcheck" => healthcheck([ "CMD", "pg_isready", "-U", "lightek", "-d", "lightek" ]),
            "volumes" => [ "database:/var/lib/postgresql/data" ]
          },
          "redis" => {
            "image" => "redis:7-bookworm", "restart" => "unless-stopped",
            "command" => [ "redis-server", "--appendonly", "yes" ],
            "healthcheck" => healthcheck([ "CMD", "redis-cli", "ping" ]),
            "volumes" => [ "redis:/data" ]
          },
          "web" => shared.merge(
            "ports" => [ "127.0.0.1:#{state.fetch('port')}:3000" ],
            "healthcheck" => healthcheck([ "CMD", "curl", "-fsS", "--max-time", "4", "-H", "Host: #{host}", "-H", "X-Forwarded-Proto: https", "http://127.0.0.1:3000/up" ])
          ),
          "worker" => shared.merge("command" => [ "bundle", "exec", "sidekiq" ])
        },
        "volumes" => { "database" => {}, "redis" => {}, "storage" => {}, "assets" => {} }
      }
    end

    def healthcheck(command)
      { "test" => command, "interval" => "5s", "timeout" => "5s", "retries" => 24 }
    end

    def bootstrap_owner!(state, password)
      host = state.fetch("domain")
      data = {
        "domain" => host, "owner_email" => state.fetch("email"), "owner_password" => password,
        "owner_role" => "super_admin", "site_name" => host, "headline" => "Welcome", "description" => host
      }
      _, status = Open3.capture2e(*compose_command, "run", "--rm", "--no-deps", "-T", "web",
        "bin/rails", "runner", OWNER_BOOTSTRAP, stdin_data: JSON.generate(data))
      raise Failed, "Owner setup failed. Verify the signed release, hostname and owner email, then retry." unless status.success?
    end

    def rails!(task)
      compose!("run", "--rm", "--no-deps", "-T", "web", "bin/rails", task)
    end

    def compose_command
      project = "lightek-#{Digest::SHA256.hexdigest(@directory)[0, 20]}"
      [ "docker", "compose", "--project-name", project, "--env-file", File::NULL, "--file", @compose_path ]
    end

    def compose!(*args)
      return if system(*compose_command, *args, exception: false)

      raise Failed, "Docker Compose failed during #{args.first}. Check Compose, registry access and service output."
    end

    def write_json(path, data)
      Tempfile.create([ ".lightek-", ".json" ], @directory) do |file|
        file.write(JSON.pretty_generate(data))
        file.flush
        file.fsync
        File.rename(file.path, path)
      end
    end
  end
end
