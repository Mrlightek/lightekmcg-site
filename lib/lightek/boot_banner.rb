# frozen_string_literal: true

require "io/console"

module Lightek
  # Branding only: no Rails, network, model loading or credential inspection.
  module BootBanner
    ART = File.expand_path("brand", __dir__).freeze
    MOTTO = "It's Lightek or it's nothing".freeze
    RESET = "\e[0m"
    SGR = /\e\[[0-9;]+m/

    module_function

    def print!(environment:, io: $stdout, env: ENV)
      return if env["LIGHTEK_BOOT_BANNER"] == "0"

      name = environment.to_s.gsub(/[^a-zA-Z0-9_-]/, "")[0, 24]
      setting = case env["LLM_ENABLED"]
      when "false" then "disabled (native-only)"
      when "true" then "enabled (configured)"
      else "not explicitly set"
      end

      terminal = io.tty? && env["TERM"] != "dumb"
      rows, columns = terminal ? size(io, env) : [ 0, 0 ]
      color = terminal ? color_mode(io, env) : nil
      if columns >= 79 && rows >= 22
        full = columns >= 99 && rows >= 31
        panel = build_panel(name, setting, color, full: full)
        io.puts(*panel)
      else
        # Keep original plain status semantics for CI, logs and narrow terminals.
        io.puts "LIGHTEK | Business Operating System"
        io.puts MOTTO if terminal
        io.puts "GATEKEEPER | Infrastructure and policy enforcement"
        io.puts "NEVAEH | Native reasoning and orchestration"
        io.puts "  Environment : #{name}"
        io.puts "  LLM setting : #{setting == 'disabled (native-only)' ? 'disabled (native-only launch requested)' : setting}"
        io.puts "  Services    : Rails + Sidekiq"
        io.puts "  Status      : Starting (readiness not yet verified)"
      end
      io.puts
      io.flush
    end

    def size(io, env)
      rows, columns = io.respond_to?(:winsize) ? io.winsize : [ 0, 0 ]
      rows = dimension(rows, env["LINES"], 24)
      columns = dimension(columns, env["COLUMNS"], 80)
      [ rows, columns ]
    rescue SystemCallError, IOError
      [ dimension(nil, env["LINES"], 24), dimension(nil, env["COLUMNS"], 80) ]
    end

    def dimension(value, fallback, default)
      return value if value.to_i.positive?

      parsed = Integer(fallback.to_s, exception: false)
      parsed && parsed.positive? ? parsed : default
    end

    def color_mode(io, env)
      return nil if env.key?("NO_COLOR") || env["LIGHTEK_TERMINAL_ART"] == "ascii"

      # Ruby's stdout may report nil for the external encoding on macOS.
      encoding = io.external_encoding || Encoding.default_external
      return nil unless encoding == Encoding::UTF_8

      term = env["TERM"].to_s
      return nil if term.empty? || term == "dumb"
      return 24 if %w[truecolor 24bit].include?(env["COLORTERM"])
      return 256 if term.include?("256color") || (env["TERM_PROGRAM"] == "Apple_Terminal" && term.start_with?("xterm"))

      nil
    end

    def build_panel(environment, setting, color, full:)
      width = full ? 96 : 78
      art_width = full ? 40 : 29
      height = full ? 22 : 16
      portrait = load_portrait(color, full: full, width: art_width, height: height)
      # If art is absent/corrupt, preserve a complete, safe monochrome panel.
      color = nil unless portrait
      portrait ||= mono_portrait(art_width, height)
      edge = color ? [ "╭", "╮", "╰", "╯", "─", "│" ] : [ "+", "+", "+", "+", "-", "|" ]
      tl, tr, bl, br, horizontal, vertical = edge
      border = ->(text) { paint(text, color, 67) }
      right_width = width - art_width - 7
      right = [
        [ "L I G H T E K", 81, true ],
        [ "Business Operating System", 255, false ],
        [ "", 250, false ],
        [ "GATEKEEPER", 255, true ],
        [ "Infrastructure & policy enforcement", 250, false ],
        [ "", 250, false ],
        [ "NEVAEH", 255, true ],
        [ "Native reasoning & orchestration", 250, false ],
        [ "", 250, false ],
        [ horizontal * [ right_width - 2, 38 ].min, 67, false ],
        [ "ENVIRONMENT   #{environment}", 255, false ],
        [ "LLM           #{setting}", 255, false ],
        [ "SERVICES      Rails + Sidekiq", 255, false ],
        [ "", 250, false ],
        [ "STARTING      Readiness not verified", 81, true ],
        [ MOTTO, 250, false ]
      ]
      offset = (height - right.length) / 2
      lines = [ border.call(tl + horizontal * (width - 2) + tr) ]
      height.times do |i|
        item = i >= offset ? right[i - offset] : nil
        content, shade, bold = item || [ "", 250, false ]
        right_cell = paint(content[0, right_width].ljust(right_width), color, shade, bold: bold)
        lines << "#{border.call(vertical)}#{paint(" ", color, 67)}#{portrait[i]}#{paint("   ", color, 67)}#{right_cell}#{paint(" ", color, 67)}#{border.call(vertical)}"
      end
      lines << border.call(bl + horizontal * (width - 2) + br)
      lines
    end

    def paint(text, color, shade, bold: false)
      return text unless color

      "\e[#{bold ? '1;' : ''}38;5;#{shade};48;5;233m#{text}#{RESET}"
    end

    def load_portrait(color, full:, width:, height:)
      return nil unless color

      file = "guardian-panel-#{full ? 'full' : 'compact'}-#{color}.ansi"
      rows = File.readlines(File.join(ART, file), encoding: "UTF-8", chomp: true)
      return nil unless rows.length == height && rows.all? { |row| row.gsub(SGR, "").match?(/\A[ \u2801-\u28ff]{#{width}}\z/) }

      rows
    rescue SystemCallError, IOError, ArgumentError
      nil
    end

    def mono_portrait(width, height)
      rows = File.readlines(File.join(ART, "guardian-compact.txt"), encoding: "US-ASCII", chomp: true)
      rows = rows.first(height)
      offset = (height - rows.length) / 2
      Array.new(height) do |index|
        (index >= offset ? rows[index - offset].to_s : "").center(width)[0, width]
      end
    rescue SystemCallError, IOError, ArgumentError
      Array.new(height, " " * width)
    end
  end
end
