"""Bram the Trader (hub merchant): all belly and moustache, light on small feet, under a pack taller than he is. The hat comes
off to every customer. The first part of this file is what a townsperson needs beyond _folk (hands that grip, eyes that
blink, clothes that lie on a body); healer.py uses it too."""
import numpy as np
from scipy.spatial import cKDTree

import mesh
from _folk import *  # noqa: F403
from build import Character
from rig import bake, frame
from sdf import Shell, bezier, plane, srgb, torus, without


# --- Townsfolk kit ----------------------------------------------------------------------------------------------------
def smooth(a, b, x):
    return ease((x - a) / (b - a))


class Worn(Shell):
    """A shell whose weights come from skin(points) -> {bone: weight}: layers of clothing that share one never part."""

    def __init__(self, name, *a, skin, **k):
        super().__init__(name, *a, **k)
        self.skin = skin

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        W = np.zeros_like(W)
        for b, w in self.skin(p).items():
            W[:, bones.index(b)] += w
        return c, W / W.sum(1, keepdims=True)


class Made(Shell):
    """A shell built as a mesh in place of carved: turned on a lathe or swept along a path. Hats, coins, straps and eyes keep
    crisp edges and crisp stripes in a tenth of the triangles that clay needs. A colour is one hex, or one per band of the
    profile; a pair of hexes in place of one runs from the bottom of the piece to its top."""

    def __init__(self, name, kind='body', skin=None, **k):
        super().__init__(name, kind=kind, **k)
        self.skin, self.v, self.n, self.t, self.c, self.b, self.tree = skin, [], [], [], [], [], None

    def _grid(self, rows, col, bone, heart):
        """rows: (m, k, 3), k points round each of m stations. heart: a point inside each station."""
        m, k = rows.shape[:2]
        cols = [col] * (m - 1) if not isinstance(col, list) else col
        a, b, c, d = rows[:-1], np.roll(rows[:-1], -1, 1), np.roll(rows[1:], -1, 1), rows[1:]
        fn = np.cross(c - a, d - b)
        flip = np.einsum('ijk,ijk->', fn, (a + b + c + d) / 4 - (heart[:-1, None] + heart[1:, None]) / 2) < 0
        fn = -fn if flip else fn
        acc = np.zeros_like(rows)
        for part, at in ((fn, (slice(0, -1), 0)), (fn, (slice(1, None), 0)), (np.roll(fn, 1, 1), (slice(0, -1), 0)), (np.roll(fn, 1, 1), (slice(1, None), 0))):
            acc[at[0]] += part
        for i in range(m):  # a station of no size is one point: it has one normal
            if np.ptp(rows[i], 0).max() < 1e-6:
                acc[i] = acc[i].sum(0)
        nm = acc / np.maximum(np.linalg.norm(acc, axis=2, keepdims=True), 1e-12)
        lo, hi = rows[..., 1].min(), rows[..., 1].max()
        for i in range(m - 1):
            base = sum(map(len, self.v))
            for j in (i, i + 1):
                u = ((rows[j][:, 1] - lo) / max(hi - lo, 1e-9))[:, None]
                q = cols[i]
                if j == i and i and cols[i - 1] == q:
                    base -= k
                    continue
                self.v.append(rows[j]), self.n.append(nm[j]), self.b.append(bone)
                self.c.append(srgb(q[0]) * (1 - u) + srgb(q[1]) * u if isinstance(q, tuple) else np.tile(srgb(q), (k, 1)))
            for x in range(k):
                y = (x + 1) % k
                for tri in ((x, y, k + y), (x, k + y, k + x)):
                    p = [np.vstack([rows[i], rows[i + 1]])[z] for z in tri]
                    if np.linalg.norm(np.cross(p[1] - p[0], p[2] - p[0])) > 1e-10:
                        self.t.append([base + z for z in (tri[::-1] if flip else tri)])
        self.tree = None
        return self

    def lathe(self, c, axis, prof, col, bone, seg=12, oval=(1, 1), warp=None, spin=0.0, up=None):
        """prof: (radius, height along axis) from one end to the other. oval stretches it along up and across."""
        F = frame(V(axis), up if up is not None else V(0, 1, 0) if abs(V(axis)[1]) < 0.8 * np.linalg.norm(axis) else V(0, 0, 1))
        a = (np.arange(seg) + spin) * 2 * np.pi / seg
        ring = np.outer(np.cos(a) * oval[0], F[:, 1]) + np.outer(np.sin(a) * oval[1], F[:, 2])
        rows = np.array([V(c) + F[:, 0] * h + ring * q for q, h in prof])
        heart = np.tile(np.mean([V(c) + F[:, 0] * h for _q, h in prof], 0), (len(prof), 1))
        if warp:
            rows, heart = warp(rows.reshape(-1, 3)).reshape(rows.shape), warp(heart)
        return self._grid(rows, col, bone, heart)

    def disc(self, c, axis, q, half, col, bone, seg=12):
        """A coin, a button: pillowed, so that it needs few triangles to catch the light."""
        return self.lathe(c, axis, [(0, -half), (q, -half * 0.5), (q, half * 0.5), (0, half)], col, bone, seg)

    def sweep(self, pts, radii, col, bone, seg=6, n=10, face=None, thin=1.0, smooth_=True):
        """A tube through pts, closed at both ends. face: the direction (or one a station) it is thin in, by the factor thin."""
        Q = bezier(pts, n) if smooth_ else np.array(pts, float)
        n = len(Q) - 1
        q = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(radii)), radii)
        T = np.gradient(Q, axis=0)
        f = np.tile(V(0, 0, 1) if face is None else face, (n + 1, 1)) if face is None or np.ndim(face) == 1 else np.array(face)
        a = (np.arange(seg) + 0.5) * 2 * np.pi / seg
        rows = []
        for i in range(n + 1):
            F = frame(T[i], f[i])
            rows.append(Q[i] + q[i] * (np.outer(np.cos(a), F[:, 2]) + np.outer(np.sin(a), F[:, 1]) * thin))
        rows = np.array([np.tile(Q[0], (seg, 1)), *rows, np.tile(Q[-1], (seg, 1))])
        col = [col[0], *col, col[-1]] if isinstance(col, list) else col
        return self._grid(rows, col, bone, np.array([Q[0], *Q, Q[-1]]))

    def mesh(self):
        return np.vstack(self.v), np.vstack(self.n), np.array(self.t)

    def field(self, p):
        """Signed distance to a cloud of points strewn over the triangles."""
        if self.tree is None:
            v, n, t = self.mesh()
            cloud, face = [], []
            for k in range(6):
                for l in range(6 - k):
                    w = V(k, l, 5 - k - l) / 5
                    cloud.append(np.einsum('i,tij->tj', w, v[t]))
                    face.append(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]))
            face = np.vstack(face)
            self.tree, self.face = cKDTree(np.vstack(cloud)), face / np.linalg.norm(face, axis=1, keepdims=True)
        d, i = self.tree.query(p)
        return d * np.where(np.einsum('ij,ij->i', p - self.tree.data[i], self.face[i]) < 0, -1, 1)

    def attributes(self, p, bones):
        W, at = np.zeros((len(p), len(bones))), 0
        for v, b in zip(self.v, self.b):
            for name, w in (self.skin(v) if self.skin else b(v) if callable(b) else b if isinstance(b, dict) else {b: 1.0}).items():
                W[at:at + len(v), bones.index(name)] += w
            at += len(v)
        return np.vstack(self.c), W / W.sum(1, keepdims=True)


