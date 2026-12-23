"""What people built on a real body share (human.py): the parts of the mesh that are not skin, leaves and straw laid on it, and a
way to say where hands go that suits any build."""
import numpy as np
from scipy.spatial import cKDTree

from _folk import arms
from human import Cloud, Human, Worn, catmull, normals  # noqa: F401
from merchant import Made
from sdf import V, srgb, torus, Prim


def given(man, name, groups, colour, bone, kind='body', tris=300, move=None, **k):
    """Teeth, a tongue, an eyeball: the mesh's own, as they are."""
    m = Made(name, kind=kind, tris=tris, **k)
    for g in groups:
        v, n, q = man.given(g)
        v = move(v) if move else v
        base = sum(map(len, m.v))
        m.v.append(v), m.n.append(n), m.c.append(np.tile(srgb(colour), (len(v), 1))), m.b.append(bone)
        m.t.extend((np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) + base).tolist())
    return m


def reshape(man, fn):
    """Sculpt by hand what no shape of MakeHuman's reaches: fn(points) -> where they go. Teeth and tongue stay where they were."""
    man.v0 = fn(man.v0)
    man.eyes = {s: (fn(v), fn(c[None])[0]) for s, (v, c) in man.eyes.items()}
    v, q, none = man.v0, man.q0, np.zeros((len(man.v0), 0))
    man.v1, man.q1, none = catmull(v, q, none)
    man.v, man.q, _ = catmull(man.v1, man.q1, none)
    man.n = normals(man.v, man.q)
    man.cloud = Cloud(man.v, man.n, man.cloud.h)
    man._soft, man._plain = {}, {}
    return man


