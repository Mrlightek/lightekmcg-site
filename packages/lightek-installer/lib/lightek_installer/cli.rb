# frozen_string_literal: true

require "io/console"
require "optparse"
require "uri"
require_relative "installation"
require_relative "license"

module LightekInstaller
  class CLI
    MANAGED_URL = "https://lightekmcg.com/my/installations"
    RELEASE_KEY = File.join(__dir__, "release-public-key.pem")

    def initialize(output: $stdout, error: $stderr, input: $stdin, public_key_path: RELEASE_KEY)
      @output, @error, @input = output, error, input
      @public_key_path = public_key_path
    end

    def run(args)
      case args
      when [ "managed" ]
        @output.puts("Open #{MANAGED_URL} to sign in and choose a managed Lightek installation.")
      when [], [ "help" ], [ "--help" ], [ "-h" ]
        @output.puts(<<~HELP)
          Install the complete Lightek platform

          lightek managed
          lightek self-host install --license FILE --directory DIR --owner-email EMAIL [--port 3000]
          lightek self-host status --directory DIR
        HELP
      else
        self_host(args)
      end
      0
    rescue OptionParser::ParseError, Installation::Failed, License::Invalid, SystemCallError, JSON::ParserError => error
      @error.puts("lightek: #{error.message}")
      1
    end

    private

    def self_host(args)
      mode, action, *options = args
      unless mode == "self-host" && %w[install status].include?(action)
        raise OptionParser::InvalidArgument, "See lightek --help."
      end

      settings = { port: 3000 }
      parser = OptionParser.new do |flags|
        flags.on("--directory DIR") { |value| settings[:directory] = value }
        if action == "install"
          flags.on("--license FILE") { |value| settings[:license] = value }
          flags.on("--owner-email EMAIL") { |value| settings[:email] = value.strip.downcase }
          flags.on("--port PORT", Integer) { |value| settings[:port] = value }
        end
      end
      parser.parse!(options)
      raise OptionParser::InvalidArgument, options.join(" ") unless options.empty?
      raise OptionParser::MissingArgument, "--directory" unless settings[:directory] && !settings[:directory].empty?

      installation = Installation.new(settings.fetch(:directory))
      return installation.status if action == "status"

      raise OptionParser::MissingArgument, "--license" unless settings[:license]
      raise OptionParser::InvalidArgument, "--owner-email must be a valid email" unless URI::MailTo::EMAIL_REGEXP.match?(settings[:email].to_s)
      raise OptionParser::InvalidArgument, "--port must be between 1024 and 65535" unless (1024..65535).cover?(settings[:port])

      license = License.read(settings.fetch(:license), public_key_path: @public_key_path)
      installation.install(license: license, email: settings.fetch(:email), port: settings.fetch(:port)) { read_password }
      @output.puts("Lightek is running on 127.0.0.1:#{settings.fetch(:port)}.")
      @output.puts("After configuring HTTPS, open https://#{license.fetch('domain')}/session/new and enroll MFA.")
    end

    def read_password
      raise Installation::Failed, "Run owner setup from an interactive terminal." unless @input.tty?

      @error.print("Choose the owner password (12 to 72 bytes): ")
      password = @input.noecho(&:gets)&.chomp
      @error.puts
      raise Installation::Failed, "Enter a password between 12 and 72 bytes." unless password && (12..72).cover?(password.bytesize)

      @error.print("Confirm the owner password: ")
      confirmation = @input.noecho(&:gets)&.chomp
      @error.puts
      raise Installation::Failed, "Passwords did not match." unless confirmation == password

      password
    end
  end
end
