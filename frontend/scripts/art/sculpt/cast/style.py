"""A head of hair a player can choose for their hero (src/game/looks.ts STYLES), made on that hero's own head, in the colours of the hero's own hair, and worn in its
place. Which style and whose head: STYLE=crop HERO=warden python bake.py style out.glb (styles.sh bakes them all)."""
import importlib
import os

from _wear import *  # noqa: F403
from build import Character
from hair import COMBED, LOOSE, Hair, Locs

STYLE, HERO = os.environ.get('STYLE', 'crop'), os.environ.get('HERO', 'warden')
OF = importlib.import_module('kid' if HERO == 'tansy' else f'hero_{HERO}')
HAIR, HAIR2, HAIR3, TIE = OF.HAIR, OF.HAIR2, OF.HAIR3, '#2A1C14'
INK = (HAIR, HAIR2, HAIR3)
# Hair a few days old: the skin is seen through it.
STUBBLE = '#' + ''.join(f'{round(int(HAIR[i:i + 2], 16) * 0.72 + int(OF.SKIN[i:i + 2], 16) * 0.28):02X}' for i in (1, 3, 5))
DYED = ()
# The hairline: how high over the eyes, how far out it turns down, how low it goes behind.
LINE = {'warden': (0.068, 0.045, -0.078), 'wayfinder': (0.064, 0.047, -0.055), 'spellblade': (0.066, 0.047, -0.058), 'tansy': (0.062, 0.047, -0.064)}[HERO]
SMALL = 0.92 if HERO == 'tansy' else 1.0


def away(p, to):
    d = to - p
    return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)


def ways(*a):
    return np.stack([np.broadcast_to(np.asarray(x, float), np.shape(a[0])) for x in a], 1)


class Head:
    def __init__(self):
        if HERO == 'tansy':
            f = OF.person(True)
            self.m, self.rig = f.m, f.r
        else:
            self.m = OF.body()
            self.rig = self.m.rig(grips=True, gaze=True)
        self.k = marks(self.m)
        self.mid, self.neck, self.sh = self.k['mid'], self.m.at['neck'][1], []

    def scalp(self, p):
        m, (line, side, back) = self.m, LINE
        y, z, x = p[:, 1] - self.mid[1], p[:, 2] - (m.ahead if HERO == 'tansy' else 0), np.abs(p[:, 0])
        front = (y > line + 0.012 * x / 0.06 - 2.8 * np.maximum(0, x - side)) & (z > 0) & (x < 0.10)
        ear = (x > 0.052) & (y < 0.007) & (z > -0.013)
        behind = (z <= 0) & (y > back - 0.3 * np.maximum(0, z + 0.05))
        return ((front | behind) & ~ear & (m.down(p) < 0)).astype(float)

    def cap(self, thick=0.0022, colour=HAIR, tris=900):
        """What lies under the locks and is seen between them."""
        s, mid = self.scalp, self.mid
        deep = lambda p: ((s(p) > 0) & (s(p - V(0, 0.010, 0)) > 0) & (s(p + V(0, 0.010, 0)) > 0) | (p[:, 1] > mid[1] + 0.085))  # noqa: E731
        self.sh.append(Skin(self.m, 'scalp', deep, colour, relief=lambda p: thick + 0 * p[:, 0], tris=tris, ao=0.35))

    def edge(self, flow, **k):
        self.sh.append(edged(self.m, self.scalp, flow, INK, tiles=LOOSE, **k))

    def hair(self, *a, make=Hair, name='hair', roots=None, **k):
        self.sh.append(make(name, self.m, roots or self.scalp, *a[:1], *a[1:], INK, **k))

    def high(self, p):
        """0 at the brow and the nape, 1 on the crown."""
        return smooth(self.mid[1] + 0.045, self.mid[1] + 0.105, p[:, 1])


def shaven(h):
    """A few days' growth and no more."""
    h.cap(0.0011, STUBBLE, 2200)


def crop(h):
    """Short, close at the sides and longer on top, brushed forward and a little up at the brow."""
    def flow(p, t, root):
        k, x = h.high(root), root[:, 0]
        up = smooth(0.045, 0.085, root[:, 2]) * k
        top = ways(x * 3 + 0.15, 0.25 * up * (1 - t) - 0.05, 0.95 + 0 * t)
        side = ways(np.sign(x) * 0.12, -0.85 + 0 * t, np.where(root[:, 2] > 0, 0.35, -0.15))
        return top * k[:, None] + side * (1 - k)[:, None] + 0.20 * np.stack([noise(root, 0.020, 60 + i) for i in range(3)], 1)
    h.cap(0.0030)
    h.edge(flow, length=0.016)
    h.hair(900, lambda p: 0.018 + 0.030 * h.high(p), flow, width=0.0135, steps=3, lift=0.55, stiff=0.7, weight=0.02, off=0.0030, layers=3, seed=4, far=6, **COMBED | {'uneven': (0.80, 1.14), 'roll': 18})


