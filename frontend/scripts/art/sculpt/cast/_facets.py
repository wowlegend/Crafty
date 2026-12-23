"""Hard edges. Clay melts every corner, so blades and forged plate are polygons with their own normals (`Facets`): flat
faces, or bands that are smooth round the form and sharp across it."""
import numpy as np

import mesh
from sdf import Prim, Shell, V, srgb

_clay = mesh.surface
mesh.surface = lambda shell: shell.solid() if isinstance(shell, Facets) else _clay(shell)


class Facets(Shell):
    """Polygons with a colour a face, all on one bone. field() is what add() gave it, or the hull of its lofts: a stand-in
    for the baked shade."""

    def __init__(self, name, kind='body', bone='root', ao=0.8, light=0.6):
        super().__init__(name, kind=kind, ao=ao, light=light)
        self.bone, self.v, self.n, self.c = bone, [], [], []

    def face(self, pts, colour, normals=None):
        c = srgb(colour) if isinstance(colour, str) else V(colour)
        for i in range(1, len(pts) - 1):
            t = np.array([pts[0], pts[i], pts[i + 1]], float)
            n = np.cross(t[1] - t[0], t[2] - t[0])
            if np.linalg.norm(n) < 1e-9:
                continue
            self.v.append(t)
            self.n.append([n / np.linalg.norm(n)] * 3 if normals is None else [normals[0], normals[i], normals[i + 1]])
            self.c.append([c] * 3)

    def loft(self, rings, colour, caps=True):
        """Skin a stack of rings (each (n, 3), clockwise seen from the tip). colour(i, j) paints quad j of band i."""
        R = [np.asarray(r, float) for r in rings]
        n = len(R[0])
        for i in range(len(R) - 1):
            for j in range(n):
                k = (j + 1) % n
                self.face((R[i][j], R[i + 1][k], R[i + 1][j]), colour(i, j))
                self.face((R[i][j], R[i][k], R[i + 1][k]), colour(i, j))
        if caps:
            self.face(R[0][::-1], colour(0, 0))
            self.face(R[-1], colour(len(R) - 2, 0))
        lo, hi = np.min([r.min(0) for r in R], 0), np.max([r.max(0) for r in R], 0)
        c, h = (lo + hi) / 2, (hi - lo) / 2
        self.add(Prim(lambda p: np.linalg.norm(np.maximum(np.abs(p - c) - h * 0.7, 0), axis=1) - h.min() * 0.3, c, np.linalg.norm(h)), '#FFFFFF', self.bone, 0)
        return self

    def turn(self, rings, colours):
        """A turned form: each band between two rings is smooth round the axis and creased against its neighbours."""
        for a, b, colour in zip(rings, rings[1:], colours):
            q = np.cross(np.roll(a, -1, 0) - a, b - a)
            n = q + np.roll(q, 1, 0)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            for j in range(len(a)):
                k = (j + 1) % len(a)
                self.face((a[j], a[k], b[k], b[j]), colour, (n[j], n[k], n[k], n[j]))
        return self

    def solid(self):
        v, n, c = (np.array(x, float).reshape(-1, 3) for x in (self.v, self.n, self.c))
        # Corners that agree in place, normal and paint are one vertex.
        key = np.round(np.hstack([v * 1e5, n * 200, c * 2000])).astype(np.int64)
        _, at, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        self.paintwork = c[at]
        return v[at], n[at], back.reshape(-1, 3)

    def attributes(self, p, bones):
        W = np.zeros((len(p), max(4, len(bones))))
        W[:, bones.index(self.bone)] = 1
        return self.paintwork, W
