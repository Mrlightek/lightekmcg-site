# frozen_string_literal: true

require "base64"
require "json"
require "shellwords"
require "timeout"

module ReleaseAssurance
  class WorkerHandoff
    class Failure < Policy::Denied
      PHASES = %w[input source bundle chromium connect package dns upload install verification receipt runtime transport].freeze
      attr_reader :phase, :installer

      def initialize(value, installer: nil)
        @phase = PHASES.include?(value) ? value : "transport"
        if @phase == "install" && installer.is_a?(Hash) && %w[native bootstrap starter].include?(installer["scope"]) &&
            installer["line"].is_a?(Integer) && installer["exit"].is_a?(Integer) &&
            (1..9_999_999).cover?(installer["line"]) && (1..255).cover?(installer["exit"])
          @installer = {scope: installer["scope"], line: installer["line"], exit: installer["exit"]}
        end
        super("Isolated staging worker failed at #{@phase}")
      end
    end

    MAX_PNG_BYTES = 2 * 1024 * 1024
    MAX_RESPONSE_BYTES = 3 * 1024 * 1024
    WORKER_ROOT = "/opt/lightek-release-worker"
    RUBY_BIN = "/home/lightek/.rbenv/versions/3.3.6/bin"

    def self.configured_node_id
      value = ENV["LIGHTEK_RELEASE_ASSURANCE_WORKER_NODE_ID"]
      return if value.nil? || value.empty?
      raise Policy::Denied, "Invalid isolated worker node ID" unless value.match?(/\A[1-9][0-9]*\z/)

      Integer(value)
    end

    def self.for(environment)
      binding = environment.provisioning_request.reload.metadata.to_h["release_assurance_worker"]
      return unless binding
      raise Policy::Denied, "Isolated worker is bound to a different environment" unless binding["environment_id"] == environment.id

      new(environment, binding)
    end

    def self.bind(environment, node_id)
      node = GatekeeperNode.find(node_id)
      binding = node.attributes.slice("id", "ip_address", "ssh_port", "provider_resource_id")
        .merge("environment_id" => environment.id)
      new(environment, binding).verify_node!
      binding
    end

    def initialize(environment, binding)
      @environment = environment
      @binding = binding
    end

    def verify_node!
      node = GatekeeperNode.find(@binding.fetch("id"))
      request = @environment.provisioning_request
      metadata = node.metadata.to_h
      unless node.attributes.slice("id", "ip_address", "ssh_port", "provider_resource_id") == @binding.except("environment_id") &&
          node.owner == @environment.candidate.operator && node.status == "healthy" &&
          node.provider_resource_id.present? && !node.local? && node.ssh_user == "root" &&
          node.id != request.gatekeeper_node_id && !node.gatekeeper_projects.exists? &&
          metadata["local_node"] != true && metadata["role"] != "production" &&
          metadata.fetch("website_deployments", {}).empty?
        raise Policy::Denied, "Choose a healthy, dedicated worker owned by the release operator"
      end

      node
    end

    def preflight!
      raise Policy::Denied, "Worker did not verify the release prerequisites" unless
        dispatch("preflight", {}, seconds: 180) == {"ready" => true}
    end

    def deploy!(input, target_host_key:)
      allowed = input.slice("domain", "site_name", "headline", "description", "email", "owner_role", "owner_email",
        "owner_password", "ssh", "port", "public_ip", "staging", "staging_beta_key", "sidebar_sections")
      dispatch("deploy", {"installation" => allowed, "target_host_key" => target_host_key,
        "deployment_key" => File.binread(input.fetch("ssh_key_path"))}, seconds: 2700).fetch("receipt")
    end

    def browser!(source_sha)
      raise Policy::Denied, "The staging revision changed" unless @environment.candidate.source_sha == source_sha

      Base64.strict_decode64(dispatch("browser", {}, seconds: 110).fetch("screenshot"))
    end

    private

    def dispatch(action, payload, seconds:)
      require "net/ssh"
      @environment.reload
      node = verify_node!
      candidate = @environment.candidate
      Policy.authorize!(candidate.operator, candidate)
      unless @environment.expires_at.future? && candidate.state == "published" &&
          @environment.state == (action == "browser" ? "ready" : "deploying")
        raise Policy::Denied, "The staging handoff is no longer active"
      end

      seconds = [seconds, (@environment.expires_at - Time.current).floor].min
      raise Policy::Denied, "The staging handoff expired" unless seconds.positive?

      credential = LightekVault::Service.checkout!(slug: node.metadata.fetch("node_credential_secret_slug"),
        consumer: Gatekeeper::WebsiteDeployment::CONSUMER, purpose: "node_bootstrap", requested_by: candidate.operator.email_address)
      command = Shellwords.join(["runuser", "-u", "lightek", "--", "env", "-i", "HOME=/home/lightek",
        "PATH=#{RUBY_BIN}:/usr/local/bin:/usr/bin:/bin", "LANG=C.UTF-8", "NODE_PATH=#{WORKER_ROOT}/node_modules",
        "timeout", "--kill-after=10s", "#{seconds}s", "#{RUBY_BIN}/ruby",
        "#{WORKER_ROOT}/script/lightek/release_assurance_worker.rb"])
      message = payload.merge("action" => action, "hostname" => Policy.hostname!(@environment.hostname),
        "revision" => candidate.source_sha, "publication_ref" => candidate.publication_ref)
      output = +""
      status = nil
      Timeout.timeout(seconds + 20) do
        Net::SSH.start(node.ip_address, "root", port: node.ssh_port, password: credential.fetch("root_password"),
          verify_host_key: :always, non_interactive: true, timeout: 15) do |ssh|
          ssh.open_channel do |channel|
            channel.on_data do |_ch, data|
              raise Policy::Denied, "Worker response exceeds its limit" if output.bytesize + data.bytesize > MAX_RESPONSE_BYTES
              output << data
            end
            channel.on_request("exit-status") { |_ch, data| status = data.read_long }
            channel.exec(command) do |ch, accepted|
              raise Policy::Denied, "Isolated worker rejected the staging command" unless accepted
              ch.send_data(JSON.generate(message))
              ch.eof!
            end
          end
          ssh.loop
        end
      end
      if status != 0
        response = JSON.parse(output)
        response = {} unless response.is_a?(Hash)
        raise Failure.new(response["error"], installer: response["installer"])
      end

      response = JSON.parse(output)
      raise Policy::Denied, "Invalid staging worker response" unless response.is_a?(Hash)

      response
    rescue JSON::ParserError, Timeout::Error, KeyError, IOError, SocketError, SystemCallError, Net::SSH::Exception
      raise Failure.new("transport")
    ensure
      credential&.each_value { |value| value.clear if value.is_a?(String) && !value.frozen? }
    end
  end
end
