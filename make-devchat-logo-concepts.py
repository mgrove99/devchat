"""Generate DevChat logo concept sheet — creative directions for Deleron DevChat.

Outputs:
  logo_concepts/concept-A..F.png   (individual concepts, mark + wordmark)
  logo_concepts/sheet.png          (contact sheet)

Re-run safe. Requires: numpy, Pillow, fontTools(+brotli) to convert Orbitron.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "logo_concepts")
os.makedirs(OUT, exist_ok=True)

# --- font: convert bundled Orbitron woff2 -> ttf for PIL ---------------------
TTF = os.path.join(OUT, "orbitron-700.ttf")
if not os.path.exists(TTF):
    f = TTFont(os.path.join(ROOT, "static", "fonts", "orbitron-700.woff2"))
    f.flavor = None
    f.save(TTF)

# --- palette ----------------------------------------------------------------
BG = (11, 15, 23)
TILE = (14, 21, 34)
CYAN = (86, 199, 255)
BLUE = (79, 157, 255)
VIOLET = (176, 140, 255)
PINK = (224, 128, 255)
GOLD = (232, 195, 106)
DEEPGOLD = (198, 152, 58)
WHITE = (236, 243, 252)
DIM = (148, 168, 196)

S = 3  # supersample
W, H = 720, 940

# --- helpers -----------------------------------------------------------------

def grad(size, stops, angle=-0.55):
    """Linear gradient image. stops = [(t0,(r,g,b)), (t1,(r,g,b)), ...]"""
    w, h = size
    x = np.linspace(0.0, 1.0, w)[None, :]
    y = np.linspace(0.0, 1.0, h)[:, None]
    t = x * math.cos(angle) + y * math.sin(angle)
    t = (t - t.min()) / (t.max() - t.min() + 1e-9)
    arr = np.zeros((h, w, 3), dtype=np.float64)
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        m = np.clip((t - t0) / (t1 - t0 + 1e-9), 0, 1)[..., None]
        seg = np.array(c0)[None, None, :] + (np.array(c1)[None, None, :] - np.array(c0)[None, None, :]) * m
        band = (t >= t0) & (t <= t1)
        arr = np.where(band[..., None], seg, arr)
        arr = np.where((t > t1)[..., None], seg, arr) if (t0, c0) == stops[-2] else arr
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def through(grad_img, mask):
    """RGBA image: gradient colored wherever mask>0."""
    rgba = grad_img.convert("RGBA")
    rgba.putalpha(mask)
    return rgba


def glow(base, mask, color=(120, 190, 255), radius=28, alpha=140):
    g = Image.new("RGBA", base.size, (0, 0, 0, 0))
    layer = Image.new("RGBA", base.size, color + (0,))
    layer.putalpha(mask.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: min(v, alpha)))
    g.alpha_composite(layer)
    base.alpha_composite(g)


def spaced_text(draw_img, xy, text, font, tracking, fill, anchor_center=True):
    """Draw letter-spaced text; xy is the center-x, top y."""
    cx, y = xy
    widths = [font.getlength(ch) for ch in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x = cx - total / 2 if anchor_center else cx
    d = ImageDraw.Draw(draw_img)
    for ch, w in zip(text, widths):
        d.text((x, y), ch, font=font, fill=fill)
        x += w + tracking
    return total


def text_mask(size, xy, text, font, tracking):
    m = Image.new("L", size, 0)
    spaced_text(m, xy, text, font, tracking, 255)
    return m


def ring_mask(size, bbox, width):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    d.ellipse(bbox, fill=255)
    x0, y0, x1, y1 = bbox
    d.ellipse((x0 + width, y0 + width, x1 - width, y1 - width), fill=0)
    return m


def rrect_mask(size, bbox, radius, width=None):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle(bbox, radius=radius, fill=255)
    if width:
        x0, y0, x1, y1 = bbox
        d.rounded_rectangle((x0 + width, y0 + width, x1 - width, y1 - width),
                            radius=max(1, radius - width), fill=0)
    return m


def arrow_mask(size, p0, p1, shaft_w, head_len, head_w):
    """Thick arrow from p0->p1 as polygon mask."""
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    vx, vy = p1[0] - p0[0], p1[1] - p0[1]
    L = math.hypot(vx, vy)
    ux, uy = vx / L, vy / L
    px, py = -uy, ux
    hb = (p1[0] - ux * head_len, p1[1] - uy * head_len)  # head base center
    shaft = [
        (p0[0] + px * shaft_w / 2, p0[1] + py * shaft_w / 2),
        (hb[0] + px * shaft_w / 2, hb[1] + py * shaft_w / 2),
        (hb[0] - px * shaft_w / 2, hb[1] - py * shaft_w / 2),
        (p0[0] - px * shaft_w / 2, p0[1] - py * shaft_w / 2),
    ]
    head = [
        (hb[0] + px * head_w / 2, hb[1] + py * head_w / 2),
        (hb[0] - px * head_w / 2, hb[1] - py * head_w / 2),
        p1,
    ]
    d.polygon(shaft + head, fill=255)
    return m


def poly_mask(size, points):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(points, fill=255)
    return m


def wordmark(img, font_big, font_small, sub_text="— DEVCHAT —", sub_grad=None):
    w, h = img.size
    spaced_text(img, (w / 2, h * 0.735), "DELERON", font_big, font_big.size * 0.16, WHITE)
    m = text_mask(img.size, (w / 2, h * 0.855), sub_text, font_small, font_small.size * 0.30)
    fill = sub_grad or grad(img.size, [(0, (200, 218, 240)), (1, (150, 170, 200))], angle=0)
    img.alpha_composite(through(fill, m))


def base():
    img = Image.new("RGBA", (W * S, H * S), BG + (255,))
    return img


def finish(img, name):
    img = img.resize((W, H), Image.LANCZOS)
    img.save(os.path.join(OUT, f"concept-{name}.png"))
    return img


def fonts(img_scale=S):
    return (ImageFont.truetype(TTF, int(64 * img_scale)),
            ImageFont.truetype(TTF, int(34 * img_scale)))


# --- concept A: AURORA BUBBLE — chat bubble ring + eq bars, arrow tail -------
def concept_a():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.30
    # bubble silhouette (rounded rect + tail bottom-left)
    bb = (cx - R, cy - R, cx + R, cy + R)
    sil = rrect_mask(img.size, bb, R * 0.34)
    tail = poly_mask(img.size, [
        (cx - R * 0.55, cy + R * 0.72), (cx - R * 0.30, cy + R * 0.98),
        (cx - R * 0.62, cy + R * 1.28), (cx - R * 0.86, cy + R * 0.80)])
    sil_np = np.maximum(np.array(sil), np.array(tail))
    sil = Image.fromarray(sil_np)
    # hollow it
    inner = rrect_mask(img.size, bb, R * 0.34, width=R * 0.16)
    ring = Image.fromarray(np.array(sil) - np.array(sil) + np.array(sil))  # copy
    inner_np = np.array(rrect_mask(img.size,
        (bb[0] + R * 0.16, bb[1] + R * 0.16, bb[2] - R * 0.16, bb[3] - R * 0.16), R * 0.22))
    ring_np = np.clip(np.array(sil).astype(int) - inner_np.astype(int), 0, 255).astype(np.uint8)
    ring = Image.fromarray(ring_np)
    g = grad(img.size, [(0, CYAN), (0.55, BLUE), (1, VIOLET)])
    glow(img, ring, color=(90, 170, 255), radius=34)
    img.alpha_composite(through(g, ring))
    # eq bars inside
    bars = Image.new("L", img.size, 0)
    bd = ImageDraw.Draw(bars)
    bw = R * 0.16
    heights = [0.30, 0.55, 0.80, 0.55, 0.30]
    span = bw * 1.9
    for i, hf in enumerate(heights):
        bx = cx + (i - 2) * span * 0.62 - bw / 2
        bh = R * 2 * hf * 0.55
        bd.rounded_rectangle((bx, cy - bh / 2, bx + bw, cy + bh / 2), radius=bw / 2, fill=255)
    g2 = grad(img.size, [(0, (140, 230, 255)), (1, (200, 170, 255))], angle=-1.2)
    img.alpha_composite(through(g2, bars))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "A")


# --- concept B: WAVEFORM D — letter D cut into equalizer bars ----------------
def concept_b():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    fD = ImageFont.truetype(TTF, int(W * S * 0.52))
    dmask = Image.new("L", img.size, 0)
    dd = ImageDraw.Draw(dmask)
    tw = fD.getlength("D")
    asc, desc = fD.getmetrics()
    dd.text((cx - tw / 2, cy - (asc + desc) / 2), "D", font=fD, fill=255)
    # vertical bar cut: keep D only where bars exist
    stripes = Image.new("L", img.size, 0)
    sd = ImageDraw.Draw(stripes)
    period = W * S * 0.052
    bw = period * 0.62
    x = cx - W * S * 0.30
    while x < cx + W * S * 0.30:
        sd.rounded_rectangle((x, 0, x + bw, H * S), radius=bw / 2, fill=255)
        x += period
    seg = Image.fromarray(np.minimum(np.array(dmask), np.array(stripes)))
    g = grad(img.size, [(0, (120, 226, 255)), (0.5, BLUE), (1, VIOLET)], angle=-1.5708)
    glow(img, seg, color=(80, 150, 255), radius=34)
    img.alpha_composite(through(g, seg))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "B")


# --- concept C: SIGNAL RING — gold orbit ring + cyan arrow (Deleron echo) ----
def concept_c():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.30
    width = R * 0.15
    ring = ring_mask(img.size, (cx - R, cy - R, cx + R, cy + R), width)
    # cut a gap at upper-right where arrow passes
    gap = arrow_mask(img.size,
        (cx + R * 0.55, cy - R * 0.30), (cx + R * 1.45, cy - R * 1.15),
        R * 0.34, R * 0.55, R * 0.66)
    ring_np = np.clip(np.array(ring).astype(int) - np.array(gap).astype(int), 0, 255).astype(np.uint8)
    ring = Image.fromarray(ring_np)
    ggold = grad(img.size, [(0, (250, 224, 160)), (0.5, GOLD), (1, DEEPGOLD)], angle=-0.8)
    glow(img, ring, color=(230, 190, 90), radius=30, alpha=110)
    img.alpha_composite(through(ggold, ring))
    # arrow behind/through gap
    arr = arrow_mask(img.size,
        (cx - R * 0.85, cy + R * 0.75), (cx + R * 1.45, cy - R * 1.15),
        R * 0.16, R * 0.52, R * 0.60)
    g = grad(img.size, [(0, (90, 160, 255)), (0.6, CYAN), (1, (170, 240, 255))], angle=-0.7)
    glow(img, arr, color=(90, 170, 255), radius=30)
    img.alpha_composite(through(g, arr))
    # chat dots inside ring
    dots = Image.new("L", img.size, 0)
    dd = ImageDraw.Draw(dots)
    for i in (-1, 0, 1):
        r = R * 0.10
        dx = cx + i * R * 0.34
        dd.ellipse((dx - r, cy - r * 0.9, dx + r, cy + r * 1.1), fill=255)
    img.alpha_composite(through(grad(img.size, [(0, WHITE), (1, DIM)], angle=1.2), dots))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "C")


# --- concept D: MIC TILE — rounded tile + mic glyph in aurora gradient -------
def concept_d():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.30
    tile = rrect_mask(img.size, (cx - R, cy - R, cx + R, cy + R), R * 0.22)
    inner = rrect_mask(img.size, (cx - R * 0.80, cy - R * 0.80, cx + R * 0.80, cy + R * 0.80), R * 0.16)
    # gradient border ring
    border_np = np.clip(np.array(tile).astype(int) - np.array(inner).astype(int), 0, 255).astype(np.uint8)
    border = Image.fromarray(border_np)
    gb = grad(img.size, [(0, CYAN), (1, VIOLET)])
    glow(img, border, color=(90, 160, 255), radius=30)
    # dark tile fill
    tilefill = Image.new("RGBA", img.size, TILE + (255,))
    tilefill.putalpha(inner)
    img.alpha_composite(tilefill)
    img.alpha_composite(through(gb, border))
    # mic: capsule + arc + stem + base
    mic = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(mic)
    mw, mh = R * 0.30, R * 0.52
    md.rounded_rectangle((cx - mw / 2, cy - mh, cx + mw / 2, cy - mh + mh), radius=mw / 2, fill=255)
    md.ellipse((cx - mw / 2, cy - mh * 0.78, cx + mw / 2, cy + mh * 0.30), fill=255)
    # holder arc
    arc = Image.new("L", img.size, 0)
    ad = ImageDraw.Draw(arc)
    ad.arc((cx - R * 0.42, cy - R * 0.62, cx + R * 0.42, cy + R * 0.42),
           start=20, end=160, fill=255, width=int(R * 0.075))
    md.line((cx, cy + R * 0.42, cx, cy + R * 0.62), fill=255, width=int(R * 0.075))
    md.line((cx - R * 0.26, cy + R * 0.62, cx + R * 0.26, cy + R * 0.62), fill=255, width=int(R * 0.075))
    mic = Image.fromarray(np.maximum(np.array(mic), np.array(arc)))
    g = grad(img.size, [(0, (150, 230, 255)), (0.6, BLUE), (1, VIOLET)], angle=-1.3)
    img.alpha_composite(through(g, mic))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "D")


# --- concept E: DC MONOGRAM — gradient DC in rounded tile w/ chat tail -------
def concept_e():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.30
    tile = rrect_mask(img.size, (cx - R, cy - R, cx + R, cy + R), R * 0.22)
    tail = poly_mask(img.size, [
        (cx + R * 0.30, cy + R * 0.80), (cx + R * 0.62, cy + R * 1.18),
        (cx + R * 0.78, cy + R * 0.86)])
    tile_np = np.maximum(np.array(tile), np.array(tail))
    tilefill = Image.new("RGBA", img.size, (18, 28, 46, 255))
    tilefill.putalpha(Image.fromarray(tile_np))
    img.alpha_composite(tilefill)
    # gradient edge: erode tile for inner, subtract
    inner = rrect_mask(img.size, (cx - R * 0.86, cy - R * 0.86, cx + R * 0.86, cy + R * 0.86), R * 0.16)
    edge_np = np.clip(tile_np.astype(int) - np.array(inner).astype(int), 0, 255).astype(np.uint8)
    edge = Image.fromarray(edge_np)
    ge = grad(img.size, [(0, CYAN), (0.5, BLUE), (1, VIOLET)])
    glow(img, edge, color=(100, 170, 255), radius=30)
    img.alpha_composite(through(ge, edge))
    # DC text
    fDC = ImageFont.truetype(TTF, int(R * 0.78))
    m = text_mask(img.size, (cx, cy - R * 0.36), "DC", fDC, fDC.size * 0.06)
    img.alpha_composite(through(grad(img.size, [(0, (160, 232, 255)), (1, (196, 160, 255))], angle=-1.1), m))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "E")


# --- concept F: COMET CHAT — bubble ring + dots, comet streaking out ---------
def concept_f():
    img = base()
    cx, cy = W * S / 2, H * S * 0.42
    R = W * S * 0.27
    ring = ring_mask(img.size, (cx - R, cy - R, cx + R, cy + R), R * 0.15)
    # bubble tail on ring
    tail = poly_mask(img.size, [
        (cx - R * 0.45, cy + R * 0.78), (cx - R * 0.20, cy + R * 1.02),
        (cx - R * 0.72, cy + R * 1.22), (cx - R * 0.80, cy + R * 0.86)])
    ring_np = np.maximum(np.array(ring), np.array(tail))
    ring = Image.fromarray(ring_np)
    # break gap upper-right for comet
    gap = arrow_mask(img.size, (cx + R * 0.6, cy - R * 0.2),
                     (cx + R * 1.6, cy - R * 1.1), R * 0.5, R * 0.6, R * 0.9)
    ring_np = np.clip(ring_np.astype(int) - np.array(gap).astype(int), 0, 255).astype(np.uint8)
    ring = Image.fromarray(ring_np)
    g = grad(img.size, [(0, GOLD), (0.5, (240, 210, 140)), (1, DEEPGOLD)], angle=-0.6)
    glow(img, ring, color=(235, 200, 110), radius=30, alpha=110)
    img.alpha_composite(through(g, ring))
    # two dots inside, third flies out as comet
    dots = Image.new("L", img.size, 0)
    dd = ImageDraw.Draw(dots)
    for i in (-1, 0):
        r = R * 0.11
        dx = cx + i * R * 0.36
        dd.ellipse((dx - r, cy - r, dx + r, cy + r), fill=255)
    img.alpha_composite(through(grad(img.size, [(0, WHITE), (1, DIM)]), dots))
    comet = arrow_mask(img.size, (cx + R * 0.30, cy + R * 0.05),
                       (cx + R * 1.5, cy - R * 1.05), R * 0.15, R * 0.6, R * 0.65)
    gc = grad(img.size, [(0, BLUE), (0.6, CYAN), (1, (180, 240, 255))], angle=-0.8)
    glow(img, comet, color=(100, 190, 255), radius=32)
    img.alpha_composite(through(gc, comet))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "F")


def sheet(imgs):
    cols, rows = 3, 2
    pad = 26
    sw, sh = W, H
    sheet = Image.new("RGBA", (cols * sw + (cols + 1) * pad,
                               rows * sh + (rows + 1) * pad), (7, 11, 18, 255))
    labels = "ABCDEF"
    lf = ImageFont.truetype(TTF, 40)
    d = ImageDraw.Draw(sheet)
    for i, im in enumerate(imgs):
        r, c = divmod(i, cols)
        x = pad + c * (sw + pad)
        y = pad + r * (sh + pad)
        sheet.alpha_composite(im, (x, y))
        d.rounded_rectangle((x, y, x + sw, y + sh), radius=18,
                            outline=(60, 80, 110, 255), width=2)
        d.text((x + 16, y + 10), labels[i], font=lf, fill=(120, 160, 220, 255))
    sheet.save(os.path.join(OUT, "sheet.png"))
    return sheet


# ============================ ROUND 2 — louder ============================
MAGENTA = (255, 92, 214)
HOTPINK = (255, 60, 160)
LIME = (140, 255, 170)
ORANGE = (255, 176, 80)
ELECTRIC = (130, 235, 255)


def sparkle_mask(size, cx, cy, r):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    d.polygon([(cx, cy - r), (cx + r * 0.18, cy - r * 0.18), (cx + r, cy),
               (cx + r * 0.18, cy + r * 0.18), (cx, cy + r),
               (cx - r * 0.18, cy + r * 0.18), (cx - r, cy),
               (cx - r * 0.18, cy - r * 0.18)], fill=255)
    return m


def rotated(mask, deg):
    return mask.rotate(deg, resample=Image.BICUBIC, center=(mask.size[0] / 2, mask.size[1] / 2))


# --- G: NEON GLITCH DC — RGB-split chroma + slice shifts + scanlines ---------
def concept_g():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    fDC = ImageFont.truetype(TTF, int(W * S * 0.44))
    m = text_mask(img.size, (cx, cy - fDC.size * 0.62), "DC", fDC, fDC.size * 0.05)
    # slice glitch: shift alternating horizontal bands
    a = np.array(m)
    band = fDC.size * 0.14
    for i, y in enumerate(range(int(cy - fDC.size * 0.8), int(cy + fDC.size * 0.6), int(band))):
        shift = (S * 10) if i % 3 == 0 else (-S * 7 if i % 3 == 1 else 0)
        a[y:y + int(band)] = np.roll(a[y:y + int(band)], shift, axis=1)
    m = Image.fromarray(a)
    # chroma split layers
    for dx, col in ((-S * 12, (255, 60, 160)), (S * 12, (60, 240, 255))):
        lay = Image.new("RGBA", img.size, col + (255,))
        lay.putalpha(m.transform(img.size, Image.AFFINE, (1, 0, -dx, 0, 1, 0)).point(lambda v: v * 0.75))
        img.alpha_composite(lay)
    g = grad(img.size, [(0, (240, 250, 255)), (0.55, (190, 220, 255)), (1, (150, 200, 255))], angle=-1.1)
    img.alpha_composite(through(g, m))
    glow(img, m, color=(120, 200, 255), radius=30)
    # scanlines over mark area
    scan = Image.new("L", img.size, 0)
    sd = ImageDraw.Draw(scan)
    for y in range(int(cy - fDC.size * 0.9), int(cy + fDC.size * 0.8), S * 8):
        sd.line((cx - fDC.size * 1.4, y, cx + fDC.size * 1.4, y), fill=26, width=S * 2)
    dark = Image.new("RGBA", img.size, (0, 0, 0, 255))
    dark.putalpha(scan)
    img.alpha_composite(dark)
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "G")


# --- H: HYPERDRIVE — glossy orb + tilted orbit ring + comet + streaks --------
def concept_h():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.26
    # tilted orbit ring (drawn upright then rotated)
    ring = ring_mask(img.size, (cx - R * 1.55, cy - R * 0.55, cx + R * 1.55, cy + R * 0.55), R * 0.10)
    ring = ring.rotate(-28, resample=Image.BICUBIC, center=(cx, cy))
    g = grad(img.size, [(0, GOLD), (0.5, (250, 225, 160)), (1, DEEPGOLD)], angle=-0.4)
    glow(img, ring, color=(235, 200, 110), radius=26, alpha=110)
    img.alpha_composite(through(g, ring))
    # orb: radial shaded sphere (bright top-left -> deep bottom-right)
    y, x = np.mgrid[0:img.size[1], 0:img.size[0]]
    dnorm = np.sqrt(((x - (cx - R * 0.35)) ** 2 + (y - (cy - R * 0.35)) ** 2)) / (R * 2.0)
    sphere = np.clip(1.15 - dnorm * 1.15, 0, 1)[..., None]
    c0 = np.array((120, 230, 255)); c1 = np.array((60, 90, 200))
    orb_rgb = (c0[None, None, :] + (c1[None, None, :] - c0[None, None, :]) * (1 - sphere)).astype(np.uint8)
    orb = Image.new("L", img.size, 0)
    ImageDraw.Draw(orb).ellipse((cx - R, cy - R, cx + R, cy + R), fill=255)
    glow(img, orb, color=(80, 160, 255), radius=36)
    img.alpha_composite(through(Image.fromarray(orb_rgb), orb))
    # comet streaking out upper-right
    comet = arrow_mask(img.size, (cx + R * 0.1, cy - R * 0.1),
                       (cx + R * 1.7, cy - R * 1.35), R * 0.14, R * 0.6, R * 0.62)
    gc = grad(img.size, [(0, (90, 150, 255)), (0.55, CYAN), (1, (190, 245, 255))], angle=-0.75)
    img.alpha_composite(through(gc, comet))
    # sparkles
    for (sx, sy, sr) in [(cx - R * 1.2, cy + R * 0.9, R * 0.16),
                         (cx + R * 1.25, cy + R * 0.55, R * 0.11),
                         (cx + R * 0.65, cy - R * 1.25, R * 0.09)]:
        sp = sparkle_mask(img.size, sx, sy, sr)
        img.alpha_composite(through(grad(img.size, [(0, WHITE), (1, CYAN)]), sp))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "H")


# --- I: AURORA ORB — glass planet of swirling light --------------------------
def concept_i():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.30
    y, x = np.mgrid[0:img.size[1], 0:img.size[0]]
    # aurora swirl inside the disc: layered sine bands
    u = (x - cx) / R; v = (y - cy) / R
    band = np.sin(u * 4.0 + v * 6.5) * 0.5 + 0.5
    stops_img = np.zeros((img.size[1], img.size[0], 3))
    pal = [np.array((40, 220, 200)), np.array((70, 150, 255)), np.array((170, 120, 255)), np.array((255, 120, 200))]
    t = np.clip(band, 0, 1) * (len(pal) - 1)
    i0 = np.floor(t).astype(int); frac = (t - i0)[..., None]
    for i in range(len(pal) - 1):
        m = ((i0 == i))[..., None]
        stops_img = np.where(m, pal[i][None, None, :] + (pal[i + 1][None, None, :] - pal[i][None, None, :]) * frac, stops_img)
    mlast = (i0 >= len(pal) - 1)[..., None]
    stops_img = np.where(mlast, pal[-1][None, None, :].astype(float), stops_img)
    # vignette darken edges
    rr = np.sqrt(u ** 2 + v ** 2)
    stops_img *= np.clip(1.25 - rr * 0.75, 0.25, 1.0)[..., None]
    orb = Image.new("L", img.size, 0)
    ImageDraw.Draw(orb).ellipse((cx - R, cy - R, cx + R, cy + R), fill=255)
    glow(img, orb, color=(110, 140, 255), radius=40)
    img.alpha_composite(through(Image.fromarray(stops_img.astype(np.uint8)), orb))
    # glass highlight
    hi = Image.new("L", img.size, 0)
    ImageDraw.Draw(hi).ellipse((cx - R * 0.62, cy - R * 0.78, cx + R * 0.1, cy - R * 0.28), fill=110)
    hi = hi.filter(ImageFilter.GaussianBlur(S * 6))
    img.alpha_composite(through(Image.new("RGB", img.size, (255, 255, 255)), hi))
    # chat dots
    dots = Image.new("L", img.size, 0)
    dd = ImageDraw.Draw(dots)
    for i in (-1, 0, 1):
        r = R * 0.10
        dx = cx + i * R * 0.32
        dd.ellipse((dx - r, cy + R * 0.28 - r, dx + r, cy + R * 0.28 + r), fill=235)
    img.alpha_composite(through(Image.new("RGB", img.size, (255, 255, 255)), dots.filter(ImageFilter.GaussianBlur(1))))
    # thin tilted ring
    ring = ring_mask(img.size, (cx - R * 1.5, cy - R * 0.5, cx + R * 1.5, cy + R * 0.5), R * 0.07)
    ring = ring.rotate(-24, resample=Image.BICUBIC, center=(cx, cy))
    img.alpha_composite(through(grad(img.size, [(0, GOLD), (1, DEEPGOLD)]), ring))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "I")


# --- J: LIVEWIRE — lightning bolt fused with a mic head ----------------------
def concept_j():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.30
    # jagged bolt descending
    bolt = poly_mask(img.size, [
        (cx + R * 0.30, cy - R * 1.15), (cx - R * 0.45, cy + R * 0.05),
        (cx - R * 0.02, cy + R * 0.05), (cx - R * 0.42, cy + R * 1.15),
        (cx + R * 0.50, cy - R * 0.10), (cx + R * 0.06, cy - R * 0.10)])
    g = grad(img.size, [(0, (255, 240, 170)), (0.45, ORANGE), (1, HOTPINK)], angle=-1.45)
    glow(img, bolt, color=(255, 170, 80), radius=36, alpha=150)
    img.alpha_composite(through(g, bolt))
    # mic capsule fused at top of bolt
    mic = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(mic)
    mw, mh = R * 0.30, R * 0.5
    md.rounded_rectangle((cx + R * 0.15 - mw / 2, cy - R * 1.28, cx + R * 0.15 + mw / 2, cy - R * 1.28 + mh),
                         radius=mw / 2, fill=255)
    # grille lines
    grille = Image.new("L", img.size, 0)
    gd = ImageDraw.Draw(grille)
    for k in range(3):
        gy = cy - R * 1.28 + mh * (0.3 + k * 0.2)
        gd.line((cx + R * 0.15 - mw * 0.34, gy, cx + R * 0.15 + mw * 0.34, gy), fill=255, width=int(R * 0.035))
    mic_np = np.clip(np.array(mic).astype(int) - np.array(grille).astype(int), 0, 255).astype(np.uint8)
    mic = Image.fromarray(mic_np)
    img.alpha_composite(through(grad(img.size, [(0, (255, 250, 210)), (1, ORANGE)], angle=-1.4), mic))
    # electric arcs
    arc = Image.new("L", img.size, 0)
    ad = ImageDraw.Draw(arc)
    ad.arc((cx - R * 0.95, cy - R * 0.9, cx + R * 0.95, cy + R * 0.9), 200, 300, fill=255, width=int(R * 0.05))
    ad.arc((cx - R * 0.8, cy - R * 0.75, cx + R * 0.8, cy + R * 0.75), 20, 80, fill=255, width=int(R * 0.05))
    img.alpha_composite(through(grad(img.size, [(0, ELECTRIC), (1, CYAN)]), arc))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "J")


# --- K: LOOP — infinity-ribbon conversation, arrow return ---------------------
def concept_k():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    R = W * S * 0.24
    w_ = R * 0.34
    left = ring_mask(img.size, (cx - R * 1.95, cy - R * 0.98, cx - R * 0.01, cy + R * 0.98), w_)
    right = ring_mask(img.size, (cx + R * 0.01, cy - R * 0.98, cx + R * 1.95, cy + R * 0.98), w_)
    # weave: erase a notch on each ring where the other passes over
    ln = np.array(left); rn = np.array(right)
    # right ring overpasses at center-top
    over = poly_mask(img.size, [(cx - w_ * 1.2, cy - R * 0.5), (cx + w_ * 1.2, cy - R * 0.5),
                                (cx + w_ * 1.2, cy + R * 0.2), (cx - w_ * 1.2, cy + R * 0.2)])
    over_np = np.array(over) > 0
    ln = np.where(over_np, np.where(rn > 0, 0, ln), ln)
    left = Image.fromarray(ln)
    lg = grad(img.size, [(0, CYAN), (1, BLUE)], angle=0)
    rg = grad(img.size, [(0, (250, 220, 150)), (1, DEEPGOLD)], angle=0.4)
    glow(img, left, color=(90, 170, 255), radius=30)
    img.alpha_composite(through(lg, left))
    glow(img, right, color=(235, 200, 110), radius=30, alpha=110)
    img.alpha_composite(through(rg, right))
    # arrow head completing the gold ring (top-right)
    head = arrow_mask(img.size, (cx + R * 1.35, cy - R * 0.75),
                      (cx + R * 1.85, cy - R * 1.3), R * 0.001, R * 0.5, R * 0.62)
    img.alpha_composite(through(grad(img.size, [(0, (250, 225, 160)), (1, DEEPGOLD)], angle=-0.6), head))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "K")


# --- L: 3D DC — extruded block letters, cyan face, neon rim ------------------
def concept_l():
    img = base()
    cx, cy = W * S / 2, H * S * 0.40
    fDC = ImageFont.truetype(TTF, int(W * S * 0.40))
    face = text_mask(img.size, (cx, cy - fDC.size * 0.66), "DC", fDC, fDC.size * 0.04)
    # extrusion: stack shifted copies down-right
    ext = Image.new("L", img.size, 0)
    depth = int(fDC.size * 0.30)
    for i in range(depth, 0, -1):
        sh = face.transform(img.size, Image.AFFINE, (1, 0, -i * 0.5, 0, 1, -i * 0.9))
        ext = Image.fromarray(np.maximum(np.array(ext), np.array(sh)))
    # extrusion body = ext minus face area, shaded dark blue
    ext_body = np.clip(np.array(ext).astype(int) - np.array(face).astype(int), 0, 255).astype(np.uint8)
    gext = grad(img.size, [(0, (30, 60, 110)), (1, (8, 16, 34))], angle=-1.3)
    glow(img, Image.fromarray(ext_body), color=(40, 100, 200), radius=30, alpha=90)
    img.alpha_composite(through(gext, Image.fromarray(ext_body)))
    # face gradient + top sheen
    gf = grad(img.size, [(0, (200, 248, 255)), (0.45, CYAN), (1, (110, 130, 255))], angle=-1.15)
    img.alpha_composite(through(gf, face))
    fb, fs = fonts()
    wordmark(img, fb, fs)
    return finish(img, "L")


def sheet2(imgs):
    cols, rows = 3, 2
    pad = 26
    sw, sh = W, H
    s2 = Image.new("RGBA", (cols * sw + (cols + 1) * pad,
                            rows * sh + (rows + 1) * pad), (7, 11, 18, 255))
    labels = "GHIJKL"
    lf = ImageFont.truetype(TTF, 40)
    d = ImageDraw.Draw(s2)
    for i, im in enumerate(imgs):
        r, c = divmod(i, cols)
        x = pad + c * (sw + pad)
        y = pad + r * (sh + pad)
        s2.alpha_composite(im, (x, y))
        d.rounded_rectangle((x, y, x + sw, y + sh), radius=18,
                            outline=(60, 80, 110, 255), width=2)
        d.text((x + 16, y + 10), labels[i], font=lf, fill=(120, 160, 220, 255))
    s2.save(os.path.join(OUT, "sheet2.png"))
    return s2


if __name__ == "__main__":
    imgs = [concept_a(), concept_b(), concept_c(), concept_d(), concept_e(), concept_f()]
    sheet(imgs)
    imgs2 = [concept_g(), concept_h(), concept_i(), concept_j(), concept_k(), concept_l()]
    sheet2(imgs2)
    print("wrote", OUT)
