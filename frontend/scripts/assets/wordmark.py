#!/usr/bin/env python3
"""The CRAFTY wordmark: our own letters, cut on a 100-unit cap height, carved and lit by one fire.

The letters are polygons below. Each pixel's height is a chisel cut that rises from the letter's edge, its normal comes
from that height, and it is lit twice: by the night sky (cool, from above) and by the fire that burns inside the A
(warm, a point light, falling off with distance). Two pictures come out, stone.webp (the letters under the sky) and
fire.webp (what the fire adds), so the page can let the fire breathe by changing one opacity.

    python3 scripts/assets/wordmark.py [out-dir] [width-px]     needs numpy, scipy and Pillow
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

OUT = sys.argv[1] if len(sys.argv) > 1 else 'public/brand'
WIDTH = int(sys.argv[2]) if len(sys.argv) > 2 else 1320

# (outline, holes, advance). y runs down; 0 is cap height, 100 the baseline.
LETTERS = [
    ('C', [(24, -16), (66, -16), (78, -8), (88, -14), (90, 34), (63, 34), (60, 18), (51, 9), (40, 9), (30, 20), (28, 50), (30, 80), (40, 91), (52, 91),
           (62, 82), (68, 66), (93, 72), (88, 98), (71, 115), (22, 115), (3, 95), (-1, 50), (4, 4)], [], 95),
    ('R', [(-5, 0), (58, 0), (77, 15), (78, 43), (64, 56), (75, 84), (92, 100), (56, 100), (37, 62), (27, 62), (27, 84), (34, 100), (-5, 100), (1, 84), (1, 16)],
          [[(27, 20), (44, 20), (51, 27), (51, 35), (44, 42), (27, 42)]], 88),
    ('A', [(34, 0), (64, 0), (90, 80), (104, 100), (66, 100), (66, 86), (49, 34), (32, 86), (32, 100), (-6, 100), (8, 80)], [], 103),
    ('F', [(-5, 0), (68, 0), (73, 34), (58, 30), (49, 22), (28, 22), (28, 40), (50, 40), (59, 35), (59, 66), (50, 61), (28, 61), (28, 84), (36, 100), (-5, 100), (1, 84), (1, 16)], [], 74),
    ('T', [(3, 0), (85, 0), (93, 36), (77, 31), (66, 22), (57.5, 22), (57.5, 82), (67, 100), (21, 100), (30.5, 82), (30.5, 22), (22, 22), (11, 31), (-5, 36)], [], 92),
    ('Y', [(-6, 0), (36, 0), (49, 37), (62, 0), (104, 0), (93, 12), (62.5, 64), (62.5, 106), (49, 126), (35.5, 106), (35.5, 64), (5, 12)], [], 104),
]
PAD, DEPTH, BEVEL = 26, 9, 12
SS = 2  # drawn at twice the size and averaged down

x = PAD + 4
placed, flame = [], None
for name, outer, holes, adv in LETTERS:
    placed.append(([(x + a, PAD + 16 + b) for a, b in outer], [[(x + a, PAD + 16 + b) for a, b in h] for h in holes]))
    if name == 'A':
        flame = (x + 49, PAD + 16 + 84)
    x += adv + (6 if name not in 'FT' else 5)
W, H = x - 6 + PAD, PAD * 2 + 16 + 126 + DEPTH
S = WIDTH * SS / W
w, h = int(W * S), int(H * S)


def mask(dy=0.0):
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    for outer, holes in placed:
        d.polygon([(a * S, (b + dy) * S) for a, b in outer], fill=255)
        for hole in holes:
            d.polygon([(a * S, (b + dy) * S) for a, b in hole], fill=0)
    return np.asarray(im) > 127


face = mask()
side = np.zeros_like(face)
for i in range(1, int(DEPTH * S) + 1, 2):
    side |= mask(i / S)
side &= ~face

dist = nd.distance_transform_edt(face) / S
bevel = np.clip(dist / BEVEL, 0, 1)
height = BEVEL * 0.92 * bevel
rng = np.random.default_rng(7)
grain = nd.gaussian_filter(rng.standard_normal((h, w)), 1.1 * SS) * 0.9 * SS + nd.gaussian_filter(rng.standard_normal((h, w)), 6 * SS) * 5 * SS
height = nd.gaussian_filter(height, 0.35 * SS) + np.where(face, grain * 0.16, 0)
gy, gx = np.gradient(height, 1 / S)
n = np.dstack([-gx, -gy, np.ones_like(gx)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
yy, xx = np.mgrid[0:h, 0:w] / S


def srgb(c):
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255


sky_dir = np.array([-0.35, -0.78, 0.52]); sky_dir /= np.linalg.norm(sky_dir)
sky = np.clip(n @ sky_dir, 0, 1)
stone = srgb('#FFF1D6')
base = stone * (0.34 + 0.92 * sky[..., None] ** 1.15) * (1 + 0.02 * grain[..., None])
base = base * (1 - 0.16 * np.clip((yy - PAD) / (H - PAD), 0, 1))[..., None]
shade = srgb('#5C7C98')
base = base * 0.80 + shade * 0.20 * (1 - sky[..., None])
sidec = srgb('#22323B') * (1.15 - 0.5 * np.clip((yy - PAD) / H, 0, 1))[..., None]

fx, fy = flame
L = np.dstack([fx - xx, fy - yy, np.full_like(xx, 22.0)])
r = np.linalg.norm(L, axis=2)
warm = np.clip((n * (L / r[..., None])).sum(2), 0, 1) * (1 / (1 + (r / 78) ** 2)) * 1.75
side_n = np.clip((fy - yy) / r * -0.2 + 0.45, 0, 1) * (1 / (1 + (r / 70) ** 2))
firec = srgb('#FF9A35')


def out(rgb, alpha, name, q, scale=1):
    im = np.dstack([np.clip(rgb, 0, 1), alpha])
    im = (im * 255 + 0.5).astype(np.uint8)
    pic = Image.fromarray(im, 'RGBA').resize((int(w // SS * scale), int(h // SS * scale)), Image.LANCZOS)
    pic.save(f'{OUT}/{name}.webp', quality=q, method=6, alpha_quality=88)
    return pic


import os
os.makedirs(OUT, exist_ok=True)
rgb = np.where(face[..., None], base, sidec)
alpha = (face | side).astype(float)
a = out(rgb, alpha, 'wordmark-stone', 82)
# Its soft shadow, a fifth wider and three fifths taller than the letters' picture (ui/title/Wordmark.tsx): a small picture, for a blur of the browser's own takes it eight programs.
wide, tall, k = a.width * 1.2, a.height * 1.6, a.width / 500
under = Image.new('L', (int(wide), int(tall)), 0)
under.paste(a.getchannel('A'), (int(a.width * 0.1), int(a.height * 0.3 + 6 * k)))
dark = np.zeros((round(240 * tall / wide), 240, 4), np.uint8)
dark[..., :3] = 4, 10, 14
dark[..., 3] = np.asarray(under.filter(ImageFilter.GaussianBlur(18 * k)).resize(dark.shape[1::-1], Image.LANCZOS)) * 0.55 + 0.5
Image.fromarray(dark, 'RGBA').save('src/ui/title/wordmark-shade.webp', quality=50, method=6, alpha_quality=80)
glow = np.where(face, warm, np.where(side, side_n * 0.9, 0))
hot = firec + (srgb('#FFE3A6') - firec) * np.clip(glow - 0.75, 0, 1)[..., None]
b = out(np.where(alpha[..., None] > 0, hot, firec), np.clip(glow, 0, 1) * 0.92, 'wordmark-fire', 60, 0.6)
print(f'{w // SS}x{h // SS} flame at {fx / W:.4f},{fy / H:.4f} of the picture; letters {PAD / W:.4f}..{1 - PAD / W:.4f}')
