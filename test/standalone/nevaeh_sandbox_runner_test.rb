# frozen_string_literal: true

require "minitest/autorun"
require "fileutils"
require "rbconfig"
require_relative "../../app/services/ai_coder/local_stream_service"
require_relative "../../app/services/ai_coder/sandbox_runner"

class NevaehSandboxRunnerTest < Minitest::Test
  Runner = AiCoder::SandboxRunner

  def setup
    @previous = ENV["NEVAEH_SANDBOX_ENABLED"]
    ENV["NEVAEH_SANDBOX_ENABLED"] = "true"
    @directory = Dir.mktmpdir
    @log = File.join(@directory, "docker.log")
    @docker = File.join(@directory, "docker")
  end

  def teardown
    ENV["NEVAEH_SANDBOX_ENABLED"] = @previous
    FileUtils.remove_entry(@directory)
  end

  def test_runs_supported_formats_with_fixed_isolation_and_stdin
    install_fake
    runner = build_runner
    %w[main.rb main.js main.mjs App.swift View.swiftui Main.cs main.cpp main.py].each do |filename|
      source = "literal source | $HOME; not shell code"
      result = runner.call(filename: filename, source: source)
      assert_equal "accepted stdin", result.fetch("stdout")
      assert_equal 0, result.fetch("exit_code")
      assert_operator result.fetch("duration_ms"), :>=, 0
      run = invocations.last
      assert_equal source, run.fetch("source")
      assert_equal "", run.fetch("secret")
      args = run.fetch("args")
      %w[--rm --network=none --read-only --memory=512m --memory-swap=512m --cpus=1 --pull=never --cap-drop=ALL --pids-limit=64].each do |flag|
        assert_includes args, flag
      end
      refute args.any? { |arg| arg.start_with?("--volume", "--mount") || arg == "-v" }
      refute args.include?(source)
    end
    assert_equal 8, invocations.filter_map { |entry| entry["name"] }.uniq.size
  end

  def test_refuses_unsafe_engine_and_persistent_image
    install_fake(rootless: false)
    assert_raises(Runner::Unavailable) { build_runner.call(filename: "main.rb", source: "puts 1") }
    assert_equal [ "info" ], invocations.map { |entry| entry.fetch("operation") }
    File.delete(@log)
    install_fake(volumes: { "/work" => {} })
    assert_raises(Runner::Unavailable) { build_runner.call(filename: "main.rb", source: "puts 1") }
    assert_equal %w[info image], invocations.map { |entry| entry.fetch("operation") }
  end

  def test_limits_output_and_handles_swiftui_diagnostic
    install_fake(output_size: 20_000, swiftui_failure: true)
    result = build_runner.call(filename: "App.swift", source: "import SwiftUI")
    assert_equal 1, result.fetch("exit_code")
    assert_includes result.fetch("stderr"), "Apple SwiftUI"
    assert_includes result.fetch("stdout"), "[Output truncated]"
    assert_operator result.fetch("stdout").bytesize, :<, 1600
  end

  def test_hard_timeout_forces_container_removal
    install_fake
    runner = build_runner
    class << runner
      def capture(args, **options)
        if args[5] == "run"
          raise self.class::ProcessTimeout
        end
        super
      end
    end

    result = runner.call(filename: "main.py", source: "print(1)")
    assert_equal 124, result.fetch("exit_code")
    assert_includes result.fetch("stderr"), "time limit"
    remove = invocations.last
    assert_equal "rm", remove.fetch("operation")
    assert_includes remove.fetch("args"), "--force"
    assert_match(/\Anevaeh-sandbox-[0-9a-f]{24}\z/, remove.fetch("args").last)
  end

  def test_transport_kills_a_stalled_process
    runner = build_runner
    start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    assert_raises(Runner::ProcessTimeout) do
      runner.send(:capture, [ RbConfig.ruby, "-e", "sleep 60" ], timeout: 0.1)
    end
    assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - start, :<, 2
  end

  private

  def build_runner
    Runner.new(docker: @docker, socket: "unix:///run/user/1000/docker.sock")
  end

  def invocations
    File.readlines(@log).map { |line| JSON.parse(line) }
  end

  def install_fake(rootless: true, volumes: nil, output_size: nil, swiftui_failure: false)
    engine = { "OSType" => "linux", "CgroupVersion" => "2", "SecurityOptions" => [
      (rootless ? "name=rootless" : "name=other"), "name=seccomp,profile=builtin"
    ], "MemoryLimit" => true, "SwapLimit" => true, "CpuCfsQuota" => true, "PidsLimit" => true }
    image = { "Id" => "sha256:" + "a" * 64, "Config" => { "Volumes" => volumes } }
    File.write(@docker, <<~RUBY)
      #!#{RbConfig.ruby}
      require "json"
      operation = ARGV[4]
      input = STDIN.read
      entry = {operation: operation, args: ARGV, source: input, secret: ENV["NEVAEH_SANDBOX_ENABLED"].to_s}
      entry[:name] = ARGV[ARGV.index("--name") + 1] if ARGV.include?("--name")
      File.open(#{@log.inspect}, "a") { |file| file.puts JSON.generate(entry) }
      case operation
      when "info" then puts #{engine.to_json.inspect}
      when "image" then puts #{image.to_json.inspect}
      when "run"
        print #{output_size ? ("x" * output_size).inspect : '"accepted stdin"'}
        if #{swiftui_failure}
          warn "error: no such module 'SwiftUI'"
          exit 1
        end
      end
    RUBY
    File.chmod(0o700, @docker)
  end
end
