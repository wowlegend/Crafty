"""Everfrost (mythic): a blade of clear ice grown round a white-blue core. The pieces it has lost still hang beside the bites
they left. The hilt is one great snow crystal in silver: its two long arms are the guard."""
import numpy as np

from kit import Arm
from shape import Mesh, crystal, hull, lathe, loft, plate, rot, spline, tube
from stuff import ice, leather, srgb, steel

CORE, BLUE, DEEP = srgb('#F2FCFF'), srgb('#62D2FF'), srgb('#1E7BE0')


def _blade(g):
    # y, left edge, right edge, half thickness, the ridge's place, how far each edge point stands above its row. The left edge
    # grows teeth like icicles upside down; the right is bitten twice, as glass breaks.
    rows = [(0.108, 0.020, 0.021, 0.0130, 0.000, 0, 0), (0.150, 0.031, 0.031, 0.0155, 0.002, 0, 0), (0.200, 0.0375, 0.0365, 0.0155, -0.002, 0.004, 0), (0.246, 0.0475, 0.0390, 0.0150, 0.003, 0.034, 0),
            (0.258, 0.0350, 0.0392, 0.0148, 0.001, 0, 0.004), (0.318, 0.0385, 0.0385, 0.0142, -0.003, 0, 0), (0.366, 0.0445, 0.0375, 0.0137, 0.002, 0.036, 0.018), (0.380, 0.0325, 0.0265, 0.0134, 0.001, 0, 0.012),
            (0.418, 0.0335, 0.0185, 0.0128, -0.005, 0, 0), (0.452, 0.0345, 0.0215, 0.0124, -0.004, 0, -0.006), (0.478, 0.0390, 0.0350, 0.0119, 0.002, 0.034, -0.012), (0.492, 0.0280, 0.0348, 0.0116, 0.000, 0, 0),
            (0.548, 0.0295, 0.0318, 0.0109, 0.003, 0, 0.016), (0.566, 0.0300, 0.0215, 0.0106, -0.002, 0, 0.010), (0.598, 0.0325, 0.0140, 0.0101, -0.005, 0.030, 0), (0.614, 0.0230, 0.0160, 0.0098, -0.004, 0, -0.002),
            (0.646, 0.0238, 0.0268, 0.0092, 0.001, 0, -0.008), (0.715, 0.0205, 0.0212, 0.0080, -0.001, 0, 0), (0.795, 0.0140, 0.0128, 0.0058, -0.002, 0, 0), (0.895, 0.0018, 0.0012, 0.0010, -0.003, 0, 0)]
    rings = []
    for k, (y, l, r, t, x, up_l, up_r) in enumerate(rows):
        j = lambda a: g.uniform(-a, a)
        s = 0.010 if 0 < k < len(rows) - 2 else 0.0
        rings.append(np.array([(r, y + up_r, 0), (r * 0.50 + j(0.003), y + up_r * 0.5 + j(s), t * 0.84), (x, y + j(s), t), (-l * 0.52 + j(0.003), y + up_l * 0.35 + j(s), t * 0.80),
                               (-l, y + up_l, 0), (-l * 0.50 + j(0.003), y + up_l * 0.35 + j(s), -t * 0.84), (-x, y + j(s), -t), (r * 0.52 + j(0.003), y + up_r * 0.5 + j(s), -t * 0.80)]))
    m = loft(rings)
    m.f = [t for f in m.f for t in ([f] if len(f) != 4 else ([(f[0], f[1], f[2]), (f[0], f[2], f[3])] if g.random() < 0.5 else [(f[0], f[1], f[3]), (f[1], f[2], f[3])]))]
    m.zone = [0.0] * len(m.f)
    return m


def _shard(g, long, wide, thick):
    """A splinter: long, thin, sharp at both ends."""
    n = 11
    y = np.concatenate([[-1, 1], g.uniform(-0.62, 0.62, n)])
    k = 1 - np.abs(y) ** 1.5
    a = g.uniform(0, 2 * np.pi, n + 2)
    return hull(np.stack([np.cos(a) * k * wide * g.uniform(0.75, 1.0, n + 2), y * long, np.sin(a) * k * thick], 1))


def _arm(length, r, barbs, thick=0.55):
    """One arm of a snow crystal along +Y: a flat ridged spine that swells at its tip, with leaves of ice at sixty degrees."""
    section = [(1, 0), (0, thick), (-1, 0), (0, -thick)]
    out = tube([(0, u * length, 0) for u in (0, 0.25, 0.62, 0.80, 0.90, 1.0)], [r * 0.95, r * 0.80, r * 0.70, r * 1.05, r * 0.85, 0.0004], section=section)
    for u, long, wide in barbs:
        for s in (1, -1):
            p = np.array([0, u * length, 0])
            d = np.array([s * np.sin(np.radians(57)), np.cos(np.radians(57)), 0]) * long
            out = out + tube([p - d * 0.1, p + d * 0.35, p + d * 0.72, p + d], [r * 0.6, wide * 0.8, wide, 0.0003], section=[(1, 0), (0, thick), (-1, 0), (0, -thick)])
    return out


