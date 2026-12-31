"""Pictures at half the side, beside the whole ones as <name>.small.avif. Run after bake-foliage.py, bake-ground.py or bake-place-surfaces.py.

  python3 scripts/art/halve-sheets.py

leaves/detail, relief   every tier but the highest reads them (render/trees/foliage.ts): it alone ever held the full size on the card. The others brought it, unpacked it, shrank
                        it and threw it away.
ground/slope, rest      detail.avif in two for a phone (world/groundSheets.job.ts): how each layer leans, as it is, and its height, roughness and shade at half the side.
surfaces/places.relief  a phone's (render/placeSurfaces.ts).
"""
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path(__file__).resolve().parents[2] / 'src'
LEAVES, GROUND, SURFACES = SRC / 'render/trees/leaves', SRC / 'world/ground', SRC / 'render/surfaces'
LAYERS, FIRST_BARK = 20, 15  # render/trees/leafLayers.ts


def half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def edges(whole):
    """A plain average thins a cut-out as it shrinks: each leaf's edge is lifted until the cut keeps the share of texels that the full size keeps (leafLayers.ts mipsOf)."""
    small, s = half(whole), whole.shape[1] // 2
    for layer in range(FIRST_BARK):
        rows = slice(layer * s, (layer + 1) * s)
        want = np.mean(whole[layer * 2 * s:(layer + 1) * 2 * s] > 127.5)
        small[rows] += 127.5 - np.quantile(small[rows], 1 - want)
    return small


def save(picture, path, quality, **how):
    picture.save(path, quality=quality, speed=4, **how)
    print(path.name, path.stat().st_size // 1024, 'KB')


def halved(picture):
    return picture.resize((picture.width // 2, picture.height // 2), Image.BOX)


if __name__ == '__main__':
    detail = np.asarray(Image.open(LEAVES / 'detail.avif').convert('L'), np.float64)
    side = detail.shape[1] // 2
    assert detail.shape[0] == LAYERS * side
    out = np.concatenate([half(detail[:, :side]), edges(detail[:, side:])], 1)
    save(Image.fromarray(out.clip(0, 255).round().astype(np.uint8), 'L'), LEAVES / 'detail.small.avif', 66)
    save(halved(Image.open(LEAVES / 'relief.avif').convert('RGB')), LEAVES / 'relief.small.avif', 66, subsampling='4:4:4')
    sheet = Image.open(GROUND / 'detail.avif').convert('L')
    lean = sheet.width // 5 * 2
    save(sheet.crop((0, 0, lean, sheet.height)), GROUND / 'slope.small.avif', 57)
    save(halved(sheet.crop((lean, 0, sheet.width, sheet.height))), GROUND / 'rest.small.avif', 57)
    save(halved(Image.open(SURFACES / 'places.relief.avif').convert('RGB')), SURFACES / 'places.relief.small.avif', 60, subsampling='4:4:4')