_carve = mesh.surface
mesh.surface = lambda shell: shell.mesh() if isinstance(shell, Made) else _carve(shell)


def snap(shell, pts, off=0.0):
    """pts pulled onto a shell's surface, off metres above it, and the normals there."""
    p = np.atleast_2d(np.array(pts, float))
    for _ in range(12):
        n, g = shell.normal(p)
        p = p - n * np.clip((shell.field(p) - off) / np.maximum(g, 0.4), -0.03, 0.03)[:, None]
    return p, shell.normal(p)[0]


def front(shell, x, y, off=0.0):
    """The point where the shell faces a viewer straight ahead, off metres in front of it, and its normal there."""
    p = np.array([[x, y, 0.6]])
    for _ in range(60):
        p[0, 2] -= shell.field(p)[0] * 0.8
    n = shell.normal(p)[0][0]
    return p[0] + n * off, n


def ribbon(made, shell, path, width, thick, col, bone, n=14, off=0.0):
    """A strap or a trim laid on a shell along path."""
    p, nm = snap(shell, bezier(path, n), off + thick * 0.2)
    return made.sweep(p, [width / 2], col, bone, seg=4, face=nm, thin=thick / width, smooth_=False)


def grips(r):
    """One hinge for the four fingers of each hand, so a palm opens and closes. Call before hands()."""
    r.palm = {}
    for s, sg in (('_L', 1), ('_R', -1)):
        w, e = r.at('hand' + s), r.at('fore' + s)
        F = (w - e) / np.linalg.norm(w - e)
        T = V(0, 0, 1) - F * F[2]
        T /= np.linalg.norm(T)
        N = np.cross(F, T)
        N = N if N[0] * sg < 0 else -N
        r.palm[s] = (F, N, T)
        r.joint('grip' + s, 'hand' + s, w + F * 0.085 * r.hand)
    return r


def hands(made, r, colour, arm=((0.0, 0.056), (0.45, 0.060), (0.85, 0.043)), slim=1.0):
    """Forearms and big warm hands. arm: (how far from elbow to wrist, radius). Each finger is a piece of its own, so ink
    parts it from the next one."""
    a = (np.arange(10) + 0.5) * 2 * np.pi / 10
    for s in ('_L', '_R'):
        F, N, T = r.palm[s]
        k, w, e = r.hand, r.at('hand' + s), r.at('fore' + s)
        at = lambda f, n, t: w + (F * f + N * n + T * t) * k  # noqa: E731
        rows = [(e + (w - e) * u, q, q) for u, q in arm] + [(at(f, n, t), h * k, g * k) for f, n, t, h, g in
                ((-0.004, 0, 0, 0.0300 * slim, 0.0250 * slim), (0.026, 0.002, 0.003, 0.0400, 0.0265), (0.056, 0.002, 0.001, 0.0475, 0.0255),
                    (0.080, 0.001, 0, 0.0465, 0.0190), (0.092, 0, 0, 0.030, 0.008))]
        rows = [(rows[0][0], 0, 0), *rows, (rows[-1][0], 0, 0)]
        grid = np.array([c + np.outer(np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.85, T) * h + np.outer(np.sin(a), N) * g for c, h, g in rows])
        turn_ = lambda v, s=s, F=F, w=w: (lambda u: {'fore' + s: 1 - u, 'hand' + s: u})(smooth(-0.035, 0.030, (v - w) @ F))  # noqa: E731
        made._grid(grid, colour, turn_, np.array([c for c, _h, _g in rows]))
        for t, ln, q in ((0.0355, 0.92, 0.0165), (0.0120, 1.03, 0.0175), (-0.0125, 0.96, 0.0170), (-0.0355, 0.76, 0.0150)):
            q *= 0.5 + 0.5 * slim
            P = [at(0.066, 0, t * 0.94), at(0.088, 0.002, t), at(0.070 + 0.046 * ln, 0.007, t * 1.08), at(0.070 + 0.074 * ln, 0.023, t * 1.10),
                at(0.070 + 0.090 * ln, 0.039, t * 1.09), at(0.070 + 0.0945 * ln, 0.0455, t * 1.09)]
            made.sweep(P, V(0.95, 1.10, 1.06, 1.0, 0.86, 0.42) * q * k, colour, 'grip' + s, 6, 5, N, smooth_=False)
        P = [at(0.004, 0.006, 0.014), at(0.022, 0.012, 0.042), at(0.046, 0.020, 0.066), at(0.066, 0.024, 0.077), at(0.083, 0.024, 0.081), at(0.090, 0.023, 0.082)]
        made.sweep(P, V(0.021, 0.0245, 0.0205, 0.0200, 0.0165, 0.008) * k * (0.5 + 0.5 * slim), colour, 'hand' + s, 6, 5, N, smooth_=False)


def boots(made, r, shank, upper, sole, foot, stations, turn_out=0.12):
    """Shoes. shank: (radius, height) up the leg. stations: (z from the ankle, half width, height, lift off the ground)."""
    for s, sg in (('_L', 1), ('_R', -1)):
        o = r.at('foot' + s) * V(1, 0, 1)
        hold_ = lambda v, s=s: (lambda u: {'shin' + s: u, 'foot' + s: 1 - u})(smooth(0.075, 0.150, v[:, 1]))  # noqa: E731
        made.lathe(o, (0, 1, 0), [(0, shank[0][1]), *shank, (0, shank[-1][1])], upper, hold_, 9)
        for thick, grow, col in ((None, 1.0, foot), (0.026, 1.10, sole)):
            rows = []
            for z, w, h, y in stations:
                h = thick or h
                ring = V([[0.80, 0], [1.0, 0.16], [0.98, 0.45], [0.72, 0.84], [0.0, 1.0], [-0.72, 0.84], [-0.98, 0.45], [-1.0, 0.16],
                    [-0.80, 0]]) if not thick else V([[0.92, 0], [1, 0.4], [0.94, 1], [0, 1.0], [-0.94, 1], [-1, 0.4], [-0.92, 0]])
                rows.append([o + V((x * w * grow + z * turn_out) * sg, y + v * h + 0.002, z * (1.0 if grow == 1.0 else 1.03)) for x, v in ring])
            rows = np.array(rows)
            heart = rows.mean(1)
            made._grid(np.array([np.tile(heart[0], (rows.shape[1], 1)), *rows, np.tile(heart[-1], (rows.shape[1], 1))]), col, 'foot' + s,
                np.array([heart[0], *heart, heart[-1]]))


