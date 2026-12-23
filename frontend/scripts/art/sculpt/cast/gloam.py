"""The Gloam, keeper of the Mirror Shrine's dark court: a lean hound the dark has settled on. Under it the beast is pale as
ash, cracked, and the light shows through. The dark is a part of its own (`-crust`): ragged, and light tears it off."""
import numpy as np

import _wolf
from _wolf import FINE as SHORT, grain, look, make_wolf  # noqa: F401  (grain: for bake.py)
from fur import Fur
from matter import ridge
from sdf import Prim, Shell, V, noise, srgb

DARK, DARKER, FRAY = '#2A2440', '#1B1830', '#5A4C8E'
ASH, PALE, DIM = '#CFC6B8', '#F1EADB', '#A2968C'
GOLD, HOT = '#FFB52E', '#FFF0B8'


class Cracked(Shell):
    """Another shell's skin where cracks run through it: thin sheets of light just proud of it."""

    def __init__(self, name, skin, seed, tris=1800):
        super().__init__(name, skin.voxel * .62, tris, 'glow', ao=0)
        self.skin, self.seed = skin, seed

    def bounds(self):
        return self.skin.bounds()

    def where(self, p):
        w = p + .05 * np.stack([noise(p, .10, s) for s in (31, 32, 33)], 1)
        return ridge(w, .30, self.seed) * np.clip((noise(p, .34, self.seed + 1) + .25) * 4, 0, 1)

    def field(self, p):
        d = self.skin.field(p)
        near = np.abs(d) < .03
        out = np.where(near, .02, np.abs(d))
        if near.any():
            out[near] = np.maximum(np.abs(d[near]) - .0045, (.62 - self.where(p[near])) * .02)
        return out

    def attributes(self, p, bones):
        _, W = self.skin.attributes(p, bones)
        k = np.clip((self.where(p) - .62) / .3, 0, 1)[:, None]
        return srgb(GOLD) * (1 - k) + srgb(HOT) * k, W


class Shroud(Shell):
    """The dark, a little way off another shell's skin."""

    def __init__(self, name, skin, off, tris):
        super().__init__(name, skin.voxel, tris, 'crust', soft=skin.soft, edge=skin.edge)
        self.skin = skin
        lift = lambda q: Prim(lambda p: q(p) - off, q.centre, q.radius + off)  # noqa: E731
        self.ops = [(o, lift(q) if o == 'add' else q, k, srgb(DARK) if o == 'add' else None, b) for o, q, k, _c, b in skin.ops if o == 'add']


def more(r, at, H, body, head, by):
    dark, hood, brush, horns = Shroud('dark', body, .010, 2600), Shroud('hood', head, .006, 1100), Shroud('brush', by['tail'], .012, 700), Shroud('ears', by['ears'], .005, 500)
    socks = Shroud('socks', by['paws'], .006, 1200)
    fray = lambda c: srgb(FRAY) + 0 * c  # noqa: E731
    lay = lambda p, w: grain(p) + .35 * np.stack([noise(p, .2, s) for s in (41, 42, 43)], 1)  # noqa: E731
    rag = lambda p, w: .150 + .09 * noise(p, .16, 44) - .06 * np.clip((.35 - p[:, 1]) / .2, 0, 1)  # noqa: E731
    out = [Cracked('cracks', body, 11), Cracked('brow cracks', head, 13, 600), dark, hood, brush, horns, socks,
           Fur('rags', dark, 2100, rag, lay, width=.62, lift=38, droop=6, seed=5, tip=fray),
           Fur('hood rags', hood, 360, lambda p, w: .085 * (p[:, 2] < at(0, 0, .9)[2]), lay, width=.6, lift=40, droop=8, seed=6, tip=fray),
           Fur('brush rags', brush, 420, lambda p, w: .17 + 0 * p[:, 0], lay, width=.6, lift=36, droop=6, seed=7, tip=fray)]
    for f in out[-3:]:
        f.on = 'crust'
    return out


LOOK = look(back=DIM, side=ASH, belly=PALE, face=PALE, sock=DIM, eye=GOLD, mane=ASH, coat=.0, bulk=.90, count=0, slim=.92, leg=1.0, inner='#8A5A3A', more=more)
MATTER = {**_wolf.matter(LOOK), DIM: 'bone', ASH: 'bone', PALE: 'bone', DARK: 'moss', DARKER: 'moss', '*': 'bone'}
FINE = {}


def make():
    return make_wolf('boss-gloam', LOOK, scale=1.68)