def crest(h):
    """Shaved at the sides, and down the middle a crest from the brow to the nape that stands up and falls to one side."""
    band = lambda p: ((np.abs(p[:, 0]) < 0.026 - 0.010 * smooth(0.04, 0.09, p[:, 2])) & (h.scalp(p) > 0) & ((p[:, 1] > h.mid[1] + 0.03) | (p[:, 2] < -0.04))).astype(float)  # noqa: E731

    def flow(p, t, root):
        n = away(np.repeat((h.mid + V(0, 0.020, -0.030))[None], len(root), 0), root)
        return n * (1.25 - 0.9 * t)[:, None] + ways(0.62 * t + root[:, 0] * 4, -0.30 * t, -0.35 - 0.35 * t) + 0.14 * np.stack([noise(root, 0.02, 60 + i) for i in range(3)], 1)
    h.cap(0.0012, STUBBLE, 1500)
    h.hair(330, lambda p: (0.070 + 0.045 * smooth(-0.10, 0.03, p[:, 2])) * SMALL, flow, roots=band, width=0.019, steps=6, lift=1.2, stiff=0.55, weight=0.06, off=0.004, layers=3, seed=6, wave=0.0020, far=5, **COMBED)


def long(h):
    """Parted off the middle and let down, behind the ears and over the shoulders."""
    part = 0.016
    neck = h.neck

    def flow(p, t, root):
        x, z = root[:, 0] - part, root[:, 2]
        side = np.where(np.abs(x) < 0.004, np.sign(x + 1e-6), np.clip(x / 0.010, -1, 1))
        gap, n = h.m.cloud.near(p)
        over = smooth(h.mid[1] + 0.005, h.mid[1] + 0.080, p[:, 1])                    # still on the round of the head
        way = ways(side * 0.95 * smooth(-0.075, -0.01, z) * over + root[:, 0] * 3 * over, -0.55 - 0.5 * (1 - over), (-0.22 - 0.45 * smooth(0.02, -0.05, z)) * over - 0.10 * (1 - over))
        way = way - n * np.minimum(0, (way * n).sum(1))[:, None]                      # down the skull, never into it,
        return way - n * (0.55 * over * smooth(0.008, 0.026, gap))[:, None]           # and never far off it

    def clear(p):
        """Off the clothes: over the shoulders by a hand's thickness, and never in front of the ears."""
        gap, n = h.m.cloud.near(p)
        want = 0.052 * smooth(neck + 0.05, neck - 0.04, p[:, 1])
        p = p + n * np.maximum(0, want - gap)[:, None] * (gap > -0.06)[:, None]
        return p

    def bones(p, t, names):
        W = np.zeros((len(p), len(names)))
        low = smooth(neck + 0.045, neck - 0.055, p[:, 1])
        W[:, names.index('head')], W[:, names.index('chest')] = 1 - low, low
        return W
    h.cap()
    h.edge(flow)
    h.hair(370, lambda p: (0.300 + 0.10 * smooth(h.mid[1], h.mid[1] + 0.10, p[:, 1])) * SMALL, flow, width=0.0262, steps=10, lift=0.12, stiff=0.90, weight=0.18, off=0.0040, layers=3, seed=3, wave=0.0034, over=clear, bones=bones, far=9, **COMBED)


def twists(h):
    """Rolled into short ropes that stand out and fall all round."""
    def flow(p, t, root):
        n = away(np.repeat((h.mid + V(0, 0.010, -0.020))[None], len(root), 0), root)
        front = smooth(0.045, 0.085, root[:, 2])
        return n * (1.05 - 1.35 * t)[:, None] + ways(root[:, 0] * 3.5, 0.10 - 2.3 * t, -0.20 - 0.10 * front) + 0.30 * np.stack([noise(root, 0.022, 60 + i) for i in range(3)], 1)
    h.cap(0.0040)
    h.hair(230, lambda p: (0.085 + 0.045 * h.high(p)) * SMALL, flow, make=Locs, width=0.0150, steps=6, sides=5, lift=1.1, stiff=0.62, weight=0.10, off=0.0060, layers=3, seed=8, far=4, tiles=(2, 3), uneven=(0.84, 1.12))


