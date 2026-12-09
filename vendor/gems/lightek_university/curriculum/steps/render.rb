# frozen_string_literal: true

require "json"
require "digest"
require "zlib"

def chunk(tag, bytes)
  [bytes.bytesize].pack("N") + tag + bytes + [Zlib.crc32(bytes, Zlib.crc32(tag))].pack("N")
end

def render_frame(frame, layout)
  canvas_width, canvas_height, part_width, part_height, color = layout
  x, y = frame.values_at("x", "y")
  unless x.positive? && y.positive? && x + part_width < canvas_width && y + part_height < canvas_height
    raise "Keep the cutout within a transparent border"
  end

  blank = "\0".b * (canvas_width * 4 + 1)
  drawn = ("\0".b * (x * 4 + 1)) + (color * part_width) + ("\0".b * ((canvas_width - x - part_width) * 4))
  raw = (blank * y) + (drawn * part_height) + (blank * (canvas_height - y - part_height))
  header = [canvas_width, canvas_height, 8, 6, 0, 0, 0].pack("NNCCCCC")
  bytes = "\x89PNG\r\n\x1a\n".b + chunk("IHDR", header) +
    chunk("IDAT", Zlib.deflate(raw)) + chunk("IEND", "".b)
  File.binwrite(frame.fetch("path"), bytes)
  pixels = raw.bytes.each_slice(canvas_width * 4 + 1).flat_map { |row| row.drop(1).each_slice(4).to_a }
  {"opaque" => pixels.count { |pixel| pixel[3] == 255 },
   "alpha_clean" => pixels.none? { |pixel| pixel[3].zero? && pixel.first(3).any?(&:positive?) }}
end

sequence = JSON.parse(File.read("outputs/sequence.json"))
width, height, scale = sequence.values_at("width", "height", "mm_per_pixel")
part_width, part_height = sequence.values_at("width_mm", "height_mm").map do |size|
  raise "Geometry must align to the pixel grid" unless size.positive? && size % scale == 0
  size / scale
end
raise "Unsupported cadence" unless [24, 30].include?(sequence.fetch("fps"))

frames = sequence.fetch("frames")
layout = [width, height, part_width, part_height, sequence.fetch("rgb").pack("C*") + "\xff".b]
quality = frames.map { |frame| render_frame(frame, layout) }
package = {
  "purpose" => ARGV.fetch(0),
  "canvas" => [width, height],
  "fps" => sequence.fetch("fps"),
  "artifacts" => Dir["outputs/*"].sort.map do |filename|
    {"path" => filename, "sha256" => Digest::SHA256.file(filename).hexdigest}
  end
}
File.write("outputs/delivery.json", JSON.generate(package))
File.write("metrics.json", JSON.generate(
  "palette_rgb" => sequence.fetch("rgb").join("-"), "swatch" => sequence.fetch("swatch"),
  "width_mm" => sequence.fetch("width_mm"), "height_mm" => sequence.fetch("height_mm"),
  "frame_count" => frames.size, "fps" => sequence.fetch("fps"),
  "alpha_clean" => quality.all? { |result| result.fetch("alpha_clean") },
  "opaque_total" => quality.sum { |result| result.fetch("opaque") },
  "ticks_contiguous" => frames.map { |frame| frame.fetch("tick") } == (0...frames.size).to_a,
  "x_span" => frames.map { |frame| frame.fetch("x") }.minmax.reverse.reduce(:-),
  "y_span" => frames.map { |frame| frame.fetch("y") }.minmax.reverse.reduce(:-),
  "delivery_purpose" => package.fetch("purpose"),
  "delivery_hashes_match" => package.fetch("artifacts").all? do |item|
    Digest::SHA256.file(item.fetch("path")).hexdigest == item.fetch("sha256")
  end
))
