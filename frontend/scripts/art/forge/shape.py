"""Hard shapes in numpy: every function gives a Mesh, (points, faces), in glTF's own space (metres, Y up)."""
import numpy as np


def rot(rx=0, ry=0, rz=0):
    """Rotation matrix from degrees, applied X, then Y, then Z."""
    a, b, c = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return Z @ Y @ X


class Mesh:
    """zone: a number for each face, which a stuff reads as g.attr('zone') to treat parts of one surface apart."""

    def __init__(self, v, f, zone=None):
        self.v, self.f = np.asarray(v, float).reshape(-1, 3), [tuple(int(i) for i in q) for q in f]
        self.zone = [0.0] * len(self.f) if zone is None else list(zone)

    def at(self, x=0, y=0, z=0, R=None, s=1.0):
        v = self.v * s
        return Mesh((v if R is None else v @ np.asarray(R).T) + np.array([x, y, z], float), self.f, self.zone)

    def mirror(self, axis=0):
        v = self.v.copy()
        v[:, axis] *= -1
        return Mesh(v, [q[::-1] for q in self.f], self.zone)

    def warp(self, fn):
        return Mesh(fn(self.v.copy()), self.f, self.zone)

    def __add__(self, o):
        n = len(self.v)
        return Mesh(np.vstack([self.v, o.v]), self.f + [tuple(i + n for i in q) for q in o.f], self.zone + o.zone)


def join(ms):
    out = ms[0]
    for m in ms[1:]:
        out = out + m
    return out


def loft(rings, caps=(True, True)):
    """Quads between same-sized rings, each listed counter-clockwise seen from the end they climb toward."""
    n = len(rings[0])
    v = np.concatenate([np.asarray(r, float) for r in rings])
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rings) - 1) for j in range(n)]
    if caps[0]:
        f.append(tuple(range(n))[::-1])
    if caps[1]:
        f.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return Mesh(v, f)


def ring(r, y, n=16, rz=None, turn=0.0, x=0.0, z=0.0):
    """A round section at height y, counter-clockwise from above."""
    a = np.arange(n) / n * 2 * np.pi + turn
    return np.stack([x + r * np.sin(a), np.full(n, y), z + (r if rz is None else rz) * np.cos(a)], 1)


def lathe(profile, n=20, squash=1.0, turn=0.0):
    """(radius, y) pairs climbing in y, turned about the Y axis; squash flattens it along z."""
    return loft([ring(max(r, 1e-5), y, n, max(r, 1e-5) * squash, turn) for r, y in profile])


def spline(pts, n):
    """n + 1 points along a Catmull-Rom curve through pts (rows of any width)."""
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out, segs = [], len(P) - 3
    for t in np.linspace(0, segs, n + 1):
        i = min(int(t), segs - 1)
        u = t - i
        a, b, c, d = P[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return np.array(out)


def frames(P, up=(0, 0, 1)):
    """A tangent, side and lift for each point of a path, carried along without twisting."""
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    n = np.asarray(up, float)
    n = n - T[0] * (n @ T[0])
    if np.linalg.norm(n) < 1e-3:
        n = np.cross(T[0], [1, 0, 0])
    n /= np.linalg.norm(n)
    N = []
    for t in T:
        n = n - t * (n @ t)
        n /= np.linalg.norm(n)
        N.append(n)
    N = np.array(N)
    return T, np.cross(N, T), N


def tube(pts, radii, n=8, steps=None, flat=1.0, up=(0, 0, 1), section=None):
    """A tapering tube along a smooth path. flat squeezes it along `up`; section is its own (side, lift) outline."""
    P = spline(pts, steps) if steps else np.asarray(pts, float)
    r = np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(radii)), radii)
    _, B, N = frames(P, up)
    a = np.arange(n) / n * 2 * np.pi
    sec = np.stack([np.sin(a), np.cos(a) * flat], 1) if section is None else np.asarray(section, float)
    return loft([p + (sec[:, :1] * b + sec[:, 1:] * m) * max(k, 1e-5) for p, b, m, k in zip(P, B, N, r)])


