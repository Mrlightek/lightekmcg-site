# frozen_string_literal: true

require "digest"
require "ripper"
require "yaml"
require "json"

module AiCoder
  class Rules
    FLAGS = File::FNM_PATHNAME | File::FNM_EXTGLOB
    PLACEHOLDER = /(?:\A|\s)(?:\/\/|#|\/\*+|<!--)\s*(?:TODO|FIXME|implement here|code omitted)\b/i
    ID = /\A[a-z][a-z0-9_-]{0,63}\z/

    attr_reader :fingerprint

    def initialize(path: Rails.configuration.x.ai_coder.rules_path, syntax_checker: SyntaxChecker.new)
      source = File.read(path, 16_385)
      raise LocalStreamService::Error, "Coding rules file is too large" if source.bytesize > 16_384

      data = YAML.safe_load(source)
      @rules = data.is_a?(Hash) ? data["rules"] : nil
      unless @rules.is_a?(Array) && @rules.size <= 40 && @rules.all? { |rule| valid_rule?(rule) } &&
          @rules.map { |rule| rule["id"] }.uniq.size == @rules.size
        raise LocalStreamService::Error, "Invalid coding rules"
      end
      @syntax_checker = syntax_checker
      @fingerprint = Digest::SHA256.hexdigest(source)
    rescue Errno::ENOENT, Errno::EACCES, Psych::Exception
      raise LocalStreamService::Error, "Coding rules could not be loaded", cause: nil
    end

    def prompt
      @rules.map do |rule|
        operation = rule.key?("require") ? "require" : "forbid"
        "#{rule.fetch('id')}: #{rule.fetch('match')} must #{operation} #{rule.fetch(operation).inspect}"
      end.join("\n")
    end

    def lint(files)
      syntax_findings = @syntax_checker.lint(files)
      files.flat_map do |file|
        path, code = file.values_at(:filename, :code)
        findings = []
        findings << "#{path}: remove placeholder comments" if PLACEHOLDER.match?(code)
        if syntax_findings.key?(path)
          findings << syntax_findings.fetch(path)
        elsif !valid_syntax?(path, code)
          findings << "#{path}: invalid source syntax"
        end
        @rules.each do |rule|
          next unless File.fnmatch?(rule.fetch("match"), path, FLAGS)

          if (rule.key?("require") && !code.include?(rule["require"])) ||
              (rule.key?("forbid") && code.include?(rule["forbid"]))
            findings << "#{path}: violated #{rule.fetch('id')}"
          end
        end
        findings
      end
    end

    private

    def valid_rule?(rule)
      return false unless rule.is_a?(Hash) && [ %w[id match require], %w[forbid id match] ].include?(rule.keys.sort)

      rule.values.all? { |value| value.is_a?(String) && value.length.between?(1, 240) } &&
        ID.match?(rule["id"]) && !rule["match"].start_with?("/") && !rule["match"].split("/").include?("..")
    end

    def valid_syntax?(path, code)
      return false if code.include?("\0")

      case File.extname(path).downcase
      when ".rb" then !Ripper.sexp(code).nil?
      when ".json" then JSON.parse(code); true
      else true
      end
    rescue JSON::ParserError
      false
    end
  end
end
