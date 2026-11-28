# frozen_string_literal: true

require "base64"
require "ipaddr"
require "json"
require "open3"
require "tmpdir"
require_relative "../../app/services/release_assurance/policy"
require_relative "../../app/services/release_assurance/source"

# Run as the unprivileged worker user. All job input arrives over authenticated
# SSH stdin. The process has no Rails environment, Redis, or Vault connection.
module ReleaseAssuranceWorker
  MAX_INPUT_BYTES = 128 * 1024
  MAX_RECEIPT_BYTES = 128 * 1024
  MAX_PNG_BYTES = 2 * 1024 * 1024

  def self.run(job)
    hostname = ReleaseAssurance::Policy.hostname!(job.fetch("hostname"))
    revision = job.fetch("revision")
    ref = job.fetch("publication_ref")
    raise ArgumentError unless ReleaseAssurance::Source::SHA.match?(revision) &&
      ReleaseAssurance::Source::PUBLICATION_REF.match?(ref)

    case job.fetch("action")
    when "preflight", "deploy"
      result = nil
      ReleaseAssurance::Source.new.checkout(revision, ref, depth: 1) do |root|
        _, _, status = Open3.capture3({"BUNDLE_FROZEN" => "true"}, "bundle", "check", chdir: root)
        raise ArgumentError unless status.success?
        if job["action"] == "deploy"
          result = deploy(job, hostname, revision, root)
        else
          _, _, chromium = Open3.capture3("node", "-e",
            'require("fs").accessSync(require("playwright").chromium.executablePath(), require("fs").constants.X_OK)')
          raise ArgumentError unless chromium.success?

          result = {"ready" => true}
        end
      end
      result
    when "browser"
      browser(hostname, revision)
    else
      raise ArgumentError
    end
  end

  def self.deploy(job, hostname, revision, root)
    input = job.fetch("installation")
    ip = IPAddr.new(input.fetch("public_ip"))
    port = Integer(input.fetch("port"))
    raise ArgumentError unless ip.ipv4? && ip.to_s == input["public_ip"] &&
      port.between?(1, 65535) && input["ssh"] == "root@#{ip}" && input["domain"] == hostname &&
      input["staging"] == true && input["owner_role"] == "admin" &&
      input.fetch("owner_email").match?(/\Astaging-[a-z0-9-]+@example\.test\z/)

    host_key = job.fetch("target_host_key")
    raise ArgumentError unless host_key.match?(/\Assh-ed25519 [A-Za-z0-9+\/=]+\z/)

    Dir.mktmpdir("lightek-worker-install-") do |dir|
      key = File.join(dir, "deployment_key")
      File.write(key, job.fetch("deployment_key"), perm: 0o600)
      known_hosts = File.join(dir, "known_hosts")
      host_field = port == 22 ? ip.to_s : "[#{ip}]:#{port}"
      File.write(known_hosts, "#{host_field} #{host_key}\n", perm: 0o600)
      # Older candidate releases already use the native installer. Supply its
      # SSH process with this job's pinned host key without changing the checkout.
      File.write(File.join(dir, "ssh"), <<~SH, perm: 0o700)
        #!/bin/sh
        exec /usr/bin/ssh -F /dev/null -o StrictHostKeyChecking=yes -o UserKnownHostsFile=#{known_hosts} -o GlobalKnownHostsFile=/dev/null "$@"
      SH
      input = input.merge("ssh_key_path" => key, "external_dns" => false)

      receipt_path = nil
      passed = false
      Open3.popen2e({"PATH" => "#{dir}:#{ENV.fetch('PATH')}", "BUNDLE_FROZEN" => "true"},
        "bash", "script/lightek/website_deploy.sh", "--config-stdin", chdir: root) do |stdin, output, process|
        stdin.write(JSON.generate(input))
        stdin.close
        output.each_line do |line|
          passed = true if line.strip == "WEBSITE_DEPLOYMENT_PASS=https://#{hostname}"
          receipt_path = line.delete_prefix("Receipt: ").strip if line.start_with?("Receipt: ")
        end
        raise ArgumentError unless process.value.success? && passed && receipt_path
      end

      receipt = File.realpath(receipt_path)
      raise ArgumentError unless File.dirname(receipt) == File.realpath(File.join(root, "tmp/website_deploy")) &&
        File.size(receipt) <= MAX_RECEIPT_BYTES

      payload = JSON.parse(File.binread(receipt))
      raise ArgumentError unless payload["source_sha"] == revision && payload["url"] == "https://#{hostname}"

      {"receipt" => payload}
    end
  end

  def self.browser(hostname, revision)
    Dir.mktmpdir("lightek-worker-browser-") do |dir|
      screenshot = File.join(dir, "homepage.png")
      _, _, status = Open3.capture3("timeout", "--kill-after=5s", "90s", "node",
        File.join(__dir__, "release_assurance_browser.cjs"), hostname, revision, screenshot)
      raise ArgumentError unless status.success? && File.size(screenshot) <= MAX_PNG_BYTES

      {"screenshot" => Base64.strict_encode64(File.binread(screenshot))}
    end
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    input = STDIN.read(ReleaseAssuranceWorker::MAX_INPUT_BYTES + 1)
    raise ArgumentError if input.bytesize > ReleaseAssuranceWorker::MAX_INPUT_BYTES
    STDOUT.write(JSON.generate(ReleaseAssuranceWorker.run(JSON.parse(input))))
  rescue StandardError
    warn "The isolated staging worker could not complete the job."
    exit 1
  end
end
