"""Bakes the photographed ground (src/world/groundLook.ts) from ambientCG's sets into two sheets, one layer under the other.

  python3 scripts/art/bake-ground.py <folder of <name>.color.webp, .normal.webp, .orh.webp>

`src/world/ground/colour.avif`: each photo over its own mean, so a mean texel is linear 0.25 and the land's palette decides the
colour; broad light and dark patches are taken out, since they are what gives a repeated tile away, and its creases are
darkened. `src/world/ground/detail.avif` is grey, five tiles across: the slope in x and y, height, roughness, occlusion (grey,
because a colour picture halves the resolution of its colour). A layer's place is its number in groundLook.ts LAYER.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512
OUT = Path(__file__).resolve().parents[2] / 'src' / 'world' / 'ground'
# the library's name, how much of the photo's own hue stays, how much of its light and dark, how much its hollows darken, and how
# much grain is added where the photo is smooth to the texel
LAYERS = [
    ('grass', 0.55, 0.85, 0.5, 0),          # turf
    ('forest-floor', 0.75, 0.9, 0.5, 0),   # litter
    ('dirt', 0.7, 1.1, 0.5, 0),
    ('dirt-pebbles', 0.6, 1.25, 0.6, 0),     # path
    ('rock-cliff', 0.35, 0.8, 0.75, 0),     # cliff
    ('rock-slate', 0.35, 0.8, 0.6, 0),      # crag
    ('moss', 0.7, 0.8, 0.5, 0),
    ('sand-ripples', 0.3, 0.9, 0.3, 0.05),
    ('sand-soft', 0.4, 1.2, 0.3, 0.11),        # dune
    ('snow-soft', 0.6, 1.0, 0.18, 0.05),
    ('gravel-rubble', 0.6, 0.8, 0.5, 0),    # gravel
    ('paving-mossy', 0.75, 0.75, 0.6, 0),   # paving
    ('stone-wall', 0.5, 0.7, 0.6, 0),       # wall
]


def read(path):
    im = Image.open(path).convert('RGB')
    if im.width != im.height:  # a half tile repeats to a square
        side = max(im.size)
        square = Image.new('RGB', (side, side))
        for y in range(0, side, im.height):
            for x in range(0, side, im.width):
                square.paste(im, (x, y))
        im = square
    return np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float64) / 255


def blur(a, sigma):
    """A Gaussian that wraps, as the tile does."""
    f = np.fft.fftfreq(SIZE)
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * g).real


def bake(src, name, hue, contrast, hollow, grain):
    colour, orh, normal = (read(src / f'{name}.{k}.webp') for k in ('color', 'orh', 'normal'))
    colour = colour ** 2.2
    grey = colour @ [0.2126, 0.7152, 0.0722]
    flat = blur(grey, SIZE / 9)
    colour = colour / colour.mean((0, 1))
    grey = (grey / grey.mean())[..., None]
    detail = hue * colour + (1 - hue) * grey
    detail /= (flat / flat.mean())[..., None] ** 0.8
    height = orh[..., 2] - 0.7 * (blur(orh[..., 2], SIZE / 6) - orh[..., 2].mean())
    height = (height - height.mean()) / (height.std() + 1e-6)
    sunk = height - blur(height, SIZE / 40)  # under what lies round it: a crack, a joint, the soil between pebbles
    sunk = np.clip(sunk / (sunk.std() + 1e-6), -2.5, 1.5)
    detail = np.clip(1 + (detail - 1) * contrast, 0.04, 4) * np.exp(0.42 * hollow * sunk)[..., None]
    sprinkle = blur(np.random.default_rng(7).standard_normal((SIZE, SIZE)), 0.6)
    sprinkle /= sprinkle.std()
    detail *= np.clip(1 + grain * sprinkle, 0.4, 1.6)[..., None]
    detail /= detail.mean()
    normal[..., :2] += grain * 0.8 * np.stack([np.roll(sprinkle, 1, 1) - sprinkle, sprinkle - np.roll(sprinkle, 1, 0)], -1)
    ao = np.clip(orh[..., 0] / np.percentile(orh[..., 0], 92), 0, 1) * np.clip(1 + 0.12 * sunk, 0.6, 1)
    pictures = [np.clip(normal[..., 0], 0, 1), np.clip(normal[..., 1], 0, 1), np.clip(0.5 + height * 0.2, 0, 1), orh[..., 1], ao]
    return np.clip(detail * 0.25, 0, 1) ** (1 / 2.2), np.hstack(pictures)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    baked = [bake(Path(sys.argv[1]), *row) for row in LAYERS]
    for name, at, quality in (('colour', 0, 57), ('detail', 1, 54)):
        sheet = (np.vstack([b[at] for b in baked]) * 255).round().astype(np.uint8)
        out = OUT / f'{name}.avif'
        Image.fromarray(sheet).save(out, quality=quality, speed=6, **({} if name == 'detail' else {'subsampling': '4:4:4'}))
        print(name, sheet.shape, out.stat().st_size // 1024, 'KB')
