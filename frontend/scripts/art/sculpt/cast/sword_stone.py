"""The stone sword: a tongue of knapped flint wedged in a split branch and lashed there with gut."""
import numpy as np

from _blade import Clay, Facets, ring, weapon
from sdf import V, ball, cone, curve, noise, shift, srgb, torus

FLINT, PALE, CORE = '#8793A3', '#D3DBE0', '#5B6578'
WOOD, WOOD2, GUT = '#8A6038', '#C79A62', '#E2CC96'


def make():
    rng = np.random.default_rng(11)
    b = Facets('flint')
    ys = np.array([0.070, 0.120, 0.165, 0.215, 0.262, 0.315, 0.362, 0.415, 0.462, 0.515, 0.565, 0.612, 0.660, 0.705, 0.745, 0.782])
    w = np.interp(ys, [0.07, 0.17, 0.40, 0.58, 0.70, 0.782], [0.030, 0.046, 0.050, 0.043, 0.027, 0.001])
    last = len(ys) - 1
    rings = []
    for i, (y, h) in enumerate(zip(ys, w)):
        inner = 0 < i < last
        # Flakes are struck off either edge in turn, so the two never bite at one height.
        bite = [1 - inner * (0.13 * ((i + s) % 2) + rng.uniform(0, 0.07)) for s in (0, 1)]
        t = 0.0170 * min(1, h / 0.034)
        half = lambda s: [(h * bite[0] * 0.80, s * t * rng.uniform(0.26, 0.42)), (h * rng.uniform(0.30, 0.52), s * t * rng.uniform(0.72, 0.92)),
                          (h * rng.uniform(-0.16, 0.16), s * t), (-h * rng.uniform(0.30, 0.52), s * t * rng.uniform(0.72, 0.92)), (-h * bite[1] * 0.80, s * t * rng.uniform(0.26, 0.42))]
        k = ring([(h * bite[0], 0), *half(1), (-h * bite[1], 0), *half(-1)[::-1]], y)
        k[:, 1] += rng.uniform(-0.017, 0.017, 12) * inner
        rings.append(k[::-1])
    F, P, C = srgb(FLINT), srgb(PALE), srgb(CORE)

    def paint(i, j):
        if j in (5, 11, 4, 10):                 # the four faces that meet at an edge
            return P * rng.uniform(0.80, 1.0)
        return F + (C - F) * rng.uniform(-0.25, 0.9)
    b.loft(rings, paint)

    s = Clay('branch', 0.0040, 560, edge=0.004)
    bark = lambda p: 0.0016 * noise(p * V(1, 0.25, 1), 0.012, 3) + 0.0012 * noise(p, 0.03, 8)
    s.add(shift(curve([(0.004, -0.135, 0.002), (-0.002, -0.06, 0), (0.003, 0.02, 0), (0, 0.085, 0)], [0.0230, 0.0185, 0.0190, 0.0250], 8), bark), WOOD, 'root', 0.008)
    s.add(shift(curve([(0, 0.075, 0.012), (0.004, 0.115, 0.021), (0.010, 0.160, 0.019)], [0.017, 0.0135, 0.006], 5), bark), WOOD, 'root', 0.008)
    s.add(shift(curve([(0, 0.075, -0.012), (-0.004, 0.115, -0.021), (-0.010, 0.155, -0.019)], [0.017, 0.0135, 0.006], 5), bark), WOOD, 'root', 0.008)
    s.add(cone((-0.012, 0.072, 0.004), (-0.050, 0.100, 0.010), 0.0110, 0.0080), WOOD, 'root', 0.010)
    s.paint(ball((-0.056, 0.104, 0.011), 0.0095), WOOD2, 0.003)
    s.paint(ball((0.004, -0.160, 0.002), 0.0200), WOOD2, 0.004)
    c = Clay('gut', 0.0030, 520, edge=0.003, ao=0.8)
    for y, r, tilt in ((0.080, 0.0305, 0.10), (0.089, 0.0312, -0.08), (0.098, 0.0312, 0.06), (0.107, 0.0305, -0.05)):
        c.add(torus((0, y, 0), r, 0.0050, (tilt, 1, 0.05)), GUT, 'root', 0.001)
    c.add(torus((0, 0.128, 0), 0.0365, 0.0052, (0.75, 1, 0)), GUT, 'root', 0.001).add(torus((0, 0.128, 0), 0.0365, 0.0052, (-0.75, 1, 0)), GUT, 'root', 0.001)
    c.add(curve([(0.022, 0.082, 0.018), (0.036, 0.066, 0.022), (0.034, 0.040, 0.020)], [0.0046, 0.0040, 0.0030], 6), GUT, 'root', 0.001)
    return weapon('sword-stone', [b, s, c])


MATTER = {FLINT: 'stone', PALE: 'stone', CORE: 'stone', WOOD: 'bark', WOOD2: 'bark', GUT: 'straw', '*': 'stone'}
APART = True
FINE = {'*': .35}