def tread(p, toe=0.15, heel=0.08):
    """Lift each foot by as much as its heel or its ball has sunk below the ground."""
    r = p.rig
    for s, sg in (('_L', 1), ('_R', -1)):
        R, o = p.world('foot' + s)
        down = min((o + R @ V(0, -r.at('foot' + s)[1], z))[1] for z in (-heel, toe))
        if down < 0:
            p.reach('thigh' + s, 'shin' + s, 'foot' + s, o - V(0, down, 0), (sg * 0.12, 0, 1), R)
    return p


def turn(p, joint, axis, deg):
    """Turn a joint about an axis of the rest pose."""
    x, y, z = V(axis) / np.linalg.norm(axis)
    a = np.radians(deg)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    i = p.rig.i(joint)
    p.R[i] = (np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K) @ p.R[i]
    return p


def hold(p, s, at, fingers, palm, pole=(0.6, -0.5, -0.6), curl=0.0, on='chest'):
    """Put hand s ('_L' or '_R') at a place in the rest frame of `on` (None: the world), its fingers pointing along
    `fingers` and its palm facing `palm`. curl closes the fingers, in degrees; pole is where the elbow goes (+x: outward)."""
    r, sg = p.rig, 1 if s == '_L' else -1
    R, o = p.world(on) if on else (np.eye(3), np.zeros(3))
    rest = r.at(on) if on else np.zeros(3)
    F, N, _ = r.palm[s]
    world = R @ frame(V(fingers) / np.linalg.norm(fingers), V(palm)) @ frame(F, N).T
    CR = p.world('chest')[0]
    p.reach('arm' + s, 'fore' + s, 'hand' + s, o + R @ (V(at) - rest), CR @ V(pole[0] * sg, pole[1], pole[2]), world)
    return turn(p, 'grip' + s, np.cross(F, N), curl)


def eyes(sh, head, r, x, y, rx, ry, iris, skin, lash, tilt=6, dark='#231A1C'):
    """Two big painted eyes on the head's surface and, behind the brow, the lids that shut() brings down over them. iris is a
    pair: its colour at the foot of the eye and at the top."""
    e, l = Made('eyes', kind='face', ao=0.0, light=0.0), Made('lids', kind='face', ao=0.0, light=0.35)
    r.lids = {}
    for s, sg in (('_L', 1), ('_R', -1)):
        c, n = front(head, x * sg, y)
        n = (n + V(0, 0, 0.6)) / np.linalg.norm(n + V(0, 0, 0.6))
        up = rot(0, 0, -tilt * sg) @ V(0, 1, 0)
        F = frame(n, up)
        at = lambda u, v, w: c + F[:, 1] * v * ry + F[:, 2] * u * rx + n * w  # noqa: E731
        dome = lambda q: 0.0075 * (1 - q * q) + 0.0005  # noqa: E731
        put = lambda sh_, o, sx, sy, prof, col, bone, seg: sh_.lathe(o, n, prof, col, bone, seg, (sy, sx), up=up)  # noqa: E731
        put(e, c, rx, ry, [(1.04, -0.012), (1, 0.0005), (0.80, dome(0.80)), (0.42, dome(0.42)), (0, dome(0))], [dark, dark, iris, dark], 'head', 14)
        put(e, at(-0.30 * 1, 0.42, dome(0.5) + 0.0012), rx * 0.32, ry * 0.27, [(1, 0), (0, 0.0015)], '#FFFFFF', 'head', 8)
        put(e, at(0.34, -0.44, dome(0.55) + 0.0012), rx * 0.16, ry * 0.12, [(1, 0), (0, 0.0010)], '#FFFFFF', 'head', 6)
        away = V(0, ry * 0.6, 0) - n * 0.045
        o = c + away
        put(l, o, rx * 1.22, ry * 1.12, [(1.05, -0.012), (0.95, 0.004), (0.6, 0.0115), (0, 0.0145)], skin, 'lid' + s, 10)
        l.sweep([at(u, 0.20 - 0.62 * u * u, 0.0155 - 0.0105 * u * u) + away for u in (-1.12, -0.6, 0, 0.6, 1.12)], [0.0018, 0.0046, 0.0054, 0.0046, 0.0018],
            lash, 'lid' + s, 4, 6, n)
        r.joint('lid' + s, 'head', o)
        r.lids[s] = -away
    sh += [e, l]
    return e


def shut(p, amount):
    """Close the eyes: 0 open, 1 a contented curve."""
    for s, d in p.rig.lids.items():
        a = np.clip(amount, 0, 1)
        p.move('lid' + s, *(d * V(1, a, 1) * (1 if a > 0.02 else 0) + V(0, 0.55 * abs(d[1]) * (1 - a), 0) * (a > 0.02)))
    return p


def blink(t, *at, width=0.022):
    """1 at each time in `at`, 0 a moment to either side."""
    return max(np.clip(1.4 - abs(t - a) / width, 0, 1) for a in at)


def dip(t, a, b, c, d):
    """0 before a, 1 from b to c, 0 after d."""
    return ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)))


# --- Bram -------------------------------------------------------------------------------------------------------------
SKIN, ROSE, HAIR, TEAL, TEAL2, SAFF, GOLD, RED = '#E3A67E', '#DE7C62', '#7C4426', '#2F8478', '#226259', '#EDBB55', '#F2C14A', '#C23B3A'
LEATHER, HAT, TROUSER, BOOT, CREAM = '#95622F', '#A8713A', '#6C566E', '#5B3A28', '#F2E3C2'
SCALE, WALK_MPS, WALK_S = 1.10, 0.65, 0.96
BELLY = V(0, 0.865, 0.085)


