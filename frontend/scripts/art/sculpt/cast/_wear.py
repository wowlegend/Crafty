"""A wardrobe for people built on a real body: garments cut and dropped on them, straps and bands that lie on whatever is under
them, boots, gloves, eyes and brows. Everything takes the Human first and reads its measures from him or her."""
import numpy as np

from _people import Human, Made, Worn, given  # noqa: F401
from drape import Cloth, covered, drape, ring  # noqa: F401
from human import Skin
from matter import ridge, smooth
from scipy.spatial import cKDTree

from sdf import Prim, V, ball, box, cone, curve, ell, noise, plane, rot, shift, srgb, torus  # noqa: F401


LASH = '#1C1412'


def gauss(x, w):
    return np.exp(-(x / w) ** 2)


def stitches(p, hem, at=0.012, roll=0.0016):
    """A turned hem and the line that holds it."""
    return roll * smooth(at + 0.001, at - 0.006, hem) - 0.0012 * gauss(hem - at - 0.002, 0.0018)


def trousers(m, hem=1.9, ease=0.016, top=None, belt=False, key=''):
    """belt: their waistband is held where it was cut, on a belly that would push them off."""
    m, top = m.short(0.1), m.at['spine'][1] - 0.02 if top is None else top
    return drape(m, lambda p: (p[:, 1] < top) & (m.down(p) < 0) & (m.down(p, 'leg') < hem), ease=ease,
                 tight=lambda p: 0.30 * gauss(p[:, 1] - top + 0.02, 0.02) - 0.06 * np.clip((0.75 - p[:, 1]) / 0.3, 0, 1), pin=(lambda p: (p[:, 1] > top - 0.03) * 0.9) if belt else None, frames=40, key=key)


def shirt(m, sleeve=1.92, ease=0.024, tail=None, open_=0.10, wide=0.10, cuff=0.30, wear=(), key='', extra=-0.06, high=0.030, slit=0.0):
    """A loose shirt, gathered at the cuffs. slit: between sleeve and body (drape.py slits). open_: how deep its neck is cut in front, wide: how wide there."""
    m, neck, tail = m.short(sleeve + 0.12), m.at['neck'][1], m.at['hips'][1] - 0.02 if tail is None else tail

    def keep(p):
        dn = m.down(p)
        collar = np.hypot(p[:, 0], (p[:, 2] - 0.012) * 1.05) > 0.066 - 0.5 * np.maximum(0, neck - 0.03 - p[:, 1])
        slit = (np.abs(p[:, 0]) < wide * np.maximum(0, p[:, 1] - neck + open_)) & (p[:, 2] > 0.02)
        return (p[:, 1] > tail) & (dn < sleeve) & collar & (p[:, 1] < neck + high) & ~slit
    return drape(m, keep, ease=ease, tight=lambda p: cuff * gauss(m.down(p) - sleeve + 0.05, 0.03) * (m.down(p) > 0) + extra, frames=42, wear=wear, slit=slit, key=key)


def band(over, point, normal, half, thick, centre=None, reach=0.35, sink=0.004, only=None, bevel=0.0015):
    """A strap lying on `over` (a field), where the plane through point with this normal cuts it: a belt, a baldric, a cuff."""
    n, q = V(normal) / np.linalg.norm(normal), V(point)

    def f(p):  # what it lies on is asked only near the strap: that is the slow part
        away = np.maximum(np.abs((p - q) @ n) - half, np.linalg.norm(p - mid, axis=1) - reach)
        got, near = away.copy(), away < 0.02
        if near.any():
            got[near] = close(p[near])
        return got

    def close(p):
        d = over(p)
        across = np.abs((p - q) @ n) - half
        up = np.abs(d - (thick - sink) / 2) - (thick + sink) / 2
        a, b = across + bevel, up + bevel
        out = np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - bevel
        out = np.maximum(out, np.linalg.norm(p - mid, axis=1) - reach)
        return np.maximum(out, only(p)) if only else out
    mid = V(point if centre is None else centre)
    return Prim(f, mid, reach)


