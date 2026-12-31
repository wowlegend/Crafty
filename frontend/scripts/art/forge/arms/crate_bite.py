"""The chest that bites: oak and iron like any other, until a blow wakes it. Whoever looks twice is warned: the stone in its lock is an eye, and two teeth show over
the seam. Inside are gums, two rows of teeth that close between each other, and a tongue (`tongue`, a part of its own that the game puts away while it sleeps)."""
import numpy as np

from crate import D, H, HINGE, T, W, make as crate
from shape import lathe, plate, tube
from stuff import cloth, cord, gold, paint, steel, wood

NAME = 'crate-bite'


def stuffs():
    oaks = [wood(l, d, seed=s, along='x', size=2.6, wear=0.8) for l, d, s in (('#C4793F', '#6E3318', 1), ('#B66D38', '#5E2A14', 5), ('#CE8748', '#7A3C1C', 9))]
    ends = [wood(l, d, seed=s, along='z', size=2.6, wear=0.8) for l, d, s in (('#BC733A', '#673016', 3), ('#AD6632', '#582812', 7))]
    return oaks, ends, steel('#6E7F96', '#29323F', rough=0.40, hammer=0.9, scratch=0.5, seed=3, shine='#D3E0EE'), gold('#FFC246', '#93550F', rough=0.24, hammer=0.4, seed=4), \
        paint('#7E1A34', rough=0.34, seed=2), cord('#E6BE74', '#7A5222', pitch=0.0150, rise=0.0022, seed=3)


def tooth(x, y, z, h, r, down, lean=(0, 0)):
    s = -1 if down else 1
    return tube([(x, y - s * 0.006, z), (x + lean[0] * 0.4, y + s * h * 0.55, z + lean[1] * 0.4), (x + lean[0], y + s * h, z + lean[1])], [r, r * 0.74, r * 0.06], n=7, steps=5)


def dress(a, lid):
    white, old, gum = paint('#FFF4DC', rough=0.30, seed=1), paint('#F2DCA6', rough=0.36, seed=5), paint('#C2435C', rough=0.28, seed=6)
    brass, iron = gold('#FFC246', '#93550F', rough=0.24, hammer=0.4, seed=4), steel('#5E6E84', '#222A36', rough=0.42, hammer=0.8, seed=8)
    g = np.random.default_rng(4)

    # Gums along the three sides of each jaw that open, and the teeth in them: those above close between those below.
    zf, xs = D - T - 0.014, W - T - 0.014
    for y, up in ((H - 0.012, True), (H + 0.020, False)):
        k = dict(node='lid', pivot=HINGE) if not up else {}
        a.add(tube([(-xs, y, -0.10), (-xs, y, zf - 0.03), (-xs + 0.03, y, zf), (xs - 0.03, y, zf), (xs, y, zf - 0.03), (xs, y, -0.10)], [0.0165], n=8, steps=30, up=(0, 1, 0)), gum, sharp=80, **k)
        n = 9
        for i in range(n + (0 if up else 1)):
            x = (i - (n - 1) / 2 - (0 if up else 0.5)) * 0.080
            big = 1.45 if abs(abs(x) - (0.16 if up else 0.20)) < 0.025 else 1.0
            a.add(tooth(x, y, zf + g.uniform(-0.003, 0.003), 0.080 * big * g.uniform(0.86, 1.12), 0.0205 * (0.85 + 0.15 * big), not up, (g.uniform(-0.006, 0.006), 0.006)), white if g.random() < 0.7 else old, sharp=70, **k)
        for s in (1, -1):
            for i in range(4):
                z = zf - 0.075 - i * 0.080 - (0.0 if up else 0.038)
                a.add(tooth(s * xs, y, z, 0.066 * g.uniform(0.85, 1.12), 0.0190, not up, (s * 0.004, g.uniform(-0.005, 0.005))), white if g.random() < 0.7 else old, sharp=70, **k)
    # Two that do not fit in, over the seam.
    for s in (1, -1):
        a.add(tooth(s * 0.150, H + 0.022, D + 0.014, 0.048, 0.0125, True, (s * -0.004, 0.004)), white, sharp=70, **lid)

    # The tongue: from the throat, over the lower teeth, and out.
    way = [(0.0, 0.20, -0.14), (0.0, 0.33, -0.02), (0.01, 0.415, 0.13), (0.02, 0.468, D + 0.02), (0.035, 0.430, D + 0.115), (0.050, 0.330, D + 0.165), (0.060, 0.250, D + 0.150)]
    a.add(tube(way, [0.075, 0.095, 0.108, 0.104, 0.090, 0.064, 0.020], n=14, steps=28, up=(0, 1, 0), flat=0.24), paint('#E0566F', rough=0.22, seed=9), sharp=80, node='tongue', pivot=(0, 0.20, -0.14))

    # The lock is an eye: a brass lid over it and under it, the stone that glows, and the slit in it.
    shield = [(-0.066, 0.075), (-0.074, 0.040), (-0.070, -0.010), (-0.046, -0.056), (0.0, -0.090), (0.046, -0.056), (0.070, -0.010), (0.074, 0.040), (0.066, 0.075), (0.030, 0.088), (0.0, 0.080), (-0.030, 0.088)]
    up = H + 0.052
    big = lambda m: m.warp(lambda v: (v - (0, H, D)) * (1.22, 1.22, 1.0) + (0, up, D))
    a.add(big(plate([(x, H + y) for x, y in shield], 0.0110, 0.0050, z=D + 0.022)), brass, sharp=25, **lid)
    ball = lathe([(np.sin(np.pi * i / 14), -np.cos(np.pi * i / 14)) for i in range(15)], n=22)
    shut = lambda p: (np.clip(1.05 - 1.1 * np.hypot(p[:, 0:1] / 0.050, (p[:, 1:2] - up) / 0.050) ** 2 * 0.62, 0.16, 1.0)) * np.where(
        (np.abs(p[:, 0:1]) < 0.0105 * np.sqrt(np.clip(1 - ((p[:, 1:2] - up) / 0.040) ** 2, 0, 1))), 0.012, 1.0) * np.ones(3)
    a.add(ball.warp(lambda v: v * (0.050, 0.047, 0.036)).at(0, up, D + 0.038), shut, kind='glow', sharp=80, **lid)
    for s, y, r in ((1, 0.031, 0.0150), (-1, -0.032, 0.0110)):
        a.add(tube([(0.060 * np.cos(t), up + s * (0.004 + 0.044 * np.sin(t)), D + 0.030 + 0.030 * np.sin(t)) for t in np.linspace(0.02, np.pi - 0.02, 13)], [0.0075, r, 0.0075], n=9, steps=20), iron, sharp=80, **lid)


def make():
    import crate_bite
    return crate(crate_bite)
