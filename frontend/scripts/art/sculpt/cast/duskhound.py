"""The Duskhound: the night's own wolf, the grey of the last light with the violet still in it, eyes like coals, and the first stars out in its coat."""
import numpy as np

import _wolf
from fur import LOCKS
from sdf import Shell, V, ball
from _wolf import FINE, grain, look, make_wolf  # noqa: F401  (FINE, grain: for bake.py)

LOOK = look(back='#3F3558', side='#6B5E86', belly='#BDB2C8', face='#5C5074', sock='#2E2740', eye='#FFB52E', mane='#4A3E68', inner='#9A7684', count=2350, tint=1.34)
MATTER = _wolf.matter(LOOK)
STRANDS, COAT_EVEN = LOCKS, True
COAT_ROUGH, SHINE = 0.86, 3.0
# How far along it (metres before its middle), how high, and how bright: seven of the Plough down the flank and the rest where they fell.
STARS = ((-.40, 1.02, 1.0), (-.29, 1.07, .8), (-.19, 1.05, .9), (-.08, 1.00, .7), (.03, .93, 1.0), (.17, .96, .9), (.15, 1.07, 1.0), (.30, 1.12, .6), (.40, 1.02, .8), (.33, .90, .5), (-.12, .88, .5), (-.36, .90, .6), (-.46, .84, .5),
         (.24, .82, .4), (.44, 1.16, .5), (-.02, 1.12, .5), (-.24, .95, .4), (.09, .84, .4), (.50, 1.05, .5), (-.33, .76, .4))


def stars(r, at, H, body, head, shells):
    """Each rides at the tips of the coat, so that the hair in front of it opens and shuts as the wolf runs."""
    s = Shell('stars', .0042, 900, 'glow', ao=0)
    rng = np.random.default_rng(6)
    for side in (1, -1):
        for z, y, m in STARS:
            y, z = y + rng.normal(0, .012), z + rng.normal(0, .012)
            out = V(side, .55 * (y - .95) / .2, 0)
            out /= np.linalg.norm(out)
            line = V(0, .93, z) + out * np.linspace(.42, 0, 300)[:, None]
            inside = np.flatnonzero(body.field(line) < 0)
            if len(inside):
                q = line[inside[0]] + out * .058
                bone = {'hips': 1.0} if z < -.30 else {'spine': 1.0} if z < .05 else {'chest': 1.0}
                s.add(ball(q, .0038 + .0070 * m * m), '#CDB8FF' if m < .75 else '#F4EDFF', bone, 0)
    return [s]


LOOK.more = stars


def make():
    return make_wolf('mob-duskhound', LOOK, scale=1.18)