def buns(h):
    """Combed up from a straight parting into two buns, high behind the ears, each held by a band."""
    mid, S = h.mid, SMALL
    at = [V(sg * 0.058 * S, mid[1] + 0.104 * S, -0.034) for sg in (1, -1)]
    knot = lambda x: np.where((x > 0)[:, None], at[0], at[1])  # noqa: E731

    def flow(p, t, root):
        to = away(p, knot(root[:, 0]))
        gap, n = h.m.cloud.near(p)
        return to - n * np.maximum(0, (to * n).sum(1))[:, None] * 0.6

    h.cap()
    h.edge(flow)
    h.hair(440, lambda p: np.linalg.norm(p - knot(p[:, 0]), axis=1) * 1.06, flow, width=0.0182, steps=7, lift=0.10, stiff=0.92, weight=0.0, off=0.0032, layers=2, seed=7, wave=0.0010, far=8, **COMBED)
    b = Worn(h.m, 'buns', 0.0026, 2600, follow=0, edge=0.001, ao=0.7)
    for i, c in enumerate(at):
        ax = away(np.array([mid + V(0, 0.02, -0.035)]), c)[0]
        c = c + ax * 0.022
        u = np.cross(ax, V(0, 0, 1)); u /= np.linalg.norm(u)
        w = np.cross(ax, u)

        def coil(p, c=c, ax=ax, u=u, w=w, sg=1 if i else -1):
            q = p - c
            a, b_, y = q @ u, q @ w, q @ ax
            r, turn = np.hypot(a, b_), np.arctan2(b_, a)
            d = np.linalg.norm(np.stack([r, y * 1.12], 1), axis=1) - 0.0375 * S
            rope = np.cos(turn * 3 * sg + 130 * y + 1.6 * np.sin(turn))                 # rope wound round and round
            return (d - 0.0036 * rope - 0.0009 * np.cos(9 * turn + 300 * y)) * 0.8
        b.add(Prim(coil, c, 0.055), HAIR, 'head', 0)
        b.paint(Prim(lambda p, c=c, ax=ax, u=u, w=w, sg=1 if i else -1: 0.55 + 0.9 * np.cos(np.arctan2((p - c) @ w, (p - c) @ u) * 3 * sg + 130 * ((p - c) @ ax) + 1.6 * np.sin(np.arctan2((p - c) @ w, (p - c) @ u))), c, 0.055), HAIR2, 0.8, 0.55)
        b.add(torus(c - ax * 0.026 * S, 0.021 * S, 0.0052, axis=tuple(ax)), TIE, 'head', 0.001)
    b.within(np.minimum(*at) - 0.09, np.maximum(*at) + 0.09)
    h.sh.append(b)
    # What was too short to go up.
    loose = lambda p: ((np.abs(np.abs(p[:, 0]) - 0.050) < 0.012) & (p[:, 2] > 0.045) & (p[:, 1] > mid[1] + 0.040) & (h.scalp(p) > 0)).astype(float)  # noqa: E731
    h.hair(22, 0.10 * S, lambda p, t, root: ways(np.sign(root[:, 0]) * (0.75 - 1.0 * t), -0.5 - t, 0.35 - 0.7 * t), name='down', roots=loose, width=0.010, steps=6, lift=0.6, stiff=0.6, weight=0.4, off=0.008, layers=2, seed=5, wave=0.003, **COMBED)


def make():
    h = Head()
    globals()[STYLE](h)
    k = 1.0
    if HERO == 'tansy':
        from human import PEOPLE, Human
        macro, tall = PEOPLE['hero']
        k = Human(macro, tall=tall).at['hips'][1] / h.m.at['hips'][1]
    return Character(f'style-{STYLE}-{HERO}', h.rig, h.sh, [], scale=k, lift=0.0)


COAT_SHARE, COAT_OPEN, COAT_ROUGH, STRANDS = 0.78, 0.42, 0.84, {'hairs': 60, 'wide': (0.009, 0.019), 'spread': 0.86, 'blunt': 0.55, 'tiles': 'ffll'}
CHARTS, FAR_KEEPS, FAR_TRIS = (9.0, 0.6, 0.5), ('-',), 500
MATTER = {STUBBLE: 'wool', HAIR: 'hair', HAIR2: 'hair', HAIR3: 'hair', TIE: 'cloth', '*': 'hair'}
