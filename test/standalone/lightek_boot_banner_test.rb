# frozen_string_literal: true

require "minitest/autorun"
require "stringio"
require_relative "../../lib/lightek/boot_banner"

class LightekBootBannerTest < Minitest::Test
  def terminal
    StringIO.new("".encode("UTF-8")).tap { |io| def io.tty? = true }
  end

  def render(io, env)
    Lightek::BootBanner.print!(environment: "development", io: io, env: env)
    io.string
  end

  def test_plain_logs_report_configured_mode_without_claiming_readiness
    output = render(StringIO.new, {"LLM_ENABLED" => "false", "LLM_API_KEY" => "never-display"})
    %w[LIGHTEK GATEKEEPER NEVAEH].each { |name| assert_includes output, name }
    assert_includes output, "disabled (native-only launch requested)"
    assert_includes output, "readiness not yet verified"
    refute_includes output, "never-display"
    refute_includes output, "\e["
  end

  def test_art_has_full_and_compact_versions
    {"guardian" => 44, "guardian-compact" => 28}.each do |name, width|
      plain = File.readlines(File.join(Lightek::BootBanner::ART, "#{name}.txt"), chomp: true)
      refute_empty plain
      assert plain.all? { |line| line.size <= width }
      ansi = File.read(File.join(Lightek::BootBanner::ART, "#{name}.ansi"))
      assert_includes ansi, "\e[38;2;"
      assert ansi.lines.all? { |line| line.gsub(/\e\[[0-9;]+m/, "").chomp.size <= width }
    end
  end

  def test_color_modes_and_opt_out
    output = render(terminal, {"TERM" => "xterm-256color", "COLORTERM" => "truecolor"})
    assert_includes output, "\e[38;2;"
    output = render(terminal, {"TERM" => "xterm-256color"})
    assert_includes output, "\e[38;5;"
    refute_includes output, "\e[38;2;"
    output = render(terminal, {"TERM" => "xterm-256color", "NO_COLOR" => ""})
    refute_includes output, "\e["
    assert_includes output, File.read(File.join(Lightek::BootBanner::ART, "guardian-compact.txt"))
    assert_empty render(terminal, {"TERM" => "xterm", "LIGHTEK_BOOT_BANNER" => "0"})
  end

  def test_tiny_terminal_does_not_print_art
    output = render(terminal, {"TERM" => "xterm-256color", "COLUMNS" => "20"})
    refute_includes output, "\e["
    assert_includes output, "GATEKEEPER"
    refute_includes output, File.read(File.join(Lightek::BootBanner::ART, "guardian-compact.txt"))
  end
end
