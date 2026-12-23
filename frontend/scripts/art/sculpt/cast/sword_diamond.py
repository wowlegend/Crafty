"""The diamond sword: a crystal that grew, not a blade that was made. It stands out of a gold guard with its litter of
young crystals, and light runs in its flaws."""
import numpy as np

from _blade import Clay, Facets, ring, weapon, wrap
from sdf import V, cone, curve, srgb, torus

ICE, SKY, DEEP, WHITE = '#86EEFC', '#45C8EC', '#2C93D2', '#C4FAFF'
GOLD, GOLD2, GRIP = '#F2B13C', '#A8661E', '#4A3A86'
VEIN = '#C8FFFF'


def crystal(f, foot, tip, r, tones, seed=0, flat=0.45, shoulder=0.82):
    """A six-sided crystal from foot to tip, its point cut off-centre."""
    foot, tip = V(foot), V(tip)
    up = (tip - foot) / np.linalg.norm(tip - foot)
    x = np.cross(up, V(0, 0, 1))
    x /= np.linalg.norm(x)
    z = np.cross(x, up)
    a = np.radians(np.arange(6) * 60 + seed)
    hexa = np.stack([np.cos(a), np.sin(a) * flat], 1)
    ln = np.linalg.norm(tip - foot)
    out = []
    for u, k, sx in ((0, 0.75, 0), (0.12, 1, 0), (shoulder, 0.86, 0), (1, 0.02, 0.2)):
        c = foot + up * ln * u + x * r * sx
        jag = 1 if u != shoulder else 0
        out.append(np.array([c + (x * h[0] + z * h[1]) * r * k + up * (0 if jag else r * 0.55 * np.cos(i * 2.1 + seed)) for i, h in enumerate(hexa)]))
    f.loft([o[::-1] for o in out], lambda i, j: tones[(j + i) % len(tones)])


