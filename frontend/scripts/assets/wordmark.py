#!/usr/bin/env python3
"""The Last Fire's wordmark: our own letters, cut on a 100-unit cap height, carved and lit by one fire.

The letters are polygons below. Each pixel's height is a chisel cut that rises from the letter's edge, its normal comes
from that height, and it is lit twice: by the night sky (cool, from above) and by the fire that burns on the I, which is a
brazier (warm, a point light, falling off with distance). Two pictures come out, last-fire-stone.webp (the letters under the sky) and
last-fire-glow.webp (what the fire adds), so the page can let the fire breathe by changing one opacity. Other letters or another shape get other
names: the service worker shows a returning player the file they have under the old one (src/pwa/sw.js).

    python3 scripts/assets/wordmark.py [out-dir] [width-px]     needs numpy, scipy and Pillow
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

OUT = sys.argv[1] if len(sys.argv) > 1 else 'public/brand'
WIDTH = int(sys.argv[2]) if len(sys.argv) > 2 else 960

# (outline, holes, advance). y runs down; 0 is cap height, 100 the baseline.
LETTERS = {
    'A': ([(34, 0), (64, 0), (90, 80), (104, 100), (62, 100), (66, 88), (62, 77), (36, 77), (32, 88), (36, 100), (-6, 100), (8, 80)], [[(49, 30), (56, 57), (42, 57)]], 100),
    'E': ([(-5, 0), (66, 0), (71, 34), (57, 29), (48, 22), (28, 22), (28, 39), (47, 39), (57, 34), (57, 66), (47, 61), (28, 61), (28, 78), (49, 78), (60, 71), (75, 63), (70, 100), (-5, 100), (1, 84), (1, 16)], [], 74),
    'F': ([(-5, 0), (68, 0), (73, 34), (58, 30), (49, 22), (28, 22), (28, 40), (50, 40), (59, 35), (59, 66), (50, 61), (28, 61), (28, 84), (36, 100), (-5, 100), (1, 84), (1, 16)], [], 74),
    'H': ([(-5, 0), (34, 0), (28, 16), (28, 38), (54, 38), (54, 16), (48, 0), (87, 0), (81, 16), (81, 84), (87, 100), (48, 100), (54, 84), (54, 61), (28, 61), (28, 84), (34, 100), (-5, 100), (1, 84), (1, 16)], [], 86),
    # the I that carries the fire: a brazier, whose flame is the page's
    'i': ([(-8, 47), (46, 47), (41, 61), (33, 68), (33, 86), (43, 100), (-5, 100), (5, 86), (5, 68), (-3, 61)], [], 41),
    'L': ([(-5, 0), (37, 0), (28, 16), (28, 78), (47, 78), (58, 70), (73, 60), (69, 100), (-5, 100), (1, 84), (1, 16)], [], 72),
    'R': ([(-5, 0), (58, 0), (77, 15), (78, 43), (64, 56), (75, 84), (92, 100), (56, 100), (37, 62), (27, 62), (27, 84), (34, 100), (-5, 100), (1, 84), (1, 16)],
          [[(27, 20), (44, 20), (51, 27), (51, 35), (44, 42), (27, 42)]], 88),
    'S': ([(22, -4), (57, -4), (67, 2), (76, -5), (79, 31), (57, 31), (53, 21), (46, 16), (37, 16), (30, 22), (31, 31), (39, 37), (66, 45), (82, 59), (82, 86), (66, 104), (25, 104), (13, 98), (3, 105), (-1, 67), (22, 67), (28, 79), (38, 85), (48, 85), (55, 79), (54, 70), (46, 64), (18, 55), (3, 41), (3, 14)], [], 84),
    'T': ([(3, 0), (85, 0), (93, 36), (77, 31), (66, 22), (57.5, 22), (57.5, 82), (67, 100), (21, 100), (30.5, 82), (30.5, 22), (22, 22), (11, 31), (-5, 36)], [], 90),
}
PAD, DEPTH, BEVEL = 26, 9, 12
SS = 2  # drawn at twice the size and averaged down
SMALL, BIG = 'THE LAST', 'FiRE'  # the first line is as wide as the second
SCALE, GAP, SPACE = 1.62, 34, 34
CLOSE = {'FT': 9, 'TH': 8, 'ST': 6, 'LA': 2, 'HE': 4}  # units more between two letters whose feet would touch


def steps(text):
    return [SPACE if c == ' ' else LETTERS[c][2] + 6 + CLOSE.get(text[i:i + 2], 0) for i, c in enumerate(text)]


def width(text):
    return sum(steps(text)) - 6


placed, flame = [], None


def line(text, k, x, y):
    global flame
    for c, step in zip(text, steps(text)):
        if c != ' ':
            outer, holes, _ = LETTERS[c]
            placed.append(([(x + a * k, y + b * k) for a, b in outer], [[(x + a * k, y + b * k) for a, b in q] for q in holes]))
        if c == 'i':
            flame = (x + 19 * k, y + 47 * k)
        x += step * k


X, full = PAD + 8, width(BIG) * SCALE
small = full / width(SMALL)
line(SMALL, small, X, PAD)
line(BIG, SCALE, X, PAD + 100 * small + GAP)
W, H = X + full + PAD + 6, PAD + 100 * (small + SCALE) + GAP + DEPTH + PAD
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

fx, fy = flame  # its foot; the light is in the middle of it
L = np.dstack([fx - xx, fy - 32 - yy, np.full_like(xx, 26.0)])
r = np.linalg.norm(L, axis=2)
warm = np.clip((n * (L / r[..., None])).sum(2), 0, 1) * (1 / (1 + (r / 96) ** 2)) * 1.75
side_n = np.clip((fy - 32 - yy) / r * -0.2 + 0.45, 0, 1) * (1 / (1 + (r / 88) ** 2))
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
a = out(rgb, alpha, 'last-fire-stone', 76)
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
b = out(np.where(alpha[..., None] > 0, hot, firec), np.clip(glow, 0, 1) * 0.92, 'last-fire-glow', 45, 0.5)
print(f'{w // SS}x{h // SS} flame at {fx / W:.4f},{fy / H:.4f} of the picture; letters {PAD / W:.4f}..{1 - PAD / W:.4f}')
