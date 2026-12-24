"""The storm hounds: one kind at four sizes, a lost pup, its youth, the grown hound its friend rides, and its mother. Shaggy as a
rain cloud, slate over the back and white beneath, with a streak from brow to tail that glows before the lightning."""
import numpy as np

from _wolf import look, make_wolf, matter
from sdf import Prim, Shell, V, cone

BACK, SIDE, BELLY, SOCK, MANE = '#5A7CC6', '#A6C2EE', '#FFFDF6', '#FFFEFA', '#7C9CDD'
CROWN, WHITE = '#5B7DC8', '#FFFDF7'  # the face's own: short, soft hair
BOLT, BLUE, HOT = '#4CD9FF', '#38BDFF', '#C8F6FF'
DEPTH = .36
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
common = dict(back=BACK, side=SIDE, belly=BELLY, face=WHITE, sock=SOCK, mane=MANE, crown=CROWN, white=WHITE, eye='#36B6FF', deep='#1553B8', inner='#F4A6AE', tint=1.10)
OLD = {**common, 'back': '#3F5CB4', 'mane': '#35499E', 'crown': '#3F5CB4', 'side': '#86A6E2'}  # the coat darkens as the storm comes into it
LOOKS = {
    'pup': look(**common, sweet=1.0, coat=.66, count=2500, head=1.50, leg=.50, long=.62, paw=1.32, ear=1.12, slim=1.12, bulk=1.02, neck=.35, flop=.75, curl=1.0),
    'youth': look(**common, sweet=.62, coat=.80, count=2900, head=1.18, leg=.92, long=.88, paw=1.22, ear=1.20, slim=1.02, bulk=.92, neck=.75, flop=.18, curl=.7),
    'grown': look(**OLD, sweet=.34, fine=.80, coat=1.25, count=3400, head=1.08, leg=1.0, long=1.0, paw=1.14, ear=1.05, slim=1.22, bulk=1.10, neck=.95, curl=.35),
    'mother': look(**{**OLD, 'side': '#B9CDF2', 'belly': '#FFFFFF'}, sweet=.22, fine=.70, coat=1.30, count=3700, head=1.02, leg=1.0, long=1.04, paw=1.12, ear=1.0, slim=1.28, bulk=1.16, neck=1.0, curl=.2),
}
FINE = {'head': .5, 'ears': .5, 'paws': .5, 'nose': .5}
# Horns of light, a jagged branch at a time: (height, out, back) over the brow, and how thick. None on a pup; a youth's bud.
HORNS = {'pup': [], 'youth': [[(0, 0, 0), (.42, .10, .10)]],
         'grown': [[(0, 0, 0), (.50, .34, .30), (.86, .22, .72), (1.45, .52, 1.10)], [(.86, .22, .72), (1.12, .60, .66)]],
         'mother': [[(0, 0, 0), (.55, .44, .30), (.98, .30, .74), (1.60, .78, 1.02), (2.25, .66, 1.55)], [(.98, .30, .74), (1.36, .20, .52)], [(.55, .44, .30), (.80, .86, .22)], [(1.60, .78, 1.02), (1.92, 1.20, .92)]]}
# Its height at the shoulder in metres, over the sculpture's own.
SCALE = {'pup': .72, 'youth': 1.12, 'grown': 1.95, 'mother': 3.15}


def matter_of(age):
    return {**matter(LOOKS[age]), BOLT: 'fur'}


def storm(age):
    L = LOOKS[age]

    def streak(r, at, H, body, head, _by):
        """Lightning on the coat: a jagged line of light from the brow over the neck and down the back, standing in the fur."""
        s = Shell('streak', .007, 900, 'glow', ao=0)
        rng = np.random.default_rng(4)
        zs = np.linspace(head_z(at), r.at('hips')[2] - .10, 17)
        pts = [top(body, head, (-1) ** i * rng.uniform(.018, .042) * (1 if i else 0), z) for i, z in enumerate(zs)]
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            a, b = V(a), V(b)
            bone = min(('head', 'neck', 'chest', 'spine', 'hips'), key=lambda n: abs(r.at(n)[2] - (a[2] + b[2]) / 2))
            s.add(cone(a, b, .011, .005), BLUE, bone, .004)
            s.paint(cone(a, a + (b - a) * .5, .007, .002), HOT, .004)
        # A bolt on each flank, in the fur itself.
        z0, y0, L_ = r.at('spine')[2], r.at('spine')[1], .36
        zig = [(.30, .42), (-.05, .02), (.16, .04), (-.34, -.46)]
        for (za, ya), (zb, yb) in zip(zig, zig[1:]):
            body.paint(slab((y0 + ya * L_, z0 + za * L_), (y0 + yb * L_, z0 + zb * L_), .027), BOLT, .012)
        out = [s]
        if HORNS[age]:
            H = .118 * L.head
            base = V(top(body, head, H * .34, head_z(at) - H * .30)) - V(0, .02, 0)
            h = Shell('horns', .0055, 1500, 'glow', ao=0)
            for limb in HORNS[age]:
                pts = [base + H * V(x, y, -z) for y, x, z in limb]
                for i, (a, b) in enumerate(zip(pts, pts[1:])):
                    w = lambda j: H * (.105 * (1 - j / len(pts)) + .012)  # noqa: E731, B023
                    h.add(cone(a, b, w(i), w(i + 1)), BLUE, 'head', .003, sym=True)
                    h.paint(cone(a, b, w(i) * .6, w(i + 1) * .6), HOT, .006, sym=True)
            out.append(h)
        return out
    L.more = streak
    return make_wolf(f'pet-storm-{age}', L, scale=SCALE[age], lift=0)


def slab(a, b, w):
    """All of the trunk within w of the line a to b seen from the side: a mark on both flanks at once."""
    a, b = np.array(a), np.array(b)

    def f(p):
        q = p[:, 1:] - a
        t = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(q - t[:, None] * (b - a), axis=1) - w
    return Prim(f, (0, *(a + b) / 2), 9.0)


def head_z(at):
    return at(0, .5, .8)[2]


def top(body, head, x, z):
    """The highest point of the skin at (x, z), as deep in the coat as light shows."""
    y = np.linspace(1.6, .2, 500)
    p = np.stack([np.full(500, x), y, np.full(500, z)], 1)
    d = np.minimum(body.field(p), head.field(p))
    i = np.nonzero(d < 0)[0]
    return (x, y[i[0]] + (.012 if z > .5 else .026) if len(i) else .8, z)
