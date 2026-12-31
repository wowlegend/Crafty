"""The chest the sea gives up: a crate that lay on the bottom. Its oak is bleached grey, its iron is bronze gone green, barnacles and coral have grown on it, and a
scallop is its lock, with a pearl in it for the game to tint."""
import numpy as np

from crate import D, H, W, _arc, make as crate
from shape import Mesh, dome, lathe, plate, rot, spline, tube
from stuff import bronze, cloth, cord, paint, wood

NAME = 'crate-sea'


def stuffs():
    grey = [wood(l, d, seed=s, along='x', size=2.6, wear=1.0, rough=0.62) for l, d, s in (('#A9B09C', '#4F6158', 1), ('#97A494', '#43564F', 5), ('#B8B9A2', '#5A6A5C', 9))]
    ends = [wood(l, d, seed=s, along='z', size=2.6, wear=1.0, rough=0.62) for l, d, s in (('#9FA893', '#485B52', 3), ('#8E9C8E', '#3F524B', 7))]
    return grey, ends, bronze('#94703C', '#3CC2A2', 1.0, seed=3), bronze('#D89A48', '#58CDB0', 0.7, seed=4), cloth('#1C7F8C', seed=2, weave=300), cord('#CFC9A4', '#5E6A4E', pitch=0.0150, rise=0.0026, seed=3)


def barnacle(r, h):
    """A small crater of plates, open at the top."""
    n = 7
    rings = [[(r * k * (1 + (0.10 if i % 2 else -0.06)) * np.sin(t), y, r * k * (1 + (0.10 if i % 2 else -0.06)) * np.cos(t)) for i, t in enumerate(np.arange(n) / n * 2 * np.pi)]
             for k, y in ((1.0, 0), (0.80, 0.55 * h), (0.52, h), (0.36, 0.92 * h), (0.24, 0.45 * h))]
    from shape import loft
    return loft(rings)


def scallop(R=0.082, ribs=9, deep=0.030):
    """A fan of ribs from its hinge at the origin up along +Y, bulging toward +Z."""
    U, V = ribs * 4 + 1, 9
    pts = []
    for back in (0, 1):
        for j in range(V):
            for i in range(U):
                u, v = i / (U - 1) * 2 - 1, (j + 0.02) / (V - 1 + 0.02)
                t, rim = u * np.radians(82), np.cos(u * ribs * np.pi)
                rr = R * v * (1 + 0.035 * rim * v) * (1 - 0.13 * abs(u) ** 3)
                z = deep * np.sin(np.pi * min(v, 0.99) ** 0.75) ** 0.8 * (1 - 0.45 * u * u) + 0.0042 * rim * v - back * 0.0035
                pts.append((rr * np.sin(t), rr * np.cos(t), z))
    f, n = [], U * V
    for j in range(V - 1):
        for i in range(U - 1):
            q = (j * U + i, j * U + i + 1, (j + 1) * U + i + 1, (j + 1) * U + i)
            f += [q[::-1], tuple(k + n for k in q)]
    edge = [(V - 1) * U + i for i in range(U)] + [(V - 1 - j) * U + U - 1 for j in range(1, V)] + [i for i in range(U - 2, -1, -1)] + [j * U for j in range(1, V - 1)]
    f += [(p, q, q + n, p + n) for p, q in zip(edge, edge[1:] + edge[:1])]
    return Mesh(pts, f)


