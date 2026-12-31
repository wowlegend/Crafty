"""What the lords of the night carry (src/night/lords/Gear.tsx), each thing a node of its own that the game moves:
`mask-*`: an old king's face cut in stone, broken along its cracks; the pieces hang before a lord of stone, and fall when it is opened. `eyes`: the light in it.
`pane-*`: shards of a gilded mirror; their glass (`pane-*-glow`) takes the game's own mirror. `lamp`: a dark lantern. `clod-*`: what a digging one throws up.
`halo`: the broken sun a lord with a second life wears behind its head. `claw`: what holds a stolen spell.
Made at a hand's size, as everything in the forge is; the game grows it."""
import numpy as np

from kit import Arm
from shape import Mesh, boulder, lathe, plate, ring, rot, tube
from stuff import bone, gold, srgb, steel, stone

G = np.random.default_rng(11)


def bump(x, y, cx, cy, rx, ry, turn=0.0):
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    u, v = (x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s
    return np.exp(-(u / rx) ** 2 - (v / ry) ** 2)


def soft(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bow(x):
    return -1.15 * x * x


def relief(x, y):
    """How far the face stands out at (x, y): brows drawn down, eyes sunk under them, a broad nose, teeth bared, a beard in courses."""
    a = np.abs(x)
    z = bow(x) + 0.020
    z += 0.052 * np.exp(-((y - (0.062 + 0.30 * a)) / 0.021) ** 2) * soft(0.215, 0.16, a) * soft(-0.01, 0.03, a + 0.02)
    z -= 0.050 * bump(a, y, 0.088, 0.040, 0.052, 0.022, 17)
    nose = soft(0.10, 0.03, y) * soft(-0.098, -0.082, y)
    z += nose * (0.034 + 0.030 * soft(0.09, -0.07, y)) * np.exp(-(a / (0.016 + 0.018 * soft(0.07, -0.07, y))) ** 4)
    z += 0.022 * bump(a, y, 0.032, -0.074, 0.015, 0.013) + 0.026 * bump(a, y, 0.135, -0.035, 0.048, 0.040, -25)
    mouth = np.maximum(0, 1 - (x / 0.112) ** 2 - ((y + 0.150 + 0.9 * x * x) / 0.036) ** 2)
    z += 0.020 * np.exp(-((np.sqrt((x / 0.112) ** 2 + ((y + 0.150 + 0.9 * x * x) / 0.036) ** 2) - 1.12) / 0.20) ** 2)
    z -= 0.044 * soft(0, 0.25, mouth)
    tooth = np.abs(((a + 0.0125) / 0.025) % 1 - 0.5)
    row = np.abs(y + 0.150 + 0.9 * x * x)
    z += 0.034 * soft(0.05, 0.25, mouth) * soft(0.46, 0.36, tooth) * soft(0.003, 0.009, row)
    z += soft(-0.205, -0.222, y) * (0.030 + 0.013 * np.abs(np.sin(x * 62)) - 0.010 * soft(0.75, 0.95, np.abs(((y + 0.02 * np.cos(x * 62)) / 0.042) % 1 - 0.5) * 2))
    z += soft(0.182, 0.192, y) * 0.022 + 0.030 * bump(x, y, 0, 0.250, 0.036, 0.036)
    return z


OUTLINE = [(-0.030, -0.372), (0.030, -0.372), (0.105, -0.330), (0.120, -0.255), (0.185, -0.215), (0.225, -0.110), (0.238, 0.020), (0.246, 0.150), (0.262, 0.200), (0.268, 0.330), (0.205, 0.262), (0.150, 0.268), (0.128, 0.372),
           (0.070, 0.290), (0.034, 0.300), (0.0, 0.430), (-0.034, 0.300), (-0.070, 0.290), (-0.128, 0.372), (-0.150, 0.268), (-0.205, 0.262), (-0.268, 0.330), (-0.262, 0.200), (-0.246, 0.150), (-0.238, 0.020), (-0.225, -0.110),
           (-0.185, -0.215), (-0.120, -0.255), (-0.105, -0.330)]
HEARTS = [(-0.13, 0.22), (0.05, 0.30), (0.19, 0.20), (-0.15, 0.02), (0.02, 0.09), (0.16, -0.03), (-0.10, -0.17), (0.09, -0.16), (0.0, -0.31)]


def inside(P, poly):
    x, y, n, hit = P[:, 0], P[:, 1], len(poly), np.zeros(len(P), bool)
    for i in range(n):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % n]
        hit ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
    return hit


def cell(k, gap):
    """The outline as far as it is nearer to heart k than to any other, less half a crack."""
    poly = [np.array(p, float) for p in OUTLINE]
    h = np.array(HEARTS[k])
    for j, o in enumerate(HEARTS):
        if j == k:
            continue
        o = np.array(o)
        n = (o - h) / np.linalg.norm(o - h)
        d = (h + o) @ n / 2 - gap / 2
        out = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            da, db = a @ n - d, b @ n - d
            if da <= 0:
                out.append(a)
            if (da < 0) != (db < 0):
                out.append(a + (b - a) * da / (da - db))
        poly = out
    return np.array(poly)


def shard(k, step=0.0115, gap=0.007, thick=0.052):
    from scipy.spatial import Delaunay
    poly = cell(k, gap)
    rim = []
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        L = np.linalg.norm(b - a)
        n = max(1, int(round(L / step)))
        side = np.array([-(b - a)[1], (b - a)[0]]) / max(L, 1e-9)
        for i in range(n):
            u = i / n
            rim.append(a + (b - a) * u + side * (G.uniform(0, 0.0035) if i else 0))  # inward: broken, not sawn
    rim = np.array(rim)
    lo, hi = poly.min(0), poly.max(0)
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step * 0.87))
    gx[1::2] += step / 2
    grid = np.column_stack([gx.ravel(), gy.ravel()])
    grid = grid[inside(grid, rim)]
    # The teeth and the eyes are finer than the rest.
    s = step * 0.5
    fx, fy = np.meshgrid(np.arange(lo[0], hi[0], s), np.arange(lo[1], hi[1], s))
    fine = np.column_stack([fx.ravel(), fy.ravel()])
    close = lambda q: (np.abs(q[:, 1] + 0.150 + 0.9 * q[:, 0] ** 2) < 0.042) & (np.abs(q[:, 0]) < 0.120) | (np.abs(np.abs(q[:, 0]) - 0.088) < 0.056) & (np.abs(q[:, 1] - 0.050) < 0.036)
    grid = np.vstack([grid[~close(grid)], fine[inside(fine, rim) & close(fine)]])
    far = np.min(np.linalg.norm(grid[:, None] - rim[None], axis=2), axis=1)
    P = np.vstack([rim, grid[far > step * 0.55]])
    T = Delaunay(P).simplices
    T = T[inside(P[T].mean(1), rim)]
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    turn = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    T = T[np.abs(turn) > 1e-9]
    T = np.where((turn[np.abs(turn) > 1e-9] < 0)[:, None], T[:, ::-1], T)
    n, m = len(P), len(rim)
    front = np.column_stack([P, relief(P[:, 0], P[:, 1])])
    front[:m, 2] -= 0.004  # a chipped rim
    back = np.column_stack([rim * 1.0 + (poly.mean(0) - rim) * 0.10, bow(rim[:, 0]) - thick + G.uniform(-0.006, 0.006, m)])
    heart = np.array([[*poly.mean(0), bow(poly.mean(0)[0]) - thick * 1.25]])
    v = np.vstack([front, back, heart])
    f = [tuple(t) for t in T] + [(i, n + i, n + (i + 1) % m, (i + 1) % m) for i in range(m)] + [(n + (i + 1) % m, n + i, n + m) for i in range(m)]
    return Mesh(v, f), np.array([*poly.mean(0), -0.01])


