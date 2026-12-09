# frozen_string_literal: true

require "zlib"

module LightekUniversity
  module PNG
    SIGNATURE = "\x89PNG\r\n\x1a\n".b.freeze

    module_function

    def valid?(bytes)
      return false unless bytes.start_with?(SIGNATURE)

      offset = SIGNATURE.bytesize
      dimensions = nil
      compressed = []
      ended_data = false
      while offset + 12 <= bytes.bytesize
        length, tag = bytes.byteslice(offset, 8).unpack("Na4")
        finish = offset + 8 + length
        return false if finish + 4 > bytes.bytesize || !tag.match?(/\A[A-Za-z]{4}\z/)

        data = bytes.byteslice(offset + 8, length)
        crc = bytes.byteslice(finish, 4).unpack1("N")
        return false unless Zlib.crc32(data, Zlib.crc32(tag)) == crc

        if dimensions.nil?
          return false unless tag == "IHDR" && length == 13
          dimensions = layout(data)
          return false unless dimensions
        elsif tag == "IDAT"
          return false if ended_data
          compressed << data
        elsif tag == "IEND"
          return length.zero? && !compressed.empty? && finish + 4 == bytes.bytesize &&
            valid_scanlines?(compressed, *dimensions)
        else
          return false if tag != "PLTE" && tag.match?(/\A[A-Z]/)
          ended_data ||= !compressed.empty?
        end
        offset = finish + 4
      end
      false
    end

    def layout(header)
      width, height, depth, color, compression, filter, interlace = header.unpack("NNCCCCC")
      return unless width.positive? && height.positive? && depth == 8 && [2, 6].include?(color)
      return unless [compression, filter, interlace].all?(&:zero?)

      stride = width * (color == 6 ? 4 : 3) + 1
      [stride, height] if stride * height <= Files::LIMIT
    end

    def valid_scanlines?(compressed, stride, height)
      inflater = Zlib::Inflate.new
      length = 0
      consume = lambda do |chunk|
        return false if length + chunk.bytesize > stride * height
        index = (-length) % stride
        while index < chunk.bytesize
          return false if chunk.getbyte(index) > 4
          index += stride
        end
        length += chunk.bytesize
        true
      end
      compressed.each do |segment|
        return false if inflater.finished?
        inflater.inflate(segment) { |chunk| return false unless consume.call(chunk) }
      end
      inflater.finished? && inflater.total_in == compressed.sum(&:bytesize) && length == stride * height
    rescue Zlib::Error
      false
    ensure
      inflater&.close
    end
  end
end
