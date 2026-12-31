"""The Coil line: a snail whose shell is a coil it wound for itself out of copper cable, at three ages. A baby under a bun of
three turns; a youth with a spinning cone; a giant with a tower of coils that ends in a ring of lightning.

The body is one soft foot hung on a row of joints that each slide by themselves (seg0 at the tail to seg4 under the neck), so
it ripples along the ground as a snail does. The coil is a joint of its own, turned about its leaning axis."""
from types import SimpleNamespace as NS

import numpy as np

import matter
from build import Character
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, wave
from matter import cells
from sdf import Prim, Shell, V, ball, bezier, cone, curve, ell, noise, plane, torus

BODY, SIDE, PALE, FRILL, SPOT, FOLD = '#4A68E6', '#6FA8FF', '#FFF3E6', '#B79CFF', '#8CC4FF', '#EBC9C4'
BLUSH, MOUTH = '#FF9C8A', '#5A2340'
COPPER, COPPER2, BRASS, GROOVE = '#FF9C63', '#FFC49A', '#FFD873', '#A8502A'
BOLT, HOT = '#35D9FF', '#D9FAFF'
SCLERA, IRIS, IRIS2, PUPIL, GLINT = '#1B2250', '#FF9A2E', '#C2410F', '#10132A', '#FFFFFF'
MATTER = {BODY: 'slug', SIDE: 'slug', PALE: 'slug', FRILL: 'slug', SPOT: 'slug', FOLD: 'slug', BLUSH: 'slug', MOUTH: 'flesh', COPPER: 'copper', COPPER2: 'copper', BRASS: 'copper', GROOVE: 'copper', '*': 'smooth'}

# Clean metal, new from the drawing plate: matter.py's own is an old bronze, greened and pitted.
matter.TABLE['copper'] = (lambda S: S.k * (.0012 * noise(S.p, .050 * S.k, 3) + .0004 * noise(S.p, .011 * S.k, 4)), .002, (.22, .38), .70, .10, (.72, .46, .36))

LOOK = (.22, .02, 1)
SEGS = ('seg0', 'seg1', 'seg2', 'seg3', 'seg4')


