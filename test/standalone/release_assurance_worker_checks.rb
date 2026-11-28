# frozen_string_literal: true

require "minitest/autorun"
require "minitest/mock"
require "fileutils"
require "stringio"
require_relative "../../script/lightek/release_assurance_worker"

class ReleaseAssuranceWorkerTest < Minitest::Test
  HOSTNAME = "batch-d-review.staging.example.test"
  SHA = "a" * 40
  REF = "release-candidates/019aa49d-202b-4a1a-aaaa-2eeed7736346"

  def job(action, **overrides)
    {"action" => action, "hostname" => HOSTNAME, "revision" => SHA, "publication_ref" => REF}.merge(overrides.transform_keys(&:to_s))
  end

  def test_worker_fails_closed_for_unknown_actions_and_unpinned_targets
    assert_raises(ArgumentError) { ReleaseAssuranceWorker.run(job("arbitrary")) }
    assert_raises(ArgumentError) { ReleaseAssuranceWorker.run(job("browser", revision: "main")) }
    assert_raises(ArgumentError) { ReleaseAssuranceWorker.run(job("preflight", publication_ref: "refs/heads/main")) }
    assert_raises(ReleaseAssurance::Policy::Denied) { ReleaseAssuranceWorker.run(job("browser", hostname: "www.example.test")) }
  end

  def test_preflight_checks_the_exact_checkout_locked_bundle_and_chromium
    checkout = Object.new
    checkout.define_singleton_method(:checkout) do |sha, ref, depth:, &block|
      raise "unbound checkout" unless [sha, ref, depth] == [SHA, REF, 1]

      block.call("/tmp/candidate")
    end
    calls = []
    success = Struct.new(:success?).new(true)
    run = lambda do |*command, **options|
      calls << [command, options]
      ["", "", success]
    end
    ReleaseAssurance::Source.stub(:new, checkout) do
      Open3.stub(:capture3, run) do
        assert_equal({"ready" => true}, ReleaseAssuranceWorker.run(job("preflight")))
      end
    end
    assert_equal [[{"BUNDLE_FROZEN" => "true"}, "bundle", "check"], {chdir: "/tmp/candidate"}], calls.first
    assert_equal ["node", "-e"], calls.last.first.first(2)
  end

  def test_installer_rejects_target_and_owner_changes_before_starting_a_process
    input = {"domain" => HOSTNAME, "public_ip" => "203.0.113.18", "port" => 22,
      "ssh" => "root@203.0.113.18", "staging" => true, "owner_role" => "admin", "owner_email" => "staging-msptest@example.test"}
    [
      {"domain" => "www.example.test"},
      {"ssh" => "root@203.0.113.99"},
      {"owner_role" => "super_admin"},
      {"owner_email" => "customer@example.test"},
      {"staging" => false}
    ].each do |invalid|
      assert_raises(ArgumentError) do
        ReleaseAssuranceWorker.deploy(job("deploy", installation: input.merge(invalid)), HOSTNAME, SHA, "/tmp/candidate")
      end
    end
    assert_raises(ArgumentError) do
      ReleaseAssuranceWorker.deploy(job("deploy", installation: input, target_host_key: "arbitrary"), HOSTNAME, SHA, "/tmp/candidate")
    end
  end
  def test_installer_failure_keeps_only_the_first_valid_diagnostic
    input = {"domain" => HOSTNAME, "public_ip" => "203.0.113.18", "port" => 22,
      "ssh" => "root@203.0.113.18", "staging" => true, "owner_role" => "admin", "owner_email" => "staging-msptest@example.test"}
    request = job("deploy", installation: input, target_host_key: "ssh-ed25519 YWJj", deployment_key: "fixture key")
    lines = <<~LOG
      Installing on the server. A sudo prompt, if shown, is for the Linux account.
      LIGHTEK_INSTALLER_FAILURE scope=native line=1 exit=999
      secret fixture output
      LIGHTEK_INSTALLER_FAILURE scope=native line=132 exit=1
      LIGHTEK_INSTALLER_FAILURE scope=native line=178 exit=1
    LOG
    run = ->(*, **, &block) { block.call(StringIO.new, StringIO.new(lines), Struct.new(:value).new(Struct.new(:success?).new(false))) }
    Open3.stub(:popen2e, run) do
      error = assert_raises(ReleaseAssuranceWorker::Failure) { ReleaseAssuranceWorker.deploy(request, HOSTNAME, SHA, "/tmp/candidate") }
      assert_equal "install", error.phase
      assert_equal({"scope" => "native", "line" => 132, "exit" => 1}, error.installer)
    end
  end

  def test_installer_pins_target_ssh_and_returns_only_the_receipt
    Dir.mktmpdir do |root|
      receipt_dir = File.join(root, "tmp", "website_deploy")
      FileUtils.mkdir_p(receipt_dir)
      receipt_path = File.join(receipt_dir, "receipt.json")
      receipt = {"url" => "https://#{HOSTNAME}", "source_sha" => SHA}
      File.write(receipt_path, JSON.generate(receipt))
      input = {"domain" => HOSTNAME, "public_ip" => "203.0.113.18", "port" => 2222,
        "ssh" => "root@203.0.113.18", "staging" => true, "owner_role" => "admin", "owner_email" => "staging-msptest@example.test"}
      request = job("deploy", installation: input, target_host_key: "ssh-ed25519 YWJj", deployment_key: "fixture key")
      key_path = nil
      fake_installer = lambda do |env, *command, **options, &block|
        assert_equal ["bash", "script/lightek/website_deploy.sh", "--config-stdin"], command
        assert_equal({chdir: root}, options)
        directory = env.fetch("PATH").split(":").first
        key_path = File.join(directory, "deployment_key")
        assert_equal 0o600, File.stat(key_path).mode & 0o777
        assert_equal "[203.0.113.18]:2222 ssh-ed25519 YWJj\n", File.read(File.join(directory, "known_hosts"))
        assert_includes File.read(File.join(directory, "ssh")), "StrictHostKeyChecking=yes"
        log = "\xE2\x96\x88 installer progress\nWEBSITE_DEPLOYMENT_PASS=https://#{HOSTNAME}\nReceipt: #{receipt_path}\n"
        # A clean SSH environment can make Ruby apply US-ASCII to the pipe.
        output = StringIO.new(log.force_encoding(Encoding::US_ASCII))
        status = Struct.new(:success?).new(true)
        block.call(StringIO.new, output, Struct.new(:value).new(status))
      end
      Open3.stub(:popen2e, fake_installer) do
        assert_equal({"receipt" => receipt}, ReleaseAssuranceWorker.deploy(request, HOSTNAME, SHA, root))
      end
      refute File.exist?(key_path)
    end
  end

end
