"""Worldbreaker (legendary): broken pieces of a mountain, held in the shape of a hammer by the fire that broke them. Small rocks
still circle it."""
import numpy as np

from kit import Arm
from shape import boulder, lathe, loft, ring, rot, spline, tube
from stuff import coal, gold, leather, steel, stone


def make():
    g = np.random.default_rng(42)
    a = Arm('worldbreaker', sizes=((1024, 1024),), density=900, extras={'light': 'ember'}, wear=(0.004, 0.014, 0.05))
    c = np.array([0.0, 0.560, 0.0])
    rock = stone('#8C8F9C', '#3F4250', seed=3, grain=1.2, magma=('#FF4208', '#FFC040'))
    plain = stone('#8C8F9C', '#3F4250', seed=9, grain=1.2)
    # The fire, then the pieces round it: two great faces, and eight chunks that leave gaps for it to show through.
    a.add(lathe([(0.0001, -0.148), (0.046, -0.120), (0.062, -0.060), (0.066, 0.0), (0.062, 0.060), (0.046, 0.120), (0.0001, 0.148)], 14, squash=0.9).at(*c, R=rot(0, 0, 90)), coal('#1C1110', '#FF3C06', '#FFC03A', scale=34, seed=4, gap=0.10), sharp=80)
    for s in (1, -1):
        a.add(boulder(g, (0.062, 0.102, 0.090), n=34, flat=0.10).at(s * 0.122, c[1] + 0.002 * s, 0, rot(g.uniform(-6, 6), g.uniform(-8, 8), g.uniform(-5, 5))), rock, sharp=18, bevel=0.0035)
        a.add(boulder(g, (0.017, 0.060, 0.054), n=26, flat=0.10).at(s * 0.188, c[1], 0, rot(g.uniform(-6, 6), 0, 0)), plain, sharp=18, bevel=0.0025)
    for i in range(8):
        t = 2 * np.pi * i / 8 + 0.2
        x = 0.026 * (1 if i % 2 else -1)
        a.add(boulder(g, (0.036 * g.uniform(0.85, 1.1), 0.032, 0.026), n=20, flat=0.15).at(x, c[1] + 0.070 * np.cos(t), 0.062 * np.sin(t), rot(np.degrees(t), g.uniform(-14, 14), g.uniform(-14, 14))), rock if i % 3 else plain, sharp=18, bevel=0.0022)
    for i, (x, y, z, r) in enumerate(((0.060, 0.700, 0.020, 0.017), (-0.090, 0.690, -0.016, 0.013), (0.205, 0.640, 0.012, 0.012), (-0.215, 0.480, 0.018, 0.015), (0.120, 0.425, -0.018, 0.012), (-0.040, 0.728, 0.010, 0.009))):
        a.add(boulder(g, (r, r * 1.2, r * 0.9), n=14, flat=0.2), plain, sharp=18, bevel=0.0012, node=f'shard-{i + 1}', pivot=(0, 0, 0))
        a.parts[-1]['mesh'] = a.parts[-1]['mesh'].at(x, y, z)
        a.pivots[f'shard-{i + 1}'] = np.array([x, y, z])
    # The haft: six-sided black stone, as it cools in columns, shod and clawed in iron.
    six = lambda r, y: ring(r, y, 6, r * 0.92)
    ys = np.linspace(-0.330, 0.500, 11)
    a.add(loft([six(0.0178 + 0.0010 * np.sin(k * 31), k) for k in ys]), stone('#4C5060', '#20222C', seed=6, grain=0.5, rough=0.55, magma=('#FF4208', '#FFB030'), chunk=30, where=lambda k: k.y.step(0.15, 0.42)), sharp=30, bevel=0.0012)
    iron = steel('#7A7F8E', '#2B2E38', rough=0.38, hammer=1.0, scratch=0.4, seed=5, shine='#E0E6F0')
    for k in range(4):
        t = np.pi / 4 + k * np.pi / 2
        d = np.array([np.sin(t), 0, np.cos(t)])
        P = spline([d * 0.016 + [0, 0.420, 0], d * 0.034 + [0, 0.450, 0], d * [0.078, 1, 0.078] + [0, 0.488, 0], d * [0.094, 1, 0.086] + [0, 0.545, 0], d * [0.080, 1, 0.076] + [0, 0.602, 0]], 12)
        a.add(tube(P, [0.0110, 0.0100, 0.0092, 0.0075, 0.0010], n=5, up=d), iron, sharp=40)
    a.add(lathe([(0.0180, 0.392), (0.0270, 0.398), (0.0285, 0.412), (0.0240, 0.424), (0.0300, 0.438), (0.0210, 0.450)], 10), iron, sharp=30)
    brass = gold('#F2A93C', '#7E4410', rough=0.26, hammer=0.7, seed=2)
    for y in (-0.128, 0.098, -0.300):
        a.add(lathe([(0.0180, y), (0.0232, y + 0.003), (0.0232, y + 0.012), (0.0180, y + 0.015)], 6), brass, sharp=25, bevel=0.0010)
    a.add(lathe([(0.0190, -0.115), (0.0204, -0.108), (0.0204, 0.092), (0.0190, 0.100)], 12, squash=0.94), leather('#B4452A', '#3A120A', pitch=0.0185, rise=0.0021, seed=7), sharp=60)
    a.add(boulder(g, (0.030, 0.034, 0.028), n=20, flat=0.15).at(0, -0.350, 0), rock, sharp=18, bevel=0.0020)
    return a
