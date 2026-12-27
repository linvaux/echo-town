"""Build hand-ink facades for every EchoTown building.

Draws each building from the same footprint as BUILDINGS in server/map.ts
(exported to scripts/building-layout.json), at 4× world resolution, then
writes /sprites/buildings/<id>.png and a small manifest.

Run with Pillow available:
    python scripts/build_buildings.py
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "sprites" / "buildings"
LAYOUT = ROOT / "scripts" / "building-layout.json"
OUT_SCALE = 4
SUPERSAMPLE = 2
INK = (46, 35, 29, 255)
INK_SOFT = (77, 58, 46, 255)
PAPER = (248, 236, 207, 255)


def rgba(color, alpha: int = 255) -> tuple[int, int, int, int]:
    if isinstance(color, tuple):
        return (color[0], color[1], color[2], alpha)
    value = color.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), alpha)


def mix(a, b, t: float) -> tuple[int, int, int, int]:
    ca, cb = rgba(a), rgba(b)
    return tuple(int(ca[i] * (1 - t) + cb[i] * t) for i in range(4))


class BArt:
    def __init__(self, w: float, h: float) -> None:
        self.w = w
        self.h = h
        self.S = OUT_SCALE * SUPERSAMPLE
        self.im = Image.new("RGBA", (self._p(w), self._p(h)), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def _p(self, value: float) -> int:
        return int(round(value * self.S))

    def finish(self) -> Image.Image:
        return self.im.resize((int(self.w * OUT_SCALE), int(self.h * OUT_SCALE)), Image.Resampling.LANCZOS)

    def rr(self, x0, y0, x1, y1, r, fill, outline=None, width=1.5):
        self.d.rounded_rectangle(
            [self._p(x0), self._p(y0), self._p(x1), self._p(y1)],
            radius=self._p(r),
            fill=fill,
            outline=outline,
            width=self._p(width) if outline else 0,
        )

    def ell(self, cx, cy, rx, ry, fill, outline=None, width=1.5):
        self.d.ellipse(
            [self._p(cx - rx), self._p(cy - ry), self._p(cx + rx), self._p(cy + ry)],
            fill=fill,
            outline=outline,
            width=self._p(width) if outline else 0,
        )

    def poly(self, pts, fill, outline=None, width=1.8):
        p = [(self._p(x), self._p(y)) for x, y in pts]
        self.d.polygon(p, fill=fill)
        if outline:
            self.d.line(p + [p[0]], fill=outline, width=self._p(width), joint="curve")

    def line(self, pts, fill, width=1.2):
        self.d.line(
            [(self._p(x), self._p(y)) for x, y in pts],
            fill=fill,
            width=max(1, self._p(width)),
            joint="curve",
        )

    def arc(self, cx, cy, rx, ry, start, end, fill, width=1.4):
        self.d.arc(
            [self._p(cx - rx), self._p(cy - ry), self._p(cx + rx), self._p(cy + ry)],
            start=start,
            end=end,
            fill=fill,
            width=max(1, self._p(width)),
        )


CHIMNEYS = {"library", "clinic", "home_north", "bakery", "cafe", "tavern", "home_west1", "home_west2", "home_east1", "home_east2", "home_south", "newsroom", "workshop"}
AWNING = {"bakery", "cafe", "tavern", "flower", "workshop"}
VINES = {"flower"}
WINDOW_BOX = {"flower", "bakery", "cafe", "home_north", "home_west1", "home_west2", "home_east1", "home_east2", "home_south"}


def draw_motif(a: BArt, kind: str, cx: float, cy: float, color: tuple[int, int, int, int]) -> None:
    ink = INK_SOFT
    if kind == "library":
        a.rr(cx - 6, cy - 4.5, cx - 0.8, cy + 5, 1.1, (245, 229, 194, 255), ink, 1.0)
        a.rr(cx + 0.8, cy - 4.5, cx + 6, cy + 5, 1.1, (236, 208, 164, 255), ink, 1.0)
        a.line([(cx, cy - 4), (cx, cy + 4.6)], ink, 1.0)
        a.line([(cx - 4.5, cy - 1.5), (cx - 2, cy - 1.5)], color, 0.8)
        a.line([(cx + 2, cy - 1.5), (cx + 4.5, cy - 1.5)], color, 0.8)
    elif kind == "flower":
        for i in range(5):
            angle = -math.pi / 2 + i * math.pi * 2 / 5
            a.ell(cx + math.cos(angle) * 3.8, cy + math.sin(angle) * 3.8, 2.8, 2.4, color, ink, 0.7)
        a.ell(cx, cy, 1.8, 1.8, (247, 218, 134, 255))
        a.line([(cx, cy + 4), (cx, cy + 6.5)], (79, 111, 78, 255), 1.1)
    elif kind == "townhall":
        pts = []
        for i in range(10):
            r = 5.8 if i % 2 == 0 else 2.5
            angle = -math.pi / 2 + i * math.pi / 5
            pts.append((cx + math.cos(angle) * r, cy + math.sin(angle) * r))
        a.poly(pts, rgba(color), ink, 0.8)
        a.ell(cx, cy, 1.2, 1.2, (252, 236, 196, 255))
    elif kind == "clinic":
        a.rr(cx - 2.1, cy - 6, cx + 2.1, cy + 6, 1.1, rgba(color), ink, 0.8)
        a.rr(cx - 6, cy - 2.1, cx + 6, cy + 2.1, 1.1, rgba(color), ink, 0.8)
    elif kind == "bakery":
        a.ell(cx, cy + 1, 6.3, 4.6, (236, 190, 117, 255), ink, 1.0)
        a.arc(cx, cy + 4.5, 5.0, 3.0, 200, 340, ink, 0.9)
        a.line([(cx - 3.6, cy - 0.6), (cx - 2.7, cy + 1.2)], (165, 116, 61, 255), 0.9)
        a.line([(cx, cy - 2.4), (cx + 0.9, cy), ], (165, 116, 61, 255), 0.9)
    elif kind == "cafe":
        a.rr(cx - 5.5, cy - 2.5, cx + 3.5, cy + 5.2, 2.6, (245, 229, 194, 255), ink, 1.0)
        a.arc(cx + 4.3, cy + 1.2, 2.7, 2.7, -80, 80, ink, 1.2)
        a.line([(cx - 2.8, cy - 3.8), (cx - 1.9, cy - 5.8)], (238, 226, 202, 255), 1.0)
        a.line([(cx + 0.3, cy - 3.8), (cx + 1.2, cy - 5.8)], (238, 226, 202, 255), 1.0)
    elif kind == "tavern":
        a.rr(cx - 4.5, cy - 2.8, cx + 3.6, cy + 5.3, 1.6, (239, 208, 146, 255), ink, 1.0)
        a.arc(cx + 3.9, cy + 1.2, 2.7, 2.7, -80, 80, ink, 1.2)
        a.ell(cx - 0.5, cy - 2.7, 4.8, 1.9, (250, 238, 205, 255), ink, 0.8)
    elif kind == "workshop":
        a.ell(cx, cy, 4.6, 4.6, rgba(color), ink, 0.9)
        a.ell(cx, cy, 1.8, 1.8, (248, 234, 200, 255), ink, 0.8)
        for i in range(8):
            angle = i * math.pi / 4
            a.line([(cx + math.cos(angle) * 4.2, cy + math.sin(angle) * 4.2), (cx + math.cos(angle) * 6.5, cy + math.sin(angle) * 6.5)], rgba(color), 1.7)
    elif kind == "newsroom":
        a.poly([(cx - 2.5, cy + 5.5), (cx - 1.2, cy - 5.5), (cx + 4.0, cy - 3.0), (cx + 1.0, cy + 5.5)], (247, 225, 183, 255), ink, 0.9)
        a.line([(cx - 1.0, cy - 3.0), (cx + 2.0, cy - 1.6)], color, 0.8)
        a.line([(cx - 0.8, cy + 3.4), (cx + 0.5, cy + 6.2)], ink, 1.0)
    else:
        # Homes get a tiny heart over the door.
        a.ell(cx - 2.3, cy - 0.6, 2.8, 2.8, (196, 110, 93, 255))
        a.ell(cx + 2.3, cy - 0.6, 2.8, 2.8, (196, 110, 93, 255))
        a.poly([(cx - 4.9, cy + 0.8), (cx, cy + 6.2), (cx + 4.9, cy + 0.8)], (196, 110, 93, 255))


def draw_window(a: BArt, x: float, y: float, w: float, h: float, wall, accent, box: bool) -> None:
    frame = (106, 77, 52, 255)
    a.rr(x - 2.0, y - 2.0, x + w + 2.0, y + h + 2.0, 3.2, mix(wall, "#5b4030", 0.3), INK, 1.25)
    a.rr(x, y, x + w, y + h, 2.2, (158, 190, 188, 255), INK_SOFT, 1.0)
    # warm light and a little reflection
    a.rr(x + 1.3, y + 1.3, x + w - 1.3, y + h * 0.52, 1.4, (236, 213, 165, 255))
    a.rr(x + 2.2, y + h * 0.56, x + w - 2.2, y + h - 1.2, 1.2, (184, 205, 190, 255))
    a.line([(x + w * 0.52, y + 1.3), (x + w * 0.52, y + h - 1.3)], frame, 1.2)
    a.line([(x + 1.5, y + h * 0.52), (x + w - 1.5, y + h * 0.52)], frame, 1.2)
    a.arc(x + w * 0.24, y + h * 0.62, w * 0.2, h * 0.28, 200, 265, (250, 238, 208, 140), 0.9)
    a.rr(x - 3.0, y + h + 1.2, x + w + 3.0, y + h + 3.6, 1.0, mix(accent, "#5e4733", 0.25), INK_SOFT, 0.9)
    if box:
        by = y + h + 3.4
        a.rr(x - 3.2, by - 0.2, x + w + 3.2, by + 5.0, 1.5, (114, 82, 52, 255), INK_SOFT, 0.8)
        for i in range(3):
            cx = x + w * (0.2 + i * 0.3)
            a.ell(cx, by - 0.6, 2.7, 2.4, (86, 126, 82, 255))
            a.ell(cx + 1.3, by - 1.6, 1.2, 1.2, (223, 146, 144, 255) if i % 2 == 0 else (244, 212, 145, 255))


def draw_roof(a: BArt, b: dict, wall_top: float, accent, roof, wall) -> None:
    bw, bh = a.w, a.h
    rid = b["id"]
    top = 2.0
    top_inset = max(8.0, bw * 0.135)
    eave = wall_top + 6.0
    # chimney behind the roof plane
    if rid in CHIMNEYS:
        cx = bw * (0.70 if bw > 100 else 0.70)
        a.rr(cx, 1.5, cx + 10.0, 17.0, 1.8, mix(wall, "#6b5141", 0.28), INK, 1.4)
        a.rr(cx - 1.4, 1.0, cx + 11.4, 4.2, 1.2, mix(wall, "#6b5141", 0.43), INK, 1.1)
    roof_pts = [(1.5, eave), (top_inset, top), (bw - top_inset, top), (bw - 1.5, eave), (bw - 2.6, eave + 4.0), (2.6, eave + 4.0)]
    a.poly(roof_pts, roof, INK, 1.9)
    # upper light band and a few tiles, kept inside the trapezoid
    a.poly([(top_inset + 5, top + 3.2), (bw - top_inset - 5, top + 3.2), (bw - top_inset - 1, top + 5.2), (top_inset + 1, top + 5.2)], rgba(mix(roof, "#fff0c8", 0.3), 150), None)
    rows = 4
    for i in range(1, rows + 1):
        y = top + (eave - top) * i / (rows + 0.6)
        t = (y - top) / max(1.0, eave - top)
        left = top_inset + (1.5 - top_inset) * t + 3
        right = (bw - top_inset) + ((bw - 1.5) - (bw - top_inset)) * t - 3
        a.line([(left, y), (right, y)], rgba(mix(roof, "#fff1cb", 0.28), 85), 0.9)
        n = 7 if bw > 125 else 5
        for j in range(1, n):
            x = left + (right - left) * j / n + (2.4 if i % 2 else 0)
            a.line([(x, y), (x - 1.4, y + 5.5)], rgba(mix(roof, "#1c1716", 0.28), 90), 0.8)
    a.line([(top_inset + 2, top + 2.0), (bw - top_inset - 2, top + 2.0)], rgba(mix(roof, "#fff2d0", 0.42), 190), 1.4)
    # Eave trim (carpenter's fascia).
    a.rr(2.2, eave + 0.4, bw - 2.2, eave + 4.6, 1.4, mix(accent, roof, 0.25), INK, 1.2)
    a.line([(5.5, eave + 2.4), (bw - 5.5, eave + 2.4)], rgba(accent, 165), 0.8)

    if rid in AWNING:
        start = wall_top + 8.4
        a.rr(6.5, start, bw - 6.5, start + 5.4, 1.8, mix(accent, "#fff1d2", 0.48), INK_SOFT, 1.0)
        stripe = 7.0
        x = 8.0
        while x < bw - 8.0:
            if x + 3.4 < bw - 8.0:
                a.rr(x, start + 1.2, x + 3.4, start + 4.2, 0.8, mix(accent, "#7f4c38", 0.12), None, 0)
            x += stripe


def draw_door(a: BArt, b: dict, accent) -> None:
    bw, bh = a.w, a.h
    dw, dh = 20.0, 27.0
    dx = bw / 2 - dw / 2
    bottom = b["doorSide"] == "bottom"
    dy = bh - dh - 2.0 if bottom else 3.0
    a.rr(dx - 2.2, dy - 2.2, dx + dw + 2.2, dy + dh + 1.2, 5.0, mix("#6a4b38", "#2b211b", 0.15), INK, 1.5)
    a.rr(dx, dy, dx + dw, dy + dh, 3.8, (136, 94, 64, 255), INK, 1.25)
    a.rr(dx + 3.6, dy + 3.0, dx + dw - 3.6, dy + 11.4, 2.0, (174, 202, 197, 255), INK_SOFT, 0.95)
    a.line([(dx + dw / 2, dy + 3.2), (dx + dw / 2, dy + 11.2)], INK_SOFT, 0.8)
    a.line([(dx + 3.5, dy + 15.0), (dx + dw - 3.5, dy + 15.0)], rgba(mix("#88603f", "#2b211b", 0.3), 140), 0.9)
    a.line([(dx + 3.5, dy + 20.6), (dx + dw - 3.5, dy + 20.6)], rgba(mix("#88603f", "#2b211b", 0.3), 140), 0.9)
    a.ell(dx + dw - 4.4, dy + 15.0, 1.4, 1.4, (236, 194, 115, 255), INK_SOFT, 0.6)
    if bottom:
        a.rr(dx - 6, bh - 4.6, dx + dw + 6, bh - 0.8, 1.8, (206, 187, 153, 255), INK_SOFT, 1.1)
        a.line([(dx + 2, bh - 2.7), (dx + dw - 2, bh - 2.7)], rgba("#ffffff", 105), 0.7)
    else:
        a.rr(dx - 6, 0.4, dx + dw + 6, 4.5, 1.8, (206, 187, 153, 255), INK_SOFT, 1.1)
    # Awning only over the door for the little shops.
    if b["id"] in {"bakery", "cafe", "tavern", "flower"}:
        ay = dy - 11.0 if bottom else dy + dh + 3.4
        if ay > 8:
            a.rr(dx - 5.5, ay, dx + dw + 5.5, ay + 6.0, 2.0, mix(accent, "#fff2d5", 0.25), INK, 1.15)
            for i in range(3):
                xx = dx - 2.2 + i * 8.9
                a.rr(xx, ay + 1.0, xx + 4.4, ay + 5.0, 1.1, rgba(mix(accent, "#fff5dc", 0.42)), None, 0)
            # scalloped lower edge
            for i in range(4):
                a.ell(dx - 1.0 + i * 7.4, ay + 6.0, 3.2, 1.9, rgba(mix(accent, "#fff2d5", 0.25)), INK, 0.6)


def draw_vines(a: BArt, wall_top: float, wall) -> None:
    bw, bh = a.w, a.h
    for idx, x in enumerate([8.4, bw - 8.4]):
        pts = []
        for i in range(10):
            y = wall_top + 18 + (bh - wall_top - 26) * i / 9
            pts.append((x + math.sin(i * 1.7 + idx) * 2.1, y))
        a.line(pts, (73, 113, 74, 255), 1.5)
        for i in range(1, 9, 2):
            px, py = pts[i]
            a.ell(px + (2.4 if i % 4 == 1 else -2.4), py, 2.5, 1.6, (101, 145, 94, 255))
            if i in (3, 7):
                a.ell(px + 2.0, py - 1.8, 1.7, 1.7, (240, 195, 203, 255))


def build_one(b: dict) -> Image.Image:
    bw, bh = b["w"] * 24.0, b["h"] * 24.0
    a = BArt(bw, bh)
    wall = rgba(b["wall"])
    roof = rgba(b["roof"])
    accent = rgba(b["accent"])
    rng = random.Random(b["id"])
    wall_top = bh * 0.44

    # Soft cast shadow on the grass.
    a.ell(bw / 2 + 3.0, bh - 3.8, bw * 0.46, 4.6, (15, 24, 20, 72))
    # Wall body.
    a.rr(4.5, wall_top - 1.5, bw - 4.5, bh - 3.4, 3.5, wall, INK, 1.8)
    # Side shade / warm corner washes.
    a.rr(bw - 13.0, wall_top + 4.0, bw - 5.4, bh - 4.4, 2.4, rgba(mix(wall, "#3b2d25", 0.14), 115), None, 0)
    a.rr(5.8, wall_top + 5.0, 11.0, bh - 4.4, 2.2, rgba(mix(wall, "#fff5de", 0.5), 130), None, 0)
    # Brick / plaster strokes.
    for yy in range(int(wall_top) + 30, int(bh) - 11, 11):
        a.line([(7, yy), (bw - 7, yy)], rgba(mix(wall, "#5d4636", 0.3), 38), 0.8)
        offset = 0 if ((yy // 11) % 2 == 0) else 13
        for xx in range(18 + offset, int(bw) - 10, 26):
            a.line([(xx, yy), (xx, yy + 4.0)], rgba(mix(wall, "#5d4636", 0.3), 32), 0.7)
    # Foundation stones.
    a.rr(5.5, bh - 10.0, bw - 5.5, bh - 3.7, 1.7, mix(wall, b["roof"], 0.30), INK_SOFT, 1.0)
    for xx in range(9, int(bw) - 8, 16):
        a.line([(xx, bh - 9.2), (xx - 0.6, bh - 4.6)], rgba("#efe3cb", 85), 0.8)
    # timber accents for the homes / library
    if b["id"].startswith("home") or b["id"] in {"library", "workshop"}:
        beam = rgba(mix(b["roof"], "#3c2c24", 0.38))
        for xx in (7.1, bw - 8.0):
            a.line([(xx, wall_top + 8), (xx, bh - 11)], beam, 2.0)
        a.line([(7.1, wall_top + 11.0), (bw - 7.4, wall_top + 11.0)], beam, 1.4)

    draw_roof(a, b, wall_top, accent, roof, wall)

    # Windows.
    cols = max(1, int(b["windowCols"]))
    spacing = bw / (cols + 1)
    win_w, win_h = (18.0, 18.0) if cols <= 2 else (16.0, 17.0)
    for i in range(cols):
        wx = spacing * (i + 1) - win_w / 2
        wy = wall_top + 12.0
        draw_window(a, wx, wy, win_w, win_h, wall, accent, b["id"] in WINDOW_BOX)

    if b["id"] in VINES:
        draw_vines(a, wall_top, wall)

    # Sign on the roof: a paper circle in the accent colour with an inked motif.
    sign_x = bw / 2
    sign_y = max(17.0, bh * 0.235)
    sign_r = 10.5 if bw >= 100 else 9.0
    a.ell(sign_x + 0.7, sign_y + 1.0, sign_r + 0.9, sign_r + 0.9, (30, 23, 20, 60))
    a.ell(sign_x, sign_y, sign_r + 0.8, sign_r + 0.8, accent, INK, 1.5)
    a.ell(sign_x, sign_y, sign_r - 0.9, sign_r - 0.9, PAPER, INK_SOFT, 0.85)
    a.arc(sign_x - 1.2, sign_y - 1.0, sign_r * 0.68, sign_r * 0.68, 196, 275, rgba("#fff9e8", 180), 1.0)
    draw_motif(a, b["id"] if b["id"] in {"library", "flower", "townhall", "clinic", "bakery", "cafe", "tavern", "workshop", "newsroom"} else "home", sign_x, sign_y + 0.2, accent)

    draw_door(a, b, accent)
    return a.finish()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    buildings = json.loads(LAYOUT.read_text(encoding="utf-8"))
    manifest = {"version": 1, "style": "lantern-ink", "outline": "hand-ink", "buildings": {}}
    for b in buildings:
        im = build_one(b)
        out = OUT / f"{b['id']}.png"
        im.save(out, optimize=True)
        manifest["buildings"][b["id"]] = {"src": f"/sprites/buildings/{b['id']}.png", "width": im.width, "height": im.height}
        print(f"wrote {out.relative_to(ROOT)} {im.size}")
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("wrote public/sprites/buildings/manifest.json")


if __name__ == "__main__":
    main()
