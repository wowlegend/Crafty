"""Bakes the photographed surfaces the missions' stone, metal and wood wear (src/render/surface.ts) from ambientCG's sets.

  python3 scripts/art/bake-surfaces.py <folder of <name>.color.webp, .normal.webp, .orh.webp> [name ...]

Two files a surface in src/render/surfaces/, 512 px. `.color` is the photo over its own mean, so a mean texel is 0.5 grey and
the material's own colour decides the hue; its creases are darkened by the occlusion map. `.normal` holds the slope in red
and green and the roughness, over its mean, in blue.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512
OUT = Path(__file__).resolve().parents[2] / 'src' / 'render' / 'surfaces'
# the game's name: the library's, how much of the photo's own hue stays, how much of its light and dark
KINDS = {
    'temple': ('temple-stone', 0.9, 0.9), 'ashlar': ('stone-blocks', 1.0, 0.6), 'tiles': ('temple-tiles', 0.8, 0.75),
    'marble': ('marble', 1.0, 1.0), 'rock': ('rock-cliff', 0.6, 0.6), 'worn': ('rock-rough', 0.5, 0.75), 'metal': ('iron', 0.2, 1.0),
    'wood': ('planks-honey', 0.9, 1.0), 'bark': ('bark-grey', 0.8, 0.8),
}


def read(path, mode='RGB'):
    im = Image.open(path).convert(mode)
    if im.width != im.height:  # a half tile repeats to a square
        side = max(im.size)
        square = Image.new(mode, (side, side))
        for y in range(0, side, im.height):
            for x in range(0, side, im.width):
                square.paste(im, (x, y))
        im = square
    return np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float64) / 255


def bake(src, name, of, hue, contrast):
    colour = read(src / f'{of}.color.webp') ** 2.2
    orh = read(src / f'{of}.orh.webp')
    colour *= (0.35 + 0.65 * orh[..., :1])
    grey = colour @ [0.2126, 0.7152, 0.0722]
    detail = hue * colour / colour.mean((0, 1)) + (1 - hue) * (grey / grey.mean())[..., None]
    detail = 1 + (detail - 1) * contrast
    Image.fromarray((np.clip(detail / 2, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)).save(OUT / f'{name}.color.avif', quality=57, speed=5)
    normal = read(src / f'{of}.normal.webp')
    normal[..., 2] = np.clip(orh[..., 1] / max(orh[..., 1].mean(), 0.05) / 2, 0, 1)
    Image.fromarray((normal * 255).round().astype(np.uint8)).save(OUT / f'{name}.normal.avif', quality=57, subsampling='4:4:4', speed=5)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or KINDS:
        bake(Path(sys.argv[1]), name, *KINDS[name])
        print(name, *(f'{(OUT / f"{name}.{k}.avif").stat().st_size // 1024} KB' for k in ('color', 'normal')))