def spiral(g, cx, cy, reach, pitch, wide, way=1):
    """1 on the line of a spiral about (cx, cy)."""
    x, y = g.x - cx, g.y - cy
    r = (x * x + y * y).sqrt()
    u = (r / pitch - g.atan2(y, x) / (2 * np.pi) * way).fract()
    return (u - 0.5).abs().step(wide, wide * 0.45) * r.step(reach, reach * 0.92)


def king(g):
    """The carved lines: a spiral on the brow, one on each cheek, a band over the brows."""
    a = g.x.abs()
    line = spiral(g, 0, 0.250, 0.046, 0.0140, 0.17)
    x, y = a - 0.150, g.y + 0.055
    r = (x * x + y * y).sqrt()
    line = line.max((((r / 0.0150 - g.atan2(y, x) / (2 * np.pi)).fract() - 0.5).abs()).step(0.17, 0.08) * r.step(0.041, 0.038))
    keys = ((a / 0.030).fract() - 0.5).abs().step(0.20, 0.12)
    band = (g.y - 0.178).abs().step(0.0045, 0.0025).max((g.y - 0.206).abs().step(0.0045, 0.0025)).max(keys * (g.y - 0.192).abs().step(0.012, 0.010))
    return line.max(band * a.step(0.225, 0.215)) * (g.z + 1.15 * g.x * g.x).step(-0.012, 0.002)


