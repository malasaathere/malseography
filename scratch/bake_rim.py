import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
# name rdx rdy r g b
path, rdx, rdy, r, g, b, k = sys.argv[1], *map(float, sys.argv[2:8])
src = sys.argv[8] if len(sys.argv) > 8 else path
im = Image.open(src).convert('RGBA'); A = np.asarray(im).copy()
H, W = A.shape[:2]
a = A[..., 3].astype(np.float32) / 255
# shader uv offset (du, dv): dv>0 is up, image y grows down
dx, dy = rdx * W, -rdy * H
s = nd.shift(a, (-dy, -dx), order=1, mode='constant')  # sample at (x+dx, y+dy)
rim = np.clip(a * a * (1 - np.clip((s - 0.3) / 0.65, 0, 1)), 0, 1)
rim = nd.gaussian_filter(rim, 1.2) * a
rgb = A[..., :3].astype(np.float32)
rgb += rim[..., None] * np.array([r, g, b]) * 255 * k
# bleed edge colours into transparent pixels so filtering never pulls in stray colour
solid = a > 0.6
idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
bled = rgb[idx[0], idx[1]]
rgb = np.where(solid[..., None], rgb, bled)
out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), A[..., 3]])
Image.fromarray(out, 'RGBA').save(path, 'WEBP', quality=90, method=4, exact=True)
print(path, W, H, round(float(rim.max()), 2))