class Straps(Made):
    """Belts and baldrics: each is pulled tight round everything it crosses, so it bridges the folds under it as leather does."""

    def __init__(self, m, name, wears, follow=30, **k):
        super().__init__(name, **k)
        self.m, self.wears, self.names = m, wears, m.bones
        body = m.short(0.1)  # a hand that hangs beside a belt doesn't carry it off
        self.skin = lambda v: dict(zip(m.bones, body.weights(v, m.bones, follow).T))

    def round(self, point, normal, half, thick, colour, edge=None, n=64, off=0.001, keep=None, loose=0.0):
        """The strap where the plane through point cuts the figure (arms apart). Returns its line, for what is fixed on it."""
        from scipy.spatial import ConvexHull
        m, q, z = self.m, V(point), V(normal) / np.linalg.norm(normal)
        pts = np.vstack([v[m.down(v) < 0.12] for v in (m.v1, *[w.v + w.n * 0.003 for w in self.wears])])
        pts = pts[(np.abs((pts - q) @ z) < half) & (np.abs(pts[:, 0]) < 0.30)]
        if keep:
            pts = pts[keep(pts)]
        x = np.cross((0, 1, 0) if abs(z[1]) < 0.8 else (0, 0, 1), z)
        x /= np.linalg.norm(x)
        y = np.cross(z, x)
        P = np.stack([(pts - q) @ x, (pts - q) @ y], 1)
        H = P[ConvexHull(P).vertices]
        c = H.mean(0)
        H = c + (H - c) * (1 + (off + loose) / np.linalg.norm(H - c, axis=1, keepdims=True))
        L = np.vstack([H, H[:1]])
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
        t = np.linspace(0, s[-1], n, endpoint=False)
        R = np.stack([np.interp(t, s, L[:, i]) for i in (0, 1)], 1)
        for _ in range(3):
            R = R * 0.5 + 0.25 * (np.roll(R, 1, 0) + np.roll(R, -1, 0))
        T = np.roll(R, -1, 0) - np.roll(R, 1, 0)
        N = np.stack([T[:, 1], -T[:, 0]], 1) / np.linalg.norm(T, axis=1, keepdims=True)
        N *= np.sign(((R - c) * N).sum(1))[:, None]
        line, out = q + R[:, :1] * x + R[:, 1:] * y, N[:, :1] * x + N[:, 1:] * y
        b = min(thick * 0.45, half * 0.3)
        prof = ((-half + b, thick), (0, thick * 1.12), (half - b, thick), (half, thick - b), (half, -0.002), (-half, -0.002), (-half, thick - b))
        rows = np.stack([line + z * u + out * w for u, w in prof], 1)
        rows = np.concatenate([rows, rows[:1]])
        heart = np.vstack([line, line[:1]]) + 0 * z + np.vstack([out, out[:1]]) * thick / 2
        self._grid(rows, colour, None, heart)
        return line, out

    def attributes(self, p, bones):
        v = np.vstack(self.v)
        W = np.zeros((len(v), len(bones)))
        for b, w in self.skin(v).items():
            W[:, bones.index(b)] = w
        return np.vstack(self.c), W / W.sum(1, keepdims=True)


def beside(line, out, way):
    """The place on a strap's line that faces `way`, and the way out of it there."""
    i = (out @ (V(way) / np.linalg.norm(way)) + 2 * (line - line.mean(0)) @ (V(way) / np.linalg.norm(way))).argmax()
    return line[i], out[i]


def cape(m, length=0.95, half=95, flare=0.10, wear=(), key='', frames=60, across=1.0, stiff=0.9, lift=0.012):
    """A cloak hung from the shoulders: `half` degrees round each way from the middle of the back, `length` metres from the neck."""
    A = m.at
    neck, sh = A['neck'][1], abs(A['arm_L'][0])
    top = V(0, neck - 0.005, A['neck'][2] + 0.004)

    def at(u, v):
        a = np.radians((u * 2 - 1) * half) + np.pi
        d = v * length
        out = np.minimum(d, sh * 0.80)                       # first over the shoulder, then down
        drop = np.maximum(d - out, 0)
        r = 0.088 + out * (0.55 + 0.45 * np.abs(np.sin(a))) + flare * drop
        y = top[1] + 0.012 - out * 0.30 * (0.6 + 0.4 * np.abs(np.sin(a))) - drop + lift
        ripple = 0.018 * np.sin(a * 9 + 1) * np.clip(drop / 0.3, 0, 1)
        return np.stack([np.sin(a) * (r + ripple) * across, y, top[2] + np.cos(a) * (r * 0.92 + ripple)], 1)
    col = int(2 * np.radians(half) * 0.26 / 0.012)
    P, Q = ring(int(length / 0.012), col, at, closed=False)
    fn = np.cross(P[Q[:, 2]] - P[Q[:, 0]], P[Q[:, 3]] - P[Q[:, 1]])
    if (fn * (P[Q].mean(1) - [0, neck - 0.4, 0])).sum() < 0:
        Q = Q[:, ::-1]
    y0 = np.arange(len(P)) < 2 * (col + 1)
    where = {tuple(p.round(5)) for p in P[y0]}
    return drape(m, None, cut=(P, Q), pin=lambda p: np.array([1.0 if tuple(x.round(5)) in where else 0.0 for x in p]), frames=frames, wear=wear, stiff=stiff, key=key)


