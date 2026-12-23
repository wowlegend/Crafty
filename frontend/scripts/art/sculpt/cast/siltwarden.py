"""The Silt Warden (mission boss, the drowned temple): a gate that learned to walk. Its shoulders are gateposts under a
curved lintel, one end snapped off, and its head is a stone bell hung in the opening. The left arm is a carved slab with
a fist like a font; the right is what the sea left. Every stone is rigid on its own bone and is its own surface, so in
death they can simply come apart. The coral over it is a mesh of its own (kind 'crust'): the game takes it off when the
player's bell cracks it, and the lit heart in the chest is what it was hiding."""
import numpy as np
from scipy.spatial.transform import Rotation, Slerp

from build import Character
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, rot, wave
from sdf import BIG, Prim, Shell, V, ball, box, cone, curve, ell, noise, plane, smin, torus

STONE, LIT, DIM, DEEP, BROW = '#9EBEB2', '#C6DCCB', '#7E9F99', '#4F6C6D', '#B3CDBF'
SILT, ALGAE, KELP, KELP_LIT = '#8C7C50', '#6E9A5A', '#5C8446', '#A6BE5C'
BRONZE, BRONZE_LIT, VERDIGRIS = '#B9823C', '#DDAA5A', '#5DB79C'
CORAL, CORAL_TIP, CORAL_LIT, CORAL_FOLD = '#D0625C', '#FBCDB6', '#E27D70', '#F2AC98'
SEA, SEA_HOT = '#7DF3E0', '#D6FFF4'
MATTER = {BRONZE: 'metal', BRONZE_LIT: 'metal', VERDIGRIS: 'stone', ALGAE: 'moss', KELP: 'leather', KELP_LIT: 'leather',
          CORAL: 'coral', CORAL_TIP: 'coral', CORAL_LIT: 'coral', CORAL_FOLD: 'coral', '*': 'stone'}
WALK_MPS, WALK_S, STANCE = 0.9, 1.6, 0.62
SIDES = (('_L', 1), ('_R', -1))


class Clay(Shell):
    """A shell that asks each primitive only about the points it could touch: many small parts, a tenth of the time."""

    def field(self, p):
        d = np.full(len(p), BIG)
        for op, prim, k, _c, _b in self.ops:
            if op == 'keep':
                d = -smin(-d, -prim(p), k)
                continue
            sign = 1 if op == 'add' else -1
            at = np.linalg.norm(p - prim.centre, axis=1) - prim.radius < sign * d + k
            if at.any():
                d[at] = sign * smin(sign * d[at], prim(p[at]), k)
        return d


class Crust(Clay):
    """A shell that casts no baked shade on the shells built before it: the stone under the coral must look clean when
    the coral is gone. It wakes when the builder comes to it, so it still takes the body's shade itself."""
    awake = False

    def bounds(self):
        self.awake = True
        return super().bounds()

    def field(self, p):
        return super().field(p) if self.awake else np.full(len(p), BIG)


# --- Stone --------------------------------------------------------------------------------------------------------------
def solid(c, N, s, worn):
    """The space inside planes with outward normals N at distances s from c, its edges rounded by worn."""
    def planes(p):
        return (p - c) @ N.T - s

    def f(p):
        d = planes(p)
        m = d.max(1)
        return m + worn * np.log(np.exp((d - m[:, None]) / worn).sum(1))
    out = Prim(f, c, 1.0)
    out.planes, out.up = planes, N[:, 1]
    return out


def broken(stone, k, seed):
    """What weather does to it: spalled faces k deep, and a crack or two."""
    near = lambda p, d: (k * (0.55 * noise(p, 0.16, seed % 60) + 0.28 * noise(p, 0.050, seed % 60 + 1) - 0.25)  # noqa: E731
                         + 1.1 * k * np.exp(-(noise(p * [1, 1.5, 1], 0.36, seed % 60 + 2) / 0.05) ** 2))

    def f(p):
        d = stone(p)
        at = np.abs(d) < 0.09
        if at.any():
            d[at] += near(p[at], d[at])
        return d
    out = Prim(f, stone.centre, stone.radius)
    out.planes, out.up = stone.planes, stone.up
    return out


def hewn(c, half, seed=0, R=None, top=1.0, bottom=1.0, sides=4, chips=3, bite=0.05, worn=0.012):
    """A dressed stone: a block, or a drum of more sides, wider or narrower at its top or bottom, corners knocked off."""
    c, (hx, hy, hz), R = V(c), half, np.eye(3) if R is None else R
    rng = np.random.default_rng(seed)
    a = np.arange(sides) * 2 * np.pi / sides
    rad = np.hypot(hx * np.cos(a), hz * np.sin(a))
    N = np.stack([np.cos(a), rad * (bottom - top) / (2 * hy), np.sin(a)], 1)
    ln = np.linalg.norm(N, axis=1, keepdims=True)
    N, s = np.vstack([N / ln, [[0, 1, 0], [0, -1, 0]]]), np.concatenate([rad * (bottom + top) / 2 / ln[:, 0], [hy, hy]])
    m = a + np.pi / sides
    ring = np.stack([hx * np.cos(m), hz * np.sin(m)], 1) / np.cos(np.pi / sides)
    corner = np.vstack([np.insert(ring * k, 1, y, axis=1) for k, y in ((top, hy), (bottom, -hy))])
    for i in rng.permutation(len(corner))[:chips]:
        n = corner[i] / np.abs(corner[i]).max() * rng.uniform(0.6, 1.2, 3)
        n /= np.linalg.norm(n)
        N, s = np.vstack([N, n]), np.append(s, corner[i] @ n - bite * rng.uniform(0.7, 1.7))
    out = solid(c, N @ R.T, s, worn)
    out.radius = np.linalg.norm(corner, axis=1).max() * 1.05
    if chips:
        out = broken(out, 0.007 + 0.03 * min(half), seed)
    out.corners = c + corner * 0.94 @ R.T
    return out


def rubble(c, r, seed, R=None, n=13, chip=0.76, worn=0.010):
    """Broken stone: chipped planes laid round an ellipsoid of radii r."""
    c, r, R = V(c), V(r), np.eye(3) if R is None else R
    rng = np.random.default_rng(seed)
    i = np.arange(n) + 0.5
    y, a = 1 - 2 * i / n, i * 2.39996 + rng.uniform(0, 6.28)
    N = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1) + rng.normal(0, 0.17, (n, 3))
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    out = solid(c, N @ R.T, np.linalg.norm(N * r, axis=1) * rng.uniform(chip, 1.0, n), worn)
    out.radius = r.max() * 1.35
    out = broken(out, 0.024, seed)
    out.corners = c + np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * r * 0.62 @ R.T
    return out


def tone(sh, rk, seed, strength=0.45):
    """Paint a stone's faces: the ones that look up lighter, some of the others darker, edge to edge."""
    rng = np.random.default_rng(seed)
    lit = rk.up + rng.normal(0, 0.25, len(rk.up)) > 0.55
    dim = ~lit & (rng.random(len(lit)) < 0.33)
    for pick, colour in ((lit, LIT), (dim, DIM)):
        if pick.any() and not pick.all():
            def won(p, pick=pick):
                d = rk.planes(p)
                return np.maximum(d[:, ~pick].max(1) - d[:, pick].max(1), rk(p) - 0.03)
            sh.paint(Prim(won, rk.centre, rk.radius), colour, 0.014, strength)


def lathe(c, profile, R=None):
    """A solid of revolution about Y: profile is a closed (radius, height) outline round c."""
    c, P, R = V(c), np.array(profile, float), np.eye(3) if R is None else R
    Q = np.roll(P, -1, 0)

    def f(p):
        q = (p - c) @ R
        u = np.stack([np.hypot(q[:, 0], q[:, 2]), q[:, 1]], 1)
        d, inside = np.full(len(u), BIG), np.zeros(len(u), bool)
        for a, b in zip(P, Q):
            e, w = b - a, u - a
            d = np.minimum(d, np.linalg.norm(w - np.clip(w @ e / (e @ e), 0, 1)[:, None] * e, axis=1))
            if a[1] != b[1]:
                inside ^= ((a[1] > u[:, 1]) != (b[1] > u[:, 1])) & (u[:, 0] < e[0] * (u[:, 1] - a[1]) / e[1] + a[0])
        return np.where(inside, -d, d)
    return Prim(f, c, np.linalg.norm(P, axis=1).max())


