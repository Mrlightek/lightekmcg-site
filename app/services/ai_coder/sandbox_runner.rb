# frozen_string_literal: true

require "json"
require "open3"
require "securerandom"
require "timeout"
require "tmpdir"

module AiCoder
  class SandboxRunner
    class Unavailable < StandardError; end

    OUTPUT_LIMIT = 1536
    RUN_TIMEOUT = 12
    RUNTIMES = {
      "ruby" => [ "ruby:3.3-slim", "cat > /work/main.rb && exec ruby /work/main.rb" ],
      "javascript" => [ "node:22-slim", "cat > /work/main.cjs && exec node /work/main.cjs" ],
      "esm" => [ "node:22-slim", "cat > /work/main.mjs && exec node /work/main.mjs" ],
      "python" => [ "python:3.12-slim", "cat > /work/main.py && exec python3 -I -B /work/main.py" ],
      "swift" => [ "swift:6.0-jammy", "cat > /work/main.swift && swiftc -module-cache-path /work/swift-cache /work/main.swift -o /work/snippet && exec /work/snippet" ],
      "cpp" => [ "gcc:14", "cat > /work/main.cpp && g++ -std=c++20 /work/main.cpp -o /work/snippet && exec /work/snippet" ],
      "csharp" => [ "mcr.microsoft.com/dotnet/sdk:8.0", <<~SH ]
        set -eu
        cat > /work/Program.cs
        set -- /usr/share/dotnet/sdk/8.*/Roslyn/bincore/csc.dll -nologo -noconfig -nostdlib -out:/work/snippet.dll
        for ref in /usr/share/dotnet/packs/Microsoft.NETCore.App.Ref/8.*/ref/net8.0/*.dll; do
          set -- "$@" "-r:$ref"
        done
        dotnet "$@" /work/Program.cs
        printf '%s\n' '{"runtimeOptions":{"tfm":"net8.0","framework":{"name":"Microsoft.NETCore.App","version":"8.0.0"}}}' > /work/snippet.runtimeconfig.json
        exec dotnet /work/snippet.dll
      SH
    }.freeze
    EXTENSIONS = {
      "rb" => "ruby", "js" => "javascript", "cjs" => "javascript", "mjs" => "esm",
      "swift" => "swift", "swiftui" => "swift", "cs" => "csharp", "cc" => "cpp",
      "cpp" => "cpp", "cxx" => "cpp", "py" => "python", "pyw" => "python"
    }.freeze

    def self.enabled?
      ENV["NEVAEH_SANDBOX_ENABLED"] == "true"
    end

    def self.runtime_for(filename)
      EXTENSIONS[File.extname(filename).delete_prefix(".").downcase] if filename.is_a?(String)
    end

    def initialize(docker: ENV.fetch("NEVAEH_SANDBOX_DOCKER", "docker"), socket: ENV["NEVAEH_SANDBOX_DOCKER_HOST"])
      @docker = docker
      @socket = socket
    end

    def call(filename:, source:)
      raise Unavailable, "Local sandbox is disabled." unless self.class.enabled?
      unless @socket.to_s.match?(%r{\Aunix:///[A-Za-z0-9_./-]+\.sock\z})
        raise Unavailable, "Configure the local rootless Docker socket."
      end

      runtime = self.class.runtime_for(filename)
      raise ArgumentError, "Choose a supported standalone source file." unless runtime
      unless source.is_a?(String) && source.bytesize.between?(1, LocalStreamService::MAX_FILE) && !source.include?("\0")
        raise ArgumentError, "Choose a nonempty source file within the code size limit."
      end

      image, command = RUNTIMES.fetch(runtime)
      Dir.mktmpdir("nevaeh-docker-config-") do |config|
        docker = [ @docker, "--config", config, "--host", @socket ]
        verify_engine!(docker)
        image_id = verify_image!(docker, image)
        run(docker, image_id, command, source, runtime)
      end
    rescue Errno::ENOENT, ProcessTimeout
      raise Unavailable, "Local Docker or sandbox cleanup is unavailable.", cause: nil
    end

    private

    def verify_engine!(docker)
      info = control(docker, "info", "--format", "{{json .}}")
      security = Array(info["SecurityOptions"])
      unless info["OSType"] == "linux" && info["CgroupVersion"] == "2" &&
          security.any? { |option| option.split(",").include?("name=rootless") } &&
          security.any? { |option| option.split(",").include?("name=seccomp") } &&
          %w[MemoryLimit SwapLimit CpuCfsQuota PidsLimit].all? { |capability| info[capability] == true }
        raise Unavailable, "Local Docker must be rootless with seccomp and enforced CPU, memory, and PID limits."
      end
    end

    def verify_image!(docker, image)
      info = control(docker, "image", "inspect", "--format", "{{json .}}", image)
      unless info["Id"].to_s.match?(/\Asha256:[0-9a-f]{64}\z/) && info["Config"].is_a?(Hash) &&
          (info["Config"]["Volumes"].nil? || info["Config"]["Volumes"] == {})
        raise Unavailable, "The local sandbox image is invalid or declares persistent volumes."
      end

      info.fetch("Id")
    end

    def control(docker, *args)
      stdout, _, exit_code = capture(docker + args, timeout: 4, limit: 65_536)
      raise Unavailable, "Local Docker or a required preloaded sandbox image is unavailable." unless exit_code.zero?

      result = JSON.parse(stdout)
      raise Unavailable, "Local Docker returned invalid engine information." unless result.is_a?(Hash)

      result
    rescue JSON::ParserError, ProcessTimeout
      raise Unavailable, "Local Docker verification failed.", cause: nil
    end

    def run(docker, image_id, command, source, runtime)
      name = "nevaeh-sandbox-#{SecureRandom.hex(12)}"
      args = [
        "run", "--rm", "--interactive", "--name", name, "--pull=never",
        "--network=none", "--read-only", "--memory=512m", "--memory-swap=512m", "--cpus=1",
        "--pids-limit=64", "--user=65532:65532", "--cap-drop=ALL", "--security-opt=no-new-privileges:true",
        "--no-healthcheck", "--ipc=none", "--log-driver=none",
        "--tmpfs", "/work:rw,nosuid,nodev,exec,size=128m,mode=1777",
        "--workdir=/work", "--env=HOME=/work", "--env=TMPDIR=/work",
        "--env=DOTNET_CLI_HOME=/work", "--env=DOTNET_CLI_TELEMETRY_OPTOUT=1", "--env=DOTNET_NOLOGO=1",
        "--entrypoint=/usr/bin/timeout", image_id, "--kill-after=1s", "9s", "/bin/sh", "-c", command
      ]
      start = clock
      stdout, stderr, exit_code = capture(docker + args, timeout: RUN_TIMEOUT, input: source)
      if runtime == "swift" && stderr.match?(/no such module ['‘]SwiftUI['’]/)
        stderr = "This snippet imports Apple SwiftUI. The Linux sandbox supports standalone Swift.\n" + stderr
      end
      result(stdout, stderr, exit_code, start)
    rescue ProcessTimeout
      _, error, status = capture(docker + [ "rm", "--force", name ], timeout: 4)
      unless status.zero? || error.include?("No such container")
        raise Unavailable, "The sandbox timed out and container cleanup could not be confirmed."
      end

      result("", "Execution exceeded the sandbox time limit.", 124, start)
    end

    ProcessTimeout = Class.new(StandardError)

    def capture(arguments, timeout:, input: "", limit: OUTPUT_LIMIT)
      environment = { "PATH" => ENV.fetch("PATH", "/usr/bin:/bin") }
      Open3.popen3(environment, *arguments, unsetenv_others: true) do |stdin, stdout, stderr, waiter|
        workers = [
          Thread.new do
            stdin.write(input)
          rescue Errno::EPIPE, IOError
            # A rejected Docker invocation may close stdin early.
          ensure
            stdin.close unless stdin.closed?
          end,
          Thread.new { read_output(stdout, limit) },
          Thread.new { read_output(stderr, limit) }
        ]

        begin
          Timeout.timeout(timeout, ProcessTimeout) do
            [ workers[1].value, workers[2].value, waiter.value.then { |status| status.exitstatus || 128 + status.termsig } ]
          end
        ensure
          if waiter.alive?
            begin
              Process.kill("KILL", waiter.pid)
            rescue Errno::ESRCH
              # The client exited before cleanup.
            end
          end
          [ stdin, stdout, stderr ].each { |io| io.close unless io.closed? }
          workers.each(&:join)
        end
      end
    end

    def read_output(io, limit)
      captured = +"".b
      truncated = false
      loop do
        chunk = io.readpartial(4096)
        remaining = limit - captured.bytesize
        captured << chunk.byteslice(0, remaining) if remaining.positive?
        truncated ||= chunk.bytesize > remaining
      end
    rescue EOFError, IOError
      captured.force_encoding(Encoding::UTF_8).scrub("?").gsub(/[\x00-\x08\x0b-\x1f\x7f]/, "") + (truncated ? "\n[Output truncated]" : "")
    end

    def result(stdout, stderr, exit_code, start)
      if exit_code == 124
        stderr = ([ "Execution exceeded the sandbox time limit.", stderr ].reject(&:empty?)).join("\n") unless stderr.start_with?("Execution exceeded")
      end
      { "stdout" => stdout, "stderr" => stderr, "exit_code" => exit_code, "duration_ms" => ((clock - start) * 1000).round }
    end

    def clock
      Process.clock_gettime(Process::CLOCK_MONOTONIC)
    end
  end
end
