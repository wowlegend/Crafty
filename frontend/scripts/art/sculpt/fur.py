"""Real fur: thousands of small tufts, each a bent strip of two segments standing in the skin and combed along it, cut out by a
painted strand picture (`strands`) in the same sheet as the skin's own maps. So a shaggy animal is still one mesh with one
material, on any renderer. Tufts are coloured where they grow, lit by the skin's own normal, and move as the skin does.

    Fur('coat', skin, count=2600, length=lambda p, w: ..., comb=lambda p, w: ...)

length and comb are asked at points on the skin with `w`, {bone: weight there}: metres, and a direction (0 length: bare)."""
import numpy as np
from scipy.spatial import cKDTree

from sdf import Shell, noise

VARIANTS = 4


def strands(size=512, seed=3, hairs=46, wide=(0.011, 0.024), spread=0.86, blunt=0.35):
    """(alpha, light) of VARIANTS tufts side by side, root at v = 0 and tip at v = 1: tapering hairs, thick at the root.
    hairs, wide: finer hair is more of them, each a smaller share of the tuft. blunt: how far along they all still go."""
    rng = np.random.default_rng(seed)
    w = size // VARIANTS
    a, light = np.zeros((size, size), np.float32), np.full((size, size), 0.8, np.float32)
    y = (np.arange(size) + 0.5) / size
    x = (np.arange(w) + 0.5) / w
    for k in range(VARIANTS):
        A, L = a[:, k * w:(k + 1) * w], light[:, k * w:(k + 1) * w]
        for h in range(hairs):
            root = 0.5 + (h / (hairs - 1) - 0.5) * spread + rng.normal(0, 0.02)
            tip = 0.5 + (root - 0.5) * rng.uniform(0.15, 0.95) + rng.normal(0, 0.07)
            reach = max(blunt, rng.uniform(0.55, 1.0)) * (1 - 0.45 * abs(root - 0.5) * 2)
            bend, thick = rng.normal(0, 0.05), rng.uniform(*wide)
            t = np.clip(y / reach, 0, 1)
            mid = root + (tip - root) * t ** 1.3 + bend * np.sin(np.pi * t)
            half = np.where(y < reach, thick * (1 - t ** 1.6) + 0.004, 0)
            d = np.abs(x[None] - mid[:, None])
            on = np.clip((half[:, None] - d) * w * 0.9 + 0.5, 0, 1) * (y < reach)[:, None]
            hue = rng.uniform(0.72, 1.12) * (1 - 0.35 * (d / np.maximum(half[:, None], 1e-6)) ** 2)
            over = on > A * 0.6
            L[over] = np.broadcast_to(hue, L.shape)[over]
            np.maximum(A, on, out=A)
        A *= np.clip((y[:, None] - 0.10 * rng.random((1, w)) ** 2) / 0.03, 0, 1)  # roots that start raggedly, not on a line
    return a, np.clip(light, 0.3, 1.15) * (0.78 + 0.27 * y[:, None])