def below(y, wobble=0.10, seed=3):
    """Everything under a wavering tide line."""
    return Prim(lambda p: p[:, 1] - y - wobble * noise(p, 0.22, seed), (0, y, 0), BIG)


def curl(c, U, W, r, turns=1.6, tail=(), start=0.0, hand=1):
    """A wave drawn on a face with axes U and W: in from the tail, up, over and round into its own eye."""
    c, U, W = V(c), V(U), V(W)
    out = [c + U * u + W * w for u, w in tail]
    for q in np.linspace(0, 1, int(7 * turns) + 2):
        a, k = start + hand * q * turns * 2 * np.pi, r * (1 - 0.74 * q)
        out.append(c + (U * np.cos(a) + W * np.sin(a)) * k)
    return out


def skeleton():
    r = Rig()
    r.joint('root', None, (0, 0, 0))
    r.joint('hips', 'root', (0, 1.13, -0.04)).joint('spine', 'hips', (0, 1.34, -0.04)).joint('chest', 'spine', (0, 1.60, -0.02))
    r.joint('lintel', 'chest', (0.05, 2.84, 0.0)).joint('pad_L', 'chest', (0.60, 2.20, 0.0)).joint('pad_R', 'chest', (-0.56, 2.12, 0.0))
    r.joint('heart', 'chest', (0, 1.86, 0.30))
    r.joint('head', 'chest', (0, 2.82, 0.32)).joint('eyes', 'head', (0, 2.50, 0.55))
    ARM = {'arm_L': (0.84, 2.14, 0.0), 'fore_L': (0.99, 1.54, -0.04), 'hand_L': (1.03, 0.90, 0.10),
           'arm_R': (-0.80, 2.06, 0.0), 'fore_R': (-0.93, 1.52, -0.04), 'hand_R': (-0.98, 0.98, 0.10)}
    for s, _ in SIDES:
        r.joint('arm' + s, 'chest', ARM['arm' + s]).joint('fore' + s, 'arm' + s, ARM['fore' + s]).joint('hand' + s, 'fore' + s, ARM['hand' + s])
    r.joint('thigh_L', 'hips', (0.29, 1.10, -0.04), sym=True).joint('shin_L', 'thigh_L', (0.36, 0.64, 0.05), sym=True)
    r.joint('foot_L', 'shin_L', (0.39, 0.24, -0.04), sym=True)
    r.joint('apron', 'hips', (0, 1.14, 0.30))
    r.chain('kelp', 'lintel', [(0.90, 2.90, 0.10), (0.93, 2.62, 0.12), (0.92, 2.36, 0.12)], spring=(0.25, 0.22, 5))
    r.chain('weed', 'hips', [(-0.40, 1.16, 0.10), (-0.44, 0.92, 0.13)], spring=(0.25, 0.22, 5))
    return r


