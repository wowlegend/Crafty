"""Signed-distance sculpting: soft clay for the cast, in numpy.

A Shell is one closed surface (a head, a tunic, a boot) built from primitives that melt into each other. Points are
(N, 3) arrays in glTF's own space: metres, Y up, the character facing +Z, its left hand at +X. Every primitive carries
the colour it is painted and the bone it hangs from, so one field gives the surface, the paint and the skin weights.
"""
import numpy as np

BIG = 1e3


def V(*a):
    return np.asarray(a if len(a) > 1 else a[0], dtype=np.float64)


def srgb(h):
    """A painted sRGB hex colour as the linear RGB that glTF's COLOR_0 carries."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rot(rx=0, ry=0, rz=0):
    """Rotation matrix from degrees, applied X, then Y, then Z."""
    a, b, c = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return Z @ Y @ X


MIRROR = np.array([-1.0, 1.0, 1.0])


class Prim:
    """A distance function with a bounding sphere (centre, radius)."""

    def __init__(self, f, centre, radius):
        self.f, self.centre, self.radius = f, V(centre), float(radius)

    def __call__(self, p):
        return self.f(p)

    def mirrored(self):
        f = self.f
        return Prim(lambda p: f(p * MIRROR), self.centre * MIRROR, self.radius)


def ball(c, r):
    c = V(c)
    return Prim(lambda p: np.linalg.norm(p - c, axis=1) - r, c, r)


def ell(c, r, R=None):
    """An ellipsoid with radii r, turned by R (a rot())."""
    c, r = V(c), V(r)
    R = np.eye(3) if R is None else R

    def f(p):
        q = (p - c) @ R
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return np.where(k0 < 1e-6, -r.min(), k0 * (k0 - 1) / np.maximum(k1, 1e-9))
    return Prim(f, c, r.max())


def box(c, half, round_=0.02, R=None, taper=0.0, pinch=0.0):
    """A rounded box. taper narrows x and z toward +Y (0.3: the top is 30% narrower), pinch narrows x alone."""
    c, half = V(c), V(half)
    R = np.eye(3) if R is None else R

    def f(p):
        q = (p - c) @ R
        t = np.clip(q[:, 1] / half[1], -1, 1) * 0.5 + 0.5
        sx, sz = 1 - (taper + pinch) * t, 1 - taper * t
        h = np.stack([half[0] * sx, np.full(len(q), half[1]), half[2] * sz], 1) - round_
        d = np.abs(q) - h
        out = np.linalg.norm(np.maximum(d, 0), axis=1)
        return (out + np.minimum(d.max(axis=1), 0) - round_) * (1 - 0.35 * abs(taper + pinch))
    return Prim(f, c, np.linalg.norm(half))


def _squash(flat):
    """A linear map that makes round things flat: flat = (direction, factor)."""
    if flat is None:
        return np.eye(3), 1.0
    d = V(flat[0]) / np.linalg.norm(flat[0])
    return np.eye(3) + (1 / flat[1] - 1) * np.outer(d, d), min(1.0, flat[1])


def cone(a, b, ra, rb=None, flat=None):
    """A limb: a ball of radius ra at a, swept to one of radius rb at b."""
    rb = ra if rb is None else rb
    a, b = V(a), V(b)
    M, k = _squash(flat)
    A, B = M @ a, M @ b
    ba = B - A
    l2 = max(float(ba @ ba), 1e-9)
    rr = ra - rb
    if rr * rr >= l2:  # one ball swallows the other
        return ball(a if ra > rb else b, max(ra, rb))
    a2, il2 = l2 - rr * rr, 1 / l2

    def f(p):
        pa = p @ M.T - A
        y = pa @ ba
        z = y - l2
        x2 = ((pa * l2 - ba * y[:, None]) ** 2).sum(1)
        y2, z2 = y * y * l2, z * z * l2
        kk = np.sign(rr) * rr * rr * x2
        side = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - ra
        return k * np.where(np.sign(z) * a2 * z2 > kk, np.sqrt(x2 + z2) * il2 - rb,
                            np.where(np.sign(y) * a2 * y2 < kk, np.sqrt(x2 + y2) * il2 - ra, side))
    return Prim(f, (a + b) / 2, np.linalg.norm(b - a) / 2 + max(ra, rb))


def bezier(pts, n):
    """n + 1 points along a Catmull-Rom curve through pts."""
    P = np.array([V(p) for p in pts])
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    segs = len(P) - 3
    for t in np.linspace(0, segs, n + 1):
        i = min(int(t), segs - 1)
        u = t - i
        a, b, c, d = P[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return np.array(out)


def curve(pts, radii, n=8, flat=None):
    """A tapering tube through pts: a horn, a lock of hair, a tail. radii are spread along it."""
    P = bezier(pts, n)
    r = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(radii)), radii)
    cones = [cone(P[i], P[i + 1], r[i], r[i + 1], flat) for i in range(n)]
    c = P.mean(0)

    def f(p):
        d = cones[0](p)
        for q in cones[1:]:
            d = np.minimum(d, q(p))
        return d
    return Prim(f, c, np.linalg.norm(P - c, axis=1).max() + r.max())


def torus(c, R_, r, axis=(0, 1, 0), squash=1.0):
    """A ring: a belt, a cuff, a collar. squash flattens it along z (an oval waist)."""
    c, axis = V(c), V(axis) / np.linalg.norm(axis)

    def f(p):
        q = p - c
        q = q * np.array([1, 1, 1 / squash])
        h = q @ axis
        rad = np.linalg.norm(q - h[:, None] * axis, axis=1)
        return (np.hypot(rad - R_, h) - r) * min(1, squash)
    return Prim(f, c, R_ + r)


def plane(point, normal):
    """The half space behind a plane: cut with it to slice, intersect with it to keep one side."""
    n = V(normal) / np.linalg.norm(normal)
    c = V(point)
    return Prim(lambda p: (p - c) @ n, c, BIG)


def hollow(prim, wall):
    """The skin of a primitive, wall thick, inside its surface: a hood, a skirt, a bell sleeve."""
    return Prim(lambda p: np.maximum(prim(p), -prim(p) - wall), prim.centre, prim.radius)


def both(a, b):
    """The part of a inside b."""
    return Prim(lambda p: np.maximum(a(p), b(p)), a.centre, a.radius)


def without(a, b):
    return Prim(lambda p: np.maximum(a(p), -b(p)), a.centre, a.radius)


def shift(prim, noise):
    """A primitive whose surface is pushed out by noise(p) metres."""
    return Prim(lambda p: prim(p) - noise(p), prim.centre, prim.radius * 1.15 + 0.02)


def _hash(i, seed):
    h = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1274126177 + seed * 982451653) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff) / 65535.0


def noise(p, scale, seed=0):
    """Smooth value noise in -1..1 with features about `scale` metres across."""
    q = p / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * _hash(i + np.array([dx, dy, dz]), seed)
    return out * 2 - 1


def facets(p, scale, seed=0):
    """Chipped stone: distance into the nearest cell of a jittered lattice, 0 at a cell's heart, about 1 at its edges."""
    q = p / scale
    i = np.floor(q).astype(np.int64)
    best = np.full(len(p), 9.0)
    second = np.full(len(p), 9.0)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i + np.array([dx, dy, dz])
                j = np.stack([_hash(c, seed), _hash(c, seed + 1), _hash(c, seed + 2)], 1)
                d = np.linalg.norm(q - (c + 0.15 + 0.7 * j), axis=1)
                second = np.where(d < best, best, np.minimum(second, d))
                best = np.minimum(best, d)
    return np.clip(1 - (second - best), 0, 1)


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def swap_side(bone):
    if isinstance(bone, dict):
        return {swap_side(b): w for b, w in bone.items()}
    if bone.endswith('_L'):
        return bone[:-2] + '_R'
    if bone.endswith('_R'):
        return bone[:-2] + '_L'
    return bone


