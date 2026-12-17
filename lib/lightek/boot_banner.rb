# frozen_string_literal: true

require "io/console"

module Lightek
  # Branding only: no Rails, network, model loading or credential inspection.
  module BootBanner
    ART = File.expand_path("brand", __dir__).freeze

    module_function

    def print!(environment:, io: $stdout, env: ENV)
      return if env["LIGHTEK_BOOT_BANNER"] == "0"

      terminal = io.tty? && env["TERM"] != "dumb"
      llm_setting = case env["LLM_ENABLED"]
      when "false" then "disabled (native-only launch requested)"
      when "true" then "enabled by launch configuration"
      else "not explicitly set by launcher"
      end

      io.puts
      render_guardian(io, env) if terminal
      io.puts "LIGHTEK | Business Operating System"
      io.puts "GATEKEEPER | Infrastructure and policy enforcement"
      io.puts "NEVAEH | Native reasoning and orchestration"
      io.puts "  Environment : #{environment.to_s.gsub(/[^a-zA-Z0-9_-]/, '')}"
      io.puts "  LLM setting : #{llm_setting}"
      io.puts "  Services    : Rails + Sidekiq"
      io.puts "  Status      : Starting (readiness not yet verified)"
      io.puts
      io.flush
    end

    def render_guardian(io, env)
      rows, columns = io.respond_to?(:winsize) ? io.winsize : [0, 0]
      columns = Integer(env.fetch("COLUMNS", "80"), exception: false) || 80 if columns.to_i <= 0
      rows = Integer(env.fetch("LINES", "30"), exception: false) || 30 if rows.to_i <= 0
      return if columns < 30 || rows < 21

      compact = columns < 60 || rows < 33
      name = compact ? "guardian-compact" : "guardian"
      utf8 = io.external_encoding == Encoding::UTF_8
      color = !env.key?("NO_COLOR") && utf8
      truecolor = color && %w[truecolor 24bit].include?(env["COLORTERM"])
      palette = color && env["TERM"].to_s.include?("256color")
      if truecolor || palette
        art = File.read(File.join(ART, "#{name}.ansi"), encoding: "UTF-8")
        art = ansi256(art) unless truecolor
        io.write(art)
      else
        io.write(File.read(File.join(ART, "#{name}.txt")))
      end
      io.puts
    rescue SystemCallError, IOError
      # Missing art or an unavailable terminal size never prevents startup.
      nil
    end

    def ansi256(art)
      art.gsub(/\e\[(38|48);2;(\d+);(\d+);(\d+)m/) do
        mode, *rgb = Regexp.last_match.captures
        levels = [0, 95, 135, 175, 215, 255]
        r, g, b = rgb.map { |channel| levels.each_index.min_by { |i| (levels[i] - channel.to_i).abs } }
        "\e[#{mode};5;#{16 + 36 * r + 6 * g + b}m"
      end
    end
  end
end
