# frozen_string_literal: true

module Lightek
  # Original terminal wordmarks for the development launcher. No Rails, network
  # access, model loading or credential inspection is performed here.
  module BootBanner
    GLYPHS = {
      "L" => ["#    ", "#    ", "#    ", "#    ", "#####"],
      "I" => ["#####", "  #  ", "  #  ", "  #  ", "#####"],
      "G" => [" ####", "#    ", "# ###", "#   #", " ####"],
      "H" => ["#   #", "#   #", "#####", "#   #", "#   #"],
      "T" => ["#####", "  #  ", "  #  ", "  #  ", "  #  "],
      "E" => ["#####", "#    ", "#### ", "#    ", "#####"],
      "K" => ["#   #", "#  # ", "###  ", "#  # ", "#   #"],
      "N" => ["#   #", "##  #", "# # #", "#  ##", "#   #"],
      "V" => ["#   #", "#   #", "#   #", " # # ", "  #  "],
      "A" => [" ### ", "#   #", "#####", "#   #", "#   #"]
    }.freeze

    module_function

    def wordmark(word, ink: "#")
      word.chars.map { |letter| GLYPHS.fetch(letter) }.transpose.map { |row| row.join(" ").rstrip.gsub("#", ink) }
    end

    def print!(environment:, io: $stdout, env: ENV)
      return if env["LIGHTEK_BOOT_BANNER"] == "0"

      terminal = io.tty? && env["TERM"] != "dumb"
      color = terminal && !env.key?("NO_COLOR")
      ink = terminal && io.external_encoding == Encoding::UTF_8 ? "█" : "#"
      llm_setting = case env["LLM_ENABLED"]
      when "false" then "disabled (native-only launch requested)"
      when "true" then "enabled by launch configuration"
      else "not explicitly set by launcher"
      end

      io.puts
      if terminal
        render_wordmark(io, "LIGHTEK", 36, ink, color)
        io.puts "  Lightek Business Operating System"
        io.puts
        render_wordmark(io, "NEVAEH", 35, ink, color)
        io.puts "  Native reasoning and orchestration"
      else
        io.puts "LIGHTEK | Business Operating System"
        io.puts "NEVAEH  | Native reasoning and orchestration"
      end
      io.puts "  Environment : #{environment.to_s.gsub(/[^a-zA-Z0-9_-]/, '')}"
      io.puts "  LLM setting : #{llm_setting}"
      io.puts "  Services    : Rails + Sidekiq"
      io.puts "  Status      : Starting (readiness not yet verified)"
      io.puts
      io.flush
    end

    def render_wordmark(io, word, color_code, ink, color)
      wordmark(word, ink: ink).each do |line|
        io.puts(color ? "\e[1;#{color_code}m  #{line}\e[0m" : "  #{line}")
      end
    end
  end
end
