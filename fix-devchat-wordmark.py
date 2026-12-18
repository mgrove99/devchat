"""Rebuild the DevChat wordmark with correct 'DELERON' spelling.

Takes the AI-generated mark (logo_concepts/devchat logo only transparent.png)
and adds chrome DELERON + cyan/gold DevChat text in Orbitron.

Outputs:
  logo_concepts/devchat-wordmark-fixed.png   (transparent)
  logo_concepts/preview-fixed-dark.png       (on app dark bg)
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.join(ROOT, "logo_concepts")
TTF = os.path.join(DIR, "orbitron-700.ttf")
MARK = os.path.join(DIR, "devchat logo only transparent.png")
BG = (11, 15, 23)
S = 2  # supersample for smooth text


def vgrad(size, stops):
    """Vertical multi-stop gradient."""
    w, h = size
    t = np.linspace(0, 1, h)[:, None, None]
    arr = np.zeros((h, w, 3))
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        m = np.clip((t - t0) / (t1 - t0), 0, 1)
        seg = np.array(c0) + (np.array(c1) - np.array(c0)) * m
        band = (t >= t0) & (t <= t1)
        arr = np.where(band, seg, arr)
        arr = np.where(t > t1, seg, arr)
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def chrome_text(size, pos, text, font, tracking, stops, stroke=6):
    """Text filled with vertical gradient + dark outline, drawn onto size-mask."""
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    widths = [font.getlength(ch) for ch in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x = pos[0] - total / 2
    for ch, wch in zip(text, widths):
        d.text((x, pos[1]), ch, font=font, fill=255,
               stroke_width=stroke, stroke_fill=255)
        x += wch + tracking
    # outline ring = dilate - fill difference via stroke drawn separately
    out = Image.new("L", size, 0)
    od = ImageDraw.Draw(out)
    x = pos[0] - total / 2
    for ch, wch in zip(text, widths):
        od.text((x, pos[1]), ch, font=font, fill=0,
                stroke_width=stroke, stroke_fill=255)
        x += wch + tracking
    return m, out


def main():
    mark = Image.open(MARK).convert("RGBA")
    # trim transparent margins -> tight bbox
    bbox = mark.getchannel("A").getbbox()
    mark = mark.crop(bbox)

    CW, CH = 1100 * S, 1500 * S
    img = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))

    # mark scaled to ~88% of canvas width, top area
    mw = int(CW * 0.92)
    mh = int(mark.height * mw / mark.width)
    m = mark.resize((mw, mh), Image.LANCZOS)
    img.alpha_composite(m, ((CW - mw) // 2, int(CH * 0.02)))

    f_big = ImageFont.truetype(TTF, int(150 * S))
    f_sub = ImageFont.truetype(TTF, int(96 * S))

    # DELERON — chrome vertical gradient + dark stroke
    chrome = [(0.0, (235, 240, 248)), (0.45, (255, 255, 255)),
              (0.55, (168, 178, 195)), (0.75, (110, 122, 140)), (1.0, (70, 82, 100))]
    mD, oD = chrome_text(img.size, (CW / 2, CH * 0.60), "DELERON", f_big, 14 * S, chrome, stroke=8 * S)
    dark = Image.new("RGBA", img.size, (14, 18, 28, 255)); dark.putalpha(oD)
    img.alpha_composite(dark)
    fill = vgrad(img.size, chrome).convert("RGBA"); fill.putalpha(mD)
    img.alpha_composite(fill)

    # DevChat — cyan "Dev" + gold "CHAT"
    def draw_half(x0, text, stops):
        m, o = chrome_text((CW, CH), (x0, CH * 0.755), text, f_sub, 8 * S, stops, stroke=6 * S)
        dk = Image.new("RGBA", img.size, (10, 14, 24, 255)); dk.putalpha(o)
        img.alpha_composite(dk)
        fl = vgrad(img.size, stops).convert("RGBA"); fl.putalpha(m)
        img.alpha_composite(fl)
        return sum(f_sub.getlength(c) for c in text) + 8 * S * (len(text) - 1)

    cyan = [(0.0, (190, 245, 255)), (0.5, (90, 200, 250)), (1.0, (30, 110, 190))]
    gold = [(0.0, (255, 240, 190)), (0.5, (235, 190, 90)), (1.0, (170, 115, 35))]
    w_dev = sum(f_sub.getlength(c) for c in "Dev") + 8 * S * 2
    w_chat = sum(f_sub.getlength(c) for c in "Chat") + 8 * S * 3
    gap = 6 * S
    total = w_dev + gap + w_chat
    x_start = CW / 2 - total / 2
    draw_half(x_start + w_dev / 2, "Dev", cyan)
    draw_half(x_start + w_dev + gap + w_chat / 2, "Chat", gold)

    img = img.resize((1100, 1500), Image.LANCZOS)
    img.save(os.path.join(DIR, "devchat-wordmark-fixed.png"))

    # dark preview
    bg = Image.new("RGBA", img.size, BG + (255,))
    bg.alpha_composite(img)
    bg.convert("RGB").save(os.path.join(DIR, "preview-fixed-dark.png"))
    print("wrote devchat-wordmark-fixed.png + preview-fixed-dark.png")


if __name__ == "__main__":
    main()
