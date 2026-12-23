"""Emberbrand (rare): a black, hammered blade that broadens toward a slanted tip, live coal packed down its groove. The guard is a
pair of fire tongs; an ember burns in the pommel's cage."""
import numpy as np

from kit import Arm
from shape import blade, lathe, loft, plate, spline, tube
from stuff import coal, leather, steel

GROOVE = lambda y: np.interp(y, [0.12, 0.2, 0.5, 0.64, 0.69], [0.0095, 0.0112, 0.0130, 0.0105, 0.003])


def make():
    g = np.random.default_rng(5)
    a = Arm('emberbrand', density=1450, extras={'light': 'ember'})
    ys = np.concatenate([[0.092, 0.108, 0.122, 0.140, 0.158], np.linspace(0.20, 0.66, 12), [0.695, 0.72, 0.745, 0.77, 0.795]])
    left = lambda y: np.interp(y, [0.092, 0.108, 0.122, 0.140, 0.158, 0.35, 0.60, 0.695, 0.72, 0.755, 0.795], [0.024, 0.026, 0.040, 0.0285, 0.0270, 0.0310, 0.0410, 0.0455, 0.0462, 0.0466, 0.0468])
    right = lambda y: np.interp(y, [0.092, 0.108, 0.122, 0.140, 0.158, 0.35, 0.60, 0.695, 0.72, 0.755, 0.795], [0.024, 0.026, 0.040, 0.0285, 0.0270, 0.0310, 0.0385, 0.0345, 0.0215, -0.0080, -0.0460])
    rows = []
    for y in ys:
        f = GROOVE(y) if 0.115 < y < 0.70 else 0.0008
        side = (right(y) - left(y)) / 2 if y > 0.66 else 0.0
        rows.append(dict(y=y, x=side, w=(left(y) + right(y)) / 2, t=np.interp(y, [0.09, 0.6, 0.72, 0.795], [0.0088, 0.0068, 0.0052, 0.0009]), e=min(0.0115, (left(y) + right(y)) * 0.3), f=min(f, (left(y) + right(y)) * 0.15), d=0.0042 if f > 0.002 else 0.0))
    near = lambda k, r: k.x.abs().step(0.0125 + r, 0.0115) * k.y.step(0.09, 0.16) * k.y.step(0.76, 0.66)
    black = steel('#343842', '#16171C', rough=0.36, hammer=0.9, scratch=0.5, dirt=0.4, blued='#3E4A6E', groove='#120C0A', ground='#D9DEE6', shine='#B9C2CF', seed=3,
                  tint=('#C4501A', lambda k: near(k, 0.0055) * (k.noise(40, 4, seed=8).step(0.2, 0.7) * 0.6 + 0.2)),
                  glow=lambda k: k.scale('#FF4A08', near(k, 0.005) * k.noise(36, 3, seed=2).step(0.25, 0.75) * 0.10))
    a.add(blade(rows), black, sharp=9)
    # The coal: one long lumpy bed, standing a little proud of the groove on both sides.
    Y = np.linspace(0.124, 0.690, 34)
    ring = []
    for y in Y:
        w = GROOVE(y) * 0.99
        lump = 1 + 0.18 * np.sin(y * 190) * np.sin(y * 71) + g.uniform(-0.08, 0.08)
        t = np.interp(y, [0.12, 0.6, 0.69], [0.0088, 0.0070, 0.0058]) * lump * (0.55 if y in (Y[0], Y[-1]) else 1)
        ring.append(np.array([(w, y, 0), (w * 0.62, y, t * 0.86), (g.uniform(-0.3, 0.3) * w, y, t), (-w * 0.62, y, t * 0.86), (-w, y, 0), (-w * 0.62, y, -t * 0.86), (g.uniform(-0.3, 0.3) * w, y, -t), (w * 0.62, y, -t * 0.86)]))
    ember = coal(scale=58, seed=2, gap=0.065)
    a.add(loft(ring), ember, sharp=70)
    iron = steel('#5A5F6B', '#26282F', rough=0.40, hammer=0.9, scratch=0.3, dirt=0.6, seed=7, shine='#C8D0DA')
    copper = steel('#E58A4E', '#7C3514', rough=0.26, hammer=0.3, scratch=0.2, seed=9, shine='#FFD9B0')
    flat = [(1, 0.55), (0.55, 1), (-0.55, 1), (-1, 0.55), (-1, -0.55), (-0.55, -1), (0.55, -1), (1, -0.55)]
    for s in (1, -1):
        p = spline([(0, 0.080, 0), (s * 0.040, 0.079, 0), (s * 0.074, 0.090, 0), (s * 0.094, 0.118, 0), (s * 0.090, 0.150, 0), (s * 0.072, 0.172, 0)], 12)
        a.add(tube(p, [0.0115, 0.0105, 0.0095, 0.0085, 0.0078, 0.0066, 0.0010], section=flat), iron, sharp=30)
        a.add(tube([(s * 0.040, 0.0788, 0), (s * 0.052, 0.0800, 0)], [0.0145, 0.0140], section=flat), copper, sharp=30, bevel=0.0012)
    a.add(plate([(-0.020, 0.064), (0.020, 0.064), (0.0285, 0.079), (0.0215, 0.098), (0.008, 0.106), (-0.008, 0.106), (-0.0215, 0.098), (-0.0285, 0.079)], 0.0150, 0.0038), iron, sharp=20)
    a.add(plate([(0.0085 * np.sin(t), 0.081 + 0.0115 * np.cos(t)) for t in -np.arange(4) * np.pi / 2], 0.0172, 0.0025), ember, sharp=30)
    a.add(lathe([(0.0140, -0.090), (0.0172, -0.066), (0.0160, -0.028), (0.0180, 0.006), (0.0166, 0.042), (0.0170, 0.066)], 14, squash=0.88), leather('#5A4038', '#1B1210', pitch=0.0175, rise=0.0020, wire='#F09A5C', seed=4), sharp=60)
    for y in (0.056, -0.094):
        a.add(lathe([(0.0170, y), (0.0205, y + 0.0025), (0.0205, y + 0.0075), (0.0170, y + 0.010)], 14, squash=0.9), copper, sharp=30)
    a.add(lathe([(0.001, -0.142), (0.0105, -0.136), (0.0150, -0.122), (0.0110, -0.106), (0.001, -0.100)], 9), ember, sharp=70)
    for k in range(5):
        t = 2 * np.pi * k / 5
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(tube([d * 0.010 + [0, -0.094, 0], d * 0.0200 + [0, -0.106, 0], d * 0.0215 + [0, -0.122, 0], d * 0.0130 + [0, -0.142, 0], d * 0.002 + [0, -0.150, 0]], [0.0040, 0.0036, 0.0034, 0.0032, 0.0030], n=5, steps=8, up=d), iron, sharp=50)
    a.add(lathe([(0.001, -0.158), (0.0062, -0.153), (0.0062, -0.147), (0.001, -0.144)], 8), iron, sharp=30)
    return a
