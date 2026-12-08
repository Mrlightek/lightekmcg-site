"""Dependency-free PNG integrity and dimensions check."""

import struct
import zlib


SIGNATURE = b"\x89PNG\r\n\x1a\n"


def verify_png(path, size=None):
    """Check a non-interlaced 8-bit RGB/RGBA PNG, including its full compressed stream."""
    def checked(condition, message):
        if not condition:
            raise ValueError(f"{path.name}: {message}")

    dimensions = None
    decoder = zlib.decompressobj()
    row = b"", 0, 0  # remaining row data, scanline length, total decompressed bytes
    with path.open("rb") as source:
        checked(source.read(8) == SIGNATURE, "invalid PNG signature")
        while True:
            header = source.read(8)
            checked(len(header) == 8, "truncated PNG chunk")
            length, kind = struct.unpack(">I4s", header)
            checked(length <= 64 * 1024 * 1024, "PNG chunk exceeds the frame budget")
            data = source.read(length)
            crc = source.read(4)
            checked(len(data) == length and len(crc) == 4, "truncated PNG chunk")
            checked(zlib.crc32(data, zlib.crc32(kind)) == int.from_bytes(crc, "big"), "invalid PNG checksum")
            if dimensions is None:
                checked(kind == b"IHDR" and length == 13, "missing PNG header")
                width, height, bits, color, compression, filter_method, interlace = struct.unpack(">IIBBBBB", data)
                dimensions = width, height
                checked(width > 0 and height > 0 and width * height <= 32 * 1024 * 1024, "invalid PNG dimensions")
                checked(size is None or size == dimensions, "PNG dimensions do not match sequence")
                checked(bits == 8 and color in (2, 6) and compression == filter_method == interlace == 0,
                        "expected an 8-bit RGB or RGBA PNG")
                row = b"", width * (3 if color == 2 else 4) + 1, 0
            elif kind == b"IDAT":
                leftover, stride, total = row
                while data:
                    try:
                        part = decoder.decompress(data, 65536)
                    except zlib.error as exc:
                        raise ValueError(f"{path.name}: invalid PNG image data") from exc
                    data = decoder.unconsumed_tail
                    total += len(part)
                    checked(total <= stride * dimensions[1] and not decoder.unused_data, "invalid PNG scanline count")
                    scanlines = leftover + part
                    end = len(scanlines) // stride * stride
                    checked(all(value <= 4 for value in scanlines[:end:stride]), "invalid PNG scanline filter")
                    leftover = scanlines[end:]
                row = leftover, stride, total
            elif kind == b"IEND":
                checked(length == 0 and decoder.eof and row[2] == row[1] * dimensions[1] and not source.read(1),
                        "incomplete PNG image data")
                return dimensions
            else:
                checked(kind[0] & 32 or kind == b"PLTE", "unsupported critical PNG chunk")
