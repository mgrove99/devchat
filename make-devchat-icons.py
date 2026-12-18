"""Build DevChat PWA icons from the AI-generated Deleron mark.

Sources (in logo_concepts/):
  devchat logo only transparent.png      -> app icons (mark on dark tile)
  deleron logo correct spelling.png      -> static/devchat-wordmark.png (transparent)

Outputs:
  static/icon-512.png / icon-192.png             (regular, ~86% mark width)
  static/icon-maskable-512.png                   (~70% safe zone)
  static/devchat-wordmark.png                    (trimmed transparent wordmark)
  devin_widget.png                               (600x600 transparent, mark only —
                                                  phone widget image)

Safe to re-run. Requires Pillow.
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "logo_concepts")
STATIC = os.path.join(ROOT, "static")
BG = (11, 15, 23)  # app bg #0b0f17


def trimmed(path):
    im = Image.open(path).convert("RGBA")
    return im.crop(im.getchannel("A").getbbox())


def icon(mark, size, fill_frac):
    tile = Image.new("RGBA", (size, size), BG + (255,))
    mw = int(size * fill_frac)
    mh = int(mark.height * mw / mark.width)
    m = mark.resize((mw, mh), Image.LANCZOS)
    tile.alpha_composite(m, ((size - mw) // 2, (size - mh) // 2))
    return tile


def main():
    mark = trimmed(os.path.join(SRC, "devchat logo only transparent.png"))
    word = trimmed(os.path.join(SRC, "deleron logo correct spelling.png"))

    for size in (512, 192):
        icon(mark, size, 0.86).save(os.path.join(STATIC, f"icon-{size}.png"))
    icon(mark, 512, 0.70).save(os.path.join(STATIC, "icon-maskable-512.png"))
    word.save(os.path.join(STATIC, "devchat-wordmark.png"))

    widget = Image.new("RGBA", (600, 600), (0, 0, 0, 0))
    mw = int(600 * 0.92)
    mh = int(mark.height * mw / mark.width)
    widget.alpha_composite(mark.resize((mw, mh), Image.LANCZOS),
                           ((600 - mw) // 2, (600 - mh) // 2))
    widget.save(os.path.join(ROOT, "devin_widget.png"))
    print("wrote static/icon-512.png, icon-192.png, icon-maskable-512.png,"
          " devchat-wordmark.png, devin_widget.png")


if __name__ == "__main__":
    main()
