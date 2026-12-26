"""Mixed-effect portrait: warm tritone subject, rim light, light-speed trail,
prism streak, bloom, chromatic split and grain, on a transparent background.
usage: person_fx.py photo.jpg mask.png out.webp head_x head_y trail_dir(-1 left / 1 right)"""
import sys, numpy as np
from PIL import Image, ImageOps
from scipy.ndimage import gaussian_filter, shift as ndshift, binary_erosion

photo, maskp, out = sys.argv[1:4]
hx, hy, tdir = float(sys.argv[4]), float(sys.argv[5]), int(sys.argv[6])
mood = sys.argv[7] if len(sys.argv) > 7 else 'warm'  # 'warm' or 'moon'
W = 1200
im = ImageOps.exif_transpose(Image.open(photo)).convert('L')
H = round(im.height * W / im.width)
g = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
m = np.asarray(Image.open(maskp).convert('L').resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
m = np.clip((m - 0.1) / 0.8, 0, 1)
from scipy.ndimage import grey_erosion
m = gaussian_filter(grey_erosion(m, size=(7, 7)), 1.2)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); yn, xn = yy / H, xx / W

# tones: strong contrast on the subject, then a warm tritone map
lo, hi = np.percentile(g[m > 0.5], 1), np.percentile(g[m > 0.5], 99.5)
v = np.clip((g - lo) / (hi - lo), 0, 1)
v = 0.5 + (v - 0.5) * 1.25
v = np.clip(v, 0, 1) ** 0.95
stops = np.array([0, .22, .55, .82, 1.0])
if mood == 'moon':
    cols = np.array([[3, 10, 10], [14, 46, 44], [64, 140, 128], [168, 228, 210], [246, 255, 248]], np.float32) / 255
    tint = np.array([0.55, 1.0, 0.88])
else:
    cols = np.array([[22, 3, 2], [92, 12, 6], [214, 58, 26], [255, 150, 92], [255, 236, 216]], np.float32) / 255
    tint = None
def gmap(x): return np.stack([np.interp(x, stops, cols[:, c]) for c in range(3)], -1)
subj = gmap(v)

# rim light on the edge facing the trail's opposite side
edge = np.clip(m - binary_erosion(m > 0.5, iterations=6).astype(np.float32), 0, 1)
edge = gaussian_filter(edge, 5) * 1.1
side = np.clip(0.5 - tdir * (xn - 0.5) * 2.2, 0, 1)
rim = (edge * side)[..., None] * (tint if tint is not None else np.array([1.0, 0.62, 0.38]))
subj = 1 - (1 - subj) * (1 - np.clip(rim, 0, 1))

# light-speed trail: bright parts of the head/upper body streak sideways
src = (0.35 * v + 0.65 * np.clip((v - 0.3) / 0.7, 0, 1)) * m
src *= np.exp(-((yn - hy) / 0.10) ** 2) * 1.0 + 0.35 * np.exp(-((yn - (hy + 0.18)) / 0.10) ** 2)
trail = np.zeros_like(src)
steps = 150
for i in range(1, steps + 1):
    d = int(i * W * 0.65 / steps)
    s = np.zeros_like(src)
    if tdir < 0: s[:, :W - d] = src[:, d:]
    else: s[:, d:] = src[:, :W - d]
    trail = np.maximum(trail, s * (1 - i / steps) ** 1.7)
trail = gaussian_filter(trail, (2.5, 4))
# ghost copy of the whole figure, smeared, for the motion-blur feel
ghost = np.zeros_like(m)
for i in range(1, 40):
    d = int(i * W * 0.006)
    s = np.zeros_like(m)
    if tdir < 0: s[:, :W - d] = m[:, d:]
    else: s[:, d:] = m[:, :W - d]
    ghost = np.maximum(ghost, s * (1 - i / 40) * 0.5)
ghost = gaussian_filter(ghost * np.exp(-((yn - hy - 0.06) / 0.12) ** 2), (2, 6)) * 0.6

# fade everything outside the figure toward the image edges so nothing is cut off
edgefade = np.clip(xn / 0.18, 0, 1) * np.clip((1 - xn) / 0.12, 0, 1) * np.clip(yn / 0.06, 0, 1)
trail *= edgefade; ghost *= edgefade

# composite in premultiplied colour
tcol = gmap(np.clip(0.66 + trail * 0.34, 0, 1))
ta = np.clip(trail * 1.5, 0, 1) ** 1.2
gcol = gmap(np.full_like(m, 0.42))
ga = np.clip(ghost * (1 - m), 0, 1) * 0.7
rgb = gcol * ga[..., None]; a = ga.copy()
rgb = tcol * ta[..., None] + rgb * (1 - ta[..., None]); a = ta + a * (1 - ta)
rgb = subj * m[..., None] + rgb * (1 - m[..., None]); a = m + a * (1 - m)

# prism streak (screen) across the figure, slight spill onto the background
t = ((xn - (hx + 0.06)) * 0.9 + (yn - (hy + 0.12)) * 0.5) / 0.05 + 0.5
streak = np.exp(-((t - 0.5) / 0.6) ** 2) * np.clip(1 - np.abs(yn - 0.5) / 0.42, 0, 1)
hue = np.clip(t, 0, 1)
rain = gaussian_filter(np.stack([np.clip(1.5 - np.abs(hue * 4 - c), 0, 1) for c in (0.5, 2.0, 3.5)], -1), (8, 8, 0))
sa = streak * (0.75 * np.clip(a, 0, 1) + 0.18 * edgefade)
rgb = rgb + rain * sa[..., None] * (1 - np.clip(rgb, 0, 1)); a = np.clip(a + sa * 0.5 * (1 - a), 0, 1)

# bloom on highlights
L = (rgb / np.maximum(a[..., None], 1e-3)).mean(-1) * a
bl = gaussian_filter(np.clip(L - 0.62, 0, 1), 22)
rgb = rgb + bl[..., None] * (tint * 0.8 if tint is not None else np.array([1.0, 0.5, 0.25])) * 1.4; a = np.clip(a + bl * 0.8, 0, 1)

# chromatic split and grain
rgb = np.stack([ndshift(rgb[..., 0], (0, -4), mode='nearest'), rgb[..., 1], ndshift(rgb[..., 2], (0, 4), mode='nearest')], -1)
rng = np.random.default_rng(5)
gr = gaussian_filter(rng.normal(0, 1, (H, W)), 0.7)
rgb = rgb + gr[..., None] * 0.05 * a[..., None]

# un-premultiply and save with alpha
col = np.clip(rgb / np.maximum(a[..., None], 1e-3), 0, 1)
outa = np.concatenate([col, a[..., None]], -1)
Image.fromarray((outa * 255).astype(np.uint8), 'RGBA').save(out, 'WEBP', quality=88, method=6)
print(out, W, H)