def aged(make, green='#6B7A34', much=0.5):
    """A stuff with thin moss where water lies: on what looks up, and in the corners, in patches."""
    def grow(g):
        o = make(g)
        fine = g.noise(240, 3, seed=21)
        w = (g.nook() * 0.8 + g.up().max(0) * 0.45 + (g.noise(20, 4, 0.6, seed=22) - 0.5) * 1.5 + (fine - 0.5) * 0.4 - 1 + much).step(0.05, 0.28) * 0.85
        return {**o, 'colour': g.mix(o['colour'], g.mix('#3D4A22', green, fine.step(0.3, 0.7)), w), 'height': o['height'] + w * fine * 0.0012}
    return grow


def ivory(make):
    """The king's bared teeth, paler than his stone."""
    def cut(g):
        o = make(g)
        row = (g.y + 0.150 + g.x * g.x * 0.9).abs()
        w = row.step(0.032, 0.026) * g.x.abs().step(0.106, 0.094) * (g.z + g.x * g.x * 1.15).step(0.002, 0.010) * g.nook().step(0.6, 0.2)
        return {**o, 'colour': g.mix(o['colour'], '#EADFC0', w * 0.8), 'rough': o['rough'] * (1 - w) + w * 0.5}
    return cut


def lit(make, where, colour, deep=0.0036):
    """A stuff with lines cut in it that hold light."""
    def cut(g):
        o = make(g)
        w = where(g)
        return {**o, 'height': o['height'] - w * deep, 'glow': g.scale(colour, w * (g.noise(30, 3, seed=5) * 0.7 + 0.5)), 'colour': g.mix(o['colour'], g.scale(colour, 0.25), w)}
    return cut


def pane(a, i, outline):
    """One piece of a great mirror: bevelled glass, and along the sides that were its rim, the gilt it was set in."""
    o = np.array(outline, float)
    node = f'pane-{i}'
    a.add(plate(o, 0.0075, 0.0070), lambda p: np.ones((len(p), 3)) * 0.8, kind='glow', sharp=20, node=node, pivot=(0, 0, 0))
    rim = [p for p in o if p[0] > 0.02]
    rim = np.array(sorted(rim, key=lambda p: p[1]))
    gilt = gold('#FFC95A', '#7A4212', rough=0.26, hammer=0.5, seed=i)
    a.add(tube([(x, y, 0) for x, y in rim], [0.006, 0.0165, 0.0180, 0.0165, 0.006], n=9, steps=20), gilt, sharp=60, node=node)
    for j, u in enumerate(np.linspace(0.14, 0.86, 5)):
        at = np.array([np.interp(u, np.linspace(0, 1, len(rim)), rim[:, k]) for k in (0, 1)])
        r = 0.026 + 0.012 * np.sin(np.pi * u)
        curl = [(at[0] + r * (0.4 + (1 - t) * np.cos(t * 5.4 + j)), at[1] + r * (1 - t) * np.sin(t * 5.4 + j), 0) for t in np.linspace(0, 0.86, 9)]
        a.add(tube(curl, [0.0095, 0.0085, 0.0070, 0.0045], n=7, steps=16), gilt, sharp=60, node=node)