def torso(p):
    y = p[:, 1]
    low, high = 1 - smooth(0.60, 0.80, y), smooth(0.90, 1.14, y)
    b = 0.85 * np.exp(-(((p - V(0, 0.86, 0.26)) / V(0.30, 0.22, 0.26)) ** 2).sum(1))
    return {'hips': low * (1 - b), 'chest': high * (1 - b), 'spine': np.clip(1 - low - high, 0, 1) * (1 - b), 'belly': b}


def bones():
    r = folk_rig(hips=0.62, chest=1.06, neck=1.26, head=1.32, shoulder=0.245, hip=0.125, elbow=(0.455, 1.02), wrist=(0.60, 0.80), knee=0.35, ankle=0.085)
    r.hand = 1.32
    grips(r)
    r.joint('belly', 'spine', (0, 0.90, 0.10))
    r.joint('hat', 'head', (0, 1.63, 0))
    r.chain('feather', 'hat', [(0.165, 1.69, 0.02), (0.27, 1.85, -0.04), (0.33, 1.98, -0.14)], spring=(0.35, 0.25, 1))
    r.joint('pack', 'chest', (0, 1.08, -0.24))
    r.chain('lantern', 'pack', [(0.50, 1.79, -0.36), (0.50, 1.66, -0.36)], spring=(0.12, 0.12, 9))
    r.chain('pan', 'pack', [(-0.375, 1.23, -0.40), (-0.385, 1.08, -0.40)], spring=(0.15, 0.15, 9))
    r.joint('coin', 'hips', (0.27, 0.66, 0.20))
    return r


def body(r, sh):
    hips = Shell('trousers', 0.012, 320, soft=0.05)
    hips.add(ell((0, 0.62, 0.02), (0.235, 0.13, 0.20)), TROUSER, 'hips', 0.04)
    hips.add(cone((0.125, 0.56, 0.01), (0.142, 0.37, 0.012), 0.128, 0.122), TROUSER, 'thigh_L', 0.05, sym=True)
    hips.add(cone((0.142, 0.37, 0.012), (0.145, 0.30, 0.0), 0.122, 0.108), TROUSER, 'shin_L', 0.04, sym=True)
    sh.append(hips)
    boot = Made('boots')
    boots(boot, r, [(0.066, 0.060), (0.069, 0.110), (0.080, 0.215), (0.105, 0.222), (0.112, 0.248), (0.100, 0.272)], [BOOT] * 3 + [LEATHER] * 4, '#3E2A20', BOOT,
          [(-0.082, 0.040, 0.070, 0.0), (-0.066, 0.062, 0.100, 0), (0.0, 0.070, 0.132, 0), (0.070, 0.079, 0.118, 0), (0.130, 0.078, 0.105, 0),
              (0.180, 0.058, 0.080, 0.012), (0.212, 0.032, 0.052, 0.046), (0.222, 0.012, 0.024, 0.090)])
    sh.append(boot)

    shirt = Worn('shirt', 0.012, 160, skin=torso)
    shirt.add(ell(BELLY, (0.312, 0.295, 0.300)), SAFF, 'spine', 0.05)
    shirt.add(ell((0, 1.11, 0.015), (0.245, 0.185, 0.190)), SAFF, 'spine', 0.10)
    shirt.add(torus((0, 1.265, 0.012), 0.088, 0.030), CREAM, 'chest', 0.02)
    sh.append(shirt)
    vest = Worn('waistcoat', 0.011, 530, skin=torso)
    vest.add(ell(BELLY, (0.338, 0.318, 0.326)), TEAL, 'spine', 0.05)
    vest.add(ell((0, 1.105, 0.012), (0.268, 0.200, 0.212)), TEAL, 'spine', 0.10)
    vest.add(cone((0.10, 0.70, 0.19), (0.115, 0.605, 0.235), 0.09, 0.028, flat=((0, 0.2, 1), 0.7)), TEAL, 'spine', 0.05, sym=True)
    vest.cut(plane((0, 0.665, 0), (0, 1, 0.42)), 0.02, TEAL2)
    # The front hangs open in a V above the belly and springs apart again under it.
    vest.cut(Prim(lambda p: np.maximum(np.abs(p[:, 0]) - 0.004 - 0.40 * np.maximum(p[:, 1] - 1.00, 0) - 0.34 * np.maximum(0.76 - p[:, 1], 0), -p[:, 2]) * 0.9,
        (0, 1, 0.3), 1), 0.006, TEAL2)
    vest.cut(ell((0.275, 1.19, 0.01), (0.085, 0.13, 0.115)), 0.02, TEAL2, sym=True)
    sh.append(vest)
    trim = Made('gold trim', skin=torso, light=0.6)
    for sg in (1, -1):
        ribbon(trim, vest, [(0.128 * sg, 1.27, 0.12), (0.075 * sg, 1.15, 0.22), (0.018 * sg, 1.01, 0.34), (0.018 * sg, 0.88, 0.42), (0.020 * sg, 0.76, 0.40),
                            (0.065 * sg, 0.635, 0.29), (0.14 * sg, 0.60, 0.25)], 0.036, 0.019, GOLD, None, 14)
    for y in (0.985, 0.895, 0.805):
        c, n = snap(vest, (-0.052, y, 0.5), 0.004)
        trim.disc(c[0], n[0], 0.027, 0.014, GOLD, None, 8)
    P_ = snap(vest, [(-0.05, 0.895, 0.5), (0.03, 0.835, 0.5), (0.13, 0.835, 0.45), (0.205, 0.905, 0.40)], 0.006)[0]  # a watch chain
    trim.sweep(P_, [0.0075], GOLD, None, 4, 9)
    trim.disc(P_[-1], snap(vest, P_[-1])[1][0], 0.034, 0.010, GOLD, None, 10)
    sh.append(trim)
    scarf = Shell('neckerchief', 0.009, 190, soft=0.03)
    scarf.add(torus((0, 1.268, 0.018), 0.103, 0.036), RED, 'chest', 0.01)
    scarf.add(ell((0.012, 1.225, 0.142), (0.032, 0.027, 0.026)), RED, 'chest', 0.01)
    scarf.add(curve([(0.02, 1.215, 0.150), (0.052, 1.165, 0.178), (0.060, 1.105, 0.215)], [0.018, 0.034, 0.020], 6, flat=((0, 0.3, 1), 0.5)), RED, 'chest', 0.006)
    scarf.add(curve([(0.00, 1.215, 0.150), (-0.028, 1.165, 0.180), (-0.024, 1.125, 0.205)], [0.018, 0.031, 0.018], 6, flat=((0, 0.3, 1), 0.5)), RED, 'chest', 0.006)
    sh.append(scarf)
    sash = Worn('sash', 0.010, 200, skin=lambda p: {'hips': np.ones(len(p))})
    sash.add(torus((0, 0.625, 0.030), 0.225, 0.046, squash=0.92), RED, 'hips', 0)
    sash.add(ell((-0.13, 0.615, 0.225), (0.050, 0.045, 0.036)), RED, 'hips', 0.012)
    for x, y, z in ((-0.185, 0.425, 0.232), (-0.115, 0.455, 0.250)):
        sash.add(curve([(-0.13, 0.61, 0.235), ((x - 0.13) / 2, 0.53, 0.262), (x, y, z)], [0.022, 0.036, 0.044], 6, flat=((0, 0, 1), 0.36)), RED, 'hips', 0.008)
    sh.append(sash)
    purse = Shell('purse', 0.008, 190)
    purse.add(ell((0.262, 0.535, 0.190), (0.078, 0.082, 0.072)), LEATHER, 'hips', 0.02)
    purse.add(cone((0.262, 0.60, 0.190), (0.262, 0.635, 0.190), 0.034, 0.048), LEATHER, 'hips', 0.02)
    purse.cut(ell((0.262, 0.655, 0.190), (0.040, 0.026, 0.040)), 0.004, '#4A2E1A')
    purse.add(torus((0.262, 0.607, 0.190), 0.036, 0.010), GOLD, 'hips', 0.002)
    sh.append(purse)
    money = Made('money', light=0.5, ao=0.5)
    for x, z, a in ((0.246, 0.180, 30), (0.280, 0.192, -35), (0.262, 0.214, 80)):
        money.disc((x, 0.650, z), rot(60, a, 0) @ V(0, 1, 0), 0.028, 0.006, GOLD, 'hips', 8)
    money.disc(r.at('coin'), (0, 1, 0), 0.040, 0.0080, GOLD, 'coin', 12)
    sh.append(money)

    sl = Shell('sleeves', 0.011, 420, soft=0.045)
    sl.add(cone((0.235, 1.195, 0.0), (0.335, 1.115, 0.0), 0.090, 0.108), SAFF, 'arm_L', 0.05, sym=True)
    sl.add(cone((0.335, 1.115, 0.0), (0.425, 1.045, 0.0), 0.108, 0.094), SAFF, 'arm_L', 0.05, sym=True)
    sl.add(ell((0.462, 1.005, 0.0), (0.084, 0.084, 0.084)), SAFF, 'fore_L', 0.05, sym=True)
    sl.add(torus((0.492, 0.965, 0.008), 0.064, 0.025, axis=(0.145, -0.22, 0.02)), CREAM, 'fore_L', 0.006, sym=True)
    sh.append(sl)
    arm = Made('arms', ao=0.8)
    hands(arm, r, SKIN)
    sh.append(arm)
    return vest