class Cloak(Cloth):
    """A cloak on the game's own strings (src/render/cloak.ts): three columns of joints hang in the cloth itself, at the left, the
    middle and the right, `rows` metres below `top`; the cloth between is shared by the four joints round it. The last row is the hem."""
    COLUMNS = (('L', 58.0), ('C', 0.0), ('R', -58.0))

    def __init__(self, man, name, fall, colour, rig, top, rows, parent='chest', axis=-0.02, **more):
        super().__init__(man, name, fall, colour, **more)
        self.top, self.rows, self.axis, self.parent = top, np.array(rows, float), axis, parent
        v = fall.cloud.v
        phi, down = self._where(v)
        self.names, spots = [], []
        for c, a in self.COLUMNS:
            col = []
            for r in self.rows:
                near = np.argsort((phi - a) ** 2 / 14 ** 2 + (down - r) ** 2 / 0.02 ** 2)[:24]
                col.append(v[near].mean(0))
            self.names.append([f'cloak_{c}{i}' for i in range(len(rows) - 1)])
            for i, n in enumerate(self.names[-1]):
                rig.joint(n, self.names[-1][i - 1] if i else parent, col[i])
            spots.append((col[-1] - col[-2]).round(4).tolist())
        self.extras = {'columns': self.names, 'hems': spots}

    def _where(self, p):
        return np.degrees(np.arctan2(p[:, 0], self.axis - p[:, 2])), self.top - p[:, 1]

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        phi, down = self._where(p)
        at = np.clip(1 - phi / self.COLUMNS[0][1], 0, 2)
        row = np.clip(np.interp(down, self.rows, np.arange(len(self.rows))) - 0.5, 0, len(self.rows) - 2)
        K = np.zeros_like(W)
        for i in range(3):
            across = np.clip(1 - np.abs(at - i), 0, 1)
            for j, n in enumerate(self.names[i]):
                K[:, bones.index(n)] = across * np.clip(1 - np.abs(row - j), 0, 1)
        S = np.zeros_like(W)
        S[:, bones.index(self.parent)] = 1
        own = smooth(self.rows[0] - 0.05, self.rows[0] + 0.12, down)[:, None]
        return c, (0.5 * W + 0.5 * S) * (1 - own) + K / np.maximum(K.sum(1, keepdims=True), 1e-9) * own