def make():
    g = np.random.default_rng(11)
    a = Arm('everfrost', sizes=((1024, 512), (1024, 1024)), density=1350, extras={'light': 'breathe'})
    rime = lambda k: (k.y.step(0.215, 0.115) * 0.95 + (k.z.abs() + 0.0).step(0.004, 0.0) * 0.36 * k.y.step(0.5, 0.2)).clamp()
    clear = ice('#A6E4FF', '#2C9BEE', frost=rime, seed=3)
    a.add(_blade(g), clear, kind='ice', sharp=1)
    for x, tilt, long, r, z, sd in ((0.030, -21, 0.150, 0.0125, 0.002, 1), (-0.030, 24, 0.175, 0.0130, -0.002, 2), (0.044, -40, 0.088, 0.0095, -0.004, 3), (-0.045, 44, 0.078, 0.0090, 0.004, 4),
                                    (0.016, -9, 0.105, 0.0085, 0.013, 5), (-0.014, 8, 0.090, 0.0080, -0.013, 6)):
        a.add(crystal(long, r, 6, tip=0.4, rz=r * 0.85, seed=sd).at(x, 0.098, z, rot(0, 20 * sd, tilt)), clear, kind='ice', sharp=1)

    # The core: a crooked bright thread, with fine veins reaching for the edges.
    P = spline([(0, 0.060, 0), (0.0022, 0.16, 0.001), (-0.0030, 0.27, -0.001), (0.0034, 0.39, 0.001), (-0.0038, 0.50, 0), (-0.0006, 0.61, 0), (-0.0034, 0.71, 0), (-0.0025, 0.785, 0)], 22)
    P[1:-1, 0] += g.uniform(-0.0012, 0.0012, 21)
    r = np.interp(np.linspace(0, 1, 23), [0, 0.1, 0.55, 1], [0.0052, 0.0048, 0.0032, 0.0006])
    heat = lambda p: CORE + (BLUE - CORE) * np.clip((p[:, 1:2] - 0.45) / 0.42, 0, 1)
    a.add(tube(P, r, n=6), heat, kind='glow')
    veins = [(3, 0.026, 0.050), (6, -0.030, 0.055), (8, 0.027, 0.046), (11, -0.026, 0.050), (13, 0.016, 0.044), (15, -0.021, 0.045), (17, 0.018, 0.038), (19, -0.012, 0.032)]
    for i, dx, dy in veins:
        p = P[i]
        q = [p, p + [dx * 0.4, dy * 0.42, 0.001], p + [dx * 0.62, dy * 0.66, -0.001], p + [dx, dy, 0.0]]
        a.add(tube(q, [0.0018, 0.0014, 0.0009, 0.0002], n=4), lambda p, x0=p[0], w=abs(dx): CORE + (BLUE - CORE) * np.clip(np.abs(p[:, :1] - x0) / w * 1.2, 0, 1), kind='glow')
    fade = lambda c, k: (lambda p: np.tile(c * k, (len(p), 1)))
    for k, light in ((1.5, 0.34), (2.1, 0.20), (2.9, 0.12), (3.9, 0.07)):
        a.add(tube(P, np.minimum(r * k + 0.0008, 0.0105), n=8, flat=0.8), fade(BLUE * 0.4 + DEEP * 0.6, light), kind='veil', sharp=180)
    # Old breaks inside the ice: thin planes that catch the core's light.
    for k in range(9):
        y, x = 0.17 + k * 0.066, g.uniform(-0.011, 0.011)
        w, h = g.uniform(0.012, 0.022) * (1 - k * 0.05), g.uniform(0.020, 0.042)
        o = [(np.cos(t) * w * g.uniform(0.6, 1), np.sin(t) * h * g.uniform(0.6, 1), 0) for t in np.linspace(0, 2 * np.pi, 7)[:-1]]
        flat = Mesh(o, [tuple(range(6))]).at(x, y, g.uniform(-0.003, 0.003), rot(g.uniform(-9, 9), g.uniform(-24, 24), g.uniform(-40, 40)))
        a.add(flat, lambda p, m=flat.v.mean(0): (BLUE * 0.5 + DEEP * 0.5) * (0.05 + 0.13 * np.clip(np.linalg.norm(p - m, axis=1) / 0.03, 0, 1))[:, None], kind='veil')

    # What it has shed. Each hangs by its bite and turns on its own middle.
    loose = ice('#B8EAFF', '#3BA8F2', seed=9, body=0.5)
    for i, (x, y, z, long, wide, tz) in enumerate(((0.054, 0.442, 0.004, 0.030, 0.0105, 7), (0.050, 0.632, -0.004, 0.026, 0.0090, -9), (0.071, 0.500, -0.006, 0.0150, 0.0058, 24), (0.036, 0.742, 0.006, 0.0190, 0.0062, -16),
                                                   (-0.054, 0.560, 0.004, 0.0170, 0.0060, 14), (0.024, 0.846, -0.003, 0.0125, 0.0044, -22), (-0.044, 0.690, -0.005, 0.0120, 0.0045, 30))):
        at = (x, y, z)
        a.add(_shard(g, long * 1.3, wide * 1.35, wide * 0.85).at(*at, R=rot(0, 25 * i, tz)), loose, kind='ice', sharp=1, node=f'shard-{i + 1}', pivot=at)

    # The hilt.
    lie = lambda k: (k.up().step(0.25, 0.8) * 0.75 + k.nook() * 0.8) * k.y.step(0.050, 0.075)
    silver = steel('#F2F8FF', '#BFD6EC', rough=0.22, brushed=0.3, scratch=0.1, dirt=0.45, seed=6, snow=lie, shine='#FFFFFF', metal=0.72)
    c = (0, 0.088, 0)
    wing = [(0.30, 0.030, 0.0068), (0.56, 0.036, 0.0075), (0.80, 0.020, 0.0055)]
    small = [(0.55, 0.021, 0.0052)]
    for ang, long, r, barbs in ((90, 0.124, 0.0125, wing), (-90, 0.124, 0.0125, wing), (30, 0.062, 0.0085, small), (-30, 0.062, 0.0085, small), (150, 0.054, 0.0085, small), (-150, 0.054, 0.0085, small)):
        lift = 0.026 if abs(ang) == 90 else 0.0
        m = _arm(long, r, barbs, 0.62 if abs(ang) == 90 else 0.9).at(*c, R=rot(0, 0, -ang)).warp(lambda v: v + np.stack([0 * v[:, 0], lift * (np.abs(v[:, 0]) / 0.124) ** 2, 0 * v[:, 0]], 1))
        a.add(m, silver, sharp=12)
    hexa = lambda r, tw=0.0: [(r * np.sin(t + tw), 0.088 + r * np.cos(t + tw)) for t in -np.arange(6) * np.pi / 3]
    a.add(plate(hexa(0.0250), 0.0165, 0.0035), silver, sharp=12)
    for s in (1, -1):
        rim = [(0.0150 * np.sin(t), 0.088 + 0.0150 * np.cos(t), s * 0.0160) for t in np.arange(6) * np.pi / 3]
        table = [(0.0062 * np.sin(t), 0.088 + 0.0062 * np.cos(t), s * 0.0225) for t in np.arange(6) * np.pi / 3]
        a.add(hull(rim + table), lambda p: DEEP * 0.5 + BLUE * 0.4 + (CORE - DEEP * 0.4) * np.clip(1.45 - np.linalg.norm(p[:, :2] - [0, 0.088], axis=1, keepdims=True) / 0.0105, 0, 1), kind='glow')
    a.add(lathe([(0.0136, -0.086), (0.0165, -0.066), (0.0158, -0.030), (0.0176, 0.004), (0.0160, 0.040), (0.0156, 0.068)], 14, squash=0.88),
          leather('#8CC7EE', '#2B5F96', pitch=0.0165, rise=0.0019, wire='#F3FAFF', seed=2), sharp=60)
    for y in (0.064, -0.090):
        a.add(lathe([(0.0165, y), (0.0205, y + 0.003), (0.0205, y + 0.009), (0.0165, y + 0.012)], 6, squash=0.92), silver, sharp=12)
    # A snow crystal's own shape for a pommel, held in four claws.
    a.add(hull([(0.0135 * np.sin(t), y, 0.0135 * np.cos(t)) for t in np.arange(6) * np.pi / 3 for y in (-0.102, -0.128)] + [(0, -0.088, 0), (0, -0.158, 0)]), ice('#B8EAFF', '#3BA8F2', seed=5, body=0.35), kind='ice', sharp=1)
    a.add(hull([(0.0050 * np.sin(t), y, 0.0050 * np.cos(t)) for t in np.arange(6) * np.pi / 3 for y in (-0.106, -0.124)] + [(0, -0.096, 0), (0, -0.140, 0)]), BLUE_, kind='glow')
    for k in range(4):
        t = np.radians(45 + 90 * k)
        d = np.array([np.sin(t), 0, np.cos(t)])
        p = [d * 0.012 + [0, -0.088, 0], d * 0.0185 + [0, -0.098, 0], d * 0.0190 + [0, -0.114, 0], d * 0.0130 + [0, -0.132, 0]]
        a.add(tube(p, [0.0046, 0.0042, 0.0034, 0.0006], n=4, steps=6, up=d), silver, sharp=30)
    return a


BLUE_ = '#A8E8FF'
