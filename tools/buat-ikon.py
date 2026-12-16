#!/usr/bin/env python3
"""Buat PNG ikon dari bentuk icon.svg (koran pagi + matahari terbit).

Repo hanya menyimpan icon.svg (snapshot menolak biner), jadi
icon-192.png, icon-512.png, dan mipmap launcher dibuat saat build
oleh skrip ini dengan Pillow, menggambar ulang bentuk yang sama
persis seperti icon.svg pada kanvas 512 lalu diskalakan.
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
S = 4  # supersampling agar tepi halus


def draw(size):
    n = 512 * S
    img = Image.new("RGB", (n, n), "#0c1a2b")
    d = ImageDraw.Draw(img)
    # gradien langit #16324f -> #0c1a2b
    top = (0x16, 0x32, 0x4F)
    bottom = (0x0C, 0x1A, 0x2B)
    for y in range(n):
        t = y / n
        d.line([(0, y), (n, y)],
               fill=tuple(round(top[i] + (bottom[i] - top[i]) * t)
                          for i in range(3)))

    def sc(v):
        return v * S

    # matahari: sinar lalu lingkaran
    cx, cy = 356, 202
    for x1, y1, x2, y2 in [(356, 108, 356, 142), (356, 262, 356, 296),
                           (262, 202, 296, 202), (416, 202, 450, 202),
                           (290, 136, 314, 160), (398, 244, 422, 268),
                           (422, 136, 398, 160), (314, 244, 290, 268)]:
        d.line([(sc(x1), sc(y1)), (sc(x2), sc(y2))],
               fill="#f5c04e", width=sc(17))
        for x, y in [(x1, y1), (x2, y2)]:  # ujung bulat
            r = sc(17) / 2
            d.ellipse([sc(x) - r, sc(y) - r, sc(x) + r, sc(y) + r],
                      fill="#f5c04e")
    d.ellipse([sc(cx - 52), sc(cy - 52), sc(cx + 52), sc(cy + 52)],
              fill="#f5c04e", outline="#ffd97a", width=sc(6))
    # koran
    d.rounded_rectangle([sc(108), sc(168), sc(360), sc(416)],
                        radius=sc(18), fill="#f7f2e7",
                        outline="#d9cdb2", width=sc(6))
    for x, y, w, h, r, fill in [
            (136, 198, 132, 30, 8, "#16324f"),
            (136, 246, 196, 17, 8, "#8fa5ba"),
            (136, 278, 196, 17, 8, "#b7c5d4"),
            (136, 310, 120, 17, 8, "#b7c5d4"),
            (272, 310, 60, 62, 10, "#f5c04e"),
            (136, 342, 120, 17, 8, "#8fa5ba"),
            (136, 374, 92, 17, 8, "#b7c5d4")]:
        d.rounded_rectangle([sc(x), sc(y), sc(x + w), sc(y + h)],
                            radius=sc(r), fill=fill)
    return img.resize((size, size), Image.LANCZOS)


def main():
    targets = [(ROOT / "icon-192.png", 192), (ROOT / "icon-512.png", 512)]
    res = ROOT / "app/src/main/res"
    for folder, size in [("mipmap-mdpi", 48), ("mipmap-hdpi", 72),
                         ("mipmap-xhdpi", 96), ("mipmap-xxhdpi", 144),
                         ("mipmap-xxxhdpi", 192)]:
        targets.append((res / folder / "ic_launcher.png", size))
        targets.append((res / folder / "ic_launcher_round.png", size))
    for path, size in targets:
        path.parent.mkdir(parents=True, exist_ok=True)
        draw(size).save(path)
        print("ikon:", path.relative_to(ROOT), size)
    return 0


if __name__ == "__main__":
    sys.exit(main())
