"""Photographed surfaces for matter.py: the paint stays ours, and a photo over its own mean colour gives it grain. Each is laid on
the clay from its three sides, so it has no seams and no stretch.

The photos are ambientCG's (CC0): folders of <name>.color.webp and .orh.webp (occlusion, roughness, height), as
scripts/art/bake-surfaces.py reads them. CRAFTY_SURFACES names the folder (default ~/.cache/crafty-surfaces)."""
import functools
import os
from pathlib import Path

import numpy as np

HOME = Path(os.environ.get('CRAFTY_SURFACES', Path.home() / '.cache/crafty-surfaces'))
# matter: (photo, metres a tile covers beside a person, how much of its light and dark, of its own hue, its relief in metres)
OF = {
    'stone': ('rock-rough', 1.05, .60, .35, .0100), 'metal': ('iron', .55, .55, .15, .0008), 'cloth': ('cloth-canvas', .26, .85, .30, .0022),
    'wool': ('cloth-wool-knit', .20, .70, .15, .0034), 'leather': ('leather-worn', .42, .75, .35, .0022), 'bark': ('bark-grey', .50, .75, .40, .0120),
    'bone': ('bone-2', .60, 1.0, .60, .0012), 'wood': ('planks-weathered', .70, .70, .40, .0040), 'moss': ('moss', .45, .55, .30, .0060),
}


@functools.lru_cache(None)
def read(name):
    """(colour over its mean, linear; height less its mean; roughness less its mean), half size: a texel of ours is no finer."""
    from PIL import Image

    def of(kind):
        path = HOME / f'{name}.{kind}.webp'
        if not path.exists():
            raise SystemExit(f'photo.py: no {path}. See its first lines.')
        im = Image.open(path).convert('RGB')
        return np.asarray(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), np.float32) / 255
    c, orh = of('color') ** 2.2, of('orh')
    c = c * (.45 + .55 * orh[..., :1])
    h, r = orh[..., 2], orh[..., 1]
    h = (h - h.mean()) / max(np.ptp(np.percentile(h, (2, 98))), .05)
    return c / c.mean((0, 1)), h, r - r.mean()


def _at(a, u, v):
    """Bilinear, repeating."""
    H, W = a.shape[:2]
    x, y = u * W - .5, v * H - .5
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = x - i, y - j
    if a.ndim == 3:
        fx, fy = fx[:, None], fy[:, None]
    i0, i1, j0, j1 = i % W, (i + 1) % W, j % H, (j + 1) % H
    return (a[j0, i0] * (1 - fx) + a[j0, i1] * fx) * (1 - fy) + (a[j1, i0] * (1 - fx) + a[j1, i1] * fx) * fy


def lay(name, S, which):
    """The photo's colour (0), height (1) or roughness (2) at each point."""
    photo, tile = OF[name][:2]
    a = read(photo)[which]
    q = S.p / (tile * S.k)
    tall = a.shape[1] / a.shape[0]                # a photo twice as high as it is wide
    w = np.abs(S.n) ** 5
    w = w / w.sum(1, keepdims=True)
    out = 0
    for ax, (u, v) in enumerate(((2, 1), (0, 2), (0, 1))):
        part = _at(a, q[:, u] + .37 * ax, -q[:, v] * tall + .61 * ax)
        out = out + (w[:, ax:ax + 1] if a.ndim == 3 else w[:, ax]) * part
    return out


def relief(name, S):
    return S.k * OF[name][4] * lay(name, S, 1)


def tint(name, S):
    c = lay(name, S, 0)
    grey = (c @ np.array([.2126, .7152, .0722]))[:, None]
    _, _, much, hue, _ = OF[name]
    return np.clip(1 + ((hue * c + (1 - hue) * grey) - 1) * much, .12, 2.6)
