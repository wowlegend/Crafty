"""Real fur: thousands of small tufts, each a bent strip of two segments standing in the skin and combed along it, cut out by a
painted strand picture (`strands`) in the same sheet as the skin's own maps. So a shaggy animal is still one mesh with one
material, on any renderer. Tufts are coloured where they grow, lit by the skin's own normal, and move as the skin does.

    Fur('coat', skin, count=2600, length=lambda p, w: ..., comb=lambda p, w: ...)

length and comb are asked at points on the skin with `w`, {bone: weight there}: metres, and a direction (0 length: bare)."""
from functools import partial

import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

from sdf import Shell, noise

VARIANTS = 4
# STRANDS of a coat of locks, that lie over each other like shingles and hide the skin; a loose tuft here and there.
LOCKS = {'hairs': 40, 'wide': (0.007, 0.018), 'spread': 0.90, 'blunt': 0.12, 'tiles': 'wwfw'}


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


def lock(w, size, rng, hairs=230, tips=4, apart=0.34, from_=0.45):
    """(alpha, light, slope across) of one lock of a head of hair: a body of combed hair nothing shows through, that parts into a few points
    and only there lets single hairs go. apart: how far its points stand from its middle. from_: how far along it begins to draw in."""
    y, x = (np.arange(size) + 0.5) / size, (np.arange(w) + 0.5) / w
    A, L, Z, S = np.zeros((size, w)), np.full((size, w), 0.5), np.full((size, w), -1.0), np.zeros((size, w))
    ends = np.linspace(-apart, apart, tips) + rng.normal(0, 0.04, tips)
    far = rng.uniform(0.80, 1.0, tips) * (1 - 0.25 * np.abs(ends))
    tone = rng.uniform(0.90, 1.08, tips)
    wide = lambda t: 0.40 * (0.34 + 0.66 * np.sin(np.pi / 2 * np.minimum(1, t / 0.3))) * (1 - 0.72 * np.clip((t - 0.35) / 0.65, 0, 1) ** 1.6)  # noqa: E731  its half width along the way
    for h in range(hairs):
        q = rng.uniform(-1, 1)
        k = int(np.clip(np.searchsorted(ends[1:] * 0.5 + ends[:-1] * 0.5, q * 0.40), 0, tips - 1))
        stray = rng.random() < 0.05
        reach = far[k] * (rng.uniform(0.86, 1.0) if not stray else rng.uniform(0.7, 1.0))
        t = np.clip(y / reach, 0, 1)
        gather = np.clip((t - from_) / (1 - from_), 0, 1) ** (1.5 if from_ > 0.3 else 1.15)
        mid = 0.5 + q * wide(t) * (1 - gather) + (ends[k] * 0.72 + (q * 0.40 - ends[k]) * 0.10) * gather + 0.014 * np.sin(5 * t + 2 * k) * t + (rng.normal(0, 0.05) if stray else 0) * np.sin(np.pi * t)
        half = (rng.uniform(0.010, 0.017) * (0.55 if stray else 1)) * (1 - 0.75 * t ** 2.2)
        d = (x[None] - mid[:, None]) / np.maximum(half, 1e-4)[:, None]
        begins = 0.07 * rng.random() ** 1.5
        way = ((y < reach) & (y > begins))[:, None]
        on = (np.abs(d) < 1.15) & way
        z = rng.uniform(0, 1) * 0.6 + 0.4 * (1 - q * q) - 0.12 * d * d  # the middle of a lock lies over its sides
        top = on & (z > Z)
        hue = tone[k] * rng.uniform(0.80, 1.12) * (0.80 + 0.20 * (1 - q * q))
        L[top] = (hue * (1 - 0.22 * d * d))[top]
        S[top], Z[top] = np.clip(d, -1, 1)[top], z[top]
        A = np.maximum(A, np.clip((1.15 - np.abs(d)) / 0.25, 0, 1) * way)
    # Between its hairs a lock is dark, not open.
    inside = (y > 0.075)[:, None] & (np.abs(x[None] - 0.5) < (wide(np.clip(y / 0.86, 0, 1)) * 0.93 * np.clip((from_ + 0.21 - y) / 0.22, 0, 1))[:, None])
    L[inside & (Z < 0)], A[inside] = 0.45, 1
    return A, L, S