def make():
    b = Facets('crystal')
    # y, right and left half widths, half thickness, where the ridge runs
    rows = [(0.090, 0.024, 0.024, 0.013, 0.000), (0.150, 0.033, 0.030, 0.015, 0.006), (0.300, 0.029, 0.033, 0.014, -0.006), (0.455, 0.034, 0.028, 0.013, 0.008),
            (0.600, 0.026, 0.030, 0.012, -0.002), (0.680, 0.027, 0.019, 0.010, 0.004), (0.782, 0.003, 0.002, 0.001, 0.003)]
    rings = []
    for i, (y, r, l, t, m) in enumerate(rows):
        k = ring([(r, 0), (r * 0.60, t * 0.74), (m, t), (-l * 0.56, t * 0.80), (-l, 0), (-l * 0.60, -t * 0.75), (-m, -t), (r * 0.55, -t * 0.80)], y)
        if 0 < i < len(rows) - 1:               # the breaks between long faces run aslant, never square across the blade
            k[:, 1] += np.array([0.030, -0.034, 0, 0.036, -0.026, 0.030, 0, -0.032]) * (1 if i % 2 else -1)
        rings.append(k[::-1])
    tone = [srgb(c) for c in (WHITE, ICE, SKY, DEEP)]
    pick = [[2, 3, 2, 1, 3, 2, 1, 2], [1, 2, 1, 2, 2, 1, 2, 1], [2, 1, 2, 1, 1, 2, 1, 2], [1, 1, 1, 2, 2, 0, 1, 1], [0, 1, 1, 1, 1, 1, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0]]
    b.loft(rings, lambda i, j: tone[pick[i][j]])
    for i, (foot, tip, r) in enumerate((((0.026, 0.088, 0.006), (0.066, 0.205, 0.012), 0.0150), ((-0.024, 0.088, 0.004), (-0.056, 0.180, 0.008), 0.0140),
                                        ((0.012, 0.088, 0.016), (0.022, 0.158, 0.034), 0.0110), ((-0.040, 0.090, 0.002), (-0.085, 0.142, 0.004), 0.0095), ((-0.010, 0.088, -0.014), (-0.020, 0.170, -0.030), 0.0120))):
        crystal(b, foot, tip, r, [srgb(c) for c in ((ICE, SKY, WHITE, DEEP) if i % 2 else (SKY, ICE, DEEP, WHITE))], seed=i * 17, flat=0.8)

    v = Facets('veins', 'glow')
    ridge = [(y, m, t) for y, _r, _l, t, m in rows]

    def line(pts, w):
        for s in (1, -1):
            rs = []
            for i, (x, y, z) in enumerate(pts):
                k = w * (1 if 0 < i < len(pts) - 1 else 0.15)
                rs.append(np.array([[x * s + k, y, s * z], [x * s, y, s * (z + 0.0016)], [x * s - k, y, s * z], [x * s, y, s * (z - 0.003)]])[::s])
            v.loft([r[::-1] for r in rs], lambda i, j: VEIN, caps=False)
    line([(m, y, t) for y, m, t in ridge[:-1]] + [(0.003, 0.735, 0.0052)], 0.0030)
    line([(0.004, 0.215, 0.0146), (0.013, 0.262, 0.0122), (0.0195, 0.300, 0.0088)], 0.0020)
    line([(-0.001, 0.380, 0.0137), (-0.013, 0.425, 0.0114), (-0.0175, 0.470, 0.0092)], 0.0020)
    line([(0.005, 0.505, 0.0127), (0.0135, 0.545, 0.0102)], 0.0018)

    g = Clay('guard', 0.0034, 420, edge=0.003, light=1.2)
    for s in (1, -1):
        g.add(curve([(0, 0.082, 0), (s * 0.050, 0.080, 0), (s * 0.095, 0.104, 0), (s * 0.104, 0.142, 0)], [0.0165, 0.0125, 0.0105, 0.0030], 9), GOLD, 'root', 0.006)
        g.add(curve([(s * 0.028, 0.080, 0), (s * 0.052, 0.060, 0), (s * 0.066, 0.068, 0)], [0.0095, 0.0070, 0.0030], 6), GOLD, 'root', 0.005)
        g.add(curve([(0, 0.078, s * 0.010), (0, 0.098, s * 0.0235), (0, 0.124, s * 0.0195)], [0.013, 0.0095, 0.0030], 6), GOLD, 'root', 0.005)
    g.add(torus((0, 0.068, 0), 0.0190, 0.0055), GOLD, 'root', 0.003)
    g.paint(torus((0, 0.0755, 0), 0.0230, 0.0030), GOLD2, 0.003, 0.8)
    h = Clay('grip', 0.0030, 300, edge=0.002)
    h.add(wrap(cone((0, -0.092, 0), (0, 0.070, 0), 0.0168, 0.0188), 0.0200, 0.0034), GRIP, 'root', 0)
    p = Clay('pommel', 0.0032, 180, edge=0.003, light=1.2)
    p.add(torus((0, -0.092, 0), 0.0160, 0.0055), GOLD, 'root', 0.003)
    for a in range(3):
        d = V(np.cos(a * 2.094 + 0.5), 0, np.sin(a * 2.094 + 0.5))
        p.add(curve([d * 0.012 + V(0, -0.096, 0), d * 0.0205 + V(0, -0.116, 0), d * 0.009 + V(0, -0.138, 0)], [0.0070, 0.0050, 0.0030], 5), GOLD, 'root', 0.003)
    crystal(b, (0, -0.094, 0), (0, -0.150, 0), 0.0150, [srgb(c) for c in (ICE, SKY, WHITE, DEEP)], seed=20, flat=1.0, shoulder=0.55)
    return weapon('sword-diamond', [b, v, g, h, p])


MATTER = {ICE: 'smooth', SKY: 'smooth', DEEP: 'smooth', WHITE: 'smooth', GOLD: 'metal', GOLD2: 'metal', GRIP: 'leather', '*': 'smooth'}
APART = True
FINE = {'*': .35}
