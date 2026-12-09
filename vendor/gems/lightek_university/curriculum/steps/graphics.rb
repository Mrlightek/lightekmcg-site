# frozen_string_literal: true

require "json"

source = File.read(ARGV.fetch(0), encoding: "UTF-8")
raise "Expected a GIMP palette" unless source.lines.first&.strip == "GIMP Palette"

swatch = source.match(/^([0-9]{1,3}) +([0-9]{1,3}) +([0-9]{1,3}) +([A-Za-z][A-Za-z0-9_-]*)\s*$/)
raise "Missing palette swatch" unless swatch

rgb = swatch.captures.first(3).map(&:to_i)
raise "Palette channels must be 8-bit" unless rgb.all? { |channel| channel.between?(0, 255) }

File.write("outputs/graphics.json", JSON.generate("swatch" => swatch[4], "rgb" => rgb, "color_space" => "sRGB"))
