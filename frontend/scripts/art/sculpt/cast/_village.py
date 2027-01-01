"""The people of the Hearth and of the road, on real bodies (human.py) in dropped cloth (drape.py): what they wear that no hero does.
A person is a `Folk`: shells are added to it in the order they are put on, and it knows what is already on."""
import numpy as np

from _wear import *  # noqa: F401,F403
from _wear import band, beside, boots, browed, covered, drape, eyes, face, gauss, given, marks, rooted, shirt, stitches, trousers  # noqa: F401
from _people import Human, Made, Worn  # noqa: F401
from build import Character
from drape import Cloth
from hair import COMBED, LOOSE
from hair import Hair as Locks
from human import Skin
from matter import smooth
from sdf import Prim, V, ball, both, box, cone, ell, noise, rot, shift, torus, without  # noqa: F401

BASE = {'#C9BFB4': 'wet', '#1E1A18': 'wet', '#0A0808': 'wet', '#4A3530': 'wet', '#BFD4E6': 'wet', '#1C1412': 'skin', '#FFFFFF': 'wet', '#E4DCCB': 'smooth', '*': 'cloth'}


def matter(**what):
    """matter(skin=(SKIN, LIP), leather=(BOOT,), ...): what each colour is made of."""
    return BASE | {c: k for k, cs in what.items() for c in cs}


BRISTLE = ('beard', 'moustache', 'eaves', 'wisps')  # single hairs, not locks


def Hair(name, man, roots, count, *a, width=0.022, steps=7, **k):
    """A neighbour is one of six in the square: two thirds of a hero's locks, each a fifth wider."""
    return Locks(name, man, roots, max(12, round(count * 0.62)), *a, width=width * 1.22, steps=max(3, round(steps * 0.75)), **({'tiles': LOOSE} if name in BRISTLE else COMBED) | k)


def creased(m, fall, sleeve=0.0, deep=0.0048, base=stitches, trunk=1.0):
    """Folds worked into a garment where the body in it bends and binds: rings that break at the elbow and pile up at a rolled cuff, long pulls from
    the arm to the belt. sleeve: how far down the arm it goes (0: none). trunk: how much of it the body has (padded cloth hardly folds)."""
    d = m.down(fall.v)
    y0, y1 = m.at['spine'][1], m.at['neck'][1]
    span = np.where(d < 1, 0.27, 0.25) * d

    def f(p, hem):
        _, _, dn, s = fall.cloud.near(p, d, span)
        big, fine = noise(p, 0.085, 41), noise(p, 0.034, 42)
        ring = np.sin(2 * np.pi * (s / 0.036 + 0.75 * big + 0.22 * fine))
        ring = np.where(ring > 0, ring, ring * 0.45) * smooth(-0.5, 0.35, noise(p, 0.055, 43) + 0.25)
        arm = np.clip(gauss(dn - 1.0, 0.24) + 0.9 * smooth(sleeve - 0.40, sleeve - 0.06, dn) + 0.35 * smooth(0.40, 0.05, dn), 0, 1) * (dn > 0)
        q = p * [1, 0.24, 1] + 0.020 * big[:, None] * [1, 0, 1]
        pull = np.sin(2 * np.pi * (noise(q, 0.050, 44) * 1.6 + 0.4 * fine))
        body = (dn <= 0) * (0.35 + 0.65 * smooth(y0 + 0.16, y0 + 0.02, p[:, 1])) * smooth(y1 - 0.02, y1 - 0.12, p[:, 1])
        return base(p, hem) + deep * (ring * arm + 0.75 * trunk * pull * body) * smooth(0.004, 0.022, hem)
    return f


