"""Clay laid down point by point (Made): ribbons, straps, leaves, the parts of a mesh that are not carved."""
import numpy as np
from scipy.spatial import cKDTree

import mesh
from rig import frame
from sdf import V, Shell, bezier, srgb  # noqa: F401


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
