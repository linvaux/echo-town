"""Build EchoTown's first hand-ink character sprite sheets.

Source of truth for the first sprite pack. Frames are painted at 4× and
downsampled to 96×128 cells, then packed into a 6×4 sheet per character:
4 walk frames + 2 idle frames for each of down / left / right / up.

Run with a Python environment that has Pillow:
    python scripts/build_sprites.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "sprites"
CHAR_DIR = OUT_DIR / "characters"

FRAME_W, FRAME_H = 96, 128
SS = 4
W, H = FRAME_W * SS, FRAME_H * SS
INK = (43, 33, 29, 255)
INK_SOFT = (75, 55, 45, 255)

CHARACTERS = {
    "player": {
        "file": "xiaoman",
        "hair": "short",
        "hat": "beret",
        "glasses": False,
        "outfit": "scarf",
        "coat": "#d7a250",
        "coat_dark": "#a97636",
        "coat_light": "#f2c986",
        "pants": "#3c4655",
        "shoe": "#292521",
        "hair_color": "#3b2a22",
        "hair_light": "#654737",
        "skin": "#edc3a2",
        "skin_shadow": "#d5a582",
        "blush": "#df8774",
        "accent": "#f9e8c6",
        "accent_dark": "#d3b990",
        "hat_color": "#3f6663",
        "hat_dark": "#2c4a4a",
        "hat_light": "#6f9c96",
        "smile": 1.0,
    },
    "iris": {
        "file": "linwan",
        "hair": "long",
        "hat": None,
        "glasses": True,
        "outfit": "cardigan",
        "coat": "#5c90a4",
        "coat_dark": "#3a6174",
        "coat_light": "#9ac1d0",
        "pants": "#344653",
        "shoe": "#27272f",
        "hair_color": "#282a38",
        "hair_light": "#4a4e69",
        "skin": "#e7be9f",
        "skin_shadow": "#cda082",
        "blush": "#d7887e",
        "accent": "#efe1c8",
        "accent_dark": "#cdb89d",
        "hat_color": "#4c7f94",
        "hat_dark": "#345c6c",
        "hat_light": "#a6c7d2",
        "smile": 0.35,
    },
    "mara": {
        "file": "mara",
        "hair": "bun",
        "hat": "bandana",
        "glasses": False,
        "outfit": "apron",
        "coat": "#cc765c",
        "coat_dark": "#914c3d",
        "coat_light": "#f0b195",
        "apron": "#f3e6d1",
        "apron_dark": "#d3bea2",
        "pants": "#5a3e35",
        "shoe": "#392724",
        "hair_color": "#6b3e2a",
        "hair_light": "#9c6043",
        "skin": "#f0bf9c",
        "skin_shadow": "#d4a280",
        "blush": "#e48b7b",
        "accent": "#e6bd77",
        "accent_dark": "#b68a4e",
        "hat_color": "#f5ead7",
        "hat_dark": "#d3b99d",
        "hat_light": "#fff8eb",
        "smile": 1.15,
    },
    "theo": {
        "file": "theo",
        "hair": "short",
        "hat": None,
        "glasses": True,
        "outfit": "barista",
        "coat": "#6c9c7f",
        "coat_dark": "#416952",
        "coat_light": "#a8cdb4",
        "pants": "#3f4e49",
        "shoe": "#292b29",
        "hair_color": "#403229",
        "hair_light": "#6c5546",
        "skin": "#dca983",
        "skin_shadow": "#bf8c6b",
        "blush": "#d98c78",
        "accent": "#f1e4cc",
        "accent_dark": "#cdbb9f",
        "hat_color": "#6b9b7d",
        "hat_dark": "#426951",
        "hat_light": "#a8cdb4",
        "smile": 0.7,
    },
}


def rgba(color, alpha: int = 255) -> tuple[int, int, int, int]:
    if isinstance(color, tuple):
        return (color[0], color[1], color[2], alpha)
    hex_color = color.lstrip("#")
    return (int(hex_color[0:2], 16), int(hex_color[2:4], 16), int(hex_color[4:6], 16), alpha)


def mix(a, b, t: float) -> tuple[int, int, int, int]:
    ca, cb = rgba(a), rgba(b)
    return tuple(int(ca[i] * (1 - t) + cb[i] * t) for i in range(4))


def look(
    file: str,
    hair: str,
    hat,
    outfit: str,
    coat: str,
    coat_dark: str,
    hair_color: str,
    skin: str,
    accent: str,
    **overrides,
) -> dict:
    """Build a character look from the seed palette with soft inked shadows."""
    cfg = {
        "file": file,
        "hair": hair,
        "hat": hat,
        "glasses": False,
        "outfit": outfit,
        "coat": coat,
        "coat_dark": coat_dark,
        "coat_light": mix(coat, "#fff0d0", 0.38),
        "pants": mix(coat_dark, "#1f1c22", 0.22),
        "shoe": "#2b2421",
        "hair_color": hair_color,
        "hair_light": mix(hair_color, "#f5dcad", 0.3),
        "skin": skin,
        "skin_shadow": mix(skin, "#986851", 0.2),
        "blush": "#df8876",
        "accent": accent,
        "accent_dark": mix(accent, "#8e7b62", 0.27),
        "hat_color": coat_dark,
        "hat_dark": mix(coat_dark, "#1f1715", 0.24),
        "hat_light": mix(coat_dark, "#fff1cc", 0.34),
        "smile": 0.7,
    }
    cfg.update(overrides)
    return cfg


CHARACTERS.update(
    {
        "poppy": look(
            "poppy", "short", "cap", "apron", "#e8a65a", "#a26b32", "#8b4a2e", "#f3c6a5", "#fff0d8",
            coat_light="#f6c986", hair_light="#b97550", skin_shadow="#d9a785", blush="#e78f7e",
            hat_color="#9b652f", hat_dark="#70461f", hat_light="#e9b265", apron="#f5e8d2", apron_dark="#d1b99a",
            smile=1.15,
        ),
        "rosa": look(
            "rosa", "long", "flower", "cardigan", "#c8799a", "#8f4c6b", "#6a3e47", "#efc6a3", "#f9ead6",
            coat_light="#e7a8c2", hair_light="#a56a7b", skin_shadow="#d1a181", blush="#e58e9b",
            pants="#563c50", shoe="#3a2635", hat_color="#f2c6cd", hat_dark="#b07e8e", hat_light="#fbe7e7", smile=0.8,
        ),
        "bram": look(
            "bram", "short", "cap", "coat", "#8f7558", "#5f4c37", "#58422e", "#d7a582", "#efe0c4",
            coat_light="#bca286", hair_light="#8a6b4b", skin_shadow="#b58163", hat_color="#69533d", hat_dark="#463626",
            hat_light="#a08665", smile=0.45,
        ),
        "wren": look(
            "wren", "bun", None, "scarf", "#7aa3a8", "#4d7076", "#3a3234", "#e8b596", "#ece4d4",
            coat_light="#b3d0d1", hair_light="#6a606a", skin_shadow="#c49579", pants="#354750", shoe="#29282b", smile=0.55,
        ),
        "otto": look(
            "otto", "short", "tophat", "cardigan", "#8a6da8", "#5e4775", "#7a716c", "#e8b99b", "#ecd9b0",
            coat_light="#b5a0d0", hair_light="#a59a91", skin_shadow="#c69577", pants="#3a3046", shoe="#29232e",
            hat_color="#40344f", hat_dark="#281e35", hat_light="#786887", smile=0.5,
        ),
        "milo": look(
            "milo", "short", None, "scarf", "#b37b4f", "#7f5330", "#593923", "#e0aa83", "#f0dfc4",
            coat_light="#d9ac82", hair_light="#896346", skin_shadow="#ba8762", pants="#3f3229", shoe="#2b211a", smile=0.7,
        ),
        "juno": look(
            "juno", "bun", "strawhat", "apron", "#6fa760", "#47743c", "#383329", "#e8bd90", "#f0dfb7",
            coat_light="#a6d09c", hair_light="#6e6451", skin_shadow="#c69370", pants="#3e4d32", shoe="#2c2b20",
            hat_color="#d5b172", hat_dark="#9d7d47", hat_light="#f1d9a4", apron="#e9dfc0", apron_dark="#bdb18b", smile=0.8,
        ),
        "nell": look(
            "nell", "long", "strawhat", "coat", "#c39a52", "#8e6d33", "#59432d", "#d7a37c", "#f5e5c2",
            coat_light="#e3c38c", hair_light="#94704f", skin_shadow="#b38261", pants="#4c4030", shoe="#2f271f",
            hat_color="#d8b16c", hat_dark="#a17d43", hat_light="#f6dca1", smile=0.75,
        ),
        "sable": look(
            "sable", "short", None, "cardigan", "#7a7995", "#51506c", "#a8a4b4", "#e7bba2", "#f0dcae",
            glasses=True, coat_light="#afb0c8", hair_light="#d0ccd9", skin_shadow="#c5937b", pants="#2f3046", shoe="#242434", smile=0.35,
        ),
        "tilly": look(
            "tilly", "bun", "cap", "scarf", "#d9984f", "#9e6b30", "#a45437", "#f2c5a4", "#f8e7cb",
            coat_light="#f0c17e", hair_light="#d08565", skin_shadow="#d6a584", pants="#5b4030", shoe="#35261e",
            hat_color="#985f2e", hat_dark="#70421e", hat_light="#e2a95e", smile=0.95,
        ),
        "hugo": look(
            "hugo", "short", None, "cardigan", "#9b8b6b", "#6e6148", "#cfc6b8", "#e3b598", "#f6ecd9",
            glasses=True, coat_light="#c9bea3", hair_light="#e7dfd1", skin_shadow="#c29376", pants="#453f38", shoe="#2d2a25", smile=0.4,
        ),
        "finn": look(
            "finn", "short", "strawhat", "coat", "#5f9ba4", "#3b6a73", "#6b5c48", "#dca783", "#efe1c6",
            coat_light="#97c6cb", hair_light="#9e8769", skin_shadow="#b5825e", pants="#3a4545", shoe="#292825",
            hat_color="#ceb07a", hat_dark="#997b49", hat_light="#f0d7a2", smile=0.9,
        ),
        "ash": look(
            "ash", "short", "tophat", "cardigan", "#be6d91", "#864969", "#2f2a37", "#e8b99b", "#f6deb0",
            coat_light="#e2a3bd", hair_light="#5b5269", skin_shadow="#c69577", pants="#2d2a3a", shoe="#201d28",
            hat_color="#392f48", hat_dark="#241d31", hat_light="#6e5d7e", smile=0.9,
        ),
    }
)


class Art:
    def __init__(self) -> None:
        self.im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    @staticmethod
    def _p(v: float) -> int:
        return int(round(v * SS))

    def rr(self, x0, y0, x1, y1, r, fill, outline=INK, width=4):
        self.d.rounded_rectangle(
            [self._p(x0), self._p(y0), self._p(x1), self._p(y1)],
            radius=self._p(r),
            fill=fill,
            outline=outline,
            width=self._p(width) if outline else 0,
        )

    def ell(self, cx, cy, rx, ry, fill, outline=None, width=3.5):
        self.d.ellipse(
            [self._p(cx - rx), self._p(cy - ry), self._p(cx + rx), self._p(cy + ry)],
            fill=fill,
            outline=outline,
            width=self._p(width) if outline else 0,
        )

    def poly(self, pts, fill, outline=INK, width=3.5):
        p = [(self._p(x), self._p(y)) for x, y in pts]
        self.d.polygon(p, fill=fill)
        if outline:
            self.d.line(p + [p[0]], fill=outline, width=self._p(width), joint="curve")

    def line(self, pts, fill, width=2):
        self.d.line([(self._p(x), self._p(y)) for x, y in pts], fill=fill, width=max(1, self._p(width)), joint="curve")

    def limb(self, pts, width, fill, outline=INK, ow=2.0):
        spts = [(self._p(x), self._p(y)) for x, y in pts]
        self.d.line(spts, fill=outline, width=self._p(width + ow * 2), joint="curve")
        for px, py in spts:
            rr = self._p((width + ow * 2) / 2)
            self.d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=outline)
        self.d.line(spts, fill=fill, width=self._p(width), joint="curve")
        for px, py in spts:
            rr = self._p(width / 2)
            self.d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=fill)


def walk_pose(kind: str, phase: int):
    if kind == "walk":
        return [1.0, 0.0, -1.0, 0.0][phase], [0.0, -2.0, 0.0, -2.0][phase]
    return 0.0, [0.0, -1.0][phase]


def draw_shoes_front(a: Art, cfg: dict, cx: float, left_x: float, right_x: float, left_y: float, right_y: float, bob: float) -> None:
    shoe = rgba(cfg["shoe"])
    for x, yy in [(left_x - 8, 118.5 + left_y), (right_x - 8, 118.5 + right_y)]:
        a.ell(x + 8, yy - 1, 9.6, 5.4, shoe)
        a.ell(x + 8, yy - 3.4, 8.2, 2.0, rgba(cfg["shoe"]).__class__((min(255, shoe[0] + 26), min(255, shoe[1] + 22), min(255, shoe[2] + 18), 255)))
        a.ell(x + 9.2, yy - 4.6, 4.5, 1.1, (250, 236, 214, 70))


def draw_legs_front(a: Art, cfg: dict, cx: float, stride: float, bob: float) -> None:
    pants = rgba(cfg["pants"])
    # A slight lift + sideways shuffle sells the front-view walk without
    # pretending the 2D camera can see true forward depth.
    lift_l = max(0.0, stride) * 2.4
    lift_r = max(0.0, -stride) * 2.4
    lx = cx - 9 + stride * 1.0
    rx = cx + 9 - stride * 1.0
    a.limb([(lx, 101 + bob), (lx, 114 - lift_l)], 10.5, pants)
    a.limb([(rx, 101 + bob), (rx, 114 - lift_r)], 10.5, pants)
    draw_shoes_front(a, cfg, cx, lx, rx, -lift_l, -lift_r, bob)


def draw_arm_front(a: Art, cfg: dict, x: float, y: float, side: int, swing: float) -> None:
    coat = rgba(cfg["coat"] if side else cfg["coat_dark"])
    yy = y + swing * 1.6
    xx = x + side * swing * 0.7
    a.limb([(xx, yy), (xx + side * 1.0, yy + 20)], 9.5, coat)
    a.ell(xx + side * 1.0, yy + 21.5, 4.7, 4.3, rgba(cfg["skin"]), INK, 2.3)


def draw_body_details(a: Art, cfg: dict, cx: float, bob: float, back: bool = False) -> None:
    coat = rgba(cfg["coat"])
    dark = rgba(cfg["coat_dark"])
    light = rgba(cfg["coat_light"])
    outfit = cfg["outfit"]
    # side / bottom washes
    a.rr(cx - 19, 82 + bob, cx - 9, 105 + bob, 6, dark, None, 0)
    a.line([(cx - 16, 73 + bob), (cx - 19, 100 + bob)], mix(cfg["coat_light"], cfg["coat"], 0.45), 2.0)
    if outfit == "apron":
        a.rr(cx - 12.5, 79 + bob, cx + 12.5, 105 + bob, 6, rgba(cfg["apron"]), INK_SOFT, 2.4)
        a.rr(cx - 8.5, 89 + bob, cx + 8.5, 95 + bob, 2.2, rgba(cfg["apron_dark"]), None, 0)
        a.line([(cx - 7, 86 + bob), (cx - 7, 100 + bob)], rgba(cfg["apron_dark"]), 1.1)
        if not back:
            a.ell(cx, 96 + bob, 1.4, 1.4, rgba(cfg["accent"]))
    elif outfit == "barista":
        # cream shirt opening + dark waistcoat lapels
        a.poly([(cx - 6, 66 + bob), (cx + 6, 68 + bob), (cx + 4, 95 + bob), (cx - 4, 95 + bob)], rgba(cfg["accent"]), None)
        a.line([(cx, 69 + bob), (cx, 91 + bob)], rgba(cfg["accent_dark"]), 1.3)
        for yy in (77, 84):
            a.rr(cx - 2.0, yy + bob, cx + 2.0, yy + 3.0 + bob, 1.0, rgba(cfg["accent_dark"]), None, 0)
        a.line([(cx - 17, 78 + bob), (cx - 16, 101 + bob)], dark, 2.2)
    elif outfit == "cardigan":
        a.line([(cx, 69 + bob), (cx, 104 + bob)], dark, 2.0)
        a.line([(cx - 2.5, 73 + bob), (cx - 2.5, 101 + bob)], light, 1.2)
        for yy in (79, 87, 95):
            a.ell(cx + 3.0, yy + bob, 1.5, 1.5, rgba(cfg["accent"]), INK_SOFT, 0.8)
        if not back:
            a.poly([(cx - 7, 67 + bob), (cx, 79 + bob), (cx + 7, 67 + bob), (cx + 4, 67 + bob), (cx, 73 + bob), (cx - 4, 67 + bob)], rgba(cfg["accent"]), INK_SOFT, 1.5)
    else:  # player's storybook coat
        a.line([(cx, 71 + bob), (cx, 102 + bob)], dark, 2.0)
        for yy in (79, 88, 97):
            a.ell(cx + 2.6, yy + bob, 1.7, 1.7, rgba(cfg["hat_color"]), INK_SOFT, 0.8)
        a.line([(cx - 16, 99 + bob), (cx - 7, 100 + bob)], dark, 1.5)
        a.line([(cx + 7, 100 + bob), (cx + 16, 99 + bob)], dark, 1.5)
        if not back:
            a.rr(cx - 13, 98 + bob, cx - 7, 106 + bob, 3, mix(cfg["coat_dark"], "#000000", 0.24), INK_SOFT, 1.5)


def draw_head_front(a: Art, cfg: dict, cx: float, cy: float, bob: float, back: bool = False) -> None:
    skin = rgba(cfg["skin"])
    shadow = rgba(cfg["skin_shadow"])
    hair = rgba(cfg["hair_color"])
    hair_l = rgba(cfg["hair_light"])
    ears_y = cy + 3
    a.ell(cx - 23.5, ears_y, 5.2, 6.6, skin, INK, 3.0)
    a.ell(cx + 23.5, ears_y, 5.2, 6.6, skin, INK, 3.0)

    # Back hair silhouette
    if cfg["hair"] == "long":
        a.ell(cx, cy + 17, 27.5, 36, hair, INK, 4.0)
        a.ell(cx - 18, cy + 25, 8, 24, hair, INK, 3.4)
        a.ell(cx + 18, cy + 25, 8, 24, hair, INK, 3.4)
        a.line([(cx - 19, cy + 18), (cx - 22, cy + 48)], hair_l, 2.4)
    else:
        a.ell(cx, cy - 9, 26.5, 22, hair, INK, 4.0)
    if cfg["hair"] == "bun":
        a.ell(cx + 1, cy - 26, 12, 10.5, hair, INK, 3.5)
        a.line([(cx - 4, cy - 32), (cx + 3, cy - 36)], hair_l, 2.0)

    # Head
    a.ell(cx, cy, 23.2, 24.5, skin, INK, 4.0)
    a.ell(cx - 14, cy + 12, 11, 6, rgba(cfg["skin_shadow"], 110))
    a.ell(cx + 14, cy + 12, 11, 6, rgba(cfg["skin_shadow"], 110))
    if back:
        # The back of the head is all hair; the hat goes on top later.
        a.ell(cx, cy - 1, 23.8, 24.8, hair, INK, 4.0)
        a.line([(cx - 11, cy - 15), (cx - 4, cy - 21)], hair_l, 2.6)
        a.line([(cx + 10, cy + 5), (cx + 13, cy + 15)], hair_l, 2.2)
        return

    # Soft cheeks.
    a.ell(cx - 14.4, cy + 10, 4.8, 2.6, rgba(cfg["blush"], 115))
    a.ell(cx + 14.4, cy + 10, 4.8, 2.6, rgba(cfg["blush"], 115))
    # Eyes: ink ovals with warm highlights.
    for ex in (cx - 8.5, cx + 8.5):
        a.ell(ex, cy + 2.0, 2.9, 4.1, INK)
        a.ell(ex + 0.8, cy + 0.5, 1.05, 1.35, (255, 249, 235, 255))
        a.ell(ex - 0.9, cy + 4.0, 0.65, 0.8, (255, 249, 235, 160))
    # Brows.
    brow_y = cy - 5.2
    a.line([(cx - 13, brow_y + 1.0), (cx - 9, brow_y - 0.5), (cx - 5, brow_y + 0.3)], hair, 1.6)
    a.line([(cx + 5, brow_y + 0.3), (cx + 9, brow_y - 0.5), (cx + 13, brow_y + 1.0)], hair, 1.6)
    # Nose dot and mouth.
    a.ell(cx, cy + 7.2, 1.05, 0.8, rgba(cfg["skin_shadow"]))
    smile = cfg["smile"]
    a.line([(cx - 4.4, cy + 12.2), (cx - 1.5, cy + 13.4 + smile), (cx + 1.6, cy + 13.4 + smile), (cx + 4.4, cy + 12.2)], INK_SOFT, 1.8)

    # Fringe / front hair.
    if cfg["hair"] == "long":
        a.poly([(cx - 23, cy - 8), (cx - 22, cy - 20), (cx - 10, cy - 25), (cx + 8, cy - 25), (cx + 22, cy - 16), (cx + 23, cy - 5), (cx + 18, cy - 12), (cx + 9, cy - 15), (cx + 2, cy - 8), (cx - 4, cy - 16), (cx - 13, cy - 9), (cx - 17, cy - 4)], hair, INK, 3.2)
        a.poly([(cx - 19, cy - 18), (cx - 8, cy - 22), (cx + 1, cy - 21), (cx - 8, cy - 17), (cx - 16, cy - 8)], hair_l, None)
        a.poly([(cx - 25, cy - 1), (cx - 21, cy + 6), (cx - 18, cy + 28), (cx - 24, cy + 26)], hair, None)
        a.line([(cx - 19, cy - 2), (cx - 17.5, cy + 22)], hair_l, 1.6)
    elif cfg["hair"] == "bun":
        a.poly([(cx - 23, cy - 10), (cx - 22, cy - 21), (cx - 9, cy - 25), (cx + 10, cy - 25), (cx + 22, cy - 18), (cx + 23, cy - 7), (cx + 16, cy - 13), (cx + 8, cy - 16), (cx + 2, cy - 11), (cx - 5, cy - 16), (cx - 12, cy - 10), (cx - 18, cy - 3)], hair, INK, 3.2)
        a.poly([(cx - 18, cy - 19), (cx - 5, cy - 22), (cx + 7, cy - 21), (cx - 5, cy - 16)], hair_l, None)
    else:
        a.poly([(cx - 23, cy - 8), (cx - 21, cy - 21), (cx - 8, cy - 26), (cx + 9, cy - 25), (cx + 22, cy - 17), (cx + 23, cy - 3), (cx + 17, cy - 13), (cx + 8, cy - 16), (cx + 1, cy - 10), (cx - 5, cy - 16), (cx - 13, cy - 9), (cx - 18, cy - 2)], hair, INK, 3.2)
        a.poly([(cx - 17, cy - 20), (cx - 4, cy - 23), (cx + 10, cy - 21), (cx + 18, cy - 16), (cx + 8, cy - 19), (cx - 5, cy - 19)], hair_l, None)

    if cfg["glasses"]:
        g = (51, 42, 36, 235)
        for ex in (cx - 8.5, cx + 8.5):
            a.ell(ex, cy + 2.0, 7.8, 7.1, (0, 0, 0, 0), g, 2.1)
        a.line([(cx - 1, cy + 2.0), (cx + 1, cy + 2.0)], g, 2.0)
        a.line([(cx - 16.2, cy + 1.0), (cx - 23.5, cy - 1.0)], g, 1.8)
        a.line([(cx + 16.2, cy + 1.0), (cx + 23.5, cy - 1.0)], g, 1.8)

    draw_hat_front(a, cfg, cx, cy, bob)


def draw_hat_front(a: Art, cfg: dict, cx: float, cy: float, bob: float) -> None:
    hat = cfg["hat"]
    if hat == "beret":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.ell(cx - 1.2, cy - 24.3, 26.5, 11.2, hc, INK, 4.0)
        a.ell(cx - 4.5, cy - 28.0, 16.5, 4.0, hl, None)
        a.line([(cx - 21, cy - 20.5), (cx + 17, cy - 20.5)], hd, 2.0)
        a.line([(cx + 1.5, cy - 36), (cx + 2.5, cy - 31.8)], hd, 3.0)
    elif hat == "bandana":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.poly([(cx - 24, cy - 12), (cx - 21, cy - 24), (cx - 8, cy - 30), (cx + 10, cy - 30), (cx + 23, cy - 23), (cx + 24, cy - 11), (cx + 12, cy - 16), (cx, cy - 13), (cx - 12, cy - 16)], hc, INK, 3.6)
        a.poly([(cx + 22, cy - 17), (cx + 30, cy - 10), (cx + 24, cy - 4), (cx + 19, cy - 11)], hc, INK, 3.0)
        a.line([(cx - 15, cy - 22), (cx + 7, cy - 26)], hl, 2.0)
        a.line([(cx - 20, cy - 14), (cx + 19, cy - 14)], hd, 1.8)
        for dx, dy in [(-12, -19), (0, -18), (12, -19)]:
            a.ell(cx + dx, cy + dy, 1.4, 1.4, rgba(cfg["accent"]))
    elif hat == "cap":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.ell(cx, cy - 21.2, 23.2, 12.2, hc, INK, 3.8)
        a.poly([(cx - 21, cy - 15.6), (cx + 18.5, cy - 15.6), (cx + 22.5, cy - 10.8), (cx - 16.5, cy - 10.8), (cx - 22.5, cy - 12.3)], hd, INK, 2.8)
        a.ell(cx - 9, cy - 27.5, 8.2, 2.5, hl)
        a.ell(cx, cy - 31.8, 2.3, 1.6, hd, INK, 1.4)
    elif hat == "strawhat":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.ell(cx, cy - 18.2, 34.0, 7.6, hc, INK, 3.6)
        a.ell(cx, cy - 22.8, 18.6, 11.4, hc, INK, 3.8)
        a.line([(cx - 19, cy - 21.8), (cx + 19, cy - 21.8)], hd, 5.2)
        a.line([(cx - 9, cy - 30), (cx + 7, cy - 31.4)], hl, 1.7)
        a.line([(cx - 27, cy - 16), (cx + 26, cy - 16)], hd, 1.5)
    elif hat == "tophat":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.rr(cx - 15, cy - 43.5, cx + 15, cy - 20.5, 4.2, hc, INK, 3.8)
        a.ell(cx, cy - 19.4, 25.5, 6.4, hc, INK, 3.5)
        a.line([(cx - 15, cy - 25.8), (cx + 15, cy - 25.8)], hd, 4.5)
        a.line([(cx - 9.5, cy - 39.5), (cx - 9, cy - 28.5)], hl, 1.7)
        a.ell(cx, cy - 19.8, 18, 2.4, rgba(cfg["hat_light"], 80))
    elif hat == "flower":
        fx, fy = cx + 14.5, cy - 19.6
        for index in range(5):
            angle = -math.pi / 2 + index * math.pi * 2 / 5
            a.ell(fx + math.cos(angle) * 4.9, fy + math.sin(angle) * 4.9, 4.2, 3.7, rgba(cfg["hat_color"]), INK_SOFT, 1.1)
        a.ell(fx, fy, 2.6, 2.6, rgba(cfg["accent"]), INK_SOFT, 1.0)
    else:
        # A tiny forelock highlight or a beret-less glow.
        a.ell(cx - 12, cy - 22, 5.0, 1.3, (255, 241, 213, 70))


def draw_rim(a: Art) -> None:
    """Small ink hatching strokes that give the wash a drawn-by-hand feel."""
    ink = (255, 239, 211, 34)
    for x, y, dx in [(24, 80, 4), (69, 89, -4), (29, 109, 3), (65, 112, -3)]:
        a.line([(x, y), (x + dx, y + 1.3)], ink, 1.0)


def draw_front(cfg: dict, kind: str, phase: int, back: bool) -> Image.Image:
    a = Art()
    stride, bob = walk_pose(kind, phase)
    cx = 48.0
    cy = 46.0 + bob
    coat, dark, light = rgba(cfg["coat"]), rgba(cfg["coat_dark"]), rgba(cfg["coat_light"])
    a.rr(cx - 19.5, 66.5 + bob, cx + 19.5, 106.5 + bob, 13, coat, INK, 4.3)
    # shoulders/lapels
    a.rr(cx - 16.5, 68.5 + bob, cx - 6.5, 82 + bob, 6, dark, None, 0)
    a.rr(cx + 7.0, 69 + bob, cx + 17.0, 86 + bob, 6, light, None, 0)

    # legs first (behind the coat hem)
    # Repaint order: legs then coat for a clean hem.
    b = Art()
    draw_legs_front(b, cfg, cx, stride, bob)
    # Compose the legs behind the body that was started above.
    base = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # redraw cleanly in the right order below
    a2 = Art()
    draw_legs_front(a2, cfg, cx, stride, bob)
    draw_arm_front(a2, cfg, cx - 21.5, 77 + bob, -1, -stride)
    draw_arm_front(a2, cfg, cx + 21.5, 77 + bob, 1, stride)
    a2.rr(cx - 19.5, 66.5 + bob, cx + 19.5, 106.5 + bob, 13, coat, INK, 4.3)
    a2.rr(cx - 17.0, 70 + bob, cx - 7.0, 84 + bob, 6, dark, None, 0)
    a2.rr(cx + 7.0, 69.5 + bob, cx + 17.0, 86 + bob, 6, light, None, 0)
    draw_body_details(a2, cfg, cx, bob, back)
    # Neck / collar.
    a2.rr(cx - 7.0, 59 + bob, cx + 7.0, 73 + bob, 5, rgba(cfg["skin_shadow"]), INK, 2.5)
    if cfg["outfit"] == "scarf":
        a2.rr(cx - 18.5, 66 + bob, cx + 18.5, 76 + bob, 8, rgba(cfg["accent"]), INK, 3.2)
        a2.poly([(cx + 9, 73 + bob), (cx + 17, 74 + bob), (cx + 13, 87 + bob), (cx + 7, 81 + bob)], rgba(cfg["accent"]), INK, 2.5)
        a2.line([(cx - 12, 70 + bob), (cx - 4, 72 + bob)], rgba(cfg["accent_dark"]), 1.3)
    else:
        a2.poly([(cx - 10, 66 + bob), (cx, 76 + bob), (cx + 10, 66 + bob), (cx + 6, 65 + bob), (cx, 70 + bob), (cx - 6, 65 + bob)], rgba(cfg["accent"]), INK, 2.0)
    draw_head_front(a2, cfg, cx, cy, bob, back)
    # A small collar shadow under the face adds depth.
    a2.ell(cx, cy + 22.5, 15, 3.2, rgba(cfg["skin_shadow"], 80))
    draw_rim(a2)
    return a2.im


def draw_side(cfg: dict, kind: str, phase: int) -> Image.Image:
    """Right-facing profile. The left-facing frames mirror this."""
    a = Art()
    stride, bob = walk_pose(kind, phase)
    cx = 47.0
    cy = 46.0 + bob
    coat, dark, light = rgba(cfg["coat"]), rgba(cfg["coat_dark"]), rgba(cfg["coat_light"])
    pants = rgba(cfg["pants"])
    shoe = rgba(cfg["shoe"])

    # Two legs, one stepping ahead of the other.
    step = stride * 7.0
    back_x = cx + 1.0 - step
    front_x = cx + 2.0 + step
    back_fill = mix(cfg["pants"], "#000000", 0.16)
    a.limb([(back_x - 2, 100 + bob), (back_x, 114)], 10.0, back_fill)
    a.rr(back_x - 1, 114.5, back_x + 15.5, 122, 4.6, rgba(cfg["shoe"]), INK, 3.0)
    a.limb([(front_x + 1, 100 + bob), (front_x + 3, 114)], 10.5, pants)
    a.rr(front_x + 3, 114.5, front_x + 20.0, 122, 4.6, shoe, INK, 3.0)
    a.ell(front_x + 15, 118.4, 3.6, 1.0, (255, 239, 208, 55))

    # Side torso / coat.
    a.rr(cx - 14, 66.5 + bob, cx + 16, 106.5 + bob, 13, coat, INK, 4.3)
    a.rr(cx - 14, 74 + bob, cx - 6, 103 + bob, 6, dark, None, 0)
    a.rr(cx + 8, 71 + bob, cx + 16, 92 + bob, 5, light, None, 0)
    if cfg["outfit"] == "apron":
        a.rr(cx - 4, 81 + bob, cx + 18.5, 105 + bob, 6, rgba(cfg["apron"]), INK_SOFT, 2.3)
        a.line([(cx + 1, 87 + bob), (cx + 1.5, 100 + bob)], rgba(cfg["apron_dark"]), 1.2)
        a.line([(cx - 4, 80 + bob), (cx + 15, 81 + bob)], rgba(cfg["accent"]), 2.0)
    elif cfg["outfit"] == "barista":
        a.poly([(cx + 4, 68 + bob), (cx + 15, 70 + bob), (cx + 10, 93 + bob), (cx + 6, 89 + bob)], rgba(cfg["accent"]), None)
        a.line([(cx + 8, 76 + bob), (cx + 7, 88 + bob)], rgba(cfg["accent_dark"]), 1.1)
        a.ell(cx + 9, 84 + bob, 1.4, 1.4, rgba(cfg["accent_dark"]))
    elif cfg["outfit"] == "cardigan":
        a.line([(cx + 7, 69 + bob), (cx + 6, 103 + bob)], dark, 2.0)
        for yy in (80, 89, 99):
            a.ell(cx + 4.5, yy + bob, 1.45, 1.45, rgba(cfg["accent"]), INK_SOFT, 0.8)
    else:
        a.line([(cx + 7, 72 + bob), (cx + 8, 102 + bob)], dark, 1.8)
        for yy in (82, 92):
            a.ell(cx + 4.5, yy + bob, 1.5, 1.5, rgba(cfg["hat_color"]), INK_SOFT, 0.8)

    # Near arm: in profile we only show the arm on the camera side. It swings
    # gently from the shoulder but stays tucked inside the torso silhouette.
    near_x = cx + 3.0 + step * 1.5
    a.limb([(near_x + 2, 77 + bob), (near_x + 4, 95 + bob)], 9.2, coat)
    a.ell(near_x + 4.3, 96.8 + bob, 4.6, 4.2, rgba(cfg["skin"]), INK, 2.3)

    # Neck & collar.
    a.rr(cx - 2, 60 + bob, cx + 12, 73 + bob, 5, rgba(cfg["skin_shadow"]), INK, 2.4)
    if cfg["outfit"] == "scarf":
        a.rr(cx - 7, 65 + bob, cx + 14.5, 76 + bob, 8, rgba(cfg["accent"]), INK, 3.1)
        a.poly([(cx - 5, 72 + bob), (cx + 1, 74 + bob), (cx - 4, 88 + bob), (cx - 8, 81 + bob)], rgba(cfg["accent"]), INK, 2.4)
        a.line([(cx + 4, 70 + bob), (cx + 12, 72 + bob)], rgba(cfg["accent_dark"]), 1.2)
    else:
        a.poly([(cx + 2, 66 + bob), (cx + 16, 69 + bob), (cx + 10, 80 + bob), (cx + 5, 75 + bob)], rgba(cfg["accent"]), INK, 1.8)

    # Head facing right.
    skin = rgba(cfg["skin"])
    hair = rgba(cfg["hair_color"])
    hair_l = rgba(cfg["hair_light"])
    a.ell(cx - 20, cy + 1, 5.2, 6.7, skin, INK, 3.0)  # ear
    # Back hair silhouette.
    if cfg["hair"] == "long":
        a.ell(cx - 2, cy + 13, 26, 32, hair, INK, 4.0)
        a.ell(cx - 17, cy + 26, 8, 24, hair, INK, 3.4)
        a.line([(cx - 19, cy + 12), (cx - 21, cy + 44)], hair_l, 2.3)
    else:
        a.ell(cx - 2, cy - 7, 25, 22, hair, INK, 4.0)
    if cfg["hair"] == "bun":
        a.ell(cx - 14, cy - 24, 11.5, 10, hair, INK, 3.5)
    # Face / head.
    a.ell(cx, cy, 23, 24.5, skin, INK, 4.0)
    # Nose bump on the right edge.
    a.ell(cx + 22.5, cy + 5.0, 4.6, 3.6, skin, INK, 3.0)
    a.ell(cx + 24.6, cy + 5.1, 1.5, 1.5, rgba(cfg["skin"]))
    a.ell(cx, cy + 12, 10, 5.8, rgba(cfg["skin_shadow"], 90))
    a.ell(cx + 12.2, cy + 10.3, 4.6, 2.3, rgba(cfg["blush"], 115))
    # One eye, brow, mouth.
    a.ell(cx + 8.8, cy + 2.0, 2.9, 4.1, INK)
    a.ell(cx + 9.6, cy + 0.5, 1.05, 1.35, (255, 249, 235, 255))
    a.line([(cx + 4, cy - 4.8), (cx + 8, cy - 5.8), (cx + 13, cy - 4.4)], hair, 1.6)
    a.line([(cx + 11.4, cy + 12.2), (cx + 14.0, cy + 13.5 + cfg["smile"]), (cx + 17.4, cy + 12.0)], INK_SOFT, 1.8)

    # Hair fringe / cap, side silhouette.
    if cfg["hair"] == "long":
        a.poly([(cx - 24, cy - 5), (cx - 22, cy - 19), (cx - 8, cy - 26), (cx + 8, cy - 24), (cx + 19, cy - 17), (cx + 23, cy - 5), (cx + 16, cy - 10), (cx + 4, cy - 15), (cx - 5, cy - 20), (cx - 16, cy - 11), (cx - 20, cy - 1)], hair, INK, 3.2)
        a.poly([(cx - 12, cy - 21), (cx + 3, cy - 21), (cx + 10, cy - 17), (cx - 2, cy - 18)], hair_l, None)
        a.line([(cx - 14, cy + 3), (cx - 14, cy + 26)], hair, 6.0)
    elif cfg["hair"] == "bun":
        a.poly([(cx - 23, cy - 8), (cx - 20, cy - 21), (cx - 8, cy - 26), (cx + 8, cy - 24), (cx + 20, cy - 15), (cx + 23, cy - 3), (cx + 16, cy - 9), (cx + 5, cy - 15), (cx - 5, cy - 21), (cx - 15, cy - 12), (cx - 20, cy - 2)], hair, INK, 3.2)
    else:
        a.poly([(cx - 23, cy - 8), (cx - 20, cy - 21), (cx - 8, cy - 25), (cx + 9, cy - 23), (cx + 20, cy - 15), (cx + 23, cy - 3), (cx + 18, cy - 11), (cx + 8, cy - 15), (cx - 2, cy - 19), (cx - 12, cy - 10), (cx - 19, cy - 1)], hair, INK, 3.2)
        a.poly([(cx - 13, cy - 20), (cx + 3, cy - 21), (cx + 13, cy - 16), (cx - 2, cy - 17)], hair_l, None)

    if cfg["glasses"]:
        g = (51, 42, 36, 235)
        a.ell(cx + 8.8, cy + 2.0, 7.7, 7.1, (0, 0, 0, 0), g, 2.1)
        a.line([(cx + 1.2, cy + 1.2), (cx - 16.0, cy - 0.8)], g, 1.8)

    draw_hat_side(a, cfg, cx, cy)
    draw_rim(a)
    return a.im


def draw_hat_side(a: Art, cfg: dict, cx: float, cy: float) -> None:
    hat = cfg["hat"]
    if hat == "beret":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.ell(cx - 3.5, cy - 24.0, 25.8, 10.8, hc, INK, 4.0)
        a.ell(cx - 3.0, cy - 28.0, 15.0, 3.7, hl, None)
        a.line([(cx - 19.5, cy - 20.3), (cx + 15.5, cy - 20.8)], hd, 1.9)
        a.line([(cx - 1.0, cy - 35.5), (cx + 1.0, cy - 31.3)], hd, 2.8)
    elif hat == "bandana":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.poly([(cx - 24, cy - 12), (cx - 20, cy - 25), (cx - 7, cy - 30), (cx + 9, cy - 29), (cx + 21, cy - 21), (cx + 23, cy - 10), (cx + 12, cy - 15), (cx + 0, cy - 16), (cx - 12, cy - 16)], hc, INK, 3.6)
        a.poly([(cx + 20, cy - 18), (cx + 29, cy - 10), (cx + 22, cy - 5), (cx + 17, cy - 12)], hc, INK, 3.0)
        a.line([(cx - 14, cy - 22), (cx + 7, cy - 25)], hl, 2.0)
        a.line([(cx - 19, cy - 14), (cx + 18, cy - 14)], hd, 1.7)
        for dx, dy in [(-10, -19), (1, -18), (11, -18)]:
            a.ell(cx + dx, cy + dy, 1.4, 1.4, rgba(cfg["accent"]))
    elif hat == "cap":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.ell(cx - 1, cy - 21.2, 23.0, 12.2, hc, INK, 3.8)
        a.poly([(cx + 7, cy - 16.5), (cx + 19, cy - 16.5), (cx + 32, cy - 12.4), (cx + 16, cy - 10.4), (cx - 4, cy - 12.0)], hd, INK, 2.8)
        a.ell(cx - 8, cy - 27.5, 8.5, 2.5, hl)
        a.ell(cx - 1, cy - 31.8, 2.3, 1.6, hd, INK, 1.4)
    elif hat == "strawhat":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.ell(cx, cy - 18.2, 32.0, 7.6, hc, INK, 3.6)
        a.ell(cx - 1, cy - 22.8, 18.2, 11.4, hc, INK, 3.8)
        a.line([(cx - 19, cy - 21.8), (cx + 16, cy - 21.8)], hd, 5.0)
        a.line([(cx - 10, cy - 30), (cx + 6, cy - 31.4)], hl, 1.7)
        a.line([(cx - 26, cy - 16.2), (cx + 27, cy - 16.2)], hd, 1.5)
    elif hat == "tophat":
        hc, hd, hl = rgba(cfg["hat_color"]), rgba(cfg["hat_dark"]), rgba(cfg["hat_light"])
        a.rr(cx - 15.5, cy - 43.5, cx + 12.5, cy - 20.5, 4.2, hc, INK, 3.8)
        a.ell(cx - 1, cy - 19.4, 25.5, 6.4, hc, INK, 3.5)
        a.line([(cx - 15.5, cy - 25.8), (cx + 12.5, cy - 25.8)], hd, 4.5)
        a.line([(cx - 10, cy - 39.5), (cx - 9.5, cy - 28.5)], hl, 1.7)
        a.ell(cx - 1, cy - 19.8, 18, 2.4, rgba(cfg["hat_light"], 80))
    elif hat == "flower":
        fx, fy = cx + 14.0, cy - 20.5
        for index in range(5):
            angle = -math.pi / 2 + index * math.pi * 2 / 5
            a.ell(fx + math.cos(angle) * 4.9, fy + math.sin(angle) * 4.9, 4.2, 3.7, rgba(cfg["hat_color"]), INK_SOFT, 1.1)
        a.ell(fx, fy, 2.6, 2.6, rgba(cfg["accent"]), INK_SOFT, 1.0)


def draw_sheet(cfg: dict) -> Image.Image:
    sheet = Image.new("RGBA", (FRAME_W * 6, FRAME_H * 4), (0, 0, 0, 0))
    order = ["down", "left", "right", "up"]
    for row, direction in enumerate(order):
        for col in range(6):
            kind = "walk" if col < 4 else "idle"
            phase = col if col < 4 else col - 4
            if direction == "down":
                im = draw_front(cfg, kind, phase, False)
            elif direction == "up":
                im = draw_front(cfg, kind, phase, True)
            else:
                im = draw_side(cfg, kind, phase)
                if direction == "left":
                    im = ImageOps.mirror(im)
            im = im.resize((FRAME_W, FRAME_H), Image.Resampling.LANCZOS)
            sheet.alpha_composite(im, (col * FRAME_W, row * FRAME_H))
    return sheet


def main() -> None:
    CHAR_DIR.mkdir(parents=True, exist_ok=True)
    characters = {}
    for cid, cfg in CHARACTERS.items():
        sheet = draw_sheet(cfg)
        out = CHAR_DIR / f"{cfg['file']}.png"
        sheet.save(out, optimize=True)
        characters[cid] = {
            "src": f"/sprites/characters/{cfg['file']}.png",
            "displayWidth": 36,
            "displayHeight": 48,
            "nameOffset": 51,
        }
        print(f"wrote {out.relative_to(ROOT)} {sheet.size}")
    manifest = {
        "version": 1,
        "style": "lantern-ink",
        "frame": {"width": FRAME_W, "height": FRAME_H},
        "layout": {
            "columns": 6,
            "rows": 4,
            "walkFrames": 4,
            "idleFrames": 2,
            "directions": ["down", "left", "right", "up"],
            "walkFramesPerSecond": 9,
            "idleFramesPerSecond": 1.6,
        },
        "characters": characters,
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT_DIR / 'manifest.json'}")


if __name__ == "__main__":
    main()