def face(r, sh):
    h = Shell('head', 0.0085, 620, soft=0.03, ao=0.6)
    h.add(ell((0, 1.485, 0.010), (0.166, 0.165, 0.165)), SKIN, 'head', 0.05)
    h.add(ell((0, 1.415, 0.035), (0.158, 0.110, 0.140)), SKIN, 'head', 0.06)
    h.add(ell((0.088, 1.452, 0.128), (0.060, 0.050, 0.050)), SKIN, 'head', 0.03, sym=True)
    h.add(cone((0, 1.530, 0.158), (0, 1.476, 0.205), 0.022, 0.048), SKIN, 'head', 0.02)
    h.add(ell((0.036, 1.466, 0.192), (0.024, 0.021, 0.024)), SKIN, 'head', 0.014, sym=True)
    h.add(cone((0.030, 1.580, 0.140), (0.100, 1.582, 0.112), 0.022, 0.020), SKIN, 'head', 0.03, sym=True)
    h.add(ell((0.174, 1.478, 0.0), (0.024, 0.048, 0.036), rot(0, 24, -10)), SKIN, 'head', 0.012, sym=True)
    h.cut(ell((0.196, 1.480, 0.018), (0.012, 0.026, 0.018), rot(0, 24, -10)), 0.012, ROSE, sym=True)
    h.add(cone((0, 1.24, 0.0), (0, 1.36, 0.0), 0.090, 0.095), SKIN, 'neck', 0.03)
    h.paint(ball((0, 1.470, 0.230), 0.042), ROSE, 0.05, 0.75)
    h.paint(ell((0.102, 1.446, 0.165), (0.040, 0.030, 0.045)), ROSE, 0.05, 0.75, sym=True)
    sh.append(h)
    eyes(sh, h, r, 0.071, 1.531, 0.0250, 0.0350, ('#B9793F', '#4A2C1C'), '#DA9C74', '#5A2F1C')
    mouth = Shell('mouth', 0.0045, 80, kind='face', ao=0.4)
    mouth.add(ell((0, 1.352, 0.184), (0.052, 0.034, 0.034)), '#6E1F26', 'head', 0)
    mouth.paint(ell((0, 1.332, 0.204), (0.032, 0.016, 0.03)), '#E0756C', 0.008)
    mouth.add(box((0, 1.372, 0.204), (0.036, 0.012, 0.012), 0.006, rot(0, 0, 0)), '#FFF6E4', 'head', 0)
    sh.append(mouth)
    beard = Shell('beard', 0.0085, 500, soft=0.05)
    beard.add(ell((0, 1.325, 0.062), (0.150, 0.095, 0.120)), HAIR, 'head', 0.03)
    beard.add(cone((0.156, 1.500, 0.010), (0.142, 1.390, 0.045), 0.026, 0.046), HAIR, 'head', 0.04, sym=True)
    # Five fat locks, combed to the middle and turned up at the tip.
    for x, y, z, q in ((0.0, 1.175, 0.198, 0.050), (0.062, 1.205, 0.186, 0.044), (-0.062, 1.200, 0.186, 0.044), (0.118, 1.250, 0.138, 0.040),
        (-0.118, 1.245, 0.138, 0.040)):
        beard.add(curve([(x * 1.05, 1.350, 0.115 - abs(x) * 0.4), (x * 1.12, 1.285, 0.168 - abs(x) * 0.35), (x * 0.92, y + 0.015, z), (x * 0.80, y + 0.012, z + 0.022)],
                        [q * 0.9, q, q * 0.62, 0.006], 8), HAIR, 'head', 0.008)
    beard.cut(ell((0, 1.356, 0.194), (0.056, 0.037, 0.055)), 0.012, '#5E2F1A')
    beard.paint(ell((0, 1.19, 0.20), (0.10, 0.045, 0.06)), '#9A5C34', 0.05, 0.6)
    sh.append(beard)
    tash = Made('moustache', light=0.8)
    for sg in (1, -1):
        tash.sweep([(x * sg, y, z) for x, y, z in ((0.004, 1.414, 0.226), (0.050, 1.396, 0.238), (0.102, 1.384, 0.216), (0.158, 1.400, 0.180), (0.187, 1.438, 0.160),
                                                    (0.172, 1.472, 0.160), (0.146, 1.466, 0.168), (0.148, 1.446, 0.174))],
                   [0.020, 0.034, 0.033, 0.025, 0.018, 0.014, 0.011, 0.007], ('#7F4727', '#A5673D'), 'head', 7, 14)
    sh.append(tash)
    brow = Made('brows', light=0.8)
    for sg, up in ((1, 0.010), (-1, 0.0)):
        c = [front(h, x * sg, y + up, 0.007)[0] for x, y in ((0.030, 1.577), (0.070, 1.594), (0.116, 1.572))]
        brow.sweep(c, [0.010, 0.0185, 0.017, 0.005], HAIR, 'head', 5, 5)
    sh.append(brow)
    hair = Shell('hair', 0.010, 150, soft=0.05)
    hair.add(without(ell((0, 1.475, -0.020), (0.186, 0.165, 0.180)), plane((0, 0, 0.0), (0, 0.25, -1))), HAIR, 'head', 0.02)
    hair.cut(plane((0, 1.565, 0), (0, -1, 0)), 0.02)
    for x in (-0.14, -0.05, 0.05, 0.14):
        hair.add(curve([(x, 1.42, -0.165 + abs(x) * 0.35), (x * 1.15, 1.335, -0.185 + abs(x) * 0.35), (x * 1.35, 1.325, -0.225 + abs(x) * 0.35)],
            [0.048, 0.036, 0.008], 6), HAIR, 'head', 0.012)
    sh.append(hair)

    # The hat: pinned up over the left ear by its feather, drooping over the right, its crown gone soft.
    def slouch(p):
        x, y, z = p[:, 0], p[:, 1] - 1.622, p[:, 2]
        rr, a = np.hypot(x, z), np.arctan2(x, z)
        u = np.clip((rr - 0.15) / 0.17, 0, 1.2) * (y < 0.05)
        up = 0.034 + 0.080 * np.sin(a) + 0.036 * np.cos(2 * a) + 0.016 * np.sin(3 * a + 1.0) + 0.026 * np.cos(a)
        k = np.clip(y / 0.2, 0, 1.4)
        q = np.stack([x * (1 - 0.05 * u * np.cos(a)) - 0.045 * k * k, y + up * u ** 1.7 - 0.032 * k * np.sin(a + 0.5) * rr / 0.12, z * 0.97 - 0.02 * k], 1)
        return q + V(0, 1.622, 0)
    hat = Made('hat', light=0.8)
    hat.lathe((0, 1.622, -0.003), (0, 1, 0), [(0.150, 0.075), (0.166, 0.0), (0.245, -0.010), (0.315, -0.010), (0.324, 0.002), (0.313, 0.012), (0.240, 0.010),
        (0.178, 0.018), (0.171, 0.036),
                                             (0.163, 0.088), (0.152, 0.150), (0.128, 0.215), (0.080, 0.248), (0.034, 0.226), (0, 0.214)],
              ['#7D5228', '#8F6030', '#8F6030', HAT, HAT, HAT, HAT, RED, RED, HAT, HAT, HAT, HAT, HAT], 'hat', 20, warp=slouch)
    hat.disc((0.170, 1.700, 0.040), (1, 0.10, 0.25), 0.034, 0.013, GOLD, 'hat', 10)
    sh.append(hat)
    f = Made('feather', light=0.8)
    P_ = [(0.172, 1.690, 0.040), (0.235, 1.810, 0.000), (0.300, 1.930, -0.070), (0.335, 2.010, -0.170), (0.315, 2.015, -0.285)]
    blade = lambda q: {f'feather{i}': w for i, w in enumerate((1 - smooth(1.76, 1.86, q[:, 1]), smooth(1.76, 1.86, q[:, 1]) * (1 - smooth(-0.03, -0.16,
        q[:, 2])), smooth(-0.03, -0.16, q[:, 2])))}  # noqa: E731
    f.skin = blade
    f.sweep(P_, [0.007, 0.022, 0.050, 0.060, 0.056, 0.046, 0.004], [CREAM] + [RED] * 8 + [CREAM] * 3, None, 6, 12, (0.75, 0.05, 0.45), 0.20)
    f.sweep(P_, [0.012, 0.012, 0.010, 0.003], CREAM, None, 4, 8)
    sh.append(f)
    return h


