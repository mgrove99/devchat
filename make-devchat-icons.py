"""Build DevChat PWA icons from the AI-generated Deleron mark.

Sources (in logo_concepts/):
  devchat logo only transparent.png      -> app icons (mark on dark tile)
  deleron logo correct spelling.png      -> static/devchat-wordmark.png (transparent)

Outputs:
  static/icon-512.png / icon-192.png             (regular, ~80% solid width)
  static/icon-maskable-512.png                   (~78% solid width, safe zone)
  static/devchat-wordmark.png                    (trimmed transparent wordmark)
  devin_widget.png                               (600x600 transparent — emblem
                                                  solid body ~85% height,
                                                  centered; phone widget image)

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
    l, t, r, b = mark.getchannel("A").point(
        lambda v: 255 if v > 64 else 0).getbbox()
    s = size * fill_frac / (r - l)
    m = mark.resize((round(mark.width * s), round(mark.height * s)),
                    Image.LANCZOS)
    x = round((size - (r - l) * s) / 2 - l * s)
    y = round((size - (b - t) * s) / 2 - t * s)
    tile.alpha_composite(m, (x, y))
    return tile


def main():
    mark = trimmed(os.path.join(SRC, "devchat logo only transparent.png"))
    word = trimmed(os.path.join(SRC, "deleron logo correct spelling.png"))

    for size in (512, 192):
        icon(mark, size, 0.80).save(os.path.join(STATIC, f"icon-{size}.png"))
    icon(mark, 512, 0.78).save(os.path.join(STATIC, "icon-maskable-512.png"))
    word.save(os.path.join(STATIC, "devchat-wordmark.png"))

    W = 600
    l, t, r, b = mark.getchannel("A").point(
        lambda v: 255 if v > 64 else 0).getbbox()
    s = W * 0.85 / (b - t)
    m = mark.resize((round(mark.width * s), round(mark.height * s)),
                    Image.LANCZOS)
    widget = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    widget.paste(m, (round((W - (r - l) * s) / 2 - l * s),
                     round(W * 0.55 - (b - t) * s / 2 - t * s)), m)
    widget.save(os.path.join(ROOT, "devin_widget.png"))
    print("wrote static/icon-512.png, icon-192.png, icon-maskable-512.png,"
          " devchat-wordmark.png, devin_widget.png")


if __name__ == "__main__":
    main()
