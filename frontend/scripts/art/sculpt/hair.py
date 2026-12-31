"""A head of hair, grown and combed: hundreds of locks, each a bent strip along the path its hairs take, cut out by the same
painted strands as fur (fur.py).

    Hair('hair', man, roots=lambda p: ..., count=420, length=..., flow=lambda p, t, root: ...)

A lock starts on the scalp where roots(p) > 0 and walks: each step it turns toward flow (which way hair at p, t of the way
along, wants to go) and down, and is kept off the head. So a parting, a fringe and a tail are each one line of flow."""
import numpy as np
from scipy.spatial import cKDTree

from fur import VARIANTS
from sdf import Shell, noise, srgb

# Combed hair: whole locks, off the last two of the strand picture ('tiles': 'ffll'), lying as their neighbours do.
COMBED = dict(tiles=(2, 3), round_=0.6, uneven=(0.84, 1.10), roll=13, starts=0.0)
LOOSE = (0, 1)


class Hair(Shell):
    def __init__(self, name, man, roots, count, length, flow, colours, width=0.022, steps=7, lift=0.35, stiff=0.55, weight=0.25, off=0.006, layers=3, bones=None, seed=1, curl=0.0, wave=0.0,
                 over=None, gleam=1.0, tiles=tuple(range(VARIANTS)), round_=0.35, uneven=(0.74, 1.16), roll=22, far=None, starts=0.06):
        """length: metres, or fn(root). colours: (root hex, tip hex, streak hex). width: of a lock. lift: how far it leaves the skin at
        the root. stiff: how fast it turns to the flow. weight: how much it falls. off: how close to the head it may lie, more for each
        of the `layers`. bones(p, t, names) -> weights; none: the head. over: another field hair must stay out of (a collar).
        tiles: which of the strand picture's its locks are cut from. round_: how much a lock is lit as a rounded thing. uneven: how much lighter
        and darker one lock is than the next. roll: degrees a lock is turned out of the way the head lies. far: seen from afar only one lock in so many is left. starts: how far down the picture of a lock its root is."""
        super().__init__(name, kind='fur')
        for k, v in dict(man=man, roots=roots, count=count, length=length, flow=flow, colours=colours, width=width, steps=steps, lift=lift, stiff=stiff, weight=weight, off=off, layers=layers,
                         bones=bones, seed=seed, curl=curl, wave=wave, over=over, gleam=gleam, tiles=tiles, round_=round_, uneven=uneven, roll=roll, far=far, starts=starts, per=2 * steps + 2).items():
            setattr(self, k, v)

    def field(self, p):
        return np.full(len(p), 1e3)

    def walk(self):
        """(paths (n, steps + 1, 3), out (n, steps + 1, 3): the way out of the head there, layer (n,))."""
        m, rng = self.man, np.random.default_rng(self.seed)
        ok = np.nonzero(self.roots(m.v) > 0)[0]
        pick = rng.choice(ok, min(len(ok), self.count * 8), replace=False)
        tree, kept = cKDTree(m.v[pick]), np.ones(len(pick), bool)
        span = np.sqrt(np.ptp(m.v[ok], 0).prod() ** (2 / 3) * 2.2 / self.count)
        for _ in range(12):  # even cover, as near `count` as an even cover comes
            kept[:] = True
            for i in range(len(pick)):
                if kept[i]:
                    for j in tree.query_ball_point(m.v[pick[i]], span):
                        if j > i:
                            kept[j] = False
            if abs(kept.sum() - self.count) < self.count * 0.06:
                break
            span *= np.sqrt(kept.sum() / self.count)
        at = pick[kept]
        root, n = m.v[at], m.n[at]
        k = len(at)
        L = np.array([self.length(q[None])[0] for q in root]) if callable(self.length) else np.full(k, self.length)
        L = L * rng.uniform(0.86, 1.08, k)
        layer = rng.integers(0, self.layers, k)
        free = self.off * (1 + layer * 0.9)
        p = root - n * 0.002
        fl = self.flow(p, np.zeros(k), root)
        d = n * self.lift + fl / np.maximum(np.linalg.norm(fl, axis=1, keepdims=True), 1e-9)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        rows, outs, sub = [p], [n], 3
        phase = rng.uniform(0, 6.28, k)
        for s in range(self.steps * sub):
            t = np.full(k, (s + 1) / (self.steps * sub))
            f = self.flow(p, t, root)
            f = f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-9) + np.array([0, -self.weight, 0]) * (0.3 + t[:, None])
            f = f + 0.16 * np.stack([noise(p, 0.06, 40 + i) for i in range(3)], 1)
            d = d * (1 - self.stiff / sub) + f * self.stiff / sub
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            p = p + d * (L / (self.steps * sub))[:, None]
            gap, out = m.cloud.near(p)
            near = (gap < free) & (gap > -0.05)
            p = p + out * np.where(near, free * min(1, 0.35 + s * 0.4) - gap, 0)[:, None] * (gap > -0.05)[:, None]
            if self.over is not None:
                p = self.over(p)
            if (s + 1) % sub == 0:
                rows.append(p.copy()), outs.append(out)
        P, O = np.stack(rows, 1), np.stack(outs, 1)
        if self.wave or self.curl:
            u = np.linspace(0, 1, self.steps + 1)[None]
            T = np.gradient(P, axis=1)
            S = np.cross(T, O)
            S /= np.maximum(np.linalg.norm(S, axis=2, keepdims=True), 1e-9)
            a = phase[:, None] + u * L[:, None] * 2 * np.pi / 0.075
            P = P + (S * np.sin(a)[..., None] + O * (np.cos(a)[..., None] + 1) * 0.7) * ((self.wave + self.curl) * np.minimum(1, u * 2.5))[..., None]
        return P, O, layer

    def grow(self, bones):
        P, O, layer = self.walk()
        rng = np.random.default_rng(self.seed + 1)
        n, m = P.shape[:2]
        T = np.gradient(P, axis=1)
        T /= np.maximum(np.linalg.norm(T, axis=2, keepdims=True), 1e-9)
        out = O - (O * T).sum(2, keepdims=True) * T
        out /= np.maximum(np.linalg.norm(out, axis=2, keepdims=True), 1e-9)
        S = np.cross(T, out)
        roll = np.radians(rng.normal(0, self.roll, n))[:, None, None]
        S = S * np.cos(roll) + out * np.sin(roll)
        u = np.linspace(0, 1, m)
        half = 0.5 * self.width * rng.uniform(0.75, 1.3, n)[:, None] * (0.85 + 0.35 * np.sin(np.pi * np.minimum(1, u * 1.2)))[None]
        V = np.stack([P - S * half[..., None], P + S * half[..., None]], 2)
        N = out * 0.95 + (P - P.mean((0, 1))) * 1.2
        N = np.stack([N - S * self.round_, N + S * self.round_], 2)
        N /= np.linalg.norm(N, axis=3, keepdims=True)
        root, tip, streak = (srgb(c) for c in self.colours)
        mix = rng.random(n)[:, None, None]
        c = root * (1 - u[None, :, None] ** 1.3) + tip * u[None, :, None] ** 1.3
        c = np.where(mix > 0.80, c * 0.70 + streak * 0.30, c) * rng.uniform(*self.uneven, n)[:, None, None]
        c = c * (0.72 + 0.28 * (layer[:, None, None] + 1) / self.layers)  # what lies under is in the shade of what lies over
        kind = np.array(self.tiles)[rng.integers(0, len(self.tiles), n)][:, None, None]
        flip = (rng.random(n) < 0.5)[:, None, None]
        side = np.array([False, True])[None, None] ^ flip
        uv = np.stack([np.broadcast_to((kind + 0.03 + 0.94 * side) / VARIANTS, (n, m, 2)), np.broadcast_to((self.starts + (0.98 - self.starts) * u)[None, :, None], (n, m, 2))], 3)
        v = V.reshape(-1, 3)
        tt = np.broadcast_to(u[None, :, None], (n, m, 2)).ravel()
        if self.bones:
            W = self.bones(v, tt, bones)
        else:
            W = np.zeros((len(v), len(bones)))
            W[:, bones.index('head')] = 1
        q = np.concatenate([[[2 * i, 2 * i + 1, 2 * i + 3], [2 * i, 2 * i + 3, 2 * i + 2]] for i in range(m - 1)])
        tri = (np.arange(n)[:, None, None] * 2 * m + q[None]).reshape(-1, 3)
        # Drawn from the skull outward, so the see-through edge of a lock shows the lock beneath it.
        order = np.argsort(np.repeat(layer, 2 * (m - 1)), kind='stable')
        return v, N.reshape(-1, 3), uv.reshape(-1, 2), np.clip(np.broadcast_to(c[:, :, None], (n, m, 2, 3)).reshape(-1, 3), 0, 1), W, tri[order]