def make():
    a = Arm('lord-gear', sizes=((1024, 1024), (2048, 1024)), density=900, wear=(0.006, 0.018, 0.06), hide=0.01, fold=70)

    old = lit(ivory(aged(stone('#CDC0A4', '#6A5E4A', seed=2, grain=1.3))), king, '#FFB648')
    for k in range(len(HEARTS)):
        m, at = shard(k)
        a.add(m, old, sharp=52, node=f'mask-{k}', pivot=at)
    ember = lambda p: np.where((np.hypot((np.abs(p[:, 0]) - 0.088) / 0.030, (p[:, 1] - 0.040) / 0.011) < 0.75)[:, None], srgb('#FFF0C0'), srgb('#FF8A1E'))
    for s in (1, -1):
        eye = lathe([(np.sin(np.pi * i / 10), -np.cos(np.pi * i / 10)) for i in range(11)], n=18).warp(lambda v: v * (0.034, 0.0125, 0.010))
        a.add(eye.at(s * 0.088, 0.040, -0.026, rot(0, 0, s * 17)), ember, kind='glow', sharp=80, node='eyes', pivot=(0, 0, 0))

    pane(a, 0, [(-0.070, -0.200), (0.030, -0.255), (0.082, -0.150), (0.100, 0.0), (0.078, 0.140), (0.020, 0.265), (-0.030, 0.150), (-0.092, 0.060), (-0.050, -0.050)])
    pane(a, 1, [(-0.030, -0.230), (0.045, -0.180), (0.085, -0.060), (0.082, 0.060), (0.040, 0.175), (-0.040, 0.245), (-0.066, 0.090), (-0.022, 0.0), (-0.085, -0.110)])
    pane(a, 2, [(-0.050, -0.170), (0.035, -0.205), (0.076, -0.080), (0.070, 0.070), (0.030, 0.215), (-0.062, 0.120), (-0.034, 0.030), (-0.080, -0.060)])

    # The lantern: four bent bars between two crowns, a spike under it, a ring to hang it by. The game burns a dark flame in it.
    iron = steel('#4A4658', '#120F1A', rough=0.44, hammer=1.0, scratch=0.4, seed=6, shine='#B7AEDA')
    L = dict(node='lamp', pivot=(0, 0, 0))
    for t in np.arange(6) / 6 * 2 * np.pi:
        c, s = np.sin(t), np.cos(t)
        a.add(tube([(0.036 * c, -0.130, 0.036 * s), (0.098 * c, -0.080, 0.098 * s), (0.112 * c, 0.010, 0.112 * s), (0.080 * c, 0.095, 0.080 * s), (0.026 * c, 0.140, 0.026 * s)], [0.0080, 0.0105, 0.0100, 0.0085, 0.0070], n=6, steps=12, up=(0, 1, 0)), iron, sharp=50, **L)
        a.add(tube([(0.106 * c, -0.070, 0.106 * s), (0.140 * c, -0.090, 0.140 * s), (0.158 * c, -0.048, 0.158 * s)], [0.0085, 0.0065, 0.0008], n=5, steps=6, up=(0, 1, 0)), iron, sharp=50, **L)
    a.add(lathe([(0.0001, -0.235), (0.012, -0.190), (0.026, -0.150), (0.052, -0.138), (0.056, -0.122), (0.030, -0.112), (0.0001, -0.110)], 12), iron, sharp=40, **L)
    a.add(lathe([(0.040, 0.118), (0.052, 0.128), (0.046, 0.142), (0.030, 0.160), (0.014, 0.178), (0.012, 0.200), (0.0001, 0.204)], 12), iron, sharp=40, **L)
    a.add(tube([(0.026 * np.sin(t), 0.226 + 0.026 * np.cos(t), 0) for t in np.linspace(0, 2 * np.pi, 15)], [0.0062], n=6), iron, sharp=50, **L)

    earth, rock = aged(stone('#9A7048', '#3A2413', seed=4, grain=1.6, rough=0.95), '#7D8F3C', 0.34), stone('#9A958A', '#474238', seed=8, grain=1.2)
    root = bone('#B08A5A', '#4A2F18', seed=3)
    for i in range(3):
        K = dict(node=f'clod-{i}', pivot=(0, 0, 0))
        a.add(boulder(G, (0.075, 0.058, 0.066), n=30, flat=0.35), earth, sharp=24, bevel=0.004, grain=0.7, **K)
        for _ in range(3):
            d = G.normal(size=3)
            d /= np.linalg.norm(d)
            a.add(boulder(G, (0.026, 0.022, 0.024), n=16, flat=0.2).at(*(d * (0.056, 0.044, 0.050))), rock, sharp=20, bevel=0.002, grain=0.7, **K)
        for _ in range(3):
            d = G.normal(size=3)
            d /= np.linalg.norm(d)
            q = d * (0.060, 0.048, 0.054)
            a.add(tube([q * 0.8, q * 1.5 + G.normal(size=3) * 0.012, q * 1.9 + G.normal(size=3) * 0.022], [0.0060, 0.0042, 0.0008], n=5, steps=6), root, sharp=60, grain=0.6, **K)

    # The sun: a ring with rays of three lengths, broken at one side, a line of light in it, its pieces still in their places.
    H = dict(node='halo', pivot=(0, 0, 0))
    cut = lambda g: ((g.atan2(g.x, g.y) * 9 / np.pi).fract() - 0.5).abs().step(0.16, 0.09) * ((g.x * g.x + g.y * g.y).sqrt() - 0.300).abs().step(0.012, 0.009)
    sun = lit(gold('#FFB84E', '#7C3A10', rough=0.24, hammer=0.5, seed=1), cut, '#FFD98A', deep=0.0030)
    whole = np.radians(np.linspace(26, 334, 61)) + np.radians(52)
    sec = np.array([(-0.026, -0.008), (0.026, -0.008), (0.030, 0.0), (0.026, 0.008), (-0.026, 0.008), (-0.030, 0.0)])
    from shape import loft
    around = lambda ts, r, w=1.0: loft([[(np.sin(t) * (r + u * w), np.cos(t) * (r + u * w), z) for u, z in sec] for t in ts])
    a.add(around(whole, 0.300), sun, sharp=40, **H)
    for lo, hi, out in ((-19, -6, 0.022), (4, 15, 0.040)):
        a.add(around(np.radians(np.linspace(lo, hi, 5)) + np.radians(52), 0.300 + out), sun, sharp=40, **H)
    for i in range(24):
        t = np.radians(15 * i + 7.5)
        deg = (15 * i + 7.5 - 52 + 180) % 360 - 180
        if abs(deg) < 27:
            continue
        L_ = (0.150, 0.070, 0.105, 0.070)[i % 4]
        w = 0.017 if i % 4 == 0 else 0.012
        ray = plate([(-w, 0.326), (w, 0.326), (w * 0.55, 0.326 + L_ * 0.55), (0, 0.326 + L_), (-w * 0.55, 0.326 + L_ * 0.55)], 0.0075, 0.0030)
        a.add(ray.at(R=rot(0, 0, -np.degrees(t))), sun, sharp=30, grain=0.8, **H)
    light = around(whole, 0.262, 0.30)
    a.add(light, '#FFE3A0', kind='glow', sharp=80, **H)

    # Three hooked claws on a ring of gilt, open to the front.
    C = dict(node='claw', pivot=(0, 0, 0))
    horn = bone('#5A3A56', '#150A18', seed=6)
    for i in range(4):
        t = np.pi / 4 + i * np.pi / 2
        c, s = np.sin(t), np.cos(t)
        way = [(0.030 * c, -0.150, 0.030 * s), (0.105 * c, -0.115, 0.105 * s), (0.142 * c, -0.010, 0.142 * s), (0.112 * c, 0.092, 0.112 * s), (0.050 * c, 0.138, 0.050 * s)]
        a.add(tube(way, [0.0210, 0.0225, 0.0185, 0.0120, 0.0010], n=8, steps=16, up=(0, 1, 0)), horn, sharp=60, **C)
        a.add(lathe([(0.0240, -0.008), (0.0275, 0.0), (0.0240, 0.008)], 10).at(0.090 * c, -0.124, 0.090 * s, rot(0, np.degrees(t), 0) @ rot(62, 0, 0)), gold(seed=3), sharp=50, **C)
    a.add(lathe([(0.0001, -0.215), (0.016, -0.190), (0.036, -0.166), (0.052, -0.156), (0.054, -0.138), (0.0001, -0.130)], 14), gold('#FFC24A', '#6E3A10', seed=9), sharp=40, **C)
    return a