class Cord(Made):
    """Cord sewn on a garment, in its own colour whatever the cloth is dyed: it lies on the very triangles that `cloth` ends up with, and moves
    as they do. hemmed(at): along its edges, `at` metres in. spiral(...): the ember spiral, seen from behind."""
    crisp = fine = True  # (for bake.py) no rounder than it is made, and nothing taken from it

    def __init__(self, cloth, name, colour, tris=700, **k):
        super().__init__(name, tris=tris, **{'ao': 0.5} | k)
        self.cloth, self.colour, self.lines = cloth, colour, []

    def hemmed(self, at, half=0.0065, thick=0.0075, step=0.018, where=None):
        self.lines.append((lambda _on: self._hem(at, where), half, thick, step, False))
        return self

    def spiral(self, centre, r, half=0.0065, thick=0.0075, step=0.012, turns=2.1, ring_=1.28, rays=0):
        """Its middle (x, y), and how far out it runs; round it a ring, `ring_` times as wide, and rays about that, each second one long. It is
        drawn taut from fold to fold: laid down into each of them it was a broken line from behind, where it is seen from."""
        a = np.linspace(0, 1, 90)
        w = 2 * np.pi * turns * a - np.pi / 2
        q = r * (0.13 + 0.87 * a)
        o = np.linspace(0, 2 * np.pi, 80)
        out = [np.linspace(ring_ + 0.16, ring_ + (0.36 if i % 2 else 0.58), 12) * r for i in range(rays)]
        for x, y in ((np.cos(w) * q, np.sin(w) * q), (np.cos(o) * r * ring_, np.sin(o) * r * ring_),
                     *((np.cos(b) * d, np.sin(b) * d) for d, b in zip(out, np.linspace(0, 2 * np.pi, rays, endpoint=False) + np.pi / 2))):
            self.lines.append((lambda on, x=x, y=y: [on(np.stack([centre[0] + x, centre[1] + y], 1))], half, thick, step, True))
        return self

    def _hem(self, at, where):
        """Where the cloth is `at` from its edge: the lines, each from end to end."""
        f = self.cloth.fall
        t = np.vstack([f.q[:, [0, 1, 2]], f.q[:, [0, 2, 3]]])
        ends = {}
        pts = {}
        for tri in t[(f.hem[t].min(1) < at) & (f.hem[t].max(1) >= at)]:
            cut = []
            for a, b in ((0, 1), (1, 2), (2, 0)):
                a, b = sorted((int(tri[a]), int(tri[b])))
                if (f.hem[a] < at) != (f.hem[b] < at):
                    u = (at - f.hem[a]) / (f.hem[b] - f.hem[a])
                    pts[a, b] = f.v[a] * (1 - u) + f.v[b] * u
                    cut.append((a, b))
            ends.setdefault(cut[0], []).append(cut[1]), ends.setdefault(cut[1], []).append(cut[0])
        lines, left = [], set(ends)
        while left:
            line = [min(left, key=lambda e: (len(ends[e]), e))]
            left.discard(line[0])
            while True:
                on = [e for e in ends[line[-1]] if e in left]
                if not on:
                    break
                line.append(on[0]), left.discard(on[0])
            L = np.array([pts[e] for e in (line + line[:1] if len(line) > 3 and line[0] in ends[line[-1]] else line)])
            keep = np.ones(len(L), bool) if where is None else where(L)
            for run in np.split(np.arange(len(L)), np.flatnonzero(np.diff(keep.astype(int))) + 1):
                if keep[run[0]] and len(run) > 8:
                    lines.append(L[run])
        return lines

    def mesh(self):
        if not self.v:
            v, n, t = self.cloth.cloth()
            out = t[(self.cloth.fall.cloud.near(v[t].mean(1))[0] > self.cloth.thick * 0.2)]  # its outer side
            fn = np.cross(v[out[:, 1]] - v[out[:, 0]], v[out[:, 2]] - v[out[:, 0]])
            out, fn = out[np.linalg.norm(fn, axis=1) > 1e-10], fn[np.linalg.norm(fn, axis=1) > 1e-10]
            fn /= np.linalg.norm(fn, axis=1, keepdims=True)
            k = 14
            w = np.array([(a, b, k - a - b) for a in range(k + 1) for b in range(k + 1 - a)]) / k
            many = np.einsum('ij,tjk->tik', w, v[out]).reshape(-1, 3)
            norm = np.einsum('ij,tjk->tik', w, n[out]).reshape(-1, 3)
            tree, flat = cKDTree(many), cKDTree(many[:, :2])

            def behind(xy):
                near = flat.query_ball_point(xy, 0.016)
                return np.array([(*p, many[i, 2].min()) if i else (np.nan,) * 3 for p, i in zip(xy, near)])  # its own place: the nearest corner's made the line shake
            for make, half, thick, step, taut in self.lines:
                for L in make(behind):
                    L = L[~np.isnan(L[:, 0])]
                    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
                    at = np.linspace(0, s[-1], max(4, int(s[-1] / step)))
                    soft = np.stack([np.interp(np.linspace(0, s[-1], 6 * len(at)), s, L[:, i]) for i in range(3)], 1)
                    for _ in range(4):
                        soft[1:-1] = soft[1:-1] * 0.5 + 0.25 * (soft[2:] + soft[:-2])
                    P = np.stack([np.interp(at, np.linspace(0, s[-1], len(soft)), soft[:, i]) for i in range(3)], 1)
                    i = tree.query(P)[1]
                    face = fn[i // len(w)]
                    if taut:
                        norm_ = norm[tree.query(P, k=200)[1]].mean(1)
                    else:
                        P, norm_ = P - face * ((P - many[i]) * face).sum(1, keepdims=True), norm[i]
                    N = norm_ / np.linalg.norm(norm_, axis=1, keepdims=True)
                    T = np.gradient(P, axis=0)
                    S = np.cross(N, T)
                    S /= np.linalg.norm(S, axis=1, keepdims=True)
                    base = sum(map(len, self.v))
                    m = len(P)
                    self.v.append(np.vstack([P - S * half - N * 0.004, P + N * thick, P + S * half - N * 0.004]))
                    self.n.append(np.vstack([(N * 0.7 - S * 0.7), N, (N * 0.7 + S * 0.7)]))
                    self.c.append(np.tile(srgb(self.colour), (3 * m, 1))), self.b.append(None)
                    a = np.arange(m - 1)
                    tri = np.vstack([np.stack(x, 1) for g in (0, m) for x in ((a + g, a + g + 1, a + g + m + 1), (a + g, a + g + m + 1, a + g + m))])
                    V_ = self.v[-1]
                    f_ = np.cross(V_[tri[:, 1]] - V_[tri[:, 0]], V_[tri[:, 2]] - V_[tri[:, 0]])
                    wrong = (f_ * self.n[-1][tri[:, 0]]).sum(1) < 0
                    tri[wrong] = tri[wrong][:, ::-1]
                    self.t.extend((tri + base).tolist())
        return super().mesh()

    def attributes(self, p, bones):
        v = self.mesh()[0]
        return np.vstack(self.c), self.cloth.attributes(v, bones)[1]


def boots(m, colour, sole, cuff, top=1.52, thick=0.009, heel=0.016, wrinkle=0.003, strap=None, metal=None, tris=2600):
    """A pair to `top` down the leg, over whatever the leg wears."""
    A = m.at
    leg, last = m.plain(9), m.plain(60)
    t = m.v[(m.v[:, 1] < 0.05) & (m.v[:, 0] > 0)]
    t = t[t[:, 2] > t[:, 2].max() - 0.075]                                   # the toe of the boot, one round cap over all five
    toe = ((t.min(0) + t.max(0)) / 2, (t.max(0) - t.min(0)) / 2 * [0.96, 1.05, 1.0])

    def form(p):  # over the foot no toe shows
        w = smooth(A['foot_L'][1] + 0.05, A['foot_L'][1] - 0.01, p[:, 1]) * smooth(-0.02, 0.05, p[:, 2])
        return leg(p) * (1 - w) + np.minimum(last(p) - 0.006, box(*toe, 0.022)(np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1))) * w
    s = Worn(m, 'boots', 0.0045, tris, follow=4, edge=0.002)
    ank = A['foot_L'][1]
    high = A['shin_L'][1] + (A['foot_L'][1] - A['shin_L'][1]) * (top - 1)

    def grown(p):
        y = p[:, 1]
        fold = wrinkle * noise(p * [0.6, 2.4, 0.6], 0.036, 21) * gauss(y - ank - 0.055, 0.06)
        return form(p) - thick - 0.014 * smooth(ank + 0.02, ank + 0.20, y) - fold
    s.add(Prim(grown, (0, ank + 0.1, 0.03), 0.55), colour, 'skin', 0)
    s.keep(plane((0, high, 0), (0, 1, 0)), 0.003)
    s.cut(Prim(lambda p: np.maximum(form(p) - 0.017, high - 0.05 - p[:, 1]), (0, high, 0), 0.30), 0.002, cuff)
    s.add(Prim(lambda p: np.maximum(grown(p) - 0.005, np.abs(p[:, 1] - high + 0.022) - 0.020) , (0, high, 0), 0.32), cuff, 'skin', 0.003)
    s.add(Prim(lambda p: np.maximum(form(np.stack([p[:, 0], np.full(len(p), 0.024), p[:, 2]], 1)) - thick - 0.003, np.abs(p[:, 1] - 0.003) - 0.011), (0, 0, 0.05), 0.40), sole, 'skin', 0.002)
    s.keep(plane((0, -0.006, 0), (0, -1, 0)), 0.002)
    lo = m.v[m.v[:, 1] < high]
    s.within((lo[:, 0].min() - 0.05, -0.02, lo[:, 2].min() - 0.05), (lo[:, 0].max() + 0.05, high + 0.02, lo[:, 2].max() + 0.06))
    if strap:
        for y, tilt in ((ank + 0.035, 0.35), (ank + 0.115, -0.12)):
            for sg in (1, -1):
                c = A['foot_L'] * [sg, 1, 1] + V(0, y - ank, 0)
                s.add(band(lambda p: grown(p), c, (0, 1, tilt), 0.009, 0.004, reach=0.12), strap, 'skin', 0.001)
        if metal:
            for sg in (1, -1):
                for y in (ank + 0.035, ank + 0.115):
                    q = A['foot_L'] * [sg, 1, 1] + V(sg * 0.2, y - ank, 0.0)
                    for _ in range(40):
                        q = q - V(sg, 0, 0) * max(grown(q[None])[0] - 0.004, 0) * 0.7
                    s.add(box(q, (0.004, 0.012, 0.010), 0.002), metal, 'shin_L' if sg > 0 else 'shin_R', 0.001)
    return s


