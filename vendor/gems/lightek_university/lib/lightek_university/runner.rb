# frozen_string_literal: true

require "tmpdir"

module LightekUniversity
  class Runner
    ENVIRONMENT = {"LANG" => "C", "LC_ALL" => "C", "TZ" => "UTC", "SOURCE_DATE_EPOCH" => "0"}.freeze
    WorkFile = Struct.new(:record, :bytes, keyword_init: true)

    def initialize(runtime_paths:)
      @runtime_paths = runtime_paths
    end

    def call(manifest, learner:, engine_version:, submission_root: nil)
      data = manifest.data
      input_budget = Files::LIMIT
      inputs = data.fetch("inputs").map do |spec|
        submitted = submission_root && spec["source"] == "submission"
        file = inspect_file(submitted ? submission_root : manifest.root,
                            submitted ? spec.reject { |key, _| key == "sha256" } : spec, input_budget)
        input_budget -= file.bytes.bytesize if file.bytes
        file
      end
      Dir.mktmpdir("lightek-university-") do |workspace|
        passes = [1, 2].map do |number|
          run(File.join(workspace, "run-#{number}"), number, manifest, inputs)
        end
        runs = passes.map(&:first)
        evidence = data.slice("lab_id", "lab_version", "track", "stage").merge(
          "schema_version" => 1, "manifest_sha256" => manifest.digest, "learner" => learner,
          "engine_version" => engine_version, "runner_version" => VERSION, "ruby_version" => RUBY_VERSION,
          "inputs" => inputs.map(&:record), "runs" => runs, "determinism" => compare(runs)
        )
        telemetry = Schemas.validate!("telemetry", evidence.merge(Rubric.new(data, evidence).score))
        files = {"manifest.json" => manifest.bytes, "telemetry.json" => Canonical.json(telemetry)}
        inputs.each do |file|
          files[file.record.fetch("path")] = file.bytes if file.bytes && !file.record.fetch("issue")
        end
        passes.each do |report, outputs|
          outputs.each do |file|
            next unless file.bytes
            files["run-#{report.fetch('number')}/#{file.record.fetch('path')}"] = file.bytes
          end
        end
        [telemetry, files]
      end
    end

    private

    def run(root, number, manifest, inputs)
      FileUtils.mkdir_p(File.join(root, "outputs"), mode: 0o700)
      inputs.each { |file| Files.write(root, file.record.fetch("path"), file.bytes) unless file.record.fetch("issue") }
      blocked = inputs.any? { |file| file.record.fetch("issue") }
      steps = manifest.data.fetch("steps").map do |step|
        id = step.fetch("id")
        next({"id" => id, "state" => "blocked", "exit_code" => nil}) if blocked

        adapter = "adapters/#{id}#{File.extname(step.fetch('script'))}"
        Files.write(root, adapter, manifest.scripts.fetch(id))
        state, exit_code = execute(root, adapter, step)
        blocked = state != "passed"
        {"id" => id, "state" => state, "exit_code" => exit_code}
      end
      metrics, valid = read_metrics(root)
      outputs = inspect_files(root, manifest.data.fetch("outputs"))
      [{"number" => number, "steps" => steps, "outputs" => outputs.map(&:record),
        "metrics" => metrics, "metrics_valid" => valid}, outputs]
    end

    def execute(root, adapter, step)
      runtime = @runtime_paths.fetch(step.fetch("runtime")) do
        raise ConfigurationError, "No interpreter configured for #{step.fetch('runtime')}"
      end
      pid = Process.spawn(ENVIRONMENT.merge("PATH" => ENV.fetch("PATH", "/usr/bin:/bin")), runtime,
                          adapter, *step.fetch("args", []), chdir: root, unsetenv_others: true,
                          pgroup: true, in: File::NULL, out: File::NULL, err: File::NULL)
      deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + step.fetch("timeout_ms") / 1000.0
      loop do
        waited = Process.waitpid2(pid, Process::WNOHANG)
        if waited
          status = waited.last
          return [status.success? ? "passed" : "failed", status.exitstatus]
        end
        break if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
        sleep(0.005)
      end
      begin
        Process.kill("KILL", -pid)
      rescue Errno::ESRCH
        # The child exited before the signal was sent.
      end
      Process.waitpid(pid)
      ["timeout", nil]
    rescue Errno::ENOENT => error
      raise ConfigurationError, "Interpreter for #{step.fetch('runtime')} is unavailable: #{error.message}"
    end

    def read_metrics(root)
      value = Canonical.parse(Files.read(root, "metrics.json", limit: 64 * 1024))
      unless value.is_a?(Hash) && value.values.all? { |item| !item.is_a?(Float) || item.finite? }
        return [{}, false]
      end
      [Schemas.validate!("telemetry", value, definition: "metrics"), true]
    rescue JSON::ParserError, ValidationError, SystemCallError
      [{}, false]
    end

    def inspect_files(root, specifications)
      budget = Files::LIMIT
      specifications.map do |spec|
        result = inspect_file(root, spec, budget)
        budget -= result.bytes.bytesize if result.bytes
        result
      end
    end

    def inspect_file(root, spec, budget)
      path = spec.fetch("path")
      bytes = Files.read(root, path, limit: budget)
      digest = Canonical.sha256(bytes)
      issue = if spec["sha256"] && spec["sha256"] != digest
        "hash_mismatch"
      elsif bytes.bytesize < spec.fetch("min_bytes", 0)
        "too_small"
      elsif !valid_format?(spec["format"], bytes)
        "invalid_format"
      end
      measurement = {"path" => path, "sha256" => digest, "bytes" => bytes.bytesize}
      WorkFile.new(record: {"path" => path, "measurement" => measurement, "issue" => issue}, bytes: bytes)
    rescue ValidationError, SystemCallError
      WorkFile.new(record: {"path" => path, "measurement" => nil, "issue" => "unavailable"})
    end

    def valid_format?(format, bytes)
      case format
      when "png" then PNG.valid?(bytes)
      when "json" then Canonical.parse(bytes); true
      else true
      end
    rescue JSON::ParserError
      false
    end

    def compare(runs)
      digests = runs.map do |run|
        next unless run.fetch("metrics_valid") && run.fetch("steps").all? { |step| step.fetch("state") == "passed" }
        next if run.fetch("outputs").any? { |file| file.fetch("issue") }

        Canonical.digest("outputs" => run.fetch("outputs").map { |file| file.fetch("measurement") },
                         "metrics" => run.fetch("metrics"))
      end
      mismatches = runs[0].fetch("outputs").zip(runs[1].fetch("outputs")).filter_map do |first, second|
        first.fetch("path") if first.dig("measurement", "sha256") != second.dig("measurement", "sha256")
      end
      {"passed" => !digests.first.nil? && digests.first == digests.last,
       "result_sha256" => digests, "mismatched_outputs" => mismatches}
    end
  end
end
