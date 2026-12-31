"""The chest a storm lets fall: oak turned blue-black by lightning, bound in blued steel, with the bolts still in the grain. Four copper rods stand at its corners,
and its lock is a glass eye with a spark in it."""
import numpy as np

from crate import D, H, W, _arc, make as crate
from shape import box, dome, lathe, loft, plate, rot, tube
from stuff import cloth, cord, gold, ice, steel, wood

NAME = 'crate-storm'


def stuffs():
    dark = [wood(l, d, seed=s, along='x', size=2.6, wear=0.8) for l, d, s in (('#51658E', '#1B2745', 1), ('#465980', '#16203B', 5), ('#5E739C', '#223052', 9))]
    ends = [wood(l, d, seed=s, along='z', size=2.6, wear=0.8) for l, d, s in (('#4C5F87', '#1A2541', 3), ('#42547A', '#151E38', 7))]
    return dark, ends, steel('#9DB4D6', '#2A3754', rough=0.34, hammer=0.6, scratch=0.5, seed=3, shine='#E6F2FF'), gold('#FF9E62', '#7E3417', rough=0.26, hammer=0.4, seed=4), \
        cloth('#2B46B8', seed=2, weave=300), cord('#C9D3EA', '#4A5678', pitch=0.0150, rise=0.0022, seed=3)


def bolt(g, p, q, w, turns=6, wild=0.035):
    """A crooked line of (x, s) from p to q and its forks: each a thin strip, as pairs of outlines."""
    p, q = np.array(p, float), np.array(q, float)
    d = (q - p) / turns
    side = np.array([-d[1], d[0]]) / np.linalg.norm(d)
    mid = [p + d * i + side * (g.uniform(0.35, 1) * wild * (1 if i % 2 else -1) if 0 < i < turns else 0) for i in range(turns + 1)]
    out = []
    for i in range(turns):
        a, b = mid[i], mid[i + 1]
        n = np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a)
        wa, wb = w * (1 - 0.8 * i / turns), w * (1 - 0.8 * (i + 1) / turns)
        out.append([a - n * wa, b - n * wb, b + n * wb, a + n * wa])
    return out, mid


def dress(a, lid):
    g = np.random.default_rng(5)
    copper, glass = gold('#FF9E62', '#7E3417', rough=0.22, hammer=0.25, seed=8), ice('#CFE6FF', '#5C8FEA', seed=2, body=0.20)
    white = lambda p: np.ones((len(p), 3)) * 0.95

    # Bolts in the oak: over the lid from the back to the front, and on down the body.
    def lay(strips, put, **k):
        for s in strips:
            o = np.array([put(x, y, 0.0022) for x, y in s])
            i = np.array([put(x, y, -0.004) for x, y in s])
            a.add(loft([i, o]) if np.cross(o[1] - o[0], o[2] - o[0]) @ (o[0] - i[0]) > 0 else loft([i[::-1], o[::-1]]), white, kind='glow', sharp=20, **k)
    over = lambda x, u, out: np.array([x, *_arc(np.clip(u, 0, 1), 0.0012 + out)])
    front = lambda x, y, out: np.array([x, y, D + 0.0014 + out])
    for x0, x1, u0, u1, w in ((-0.05, 0.10, 0.80, 0.10, 0.0068), (-0.33, -0.36, 0.72, 0.12, 0.0050), (0.33, 0.35, 0.70, 0.12, 0.0050)):
        s, mid = bolt(g, (x0, u0), (x1, u1), w, 7, 0.026)
        lay(s, over, **lid)
        for i in (2, 4):
            if w > 0.006:
                e = mid[i] + (g.choice((-1, 1)) * 0.11, -0.13)
                lay(bolt(g, mid[i], e, w * 0.6, 3, 0.016)[0], over, **lid)
    for x0, x1, y1, w in ((0.11, 0.06, 0.09, 0.0064), (-0.12, -0.16, 0.16, 0.0048), (-0.34, -0.33, 0.13, 0.0044), (0.34, 0.345, 0.17, 0.0044)):
        s, mid = bolt(g, (x0, H - 0.040), (x1, y1), w, 6, 0.018)
        lay(s, front)
        if w > 0.006:
            for i in (2, 3):
                lay(bolt(g, mid[i], mid[i] + (0.09 * (-1) ** i, -0.075), w * 0.55, 3, 0.012)[0], front)

    # Lightning rods: a coil up each corner post, a tall spike and a ball.
    for sx in (1, -1):
        for sz in (1, -1):
            x, z = sx * (W + 0.030), sz * (D + 0.022)
            tall = H + (0.235 if sz < 0 else 0.150)
            a.add(tube([(x, 0.050, z), (x, H * 0.5, z), (x, tall, z)], [0.0085, 0.0078, 0.0052], n=8), copper, sharp=60)
            a.add(tube([(x, tall - 0.004, z), (x, tall + 0.075, z)], [0.0062, 0.0004], n=8), copper, sharp=60)
            k = 7
            a.add(lathe([(0.0190 * np.sin(np.pi * i / k), -0.0190 * np.cos(np.pi * i / k)) for i in range(k + 1)], n=12).at(x, tall - 0.004, z), copper, sharp=80)
            t = np.linspace(0, 5 * 2 * np.pi, 45)
            a.add(tube([(x + 0.0165 * np.sin(q), 0.155 + 0.120 * q / t[-1], z + 0.0165 * np.cos(q)) for q in t], [0.0042], n=5), copper, sharp=80)
            for y in (0.095, H - 0.055):
                a.add(box(0.018, 0.011, 0.015).at(x - sx * 0.012, y, z - sz * 0.006), steel('#9DB4D6', '#2A3754', seed=6), sharp=30, bevel=0.003)

    # The lock: a glass eye in a copper claw.
    R, y = 0.056, H - 0.004
    k = 10
    a.add(lathe([(0.074, 0), (0.078, 0.006), (0.072, 0.014), (0.058, 0.018), (0.050, 0.016)], n=20).at(0, y, D + 0.010, rot(90)), copper, sharp=40, **lid)
    a.add(lathe([(R * np.sin(np.pi * i / k), -R * np.cos(np.pi * i / k)) for i in range(k + 1)], n=18).at(0, y, D + 0.046), glass, kind='ice', sharp=80, **lid)
    core = 0.021
    a.add(lathe([(core * np.sin(np.pi * i / 6), -core * np.cos(np.pi * i / 6)) for i in range(7)], n=10).at(0, y, D + 0.046), white, kind='glow', sharp=80, **lid)
    for j in range(5):
        t = 2 * np.pi * j / 5 + 0.3
        c, s = np.cos(t), np.sin(t)
        a.add(tube([(0.066 * c, y + 0.066 * s, D + 0.018), (0.068 * c, y + 0.068 * s, D + 0.050), (0.046 * c, y + 0.046 * s, D + 0.086)], [0.0110, 0.0085, 0.0015], n=6, steps=6, up=(0.3, 0.2, 1)), copper, sharp=60, **lid)


def make():
    import crate_storm
    return crate(crate_storm)
