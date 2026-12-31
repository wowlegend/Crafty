"""The loot crate: warm oak in blue-black iron and brass, 0.9 m wide, standing on the origin and facing +Z. Its lid is a part of
its own, `lid`, hinged at the back edge. What glows is white, for the game to tint by rarity: the seam, the gem in the lock, and
the light that fills it when it is open (`light`)."""
import numpy as np

from kit import Arm
from shape import Mesh, box, dome, loft, plate, rot, tube
from stuff import cloth, cord, gold, steel, wood

W, D, H, T = 0.420, 0.270, 0.430, 0.030   # half width, half depth, the body's height, a plank's thickness
HINGE = (0.0, H + 0.004, -D)
RISE = 0.190                                # how far the lid's arch stands over the body


def _arc(t, r=0.0):
    """A point of the lid's section, t from 0 (front) to 1 (back), r metres outside the wood."""
    b = np.pi * t
    return np.array([(RISE + r) * np.sin(b) ** 0.9 + H + 0.012, (D + r) * np.cos(b)])


def _lock(a, lid, brass, iron):
    # The lock: a brass shield on the lid that hangs over the body, a big cut stone in its middle.
    shield = [(-0.066, 0.075), (-0.074, 0.040), (-0.070, -0.010), (-0.046, -0.056), (0.0, -0.090), (0.046, -0.056), (0.070, -0.010), (0.074, 0.040), (0.066, 0.075), (0.030, 0.088), (0.0, 0.080), (-0.030, 0.088)]
    a.add(plate([(x_, H + y) for x_, y in shield], 0.0110, 0.0050, z=D + 0.022), brass, sharp=25, **lid)
    a.add(plate([(x_ * 0.76, H + y * 0.76) for x_, y in shield], 0.0040, 0.0030, z=D + 0.0345), iron, sharp=25, **lid)
    b = np.arange(8) / 8 * 2 * np.pi + np.pi / 8
    gem = loft([[(r * np.sin(t), H + r * 1.12 * np.cos(t), D + z_) for t in b[::-1]] for r, z_ in ((0.036, 0.036), (0.036, 0.042), (0.021, 0.058))])
    a.add(gem, lambda p: np.clip(0.30 + 0.75 * (p[:, 2:3] - D - 0.036) / 0.022 + 0.25 * (p[:, 1:2] - H) / 0.036, 0.15, 1.0) * np.ones(3), kind='glow', sharp=10, **lid)
    a.add(tube([(0.041 * np.sin(t), H + 0.046 * np.cos(t), D + 0.040) for t in np.linspace(0, 2 * np.pi, 21)], [0.0062], n=7), brass, sharp=80, **lid)


