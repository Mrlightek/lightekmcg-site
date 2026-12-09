# frozen_string_literal: true

require "json"

graphics = JSON.parse(File.read("outputs/graphics.json"))
pairs = File.readlines(ARGV.fetch(0), chomp: true).map(&:strip).each_slice(2).to_a
raise "DXF needs a closed, four-vertex polyline" unless pairs.include?(["0", "LWPOLYLINE"]) &&
  pairs.include?(["70", "1"]) && pairs.include?(["90", "4"])

x = pairs.select { |code, _| code == "10" }.map { |_, value| Integer(value, 10) }
y = pairs.select { |code, _| code == "20" }.map { |_, value| Integer(value, 10) }
unless x.size == 4 && y.size == 4 && x[0] == x[3] && x[1] == x[2] &&
       y[0] == y[1] && y[2] == y[3] && x[1] > x[0] && y[2] > y[1]
  raise "Expected a counterclockwise axis-aligned rectangle in millimeters"
end

File.write("outputs/cad.json", JSON.generate(graphics.merge("units" => "mm", "width_mm" => x[1] - x[0],
                                                           "height_mm" => y[2] - y[1])))