def pack(r, sh, vest):
    b = Shell('pack', 0.013, 230)
    b.add(box((0, 1.055, -0.415), (0.255, 0.245, 0.155), 0.07, taper=-0.06), LEATHER, 'pack', 0)
    b.add(box((0, 1.225, -0.420), (0.268, 0.095, 0.170), 0.065), '#B07A40', 'pack', 0.004)
    b.add(box((0.135, 0.965, -0.570), (0.085, 0.085, 0.045), 0.03), '#B07A40', 'pack', 0.006)
    b.add(box((-0.12, 0.965, -0.565), (0.030, 0.13, 0.025), 0.010), BOOT, 'pack', 0.003)
    sh.append(b)
    rolls = Made('rolls', light=0.7)
    for c, ax, q, half, col, col2, stripes in (((0.01, 1.420, -0.415), (1, 0.03, 0.02), 0.108, 0.405, RED, GOLD, (-0.300, 0.300)),
                                               ((-0.03, 1.605, -0.440), (1, -0.07, -0.05), 0.088, 0.335, '#5068B4', CREAM, (-0.245, 0.245)),
                                               ((0.0, 0.735, -0.390), (1, 0.0, 0.0), 0.080, 0.310, '#5F9A78', CREAM, (-0.18, 0.18)),
                                               ((-0.235, 1.60, -0.565), (-0.20, 1, -0.06), 0.070, 0.520, GOLD, RED, (0.26, 0.40))):
        # The wound end shows its layers.
        prof, cols = [(0, -half - 0.010), (q * 0.40, -half - 0.010), (q * 0.70, -half), (q * 0.86, -half - 0.010), (q, -half + 0.006)], [col, col2, col, col]
        for u in stripes:
            prof += [(q + 0.002, u - 0.022), (q + 0.002, u + 0.022)]
            cols += [col, col2]
        rolls.lathe(c, ax, prof + [(a_, -h) for a_, h in prof[4::-1]], cols + [col, col, col, col2, col], 'pack', 9)
    sh.append(rolls)
    gear = Made('gear', light=0.7)
    gear.sweep([(0.22, 1.20, -0.52), (0.245, 1.60, -0.50), (0.300, 1.88, -0.44), (0.420, 1.945, -0.38), (0.500, 1.850, -0.36)],
        [0.020, 0.018, 0.016, 0.014, 0.012], '#8A5C36', 'pack', 5, 9)
    L = V(0.500, 1.68, -0.36)
    gear.sweep([L + V(x, y, 0) for x, y in ((0, 0.115), (0.026, 0.135), (0, 0.168), (-0.026, 0.135), (0, 0.115))], [0.007], GOLD, 'lantern0', 3, 6)
    gear.lathe(L, (0, 1, 0), [(0, 0.128), (0.018, 0.122), (0.030, 0.098), (0.074, 0.062), (0.074, 0.050), (0.0, 0.044)], GOLD, 'lantern0', 6)
    gear.lathe(L, (0, 1, 0), [(0, -0.066), (0.062, -0.066), (0.072, -0.076), (0.072, -0.096), (0.050, -0.106), (0, -0.106)], GOLD, 'lantern0', 6)
    for a in range(6):
        d = rot(0, 60 * a, 0) @ V(0, 0, 0.060)
        gear.sweep([L + d + V(0, 0.05, 0), L + d + V(0, -0.072, 0)], [0.0075], GOLD, 'lantern0', 3, 1)
    K = V(-0.385, 1.02, -0.40)
    gear.lathe(K, (-1, 0, 0), [(0, -0.030), (0.090, -0.030), (0.112, -0.018), (0.124, 0.030), (0.114, 0.032), (0.100, -0.008), (0, -0.012)],
        ['#B9643A'] * 3 + ['#EBA56A'] * 3, 'pan0', 12)
    gear.sweep([K + V(0, 0.11, 0), K + V(0, 0.27, 0)], [0.017, 0.013, 0.018], '#55505E', 'pan0', 5, 3, (1, 0, 0), 0.6)
    T = V(0.075, 1.735, -0.44)
    gear.lathe(T, (0, 1, 0), [(0, -0.055), (0.070, -0.050), (0.106, 0.0), (0.090, 0.046), (0.106, 0.056), (0.098, 0.066), (0.050, 0.090), (0.014, 0.096),
        (0.022, 0.112), (0, 0.124)],
               ['#CE7A44'] * 3 + ['#EBA56A'] * 4 + [GOLD] * 2, 'pack', 10)
    sh.append(gear)
    glow = Made('lantern light', kind='glow')
    glow.lathe(L, (0, 1, 0), [(0, -0.066), (0.040, -0.066), (0.052, -0.02), (0.046, 0.04), (0, 0.046)], ('#FFE9A0', '#FFB93A'), 'lantern0', 6, spin=0.5)
    sh.append(glow)
    straps = Made('straps', skin=torso)
    for sg in (1, -1):
        ribbon(straps, vest, [(0.17 * sg, 1.20, -0.20), (0.165 * sg, 1.285, -0.06), (0.170 * sg, 1.255, 0.10), (0.200 * sg, 1.11, 0.22),
            (0.255 * sg, 0.95, 0.24), (0.315 * sg, 0.86, 0.10),
                              (0.24 * sg, 0.86, -0.20)], 0.082, 0.026, '#7A4E34', None, 13, 0.002)
    sh.append(straps)