def gloves(m, colour, upto=0.55, start=1.86, thick=0.0022, tris=1300):
    """Thin leather to the middle of the fingers, the tips bare."""
    A = m.at

    def keep(p):
        dn = m.down(p)
        on = dn > start
        for s in ('_L', '_R'):
            a, b = A['fing0' + s], A['fing1' + s]
            d = b - a
            far = ((p - a) @ d) / (d @ d)
            sg = 1 if s == '_L' else -1
            on &= ~((p[:, 0] * sg > 0) & (far > 0.75 + upto))
        return on
    return Skin(m, 'gloves', keep, colour, relief=lambda p: thick + 0.0007 * ridge(p, 0.02, 31), tris=tris)


def eyes(m, iris, rim='#1E1A18', white='#C9BFB4', r=None, gaze=False):
    """Wet eyeballs with an iris that is darker at its edge, lashes, and the little pink corner."""
    s = Worn(m, 'eyes', 0.0014, 900, edge=0.0006, ao=0.55, soft=0.002)
    for sd in ('_L', '_R'):
        v = m.given('helper-l-eye' if sd == '_L' else 'helper-r-eye')[0]
        c = (v.min(0) + v.max(0)) / 2
        q = np.ptp(v[:, 0]) / 2
        s.add(ball(c, q), white, 'eye' + sd if gaze else 'head', 0)
        look = V(0, 0, 1)
        at = c + look * q
        s.paint(ball(at, q * 0.60), rim, 0.0014)
        s.paint(ball(at, q * 0.545), iris, 0.0022)
        s.paint(ball(at + V(0, -q * 0.16, 0), q * 0.36), tuple(np.clip(np.array(_hex(iris)) * 1.7 + 0.01, 0, 1)), 0.0035, 0.5)
        s.paint(ball(at, q * 0.25), '#0A0808', 0.0010)
        s.paint(ell(c + V(0, q * 1.02, q * 0.4), (q * 1.4, q * 0.62, q * 1.2)), '#4A3530', 0.0032, 0.62)   # the upper lid's shade
        s.paint(ball(at + V(q * 0.17, q * 0.20, 0), q * 0.125), '#FFFFFF', 0.0007)
        s.paint(ball(at + V(-q * 0.20, -q * 0.24, 0), q * 0.07), '#BFD4E6', 0.0009, 0.8)
    return [s, lashes(m)]


