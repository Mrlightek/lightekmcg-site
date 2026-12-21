# frozen_string_literal: true

require "minitest/autorun"
require "stringio"
require_relative "../../lib/lightek/boot_banner"

class LightekBootBannerTest < Minitest::Test
  def terminal(rows: 24, columns: 80, encoding: Encoding::UTF_8)
    StringIO.new("".encode("UTF-8")).tap do |io|
      io.define_singleton_method(:tty?) { true }
      io.define_singleton_method(:winsize) { [ rows, columns ] }
      io.define_singleton_method(:external_encoding) { encoding }
    end
  end

  def render(io, env)
    Lightek::BootBanner.print!(environment: "development", io: io, env: env)
    io.string
  end

  def clean(output)
    output.gsub(Lightek::BootBanner::SGR, "")
  end

  def assert_panel_fits(output, width, height)
    lines = clean(output).lines(chomp: true).reject(&:empty?)
    assert_equal height, lines.length
    assert lines.all? { |line| line.length == width }, lines.map(&:length).inspect
    assert_includes clean(output), "L I G H T E K"
    assert_includes clean(output), "GATEKEEPER"
    assert_includes clean(output), "NEVAEH"
    assert_includes clean(output), "Readiness not verified"
    assert_includes clean(output), "It's Lightek or it's nothing"
  end

  def test_plain_logs_report_configured_mode_without_claiming_readiness
    output = render(StringIO.new, { "LLM_ENABLED" => "false", "LLM_API_KEY" => "never-display" })
    %w[LIGHTEK GATEKEEPER NEVAEH].each { |name| assert_includes output, name }
    assert_includes output, "disabled (native-only launch requested)"
    assert_includes output, "readiness not yet verified"
    refute_includes output, "never-display"
    refute_includes output, "\e["
    refute_includes output, "▀"
    refute_match(/[\u2801-\u28ff]/, output)
  end

  def test_mac_terminal_with_unspecified_stdout_encoding
    output = render(terminal(encoding: nil), { "TERM" => "xterm-256color", "TERM_PROGRAM" => "Apple_Terminal", "LLM_ENABLED" => "false" })
    assert_panel_fits(output, 78, 18)
    assert_includes output, "\e[38;5;"
    assert_match(/[\u2801-\u28ff]/, output)
    refute_includes output, "▀"
    assert_includes output, "disabled (native-only)"
    refute_includes output, "\e[38;2;"
  end

  def test_full_truecolor_panel
    output = render(terminal(rows: 36, columns: 120), { "TERM" => "xterm-256color", "COLORTERM" => "truecolor" })
    assert_panel_fits(output, 96, 24)
    assert_includes output, "\e[38;2;"
    assert_includes output, ";48;2;"
    assert_match(/[\u2801-\u28ff]/, output)
    refute_includes output, "▀"
  end

  def test_no_color_non_utf8_terminal_and_opt_out
    [
      [ terminal, { "TERM" => "xterm-256color", "NO_COLOR" => "" } ],
      [ terminal(encoding: Encoding::US_ASCII), { "TERM" => "xterm-256color" } ],
      [ terminal, { "TERM" => "vt100" } ],
      [ terminal, { "TERM" => "xterm-256color", "LIGHTEK_TERMINAL_ART" => "ascii" } ]
    ].each do |io, settings|
      output = render(io, settings)
      assert_panel_fits(output, 78, 18)
      refute_includes output, "\e["
      assert_match(/\A\+[-]+\+/, output)
      assert_includes output, ">   <"
    end
    assert_empty render(terminal, { "TERM" => "xterm", "LIGHTEK_BOOT_BANNER" => "0" })
  end

  def test_small_and_dumb_terminals_do_not_print_art
    [ [ 19, 80 ], [ 24, 40 ] ].each do |rows, columns|
      output = render(terminal(rows: rows, columns: columns), { "TERM" => "xterm-256color" })
      refute_includes output, "\e["
      assert_includes output, "GATEKEEPER"
      assert_includes output, "It's Lightek or it's nothing"
      refute_includes output, "▀"
    end
    output = render(terminal, { "TERM" => "dumb" })
    refute_includes output, "\e["
  end

  def test_assets_have_exact_dimensions_and_sgr_only
    [ [ "compact", 29, 16 ], [ "full", 40, 22 ] ].each do |name, width, height|
      [ 24, 256 ].each do |mode|
        art = File.readlines(File.join(Lightek::BootBanner::ART, "guardian-panel-#{name}-#{mode}.ansi"), chomp: true)
        assert_equal height, art.length
        art.each do |line|
          assert_equal width, clean(line).length
          assert_match(/\A[ \u2801-\u28ff]+\z/, clean(line))
          refute_includes line, "▀"
          assert line.end_with?("\e[0m")
        end
      end
    end
  end

  def test_readiness_and_environment_are_safe
    io = terminal
    Lightek::BootBanner.print!(environment: "dev\e[2J\n" + "a" * 80, io: io, env: { "TERM" => "xterm-256color", "LLM_ENABLED" => "false" })
    assert_panel_fits(io.string, 78, 18)
    refute_includes io.string, "\e[2J"
    refute_includes io.string, "a" * 25
  end
end