def make():
    r = skeleton()
    sh, corners = [], {}

    def stone(bone, tris, voxel, *items, knob=None, silt=None, name=None):
        """One bone's stones, melted only where they touch: hewn or rubble prims, or (prim, colour)."""
        s = Clay(name or bone, voxel, tris, soft=0.004, edge=0.004, light=2.3)
        if knob:
            s.add(ball(r.at(bone), knob), DEEP, bone, 0.01)
        for i, it in enumerate(items):
            rk, colour = it if isinstance(it, tuple) else (it, STONE)
            s.add(rk, colour, bone, 0.008)
            if hasattr(rk, 'planes') and colour == STONE:
                tone(s, rk, len(bone) * 31 + i * 5)
            if hasattr(rk, 'corners'):
                corners.setdefault(bone, []).append(rk.corners)
        s.paint(Prim(lambda p: 0.18 - noise(p, 0.30, 17), r.at(bone), BIG), DIM, 0.35, 0.42)   # damp patches
        if silt:
            s.paint(below(silt), SILT, 0.20, 0.9)
        sh.append(s)
        return s

    # --- The gate: chest, posts, lintel.
    ch = stone('chest', 620, 0.017, hewn((0, 1.90, 0.0), (0.50, 0.33, 0.36), 3, top=1.12, bottom=0.82, chips=5, bite=0.07),
               hewn((0.43, 2.50, -0.06), (0.135, 0.38, 0.19), 5, top=0.9, bottom=1.15, chips=1), hewn((-0.43, 2.48, -0.06), (0.135, 0.38, 0.19), 6, top=0.9, bottom=1.15, chips=2),
               hewn((0, 2.27, -0.20), (0.33, 0.10, 0.12), 8, chips=1), knob=0.24)
    heart = V(0, 1.87, 0.36)
    ch.cut(cone(heart - V(0, 0, 0.05), heart + V(0, 0, 0.08), 0.12, 0.19), 0.012, DEEP)

    def front(x, y, out=0.0):
        """A point on the chest's leaning face."""
        return V(x, y, 0.36 * (0.97 + 0.15 * (y - 1.90) / 0.33) + out)
    cracks = [((0.10, 1.96), (0.20, 2.01), (0.24, 2.11), (0.38, 2.15)), ((-0.12, 1.92), (-0.25, 1.93), (-0.31, 2.04), (-0.44, 2.05)), ((-0.08, 1.77), (-0.17, 1.72), (-0.17, 1.62)), ((0.11, 1.78), (0.24, 1.76), (0.29, 1.66))]
    for pts in cracks:
        ch.cut(curve([front(*q) for q in pts], (0.044, 0.034, 0.026, 0.012), 6), 0.004, DEEP)
    ch.cut(box((0, 1.90, -0.385), (0.29, 0.21, 0.055), 0.03, rot(-9)), 0.006, DIM)
    li = stone('lintel', 430, 0.018, hewn((0.14, 2.95, 0.0), (0.74, 0.115, 0.26), 12, rot(0, 0, 1), top=1.03, chips=2),
               hewn((0.95, 3.005, 0.0), (0.17, 0.115, 0.25), 13, rot(0, 0, 16), chips=1), rubble((-0.60, 2.955, 0.02), (0.15, 0.125, 0.22), 16),
               hewn((0.20, 3.10, -0.01), (0.74, 0.055, 0.32), 14, rot(0, 0, 2), top=0.94, chips=3), hewn((1.02, 3.18, -0.01), (0.19, 0.055, 0.31), 15, rot(0, 0, 20), top=0.92, chips=1))
    li.cut(curve([(-0.20, 3.2, 0.33), (-0.14, 3.05, 0.29), (-0.22, 2.94, 0.27), (-0.17, 2.82, 0.27)], (0.03, 0.02, 0.012), 6), 0.004, DEEP)
    li.paint(Prim(lambda p: 3.10 - p[:, 1] + 0.10 * noise(p, 0.26, 5), (0, 3.1, 0), BIG), ALGAE, 0.05, 0.85)
    ch.cut(curve([(0.33, 2.80, 0.12), (0.42, 2.66, 0.13), (0.36, 2.54, 0.13), (0.46, 2.40, 0.14)], (0.028, 0.02, 0.010), 6), 0.004, DEEP)

    pad = stone('pad_L', 280, 0.018, hewn((0.80, 2.28, 0.0), (0.25, 0.23, 0.31), 21, rot(0, 0, -7), top=0.78, bottom=1.06, chips=3, bite=0.06))
    pad.cut(box((0.80, 2.27, 0.335), (0.185, 0.165, 0.045), 0.03, rot(-9, 0, -7)), 0.006, DIM)
    stone('pad_R', 230, 0.018, rubble((-0.72, 2.18, 0.02), (0.22, 0.20, 0.27), 34, rot(0, 0, 24)), (rubble((-0.64, 2.36, -0.04), (0.13, 0.12, 0.17), 37, rot(20, 0, 10)), STONE),
          (rubble((-0.86, 2.06, -0.10), (0.13, 0.12, 0.16), 39), DIM))

    # --- The waist and what hangs from it.
    stone('spine', 160, 0.018, hewn((0, 1.45, -0.03), (0.33, 0.085, 0.27), 41, top=1.05, sides=8, chips=2), knob=0.2)
    hp = stone('hips', 240, 0.018, hewn((0, 1.20, -0.03), (0.41, 0.13, 0.29), 44, top=0.92, chips=3), hewn((0, 1.05, -0.08), (0.24, 0.10, 0.22), 45, top=1.1, bottom=0.8, chips=2))
    hp.paint(below(1.12), SILT, 0.14, 0.6)
    ap = stone('apron', 180, 0.016, hewn((0, 0.90, 0.30), (0.20, 0.27, 0.05), 47, top=1.08, bottom=0.86, chips=2, bite=0.05), silt=0.70)
    ap.cut(box((0, 0.93, 0.36), (0.145, 0.17, 0.03), 0.02), 0.005, DIM)

    # --- The bell.
    B = V(0, 2.50, 0.32)
    bell = [(0, 0.30), (0.10, 0.295), (0.175, 0.255), (0.205, 0.18), (0.222, 0.02), (0.25, -0.12), (0.30, -0.22), (0.335, -0.265), (0.335, -0.31), (0.27, -0.31), (0.21, -0.18), (0.18, -0.02), (0, 0.02)]
    hd = Clay('head', 0.013, 760, soft=0.004, edge=0.004, light=2.0)
    hd.add(lathe(B, bell), STONE, 'head', 0.01)
    corners['head'] = [B + np.array([[x * 0.28, y, z * 0.28] for x in (-1, 1) for y in (-0.31, 0.29) for z in (-1, 1)])]
    for x in (1, -1):   # brows like two lintels leaning on a nose guard
        hd.add(hewn(B + V(x * 0.105, 0.088, 0.205), (0.125, 0.040, 0.065), 51 + x, rot(8, x * 24, x * 15), chips=1, bite=0.02, worn=0.007), BROW, 'head', 0.008)
    hd.cut(box(B + V(0, 0.012, 0.25), (0.165, 0.046, 0.12), 0.012), 0.004, '#24393D')
    hd.paint(box(B + V(0, 0.012, 0.2), (0.17, 0.05, 0.14), 0.01), '#24393D', 0.008)
    hd.add(hewn(B + V(0, -0.055, 0.238), (0.027, 0.125, 0.040), 55, rot(-11), top=0.75, bottom=1.3, chips=0, worn=0.006), BROW, 'head', 0.006)
    for x in (-0.150, -0.085, 0.085, 0.150):
        z = np.sqrt(0.24 ** 2 - x * x)
        hd.cut(cone(B + V(x, -0.075, z), B + V(x * 1.12, -0.165, z + 0.03), 0.017, 0.020), 0.003, '#24393D')
    hd.cut(curve([B + V(-0.20, 0.27, 0.10), B + V(-0.17, 0.16, 0.15), B + V(-0.20, 0.10, 0.12), B + V(-0.18, 0.02, 0.17)], (0.03, 0.02, 0.012), 6), 0.004, DEEP)
    hd.cut(rubble(B + V(-0.27, -0.33, 0.20), (0.10, 0.09, 0.10), 58), 0.006, DEEP)
    hd.paint(Prim(lambda p: B[1] + 0.17 - p[:, 1] + 0.05 * noise(p, 0.12, 9), B, BIG), ALGAE, 0.06, 0.45)
    sh.append(hd)

    # --- Arms: the slab and the wreck.
    F, G = rot(-9, 0, -7), rot(-19, 0, 3)     # how the shoulder's and the slab's fronts lean
    stone('arm_L', 160, 0.018, hewn((0.92, 1.84, -0.02), (0.165, 0.23, 0.185), 61, rot(4, 0, 14), top=0.92, bottom=1.08, sides=8, chips=2), knob=0.17)
    fl = stone('fore_L', 300, 0.018, hewn((1.02, 1.20, 0.02), (0.235, 0.33, 0.26), 63, rot(-12, 0, 3), top=0.80, bottom=1.12, chips=4, bite=0.06), knob=0.16, silt=0.86)
    fl.cut(box((1.03, 1.18, 0.30), (0.17, 0.225, 0.045), 0.03, G), 0.006, DIM)
    fl.cut(box((1.29, 1.19, 0.005), (0.055, 0.22, 0.19), 0.03, G @ rot(0, 0, 7)), 0.006, DIM)
    fl.cut(curve([(0.80, 1.38, 0.24), (0.88, 1.24, 0.27), (0.84, 1.10, 0.28), (0.92, 0.98, 0.32)], (0.03, 0.022, 0.012), 6), 0.004, DEEP)
    stone('arm_R', 160, 0.018, rubble((-0.86, 1.86, -0.02), (0.165, 0.23, 0.18), 66, rot(0, 0, -14), chip=0.84), knob=0.15)
    stone('fore_R', 190, 0.018, hewn((-0.955, 1.28, 0.02), (0.165, 0.245, 0.17), 68, rot(-12, 0, -4), top=0.84, bottom=1.08, sides=6, chips=3, bite=0.05), knob=0.13)
    c, q = V(1.055, 0.62, 0.16), 1.15
    fist = [hewn(c + V(0, 0.05, -0.05) * q, V(0.225, 0.15, 0.20) * q, 71, top=0.90, chips=2)]
    for i, x in enumerate((-0.155, 0.0, 0.155)):   # three fingers rolled under, knuckles ahead
        fist.append(hewn(c + V(x, 0.0, 0.17) * q, V(0.071, 0.135, 0.095) * q, 72 + i, rot(-8), top=0.9, chips=2, bite=0.03, worn=0.009))
        fist.append(hewn(c + V(x, -0.165, 0.03 - 0.02 * i) * q, V(0.069, 0.080, 0.17) * q, 75 + i, chips=2, bite=0.03, worn=0.009))
    fist.append(hewn(c + V(-0.235, -0.06, 0.08) * q, V(0.060, 0.09, 0.16) * q, 79, rot(-26, 8, 0), chips=2, bite=0.03, worn=0.009))
    stone('hand_L', 540, 0.015, *fist, knob=0.15, silt=0.52)
    c = V(-0.985, 0.76, 0.14)
    claw = [hewn(c + V(0, 0.06, -0.01), (0.125, 0.115, 0.155), 81, top=0.85, chips=2, bite=0.03)]
    for i, z in enumerate((-0.12, 0.0, 0.12)):
        claw.append(hewn(c + V(-0.045, -0.10, z), (0.055, 0.095, 0.050), 82 + i, rot(0, 0, -14), chips=1, bite=0.02, worn=0.008))
        claw.append(hewn(c + V(0.0, -0.225, z * 1.05), (0.048, 0.085, 0.045), 86 + i, rot(0, 0, 26), top=1.15, bottom=0.7, chips=1, bite=0.02, worn=0.008))
    claw.append(hewn(c + V(0.09, -0.05, 0.165), (0.045, 0.115, 0.050), 91, rot(-18, 0, 10), top=1.1, bottom=0.75, chips=1, bite=0.02, worn=0.008))
    stone('hand_R', 420, 0.012, *claw, knob=0.12, silt=0.58)

    # --- Legs like plinths.
    for s, x in SIDES:
        stone('thigh' + s, 160, 0.018, hewn((x * 0.325, 0.88, 0.0), (0.19, 0.19, 0.21), 101 + x, rot(-8, 0, x * 8), top=1.05, sides=8, chips=3), knob=0.17)
        stone('shin' + s, 190, 0.018, hewn((x * 0.375, 0.44, 0.0), (0.215, 0.19, 0.225), 105 + x, rot(6, 0, x * 2), top=0.82, bottom=1.12, chips=3, bite=0.06), knob=0.15, silt=0.55)
        toes = [hewn((x * (0.41 + dx), 0.095, z), (w, 0.095, 0.13), 111 + i + x * 4, rot(0, x * (5 + dx * 60), 0), top=0.86, chips=2, bite=0.03) for i, (dx, z, w) in enumerate(((-0.155, 0.30, 0.095), (0.015, 0.335, 0.085), (0.165, 0.29, 0.075)))]
        ft = stone('foot' + s, 300, 0.016, hewn((x * 0.405, 0.125, 0.02), (0.265, 0.125, 0.27), 117 + x, rot(0, x * 5, 0), top=0.80, chips=2), *toes, silt=0.34)
        ft.keep(plane((0, 0.003, 0), (0, -1, 0)), 0.003)

    # --- Relief: waves raised in sunk panels.
    def carve(name, tris, *lines, colour=LIT):
        for i, (pts, w, n, bone, face) in enumerate(lines):
            s = Clay(f'{name}{i}', 0.0095, int(tris * n / sum(q[2] for q in lines)), soft=0.004, edge=0.004, light=1.0)
            sh.append(s.add(curve(pts, (w * 0.8, w, w, w * 0.9), n, flat=(face, 0.75)), colour, bone, 0.004))
    carve('waves', 1050,
          (curl(V(0.80, 2.285, 0.30), F @ V(1, 0, 0), F @ V(0, 1, 0), 0.120, 1.45, ((-0.17, -0.135), (0.0, -0.145)), -0.9), 0.024, 26, 'pad_L', F @ V(0, 0, 1)),
          (curl(V(1.03, 1.225, 0.272), G @ V(1, 0, 0), G @ V(0, 1, 0), 0.130, 1.45, ((-0.13, -0.20), (0.05, -0.19)), -0.8), 0.026, 28, 'fore_L', G @ V(0, 0, 1)),
          (curl(V(1.253, 1.20, 0.0), G @ V(0, 0, -1), G @ V(0.10, 1, 0), 0.150, 1.45, ((-0.20, -0.20), (0.0, -0.205)), -0.8), 0.030, 26, 'fore_L', G @ V(1, -0.1, 0)),
          (curl(V(0.02, 0.965, 0.328), V(-1, 0, 0), V(0, 1, 0), 0.090, 1.2, ((-0.11, -0.15), (0.03, -0.14)), -0.8), 0.019, 20, 'apron', (0, 0, 1)),
          (curl(V(0.0, 1.93, -0.348), V(-1, 0, 0), V(0, 1, -0.164), 0.140, 1.45, ((-0.25, -0.16), (0.0, -0.165)), -0.8), 0.029, 26, 'chest', (0, 0.16, 1)),
          *((curl(V(x, 2.955 + 0.018 * x, 0.262), V(1, 0, 0), V(0, 1, 0), 0.074, 1.05, ((-0.20, -0.075), (-0.03, -0.085)), -0.8), 0.022, 13, 'lintel', (0, 0, 1)) for x in (0.16, 0.56)))
    # A raised ring round the heart, burst where the cracks run out of it.
    ring = lambda a, b: [front(0.262 * np.cos(q), 1.865 + 0.232 * np.sin(q), 0.0) for q in np.radians(np.linspace(a, b, 6))]
    carve('ring', 170, (ring(54, 146), 0.048, 7, 'chest', (0, -0.16, 1)), (ring(176, 224), 0.048, 4, 'chest', (0, -0.16, 1)), (ring(250, 314), 0.048, 5, 'chest', (0, -0.16, 1)), (ring(338, 380), 0.048, 4, 'chest', (0, -0.16, 1)))

    # --- Bronze.
    def band(c, half, bone, R=None, sides=4, top=1.0):
        return hewn(c, half, 0, R, top=top, sides=sides, chips=0, worn=0.006), bone
    metal = {b: Clay('bronze_' + b, 0.011, n, soft=0.004, edge=0.004, light=1.8) for b, n in
             (('hips', 270), ('fore_L', 130), ('fore_R', 100), ('shin_L', 130), ('shin_R', 130), ('head', 230), ('lintel', 130))}
    sh += metal.values()
    bands = [band((0, 1.31, -0.03), (0.405, 0.045, 0.30), 'hips'), band((1.045, 1.485, -0.045), (0.215, 0.040, 0.235), 'fore_L', rot(-12, 0, 3), top=0.96),
             band((-0.985, 1.095, 0.062), (0.200, 0.038, 0.205), 'fore_R', rot(-12, 0, -4), 6), band((0.385, 0.285, -0.01), (0.262, 0.035, 0.272), 'shin_L', rot(6, 0, 2)),
             band((-0.385, 0.285, -0.01), (0.262, 0.035, 0.272), 'shin_R', rot(6, 0, -2))]
    for prim, bone in bands:
        m = metal[bone].add(prim, BRONZE, bone, 0.002)
        y = prim.centre[1]
        m.paint(Prim(lambda p, q=prim, y=y: np.maximum(q(p) - 0.03, p[:, 1] - y + 0.022 - 0.02 * noise(p, 0.09, 4)), prim.centre, prim.radius), VERDIGRIS, 0.018, 0.9)
    lip = [(0.24, -0.20), (0.305, -0.205), (0.352, -0.255), (0.352, -0.325), (0.30, -0.325), (0.24, -0.25)]
    m = metal['head'].add(lathe(B, lip), BRONZE, 'head', 0.002).paint(lathe(B, [(0.2, -0.29), (0.4, -0.29), (0.4, -0.4), (0.2, -0.4)]), VERDIGRIS, 0.02, 0.8)
    m.cut(rubble(B + V(-0.27, -0.33, 0.20), (0.105, 0.10, 0.105), 58), 0.003, DEEP)
    m.add(torus(B + V(0, 0.315, 0), 0.058, 0.024, (0, 0, 1)), BRONZE, 'head', 0.002)
    m = metal['lintel'].add(hewn((0, 2.862, 0.29), (0.085, 0.035, 0.10), 0, chips=0, worn=0.006), BRONZE, 'lintel', 0.002)
    # Rods left standing where the lintel and the shoulder broke.
    m.add(curve([(-0.62, 2.97, 0.08), (-0.80, 2.99, 0.09), (-0.90, 2.93, 0.10)], (0.024, 0.024, 0.022), 4), BRONZE, 'lintel', 0.002)
    m.add(curve([(-0.62, 2.95, -0.09), (-0.78, 2.93, -0.10), (-0.83, 3.01, -0.10)], (0.024, 0.024, 0.022), 4), BRONZE, 'lintel', 0.002)
    for q, bone in (((-0.31, 1.31, 0.275), 'hips'), ((0.31, 1.31, 0.275), 'hips'), ((0.94, 1.49, 0.195), 'fore_L'), ((1.14, 1.49, 0.195), 'fore_L'),
                    ((0.26, 0.29, 0.26), 'shin_L'), ((0.51, 0.29, 0.26), 'shin_L'), ((-0.26, 0.29, 0.26), 'shin_R'), ((-0.51, 0.29, 0.26), 'shin_R')):
        metal[bone].add(ball(q, 0.034), BRONZE_LIT, bone, 0.002)
    metal['hips'].add(cone((0, 1.27, 0.26), (0, 1.27, 0.315), 0.105, 0.085), BRONZE, 'hips', 0.002).add(ball((0, 1.27, 0.35), 0.045), BRONZE_LIT, 'hips', 0.004)
    metal['hips'].paint(torus((0, 1.27, 0.33), 0.055, 0.016, (0, 0, 1)), VERDIGRIS, 0.012)

    # --- What the water left: kelp and algae.
    kp = Clay('kelp', 0.013, 240, soft=0.07, edge=0.03, light=0.5)
    for dx, dz, ln, w in ((0.0, 0.29, 0.52, 0.062), (-0.13, 0.30, 0.34, 0.052), (0.12, 0.27, 0.36, 0.05)):
        a = V(0.90 + dx, 3.10 + dx * 0.3, dz)
        kp.add(curve([a - V(0, 0, 0.05), a + V(0, -0.02, 0.05), a + V(0.03, -ln * 0.5, 0.06), a + V(-0.01, -ln, 0.05)], (w * 0.7, w * 0.8, w, 0.012), 7, flat=((0, 0, 1), 0.5)), KELP,
               {'lintel': 0.25, 'kelp0': 0.35, 'kelp1': 0.4 if ln > 0.4 else 0.2, **({} if ln > 0.4 else {'kelp0': 0.55})}, 0.015)
        kp.paint(ball(a + V(0, -ln, 0.05), 0.13), KELP_LIT, 0.14, 0.9)
    for a_, ln, w in ((-0.36, 0.44, 0.058), (-0.24, 0.30, 0.05)):
        a = V(a_, 1.28, 0.30)
        kp.add(curve([a - V(0, 0, 0.04), a + V(0, 0.0, 0.045), a + V(-0.03, -ln * 0.5, 0.06), a + V(0.01, -ln, 0.05)], (w * 0.7, w * 0.8, w, 0.012), 7, flat=((0, 0, 1), 0.5)), KELP, {'hips': 0.3, 'weed0': 0.7}, 0.015)
        kp.paint(ball(a + V(0, -ln, 0.05), 0.12), KELP_LIT, 0.14, 0.9)
    sh.append(kp)
    al = Clay('algae', 0.016, 190, soft=0.01, edge=0.02, light=0.5)
    for q, w, bone in (((0.78, 2.50, 0.10), 0.13, 'pad_L'), ((0.70, 2.52, -0.06), 0.12, 'pad_L'), ((0.88, 2.48, -0.10), 0.11, 'pad_L'), 
                       ((0.45, 0.255, 0.16), 0.11, 'foot_L'), ((0.33, 0.255, 0.18), 0.085, 'foot_L'), ((-0.36, 0.25, 0.17), 0.10, 'foot_R'), ((1.18, 0.825, 0.22), 0.08, 'hand_L')):
        al.add(ell(q, (w, w * 0.42, w * 0.95)), ALGAE, bone, 0.03)
        al.paint(ell(V(q) + V(0, w * 0.4, 0), (w * 0.8, w * 0.3, w * 0.8)), KELP_LIT, w * 0.5, 0.6)
    sh.append(al)

    # --- Sea light.
    gl = Clay('eyes', 0.0075, 88, kind='glow', edge=0.01)
    for x, q in ((0.092, 1.0), (-0.092, 0.92)):
        gl.add(ell(B + V(x, 0.008, 0.208), V(0.052, 0.022, 0.022) * q, rot(0, x * 260, x * 170)), SEA_HOT, 'eyes', 0)
    sh.append(gl)
    ht = Clay('heartlight', 0.010, 190, kind='glow', soft=0.004, edge=0.01)
    ht.add(ell(heart - V(0, 0, 0.05), (0.118, 0.118, 0.07)), SEA, 'heart', 0.004)
    for pts in cracks:
        ht.add(curve([front(*q, -0.016) for q in pts], (0.030, 0.021, 0.016, 0.006), 6), SEA, 'heart', 0.004)
    ht.paint(ball(heart, 0.07), '#F2FFFB', 0.06)
    sh.append(ht)

    sh += coral(r, B)
    return Character('mob-siltwarden', r, sh, moves(r, corners), scale=1.0, lift=-0.6, size=1.9, extras={'walkMps': WALK_MPS})


