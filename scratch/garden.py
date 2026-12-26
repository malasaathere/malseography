"""Original night-garden scene: misty teal glow, light shafts, layered grass,
glowing wildflowers, warm ground blooms and floating specks.
usage: garden.py out.webp [W H seed]"""
import sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
W = int(sys.argv[2]) if len(sys.argv) > 2 else 1920
H = int(sys.argv[3]) if len(sys.argv) > 3 else 1280
rng = np.random.default_rng(int(sys.argv[4]) if len(sys.argv) > 4 else 3)
S = 2                                   # supersample for antialiased drawing
w, h = W * S, H * S

def blur(img, r):                        # wide blur done at quarter size
    sm = img.resize((max(1, img.width // 4), max(1, img.height // 4)), Image.BILINEAR)
    return sm.filter(ImageFilter.GaussianBlur(r / 4)).resize(img.size, Image.BILINEAR)

# --- sky / mist (numpy at quarter size, then upscaled)
q = 4
yy, xx = np.mgrid[0:H // q, 0:W // q].astype(np.float32)
yn, xn = yy / (H // q), xx / (W // q)
sky = np.zeros((H // q, W // q, 3), np.float32)
top, mid = np.array([4, 6, 6]), np.array([10, 16, 15])
sky += top + (mid - top) * np.clip(yn / 0.7, 0, 1)[..., None]
glow = np.exp(-(((xn - 0.52) / 0.26) ** 2 + ((yn - 0.60) / 0.12) ** 2))
sky += glow[..., None] * np.array([40, 92, 92])                    # teal mist
glow2 = np.exp(-(((xn - 0.5) / 0.5) ** 2 + ((yn - 0.66) / 0.2) ** 2))
sky += glow2[..., None] * np.array([12, 26, 24])
# light shafts from above
for cx, ang, wd, a in [(0.46, -0.12, 0.05, 16), (0.55, 0.05, 0.035, 12), (0.6, 0.18, 0.06, 10), (0.4, -0.25, 0.03, 8)]:
    d = (xn - (cx + (yn - 0.0) * ang))
    shaft = np.exp(-(d / wd) ** 2) * np.clip(1 - yn / 0.75, 0, 1) ** 0.8 * np.clip(yn / 0.15, 0, 1)
    sky += shaft[..., None] * np.array([a * 0.8, a, a * 0.95]) * 2.2
sky = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
base = sky.convert('RGB')

def ground_y(x):  # gentle horizon
    return h * (0.70 + 0.03 * math.sin(x / w * 5.1) + 0.02 * math.sin(x / w * 13.7 + 1))

# --- ground texture
gnd = Image.new('RGBA', (w, h), (0, 0, 0, 0))
gd = ImageDraw.Draw(gnd)
pts = [(0, h)] + [(x, ground_y(x)) for x in range(0, w + 1, 20)] + [(w, h)]
gd.polygon(pts, fill=(9, 14, 10, 255))
for _ in range(1400):                                   # moss blobs
    x = rng.uniform(0, w); y = rng.uniform(ground_y(x), h)
    r = rng.uniform(6, 40) * S * (0.4 + (y / h - 0.65) * 2)
    lit = math.exp(-(((x / w - 0.5) / 0.18) ** 2 + ((y / h - 0.74) / 0.06) ** 2))
    g = int(18 + 40 * lit + rng.uniform(0, 12))
    gd.ellipse([x - r, y - r * 0.6, x + r, y + r * 0.6], fill=(int(g * 0.55), g, int(g * 0.5), 200))
base.paste(gnd, (0, 0), gnd)

# --- plants, back to front
glowL = Image.new('RGB', (w, h), (0, 0, 0))
ggd = ImageDraw.Draw(glowL)

def lit_at(x, y):
    return math.exp(-(((x / w - 0.52) / 0.2) ** 2 + ((y / h - 0.72) / 0.08) ** 2))

def fog(c, depth):  # blend toward mist colour for far layers
    m = (30, 58, 56)
    return tuple(int(c[i] * (1 - depth) + m[i] * depth) for i in range(3))

def stem(d, x0, y0, height, bend, col, width):
    pts = []
    for i in range(13):
        t = i / 12
        pts.append((x0 + bend * t * t * height, y0 - height * t))
    d.line(pts, fill=col, width=max(1, int(width)))
    return pts[-1]

layers = [(0.75, 260, 0.45), (0.45, 320, 0.75), (0.15, 380, 1.0)]  # (fog, count, scale)
for depth, count, sc in layers:
    lay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for _ in range(count * 4):                                   # grass blades
        x = rng.uniform(-20, w + 20); y = ground_y(x) + rng.uniform(-10, 1) * S + (1 - depth) * rng.uniform(0, h * 0.25)
        y = min(y, h); hh = rng.uniform(30, 120) * S * sc
        L = lit_at(x, y)
        g = int(22 + 70 * L + rng.uniform(0, 18))
        c = fog((int(g * 0.6), g, int(g * 0.45)), depth)
        stem(d, x, y, hh, rng.uniform(-0.5, 0.5), c + (230,), 1.4 * S * sc)
    for _ in range(int(count * 0.22)):                           # wildflowers
        x = rng.uniform(0, w); y = ground_y(x) + (1 - depth) * rng.uniform(0, h * 0.22)
        y = min(y, h - 2)
        side = abs(x / w - 0.5)
        hh = rng.uniform(120, 430) * S * sc * (0.6 + side * 1.1)
        L = lit_at(x, y - hh * 0.4)
        sc_col = fog((48 + int(70 * L), 78 + int(90 * L), 52 + int(50 * L)), depth)
        tip = stem(d, x, y, hh, rng.uniform(-0.25, 0.25), sc_col + (240,), 1.6 * S * sc)
        kind = rng.choice(['umbel', 'daisy', 'tuft', 'umbel', 'daisy'])
        bright = (0.35 + 0.65 * (1 - depth)) * (0.55 + 0.45 * rng.random())
        if kind == 'warm':
            pass
        if kind == 'umbel':
            for k in range(rng.integers(5, 11)):
                a = -math.pi / 2 + rng.uniform(-1.1, 1.1); r = rng.uniform(14, 34) * S * sc
                px, py = tip[0] + math.cos(a) * r, tip[1] + math.sin(a) * r * 0.7
                d.line([tip, (px, py)], fill=sc_col + (200,), width=max(1, int(S * sc)))
                for j in range(6):
                    qx, qy = px + rng.normal(0, 4) * S * sc, py + rng.normal(0, 3) * S * sc
                    rr = rng.uniform(1.2, 2.6) * S * sc
                    v = int(170 + 85 * bright)
                    d.ellipse([qx - rr, qy - rr, qx + rr, qy + rr], fill=fog((v, v, int(v * 0.94)), depth * 0.7) + (255,))
                    ggd.ellipse([qx - rr * 2, qy - rr * 2, qx + rr * 2, qy + rr * 2], fill=(int(120 * bright), int(130 * bright), int(115 * bright)))
        elif kind == 'daisy':
            n = rng.integers(10, 16); R = rng.uniform(10, 20) * S * sc
            tilt = rng.uniform(0.45, 0.9)
            for k in range(n):
                a = 2 * math.pi * k / n
                ex, ey = tip[0] + math.cos(a) * R, tip[1] + math.sin(a) * R * tilt
                v = int(180 + 75 * bright)
                d.line([tip, (ex, ey)], fill=fog((v, v, int(v * 0.95)), depth * 0.7) + (255,), width=max(2, int(3 * S * sc)))
            c = (230, 170, 70) if rng.random() < 0.6 else (240, 236, 220)
            d.ellipse([tip[0] - R * 0.28, tip[1] - R * 0.22, tip[0] + R * 0.28, tip[1] + R * 0.22], fill=fog(c, depth * 0.6) + (255,))
            ggd.ellipse([tip[0] - R * 1.6, tip[1] - R * 1.3, tip[0] + R * 1.6, tip[1] + R * 1.3], fill=(int(140 * bright),) * 2 + (int(125 * bright),))
        else:  # feathery tuft
            for k in range(60):
                a = rng.uniform(0, 2 * math.pi); r = rng.uniform(8, 30) * S * sc
                ex, ey = tip[0] + math.cos(a) * r, tip[1] + math.sin(a) * r * 0.8
                v = int(150 + 90 * bright)
                d.line([tip, (ex, ey)], fill=fog((v, v, int(v * 0.92)), depth * 0.7) + (150,), width=1)
            ggd.ellipse([tip[0] - 30 * S * sc, tip[1] - 26 * S * sc, tip[0] + 30 * S * sc, tip[1] + 26 * S * sc], fill=(int(90 * bright),) * 3)
    # small warm ground flowers on near layers
    for _ in range(int(count * (0.11 if depth < 0.5 else 0.03))):
        x = rng.uniform(0, w); y = ground_y(x) + rng.uniform(0, h - ground_y(x))
        r = rng.uniform(3, 8) * S * sc
        c = (235, 150, 40) if rng.random() < 0.8 else (245, 210, 120)
        d.ellipse([x - r, y - r * 0.75, x + r, y + r * 0.75], fill=fog(c, depth * 0.5) + (255,))
        ggd.ellipse([x - r * 3, y - r * 2.4, x + r * 3, y + r * 2.4], fill=(70, 40, 8))
    base.paste(lay, (0, 0), lay)

# leafy clumps
for depth, sc, n in [(0.5, 0.7, 70), (0.1, 1.1, 60)]:
    lay = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    for _ in range(n):
        x = rng.uniform(0, w); y = ground_y(x) + rng.uniform(0, 0.12) * h * (1 - depth)
        L = lit_at(x, y)
        for k in range(rng.integers(5, 10)):
            a = -math.pi / 2 + rng.uniform(-1.2, 1.2); ln = rng.uniform(30, 90) * S * sc
            ex, ey = x + math.cos(a) * ln, y + math.sin(a) * ln
            mx, my = (x + ex) / 2, (y + ey) / 2; nx, ny = -(ey - y), (ex - x); nl = math.hypot(nx, ny) or 1
            wd = ln * 0.18
            g = int(26 + 80 * L + rng.uniform(0, 20))
            d.polygon([(x, y), (mx + nx / nl * wd, my + ny / nl * wd), (ex, ey), (mx - nx / nl * wd, my - ny / nl * wd)],
                      fill=fog((int(g * 0.55), g, int(g * 0.5)), depth) + (240,))
    base.paste(lay, (0, 0), lay)

# tall dark foreground silhouettes framing the sides
fg = Image.new('RGBA', (w, h), (0, 0, 0, 0)); fd = ImageDraw.Draw(fg)
for side in (0, 1):
    for _ in range(90):
        x = (rng.uniform(-0.05, 0.28) if side == 0 else rng.uniform(0.72, 1.05)) * w
        y = h + rng.uniform(0, 20) * S
        hh = rng.uniform(0.25, 0.62) * h * (1 - abs((x / w) - (0 if side == 0 else 1)) * 1.2)
        tip = stem(fd, x, y, max(hh, 40), rng.uniform(-0.35, 0.35), (6, 10, 8, 255), rng.uniform(2, 5) * S)
        if rng.random() < 0.5:
            for k in range(rng.integers(6, 14)):
                a = rng.uniform(0, 2 * math.pi); r = rng.uniform(10, 40) * S
                fd.line([tip, (tip[0] + math.cos(a) * r, tip[1] + math.sin(a) * r * 0.7)], fill=(8, 12, 10, 255), width=2 * S)
        if rng.random() < 0.35:
            r = rng.uniform(4, 9) * S; v = int(rng.uniform(120, 200))
            fd.ellipse([tip[0] - r, tip[1] - r, tip[0] + r, tip[1] + r], fill=(v, v, int(v * 0.9), 255))
base.paste(fg, (0, 0), fg)

# central lit grass patch
patch = Image.new('RGB', (w, h), (0, 0, 0)); pd = ImageDraw.Draw(patch)
for _ in range(2600):
    x = rng.normal(0.52, 0.09) * w; y = rng.normal(0.735, 0.022) * h
    hh = rng.uniform(8, 34) * S
    v = int(rng.uniform(80, 200))
    stem(pd, x, y, hh, rng.uniform(-0.6, 0.6), (int(v * 0.8), v, int(v * 0.55)), 1.2 * S)
base = Image.fromarray(np.clip(np.asarray(base, np.int16) + np.asarray(patch, np.int16) * 0.75, 0, 255).astype(np.uint8))

# floating specks
sp = ImageDraw.Draw(glowL); bd = ImageDraw.Draw(base)
for _ in range(110):
    x = rng.normal(0.52, 0.16) * w; y = rng.uniform(0.42, 0.7) * h
    r = rng.uniform(1.2, 3.2) * S
    bd.ellipse([x - r, y - r, x + r, y + r], fill=(235, 245, 240))
    sp.ellipse([x - r * 3, y - r * 3, x + r * 3, y + r * 3], fill=(90, 110, 105))

# bloom
b1 = blur(glowL, 18 * S); b2 = blur(glowL, 70 * S)
arr = np.asarray(base, np.float32) + np.asarray(b1, np.float32) * 0.9 + np.asarray(b2, np.float32) * 0.6
# vignette
yy, xx = np.mgrid[0:h, 0:w]
vig = 1 - 0.55 * (((xx / w - 0.5) / 0.7) ** 2 + ((yy / h - 0.55) / 0.8) ** 2)
arr *= np.clip(vig, 0.25, 1)[..., None]
img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
# fine grain
g = rng.normal(0, 5, (H, W, 1)).astype(np.float32)
img = Image.fromarray(np.clip(np.asarray(img, np.float32) + g, 0, 255).astype(np.uint8))
img.save(out, 'WEBP', quality=84, method=6)
print(out, W, H)