def twist(w, size, rng, turns=26):
    """(alpha, light, slope across) of a loc: hair rolled into a rope, all its way round."""
    y, x = np.meshgrid((np.arange(size) + 0.5) / size, (np.arange(w) + 0.5) / w, indexing='ij')
    n = gaussian_filter(rng.normal(0, 1, (size, w)), (9, 7), mode='wrap')
    fine = gaussian_filter(rng.normal(0, 1, (size, w)), (3.5, 0.7), mode='wrap')
    a = 2 * np.pi * (turns * y + x) + 0.7 * n / n.std()
    L = 0.90 + 0.13 * np.sin(a) + 0.055 * fine / fine.std()
    return np.ones((size, w)), L, 0.45 * np.cos(a)


def curl(w, size, rng):
    """(alpha, light, slope across) of a curl of wool: fine hair wound round and round into a round tuft, its edge loose."""
    y, x = np.meshgrid((np.arange(size) + 0.5) / size, (np.arange(w) + 0.5) / w, indexing='ij')
    X, Y = (x - 0.5 - rng.uniform(-0.03, 0.03)) / 0.47, (y - 0.54) / 0.45
    r, a = np.hypot(X, Y), np.arctan2(Y, X) * rng.choice((-1, 1)) + rng.uniform(0, 6)
    wool = gaussian_filter(rng.normal(0, 1, (size, w)), (9, 3))
    wool /= wool.std()
    wound = r * 2.5 - a / (2 * np.pi) + 0.035 * wool              # how many times round, out from the middle
    hair = gaussian_filter(rng.normal(0, 1, 4096), 1.1)
    hair = (hair / hair.std())[(np.mod(wound, 7) / 7 * 4095).astype(int)]
    groove = np.cos(2 * np.pi * wound)
    edge = 1 - 0.10 * np.sin(5 * a + 2) * np.sin(3 * a) - 0.07 * np.abs(wool)
    A = np.clip((edge - r) / 0.05, 0, 1)
    A = np.maximum(A, np.clip((0.30 - np.abs(x - 0.5)) / 0.04, 0, 1) * (y > 0.04) * (y < 0.5))
    L = (0.78 + 0.30 * groove + 0.06 * hair) * (1.04 - 0.16 * np.clip(r, 0, 1) ** 3)
    return A, L, np.clip(0.55 * np.sin(2 * np.pi * wound) * X / np.maximum(r, 0.08) + 0.35 * X, -1, 1)


def sheet(size, tiles='ffff', seed=3, **looks):
    """(alpha, light, slope across) of the strand picture, VARIANTS side by side: f a tuft of fur (strands), l a lock of hair, w a lock of fur, drawn to a point or two, t a loc, c a curl of wool."""
    a, light = strands(size, seed, **looks)
    slope, w, rng = np.zeros_like(a), size // VARIANTS, np.random.default_rng(seed + 90)
    for k, kind in enumerate(tiles):
        if kind != 'f':
            a[:, k * w:(k + 1) * w], light[:, k * w:(k + 1) * w], slope[:, k * w:(k + 1) * w] = {'l': lock, 'w': partial(lock, tips=2, apart=0.13, from_=0.12), 't': twist, 'c': curl}[kind](w, size, rng)
    return a, light, slope


class Fur(Shell):
    def __init__(self, name, skin, count, length, comb, width=0.42, lift=28, droop=22, seed=1, tip=None, tiles=tuple(range(VARIANTS)), sunk=1.0, outer=False):
        """tiles: which of the strand picture's it is cut from. width: of its length (longer hair is a little wider, not as much as it is longer). lift: degrees a tuft stands off the skin; droop: how much of that it gives back by its tip.
        sunk: how far under the skin it starts at the most, metres, else a tenth of its length. outer: it is drawn from outside alone, at half the price. tip: fn(colours) -> the colour at the tuft's end."""
        super().__init__(name, kind='fur')
        self.skin, self.count, self.length, self.comb = skin, count, length, comb
        self.wide, self.lift, self.droop, self.seed, self.tip, self.tiles, self.sunk = width, lift, droop, seed, tip, tiles, sunk
        self.outer = outer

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
        rows, at_ = [], P - N * np.minimum(L * 0.10, self.sunk)[:, None]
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
        kind = np.array(self.tiles)[rng.integers(0, len(self.tiles), n)]
        flip = rng.random(n) < 0.5
        u = np.tile(side > 0, n) ^ np.repeat(flip, k)
        uv = np.stack([(np.repeat(kind, k) + 0.03 + 0.94 * u) / VARIANTS, np.tile(0.01 + 0.97 * up, n)], 1)
        ends = self.tip(C) if self.tip else np.clip(C * 1.12, 0, 1)
        vary = np.repeat(rng.uniform(0.91, 1.09, n), k)[:, None]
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
