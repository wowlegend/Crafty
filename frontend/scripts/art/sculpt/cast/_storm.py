"""The storm hounds: one kind at four sizes, a lost pup, its youth, the grown hound its friend rides, and its mother. Shaggy as a
rain cloud, slate over the back and white beneath, with a streak from brow to tail that glows before the lightning."""
import numpy as np

from _wolf import look, make_wolf
from sdf import Shell, V, ball

BACK, SIDE, BELLY, FACE, SOCK, MANE = '#8E9DB8', '#C3CEDF', '#FBFAF6', '#D8E0EC', '#F4F4F2', '#AAB8CF'
BLUE, HOT = '#3FA9FF', '#BDEBFF'
common = dict(back=BACK, side=SIDE, belly=BELLY, face=FACE, sock=SOCK, mane=MANE, eye='#3E9BE6', inner='#E9B7B4', tint=1.12)
LOOKS = {
    'pup': look(**common, sweet=1.0, coat=.62, count=2300, head=1.32, leg=.52, long=.62, paw=1.30, ear=.78, muzzle=.52, slim=1.02, bulk=.92),
    'youth': look(**common, sweet=.8, coat=.85, count=2900, head=1.08, leg=.95, long=.90, paw=1.22, ear=1.0, muzzle=.85, slim=.95, bulk=.90),
    'grown': look(**common, sweet=.5, coat=1.25, count=3900, head=1.02, leg=1.0, long=1.02, paw=1.12, slim=1.15, bulk=1.10),
    'mother': look(**common, sweet=.5, coat=1.40, count=4600, head=.98, leg=1.0, long=1.05, paw=1.10, slim=1.22, bulk=1.16),
}
# Its height at the shoulder in metres, over the sculpture's own.
SCALE = {'pup': .72, 'youth': .85, 'grown': 1.90, 'mother': 3.15}


def storm(age):
    L = LOOKS[age]

    def streak(r, at, H, body, head, _by):
        """Lightning on the coat: a jagged line of light from the brow over the neck and down the back, standing in the fur."""
        s = Shell('streak', .009, 700, 'glow', ao=0)
        rng = np.random.default_rng(4)
        zs = np.linspace(head_z(at), r.at('hips')[2] - .10, 22)
        x, pts = 0.0, []
        for i, z in enumerate(zs):
            x = (-1) ** i * rng.uniform(.012, .034)
            pts.append(top(body, head, x, z))
        for a, b in zip(pts, pts[1:]):
            a, b = V(a), V(b)
            bone = min(('head', 'neck', 'chest', 'spine', 'hips'), key=lambda n: abs(r.at(n)[2] - (a[2] + b[2]) / 2))
            for t in np.linspace(0, 1, 5)[:-1]:
                s.add(ball(a + (b - a) * t, .0125 * (1.0 if t else 1.3)), BLUE if t else HOT, bone, .010)
        return [s]
    L.more = streak
    return make_wolf(f'pet-storm-{age}', L, scale=SCALE[age], extras={'seat': [0, 1.05, -.05], 'seatJoint': 'spine'} if age in ('grown', 'mother') else {})


def head_z(at):
    return at(0, .5, .8)[2]


def top(body, head, x, z):
    """The highest point of the skin at (x, z), as deep in the coat as light shows."""
    y = np.linspace(1.6, .2, 500)
    p = np.stack([np.full(500, x), y, np.full(500, z)], 1)
    d = np.minimum(body.field(p), head.field(p))
    i = np.nonzero(d < 0)[0]
    return (x, y[i[0]] + (.012 if z > .5 else .026) if len(i) else .8, z)