class Leaves(Made):
    """Blades that grow out of a surface and lie along it: husks, petals, feathers of cloth."""

    def __init__(self, man, name, **k):
        super().__init__(name, **k)
        self.man, self.way = man, []

    def root(self, p):
        """The nearest place on the skin, and the way out of it."""
        p = np.atleast_2d(V(p))
        for _ in range(3):
            d, n = self.man.cloud.near(p)
            p = p - n * d[:, None]
        return p[0], n[0]

    def blade(self, root, d, out, length, width, colours, bend=0.1, fold=0.25, nu=6, bone=None, twist=0.0, thick=0.0016):
        """root, the way it grows, the way it faces; bend: how far its tip has gone from `out` (below 0: curls back over itself).
        colours: ((how far along, hex), ...)."""
        root, d, n = V(root), V(d) / np.linalg.norm(d), V(out)
        n = n - d * (n @ d)
        n /= np.linalg.norm(n)
        u = np.linspace(0, 1, nu)
        half = self._half(width, u)
        rows, p, a = [], root.copy(), 0.0
        for i in range(nu):
            c, s = np.cos(a), np.sin(a)
            T, F = d * c - n * s, n * c + d * s
            x = np.cross(T, F)
            w = twist * u[i]
            x, F = x * np.cos(w) + F * np.sin(w), F * np.cos(w) - x * np.sin(w)
            rows.append([p - x * half[i] + F * fold * half[i], p, p + x * half[i] + F * fold * half[i]])
            p, a = p + T * length / (nu - 1), a + bend * 2 / (nu - 1) * (0.4 + 1.2 * u[i])
            self.way.append((rows[-1][1], T))
        self._leaf(np.array(rows), n, root, colours, bone, thick)

    def lie(self, root, d, length, width, colours, off=0.003, tip=0.02, late=3.0, fold=-0.18, nu=6, bone=None, twist=0.0, thick=0.0016, steer=None, rise=0.0):
        """A blade that keeps to the skin as it goes: off metres above it, its point `tip` metres further out (late: how near the end it
        starts to lift). steer(p) -> which way to bend as it goes. rise: how much of its length it takes to come up to `off`."""
        p, T, u, P, N = V(root), V(d) / np.linalg.norm(d), np.linspace(0, 1, nu), [], []
        for i in range(nu):
            gap, n = self.man.cloud.near(p[None])
            p = p + n[0] * (off * min(1, (u[i] + 0.02) / max(rise, 0.02)) + tip * u[i] ** late - gap[0])
            P.append(p), N.append(n[0])
            T = T + (steer(p) if steer else 0)
            T = T - n[0] * (T @ n[0])
            T = T / np.linalg.norm(T)
            p = p + T * length / (nu - 1)
        P, half, rows = np.array(P), self._half(width, u, 0.05), []
        for i, T in enumerate(np.gradient(P, axis=0)):
            T = T / np.linalg.norm(T)
            F = N[i] - T * (N[i] @ T)
            F /= np.linalg.norm(F)
            x, w = np.cross(T, F), twist * u[i]
            x, F = x * np.cos(w) + F * np.sin(w), F * np.cos(w) - x * np.sin(w)
            rows.append([P[i] - x * half[i] + F * fold * half[i], P[i], P[i] + x * half[i] + F * fold * half[i]])
            self.way.append((P[i], T))
        self._leaf(np.array(rows), N[0], V(root), colours, bone, thick)

    @staticmethod
    def _half(width, u, neck=0.16):
        half = width / 2 * np.sin(np.pi * np.clip(neck + (1 - neck) * u, 0, 1) ** 0.72) ** 0.8
        half[-1] = width * 0.012
        return half

    def _leaf(self, G, n, root, colours, bone, thick):
        nu = len(G)
        u = np.linspace(0, 1, nu)
        at, hexes = [c[0] for c in colours], np.array([srgb(c[1]) for c in colours])
        c = np.stack([np.interp(u, at, hexes[:, k]) for k in range(3)], 1)
        c = np.repeat(c[:, None], 3, 1) * np.array([1.0, 0.82, 1.0])[None, :, None]
        N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        N *= np.sign((N @ n)[:2].mean() or 1)
        q = np.arange(nu * 3).reshape(nu, 3)
        quad = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
        tri = np.vstack([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
        v = G.reshape(-1, 3)
        fn = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
        if ((fn * N.reshape(-1, 3)[tri[:, 0]]).sum(1)).sum() < 0:
            tri = tri[:, ::-1]
        if bone is None:
            w = self.man.weights(root[None], self.man.bones, 6)[0]
            bone = {b: float(x) for b, x in zip(self.man.bones, w) if x > 0.02}
        for way in (1, -1):
            base = sum(map(len, self.v))
            self.v.append(v + N.reshape(-1, 3) * thick * way), self.n.append(N.reshape(-1, 3) * way), self.c.append(np.clip(c.reshape(-1, 3) * (1 if way > 0 else 0.86), 0, 1)), self.b.append(bone)
            self.t.extend(((tri if way > 0 else tri[:, ::-1]) + base).tolist())
        self.tree = None

    def lay(self, p):
        a, t = np.array([w[0] for w in self.way]), np.array([w[1] for w in self.way])
        return t[cKDTree(a).query(p)[1]]


def rope(c, R, r, squash=1.0, lay=0.085, lean=(0, 0)):
    """A three-stranded rope round the body: R its ring, r its own radius, lay the length of one turn. lean: how it dips (x, z)."""
    ring = torus((0, 0, 0), R, r * 0.62, squash=squash)

    def f(p):
        q = p - V(c)
        q = q - np.stack([0 * q[:, 0], q[:, 0] * lean[0] + q[:, 2] * lean[1], 0 * q[:, 0]], 1)
        a = np.arctan2(q[:, 2] / squash, q[:, 0])
        rr = np.hypot(q[:, 0], q[:, 2] / squash) - R
        phi = np.arctan2(q[:, 1], rr)
        k = round(2 * np.pi * R / lay)
        return ring(q) - r * 0.38 * np.abs(np.cos(1.5 * (phi - k * a))) ** 0.7
    return Prim(f, c, R + 2 * r + 0.03)


def hold(r, p, L=None, R=None, pole=(0.5, -0.3, -1)):
    """Hands placed from their own shoulders, in arm's lengths, as the chest faces: (across, up, ahead), across away from the body."""
    out = {}
    for s, sg, a in (('L', 1, L), ('R', -1, R)):
        if a is None:
            continue
        at, turn = a if isinstance(a, tuple) and len(a) == 2 and not np.isscalar(a[0]) else (a, None)
        sh, el, wr = (r.at(n + '_' + s) for n in ('arm', 'fore', 'hand'))
        reach = np.linalg.norm(el - sh) + np.linalg.norm(wr - el)
        out[s] = (sh + V(at) * [sg, 1, 1] * reach, turn)
    return arms(r, p, **out, pole=pole)