class Shell:
    """One closed surface. `voxel` is the sculpting resolution, `tris` its budget after decimation.

    kind: 'body' (toon, inked), 'face' (toon, no ink) or 'glow' (unlit). `ao` scales the baked shade, `soft` is how far
    in metres a bone's hold blends into its neighbour's, `edge` how far one part's paint bleeds into the next.
    """

    def __init__(self, name, voxel=0.012, tris=800, kind='body', soft=0.035, edge=0.006, ao=1.0, light=1.0, warp=None):
        self.name, self.voxel, self.tris, self.kind = name, voxel, tris, kind
        self.soft, self.edge, self.ao, self.light, self.warp = soft, edge, ao, light, warp
        self.ops, self.box = [], None  # (op, prim, k, colour, bone)
        self.paints = []  # (prim, colour, feather, strength)

    def _push(self, op, prim, colour, bone, k, sym):
        colour = None if colour is None else (srgb(colour) if isinstance(colour, str) else V(colour))
        self.ops.append((op, prim, k, colour, bone))
        if sym:
            self.ops.append((op, prim.mirrored(), k, colour, None if bone is None else swap_side(bone)))
        return self

    def add(self, prim, colour, bone, k=0.03, sym=False):
        return self._push('add', prim, colour, bone, k, sym)

    def cut(self, prim, k=0.01, colour=None, sym=False):
        return self._push('cut', prim, colour, None, k, sym)

    def keep(self, prim, k=0.01):
        """Keep only what is inside prim."""
        return self._push('keep', prim, None, None, k, False)

    def paint(self, prim, colour, feather=0.02, strength=1.0, sym=False):
        """Colour the surface inside prim, fading over feather metres. It adds no clay."""
        c = srgb(colour) if isinstance(colour, str) else V(colour)
        self.paints.append((prim, c, feather, strength))
        if sym:
            self.paints.append((prim.mirrored(), c, feather, strength))
        return self

    def within(self, lo, hi):
        """The box this shell is all inside, where its forms are cut from something far larger."""
        self.box = V(lo), V(hi)
        return self

    def bounds(self):
        if self.box:
            return self.box
        lo, hi = np.full(3, BIG), np.full(3, -BIG)
        for op, prim, *_ in self.ops:
            if op == 'add':
                lo, hi = np.minimum(lo, prim.centre - prim.radius), np.maximum(hi, prim.centre + prim.radius)
        return lo, hi

    def field(self, p):
        if self.warp is not None:
            p = self.warp(p)
        d = np.full(len(p), BIG)
        for op, prim, k, _c, _b in self.ops:
            if op == 'keep':
                d = -smin(-d, -prim(p), k)
                continue
            # A primitive is asked only about the points it could touch.
            sign = 1 if op == 'add' else -1
            at = np.linalg.norm(p - prim.centre, axis=1) - prim.radius < sign * d + k
            if at.all():
                d = sign * smin(sign * d, prim(p), k)
            elif at.any():
                d[at] = sign * smin(sign * d[at], prim(p[at]), k)
        return d

    def normal(self, p, h=None):
        h = h or self.voxel * 0.35
        g = np.stack([self.field(p + h * e) - self.field(p - h * e) for e in np.eye(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9), np.linalg.norm(g, axis=1) / (2 * h)

    def matter(self, p, of):
        """How much of each material a surface point is: (N, len(of.names)). `of` maps a painted colour to its index."""
        if self.warp is not None:
            p = self.warp(p)
        adds = [o for o in self.ops if o[0] == 'add']
        out = np.zeros((len(p), len(of.names)))
        D = np.stack([o[1](p) for o in adds], 1)
        w = np.exp(-(D - D.min(1, keepdims=True)) / self.edge)
        w /= w.sum(1, keepdims=True)
        for j, o in enumerate(adds):
            out[:, of(o[3], self)] += w[:, j]
        for op, prim, _k, c, _b in self.ops:
            if op == 'cut' and c is not None:
                t = np.clip(1 - np.abs(prim(p)) / (self.edge * 1.5), 0, 1)[:, None]
                out *= 1 - t
                out[:, of(c, self)] += t[:, 0]
        for prim, c, feather, strength in self.paints:
            t = np.clip(0.5 - prim(p) / max(feather, 1e-6), 0, 1)
            t = (t * t * (3 - 2 * t) * strength)[:, None]
            out *= 1 - t
            out[:, of(c, self)] += t[:, 0]
        return out

    def attributes(self, p, bones):
        """Paint (N, 3) and skin weights (N, len(bones)) at surface points."""
        if self.warp is not None:
            p = self.warp(p)
        adds = [o for o in self.ops if o[0] == 'add']
        D = np.stack([o[1](p) for o in adds], 1)
        near = D.min(1, keepdims=True)
        wc = np.exp(-(D - near) / self.edge)
        wc /= wc.sum(1, keepdims=True)
        colour = wc @ np.array([o[3] for o in adds])
        for op, prim, _k, c, _b in self.ops:
            if op == 'cut' and c is not None:
                t = np.clip(1 - np.abs(prim(p)) / (self.edge * 1.5), 0, 1)[:, None]
                colour = colour + (c - colour) * t
        for prim, c, feather, strength in self.paints:
            t = np.clip(0.5 - prim(p) / max(feather, 1e-6), 0, 1)
            t = (t * t * (3 - 2 * t) * strength)[:, None]
            colour = colour + (c - colour) * t
        wb = np.exp(-(D - near) / self.soft)
        W = np.zeros((len(p), len(bones)))
        index = {b: i for i, b in enumerate(bones)}
        for j, o in enumerate(adds):
            bone = o[4]
            for b, w in (bone.items() if isinstance(bone, dict) else ((bone, 1.0),)):
                W[:, index[b]] += wb[:, j] * w
        return colour, W / W.sum(1, keepdims=True)