def plate(outline, half, bevel=0.0, z=0.0, dome=0.0):
    """An outline (x, y), counter-clockwise seen from +Z, given thickness, its rim chamfered by `bevel`."""
    o = np.asarray(outline, float)

    def inset(d):
        e = np.roll(o, -1, 0) - o
        e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)
        nrm = np.stack([-e[:, 1], e[:, 0]], 1)  # inward for a counter-clockwise outline
        a, b = np.roll(nrm, 1, 0), nrm
        m = a + b
        m /= np.maximum((m * b).sum(1, keepdims=True), 0.35)
        return o + m * d
    lay = lambda p, h: np.column_stack([p, np.full(len(p), z + h)])
    if bevel <= 0:
        return loft([lay(o, -half), lay(o, half)])
    return loft([lay(inset(bevel), -half), lay(o, -half + bevel), lay(o, half - bevel), lay(inset(bevel), half)])


def hull(points):
    """The convex skin of a cloud of points, its flat faces kept whole."""
    from scipy.spatial import ConvexHull
    P = np.asarray(points, float)
    h = ConvexHull(P)
    c = P[h.vertices].mean(0)
    groups = {}
    for s, eq in zip(h.simplices, h.equations):
        groups.setdefault(tuple(np.round(eq, 3)), set()).update(s)
    f = []
    for eq, idx in groups.items():
        idx = np.array(sorted(idx))
        nrm = np.array(eq[:3])
        q = P[idx] - P[idx].mean(0)
        u = q[0] / np.linalg.norm(q[0])
        w = np.cross(nrm, u)
        f.append(tuple(idx[np.argsort(np.arctan2(q @ w, q @ u))]))
    used = sorted({i for q in f for i in q})
    to = {i: k for k, i in enumerate(used)}
    del c
    return Mesh(P[used], [tuple(to[i] for i in q) for q in f])


def crystal(length, r, sides=6, tip=0.35, rz=None, seed=0, base=0.75, slant=0.25, foot=0.0):
    """A cut crystal standing on the origin: a prism that swells a little, then an off-centre point."""
    g = np.random.default_rng(seed)
    a = (np.arange(sides) + g.uniform(-0.18, 0.18, sides)) / sides * 2 * np.pi
    k = g.uniform(0.86, 1.1, sides)
    rz = r if rz is None else rz
    sec = lambda s, y, dy: np.stack([np.sin(a) * r * k * s, y + dy, np.cos(a) * rz * k * s], 1)
    lean = np.sin(a + g.uniform(0, 6)) * slant * r
    top = np.array([[g.uniform(-0.15, 0.15) * r, length, g.uniform(-0.15, 0.15) * rz]])
    m = loft([sec(base, foot, 0 * a), sec(1.0, length * (1 - tip) * 0.55, 0 * a), sec(0.93, length * (1 - tip), lean), np.repeat(top, sides, 0) + sec(0.02, 0, 0 * a)])
    return m


EDGE, FULLER = 1.0, 2.0


def blade(rows):
    """A blade, flat toward +-Z. Each row is a dict: y, w (half width; or l and r apart), t (half thickness), e (how wide the
    ground edge is), f (the fuller's half width), d (its depth, metres), x (the middle line's sideways place), n (metres
    bitten out of the right side), m (the same, left). Its faces are zoned EDGE where it is ground and FULLER in the groove."""
    rings = []
    for q in rows:
        x, t, e = q.get('x', 0.0), q['t'], q['e']
        l, r = q.get('l', q.get('w', 0)) - q.get('m', 0.0), q.get('r', q.get('w', 0)) - q.get('n', 0.0)
        f, d = q.get('f', 0.0), min(q.get('d', 0.0), t * 0.85)
        s = 0.00035
        half = [(r, s), (max(r - e, f * 1.02 + 1e-5), t), (f, t), (f * 0.66, t - d), (-f * 0.66, t - d), (-f, t), (-max(l - e, f * 1.02 + 1e-5), t), (-l, s)]
        rings.append(np.array([[x + a, q['y'], b] for a, b in half + [(a, -b) for a, b in half[::-1]]]))
    m = loft(rings)
    n = len(rings[0])
    kind = [EDGE, 0, FULLER, FULLER, FULLER, 0, EDGE, EDGE]
    m.zone = [(kind + kind)[j % n] for _ in range(len(rings) - 1) for j in range(n)] + [0.0, 0.0]
    return m