def make(look=None):
    """look: a chest of the place it came from (crate_sea.py, crate_storm.py, crate_lord.py): its stuffs by name, and what is on it."""
    g = np.random.default_rng(6)
    a = Arm(look.NAME if look else 'crate', sizes=((1024, 1024),), density=520, extras={'light': 'breathe'}, wear=(0.007, 0.022, 0.09), hide=0.05, fold=82)
    oaks = [wood(l, d, seed=s, along='x', size=2.6, wear=0.8) for l, d, s in (('#D08C45', '#7C4319', 1), ('#C27C39', '#6B3813', 5), ('#DA9A52', '#8A4C1E', 9))]
    ends = [wood(l, d, seed=s, along='z', size=2.6, wear=0.8) for l, d, s in (('#C8843F', '#743E17', 3), ('#B97535', '#653411', 7))]
    iron = steel('#6E7F96', '#29323F', rough=0.40, hammer=0.9, scratch=0.5, seed=3, shine='#D3E0EE')
    brass = gold('#FFC246', '#93550F', rough=0.24, hammer=0.4, seed=4)
    velvet, rope_ = cloth('#8A34B4', seed=2, weave=300), cord('#E6BE74', '#7A5222', pitch=0.0150, rise=0.0022, seed=3)
    if look:
        oaks, ends, iron, brass, velvet, rope_ = look.stuffs()
    n = 4
    for i in range(n):
        h = (H - 0.045) / n
        y = 0.045 + h * (i + 0.5)
        for s in (1, -1):
            a.add(box(W - 0.004, h / 2 - 0.0025, T / 2).at(0, y, s * (D - T / 2) + g.uniform(-0.0015, 0.0015), rot(0, 0, g.uniform(-0.15, 0.15))), oaks[(i + (s < 0)) % 3], sharp=30, bevel=0.0045, grain=1.0 if s > 0 else 0.7)
            a.add(box(T / 2, h / 2 - 0.0025, D - T).at(s * (W - T / 2) + g.uniform(-0.0015, 0.0015), y, 0), ends[(i + (s < 0)) % 2], sharp=30, bevel=0.0045)
    a.add(box(W - T, 0.012, D - T).at(0, 0.060, 0), ends[0], sharp=30, grain=0.4)
    x, z, lo, hi = W - T - 0.0015, D - T - 0.0015, 0.072, H - 0.004
    for s in (1, -1):
        a.add(box(x, (hi - lo) / 2, 0.0015).at(0, (hi + lo) / 2, s * z), velvet, sharp=30, grain=0.3)
        a.add(box(0.0015, (hi - lo) / 2, z).at(s * x, (hi + lo) / 2, 0), velvet, sharp=30, grain=0.3)
    a.add(box(x, 0.0015, z).at(0, 0.0735, 0), velvet, sharp=30, grain=0.3)

    # Iron: a rim round the mouth, a foot rail, four corner posts, two straps that run on over the lid.
    def frame(y0, y1, out, inn):
        for s in (1, -1):
            a.add(box(W + out, (y1 - y0) / 2, (out + inn) / 2).at(0, (y0 + y1) / 2, s * (D + (out - inn) / 2)), iron, sharp=30, bevel=0.0030)
            a.add(box((out + inn) / 2, (y1 - y0) / 2, D - inn).at(s * (W + (out - inn) / 2), (y0 + y1) / 2, 0), iron, sharp=30, bevel=0.0030)
    frame(H - 0.036, H, 0.010, 0.026)
    frame(0.030, 0.066, 0.011, 0.022)
    for sx in (1, -1):
        for sz in (1, -1):
            a.add(box(0.034, (H - 0.06) / 2, 0.006).at(sx * (W - 0.026), H / 2 + 0.01, sz * (D + 0.004)), iron, sharp=30, bevel=0.0022)
            a.add(box(0.006, (H - 0.06) / 2, 0.034).at(sx * (W + 0.004), H / 2 + 0.01, sz * (D - 0.026)), iron, sharp=30, bevel=0.0022)
            a.add(box(0.044, 0.026, 0.044).at(sx * (W - 0.030), 0.024, sz * (D - 0.030)), brass, sharp=30, bevel=0.0060)
            for y in (0.115, 0.330):
                a.add(dome(0.0105, 0.0080, 8).at(sx * (W - 0.028), y, sz * (D + 0.0095), rot(90 * sz)), brass, sharp=60)
                a.add(dome(0.0105, 0.0080, 8).at(sx * (W + 0.0095), y, sz * (D - 0.028), rot(0, 0, -90 * sx)), brass, sharp=60)
    for s in (1, -1):
        a.add(box(0.030, (H - 0.09) / 2, 0.0055).at(s * 0.235, H / 2 + 0.012, D + 0.0035), iron, sharp=30, bevel=0.0022)
        a.add(box(0.030, (H - 0.09) / 2, 0.0055).at(s * 0.235, H / 2 + 0.012, -D - 0.0035), iron, sharp=30, bevel=0.0022)
        for y in (0.115, 0.225, 0.335):
            a.add(dome(0.0110, 0.0085, 8).at(s * 0.235, y, D + 0.0085, rot(90)), brass, sharp=60)
        # Rope handles through brass eyes.
        for z in (0.085, -0.085):
            a.add(tube([(s * (W + 0.004), 0.300, z), (s * (W + 0.026), 0.300, z)], [0.0200, 0.0170], n=10), brass, sharp=50)
        rope = [(s * (W + 0.018), 0.300, 0.085), (s * (W + 0.040), 0.262, 0.070), (s * (W + 0.046), 0.232, 0.0), (s * (W + 0.040), 0.262, -0.070), (s * (W + 0.018), 0.300, -0.085)]
        a.add(tube(rope, [0.0125], n=7, steps=12), rope_, sharp=80)

    # The lid: nine staves round an arch, a wooden half moon at each end, the straps and a ridge.
    lid = dict(node='lid', pivot=HINGE)
    k = 9
    for i in range(k):
        p, q = _arc(i / k + 0.003), _arc((i + 1) / k - 0.003)
        m, d = (p + q) / 2, q - p
        ang = np.degrees(np.arctan2(d[0], -d[1]))
        a.add(box(W - 0.004, 0.0135, np.linalg.norm(d) / 2).at(0, m[0] - 0.012 * np.sin(np.pi * (i + 0.5) / k), m[1] - 0.012 * np.cos(np.pi * (i + 0.5) / k), rot(ang)), oaks[(i * 2) % 3], sharp=30, bevel=0.0040, **lid)
    moon = [(_arc(t)[1] * 0.955, H + 0.012 + (_arc(t)[0] - H - 0.012) * 0.93) for t in np.linspace(0, 1, 13)]
    for s in (1, -1):
        cap = plate(moon, 0.0140, 0.0035).at(0, 0, 0, rot(0, 90))
        a.add(cap.at(s * (W - 0.020), 0, 0), ends[s > 0], sharp=30, **lid)
    strap = lambda x, w, out, t: loft([[(x + dx, *_arc(u, r)) for dx, r in ((-w, -0.004), (-w, out - 0.002), (-w + 0.002, out), (w - 0.002, out), (w, out - 0.002), (w, -0.004))] for u in np.linspace(0.0, 1.0, t)])
    for x_ in (-W + 0.026, -0.235, 0.235, W - 0.026):
        a.add(strap(x_, 0.032, 0.0095, 15), iron, sharp=35, **lid)
        for u in (0.14, 0.36, 0.64, 0.86):
            y, z = _arc(u, 0.0085)
            a.add(dome(0.0110, 0.0085, 8).at(x_, y, z, rot(np.degrees(np.pi / 2 - np.pi * u))), brass, sharp=60, **lid)
    for s in (1, -1):
        a.add(box(W + 0.010, 0.017, 0.018).at(0, H + 0.027, s * (D - 0.008)), iron, sharp=30, bevel=0.0030, **lid)
        a.add(box(0.018, 0.017, D - 0.026).at(s * (W - 0.008), H + 0.027, 0), iron, sharp=30, bevel=0.0030, **lid)
    if look:
        look.dress(a, lid)
    else:
        _lock(a, lid, brass, iron)
    a.add(box(W - 0.034, 0.003, D - 0.034).at(0, H + 0.022, 0), velvet, sharp=30, grain=0.3, **lid)

    # The seam: a bright line all round between the body and the lid, and the light inside.
    seam = 0.0050
    for s in (1, -1):
        a.add(box(W + 0.0045, seam, 0.003).at(0, H + 0.005, s * (D + 0.0015)), lambda p: np.ones((len(p), 3)) * 0.9, kind='glow', sharp=30)
        a.add(box(0.003, seam, D - 0.002).at(s * (W + 0.0015), H + 0.005, 0), lambda p: np.ones((len(p), 3)) * 0.9, kind='glow', sharp=30)
    nx, nz = 9, 7
    pool = Mesh([((2 * i / (nx - 1) - 1) * (W - T - 0.004), 0.352, (2 * j / (nz - 1) - 1) * (D - T - 0.004)) for j in range(nz) for i in range(nx)],
                [(j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1) for j in range(nz - 1) for i in range(nx - 1)])
    a.add(pool, lambda p: np.clip(1.0 - 0.80 * np.maximum(np.abs(p[:, 0:1]) / W, np.abs(p[:, 2:3]) / D) ** 2, 0.1, 1.0) * np.ones(3), kind='veil', sharp=180, node='light', pivot=(0, 0, 0))
    return a
