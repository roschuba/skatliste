"""Erzeugt die App-Icons (grüner Hintergrund, weißes Kreuz-Symbol) ohne externe Bibliotheken."""
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(__file__), "..", "icons")
BG = (27, 94, 32)
FG = (255, 255, 255)


def club(size):
    px = bytearray()
    cx = size / 2
    r = size * 0.17
    circles = [(cx, size * 0.34), (cx - size * 0.17, size * 0.56), (cx + size * 0.17, size * 0.56)]
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            inside = any((x - a) ** 2 + (y - b) ** 2 <= r * r for a, b in circles)
            stem_w = size * 0.05 + max(0, y - size * 0.55) * 0.18
            if size * 0.38 < y < size * 0.82 and abs(x - cx) <= stem_w:
                inside = True
            corner = size * 0.2
            # abgerundete Ecken des Hintergrunds (für iOS egal, fürs Manifest hübscher)
            dx = max(corner - x, x - (size - 1 - corner), 0)
            dy = max(corner - y, y - (size - 1 - corner), 0)
            transparent = dx * dx + dy * dy > corner * corner
            color = FG if inside else BG
            row += bytes(color) + (b"\x00" if transparent else b"\xff")
        px += row
    return bytes(px)


def png(size, path):
    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(club(size), 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as fh:
        fh.write(data)


os.makedirs(OUT, exist_ok=True)
png(192, os.path.join(OUT, "icon-192.png"))
png(512, os.path.join(OUT, "icon-512.png"))
png(180, os.path.join(OUT, "apple-touch-icon.png"))
print("Icons erzeugt in", os.path.abspath(OUT))
