# frozen_string_literal: true

require "minitest/autorun"
require "stringio"
require_relative "../../lib/lightek/boot_banner"

class LightekBootBannerTest < Minitest::Test
  def terminal
    StringIO.new.tap { |io| def io.tty? = true }
  end

  def test_plain_logs_report_configured_mode_without_claiming_readiness
    io = StringIO.new
    Lightek::BootBanner.print!(environment: "development", io: io,
      env: {"LLM_ENABLED" => "false", "LLM_API_KEY" => "never-display"})
    assert_includes io.string, "LIGHTEK"
    assert_includes io.string, "NEVAEH"
    assert_includes io.string, "disabled (native-only launch requested)"
    assert_includes io.string, "readiness not yet verified"
    refute_includes io.string, "never-display"
    refute_includes io.string, "\e["
  end

  def test_original_wordmarks_fit_an_80_column_terminal
    %w[LIGHTEK NEVAEH].each do |word|
      art = Lightek::BootBanner.wordmark(word)
      assert_equal 5, art.size
      assert art.all? { |line| line.size <= 60 }
    end
  end

  def test_terminal_color_respects_no_color_and_opt_out
    io = terminal
    Lightek::BootBanner.print!(environment: "development", io: io, env: {"TERM" => "xterm"})
    assert_includes io.string, "\e[1;36m"
    assert_includes io.string, "\e[1;35m"
    assert_includes io.string, "\e[0m"
    io = terminal
    Lightek::BootBanner.print!(environment: "development", io: io, env: {"TERM" => "xterm", "NO_COLOR" => ""})
    refute_includes io.string, "\e["
    io = terminal
    Lightek::BootBanner.print!(environment: "development", io: io, env: {"LIGHTEK_BOOT_BANNER" => "0"})
    assert_empty io.string
  end
end