def lashes(m, colour='#1C1412'):
    from hair import Hair
    n = [np.unique(np.array(m.groups[f'helper-{l}-eyelashes-{k}'])) for l in 'lr' for k in (1, 2)]
    pts = np.vstack([m.all[i] for i in n])
    tree, mid = cKDTree(pts), {s: m.eyes[s][1] for s in ('_L', '_R')}

    def where(p):
        return ((tree.query(p)[0] < 0.0022) & (p[:, 2] > mid['_L'][2] - 0.012)).astype(float)

    def flow(p, t, root):
        c = np.where(root[:, :1] > 0, mid['_L'], mid['_R'])
        d = root - c
        up = np.where(d[:, 1] > 0, 1.0, -0.55)
        return np.stack([d[:, 0] * 30, up * (0.25 + 0.9 * t), np.full(len(p), 0.9)], 1)
    return Hair('lashes', m, where, 130, lambda p: np.where(p[:, 1] > mid['_L'][1], 0.0095, 0.0045), flow, (colour, colour, colour), width=0.0030, steps=2, lift=0.2, stiff=0.9, weight=0, off=-1, layers=1, seed=6)


def _hex(h):
    from sdf import srgb
    return srgb(h)


def marks(m):
    """Where a face keeps its features."""
    e = {s: m.eyes[s][1] for s in ('_L', '_R')}
    mid = (e['_L'] + e['_R']) / 2
    teeth = m.given('helper-upper-teeth')[0]
    ty = teeth[:, 1].mean()
    f = m.v[(np.abs(m.v[:, 0]) < 0.004) & (m.v[:, 1] < mid[1]) & (m.v[:, 1] > ty)]
    nose = f[f[:, 2].argmax()]
    lip = m.v[(np.abs(m.v[:, 0]) < 0.004) & (np.abs(m.v[:, 1] - ty) < 0.012)]
    return {'eye': e['_L'], 'mid': mid, 'nose': nose, 'mouth': V(0, ty - 0.004, lip[:, 2].max()), 'top': m.v[:, 1].max()}