def make():
    r = bones()
    sh = []
    vest = body(r, sh)
    face(r, sh)
    pack(r, sh, vest)
    BRIM = V(-0.290, 1.612, 0.060)  # where the right hand takes the hat

    def strap_hand(p, dy=0.0):
        return hold(p, '_L', V(0.245, 1.070 + dy, 0.285), (-0.80, 0.52, 0.22), (-0.25, -0.2, -1), pole=(1, -0.7, 0.1), curl=74)

    def pat_hand(p, lift=0.0, dx=0.0):
        return hold(p, '_R', V(-0.265 + dx, 0.905, 0.375 + lift), (0.80, 0.10, 0.42 + lift * 3), (0.42, -0.05, -0.9), pole=(1, -0.45, -0.1), curl=-14)

    def ease_in_place(p, t, sway=1.0):
        """The weight he carries, the breath that moves it."""
        b = wave(t, 2)
        p.move('hips', x=0.028 * sway * wave(t, 1), y=-0.030 + 0.004 * b - 0.006 * abs(wave(t, 1)))
        p.rot('hips', 2, 4 * sway * wave(t, 1), -2.4 * sway * wave(t, 1)).rot('spine', 2, 0, 1.6 * sway * wave(t, 1))
        p.rot('chest', 4 - 1.2 * b, 0, 1.6 * sway * wave(t, 1, -0.04)).move('belly', y=0.005 * b, z=0.009 * b)
        p.rot('pack', 1.5 * b, 0, -1.5 * sway * wave(t, 1, -0.1)).rot('hat', 0, 0, 1.0 * wave(t, 1, -0.1))
        return p

    def idle(t):
        p = ease_in_place(Pose(r), t)
        look = keys(t, (0, 0), (0.10, 0), (0.22, 1), (0.40, 1), (0.52, -0.7), (0.62, -0.7), (0.76, 0), (1, 0))
        pat = dip(t, 0.66, 0.70, 0.88, 0.94)
        p.rot('neck', -2, 6 * look, 0).rot('head', -4 + 1.5 * wave(t, 2, -0.1) + 5 * pat, 16 * look, 3 * look + 4 * pat)
        beat = pat * max(0, np.sin((t - 0.68) * 2 * np.pi * 9))
        p.move('belly', z=-0.012 * pat * (1 - beat), y=0.006 * pat * beat)
        strap_hand(p, 0.004 * wave(t, 2))
        pat_hand(p, 0.045 * beat + 0.006 * wave(t, 2))
        return shut(stand(r, p, 0.012, 16), max(blink(t, 0.12, 0.47, 0.565), 1.2 * dip(t, 0.70, 0.735, 0.87, 0.90)))

    def walk(t):
        p = Pose(r)
        gait(r, p, t, stride_for(WALK_MPS / SCALE, WALK_S), lift=0.085, bob=0.024, sway=0.034, roll=5.5, twist=9, width=0.012, toe_out=14)
        p.move('hips', y=-0.012).rot('chest', 5).rot('neck', -2)
        p.rot('head', -3 + 2.5 * wave(t, 2, 0.35), -3 * wave(t, 1, 0.25), -3.5 * wave(t, 1, 0.02))
        # Belly and pack each arrive a beat late.
        p.move('belly', y=-0.016 * np.cos(4 * np.pi * (t - 0.17))).rot('pack', 2.2 * wave(t, 2, 0.30), 0, 4 * wave(t, 1, -0.08)).rot('hat', 1.5 * wave(t, 2, 0.4))
        strap_hand(p, 0.006 * wave(t, 2, 0.2))
        s = wave(t, 1, 0.25)
        hold(p, '_R', V(-0.475 - 0.02 * s, 0.800 + 0.045 * abs(s), 0.075 + 0.20 * s), (-0.35, -0.9, 0.25 + 0.55 * s), (0.9, -0.35, 0.1), pole=(0.8, -0.2, -0.8), curl=8)
        return shut(tread(p), blink(t, 0.5, width=0.05))

    def wave_(t):
        # Off comes the hat, down goes the belly, and the other arm throws the shop door open.
        p = ease_in_place(Pose(r), 0)
        grab, up, bow = dip(t, 0.02, 0.18, 0.84, 1.0), dip(t, 0.20, 0.38, 0.64, 0.82), dip(t, 0.24, 0.46, 0.56, 0.78)
        flourish = wave(max(0, t - 0.36), 3) * dip(t, 0.34, 0.42, 0.56, 0.64)
        p.move('hips', y=-0.035 * bow + 0.018 * dip(t, 0.12, 0.24, 0.26, 0.4), z=-0.045 * bow).rot('hips', 8 * bow, 6 * bow)
        p.rot('spine', 7 * bow - 3 * dip(t, 0.1, 0.22, 0.24, 0.36)).rot('chest', 9 * bow, 7 * bow, 3 * bow).rot('neck', -6 * bow).rot('head', -8 * bow - 4 * up,
            -4 * bow, 9 * up)
        p.move('belly', y=-0.012 * wave(t, 2) * up).rot('pack', -4 * wave(t, 1.5) * up)
        p.move('hat', x=-0.085 * up, y=0.135 * up, z=0.03 * up).rot('hat', -14 * up, -8 * up, (-26 - 8 * flourish) * -up)
        HR, hp = p.world('hat')
        rest = V(-0.265, 0.905, 0.375)
        CR, cp = p.world('chest')
        a = cp + CR @ (rest - r.at('chest'))
        b = hp + HR @ (BRIM + V(-0.075, -0.045, 0.02) - r.at('hat'))
        mid = V(-0.16, 0.04, 0.10) * np.sin(np.pi * grab)
        F = V(0.80, 0.10, 0.42) * (1 - grab) + HR @ V(0.62, 0.50, 0.10) * grab
        N = V(0.42, -0.05, -0.9) * (1 - grab) + HR @ V(0.5, -0.45, -0.75) * grab
        hold(p, '_R', a * (1 - grab) + b * grab + mid, F, N, pole=(1, -0.6 + 0.3 * grab, -0.1), curl=-14 + 54 * grab, on=None)
        o = dip(t, 0.16, 0.42, 0.66, 0.96)
        hold(p, '_L', V(0.245, 1.070, 0.285) * (1 - o) + V(0.66, 1.02, 0.22) * o + V(0.02, -0.02, 0.16) * np.sin(np.pi * o),
            V(-0.80, 0.52, 0.22) * (1 - o) + V(0.85, 0.10, 0.35) * o,
             V(-0.25, -0.2, -1) * (1 - o) + V(-0.10, 0.95, 0.35) * o, pole=(1, -0.7, -0.4 * o), curl=74 * (1 - o) - 10 * o)
        return shut(stand(r, p, 0.012, 16), dip(t, 0.26, 0.36, 0.62, 0.72))

    def work(t):
        # He weighs a coin in his palm, spins it up past his nose, and knows its worth when it lands.
        p = ease_in_place(Pose(r), t, 0.7)
        toss = keys(t, (0, 0), (0.30, 0), (0.38, -1, ease_in), (0.44, 0.9, ease_in), (0.56, 0.35), (0.68, 0.1), (0.72, -0.75, ease_out), (0.84, 0.12), (1, 0))
        air = np.clip((t - 0.44) / 0.26, 0, 1)
        fly = 4 * air * (1 - air)
        weigh = dip(t, 0.02, 0.10, 0.22, 0.30) * wave(t, 6)
        p.rot('chest', -2 * toss, -7).rot('spine', 0, -4)
        p.rot('neck', -4 * fly, -5).rot('head', 6 - 20 * fly - 2 * weigh, -13, -5 + 5 * fly + 6 * dip(t, 0.74, 0.82, 0.92, 1.0))
        p.move('belly', y=0.014 * toss)
        palm = V(-0.215, 1.045 + 0.075 * toss + 0.012 * weigh, 0.440 + 0.01 * toss)
        hold(p, '_R', palm, (0.42, 0.10, 0.90), (0.12, 1, -0.10), pole=(1, -0.8, -0.3), curl=-2 + 10 * (1 - fly))
        R, o = p.world('hand_R')
        F, N, T = r.palm['_R']
        spot = o + R @ ((F * 0.058 + N * 0.030) * r.hand)
        spot = spot + V(0.0, 0.46 * fly, -0.02 * fly)
        HR, hp = p.world('hips')
        p.T[r.i('coin')] = HR.T @ (spot - hp) - r.offset(r.i('coin'))
        p.R[r.i('coin')] = HR.T @ (rot(360 * 4 * air, 0, 0) @ R @ frame(np.cross(F, N), N) if 0 < air < 1 else R @ frame(np.cross(F, N), N))
        present = dip(t, 0.70, 0.84, 0.92, 1.0) * 0.6
        hold(p, '_L', V(0.40, 0.98, 0.33) * (1 - present) + V(0.60, 1.04, 0.24) * present + V(0, 0.01 * wave(t, 2), 0), (0.45 + 0.4 * present, 0.05, 0.85),
            (-0.12, 1, 0.1), pole=(1, -0.8, -0.3), curl=4)
        return shut(stand(r, p, 0.012, 16), max(blink(t, 0.26), 1.2 * dip(t, 0.76, 0.79, 0.90, 0.93)))

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'wave', 1.6, wave_), bake(r, 'work', 2.8, work, True)]
    return Character('hub-merchant', r, sh, clips, scale=SCALE, lift=-0.5, extras={'walkMps': WALK_MPS})


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', ROSE: 'skin', HAIR: 'hair', TEAL: 'cloth', TEAL2: 'cloth', SAFF: 'cloth', GOLD: 'metal', RED: 'cloth', LEATHER: 'leather', HAT: 'leather', TROUSER: 'cloth', BOOT: 'leather', CREAM: 'cloth', '*': 'smooth'}