# --- The crust ----------------------------------------------------------------------------------------------------------
def coral(r, B):
    """Domes of brain coral over the heart and shoulders, antlers of staghorn out of them."""
    out = []

    def shell(name, tris, voxel=0.015):
        s = Crust(name, voxel, tris, kind='crust', soft=0.004, edge=0.012, ao=0.75, light=1.3)
        out.append(s)
        return s

    def dome(s, c, n, w, bone, seed, thick=0.55, folds=False):
        """A cushion of coral facing n: brain coral with its folds pressed in, or finger coral."""
        c, n = V(c), V(n) / np.linalg.norm(n)
        x = np.cross(n, V(0.1, 1, 0.2))
        x /= np.linalg.norm(x)
        y = np.cross(n, x)
        s.add(ell(c, (w, w * 0.92, w * thick), np.stack([x, y, n], 1)), CORAL, bone, 0.03)
        rng = np.random.default_rng(seed)
        a0 = rng.uniform(0, 6.28)
        if not folds:   # finger coral: blunt pale knobs all over it
            for i in range(7):
                u, a = np.sqrt((i + 0.3) / 7), a0 + i * 2.4
                q = V(np.cos(a) * u, np.sin(a) * u, np.sqrt(1 - u * u))
                o = q @ (np.stack([x, y, n]) * V(w, w * 0.92, w * thick)[:, None])
                g = rng.uniform(0.17, 0.25) * w
                e = c + o * 1.12 + n * w * 0.10
                s.add(cone(c + o * 0.8, e, g * 1.15, g), CORAL, bone, 0.015).paint(ball(e + (o + n * w * 0.3) * 0.3, g * 1.1), CORAL_TIP, g * 1.2, 0.95)
            return
        e = np.cos(a0) * x + np.sin(a0) * y, -np.sin(a0) * x + np.cos(a0) * y
        for k in range(3):
            pts = []
            for u in np.linspace(-0.95, 0.95, 6):
                v = (k - 1) * 0.52 + 0.17 * np.sin(u * 4.5 + k * 2 + a0)
                q = min(0.98, np.hypot(u, v))
                pts.append(c + (e[0] * u + e[1] * v) * w * 0.95 + n * w * thick * np.sqrt(1 - q * q))
            s.cut(curve(pts, (w * 0.05, w * 0.09, w * 0.05), 9), 0.02, CORAL_FOLD)

    def antler(s, a, d, ln, w, bone, seed, forks=3):
        """A staghorn: a thick stem that bends and forks, blunt pale tips."""
        a, d = V(a), V(d) / np.linalg.norm(d)
        rng = np.random.default_rng(seed)
        side = np.cross(d, V(0.2, 0.1, 1))
        side /= np.linalg.norm(side)
        tip = a + d * ln + side * ln * 0.12
        mid = a + d * ln * 0.5 - side * ln * 0.07
        s.add(curve([a, mid, tip], (w, w * 0.8, w * 0.62), 5), CORAL, bone, 0.02)
        tips = [tip]
        for k in range(forks):
            u = 0.35 + 0.5 * k / max(forks - 1, 1)
            o = a + (mid - a) * min(1, u * 2) + (tip - mid) * max(0, u * 2 - 1)
            g = d * 0.75 + side * (1 if k % 2 else -1) * rng.uniform(0.7, 1.0) + V(0, 0.25, rng.uniform(-0.2, 0.5))
            g /= np.linalg.norm(g)
            l2 = ln * rng.uniform(0.42, 0.58) * (1.15 - 0.4 * u)
            e = o + g * l2 + d * l2 * 0.25
            s.add(curve([o, o + g * l2 * 0.55, e], (w * 0.72, w * 0.62, w * 0.52), 4), CORAL, bone, 0.02)
            tips.append(e)
        for t in tips:
            s.paint(ball(t, w * 1.3), CORAL_TIP, w * 1.6, 0.95)

    def fan(s, c, d, n, w, bone):
        """A shelf of plate coral growing along d out of a face that looks along n, its lip scalloped and pale."""
        c, d, n = V(c), V(d) / np.linalg.norm(d), V(n) / np.linalg.norm(n)
        x = np.cross(d, n)
        x /= np.linalg.norm(x)
        y = np.cross(n, x) * (1 if np.cross(n, x) @ d > 0 else -1)
        M = np.stack([x, y, np.cross(x, y)], 1)
        s.add(ell(c, (w * 0.72, w * 0.66, w * 0.20), M), CORAL_LIT, bone, 0.02)
        for a in (-78, -40, 0, 38, 76):
            a = np.radians(a)
            o = x * np.sin(a) + y * np.cos(a)
            s.add(ell(c + o * w * 0.66 + M[:, 2] * 0, (w * 0.30, w * 0.30, w * 0.13), M), CORAL_LIT, bone, 0.035)

        def lip(p):
            h = np.hypot((p - c) @ x, np.maximum((p - c) @ y, 0))
            return np.maximum(np.maximum(w * 0.84 - h, h - w * 1.05), np.abs((p - c) @ M[:, 2]) - w * 0.25)
        s.paint(Prim(lip, c, w), CORAL_TIP, w * 0.14, 0.95)

    c = shell('coral-chest', 1120, 0.014)
    dome(c, (0.0, 1.86, 0.34), (0, 0, 1), 0.23, 'chest', 1, 0.70, True)
    for q, d, n, w in (((-0.33, 1.98, 0.40), (-0.9, 0.5, 0.6), (0.3, 0.75, 0.8), 0.23), ((0.32, 1.92, 0.40), (0.9, 0.2, 0.7), (-0.2, 0.8, 0.8), 0.22), ((-0.24, 1.76, 0.39), (-0.6, -0.3, 0.9), (0.2, 0.85, 0.5), 0.20),
                       ((0.04, 1.67, 0.40), (0.1, -0.3, 1), (0, 0.9, 0.5), 0.23), ((0.27, 1.71, 0.36), (0.9, -0.4, 0.7), (-0.1, 0.8, 0.6), 0.18)):
        fan(c, q, d, n, w, 'chest')
    antler(c, (-0.12, 1.96, 0.44), (-0.45, 0.35, 1), 0.34, 0.046, 'chest', 8, 2)
    antler(c, (0.16, 1.90, 0.44), (0.6, 0.15, 1), 0.36, 0.050, 'chest', 3, 2)
    s = shell('coral-horns', 1190)
    dome(s, (-0.76, 2.36, 0.08), (-0.5, 0.8, 0.5), 0.24, 'pad_R', 11)
    antler(s, (-0.78, 2.42, 0.06), (-0.45, 1, 0.1), 0.62, 0.066, 'pad_R', 1)
    antler(s, (-0.90, 2.30, 0.16), (-0.9, 0.35, 0.5), 0.40, 0.056, 'pad_R', 2, 2)
    dome(s, (0.98, 2.38, 0.12), (0.7, 0.6, 0.4), 0.20, 'pad_L', 12)
    antler(s, (1.02, 2.40, 0.10), (0.8, 0.55, 0.35), 0.42, 0.056, 'pad_L', 5, 2)
    antler(s, (0.42, 3.10, 0.05), (0.15, 1, 0.1), 0.40, 0.056, 'lintel', 7, 3)
    dome(s, (0.42, 3.12, 0.08), (0, 1, 0.3), 0.17, 'lintel', 13)
    h = shell('coral-head', 450, 0.013)
    dome(h, B + V(0.12, 0.17, 0.13), (0.5, 0.6, 0.7), 0.155, 'head', 21)
    dome(h, B + V(0.20, -0.10, 0.18), (0.7, 0, 0.7), 0.125, 'head', 22)
    antler(h, B + V(0.13, 0.22, 0.14), (0.45, 0.6, 0.8), 0.30, 0.042, 'head', 4, 2)
    antler(h, B + V(-0.16, 0.20, 0.12), (-0.7, 0.6, 0.6), 0.24, 0.038, 'head', 9, 2)
    a = shell('coral-arms', 420)
    dome(a, (1.20, 1.22, 0.12), (1, 0.1, 0.5), 0.20, 'fore_L', 31)
    antler(a, (1.22, 1.28, 0.12), (1, 0.55, 0.4), 0.28, 0.048, 'fore_L', 3, 2)
    dome(a, (-1.08, 1.34, 0.08), (-1, 0.2, 0.5), 0.16, 'fore_R', 32)
    antler(a, (-1.10, 1.36, 0.08), (-1, 0.6, 0.3), 0.27, 0.044, 'fore_R', 6, 2)
    dome(a, (0.44, 0.92, 0.18), (0.5, 0.2, 1), 0.14, 'thigh_L', 33)
    return out


