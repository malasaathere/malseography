# Split an approved scene painting into layers for the 3D journey:
# a background plate with the figure painted out, a soft depth map, and the figure as a cut-out.
import sys, numpy as np
from PIL import Image, ImageFilter
from rembg import remove, new_session
from skimage.restoration import inpaint_biharmonic
from scipy.ndimage import binary_dilation, gaussian_filter

src, out, box = sys.argv[1], sys.argv[2], [int(v) for v in sys.argv[3].split(',')]   # box = x0,y0,x1,y1 around the figure
im = Image.open(src).convert('RGB'); W, H = im.size
x0, y0, x1, y1 = box
crop = im.crop(box)
cut = remove(crop, session=new_session('isnet-general-use'))
a = np.array(cut)[..., 3]
fig = np.zeros((H, W), np.uint8); fig[y0:y1, x0:x1] = a
Image.fromarray(np.dstack([np.array(im)[y0:y1, x0:x1], a])).save(f'{out}-figure.png')
# paint him out of the plate
mask = binary_dilation(fig > 20, iterations=10)
arr = np.array(im).astype(np.float32) / 255
px0, py0, px1, py1 = max(0, x0 - 40), max(0, y0 - 40), min(W, x1 + 40), min(H, y1 + 40)
sub = arr[py0:py1, px0:px1]; m = mask[py0:py1, px0:px1]
small = Image.fromarray((sub * 255).astype(np.uint8)).resize(((px1 - px0) // 2, (py1 - py0) // 2), Image.BILINEAR)
ms = np.array(Image.fromarray(m.astype(np.uint8) * 255).resize(small.size, Image.NEAREST)) > 0
fill = inpaint_biharmonic(np.array(small).astype(np.float32) / 255, ms, channel_axis=-1)
fill = np.array(Image.fromarray((np.clip(fill, 0, 1) * 255).astype(np.uint8)).resize((px1 - px0, py1 - py0), Image.BICUBIC)).astype(np.float32) / 255
soft = gaussian_filter(m.astype(np.float32), 3)[..., None]
sub = sub * (1 - soft) + fill * soft
arr[py0:py1, px0:px1] = sub
Image.fromarray((arr * 255).astype(np.uint8)).save(f'{out}-plate.webp', quality=88)
print('figure bbox', Image.fromarray(a).getbbox(), 'size', W, H)