def leaf(length, width, fold=0.25, curl=0.0, thick=0.0012, n=6, notch=0.0, full=0.42):
    """A leaf along +Y from the origin, folded along its midrib, its tip curling toward +Z. notch: teeth on its rim. full: where it
    is widest; past 0.55 it is a petal, round at the end."""
    rows = []
    for k in range(n + 1):
        u = k / n
        q = u / full if u < full else (1 - u) / (1 - full)
        w = width * (np.sin(np.pi / 2 * q) ** (0.55 if full > 0.55 and u >= full else 0.9)) if 0 < k < n else width * (0.30 if full > 0.55 and k else 0.04)
        w *= 1 - notch * (k % 2)
        z = curl * u * u
        rows.append([(w, u * length, z + fold * w), (0, u * length, z), (-w, u * length, z + fold * w), (-w, u * length, z + fold * w - thick), (0, u * length, z - thick * 1.6), (w, u * length, z + fold * w - thick)])
    return loft([np.array(r) for r in rows])


def face(d, up=(0, 1, 0)):
    """A rotation that points +Y along d, with +Z as near `up` as it can."""
    y = np.asarray(d, float) / np.linalg.norm(d)
    z = np.asarray(up, float) - y * (np.asarray(up, float) @ y)
    if np.linalg.norm(z) < 1e-4:
        z = np.array([1.0, 0, 0]) - y * y[0]
    z /= np.linalg.norm(z)
    return np.stack([np.cross(y, z), y, z], 1)


def sweep_blade(path, rows):
    """A blade whose middle follows a curve in the XY plane: rows as for blade(), y being the share of the path from 0 to 1."""
    P = np.asarray(path, float)
    m = blade([{**q, 'x': 0.0} for q in rows])
    s = np.linspace(0, 1, len(P))
    d = np.gradient(P, axis=0)
    a = np.unwrap(np.arctan2(d[:, 0], d[:, 1]))
    x, y, t = np.interp(m.v[:, 1], s, P[:, 0]), np.interp(m.v[:, 1], s, P[:, 1]), np.interp(m.v[:, 1], s, a)
    return Mesh(np.stack([x + m.v[:, 0] * np.cos(t), y - m.v[:, 0] * np.sin(t), m.v[:, 2]], 1), m.f, m.zone)


def axe(rows, n=9):
    """An axe's head, its edge toward -X. Each row is one upright slice, from the poll to the edge: x, lo and hi (its foot and top),
    t (half thickness), bow (how far its middle swells toward the edge). The last slice's faces are zoned EDGE."""
    rings = []
    for q in rows:
        v = np.linspace(0, 1, n)
        y = q['lo'] + (q['hi'] - q['lo']) * v
        x = q['x'] - q.get('bow', 0.0) * (1 - (2 * v - 1) ** 2)
        a = np.stack([x, y, np.full(n, q['t'])], 1)
        rings.append(np.vstack([a, a[::-1] * [1, 1, -1]]))
    m = loft(rings)
    k = 2 * n
    m.zone = [EDGE if i == len(rings) - 2 else 0.0 for i in range(len(rings) - 1) for _ in range(k)] + [0.0, 0.0]
    return m


def boulder(g, size, n=26, flat=0.25):
    """A broken block about `size` (x, y, z half extents): flat faces, blunt corners."""
    p = g.normal(size=(n, 3))
    p /= np.abs(p).max(1, keepdims=True) ** (1 - flat) * np.linalg.norm(p, axis=1, keepdims=True) ** flat
    return hull(p * g.uniform(0.86, 1.0, (n, 1)) * np.asarray(size))


def dome(r, h, n=8):
    """A rivet's head standing on the origin along +Y."""
    return lathe([(r, 0), (r * 0.92, h * 0.45), (r * 0.55, h * 0.88), (0.0001, h)], n)


def box(x, y, z):
    """A box of these half extents about the origin."""
    return loft([[(-x, s, -z), (-x, s, z), (x, s, z), (x, s, -z)] for s in (-y, y)])
