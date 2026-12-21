# frozen_string_literal: true

require "json"
require "open3"
require "timeout"

module AiCoder
  class SyntaxChecker
    SCRIPT = File.expand_path("../../../script/ai_coder/check_syntax.py", __dir__).freeze
    EXTENSIONS = {
      "swift" => %w[swift swiftui], "csharp" => %w[cs], "cpp" => %w[cpp cxx cc h hh hpp hxx ipp tpp],
      "python" => %w[py pyi pyw]
    }.freeze
    LABELS = {
      "swift" => "swift", "swiftui" => "swift", "csharp" => "csharp", "c#" => "csharp", "cs" => "csharp",
      "cpp" => "cpp", "c++" => "cpp", "cxx" => "cpp", "cplusplus" => "cpp",
      "python" => "python", "py" => "python"
    }.freeze

    def initialize(python: ENV.fetch("NEVAEH_CODER_PYTHON", "python3"))
      @python = python
    end

    def lint(files)
      supported = files.filter_map do |file|
        filename, label, source = file.values_at(:filename, :language, :code)
        extension = File.extname(filename).delete_prefix(".").downcase
        language = EXTENSIONS.find { |_, types| types.include?(extension) }&.first || LABELS[label.to_s.downcase]
        [ filename, { language: language, source: source } ] if language && !source.include?("\0")
      end
      return {} if supported.empty?

      results = JSON.parse(parse(supported.map(&:last)))
      unless results.is_a?(Array) && results.size == supported.size && results.all? { |location| location.nil? || position?(location) }
        raise LocalStreamService::Error, "Invalid syntax verifier response"
      end

      supported.zip(results).each_with_object({}) do |((filename, _), location), findings|
        findings[filename] = "#{filename}:#{location.join(':')}: invalid source syntax" if location
      end
    rescue JSON::ParserError
      raise LocalStreamService::Error, "Invalid syntax verifier response", cause: nil
    end

    private

    def position?(value)
      value.is_a?(Array) && value.size == 2 && value.all? { |coordinate| coordinate.is_a?(Integer) && coordinate.positive? }
    end

    def parse(batch)
      Open3.popen2(@python, "-I", "-B", SCRIPT, err: File::NULL) do |input, output, child|
        begin
          Timeout.timeout(8) do
            input.write(JSON.generate(batch))
            input.close
            text = output.read(4096).to_s
            raise LocalStreamService::Error, "Syntax verifier failed. Check the configured Python and parser dependencies." unless child.value.success?

            text
          end
        ensure
          if child.alive?
            begin
              Process.kill("KILL", child.pid)
            rescue Errno::ESRCH
              # The verifier exited before the kill.
            end
          end
        end
      end
    rescue SystemCallError, Timeout::Error
      raise LocalStreamService::Error, "Syntax verifier unavailable. Check the configured Python and parser dependencies.", cause: nil
    end
  end
end