def worn_in(m, fall, tucked=1.22, deep=0.0062, base=stitches, patch=0.0):
    """The same for trousers: rings that break behind the knee and pile up over a boot that they are tucked into at `tucked` down the leg, pulls from the
    crotch over the thigh, a felled seam down the outside. patch: how thick a piece is sewn on over each knee."""
    d = m.down(fall.v, 'leg')
    span = np.where(d < 1, 0.43, 0.41) * d

    def f(p, hem):
        _, n, dn, s = fall.cloud.near(p, d, span)
        big, fine = noise(p, 0.110, 51), noise(p, 0.040, 52)
        side, behind = n[:, 0] * np.sign(p[:, 0]), smooth(0.35, -0.55, n[:, 2])
        ring = np.sin(2 * np.pi * (s / 0.046 + 0.85 * big + 0.25 * fine + 0.35 * n[:, 2]))
        ring = np.where(ring > 0, ring, ring * 0.5) * smooth(-0.45, 0.35, noise(p, 0.070, 53) + 0.2)
        pile = smooth(tucked - 0.46, tucked - 0.06, dn)
        where = np.clip(gauss(dn - 0.97, 0.17) * (0.25 + 0.9 * behind) + pile, 0, 1) * (dn > 0)
        slant = np.sin(2 * np.pi * ((p[:, 1] * 0.8 - np.abs(p[:, 0]) * 1.5) / 0.062 + 0.6 * big + 0.2 * fine))
        pull = np.sin(2 * np.pi * (noise(p * [1, 0.22, 1] + 0.025 * big[:, None] * [1, 0, 1], 0.060, 54) * 1.5 + 0.3 * fine))
        groin = smooth(0.50, 0.04, dn) * smooth(0.85, 0.1, side)
        thigh = smooth(0.10, 0.35, dn) * smooth(0.95, 0.7, dn)
        seam = (side > 0) * np.exp(-((n[:, 2] - 0.05) / 0.11) ** 2) * (0.0016 - 0.0042 * np.exp(-((n[:, 2] + 0.06) / 0.035) ** 2))
        out = 0.0075 * pile * (1 - 0.4 * gauss(dn - tucked, 0.05)) + deep * (ring * where + 0.55 * slant * groin + 0.42 * pull * thigh)
        if patch:
            u, v = np.abs(side) - 0.66, np.abs(dn - 0.97) - 0.155
            edge = np.where(n[:, 2] > 0, np.maximum(u * 0.07, v * 0.42), 1) + 0.004 * fine
            on = smooth(0.0012, -0.0012, edge)
            out = out * (1 - 0.45 * on) + patch * on - 0.0016 * gauss(edge + 0.007, 0.0016)
        return base(p, hem) + out * smooth(0.004, 0.022, hem)
    return f


def lifted(m, by):
    """For a head of hair's `over`: hair stands off the skull by by(p) metres, so that it is a mass of its own and no cap."""
    def f(p):
        gap, n = m.cloud.near(p)
        return p + n * np.where(gap > -0.03, np.maximum(0, by(p) - gap), 0)[:, None]
    return f


