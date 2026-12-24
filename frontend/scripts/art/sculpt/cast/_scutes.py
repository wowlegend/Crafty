"""Plates of armour laid over a body's skin: each a keeled shield that lies along the grain, lifts at its point and overlaps the one behind."""
import numpy as np
from scipy.spatial import cKDTree

import mesh
from _made import Made
from sdf import srgb

# The left half of a plate, (along, across, how high), in lengths of it: root, the shoulder and the flank of its rim, its point, and two places on its keel.
ROOT, A, B, C, TIP, K1, K2 = (-.55, 0, .01), (-.32, .28, .0), (.10, .41, .05), (.56, .23, .10), (.98, 0, .17), (-.06, 0, .16), (.44, 0, .20)
RING, FACES = (ROOT, A, B, C, TIP, K1, K2), ((0, 1, 5), (1, 2, 5), (2, 6, 5), (2, 3, 6), (3, 4, 6))


class Scutes(Made):
    crisp = True  # its edges are its shape: no rounding

    def __init__(self, name, over, size, lay, colours, tris=9000, gap=.60, high=1.0, seed=3, **k):
        """over: the carved shell they lie on. size(p, n) -> a plate's length there, metres (0: none). lay(p) -> the way they point.
        colours: at the root, at the point."""
        super().__init__(name, **k)
        self.over, self.size, self.way, self.colours, self.gap, self.high, self.seed, self.tris, self.made = over, size, lay, colours, gap, high, seed, tris, None

    def mesh(self):
        if self.made is None:
            self.made = self._lay()
        return self.made[:3]

    def _lay(self):
        s, rng = self.over, np.random.default_rng(self.seed)
        fine, s.voxel = s.voxel, max(s.voxel, .045)
        v, _q = mesh._net(s)
        s.voxel = fine
        n = s.normal(v, s.voxel)[0]
        L = np.asarray(self.size(v, n), float)
        ok = np.nonzero(L > .02)[0]
        ok = ok[np.argsort(-L[ok] * rng.uniform(.85, 1.15, len(ok)))]
        tree, free, at = cKDTree(v[ok]), np.ones(len(ok), bool), []
        for i in range(len(ok)):
            if free[i]:
                at.append(ok[i])
                free[tree.query_ball_point(v[ok[i]], L[ok[i]] * self.gap)] = False
        P, N, L = v[at], n[at], L[at] * rng.uniform(.92, 1.14, len(at))
        D = np.asarray(self.way(P), float)
        D -= (D * N).sum(1, keepdims=True) * N
        D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)
        S = np.cross(N, D)
        V_, Nn, C_, T, heart = [], [], [], [], []
        c0, c1 = srgb(self.colours[0]), srgb(self.colours[1])
        shade = rng.uniform(.80, 1.16, len(at))
        ring = np.array(RING)
        # Where each of its points stands over the skin, whichever way that bends there.
        flat = P[:, None] + D[:, None] * (ring[None, :, 0:1] * L[:, None, None])
        both = [flat + S[:, None] * (ring[None, :, 1:2] * L[:, None, None] * sg) for sg in (1, -1)]
        for sg, Q in zip((1, -1), both):
            q = Q.reshape(-1, 3)
            for _ in range(3):
                m, g = s.normal(q, s.voxel)
                q = q - m * np.clip(s.field(q) / np.maximum(g, .3), -.2, .2)[:, None]
            m = s.normal(q, s.voxel)[0]
            up = np.repeat(L, 7) * np.tile(ring[:, 2], len(P)) * self.high
            top = (q + m * (up + .004)[:, None]).reshape(-1, 7, 3)
            low = (q - m * (.03 * np.repeat(L, 7))[:, None]).reshape(-1, 7, 3)
            for i in range(len(P)):
                base = sum(map(len, V_))
                f = np.array([t if sg > 0 else t[::-1] for t in FACES])
                fn = np.cross(top[i][f[:, 1]] - top[i][f[:, 0]], top[i][f[:, 2]] - top[i][f[:, 0]])
                if (fn.sum(0) @ N[i]) < 0:
                    f, fn = f[:, ::-1], -fn
                nn = np.zeros((7, 3))
                for t, w in zip(f, fn):
                    nn[t] += w
                nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
                k = np.clip(ring[:, 0:1] * .8 + .35, 0, 1) ** 1.6
                V_.append(top[i]), Nn.append(nn), C_.append((c0 * (1 - k) + c1 * k) * shade[i]), T.append(f + base), heart.extend([i] * 7)
                e = base + 7  # its rim, down into the skin
                ids = [1, 2, 3, 4]
                out = np.array([top[i][j] - P[i] for j in ids])
                out -= (out @ N[i])[:, None] * N[i]
                out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
                V_.append(np.vstack([top[i][ids], low[i][ids]])), Nn.append(np.vstack([out, out])), heart.extend([i] * 8)
                C_.append(np.tile(c0 * .6 * shade[i], (8, 1)))
                rim = np.vstack([top[i][ids], low[i][ids]])
                for a in range(3):
                    quad = np.array([[a, a + 1, a + 5], [a, a + 5, a + 4]])
                    g = np.cross(rim[a + 1] - rim[a], rim[a + 5] - rim[a])
                    T.append((quad if g @ out[a] > 0 else quad[:, ::-1]) + e)
        return np.vstack(V_), np.vstack(Nn), np.vstack(T).astype(np.int32), np.clip(np.vstack(C_), 0, 1), np.array(heart), P

    def attributes(self, p, bones):
        """Each is stiff: one hold for the whole of it, its root's."""
        self.mesh()
        *_, c, heart, P = self.made
        return c, self.over.attributes(P, bones)[1][heart]
