# A soft, hand-shaped depth map for a scene painting: near at the bottom and at the framing trees,
# far in the bright misty centre. Small and blurred, so the displaced plate never tears.
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
src, out = sys.argv[1], sys.argv[2]
edge_w = float(sys.argv[3]) if len(sys.argv) > 3 else 0.3
im = Image.open(src).convert('L').resize((320, 180), Image.BILINEAR)
lum = gaussian_filter(np.array(im, np.float32) / 255, 6)
h, w = lum.shape
y, x = np.mgrid[0:h, 0:w]; y = y / (h - 1); x = x / (w - 1)
ss = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
bottom = ss(0.55, 1.0, y)
edges = ss(0.5 - edge_w, 0.5, np.abs(x - 0.5)) * (1 - 0.35 * (1 - y))
mist = ss(0.15, 0.45, lum)   # bright haze reads as far away
d = np.maximum(bottom, edges * 0.9) * 0.85 + 0.15 * (1 - mist)
d = gaussian_filter(d, 5)
d = (d - d.min()) / (d.max() - d.min())
Image.fromarray((d * 255).astype(np.uint8)).save(out)