def face(m, skin, blush, lip, shade, keep, freckles=0.0, tris=4600, more=None, stubble=0.0, years=0.0):
    """The head and whatever else of the skin shows, painted as skin is: warmer at the cheeks, nose, ears and knuckles, paler and yellower
    on the brow, and dark in every line. stubble: how much of a shaved beard shows. years: how deep the lines of the face are."""
    k = marks(m)
    e, mo, no = k['eye'], k['mouth'], k['nose']

    def lines(p):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        on = smooth(e[2] - 0.045, e[2] - 0.015, z)
        smile = gauss(x - 0.024 - 0.75 * np.maximum(0, no[1] + 0.004 - y), 0.0022) * smooth(mo[1] - 0.012, mo[1] + 0.006, y) * smooth(no[1] + 0.010, no[1] - 0.004, y)
        brow = sum(gauss(y - e[1] - h - 0.10 * (x - 0.01) ** 2 / 0.02 - 0.002 * noise(p, 0.02, i), 0.0012) for i, h in enumerate((0.036, 0.046, 0.056))) * smooth(0.045, 0.02, x)
        crow = np.exp(-np.abs(np.sin((y - e[1]) * 700 / (1 + 14 * np.maximum(0, x - e[0] - 0.016)))) * 5) * smooth(e[0] + 0.017, e[0] + 0.022, x) * smooth(e[0] + 0.038, e[0] + 0.026, x) * gauss(y - e[1], 0.010)
        crease = np.exp(-np.abs(np.sin((x + 0.0006 * noise(p, 0.004, 3)) * 1500)) * 3) * (np.abs(y - mo[1]) < 0.0085) * (x < 0.022) * (z > mo[2] - 0.016)
        return -on * (years * (0.0011 * smile + 0.0007 * brow + 0.0005 * crow) + 0.00013 * crease)
    s = Skin(m, 'head', keep, skin, relief=lines, tris=tris, edge=0.004, ao=0.62)
    s.paint(ell((0, e[1] + 0.045, e[2] + 0.004), (0.050, 0.026, 0.05)), tuple(np.clip(_hex(skin) * [1.05, 1.06, 0.98], 0, 1)), 0.025, 0.6)
    if stubble:
        jaw = Prim(lambda p: np.maximum.reduce([p[:, 1] - no[1] + 0.010 - 0.35 * np.maximum(0, np.abs(p[:, 0]) - 0.03), m.at['neck'][1] + 0.028 - p[:, 1], 0.010 - p[:, 2]]) + 0.0016 * noise(p, 0.003, 71), mo, 0.12)
        s.paint(jaw, tuple(_hex(skin) * [0.50, 0.56, 0.66]), 0.012, stubble)
    s.paint(ell((e[0] + 0.012, no[1] + 0.006, no[2] - 0.045), (0.034, 0.024, 0.045)), blush, 0.040, 0.42, sym=True)
    s.paint(ball(no + V(0, 0, -0.006), 0.017), blush, 0.024, 0.45)
    s.paint(ell((0.075, k['mid'][1] - 0.02, 0.02), (0.016, 0.034, 0.03)), blush, 0.02, 0.5, sym=True)
    s.paint(ell(e + V(0, 0.004, 0.006), (0.020, 0.0135, 0.02)), shade, 0.011, 0.55, sym=True)
    s.paint(ell(e + V(-0.002, -0.0115, 0.008), (0.015, 0.0035, 0.02)), shade, 0.006, 0.35 + 0.3 * years, sym=True)
    s.paint(Prim(lambda p: 0.5 - m.zone(p, 'lips'), mo, 0.05), lip, 0.9, 0.85)
    s.paint(Prim(lambda p: 0.5 - m.zone(p, 'inside-mouth'), mo, 0.05), tuple(_hex(lip) * [0.35, 0.22, 0.22]), 0.9, 0.9)
    pts = np.vstack([m.all[np.unique(np.array(m.groups[f'helper-{l}-eyelashes-{n}']))] for l in 'lr' for n in (1, 2)])
    rim = cKDTree(pts)
    s.paint(Prim(lambda p: rim.query(p)[0] - 0.0013 - 0.0006 * (p[:, 1] > e[1]), k['mid'], 0.09), LASH, 0.0014, 0.92)  # the line the lashes stand on
    if freckles:
        dots = Prim(lambda p: 0.0016 - 0.0034 * np.maximum(0, noise(p, 0.0032, 61)), (0, no[1] + 0.01, no[2]), 0.09)
        zone = ell((0, no[1] + 0.012, no[2] - 0.03), (0.062, 0.022, 0.06))
        s.paint(Prim(lambda p: np.maximum(dots(p), zone(p) * 0.4), zone.centre, 0.09), shade, 0.0010, freckles)
    if more:
        more(s, k)
    return s


