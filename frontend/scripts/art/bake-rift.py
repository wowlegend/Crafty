"""Bakes the Ember Rift's own light (src/missions/rift/scene.tsx) into src/missions/rift/pictures/: python3 scripts/art/bake-rift.py

`cracks` is the gold in the island's broken stone, seen from straight above over 56 m: its light, and as alpha the groove it
lies in. `plates` numbers the broken plates between them. `tear` is the hole in the sky over it, light alone on black, drawn by adding it.
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'src' / 'missions' / 'rift' / 'pictures'
rng = np.random.default_rng(7)


def smooth_noise(w, h, cells, octaves=4):
    out = np.zeros((h, w))
    for o in range(octaves):
        n = cells * 2 ** o
        small = Image.fromarray((rng.random((n * h // w + 1, n)) * 255).astype(np.uint8))
        out += np.asarray(small.resize((w, h), Image.BICUBIC), float) / 255 / 2 ** o
    return (out - out.min()) / (out.max() - out.min())


def voronoi_edges(size, points, warp):
    """Distance, in pixels, to the nearest line between two cells, and the number of the cell."""
    y, x = np.mgrid[0:size, 0:size].astype(float)
    x += (smooth_noise(size, size, 9) - 0.5) * warp
    y += (smooth_noise(size, size, 9) - 0.5) * warp
    near = np.full((3, size, size), 1e9)
    at, cell = np.zeros((2, 2, size, size)), np.zeros((size, size), np.uint8)
    for number, (px, py) in enumerate(points):
        d = np.hypot(x - px, y - py)
        first = d < near[0]
        second = ~first & (d < near[1])
        near[1] = np.where(first, near[0], np.where(second, d, near[1]))
        at[1] = np.where(first, at[0], np.where(second, np.array([px, py])[:, None, None], at[1]))
        near[0] = np.where(first, d, near[0])
        cell = np.where(first, number % 250 + 1, cell).astype(np.uint8)
        at[0] = np.where(first, np.array([px, py])[:, None, None], at[0])
    apart = np.hypot(*(at[0] - at[1])) + 1e-6
    return (near[1] ** 2 - near[0] ** 2) / (2 * apart), cell


def gold(v):
    """0 to 1 as gold: black, bronze, gold, pale gold, white."""
    stops = np.array([[0, 0, 0, 0], [0.25, 112, 56, 8], [0.55, 232, 146, 34], [0.8, 255, 202, 88], [1, 255, 242, 200]])
    return np.stack([np.interp(v, stops[:, 0], stops[:, i]) for i in (1, 2, 3)], -1).astype(np.uint8)


def cracks(size=1024):
    mid = size / 2
    big = [(mid + r * np.sin(a) * size, mid + r * np.cos(a) * size) for r, n in ((0.07, 5), (0.17, 9), (0.29, 14), (0.42, 20), (0.58, 26))
           for a in (np.arange(n) + rng.random(n) * 0.75 + rng.random()) / n * 2 * np.pi]
    y, x = np.mgrid[0:size, 0:size]
    r = np.hypot(x - mid, y - mid) / size
    d, plate = voronoi_edges(size, big, 70)
    # Which broken plate a place is on: its stone is laid its own way (missions/rift/plates.ts).
    Image.fromarray(plate[::2, ::2]).save(OUT / 'plates.png', optimize=True)
    open_ = 0.35 + 0.65 * smooth_noise(size, size, 6)  # some run hot, some are nearly shut
    heat = np.clip(1.25 - r * 2.1, 0.25, 1)
    line = np.exp(-(d / (1.2 + 3.4 * open_ * heat)) ** 2) * (0.5 + 0.5 * open_) + 0.34 * np.exp(-d / (7 + 11 * open_ * heat)) * open_
    fine = np.exp(-(voronoi_edges(size, rng.random((260, 2)) * size, 40)[0] / 0.9) ** 2) * np.clip(smooth_noise(size, size, 5) * 2.2 - 1.1, 0, 1) * 0.5
    v = np.clip((line * (0.45 + 0.6 * heat) + fine * heat) * np.clip((0.49 - r) * 14, 0, 1), 0, 1)
    groove = np.exp(-(d / (3 + 5 * open_ * heat)) ** 2) * (0.6 + 0.4 * open_) * np.clip((0.49 - r) * 14, 0, 1)
    a = np.clip(np.maximum(groove, v * 1.15), 0, 1)
    Image.fromarray(np.dstack([gold(v), (a * 255).astype(np.uint8)])).save(OUT / 'cracks.webp', quality=60, alpha_quality=50, exact=True)


def tear(w=384, h=768):
    y, x = np.mgrid[0:h, 0:w].astype(float)
    u, v = (x - w / 2) / (w / 2), (y - h / 2) / (h / 2)
    n = smooth_noise(w, h, 5) - 0.5
    m = smooth_noise(w, h, 12, 3) - 0.5
    half = 0.42 * np.clip(1 - np.abs(v) ** 1.7, 0, 1) ** 1.15 + 1e-3
    d = (np.abs(u + n * 0.3 + m * 0.07) - half) / (0.16 + 0.5 * half)  # below 0 inside the hole
    rim = np.exp(-(d / 0.16) ** 2)
    out = np.exp(-np.clip(d, 0, None) * 3.2) * (d > 0) * (0.45 + 0.9 * (m + 0.5))
    inside = (d < 0) * (0.1 + 0.3 * np.clip(np.sin((np.arctan2(v * 0.6, u) * 3 + np.hypot(u, v * 0.6) * 16) + n * 8), 0, 1) ** 3)
    fade = np.clip((1 - np.abs(v)) * 6, 0, 1) * np.clip((1 - np.abs(u)) * 5, 0, 1)
    Image.fromarray(gold(np.clip((rim + out * 0.62 + inside) * fade, 0, 1))).save(OUT / 'tear.webp', quality=84)


OUT.mkdir(parents=True, exist_ok=True)
cracks()
tear()