class Locs(Hair):
    """Hair rolled into ropes: round all the way, so it takes the light as a body does and stands against the sky without an edge cut
    out of paper. width: a loc's thickness; sides: of its section."""
    def __init__(self, *args, sides=5, **kw):
        super().__init__(*args, **kw)
        self.closed = True
        self.sides, self.per = sides, (self.steps + 1) * (sides + 1)

    def grow(self, bones):
        P, O, layer = self.walk()
        rng = np.random.default_rng(self.seed + 1)
        n, m = P.shape[:2]
        k = self.sides
        T = np.gradient(P, axis=1)
        T /= np.maximum(np.linalg.norm(T, axis=2, keepdims=True), 1e-9)
        out = O - (O * T).sum(2, keepdims=True) * T
        out /= np.maximum(np.linalg.norm(out, axis=2, keepdims=True), 1e-9)
        S = np.cross(T, out)
        u = np.linspace(0, 1, m)
        r = 0.5 * self.width * rng.uniform(0.82, 1.18, n)[:, None] * np.where(u < 0.97, 1 - 0.30 * u, 0.30)[None] * (0.72 + 0.28 * np.minimum(1, u * 5))[None]
        a = np.linspace(0, 2 * np.pi, k + 1)[None, None, :, None] + rng.uniform(0, 6.28, n)[:, None, None, None]
        N = S[:, :, None] * np.cos(a) + out[:, :, None] * np.sin(a)
        V = P[:, :, None] + N * r[..., None, None]
        N = N + T[:, :, None] * np.where(u > 0.97, 1.5, 0)[None, :, None, None]
        N /= np.linalg.norm(N, axis=3, keepdims=True)
        root, tip, streak = (srgb(c) for c in self.colours)
        c = root * (1 - u[None, :, None] ** 1.3) + tip * u[None, :, None] ** 1.3
        c = np.where(rng.random(n)[:, None, None] > 0.80, c * 0.65 + streak * 0.35, c) * rng.uniform(*self.uneven, n)[:, None, None]
        c = c * (0.72 + 0.28 * (layer[:, None, None] + 1) / self.layers)
        kind = np.array(self.tiles)[rng.integers(0, len(self.tiles), n)][:, None, None]
        uv = np.stack([np.broadcast_to((kind + 0.02 + 0.96 * np.linspace(0, 1, k + 1)[None, None]) / VARIANTS, (n, m, k + 1)),
                       np.broadcast_to((0.02 + 0.96 * u)[None, :, None], (n, m, k + 1))], 3)
        v = V.reshape(-1, 3)
        tt = np.broadcast_to(u[None, :, None], (n, m, k + 1)).ravel()
        W = self.bones(v, tt, bones) if self.bones else np.eye(len(bones))[np.full(len(v), bones.index('head'))]
        i, j = (g.ravel() for g in np.meshgrid(np.arange(m - 1), np.arange(k), indexing='ij'))
        at = i * (k + 1) + j
        q = np.concatenate([np.stack([at, at + 1, at + k + 2], 1), np.stack([at, at + k + 2, at + k + 1], 1)])
        tri = (np.arange(n)[:, None, None] * m * (k + 1) + q[None]).reshape(-1, 3)
        return v, N.reshape(-1, 3), uv.reshape(-1, 2), np.clip(np.broadcast_to(c[:, :, None], (n, m, k + 1, 3)).reshape(-1, 3), 0, 1), W, tri
