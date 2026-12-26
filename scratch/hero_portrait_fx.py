import sys, numpy as np
from PIL import Image, ImageOps, ImageFilter
from scipy.ndimage import uniform_filter1d, gaussian_filter, shift as ndshift

src, out = sys.argv[1], sys.argv[2]
im = ImageOps.exif_transpose(Image.open(src)).convert('L')
W = 1400; im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
g = np.asarray(im).astype(np.float32) / 255.0
H = g.shape[0]

# 1. lift the low-key photo and add contrast
lo, hi = np.percentile(g, 2), np.percentile(g, 99.6)
g = np.clip((g - lo) / (hi - lo), 0, 1) ** 0.62
g = np.clip((g - 0.06) / 0.94, 0, 1)

# 2. warm duotone / tritone gradient map
stops = np.array([0.0, 0.35, 0.7, 1.0])
cols = np.array([[40, 6, 4], [170, 30, 14], [255, 110, 60], [255, 228, 200]], np.float32) / 255
def gmap(v):
    o = np.zeros(v.shape + (3,), np.float32)
    for c in range(3): o[..., c] = np.interp(v, stops, cols[:, c])
    return o
base = gmap(g)

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
yn, xn = yy / H, xx / W

# 3. motion smear: highlights of the head and laptop streak off to the left
src_mask = np.exp(-((yn - 0.27) / 0.10) ** 2) * np.exp(-((xn - 0.55) / 0.16) ** 2)
src_mask = np.maximum(src_mask, 0.6 * np.exp(-((yn - 0.60) / 0.07) ** 2) * np.exp(-((xn - 0.35) / 0.16) ** 2))
hl = np.clip((g - 0.30) / 0.7, 0, 1) * src_mask
trail = np.zeros_like(g)
steps = 140
for i in range(1, steps + 1):
    dx = int(i * W * 0.55 / steps)
    w = (1 - i / steps) ** 1.6
    sh = np.zeros_like(hl); sh[:, :W - dx] = hl[:, dx:]
    trail = np.maximum(trail, sh * w)
trail = gaussian_filter(trail, (5, 4))
trail_rgb = gmap(np.clip(0.35 + trail * 0.9, 0, 1)) * trail[..., None] * 1.4
img = 1 - (1 - base) * (1 - np.clip(trail_rgb, 0, 1))

# 4. rainbow light streak sweeping down across the shoulder and chest
t = ((xn - 0.74) * 0.95 + (yn - 0.45) * 0.42) / 0.07 + 0.5
streak = np.exp(-((t - 0.5) / 0.55) ** 2) * np.clip(1 - np.abs(yn - 0.55) / 0.42, 0, 1)
hue = np.clip(t, 0, 1)
rain = np.stack([
    np.clip(1.5 - np.abs(hue * 4 - 0.5), 0, 1),
    np.clip(1.5 - np.abs(hue * 4 - 2.0), 0, 1),
    np.clip(1.5 - np.abs(hue * 4 - 3.5), 0, 1)], -1)
rain = gaussian_filter(rain, (9, 9, 0))
s = (streak * 0.34)[..., None]
img = 1 - (1 - img) * (1 - rain * s)  # screen

# 5. glow bloom on highlights
lum = img.mean(-1)
bloom = gaussian_filter(np.clip(lum - 0.62, 0, 1), 18)[..., None] * np.array([1.0, 0.55, 0.3])
img = 1 - (1 - img) * (1 - np.clip(bloom * 1.6, 0, 1))

# 6. chromatic split
r = ndshift(img[..., 0], (0, -5), mode='nearest'); b = ndshift(img[..., 2], (0, 5), mode='nearest')
img = np.stack([r, img[..., 1], b], -1)

# 7. film grain
rng = np.random.default_rng(7)
grain = gaussian_filter(rng.normal(0, 1, (H, W)), 0.7)
img = np.clip(img + grain[..., None] * 0.045, 0, 1)

Image.fromarray((img * 255).astype(np.uint8)).save(out, 'WEBP', quality=86, method=6)
print(out, W, H)