class Fur(Shell):
    def __init__(self, name, skin, count, length, comb, width=0.42, lift=28, droop=22, seed=1, tip=None):
        """width: of its length (longer hair is a little wider, not as much as it is longer). lift: degrees a tuft stands off the skin; droop: how much of that it gives back by its tip.
        tip: fn(colours) -> the colour at the tuft's end."""
        super().__init__(name, kind='fur')
        self.skin, self.count, self.length, self.comb = skin, count, length, comb
        self.wide, self.lift, self.droop, self.seed, self.tip = width, lift, droop, seed, tip

    def field(self, p):
        return np.full(len(p), 1e3)

    def grow(self, bones):
        """(points, normals, uv in the strand picture, colours, weights, triangles)."""
        from mesh import _net
        rng = np.random.default_rng(self.seed)
        v, _ = _net(self.skin)
        c, W = self.skin.attributes(v, bones)
        by = {b: W[:, i] for i, b in enumerate(bones)}
        L = np.asarray(self.length(v, by), float)
        ok = np.nonzero(L > 0.008)[0]
        # Even cover: short hair needs more tufts than long.
        need = 1 / np.maximum(L[ok], 0.02)
        pick = rng.choice(ok, min(len(ok), self.count * 5), replace=False, p=need / need.sum())
        tree, kept = cKDTree(v[pick]), np.ones(len(pick), bool)
        area = self.skin.voxel ** 2 * len(ok)
        r = 0.80 * np.sqrt(area / self.count) * np.sqrt(L[pick] / np.mean(L[pick]))
        for i in range(len(pick)):
            if kept[i]:
                for j in tree.query_ball_point(v[pick[i]], r[i]):
                    if j > i:
                        kept[j] = False
        at = pick[kept][:self.count]
        P, L, C, Wt = v[at], L[at] * rng.uniform(0.75, 1.25, len(at)), c[at], W[at]
        N = self.skin.normal(P, self.skin.voxel)[0]
        D = np.asarray(self.comb(P, {b: Wt[:, i] for i, b in enumerate(bones)}), float)
        D += 0.22 * np.stack([noise(P, 0.09, s) for s in (5, 6, 7)], 1)
        D -= (D * N).sum(1, keepdims=True) * N
        D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)
        S = np.cross(N, D)
        roll = np.radians(rng.normal(0, 16, len(at)))[:, None]
        S = S * np.cos(roll) + N * np.sin(roll)
        lift = np.radians(self.lift * rng.uniform(0.7, 1.3, len(at)))
        rows, at_ = [], P - N * L[:, None] * 0.10
        steps = 2
        for i in range(steps + 1):
            half = 0.5 * self.wide * np.sqrt(L * 0.085) * (1.0 if i else 0.92)
            rows.append(np.stack([at_ - S * half[:, None], at_ + S * half[:, None]], 1))
            a = lift - np.radians(self.droop) * i
            at_ = at_ + (D * np.cos(a)[:, None] + N * np.sin(a)[:, None]) * L[:, None] / steps
        V_ = np.stack(rows, 1).reshape(-1, 3)  # tuft, row, side
        n = len(at)
        k = 2 * (steps + 1)
        side = np.tile([-1.0, 1.0], steps + 1)
        up = np.repeat(np.arange(steps + 1) / steps, 2)
        nn = np.repeat(N, k, 0) + 0.30 * np.repeat(S, k, 0) * np.tile(side, n)[:, None] + 0.18 * np.repeat(D, k, 0) * np.tile(up, n)[:, None]
        nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        kind = rng.integers(0, VARIANTS, n)
        flip = rng.random(n) < 0.5
        u = np.tile(side > 0, n) ^ np.repeat(flip, k)
        uv = np.stack([(np.repeat(kind, k) + 0.03 + 0.94 * u) / VARIANTS, np.tile(0.01 + 0.97 * up, n)], 1)
        ends = self.tip(C) if self.tip else np.clip(C * 1.12, 0, 1)
        vary = np.repeat(rng.uniform(0.86, 1.14, n), k)[:, None]
        t = np.tile(up, n)[:, None] ** 1.5
        col = np.clip((np.repeat(C, k, 0) * (1 - t) + np.repeat(ends, k, 0) * t) * vary, 0, 1)
        q = np.concatenate([[[2 * i, 2 * i + 3, 2 * i + 1], [2 * i, 2 * i + 2, 2 * i + 3]] for i in range(steps)])
        tri = (np.arange(n)[:, None, None] * k + q[None]).reshape(-1, 3)
        return V_, nn, uv, col, np.repeat(Wt, k, 0), tri


def over(shells, coats, comb, **look):
    """Coats for the shells named: {name: (count, length in metres)}, the whole of each one covered, short where it meets the
    ground."""
    by = {s.name: s for s in shells}
    return [Fur(n + ' fur', by[n], count, lambda p, w, L=length: L * np.clip((p[:, 1] - 0.12) / 0.15, 0.25, 1), lambda p, w: comb(p), seed=i + 1, **look)
            for i, (n, (count, length)) in enumerate(coats.items())]