class Folk:
    def __init__(self, name, macro, detail, tall, grips=True, **k):
        # Arms hang near where they will spend the day: cloth cut round arms held out has a web under each when they come down.
        self._wake(name, Human({'proportions': 1.0} | macro, detail, tall=tall, **{'arms': 34} | k), grips)

    @classmethod
    def of(cls, name, man, grips=True):
        """The same for a body that has been worked on already."""
        f = cls.__new__(cls)
        f._wake(name, man, grips)
        return f

    def _wake(self, name, man, grips):
        self.name, self.m = name, man
        self.A, self.k = self.m.at, marks(self.m)
        self.r = self.m.rig(grips=grips, gaze=True)
        self.sh, self.falls = [], []
        self.neck, self.waist, self.top = self.A['neck'][1], self.A['spine'][1], self.k['top']

    def add(self, *shells):
        self.sh += [s for s in shells if s is not None]
        return shells[0]

    def head(self, skin, blush, lip, shade, iris, brow, thick=1.0, low=0.12, arms=1.84, thin=0.0, **k):
        """The face, and what else of the skin shows: down to `low` under the neck, and the arms from `arms` on (1 the elbow, 2 the wrist)."""
        m = self.m
        bare = lambda p: (p[:, 1] > self.neck - low) & (m.down(p) < 0) | (m.down(p) > arms)  # noqa: E731
        self.add(face(m, skin, blush, lip, shade, bare, **({'tris': 5200} | k)))
        browed(self.sh[-1], m, brow, thick, thin=thin)     # painted hair by hair: strips this small are black teeth
        self.add(eyes(m, iris, gaze=True)[0])      # no lashes: on a sheet this size they are black specks, and the line they stand on is painted
        self.add(given(m, 'teeth', ['helper-upper-teeth'], '#E4DCCB', 'head', tris=160))

    def wear(self, name, fall, colour, hide=None, folds=None, **k):
        """folds: how far down the arm it reaches, for a garment that creases as one bends."""
        self.falls.append(fall)
        if folds is not None:
            k = {'relief': creased(self.m, fall, folds)} | k
        return self.add(Cloth(self.m, name, fall, colour, hide=hide, **({'relief': stitches, 'tris': 2400, 'follow': 30} | k)))

    def skirt(self, name, colour, hem, wide=0.30, ease=0.020, deep=0.86, gather=0.34, lift=None, key='', **k):
        """From the waist to `hem`, m off the ground, as wide as `wide` there. lift(p): how far its edge is hitched up."""
        m, A, waist = self.m.short(0.1), self.A, self.waist
        form = self.bell(hem, wide, deep)

        def cut(p):
            inner = (p[:, 1] < A['hips'][1] - 0.02) & (form(p) > 0.003)
            return (p[:, 1] < waist + 0.03) & (p[:, 1] > hem + (lift(p) if lift else 0)) & (m.down(p) < 0) & ~inner
        f = drape(m, cut, ease=ease, tight=lambda p: gather * gauss(p[:, 1] - waist - 0.02, 0.03) - 0.05, frames=44, stiff=1.1, form=form, neat=14, wear=self.falls[:], key=self.name + name + key)
        return self.wear(name, f, colour, **({'both': 0.20, 'follow': 90, 'tris': 2600, 'thick': 0.006, 'deep': 9.0} | k))

    def apron(self, colour, hem, bib=0.115, chest=0.17, half=0.20, stiff=2.2, key='', form=None, **k):
        """A bib from `chest` under the neck to the waist, and a sheet from there to `hem`."""
        m, A, waist = self.m.short(0.1), self.A, self.waist
        form = form or self.bell(hem, 0.27)

        def cut(p):
            x, y = np.abs(p[:, 0]), p[:, 1]
            w = np.where(y > waist, bib + 0.10 * np.clip((waist + 0.12 - y) / 0.12, 0, 1), half)
            inner = (y < A['hips'][1] - 0.02) & (form(p) > 0.003)
            return (y < self.neck - chest) & (y > hem + 0.10 * np.maximum(0, x - 0.12)) & (x < w) & (p[:, 2] > -0.01) & (m.down(p) < 0) & ~inner
        f = drape(m, cut, ease=0.034, tight=lambda p: 0.10 * gauss(p[:, 1] - waist, 0.03) - 0.02, pin=lambda p: 0.7 * (np.abs(p[:, 1] - waist) < 0.018) + 0.7 * (p[:, 1] > self.neck - chest - 0.02),
                  frames=40, stiff=stiff, form=form, neat=12, wear=self.falls[:], key=self.name + 'apron' + key)
        return self.wear('apron', f, colour, **({'both': 0.20, 'follow': 80, 'tris': 1800, 'thick': 0.007, 'deep': 9.0} | k))

    def bell(self, hem, wide, deep=0.86):
        """What a skirt hangs over: a cone from the hips to `wide` at its hem, with room in it for all of whoever is inside."""
        y = self.A['hips'][1] - 0.04
        v = self.m.v1[(self.m.v1[:, 1] < y + 0.03) & (self.m.v1[:, 1] > y - 0.16) & (self.m.down(self.m.v1) < 0)]
        lo, hi, r = v[:, 2].min(), v[:, 2].max(), np.abs(v[:, 0]).max() + 0.014
        deep = max(deep, ((hi - lo) / 2 + 0.014) / r)
        return cone((0, y, (lo + hi) / 2), (0, hem - 0.05, (lo + hi) / 2 + 0.01), r, wide, flat=((0, 0, 1), deep))

    def cuffs(self, colour, at=0.98, thick=0.014, half=0.024, name='cuffs'):
        """Sleeves rolled to `at` down the arm."""
        m, A = self.m, self.A
        s = Worn(m, name, 0.0040, 1100, follow=10, edge=0.002)
        for sd in ('_L', '_R'):
            a, b, c = A['arm' + sd], A['fore' + sd], A['hand' + sd]
            q, d = (a + (b - a) * at, b - a) if at < 1 else (b + (c - b) * (at - 1), c - b)
            d = d / np.linalg.norm(d)
            over = lambda p: m.plain(4)(p) - 0.010 - 0.003 * noise(p, 0.03, 5)  # noqa: E731
            for i, o in enumerate((-0.016, 0.014)):
                s.add(band(over, q + d * o, d + V(0.05, 0, 0.06 * (-1) ** i), half * 0.62, thick, reach=0.13, sink=0.012, bevel=0.006), colour, 'skin', 0.004)
        lo = np.minimum(A['hand_L'], A['hand_R']) - 0.1
        s.within((lo[0] - 0.05, lo[1], -0.20), (-lo[0] + 0.05, A['arm_L'][1] + 0.05, A['hand_L'][2] + 0.2))
        return self.add(s)

    def scalp(self, line=0.066, side=0.047, back=-0.058, ears=True):
        """Where hair grows: from `line` over the eyes, round the ears, to `back` below them behind."""
        m, mid = self.m, self.k['mid']

        def f(p):
            y, z, x = p[:, 1] - mid[1], p[:, 2] - m.ahead, np.abs(p[:, 0])
            front = (y > line + 0.010 * x / 0.06 - 2.6 * np.maximum(0, x - side)) & (z > 0) & (x < 0.10)
            ear = (x > 0.052) & (y < 0.008) & (z > -0.012) & ears
            behind = (z <= 0) & (y > back - 0.3 * np.maximum(0, z + 0.05))
            return ((front | behind) & ~ear & (m.down(p) < 0)).astype(float)
        return f

    def cap(self, scalp, colour, by=None):
        return self.add(rooted(self.sh[0], self.m, scalp, colour, by))

    def beard(self, colours, length, full=1.0, count=420, width=0.016, flow=None, wave=0.0015, seed=11, wide=0.080, low=0.022, **k):
        """From the sideburns under the lip to the chin, as `wide` each side as that, and down to `low` over where the neck begins; length(p) in metres."""
        m, q = self.m, self.k
        mo, no, mid = q['mouth'], q['nose'], q['mid']

        def where(p):
            x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2] - m.ahead
            jaw = mo[1] + 0.006 + 1.35 * np.maximum(0, x - 0.026) * full
            lip = ell(mo + V(0, 0.001, -0.006), (0.031, 0.0125, 0.03))(p) < 0
            soul = (x < 0.009) | (y < mo[1] - 0.020) | (x > 0.024)
            return ((y < np.minimum(jaw, mid[1] + 0.004)) & (y > self.neck + low) & (z > 0.012 - 0.10 * (y > mo[1] + 0.02)) & (z > 0.004) & (x < wide) & ~lip & soul & (m.down(p) < 0)).astype(float)
        go = flow or (lambda p, t, root: np.stack([root[:, 0] * 2.0 * (1 - 1.6 * t), -1.0 - 0.6 * t, 0.55 - 0.9 * t], 1))
        self.sh[0].paint(Prim(lambda p: 0.004 - 0.008 * where(p), mo, 0.14), colours[0], 0.006, 0.55)
        return self.add(Hair('beard', m, where, count, length, go, colours, width=width, steps=6, lift=0.30, stiff=0.55, weight=0.30, off=0.004, layers=3, wave=wave, seed=seed, over=self.clear(0.012), **k))

    def moustache(self, colours, length=0.060, droop=0.6, count=90, width=0.010, curl=0.0, seed=12, **k):
        q = self.k
        mo, no = q['mouth'], q['nose']

        def where(p):
            x, y = np.abs(p[:, 0]), p[:, 1]
            return ((y > mo[1] + 0.0075) & (y < max(no[1] - 0.011, mo[1] + 0.017)) & (x < 0.030) & (x > 0.0012) & (p[:, 2] > mo[2] - 0.030)).astype(float)
        go = lambda p, t, root: np.stack([np.sign(root[:, 0]) * (1.0 - 0.35 * t), -droop * (0.35 + t) + curl * np.maximum(0, t - 0.45) * 5, 0.55 - 1.2 * t], 1)  # noqa: E731
        return self.add(Hair('moustache', self.m, where, count, length, go, colours, width=width, steps=6, lift=0.35, stiff=0.7, weight=0.1, off=0.004, layers=2, wave=0.0006, seed=seed, **k))

    def eaves(self, colours, length=0.022, count=90, width=0.0045, seed=14):
        """An old man's brows: they stand out from the bone over his eyes, and hang."""
        e = self.k['eye']

        def where(p):
            x = np.abs(p[:, 0]) - e[0]
            y = e[1] + 0.0215 + 0.004 * (1 - (x / 0.02) ** 2) - 0.10 * np.maximum(0, x - 0.006)
            return ((np.abs(p[:, 1] - y) < 0.0034) & (x > -0.0185) & (x < 0.022) & (p[:, 2] > e[2] - 0.02)).astype(float)
        go = lambda p, t, root: np.stack([np.sign(root[:, 0]) * (0.55 + 22 * (np.abs(root[:, 0]) - e[0] + 0.018)), 0.25 - 2.2 * t, 0.55 - 0.5 * t], 1)  # noqa: E731
        return self.add(Hair('eaves', self.m, where, count, length, go, colours, width=width, steps=4, lift=0.5, stiff=0.6, weight=0.35, off=0.0025, layers=2, seed=seed))

    def clear(self, gap):
        """Moves hair out of whatever cloth is already on."""
        falls = self.falls[:]

        def f(p):
            for w in falls:
                d, n, _ = w.cloud.near(p, w.hem)
                near = (np.linalg.norm(p - w.cloud.v[w.cloud.tree.query(p)[1]], axis=1) < 0.05) & (d < gap)
                p = p + n * np.where(near, gap - d, 0)[:, None]
            return p
        return f

    def brim(self, name, colour, at, crown, brim, height, tilt=(0, 0, 0), droop=0.10, curl=0.0, pinch=0.0, band_=None, tris=1700, rough=0.0, thick=0.006, flat=1.0):
        """A hat: its band at `at`, crown (rx, rz) and `height`, `brim` metres of brim that falls by `droop` and lifts at the sides by `curl`."""
        s = Worn(self.m, name, 0.0045, tris, edge=0.0025)
        R, c = rot(*tilt), V(at)
        rx, rz = crown
        weave = lambda p: rough * noise(p * [1, 2.2, 1], 0.012, 8) + rough * 0.8 * np.sin(np.hypot(p[:, 0], p[:, 2]) * 900)  # noqa: E731

        def local(p):
            return (p - c) @ R

        def sheet(p):
            q = local(p)
            rad = np.hypot(q[:, 0] / rx, q[:, 2] / rz) - 1
            out = np.maximum(rad, 0) * (rx + rz) / 2
            a = np.arctan2(q[:, 0], q[:, 2])
            u = np.clip(out / brim, 0, 1.2)
            y = -droop * brim * u ** 1.6 + curl * brim * u ** 2 * np.sin(a) ** 2 + 0.05 * brim * u * noise(np.stack([np.sin(a), np.cos(a), 0 * a], 1), 0.6, 4)
            return np.maximum.reduce([np.abs(q[:, 1] - y) - thick - weave(q), out - brim * (1 + 0.03 * noise(np.stack([np.sin(a), np.cos(a), 0 * a], 1), 0.35, 9)), -rad - 0.35]) * 0.75
        s.add(Prim(sheet, c, max(crown) + brim + 0.04), colour, 'head', 0)

        def top(p):
            q = local(p)
            h = np.clip(q[:, 1] / height, 0, 1)
            w = (1 - 0.16 * h * flat) * np.sqrt(np.maximum(1 - np.maximum(0, h - 0.62) ** 2 * 4.2, 0.02))
            dent = pinch * smooth(0.5, 1.0, h) * np.exp(-(q[:, 0] / 0.030) ** 2)
            return np.maximum((np.hypot(q[:, 0] / rx, q[:, 2] / rz) - w) * min(rx, rz) * 0.8 - weave(q), np.maximum(q[:, 1] - height + dent, -q[:, 1] - 0.012) * 0.8)
        s.add(Prim(top, c + R @ V(0, height / 2, 0), max(crown) + height), colour, 'head', 0.010)
        if band_:
            s.add(Prim(lambda p: np.maximum(top(p) - 0.0035, np.abs(local(p)[:, 1] - 0.017) - 0.012), c, max(crown) + 0.05), band_, 'head', 0.001)
        return self.add(s)

    def hood(self, colour, tris=1900, wide=1.0, deep=0.0, follow=40, apart=0.0):
        """A hood, up, with its cape on the shoulders. deep: how far forward its edge stands over the face. apart: how wide it hangs open under the chin."""
        m, mid, skull = self.m, self.k['mid'], self.m.plain(40)
        fold = lambda p: 0.007 * noise(p * [1, 2.2, 1], 0.055, 3) + 0.0025 * noise(p, 0.018, 4)  # noqa: E731

        def cloth(p):
            """The skull let out: high behind the crown, deep at the back of the neck, spreading onto the shoulders, drawn forward at the brow."""
            y, z = p[:, 1] - mid[1], p[:, 2] - m.ahead
            out = 0.030 * wide + 0.030 * smooth(0.02, -0.09, z) * smooth(-0.16, 0.02, y) + 0.020 * smooth(-0.06, -0.16, y)
            q = p - np.stack([0 * y, 0 * y, deep * smooth(0.02, 0.12, z)], 1)
            return skull(q) - out - fold(p)
        face_ = ell(mid + V(0, -0.030, 0.105 + deep), (0.078, 0.132, 0.125))
        low = self.neck - 0.055
        s = Worn(m, 'hood', 0.0050, tris, edge=0.003, follow=follow)
        s.add(Prim(lambda p: np.maximum.reduce([np.abs(cloth(p)) - 0.0056, -face_(p), low + 0.055 * np.clip((p[:, 2] - m.ahead) / 0.1, -1.4, 1) + 0.9 * np.maximum(0, np.abs(p[:, 0]) - 0.075) - p[:, 1]]), V(0, mid[1] - 0.02, m.ahead + 0.04), 0.32), colour, 'skin', 0)
        s.add(Prim(lambda p: np.maximum.reduce([np.abs(cloth(p)) - 0.0080, np.abs(face_(p) - 0.004) - 0.007, low + 0.03 - p[:, 1]]), V(0, mid[1], m.ahead + 0.06), 0.28), colour, 'skin', 0.004)
        s.cut(ell(mid + V(0, -0.030, 0.095 + deep), (0.066, 0.118, 0.115)), 0.002)
        s.cut(ell(mid + V(0, -0.075, 0.070 + deep), (0.052, 0.080, 0.080)), 0.002)
        if apart:
            s.cut(box(mid + V(0, -0.21, 0.16), (apart, 0.15, 0.15), 0.02), 0.004)
        return self.add(s)

    def tool(self, name, side='R', **k):
        """An empty shell for what a hand holds, with the way its shaft lies: (shell, grip, shaft, edge)."""
        f = self.r.fists[side]
        return Worn(self.m, name, 0.0045, 900, **({'edge': 0.0015} | k)), self.r.at('grip_' + side), V(f['shaft']), V(f['edge'])

    def trim(self, shell, at, half, ground, thread, motif='diamond', where=None, radius=0.25, round_=((0, 0, 0), (0, 1, 0)), repeat=0.032):
        """A woven band along a garment's edge, `at` metres in from it: its ground, a line at either side and a row of figures between.
        where(p): which of its edges. round_: the line the edge goes round (a point, a direction), about `radius` metres off."""
        fall, o, ax = shell.fall, V(round_[0]), V(round_[1]) / np.linalg.norm(round_[1])
        x = np.cross(ax, (0, 0, 1) if abs(ax[2]) < 0.8 else (0, 1, 0))
        x /= np.linalg.norm(x)
        z, n = np.cross(ax, x), max(6, round(2 * np.pi * radius / repeat))

        def off(p):
            d = fall.cloud.near(p, fall.hem)[2] - at
            return np.where(where(p), d, 1.0) if where else d

        def figures(p):
            v, q = off(p), p - o
            w = ((np.arctan2(q @ x, q @ z) * n / (2 * np.pi)) % 1.0 - 0.5) * repeat
            i = half * 0.62
            d = {'diamond': np.abs(w) * 0.72 + np.abs(v) - i * 0.86, 'wave': np.abs(v - i * 0.6 * np.sin(2 * np.pi * w / repeat)) - 0.0026,
                 'leaf': np.hypot(w * 0.9, (v - 0.25 * w) * 2.2) - i}[motif]
            return np.maximum(np.minimum(d, np.abs(np.abs(v) - half * 0.86) - 0.0014), np.abs(v) - half)
        lo, hi = fall.v.min(0), fall.v.max(0)
        mid, far = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2 + 0.05
        shell.paint(Prim(lambda p: np.abs(off(p)) - half, mid, far), ground, 0.0016, 0.96)
        shell.paint(Prim(figures, mid, far), thread, 0.0016, 0.94)
        return shell

    def lived_in(self, dirt='#5B4632'):
        """What a day outdoors leaves on cloth: earth climbing from the hem, knees and elbows, the faded top of every shoulder."""
        A, m = self.A, self.m
        spots = [V(sg * A[b][0], A[b][1], A[b][2] + dz) for b, dz in (('shin_L', 0.05), ('fore_L', -0.03)) for sg in (1, -1)]
        for s in self.sh:
            if not isinstance(s, Cloth):
                continue
            low = lambda p: p[:, 1] - 0.10 - 0.20 * np.clip(noise(p, 0.10, 31) + 0.5 * noise(p, 0.028, 32), -0.3, 1.2)  # noqa: E731
            s.paint(Prim(low, (0, 0.1, 0), 0.9), dirt, 0.16, 0.42)
            for q in spots:
                s.paint(Prim(lambda p, q=q: np.linalg.norm(p - q, axis=1) - 0.045 - 0.030 * noise(p, 0.03, 33), q, 0.12), dirt, 0.05, 0.22)
        return self

    def done(self, scale=1.0, **extras):
        # The game holds a neighbour half a metre over the ground, and one met on the road as it holds a monster.
        return Character(self.name, self.r, self.sh, [], scale=scale, lift=-0.5 if self.name.startswith('hub') else -0.6, extras={'fists': self.r.fists, **extras})


LOOK = {'COAT_SHARE': 0.42, 'COAT_OPEN': 0.42, 'COAT_ROUGH': 0.84, 'STRANDS': {'hairs': 60, 'wide': (0.010, 0.020), 'spread': 0.86, 'blunt': 0.6, 'tiles': 'ffll'}, 'FAR_KEEPS': ('-',), 'FAR_EVERY': 8, 'FINE': {'*': 0.6, 'head': 0.8}, 'FACE_SHARE': 2.8, 'CHARTS': (9.0, 0.6, 0.5)}