# --- How it moves -------------------------------------------------------------------------------------------------------
def moves(r, corners=None, more=None):
    """Poses are plain tables of numbers, so a clip is a walk between them and shared ends meet exactly."""
    def table(**kw):
        base = dict(hips=(0, 0, 0, 0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), head=(0, 0, 0), lintel=(0, 0, 0), apron=(0,), fL=(0, 0, 0, 0), fR=(0, 0, 0, 0),
                    hL=(1.04, 0.92, 0.22, -6, 0, 2), hR=(-1.02, 0.98, 0.26, -10, 0, -4), pL=(0.7, 0, -1), pR=(-0.7, 0, -1))
        base.update(kw)
        return {k: V(*v) if len(v) > 1 else np.array(v, float) for k, v in base.items()}

    def off(a, **kw):
        return {k: v + (V(*kw[k]) if k in kw and len(v) > 1 else np.array(kw.get(k, 0.0))) for k, v in a.items()}

    def between(t, *kv):
        return {k: keys(t, *[(q[0], q[1][k], *q[2:]) for q in kv]) for k in kv[0][1]}

    def put(d):
        p = Pose(r)
        p.move('hips', *d['hips'][:3])
        for j in ('hips', 'spine', 'chest', 'head', 'lintel'):
            p.rot(j, *d[j][-3:])
        p.rot('apron', d['apron'][0] - d['hips'][3])
        for s, sg in SIDES:
            f = d['f' + s[1]]
            p.reach('thigh' + s, 'shin' + s, 'foot' + s, r.at('foot' + s) + f[:3], (sg * 0.3, 0, 1), rot(0, sg * 5, 0) @ rot(f[3], 0, 0))
            h = d['h' + s[1]]
            p.reach('arm' + s, 'fore' + s, 'hand' + s, h[:3], d['p' + s[1]], rot(*h[3:]))
        return p

    # At rest the weight is on its right leg and the great fist hangs ahead of it.
    REST = table(hips=(-0.05, -0.055, 0, 2, -7, -1), spine=(3, 2, 2), chest=(4, 3, 3), head=(4, 7, -4), fL=(0.05, 0, 0.12, 0), fR=(-0.05, 0, -0.08, 0),
                 hL=(1.12, 0.80, 0.36, -10, -6, 4), hR=(-1.06, 0.95, 0.22, -12, 6, -6))

    def idle(t):
        def w(cycles, phase):   # from nothing at t = 0, so idle's first frame is the rest pose
            return wave(t, cycles, phase) - wave(0, cycles, phase)
        b = wave(t)
        return put(off(REST, hips=(0, 0.010 * b, 0, 0, 0, 0), spine=(-0.8 * b, 0, 0), chest=(-1.6 * w(1, -0.07), 1.2 * w(1, 0.3), 0), lintel=(0, 0, 0.5 * w(1, -0.2)),
                       head=(2.5 * w(1, 0.1), keys(t, (0, 0), (0.16, 0), (0.34, -24), (0.56, -24), (0.76, 10), (0.88, 10), (1, 0)), 3.0 * w(2, 0.1)), apron=(1.5 * w(1, 0.2),),
                       hL=(0.01 * b, 0.022 * w(1, -0.05), 0.02 * w(1, 0.2), 0, 0, 0), hR=(-0.01 * b, 0.020 * w(1, -0.1), 0.02 * w(1, 0.15), 0, 0, 0)))

    def tread(phase, stride, lift, roll=14):
        q = phase % 1.0
        heel = np.sin(np.radians(roll)) * 0.40
        if q < STANCE:
            u = q / STANCE
            pitch = keys(u, (0, -6), (0.12, 0, ease_out), (0.75, 0), (1, roll, ease_in))
            return stride * (0.5 - u), max(0, np.sin(np.radians(pitch))) * 0.40 + max(0, -np.sin(np.radians(pitch))) * 0.25, pitch
        u = (q - STANCE) / (1 - STANCE)
        return stride * (-0.5 + ease(u)), lift * np.sin(np.pi * u ** 0.85) + (1 - u) ** 1.2 * heel + u * u * 0.026, keys(u, (0, roll), (0.6, 3), (1, -6))

    def walk(t):
        # A foot lands, the whole gate drops onto it and rings: the bell swings on after the body has stopped.
        u = (2 * t) % 1.0
        jolt = np.exp(-6 * u) * np.cos(14 * u) - np.exp(-6.0) * np.cos(14)
        sway, turn = wave(t, 1, -0.06), wave(t, 1, 0.24)
        z = {s: tread(t + ph, WALK_MPS * WALK_S * STANCE, 0.17) for s, ph in (('L', 0), ('R', 0.5))}
        d = table(hips=(0.095 * sway, -0.145 - 0.035 * jolt - 0.02 * np.cos(4 * np.pi * (t - 0.05)), 0.02, 5, -8 * turn, -4 * sway), spine=(4 + 1.5 * jolt, 5 * turn, 2 * sway), chest=(6 + 2.5 * jolt, 9 * turn, 5 * sway),
                  head=(-4 + 9 * wave(t, 2, -0.12), -7 * turn, -6 * wave(t, 1, -0.14)), lintel=(0, 0, 1.2 * jolt), apron=(-8 + 7 * wave(t, 2, 0.1),),
                  fL=(-0.02, z['L'][1], z['L'][0], z['L'][2]), fR=(0.02, z['R'][1], z['R'][0], z['R'][2]),
                  hL=(1.12 + 0.05 * sway, 0.78 - 0.03 * jolt + 0.05 * turn ** 2, 0.30 - 0.30 * wave(t, 1, 0.20), -12 + 14 * wave(t, 1, 0.15), 0, 3),
                  hR=(-1.06 + 0.05 * sway, 0.90 - 0.03 * jolt + 0.05 * turn ** 2, 0.26 + 0.30 * wave(t, 1, 0.20), -12 - 14 * wave(t, 1, 0.15), 0, -4))
        return put(d)

    # The swing: both fists over the lintel, then the ground.
    HIGH = table(hips=(0, -0.10, -0.10, -9, 0, 0), spine=(-9, 0, 0), chest=(-13, 0, 0), head=(16, 0, 0), apron=(-6,), fL=(0.06, 0, 0.12, 0), fR=(-0.06, 0, -0.10, 0),
                 hL=(0.60, 3.16, 0.40, -168, 0, 10), hR=(-0.52, 3.12, 0.42, -168, 0, -12), pL=(1, -0.2, 0.35), pR=(-1, -0.2, 0.35))
    MID = table(hips=(0.02, -0.13, -0.03, -1, -3, 0), spine=(0, 0, 0), chest=(-2, 0, 0), head=(2, 3, 0), fL=(0.055, 0, 0.12, 0), fR=(-0.055, 0, -0.09, 0),
                hL=(1.02, 1.75, 0.95, -85, 0, 4), hR=(-0.98, 1.80, 0.92, -85, 0, -6), pL=(1, -0.2, -0.3), pR=(-1, -0.2, -0.3))
    SLAM = table(hips=(0, -0.27, 0.10, 22, 0, 0), spine=(16, 0, 0), chest=(20, 0, 0), head=(-28, 0, 0), lintel=(3, 0, 0), apron=(-24,), fL=(0.06, 0, 0.12, 0), fR=(-0.06, 0, -0.10, 0),
                 hL=(0.40, 0.52, 1.18, -22, 0, 0), hR=(-0.30, 0.46, 1.20, -22, 0, 0), pL=(1, 0.1, -0.5), pR=(-1, 0.1, -0.5))

    def windup(t):
        d = between(t, (0, REST), (0.42, MID, ease_in), (0.82, HIGH, ease_out), (1, off(HIGH, chest=(-2, 0, 0), hL=(0, 0.03, -0.03, 0, 0, 0), hR=(0, 0.03, -0.03, 0, 0, 0))))
        return put(d)
    COIL = off(HIGH, chest=(-2, 0, 0), hL=(0, 0.03, -0.03, 0, 0, 0), hR=(0, 0.03, -0.03, 0, 0, 0))

    def strike(t):
        d = between(t, (0, COIL), (0.15, SLAM, ease_in), (0.22, off(SLAM, hips=(0, -0.03, 0.02, 2, 0, 0), chest=(4, 0, 0), head=(12, 0, 0), hL=(0, 0.04, 0, 0, 0, 0), hR=(0, 0.05, 0, 0, 0, 0))), (0.34, SLAM), (0.50, off(SLAM, head=(6, 0, 0))), (1, REST))
        q = keys(t, (0, 0), (0.15, 1, ease_in))
        arc = np.sin(np.pi * q) * (t < 0.15)
        rise = np.sin(np.pi * np.clip((t - 0.5) / 0.5, 0, 1))
        return put(off(d, hL=(0.10 * rise, 0.10 * rise, 0.55 * arc, 0, 0, 0), hR=(-0.10 * rise, 0.10 * rise, 0.55 * arc, 0, 0, 0)))

    # The stamp: a knee to the chest, the arms flung wide and the whole gate tipped back.
    LIFT = table(hips=(0.17, -0.03, -0.10, -15, 8, -9), spine=(-7, 0, -4), chest=(-10, 6, -5), head=(20, 0, 9), apron=(-38,), fL=(0.02, 0, 0.02, 0), fR=(-0.07, 0.80, 0.56, -20),
                 hL=(1.62, 1.98, 0.22, -40, 0, 80), hR=(-1.36, 2.04, 0.20, -40, 0, -78), pL=(0.2, -1, -0.4), pR=(-0.2, -1, -0.4))
    CROUCH = off(REST, hips=(0.10, -0.12, 0.02, 8, 4, 0), spine=(5, 0, 0), chest=(8, 0, 0), head=(8, 0, 0), hL=(0, 0.05, 0.1, 0, 0, 0), hR=(0, 0.05, 0.1, 0, 0, 0))
    TOP = off(LIFT, hips=(0, 0, -0.02, -3, 0, 0), chest=(-3, 0, 0), fR=(0, 0.05, 0, -4), hL=(0, 0.08, 0, 0, 0, 6), hR=(0, 0.08, 0, 0, 0, -6))
    STAMPED = table(hips=(-0.05, -0.24, 0.10, 14, -4, 3), spine=(9, 0, 2), chest=(12, -4, 2), head=(-6, 0, -5), lintel=(3, 0, 0), apron=(-22,), fL=(0.05, 0, 0.02, 0), fR=(-0.06, 0, 0.42, 0),
                    hL=(1.30, 0.86, 0.36, -10, 0, 24), hR=(-1.24, 0.92, 0.50, -14, 0, -26), pL=(0.7, 0, -1), pR=(-0.7, 0, -1))

    def stampup(t):
        d = between(t, (0, REST), (0.22, CROUCH), (0.62, LIFT, ease_out), (1, TOP))
        shake = 0.7 * np.sin(t * 70) * np.clip((t - 0.62) / 0.2, 0, 1) * (1 - np.clip((t - 0.92) / 0.08, 0, 1))
        return put(off(d, chest=(0, 0, shake)))

    def stamp(t):
        d = between(t, (0, TOP), (0.13, STAMPED, ease_in), (0.24, off(STAMPED, hips=(0, 0.05, -0.02, -4, 0, 0), chest=(-5, 0, 0), head=(-12, 0, 0), hL=(0.05, 0.12, 0, 0, 0, 6), hR=(-0.05, 0.12, 0, 0, 0, -6)), ease_out),
                    (0.42, off(STAMPED, hips=(0, -0.01, 0, 0, 0, 0))), (1, REST))
        step = np.sin(np.pi * np.clip((t - 0.5) / 0.4, 0, 1))
        return put(off(d, fR=(0, 0.07 * step, 0, 0)))

    def hit(t):
        e = keys(t, (0, 0), (0.17, 1, ease_out), (0.36, 0.7), (1, 0))
        return put(off(REST, hips=(0, -0.02 * e, -0.045 * e, -3 * e, 5 * e, 0), spine=(-3 * e, 3 * e, 0), chest=(-5 * e, 7 * e, -2 * e), lintel=(-2 * e, 0, 1.5 * e), head=(-15 * e, 10 * e, 9 * keys(t, (0, 0), (0.2, 1), (0.5, -0.6), (1, 0))),
                       hL=(0.05 * e, 0.05 * e, 0.05 * e, -8 * e, 0, 5 * e), hR=(-0.05 * e, 0.06 * e, 0.06 * e, -8 * e, 0, -6 * e)))

    REEL = off(REST, hips=(0.04, -0.06, -0.24, -13, 8, 4), spine=(-7, 4, 0), chest=(-10, 8, 4), head=(-14, 6, 14), lintel=(-4, 0, 2), fR=(-0.04, 0.02, -0.36, 10), hL=(0.12, 0.40, 0.10, -30, 0, 26), hR=(-0.18, 0.55, 0.05, -30, 0, -30))
    PROP = table(hips=(-0.02, -0.28, -0.10, 18, 10, 4), spine=(13, 4, 3), chest=(14, 6, 5), head=(12, -4, -6), lintel=(3, 0, -1), apron=(-24,), fL=(0.05, 0, 0.12, 0), fR=(-0.09, 0.03, -0.44, 9),
                 hL=(0.98, 0.53, 0.86, -8, -8, 0), hR=(-1.06, 0.88, 0.30, -20, 0, -14))

    def stagger(t):
        d = between(t, (0, REST), (0.15, REEL, ease_out), (0.40, PROP, ease_in), (0.48, off(PROP, hips=(0, -0.03, 0, 2, 0, 0), chest=(4, 0, 0), head=(8, 0, 0))), (0.62, PROP), (1, REST))
        step = np.sin(np.pi * np.clip((t - 0.66) / 0.24, 0, 1))
        return put(off(d, fR=(0, 0.09 * step, 0, 0), hL=(0, 0.06 * step, 0, 0, 0, 0)))

    # Down on the right knee, the great fist for a crutch, the chest left open.
    KNELT = table(hips=(-0.03, -0.55, 0.0, 4, -12, -5), spine=(8, 0, -4), chest=(6, 4, -5), head=(12, 6, 20), lintel=(1, 0, -3), apron=(-50,), fL=(0.12, 0, 0.46, 0), fR=(-0.08, 0.29, -0.50, 66),
                  hL=(1.10, 0.55, 0.62, 0, -10, 0), hR=(-0.92, 0.50, 0.36, -12, 0, -4), pL=(1, 0.1, -0.7), pR=(-0.8, 0, -1))

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.6, strike), bake(r, 'stampup', 1.1, stampup),
             bake(r, 'stamp', 0.6, stamp), bake(r, 'hit', 0.4, hit), bake(r, 'stagger', 1.2, stagger)]
    if more:    # another body on these bones brings moves of its own, made with the same tools (cast/form_golem.py)
        clips += more(put, table, off, between, REST)
    if corners is None:
        return clips

    # --- Death: the light goes in, then every stone remembers that it is only stone.
    BREAK = off(REST, hips=(0, -0.10, -0.06, -7, 4, 3), spine=(-5, 0, 3), chest=(-9, 4, 5), head=(-16, 0, 12), lintel=(-5, 0, -4), hL=(0.10, 0.12, 0.08, -10, 0, 14), hR=(-0.10, 0.20, 0.05, -10, 0, -16))
    # Where each comes to lie: seconds until it lets go, place on the ground, height of what is under it, turn.
    LIE = {'hips': (0.42, (0.02, -0.12), 0.0, (8, 20, 6)), 'spine': (0.40, (-0.12, 0.26), 0.0, (70, 10, 20)), 'chest': (0.46, (0.05, -0.02), 0.20, (-24, 14, 9)),
           'lintel': (0.50, (-0.10, 0.62), 0.04, (14, 9, -6)), 'pad_L': (0.40, (0.95, 0.16), 0.0, (10, 30, -38)), 'pad_R': (0.36, (-0.80, -0.34), 0.0, (-24, 20, -28)),
           'head': (0.34, (0.52, 1.00), 0.0, (22, 26, -68)), 'arm_L': (0.44, (0.92, -0.42), 0.0, (84, 20, 0)), 'fore_L': (0.40, (1.30, 0.55), 0.0, (-86, -28, 0)), 'hand_L': (0.36, (1.26, 1.12), 0.0, (-40, -30, 10)),
           'arm_R': (0.40, (-1.10, 0.10), 0.0, (80, -50, 0)), 'fore_R': (0.36, (-1.12, 0.62), 0.0, (-88, 40, 0)), 'hand_R': (0.34, (-0.86, 1.05), 0.0, (-80, 24, 0)),
           'thigh_L': (0.46, (0.50, -0.55), 0.0, (86, 12, 0)), 'shin_L': (0.44, (0.52, 0.30), 0.0, (30, 10, 14)), 'foot_L': (0.0, (0.46, 0.14), 0.0, (0, 8, 0)),
           'thigh_R': (0.46, (-0.42, -0.60), 0.0, (80, -24, 0)), 'shin_R': (0.44, (-0.52, 0.06), 0.0, (-24, -12, -14)), 'foot_R': (0.0, (-0.46, -0.10), 0.0, (0, -10, 0)),
           'apron': (0.38, (0.05, 0.86), 0.0, (-82, -14, 0))}
    pts = {b: np.vstack(corners[b]) - r.at(b) for b in LIE}

    def death(t):
        s = t * 1.8
        give = keys(s, (0, 0), (0.16, 1, ease_out), (0.34, 0.85), (0.60, 1.0))
        p = put({k: REST[k] * (1 - give) + BREAK[k] * give for k in REST})
        for b in r.names:
            if b not in LIE:
                continue
            R0, p0 = p.world(b)
            t0, (gx, gz), under, turn = LIE[b]
            R1 = rot(*turn)
            mid = pts[b].mean(0)
            foot = lambda R: -((pts[b] - mid) @ R.T)[:, 1].min()
            c0, floor = p0 + R0 @ mid, foot(R1) + under
            air = max(s - t0, 0.0)
            land = np.sqrt(2 * max(c0[1] - floor, 0.02) / 9.8)
            u = min(air / land, 1.0)
            R = Slerp([0, 1], Rotation.from_matrix([R0, R1]))(min(1.0, u * 0.88 + 0.12 * ease(np.clip((air - land) / 0.2, 0, 1)))).as_matrix()
            y = c0[1] - 4.9 * air * air if u < 1 else floor
            hop = 0.05 * min(1, c0[1]) * np.sin(np.pi * np.clip((air - land) / 0.20, 0, 1)) if u >= 1 else 0
            k = 1 - (1 - u) ** 1.3
            c = V(c0[0] * (1 - k) + gx * k, 0, c0[2] * (1 - k) + gz * k)
            c[1] = max(y + hop, foot(R) + under * u)
            i = r.i(b)
            PR, pp = p.world(r.names[r.parent[i]])
            p.R[i] = PR.T @ R
            p.T[i] = PR.T @ (c - R @ mid - pp) - r.offset(i)
        lie = keys(s, (0.55, 0), (1.05, 1, ease_in))   # what hung now lies along the ground
        p.rot('kelp0', -84 * lie).rot('weed0', -70 * lie)
        dark = keys(s, (0.10, 0), (0.30, 1, ease_in))
        return p.move('eyes', z=-0.18 * dark).move('heart', z=-0.33 * dark)

    return [*clips, bake(r, 'death', 1.8, death)]
FAR_TRIS = 2000     # what glows in it is kept whole