def dress(a, lid):
    g = np.random.default_rng(11)
    white, inside = paint('#EFE6D2', rough=0.7, dark=0.30, light=0.3, seed=2), paint('#D8CDB6', rough=0.8, dark=0.25, seed=5)
    # Barnacles in crowds: low on the body, up one post, over a corner of the lid.
    for x, y, z, R, n, on in ((-0.30, 0.15, D + 0.002, rot(90), 13, 0), (W + 0.002, 0.13, 0.12, rot(0, 0, -90), 11, 0), (-W - 0.002, 0.24, -0.10, rot(0, 0, 90), 9, 0), (0.31, 0.10, D + 0.002, rot(90), 7, 0)):
        for _ in range(n):
            p = np.array([g.normal(0, 0.045), 0, g.normal(0, 0.042)]) @ R.T
            r = g.uniform(0.010, 0.021)
            a.add(barnacle(r, r * g.uniform(0.9, 1.3)).at(x + p[0], max(y + p[1], 0.03), z + p[2], R @ rot(g.uniform(-9, 9), g.uniform(0, 90), g.uniform(-9, 9))), white if g.random() < 0.7 else inside, sharp=50)
    for _ in range(16):
        u, x = np.clip(g.normal(0.30, 0.09), 0.1, 0.6), -0.33 + g.normal(0, 0.05)
        y, z = _arc(u, 0.001)
        r = g.uniform(0.010, 0.022)
        a.add(barnacle(r, r * g.uniform(0.9, 1.3)).at(np.clip(x, -W + 0.02, 0), y, z, rot(90 - 180 * u) @ rot(g.uniform(-9, 9), g.uniform(0, 90), 0)), white if g.random() < 0.7 else inside, sharp=50, **lid)
    # A starfish that never let go, on the front of the lid.
    star = []
    for k in range(10):
        t, r = -k * np.pi / 5, 0.070 if k % 2 == 0 else 0.026
        for dt, q in (((-0.10, 0.94), (0.0, 1.0), (0.10, 0.94)) if k % 2 == 0 else ((0, 1.0),)):
            star.append((r * q * np.sin(t - dt), r * q * np.cos(t - dt)))
    body = plate(star, 0.0055, 0.0040)
    body = body.warp(lambda v: np.column_stack([v[:, 0], v[:, 1], v[:, 2] + np.where(v[:, 2] > 0, 0.010 * np.clip(1 - np.hypot(v[:, 0], v[:, 1]) / 0.07, 0, 1), 0)]))
    u = 0.26
    y, z = _arc(u, 0.005)
    red = paint('#F0683A', rough=0.6, dark=0.35, light=0.25, seed=3)
    R = rot(-180 * u + 0) @ rot(0, 0, 14)
    a.add(body.at(0.125, y, z, R), red, sharp=40, **lid)
    for k in range(5):
        for q in (0.018, 0.032, 0.046):
            t = -2 * k * np.pi / 5
            p = np.array([q * np.sin(t), q * np.cos(t), 0.0060 + 0.010 * (1 - q / 0.07)]) @ R.T
            a.add(dome(0.0042, 0.0034, 6).at(0.125 + p[0], y + p[1], z + p[2], R @ rot(90)), white, sharp=80, **lid)
    # Coral at a back corner, up over the lid.
    pink, tip = paint('#F0567E', rough=0.55, dark=0.40, light=0.25, seed=7), paint('#FFC0C8', rough=0.55, dark=0.6, seed=8)

    def branch(p, d, r, left):
        d = d / np.linalg.norm(d)
        L = r * g.uniform(6.0, 8.0)
        m, e = p + d * L * 0.5 + g.normal(0, 0.10, 3) * L, p + d * L
        a.add(tube([p, m, e], [r, r * 0.86, r * 0.74], n=8, steps=4), pink, sharp=80)
        a.add(dome(r * 0.80, r * 0.85, 8).at(*e, R=_to(e - m)), tip if not left else pink, sharp=80)
        if left:
            for s in (1, -1):
                branch(e, d + s * np.array([0.55, 0.0, 0.25]) + g.normal(0, 0.22, 3) + (0, 0.25, 0), r * 0.80, left - 1)
    branch(np.array([W + 0.004, 0.10, -0.17]), np.array([0.22, 1.0, -0.05]), 0.0190, 3)
    branch(np.array([W + 0.004, 0.10, -0.09]), np.array([0.40, 1.0, 0.25]), 0.0150, 2)
    # Weed, from over the lid down the front.
    greens = [paint(c, rough=0.42, dark=0.45, light=0.2, seed=s) for c, s in (('#4E8F2E', 1), ('#6FA838', 2), ('#3B7A3E', 3))]
    for k, (x, u0, u1, w) in enumerate(((-0.150, 0.62, 0.05, 0.019), (-0.118, 0.50, 0.03, 0.015), (0.325, 0.66, 0.06, 0.018), (0.290, 0.44, 0.02, 0.013), (-0.180, 0.40, 0.10, 0.013))):
        U = np.linspace(u0, u1, 9)
        path = [(x + 0.012 * np.sin(i * 1.3 + k), *_arc(t, 0.007 + 0.004 * (i % 2))) for i, t in enumerate(U)]
        a.add(tube(path, [w * 0.4, w, w * 0.9, w * 0.25], n=6, steps=20, flat=0.13, up=(0, 1, 0.3)), greens[k % 3], sharp=60, **lid)
        low = g.uniform(0.15, 0.26)
        path = [(x + 0.010 * np.sin(i * 1.7 + k), H - 0.012 - i * low / 6, D + 0.011 + 0.004 * (i % 2)) for i in range(7)]
        a.add(tube(path, [w * 0.5, w, w * 0.8, w * 0.15], n=6, steps=14, flat=0.13), greens[(k + 1) % 3], sharp=60)
    # The lock: a scallop on a bronze boss, open a little, a pearl before it.
    shell, rose = paint('#F7E3CF', rough=0.38, dark=0.42, light=0.3, seed=4), paint('#EFA08C', rough=0.35, dark=0.5, seed=6)
    a.add(scallop(0.112, 9, 0.030).at(0, H - 0.030, D + 0.020, rot(-8)), shell, sharp=50, **lid)
    a.add(scallop(0.080, 7, 0.022).mirror(1).at(0, H - 0.030, D + 0.024, rot(16)), rose, sharp=50, **lid)
    k = 9
    pearl = lathe([(0.027 * np.sin(np.pi * i / k), 0.027 * (1 - np.cos(np.pi * i / k)) - 0.027) for i in range(k + 1)], n=14)
    a.add(pearl.at(0, H - 0.020, D + 0.056), lambda p: np.clip(0.45 + 0.65 * (p[:, 2:3] - D - 0.045) / 0.030 + 0.3 * (p[:, 1:2] - H + 0.02) / 0.027, 0.2, 1.0) * np.ones(3), kind='glow', sharp=80, **lid)


def _to(d):
    """Turns +Y to d."""
    d = np.asarray(d, float) / np.linalg.norm(d)
    x = np.cross((0, 0, 1) if abs(d[2]) < 0.9 else (1, 0, 0), d)
    x = -x / np.linalg.norm(x)
    return np.stack([x, d, np.cross(x, d)], 1)


def make():
    import crate_sea
    return crate(crate_sea)