def turn(axis, deg):
    """The rotation by deg about any axis."""
    x, y, z = V(axis) / np.linalg.norm(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    a = np.radians(deg)
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


class Soft(Shell):
    """Clay whose hold on the skeleton is read off a line through it: `line` is ((x, y, z), bone) from one end to the other."""

    def __init__(self, name, line, reach=.05, **k):
        super().__init__(name, **k)
        self.pts, self.names = np.array([V(p) for p, _ in line]), [b for _, b in line]
        self.reach = reach

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        m = 10 * (len(self.pts) - 1) + 1
        u = np.linspace(0, len(self.pts) - 1, m)
        i = np.minimum(u.astype(int), len(self.pts) - 2)
        f = (u - i)[:, None]
        q = self.pts[i] * (1 - f) + self.pts[i + 1] * f
        hat = np.zeros((m, len(bones)))
        for j in range(m):
            hat[j, bones.index(self.names[i[j]])] += 1 - f[j, 0]
            hat[j, bones.index(self.names[i[j] + 1])] += f[j, 0]
        d = np.linalg.norm(p[:, None] - q[None], axis=2)
        w = np.exp(-(d - d.min(1, keepdims=True)) / self.reach)
        W = w @ hat
        return c, W / W.sum(1, keepdims=True)


class Helix:
    """A cable wound on a cone: `turns` turns up the axis from c, its circle shrinking from R[0] to R[1], its own thickness
    from r[0] to r[1]. bend > 1 rounds the cone into a dome."""

    def __init__(self, c, axis, R, r, height, turns, bend=1.0, phase=90.0, climb=1.0):
        y = V(axis) / np.linalg.norm(axis)
        x = np.cross(y, [0, 0, 1.0])
        x /= np.linalg.norm(x)
        self.c, self.F = V(c), np.stack([x, y, np.cross(x, y)], 1)
        self.R, self.r, self.h, self.turns, self.bend, self.phase, self.climb = R, r, height, turns, bend, np.radians(phase), climb

    def ring(self, t):
        return self.R[0] + (self.R[1] - self.R[0]) * t ** self.bend

    def up(self, t):
        return self.h * t ** self.climb

    def thick(self, t):
        return (self.r[0] + (self.r[1] - self.r[0]) * t) * np.clip(t * self.turns / .30, .1, 1) ** .5    # its end tucks in

    def at(self, t, out=0.0):
        """A point of the cable's heart (or `out` metres outside it) at t, 0 to 1."""
        a = 2 * np.pi * self.turns * t + self.phase
        R = self.ring(t) + out
        return self.c + self.F @ V(R * np.cos(a), self.up(t), R * np.sin(a))

    def coords(self, p):
        """(distance to the cable's skin, t along it, the way round the cable in radians)"""
        q = (p - self.c) @ self.F
        a = (np.arctan2(q[:, 2], q[:, 0]) - self.phase) % (2 * np.pi)
        best, bt, bs = np.full(len(p), 1e3), np.zeros(len(p)), np.zeros(len(p))
        rad = np.hypot(q[:, 0], q[:, 2])
        for n in range(int(np.ceil(self.turns)) + 1):
            t = np.clip((a + 2 * np.pi * n) / (2 * np.pi * self.turns), 0, 1)
            th = 2 * np.pi * self.turns * t + self.phase
            R, y = self.ring(t), self.up(t)
            e = q - np.stack([R * np.cos(th), y, R * np.sin(th)], 1)
            d = np.linalg.norm(e, axis=1) - self.thick(t)
            w = d < best
            best, bt, bs = np.where(w, d, best), np.where(w, t, bt), np.where(w, np.arctan2(q[:, 1] - y, rad - R), bs)
        return best, bt, bs

    def prim(self):
        return Prim(lambda p: self.coords(p)[0], self.c + self.F[:, 1] * self.h / 2, np.hypot(max(self.R) + max(self.r), self.h / 2 + max(self.r)))


class Wound(Shell):
    """The coil's own shell: the cable is itself wrapped in wire, `wires` a turn, which shows in the baked relief only."""
    helix, wires, deep = None, 60, .003

    def wrap(self, p):
        _, t, s = self.helix.coords(p)
        a = 2 * np.pi * self.helix.turns * t * self.wires + 2 * s
        return self.deep * np.abs(np.sin(a / 2)) ** .7

    def normal(self, p, h=None):
        n, g = super().normal(p, h)
        if h is None or h == self.voxel * .6 or self.helix is None:  # the mesh's own questions: the smooth cable
            return n, g
        near = np.abs(self.helix.coords(p)[0]) < .3 * max(self.helix.r)
        e = max(h * .6, 1e-4)
        at = p[near]
        s = np.stack([(self.wrap(at + e * d) - self.wrap(at - e * d)) / (2 * e) for d in np.eye(3)], 1)
        m = n[near] - np.clip(s, -.9, .9)
        n[near] = m / np.linalg.norm(m, axis=1, keepdims=True)
        return n, g

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        if self.helix is not None:
            d, _, _ = self.helix.coords(p)
            k = (np.abs(d) < .2 * max(self.helix.r)) * (1 - self.wrap(p) / self.deep) ** 2
            c = c * (1 - .45 * k[:, None] * [.7, 1, 1])
        return c, W


def eyes(out, c, size, look, head='head', iris=IRIS, deep=IRIS2, k=1.0, lid=BODY, pupil=.52):
    """A pair of big wet eyes at c (the left one) with a ring of colour, two glints, and lids that wait inside the head behind
    them. Returns the hinge, where the caller stands joints lid_L and lid_R (see `eyelids`). look: which way they face."""
    c, size, look = V(c), V(size), V(look) / np.linalg.norm(look)
    s = size.max()
    e = Shell('eyes', s * .045, 900, 'face', ao=0, edge=s * .01)
    e.add(ell(c, size), SCLERA, head, 0, sym=True)
    f = c + size * look
    e.paint(ell(f, size * V(.80, .80, .62)), iris, s * .10, sym=True)
    e.paint(ell(f + size * V(0, .34, 0), size * V(.74, .56, .62)), deep, s * .34, .8, sym=True)
    e.paint(ell(f, size * V(pupil, pupil * 1.08, .66)), PUPIL, s * .06, sym=True)
    for x in (1, -1):      # both eyes catch the same light
        q = c * V(x, 1, 1) + size * look * V(x, 1, 1)
        e.paint(ball(q + size * V(-.26, .36, -.06), s * .27 * k), GLINT, s * .03)
        e.paint(ball(q + size * V(.28, -.34, -.04), s * .13 * k), GLINT, s * .03)
    l = Shell('lids', s * .05, 620, soft=.001, ao=0, light=0, edge=s * .02)
    # A lid turns on a hinge behind the eye, so it is what the eye sweeps out as it goes round that hinge, and a hair more.
    h = size[1] * .50
    rng = np.random.default_rng(1)
    for side, x in (('_L', 1), ('_R', -1)):
        n = look * V(x, 1, 1)
        q = c * V(x, 1, 1) - n * h
        a = np.cross([0, 1.0, 0], n)
        a /= np.linalg.norm(a)
        P = rng.normal(size=(20000, 3))
        P = P / np.linalg.norm(P, axis=1, keepdims=True) * size + n * h
        P = P[P @ n > h - .35 * size[2]]
        u = P @ a
        at = np.linspace(u.min(), u.max(), 25)
        far = np.linalg.norm(P - u[:, None] * a, axis=1)
        wide = np.array([far[np.abs(u - v) < (at[1] - at[0])].max() for v in at])

        def lid_(p, q=q, n=n, a=a, at=at, wide=wide):
            d = p - q
            v = d @ a
            e_ = np.linalg.norm(d - v[:, None] * a, axis=1) - np.interp(v, at, wide) - s * .065
            return np.maximum(np.maximum(e_ * .6, np.maximum(v - at[-1], at[0] - v) - s * .03), d @ n + .04 * h)
        l.add(Prim(lid_, q, s * 1.8), lid, 'lid' + side, 0)
        l.paint(plane(q - n * (.04 * h + s * .11), -n), SCLERA, s * .05)      # the lashes
    out += [e, l]
    return c - look * size[1] * .50


def eyelids(p, look, shut=0.0, smile=0.0, down=128, up=122):
    """Shut the eyes from above, or from below, as a laugh does, 0 to 1. down, up: how far round that takes the lid."""
    a = down * shut if shut > smile else -up * smile
    for side, x in (('_L', 1), ('_R', -1)):
        p.R[p.rig.i('lid' + side)] = turn(np.cross([0, 1.0, 0], V(look) * V(x, 1, 1)), a)
    return p


def bolt(shell, a, b, width, bone, seed=1, n=5, wild=.16, tines=0):
    """A jagged stroke of light from a to b."""
    rng = np.random.default_rng(seed)
    a, b = V(a), V(b)
    L = np.linalg.norm(b - a)
    side = np.cross(b - a, V(.3, .2, .9))
    side /= np.linalg.norm(side)
    other = np.cross(b - a, side) / L
    P = [a + (b - a) * i / n + ((-1) ** i * side * rng.uniform(.6, 1.2) + other * rng.uniform(-.8, .8)) * wild * L * (0 if i in (0, n) else 1) for i in range(n + 1)]
    for i, (p, q) in enumerate(zip(P, P[1:])):
        w = lambda j: width * (1 - .85 * j / n)  # noqa: E731
        shell.add(cone(p, q, w(i), w(i + 1)), BOLT, bone, width * .3)
        shell.paint(cone(p, q, w(i) * .75, w(i + 1) * .75), HOT, width * .7)
    for i in range(tines):
        p = P[1 + i]
        q = p + ((-1) ** (i + 1) * side * .22 + other * rng.uniform(-.15, .15) + (b - a) / L * .16) * L
        shell.add(cone(p, q, width * .55, width * .1), BOLT, bone, width * .3)
    return P


AGES = {
    # foot: (z, height of its back, half width) from the tail's tip; head, how big it is; coil: Helix; tilt: its axis.
    1: NS(name='coilet', size=.62, foot=[(-.50, .055, .022), (-.40, .085, .085), (-.24, .13, .155), (-.02, .16, .185), (.18, .16, .165), (.32, .13, .115)], segs=(-.42, -.22, -.02, .16, .29),
          neck=[(0, .11, .22), (0, .24, .27)], nr=(.15, .135), head=(0, .355, .285), H=.170, eye=(.36, .42, .24), eyeat=(.47, .02, .72),
          coil=dict(c=(0, .215, -.125), axis=(.16, 1, -.42), R=(.215, .035), r=(.080, .044), height=.325, turns=3.1, bend=1.35, climb=.92), wires=34,
          feel=[(.40, .80, .05), (.62, 1.45, .02), (.86, 1.95, .22)], fr=(.085, .052), bulb=.165, spots=3, bolt=.34, frill=.045, mps=(1.0, 3.0)),
    2: NS(name='spindyn', size=.9, foot=[(-.80, .06, .02), (-.64, .095, .085), (-.40, .15, .17), (-.08, .19, .215), (.22, .19, .19), (.46, .15, .125)], segs=(-.70, -.40, -.08, .22, .42),
          neck=[(0, .12, .33), (0, .34, .47), (0, .58, .41)], nr=(.165, .128, .112), head=(0, .75, .48), H=.182, eye=(.32, .39, .23), eyeat=(.49, .05, .74),
          coil=dict(c=(0, .24, -.20), axis=(.10, 1, -.40), R=(.265, .030), r=(.082, .036), height=.86, turns=6.1, bend=1.12, climb=.90), wires=42,
          feel=[(.36, .80, -.05), (.66, 1.75, -.30), (1.15, 2.55, -.10)], fr=(.085, .045), bulb=.165, spots=5, bolt=.70, frill=.055, mps=(1.2, 3.8)),
    3: NS(name='dynamollusk', size=1.5, foot=[(-.86, .10, .03), (-.68, .17, .15), (-.40, .27, .31), (-.04, .34, .39), (.30, .33, .35), (.56, .26, .24)], segs=(-.74, -.40, -.05, .28, .50),
          neck=[(0, .24, .40), (0, .62, .62), (0, 1.00, .50)], nr=(.30, .205, .165), head=(0, 1.26, .62), H=.255, eye=(.25, .31, .19), eyeat=(.53, .08, .76),
          coil=dict(c=(0, .46, -.22), axis=(.05, 1, -.20), R=(.44, .100), r=(.125, .050), height=1.34, turns=8.1, bend=.62, climb=.86), wires=56,
          feel=[(.38, .74, -.10), (.70, 1.60, -.50), (1.25, 2.35, -.72), (2.00, 2.70, -.35)], fr=(.095, .048), bulb=.17, spots=7, bolt=1.0, frill=.085, mps=(1.3, 3.6)),
}


def snail(age):
    g = AGES[age]
    Z, TOP, WIDE = (np.array([f[i] for f in g.foot]) for i in range(3))
    top = lambda q: np.interp(q, Z, TOP)  # noqa: E731
    C, H, k = V(g.head), g.H, g.size
    r, sh = Rig(), []
    r.joint('root', None, (0, 0, 0))
    for n, q in zip(SEGS, g.segs):
        r.joint(n, 'root', (0, top(q) * .4, q))
    r.joint('neck', 'seg4', g.neck[0])
    if len(g.neck) > 2:
        r.joint('neck1', 'neck', g.neck[1])
    last = r.names[-1]
    r.joint('head', last, V(g.neck[-1]) * .7 + C * .3)
    m = lambda x, y, zz: C + H * V(x, y, zz)  # noqa: E731
    ex = m(*g.eyeat)
    r.joint('lid_L', 'head', ex, sym=True)
    fp = [m(*q) for q in g.feel]
    r.chain('feel', 'head', fp[:-1], spring=(.35, .30, .4), sym=True)
    hx = Helix(**g.coil)
    ax, base = hx.F[:, 1], hx.c
    r.joint('shell', 'seg2', base).joint('coil', 'shell', base).joint('bolt', 'coil', base + ax * hx.h * .1)

    # --- The foot, the neck and the head: one skin.
    line = [((0, .06, q), n) for n, q in zip(SEGS, g.segs)] + [(V(g.neck[0]) + V(0, .05, .02), 'neck')]
    if len(g.neck) > 2:
        line.append((g.neck[1], 'neck1'))
    line.append((V(g.neck[-1]) * .5 + C * .5, 'head'))
    line.append((C + V(0, H * .5, 0), 'head'))
    s = Soft('body', line, reach=.05 * k, voxel=.0115 * k ** .7, tris=3000, soft=.03, edge=.012 * k, ao=.75)
    for (z0, t0, _), (z1, t1, w1) in zip(g.foot, g.foot[1:]):
        s.add(cone((0, t0 * .45, z0), (0, t1 * .45, z1), t0 * .55, t1 * .55), BODY, 'seg2', .05 * k)
        s.add(ell((0, t1 * .42, z1), (w1 * .86, t1 * .56, (z1 - z0) * .9)), BODY, 'seg2', .06 * k)
    # The skirt: a thin hem all round that ruffles.
    n_r = 4.5 + .5 * age

    def hem(p):
        zz = np.clip(p[:, 2], Z[0], Z[-1])
        w = np.interp(zz, Z, WIDE) + g.frill * np.clip((zz - Z[0]) / (.25 * k), 0, 1)
        phase = 2 * np.pi * n_r * (zz - Z[0]) / (Z[-1] - Z[0]) + np.where(p[:, 0] > 0, 0, 1.3)
        end = np.clip((Z[-1] + .06 * k - p[:, 2]) / (.13 * k), 0, 1)
        w = w * (1 + .03 * np.sin(phase)) * np.sqrt(1 - (1 - end) ** 2 + 1e-4)
        th = .017 * k
        out = np.clip(np.abs(p[:, 0]) / np.maximum(w, .01), 0, 1.1)
        yc = .018 * k + (.012 + .017 * np.sin(phase)) * k * out ** 4
        past = np.maximum(np.maximum(p[:, 2] - Z[-1] - .05 * k, Z[0] - p[:, 2]), 0)
        return (np.sqrt(np.maximum(np.abs(p[:, 0]) - w + th, 0) ** 2 + (p[:, 1] - yc) ** 2 + past ** 2) - th) * .7
    s.add(Prim(hem, (0, .03, (Z[0] + Z[-1]) / 2), (Z[-1] - Z[0]) / 2 + .12 * k), FRILL, 'seg2', .05 * k)
    P = [V(q) for q in g.neck] + [C + V(0, -.25 * H, -.1 * H)]
    R = [*g.nr, H * .72]
    for i in range(len(P) - 1):
        s.add(cone(P[i], P[i + 1], R[i], R[i + 1]), BODY, 'neck', .06 * k)
    s.add(ell(C, H * V(1.04, .95, 1.0)), BODY, 'head', H * .3)
    s.add(ell(m(0, .38, .12), H * V(.80, .62, .80)), BODY, 'head', H * .3)
    s.add(ell(m(.50, -.34, .38), H * V(.50, .44, .52)), BODY, 'head', H * .25, sym=True)   # cheeks
    s.add(ell(m(0, -.34, .60), H * V(.56, .40, .52)), PALE, 'head', H * .30)               # the muzzle
    if age > 1:
        s.add(cone(m(.26, .44, .80), m(.82, .40, .46), H * .13, H * .10), BODY, 'head', H * .14, sym=True)
    s.cut(ell(ex + H * V(.01, 0, .05), H * V(g.eye[0] * 1.04, g.eye[1] * 1.03, .22)), H * .06, sym=True)
    for (a, b), (q0, q1) in zip(zip(fp, fp[1:]), ((g.fr[0] * 1.5, g.fr[0]),)):
        s.add(cone(a - (b - a) * .25, a + (b - a) * .35, H * q0, H * q1), BODY, 'head', H * .22, sym=True)
    s.keep(plane((0, .002, 0), (0, -1, 0)), .006)
    # Paint: a pale sole and throat, a light flank, a bib, blush.
    s.paint(Prim(lambda p: (p[:, 1] - .62 * top(p[:, 2])) / 1.0, (0, 0, 0), 9), SIDE, .10 * k, .85)
    q = [V(q_) + V(0, 0, R[i] * 1.0) for i, q_ in enumerate(P[:-1])] + [m(0, -.62, .55)]
    s.paint(ell((0, .10 * k, Z[-1] + .06 * k), (WIDE[-1] * .78, .15 * k, .20 * k)), PALE, .05 * k)
    for a, b, w in zip(q, q[1:], R):
        s.paint(cone(a, b, w * .72, H * .50), PALE, .05 * k)
    if age > 1:      # soft folds across the bib
        bib = [cone(a, b, w * .62, H * .42) for a, b, w in zip(q, q[1:], R)]
        s.paint(Prim(lambda p: np.maximum(np.min([b_(p) for b_ in bib], 0), .012 * k * (.30 - np.maximum(0, np.sin(p[:, 1] * 2 * np.pi / (.095 * k))) ** 6)), (0, 0, 0), 9), FOLD, .012 * k, .8)
    s.paint(ell(m(0, -.42, .80), H * V(.80, .44, .60)), PALE, H * .14)
    s.paint(Prim(lambda p: p[:, 1] - .052 * k - .01 * k * np.sin(p[:, 2] * 40 / k), (0, 0, 0), 9), FRILL, .02 * k)
    s.paint(ell(m(.76, -.30, .72), H * V(.20, .13, .30)), BLUSH, H * .16, .85, sym=True)
    # A smile, its corners turned up.
    def on(x, y):
        """The skin of the face at x, y (in heads), met from in front."""
        q = C + H * np.stack([np.full(400, x), np.full(400, y), np.linspace(1.9, .2, 400)], 1)
        return q[int(np.argmax(s.field(q) < 0))]
    grin = [on(x, -.47 + .13 * (abs(x) / .30) ** 2.4) for x in np.linspace(-.30, .30, 9)]
    s.cut(curve(grin, (H * .020, H * .042, H * .048, H * .042, H * .020), 16), H * .02, MOUTH)
    # Freckles down the back, from the brow to the tail.
    def freckle(p):
        a, _ = cells(p, .10 * k, 5)
        up = np.where(p[:, 2] > C[2] - H * 1.2, (p[:, 1] - C[1]) / H - .30, (p[:, 1] - .62 * top(p[:, 2])) / (.10 * k))
        return a + .12 - .54 * np.clip(up + .2, 0, 1)
    s.paint(Prim(freckle, (0, 0, 0), 9), SPOT, .10, .9)
    sh.append(s)

    # --- A mane of soft fingers with a light in each tip, from the cheeks down the nape: buds on the baby.
    mane, tips = Shell('mane', .0062 * k ** .7, 1300, soft=.02 * k, edge=.03 * k, ao=.8), []

    def finger(a, d, L, w, up=.55):
        d = V(d) / np.linalg.norm(d)
        n, _ = s.normal(V(a)[None])
        a = V(a) - n[0] * w * .4
        e = a + d * L * .62
        z_ = e + (d + V(0, up * 1.6, 0)) / np.linalg.norm(d + V(0, up * 1.6, 0)) * L * .45
        W = s.attributes(a[None], r.names)[1][0]       # held as the skin it grows from is
        bone = {n: v for n, v in zip(r.names, W / W.sum()) if v > .02}
        mane.add(curve([a, a + d * L * .33, e, z_], (w, w * 1.10, w * .92, w * .62), 7), FRILL, bone, 0)
        tips.append((z_, w * .66, bone))

    def skin(c, d):
        c, d = V(c), V(d) / np.linalg.norm(d)
        q = c + d * np.linspace(0, .6 * k, 400)[:, None]
        return q[int(np.argmax(s.field(q) > 0))]
    for x in (1, -1):
        for y, zz, L in ((.10, -.42, .62), (-.24, -.30, .52), (-.52, -.16, .40))[:1 + age]:
            d = V(x * 1.0, y * .9 + .10, zz - .15)
            finger(skin(C, d), V(x * .8, y * 1.1 + .15, -.75), H * L * (.55, 1.15, 1.75)[age - 1], H * (.115, .120, .135)[age - 1])
    if age > 1:
        N, rows = np.array([*P[1:-1], C]), (5, 6)[age - 2]
        for i in range(rows):
            u = i / (rows - 1) * (len(N) - 1) * .98
            j = min(int(u), len(N) - 2)
            c = N[j] + (N[j + 1] - N[j]) * (u - j)
            L = k * (.125, .185)[age - 2] * (1.25 - .55 * abs(i / (rows - 1) - .55) * 2)
            for x in ((.38, -.38) if age == 2 else (.30, -.30, .95, -.95)):
                d = V(x, .0, -1)
                finger(skin(c, d + V(0, .25 * (i == rows - 1), 0)), V(x * .8, .10 + .25 * i / rows, -1), L * (1 if abs(x) < .5 else .85), k * (.0205, .0235)[age - 2])
    sh.append(mane)

    # --- Feelers, each with a brass collar and a bulb of light.
    f = Shell('feelers', .0065 * k ** .6, 700, soft=.03 * k, edge=.006)
    F = bezier(fp, 8 if len(fp) > 3 else 6)
    n_ = len(F) - 1
    for i in range(n_):
        u = i / n_
        j = min(int(u * (len(fp) - 1) + .001), len(fp) - 2)
        w = lambda v: H * (g.fr[0] + (g.fr[1] - g.fr[0]) * v)  # noqa: E731
        f.add(cone(F[i], F[i + 1], w(u), w((i + 1) / n_)), BODY if u < .62 else SIDE, f'feel{j}_L', .004, sym=True)
    sh.append(f)
    tip, d = F[-1], F[-1] - F[-2]
    d /= np.linalg.norm(d)
    lastj = f'feel{len(fp) - 2}_L'
    c = Shell('collars', .0045 * k ** .6, 400, soft=.01, edge=.004)
    c.add(torus(tip - d * H * .01, H * .075, H * .042, d), BRASS, lastj, 0, sym=True)
    if age > 1:
        for u in ((.30, .38), (.24, .30, .36, .46, .51))[age - 2]:
            i = u * n_
            a = F[int(i)] + (F[int(i) + 1] - F[int(i)]) * (i % 1)
            dd = F[int(i) + 1] - F[int(i)]
            j = min(int(u * (len(fp) - 1)), len(fp) - 2)
            c.add(torus(a, H * (g.fr[0] * (1 - u) + g.fr[1] * u) * 1.05, H * .034, dd), COPPER, f'feel{j}_L', 0, sym=True)
    sh.append(c)
    glow = Shell('bulbs', .0058 * k ** .7, 420 + 16 * len(tips), 'glow', ao=0)
    q = tip + d * H * g.bulb * .9
    glow.add(ball(q, H * g.bulb), BOLT, lastj, 0, sym=True)
    glow.paint(ball(q + H * V(.0, .05, .08), H * g.bulb * .78), HOT, H * .10, sym=True)
    for a, w, b_ in tips:
        glow.add(ball(a, w * 1.12), BOLT, b_, 0)
    # Lights along each flank.
    zz = np.linspace(g.segs[0] * .80, g.segs[3] * 1.1, g.spots)
    for i, q in enumerate(zz):
        y = top(q) * .62
        x = np.linspace(.6, 0, 300)
        pts = np.stack([x, np.full(300, y), np.full(300, q)], 1)
        a = pts[int(np.argmax(s.field(pts) < 0))]
        n, _ = s.normal(a[None])
        w = (.023 + .007 * np.sin(np.pi * (i + .5) / g.spots)) * k
        glow.add(ell(a - n[0] * w * .15, (w * .62, w, w * 1.25), np.eye(3)), BOLT, SEGS[int(np.argmin(np.abs(np.array(g.segs) - q)))], 0, sym=True)
    sh.append(glow)
    hinge = eyes(sh, ex, H * V(*g.eye), LOOK)
    for side, x in (('_L', 1), ('_R', -1)):
        r.pos[r.i('lid' + side)] = hinge * V(x, 1, 1)

    # --- The coil, wound on a glowing heart.
    w = Wound('coil', .0105 * k ** .75, 3000, soft=.004, edge=.012 * k, ao=.8)
    w.helix, w.wires, w.deep = hx, g.wires, .0042 * k ** .8
    w.add(hx.prim(), COPPER, 'coil', 0)
    core = hx.ring(1.0)
    w.add(cone(base + ax * hx.up(.12), base + ax * hx.up(.97), hx.ring(.12) * .86, max(core * .9, .01)), GROOVE, 'coil', 0)
    tipc = base + ax * (hx.h + hx.r[1] * (.55 if age < 3 else .2))
    if age < 3:
        w.add(ell(tipc, V(1, 1, 1) * hx.r[1] * (1.15 if age == 1 else 1.25)), BRASS, 'coil', .01)
    w.paint(Prim(lambda p: .45 - hx.coords(p)[1], base, 9), COPPER2, .5, .55)
    sh.append(w)
    # It stands in the mantle, a soft lip that does not turn.
    b = Shell('mantle', .010 * k ** .8, 620, soft=.02, edge=.01)

    def lip(p):
        q = (p - base) @ hx.F
        a = np.arctan2(q[:, 2], q[:, 0])
        y = -hx.r[0] * (.50 + .16 * np.sin(5 * a))
        return (np.hypot(np.hypot(q[:, 0], q[:, 2]) - hx.R[0] * 1.02, q[:, 1] - y) - hx.r[0] * .50) * .9
    b.add(Prim(lip, base, hx.R[0] + hx.r[0] * 2), FRILL, 'shell', 0)
    b_ = base - ax * min(hx.r[0] * 1.8, base[1] * .62)
    b.add(cone(b_, base - ax * hx.r[0] * .5, hx.R[0] * .66, hx.R[0] * .94), BODY, 'shell', .03 * k)
    b.keep(plane((0, .03 * k, 0), (0, -1, 0)), .01)
    sh.append(b)
    seam = Shell('seam', .0052 * k ** .7, 1500, 'glow', ao=0)
    half = .5 / hx.turns  # half a turn
    sm = Helix(**{**g.coil, 'c': base})
    def groove(t):
        """Where a turn meets the next, seen from the axis: (radius, height) of the bottom of the furrow."""
        a, b = np.clip(t, 0, 1), np.clip(t + 2 * half, 0, 1)
        dR, dy = hx.ring(b) - hx.ring(a), hx.up(b) - hx.up(a)
        gap = np.maximum(np.hypot(dR, dy), 1e-6)
        q = hx.thick((a + b) / 2)
        deep = np.sqrt(np.maximum(q * q - gap * gap / 4, 0)) + .10 * q
        return (hx.ring(a) + hx.ring(b)) / 2 + deep * dy / gap, (hx.up(a) + hx.up(b)) / 2 - deep * dR / gap
    sm.ring, sm.up = (lambda t: groove(t)[0]), (lambda t: groove(t)[1])
    sm.thick = lambda t: .19 * hx.thick(t) * np.clip((1 - half * 2 - t) * 30, 0, 1) * np.clip(t * hx.turns / .25 - .8, 0, 1)
    sm.turns = hx.turns
    ring_at = Prim(lambda p: sm.coords(p)[0], base + ax * hx.h / 2, np.hypot(hx.R[0] + hx.r[0] * 2, hx.h / 2 + hx.r[0]))
    seam.add(ring_at, BOLT, 'coil', 0)
    seam.cut(ball(base + ax * hx.up(1.0), hx.r[1] * 1.2), .002)
    sh.append(seam)
    fire = Shell('bolt', .007 * k ** .7, 420, 'glow', ao=0)
    a = base + ax * hx.h * .12
    bolt(fire, a, a + ax * hx.h * .78, .027 * k, 'bolt', seed=3, n=6, wild=.06)
    sh.append(fire)
    if age == 3:
        crown(r, sh, hx, tipc, k)
    return Character('creature-' + g.name, r, sh, moves(r, g, hx), scale=1.0, lift=-.6, size=k, extras={'walkMps': g.mps[0], 'runMps': g.mps[1]})


def crown(r, sh, hx, tipc, k):
    """The tower's head: a great ring of bright copper, as on a lightning engine, with a ball of storm light risen from it."""
    ax, x_ = hx.F[:, 1], hx.F[:, 0]
    q = tipc + ax * .070 * k
    r.joint('crown', 'coil', q)
    c = Shell('crown', .012, 1000, soft=.01, edge=.01)
    c.add(torus(q, .165 * k, .064 * k, ax), COPPER, 'crown', 0)
    c.add(torus(q + ax * .072 * k, .118 * k, .024 * k, ax), BRASS, 'crown', .01)
    c.add(torus(q - ax * .075 * k, .110 * k, .030 * k, ax), BRASS, 'crown', .01)
    c.add(cone(tipc - ax * .06 * k, tipc + ax * .06 * k, .085 * k, .10 * k), BRASS, 'crown', .02)
    sh.append(c)
    o = Shell('orb', .011, 800, 'glow', ao=0)
    top = q + ax * .150 * k
    o.add(ball(top, .115 * k), BOLT, 'crown', 0)
    o.paint(ball(top + ax * .02 * k, .100 * k), HOT, .07)
    for i in range(5):
        d = turn(ax, 72 * i + 20) @ x_
        e = q + d * (.30 + .06 * (i % 2)) * k + ax * (.20 + .10 * ((i * 2) % 5) / 4) * k
        bolt(o, q + d * .20 * k + ax * .03 * k, e, .017 * k, 'crown', seed=20 + i, n=4, wild=.17)
    bolt(o, top + ax * .08 * k, top + ax * .36 * k, .024 * k, 'crown', seed=31, n=4, wild=.17, tines=2)
    sh.append(o)


def moves(r, g, hx):
    k, ax = g.size, hx.F[:, 1]
    names = [n for n in ('neck', 'neck1') if n in r.names]
    J = len(names)
    giant = 'crown' in r.names

    def lids(p, shut=0.0, smile=0.0):
        return eyelids(p, LOOK, shut, smile)

    def spin(p, deg):
        p.R[r.i('coil')] = turn(ax, deg)
        if giant:
            p.R[r.i('crown')] = turn(ax, -2 * deg if deg else 0)
        return p

    def bend(p, x=0, y=0, zz=0, head=0.0, hy=0.0, hz=0.0):
        for n in names:
            p.rot(n, x / J, y / J, zz / J)
        return p.rot('head', head, hy, hz)

    def ripple(p, t, amp, lift, cycles=1, lag=.19):
        """A wave from the tail forward: each part of the foot lifts and slides on in its turn."""
        for i, n in enumerate(SEGS):
            q = 2 * np.pi * (cycles * t - lag * i)
            p.move(n, 0, lift * max(0, np.sin(q)) ** 1.5, amp * np.cos(q))
            p.rot(n, -np.degrees(lift / (.16 * k)) * .25 * np.cos(q))
        return p

    def flick(p, t, a=9):
        for s_, ph in (('_L', .0), ('_R', .37)):
            p.rot('feel0' + s_, a * wave(t, 1, ph), 0, a * .8 * wave(t, 2, ph + .2))
            p.rot('feel1' + s_, a * wave(t, 2, ph - .1), 0, a * .6 * wave(t, 1, ph))
        return p

    def idle(t):
        p = Pose(r)
        b = wave(t, 2)
        p.move('seg4', 0, 0, .006 * k * b).move('seg2', 0, .005 * k * (1 + b), 0).move('seg0', 0, 0, .012 * k * wave(t, 1, .3)).rot('seg0', 0, 8 * wave(t, 1, .1))
        tilt = keys(t, (.40, 0), (.47, 1, ease), (.66, 1), (.74, 0, ease))
        bend(p, 2.5 * b, 9 * wave(t, 1, .05), 0, -2 + 2 * wave(t, 2, .3), 8 * wave(t, 1, .0), 15 * tilt)
        flick(p, t)
        p.rot('shell', 1.5 * wave(t, 2, .15), 0, 1.6 * wave(t, 1, .2))
        lids(p, max(keys(t, (.17, 0), (.185, 1), (.20, 1), (.225, 0)), keys(t, (.70, 0), (.715, 1), (.73, 1), (.755, 0))))
        return spin(p, 360 * t if J > 1 else 0)

    def walk(t):
        p = ripple(Pose(r), t, .030 * k, .030 * k)
        bend(p, 6 + 5 * wave(t, 1, .30), 3 * wave(t, 1), 0, -5 - 4 * wave(t, 1, .22))
        flick(p, t, 6)
        p.rot('shell', -3 + 4 * wave(t, 1, .55), 0, 3 * wave(t, 1, .1)).move('shell', 0, .008 * k * wave(t, 1, .6), 0)
        return spin(p, 360 * t if J > 1 else 0)

    def run(t):
        p = ripple(Pose(r), t, .055 * k, .060 * k)
        p.move('root', 0, .012 * k * (1 + wave(t, 1, .1)), 0)
        bend(p, 20 + 8 * wave(t, 1, .30), 0, 3 * wave(t, 1), -16 - 7 * wave(t, 1, .2))
        for s_ in ('_L', '_R'):
            p.rot('feel0' + s_, -26 + 6 * wave(t, 1, .4)).rot('feel1' + s_, -12)
        p.rot('shell', -9 + 7 * wave(t, 1, .5), 0, 4 * wave(t, 1, .25))
        return spin(p, 360 * t)
    lean = {1: 74, 2: 66, 3: 40}[1 if J < 2 else 3 if giant else 2]
    duck = {1: 10, 2: 34, 3: 30}[1 if J < 2 else 3 if giant else 2]

    def coiled(k_):
        """Pressed down and back, the shell cocked behind, all of it winding up."""
        p = Pose(r)
        p.move('seg4', 0, 0, -.055 * k * k_).move('seg3', 0, .012 * k * k_, -.03 * k * k_).move('seg0', 0, .01 * k * k_, .05 * k * k_)
        p.rot('shell', -12 * k_)
        bend(p, -16 * k_, 0, 0, 22 * k_)
        for s_ in ('_L', '_R'):
            p.rot('feel0' + s_, -24 * k_)
        return p

    def windup(t):
        e = ease_out(t)
        p = coiled(e)
        p.rot('shell', 0, 0, 2.2 * np.sin(40 * t) * e)
        lids(p, .22 * e)
        return spin(p, 720 * ease_in(t, 2))

    def strike(t):
        """The coil is a cannon: the head ducks, the whole shell throws itself forward, and the bolt leaves its tip."""
        f = keys(t, (0, 0), (.13, 1, ease_out), (.34, .92), (.92, 0, ease), (1, 0))
        c = keys(t, (0, 1), (.12, 0, ease_out), (1, 0))
        p = coiled(c)
        p.rot('shell', lean * f)
        bend(p, duck * f, 0, 0, -.5 * duck * f)
        p.move('seg4', 0, 0, .05 * k * f).move('seg0', 0, .05 * k * f, .02 * k * f).move('seg1', 0, .03 * k * f, 0).move('seg2', 0, .02 * k * f, .03 * k * f)
        out = keys(t, (0, 0), (.10, .35), (.17, 1.0, ease_out), (.34, 1.05), (.44, 0, ease_in), (1, 0))
        p.move('bolt', *(ax * hx.h * 1.02 * out))
        lids(p, .25 * f)
        return spin(p, 360 * keys(t, (0, 0), (.4, 1, ease_out), (1, 1)))

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.45, .6), (1, 0, ease))
        p = Pose(r)
        p.move('seg4', 0, 0, -.07 * k * e).move('seg3', 0, .02 * k * e, -.03 * k * e)
        p.rot('shell', -13 * e, 0, 7 * e)
        bend(p, -14 * e, 8 * e, 0, 14 * e, 0, 12 * e)
        for s_ in ('_L', '_R'):
            p.rot('feel0' + s_, -40 * e).rot('feel1' + s_, -26 * e)
        return spin(lids(p, .95 * e), 0)

    def death(t):
        """It sinks: a last sway, the neck laid along the ground, the shell slumped to one side, the lids down."""
        a = keys(t, (0, 0), (.18, -.25, ease_out), (.72, 1, ease_in), (.82, .95), (.92, 1), (1, 1))
        p = Pose(r)
        drop = {0: (46, -30), 1: (92, -58), 2: (98, -66)}[0 if J < 2 else 2 if giant else 1]
        p.move('neck', 0, -.035 * k * max(a, 0), .02 * k * a)
        bend(p, drop[0] * a, 0, 6 * a, drop[1] * a, 0, -9 * a)
        p.rot('shell', 0, 0, -(24 if not giant else 15) * a).move('shell', 0, -.025 * k * max(a, 0), 0)
        for s_, x in (('_L', 1), ('_R', -1)):
            p.rot('feel0' + s_, 24 * a, 0, -30 * x * a).rot('feel1' + s_, 20 * a, 0, -30 * x * a)
        return spin(lids(p, keys(t, (.25, 0), (.6, 1), (1, 1))), 0)

    def joy(t):
        """A wriggle from end to end, up and down like a spring, eyes shut with pleasure."""
        hop = abs(np.sin(2 * np.pi * t))
        p = Pose(r)
        for i, n in enumerate(SEGS):
            p.move(n, .045 * k * wave(t, 1, -.16 * i) * (1.3 - .25 * i), .035 * k * max(0, wave(t, 2, -.10 * i)), 0).rot(n, 0, 9 * wave(t, 1, -.16 * i + .1))
        bend(p, -7 + 7 * hop, 0, 11 * wave(t, 1, .1), -9 + 8 * hop, 0, 13 * wave(t, 1, 0))
        flick(p, t, 15)
        p.rot('shell', 3 * wave(t, 2, .2), 0, -9 * wave(t, 1, .05)).move('shell', 0, .012 * k * hop, 0)
        return spin(lids(p, 0, 1), 360 * t)

    def sleep(t):
        """Drawn in: the neck folded back under the shell, the feelers in, the shell let down over it all."""
        b, a = .5 + .5 * wave(t, 1), {0: (30, -22), 1: (78, -52), 2: (64, -44)}[0 if J < 2 else 2 if giant else 1]
        p = Pose(r).move('neck', 0, -.045 * k, -.075 * k)
        bend(p, a[0] - 2 * b, 0, 0, a[1] + b)
        for i, n in enumerate(SEGS):
            p.move(n, 0, 0, .020 * k * (i - 2) * -.6)
        for s_, x in (('_L', 1), ('_R', -1)):
            p.rot('feel0' + s_, 52, 0, -10 * x).rot('feel1' + s_, 34)
        p.move('shell', 0, -(.020 - .006 * b) * k, .010 * k).rot('shell', 5 - 1.6 * b)
        return spin(lids(p, 1), 0)

    def graze(t):
        """The mouth to the ground, and slowly from side to side, as one goes over a leaf."""
        a, s_ = {0: (40, -22), 1: (84, -44), 2: (88, -50)}[0 if J < 2 else 2 if giant else 1], wave(t, 1)
        p = Pose(r).move('neck', 0, -.025 * k, .015 * k)
        bend(p, a[0] + 3 * wave(t, 4), 15 * s_, 0, a[1] + 4 * wave(t, 4, .2), 10 * wave(t, 1, -.06), 5 * s_)
        flick(p, t, 6)
        p.rot('shell', 3 + 1.5 * wave(t, 2), 0, 2.5 * wave(t, 1, -.1)).move('seg0', 0, .004 * k * wave(t, 4), .01 * k * wave(t, 2))
        return spin(lids(p, .28), 0)
    return [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', .95 if not giant else 1.25, walk, True), bake(r, 'run', .55 if not giant else .72, run, True), bake(r, 'windup', .5, windup),
            bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', 1.0, death), bake(r, 'joy', 1.2, joy, True),
            bake(r, 'sleep', 4.4, sleep, True), bake(r, 'graze', 5.0, graze, True)]
