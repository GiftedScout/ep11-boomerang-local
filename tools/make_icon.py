"""Generate the app icon (build/icon.ico + build/icon.png) with pure Python.

No third-party imaging libraries: a tiny SDF rasterizer draws a dark rounded
square with an orange boomerang, then wraps PNG frames into an ICO container.
Run: python tools/make_icon.py
"""
import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build"
OUT.mkdir(exist_ok=True)


def png_bytes(w, h, rgba_rows):
    raw = b"".join(b"\x00" + bytes(row) for row in rgba_rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / (vx * vx + vy * vy)))
    dx, dy = px - (ax + vx * t), py - (ay + vy * t)
    return math.hypot(dx, dy)


def sample(u, v):
    """u,v in [0,1] -> (r,g,b,a) floats 0..255 / 0..1."""
    d_bg = max(abs(u - 0.5) - 0.5, abs(v - 0.5) - 0.5)
    r = 0.215
    ru = abs(u - 0.5) - (0.5 - r)
    rv = abs(v - 0.5) - (0.5 - r)
    sd = math.hypot(max(ru, 0.0), max(rv, 0.0)) + min(max(ru, rv), 0.0) - r
    if d_bg <= 0 and sd > 0.0:
        return (0, 0, 0, 0)
    # rounded-square background gradient
    col = mix((44, 38, 33), (18, 16, 14), v / 1.0)
    edge = max(0.0, min(1.0, -sd * 18.0))
    if sd > -0.045:
        col = mix((118, 92, 58), col, edge * 0.55 + 0.45)
    # boomerang: two capsule arms meeting at a vertex
    vx, vy = 0.36, 0.70
    t1x, t1y = 0.80, 0.55
    t2x, t2y = 0.61, 0.19
    thick = 0.082
    d = min(seg_dist(u, v, vx, vy, t1x, t1y), seg_dist(u, v, vx, vy, t2x, t2y))
    if d < thick + 0.02:
        a = max(0.0, min(1.0, (thick + 0.006 - d) / 0.012))
        if a > 0:
            hatch = 0.5 + 0.5 * math.sin((u + v) * 42.0)
            arm = mix((245, 165, 36), (255, 212, 122), (1.0 - v) * 0.75 + hatch * 0.08)
            col = mix(col, arm, a)
            # inner highlight ridge
            if abs(d - thick * 0.42) < 0.012 and a > 0.6:
                col = mix(col, (255, 246, 214), 0.35 * a)
    # small white mote (the dart) near upper left
    dm = math.hypot(u - 0.30, v - 0.30)
    if dm < 0.07:
        a = max(0.0, min(1.0, (0.062 - dm) / 0.01))
        col = mix(col, (250, 248, 243), a)
    # subtle cool rim light on the bottom-right for depth
    if 0.0 < sd > -0.02:
        pass
    return (col[0], col[1], col[2], 1.0)


def render(size, ss=3):
    rows = []
    inv = 1.0 / (size * ss)
    for y in range(size):
        row = bytearray()
        for x in range(size):
            ar = ag = ab = aa = 0.0
            for sy in range(ss):
                for sx in range(ss):
                    u = (x * ss + sx + 0.5) * inv
                    v = (y * ss + sy + 0.5) * inv
                    r, g, b, a = sample(u, v)
                    ar += r * a
                    ag += g * a
                    ab += b * a
                    aa += a
            n = ss * ss
            a = aa / n
            if aa > 0:
                row += bytes((
                    int(max(0, min(255, round(ar / aa)))),
                    int(max(0, min(255, round(ag / aa)))),
                    int(max(0, min(255, round(ab / aa)))),
                    int(max(0, min(255, round(a * 255)))),
                ))
            else:
                row += b"\x00\x00\x00\x00"
        rows.append(row)
    return png_bytes(size, size, rows)


SIZES = [16, 24, 32, 48, 64, 128, 256]
frames = [(s, render(s, 4 if s <= 48 else 3)) for s in SIZES]
(OUT / "icon.png").write_bytes(frames[-1][1])

ico = struct.pack("<HHH", 0, 1, len(frames))
offset = 6 + 16 * len(frames)
entries = b""
for s, data in frames:
    entries += struct.pack("<BBBBHHII", 0 if s >= 256 else s, 0 if s >= 256 else s, 0, 0, 1, 32, len(data), offset)
    offset += len(data)
(OUT / "icon.ico").write_bytes(ico + entries + b"".join(d for _, d in frames))
print("wrote", OUT / "icon.ico", (OUT / "icon.ico").stat().st_size, "bytes;", OUT / "icon.png")