def browed(s, m, colour, thick=1.0, lift=0.0, arch=0.004, strength=0.62, thin=0.0):
    """The skin under a brow, as seen through its hairs: what is left of it from ten metres. thin: 1 for one whose hairs show apart, with skin between them."""
    e = marks(m)['eye']

    def f(p):
        x = np.abs(p[:, 0]) - e[0]
        y = e[1] + 0.0205 + lift + arch * (1 - (x / 0.02) ** 2) - 0.10 * np.maximum(0, x - 0.006)
        half = 0.0036 * thick * np.clip(1.15 - 26 * np.maximum(0, x), 0.28, 1) * np.clip(1 + 20 * np.minimum(0, x + 0.012), 0.6, 1)
        # Each hair a slanting line: up at the nose, out along the bone, down at the end.
        lean = np.clip(0.9 - 45 * (x + 0.018), -0.55, 1.2)
        hairs = (0.0016 + 0.0016 * thin) * noise(np.stack([x - (p[:, 1] - y) * lean * 0.7, (p[:, 1] - y) * 0.10, 0 * x], 1), 0.00085, 91)
        return np.maximum.reduce([np.abs(p[:, 1] - y) - half, -0.0195 - x, x - 0.0235, e[2] - 0.02 - p[:, 2]]) + hairs
    s.paint(Prim(f, (0, e[1] + 0.02, e[2]), 0.09), colour, 0.0018 + 0.0012 * thin, strength + 0.12)


def rooted(shell, m, scalp, colour, by=None):
    """Where hair begins: the roots painted on the skin (`shell`), thinning out over a finger's width, and a cap under the locks that stays
    behind them. by(p): how far the hair stands off the skull, if it does. Returns the cap."""
    mid = marks(m)['mid']

    def roots(p):
        ways = [p, *(p + V(0, d, 0) for d in (-0.010, -0.005, 0.005, 0.010)), *(p + V(d, 0, 0) for d in (-0.007, 0.007))]
        return 0.5 - np.mean([scalp(q) for q in ways], 0) + 0.34 * noise(p * [1, 0.35, 1], 0.0022, 81)
    shell.paint(Prim(roots, mid + V(0, 0.03, -0.02), 0.20), colour, 0.35, 0.92)
    deep = lambda p: (scalp(p) > 0) & (scalp(p - V(0, 0.010, 0)) > 0) & (scalp(p + V(0, 0.010, 0)) > 0) | (p[:, 1] > mid[1] + 0.085)  # noqa: E731
    return Skin(m, 'scalp', deep, colour, relief=(lambda p: 0.0026 + 0.72 * by(p)) if by else (lambda p: 0.0022 + 0 * p[:, 0]), tris=700, ao=0.35)


def edged(m, scalp, flow, colours, count=230, length=0.034, seed=15, **kw):
    """The short fine hairs along a hairline: without them it is the edge of a cap."""
    from hair import Hair
    z0 = m.ahead

    def edge(p):
        near = np.min([scalp(p + V(0, d, 0)) for d in (-0.011, 0.011)] + [scalp(p + V(d, 0, 0)) for d in (-0.010, 0.010)], 0)
        return ((scalp(p) > 0) & (near == 0) & (p[:, 2] > z0 - 0.03)).astype(float)
    return Hair('down', m, edge, count, length, flow, colours, width=0.0085, steps=3, lift=0.22, stiff=0.7, weight=0.05, off=0.0016, layers=2, wave=0.0006, seed=seed, **kw)
