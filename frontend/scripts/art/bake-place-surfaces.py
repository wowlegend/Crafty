"""Bakes the photographed surfaces the built places wear (the village, the landmarks: src/render/placeNodeMaterial.js) from
ambientCG's sets into two strips of 512 px layers, src/render/surfaces/places.color.avif and places.relief.avif.

  python3 scripts/art/bake-place-surfaces.py <folder of <name>.color.webp, .normal.webp, .orh.webp>

A layer's colour is the photo over its own mean, so a mean texel is half and the model's paint decides the hue; its creases
are darkened by the occlusion map. `relief` holds the slope in red and green, and the roughness in blue. The order of LAYERS
is the order of render/placeSurfaces.ts LAYER and of scripts/art/placekit.py LAYER.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512
OUT = Path(__file__).resolve().parents[2] / 'src' / 'render' / 'surfaces'
# the library's name, how much of the photo's own hue stays, how much of its light and dark, quarter turned (grain along x)
LAYERS = [
    ('wood-grain-3', 0.7, 0.9, False), ('plaster', 0.6, 1.5, False), ('rock-rough', 0.45, 0.62, False), ('rock-cliff', 0.5, 0.75, False),
    ('bark-oak', 0.7, 0.8, True), ('cloth-canvas', 0.5, 1.2, False), ('iron-rusty', 0.7, 0.9, False), ('moss', 0.9, 0.9, False), ('gravel-fine', 0.9, 0.9, False),
    ('wood-grain-2', 0.6, 0.9, False),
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


def layer(src, of, hue, contrast, turn):
    colour, orh, normal = read(src / f'{of}.color.webp') ** 2.2, read(src / f'{of}.orh.webp'), read(src / f'{of}.normal.webp')
    if turn:
        colour, orh, normal = (np.rot90(a) for a in (colour, orh, normal))
        n = normal * 2 - 1
        normal = np.stack([-n[..., 1], n[..., 0], n[..., 2]], -1) * 0.5 + 0.5
    colour = colour * (0.4 + 0.6 * orh[..., :1])
    grey = colour @ [0.2126, 0.7152, 0.0722]
    detail = hue * colour / colour.mean((0, 1)) + (1 - hue) * (grey / grey.mean())[..., None]
    detail = np.clip(1 + (detail - 1) * contrast, 0, None)
    return np.clip(detail / 2, 0, 1) ** (1 / 2.2), np.dstack([normal[..., :2], orh[..., 1]])


if __name__ == '__main__':
    made = [layer(Path(sys.argv[1]), *of) for of in LAYERS]
    for i, (name, quality) in enumerate((('color', 57), ('relief', 57))):
        path = OUT / f'places.{name}.avif'
        Image.fromarray((np.concatenate([m[i] for m in made]) * 255).round().astype(np.uint8)).save(path, quality=quality, speed=5)
        print(path.name, path.stat().st_size // 1024, 'KB')
