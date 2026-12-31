"""The Gloam, keeper of the Mirror Shrine's dark court: a great pale hound the dark has settled on. Under it the coat is white
gold and the light burns on it in rays. The dark is a part of its own (`-crust`): ragged, and light tears it
off."""
import numpy as np

import _wolf
from _wolf import FINE as SHORT, grain, look, make_wolf  # noqa: F401  (grain: for bake.py)
from fur import Fur, LOCKS
from sdf import Prim, Shell, V, cone, ell, noise, srgb

DARK, DARKER, FRAY = '#2A2440', '#1B1830', '#5A4C8E'
ASH, PALE, DIM = '#FBF3E2', '#FFFDF6', '#EFC25A'
DEPTH = .30
STRANDS, COAT_EVEN = LOCKS, True
COAT_ROUGH = 0.86
GOLD, HOT = '#FFB52E', '#FFF0B8'


def flank(skin, y, z, off):
    """A point `off` over the skin's left side at (y, z)."""
    x = np.linspace(.5, 0, 260)
    d = skin.field(np.stack([x, np.full(260, y), np.full(260, z)], 1))
    return V(x[np.argmax(d < 0)] + off, y, z) if (d < 0).any() else None


def marks(body, head, H, at):
    """What the light left on it: three rays over each shoulder and each haunch, and a small sun on the brow."""
    s = Shell('marks', .0055, 1500, 'glow', ao=0)
    for y0, z0 in ((.90, .20), (.88, -.30)):
        for i in range(3):
            pts = [flank(body, y0 - .030 * i - .17 * t, z0 - .075 * i - .05 * t * t, .026) for t in np.linspace(0, 1, 5)]
            pts = [q for q in pts if q is not None]
            for j, (a, b) in enumerate(zip(pts, pts[1:])):
                w = [.004, .013, .016, .012, .003]
                s.add(cone(a, b, w[j], w[j + 1]), GOLD, 'chest' if z0 > 0 else 'hips', .004, sym=True)
                s.paint(cone(a, b, w[j] * .5, w[j + 1] * .5), HOT, .006, sym=True)
    c = at(0, .62, .86)
    s.add(ell(c, H * V(.13, .13, .07)), HOT, 'head', 0)
    for k in range(7):
        a = np.radians(-90 + 30 * k) + np.pi / 2
        d = V(np.sin(a), np.cos(a) * .85, -np.cos(a) * .5)
        s.add(cone(c + H * .22 * d, c + H * .42 * d, H * .045, H * .012), GOLD, 'head', .001)
    return s


class Shroud(Shell):
    """The dark, a little way off another shell's skin."""

    def __init__(self, name, skin, off, tris):
        super().__init__(name, skin.voxel, tris, 'crust', soft=skin.soft, edge=skin.edge)
        self.skin = skin
        lift = lambda q: Prim(lambda p: q(p) - off, q.centre, q.radius + off)  # noqa: E731
        self.ops = [(o, lift(q) if o == 'add' else q, k, srgb(DARK) if o == 'add' else None, b) for o, q, k, _c, b in skin.ops if o == 'add']


def more(r, at, H, body, head, by):
    dark, hood, brush, horns = Shroud('dark', body, .050, 2400), Shroud('hood', head, .010, 1300), Shroud('brush', by['tail'], .045, 700), Shroud('ears', by['ears'], .005, 500)
    socks = Shroud('socks', by['paws'], .006, 1200)
    hood.cut(ell(at(.51, .16, 1.0), H * V(.30, .22, .34)), H * .05, sym=True)   # only its eyes show
    fray = lambda c: srgb(FRAY) + 0 * c  # noqa: E731
    lay = lambda p, w: grain(p) + .35 * np.stack([noise(p, .2, s) for s in (41, 42, 43)], 1)  # noqa: E731
    rag = lambda p, w: (.150 + .09 * noise(p, .16, 44)) * np.clip((p[:, 1] - .10) / .30, 0, 1)  # noqa: E731
    out = [marks(body, head, H, at), dark, hood, brush, horns, socks,
           Fur('rags', dark, 1700, rag, lay, width=.62, lift=38, droop=6, sunk=.003, outer=True, seed=5, tip=fray),
           Fur('hood rags', hood, 360, lambda p, w: .085 * (p[:, 2] < at(0, 0, .9)[2]), lay, width=.6, lift=40, droop=8, sunk=.003, outer=True, seed=6, tip=fray),
           Fur('brush rags', brush, 420, lambda p, w: .17 + 0 * p[:, 0], lay, width=.6, lift=36, droop=6, sunk=.003, outer=True, seed=7, tip=fray)]
    for f in out[-3:]:
        f.on = 'crust'
    return out


LOOK = look(back=DIM, side=ASH, belly=PALE, face=PALE, sock=PALE, eye='#FFC23D', mane='#F3CF74', coat=1.05, bulk=.94, count=3120, tint=1.05, fine=.84, slim=1.0, leg=1.0, worn=True, more=more)
MATTER = {**_wolf.matter(LOOK), DARK: 'moss', DARKER: 'moss', '*': 'fur'}
FINE = SHORT


def make():
    return make_wolf('boss-gloam', LOOK, scale=1.68)
