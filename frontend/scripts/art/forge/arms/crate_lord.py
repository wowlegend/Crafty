"""The chest a lord of the night leaves: black oak and black iron caught in the ribs of something that was larger than the hero. Horns stand over it, it goes on
claws, and what looks at you from its lock is its skull."""
import numpy as np

from crate import D, H, W, _arc, make as crate
from shape import dome, lathe, loft, ring, rot, tube
from stuff import bone, cloth, cord, gold, steel, wood

NAME = 'crate-lord'


def stuffs():
    dark = [wood(l, d, seed=s, along='x', size=2.6, wear=0.9) for l, d, s in (('#5A403C', '#1D1112', 1), ('#4E3633', '#180E0F', 5), ('#684A43', '#241515', 9))]
    ends = [wood(l, d, seed=s, along='z', size=2.6, wear=0.9) for l, d, s in (('#553C38', '#1B1011', 3), ('#4A3330', '#160D0E', 7))]
    return dark, ends, steel('#5D6070', '#14151C', rough=0.42, hammer=1.0, scratch=0.7, seed=3, shine='#B9C0D6'), gold('#E0A63C', '#5E3208', rough=0.28, hammer=0.4, seed=4), \
        cloth('#A5161F', seed=2, weave=300), cord('#8C6A4A', '#2E1C12', pitch=0.0150, rise=0.0022, seed=3)


def ellipsoid(c, r, n=14, k=9, R=None):
    m = lathe([(np.sin(np.pi * i / k), -np.cos(np.pi * i / k)) for i in range(k + 1)], n=n).warp(lambda v: v * np.asarray(r))
    return m.at(*c, R)


def dress(a, lid):
    pale, old = bone('#DCC99C', '#6B4A26', seed=1), bone('#B4935E', '#4A3018', seed=5)
    dark = lambda p: np.zeros((len(p), 3)) + 0.004

    # Ribs: up the front, over the lid and down the back, each its own way.
    for x, lean in ((-0.335, -0.030), (-0.135, -0.012), (0.135, 0.012), (0.335, 0.030)):
        over = [(x + lean * (u - 0.5), *_arc(u, 0.020 + 0.012 * np.sin(np.pi * u))) for u in np.linspace(0.015, 0.985, 15)]
        a.add(tube(over, [0.0165, 0.0200, 0.0235, 0.0200, 0.0165], n=9, up=(1, 0, 0), flat=1.25), pale, sharp=80, **lid)
        for sz in (1, -1):
            down = [(x - sz * lean * 0.5, H - 0.030, sz * (D + 0.022)), (x - sz * lean * 0.7, H - 0.15, sz * (D + 0.034)), (x - sz * lean, 0.165, sz * (D + 0.026)), (x - sz * lean * 1.1 - np.sign(x) * 0.02, 0.085, sz * (D + 0.012))]
            a.add(tube(down, [0.0185, 0.0170, 0.0120, 0.0040], n=8, steps=10, up=(1, 0, 0), flat=1.2), pale, sharp=80)
            a.add(ellipsoid(down[0], (0.0230, 0.0165, 0.0200)), old, sharp=80)
    # The spine they grow from, along the ridge.
    for i, x in enumerate(np.linspace(-0.375, 0.375, 13)):
        y, z = _arc(0.5, 0.036)
        a.add(ellipsoid((x, y - 0.004, 0), (0.0235, 0.0200, 0.0300), n=10, k=7), old if i % 2 else pale, sharp=80, **lid)
        a.add(tube([(x, y + 0.008, 0), (x + 0.004, y + 0.034, -0.012), (x + 0.010, y + 0.052 + 0.016 * np.sin(np.pi * i / 12), -0.030)], [0.0110, 0.0080, 0.0010], n=6, steps=4), pale, sharp=80, **lid)
    # Horns from both ends of the lid.
    ridged = lambda n: [0.036 * (1 - 0.93 * (i / (n - 1)) ** 1.15) * (1 + 0.07 * (i % 2)) for i in range(n)]
    for s in (1, -1):
        path = [(s * (W - 0.010), H + 0.105, 0.030), (s * (W + 0.095), H + 0.130, 0.045), (s * (W + 0.150), H + 0.235, 0.030), (s * (W + 0.115), H + 0.350, 0.040), (s * (W + 0.045), H + 0.415, 0.075)]
        a.add(tube(path, ridged(25), n=11, steps=24), old, sharp=80, **lid)
        a.add(lathe([(0.056, 0), (0.060, 0.010), (0.050, 0.022), (0.042, 0.024)], n=16).at(s * (W - 0.004), H + 0.103, 0.030, rot(0, 0, -90 * s)), gold('#E0A63C', '#5E3208', seed=9), sharp=40, **lid)
    # Claws for feet.
    for sx in (1, -1):
        for t in (-0.55, 0.0, 0.55):
            c, s = np.sin(t + sx * 0.6), np.cos(t + sx * 0.6)
            x, z = sx * (W - 0.012), D - 0.008
            a.add(tube([(x, 0.058, z), (x + 0.050 * c, 0.050, z + 0.050 * s), (x + 0.088 * c, 0.006, z + 0.088 * s)], [0.0190, 0.0165, 0.0015], n=8, steps=6, up=(0, 1, 0)), pale, sharp=80)

    # The skull: a brow, a long muzzle, two horns of its own, teeth over the seam; its eyes are the light.
    y, z = H + 0.030, D + 0.020
    big = lambda m: m.warp(lambda v: (v - (0, y - 0.03, z)) * 1.42 + (0, y - 0.03, z))
    a.add(big(ellipsoid((0, y + 0.050, z + 0.006), (0.078, 0.062, 0.050), n=18, k=12)), pale, sharp=80, **lid)
    a.add(big(loft([[(rx * np.sign(np.cos(t)) * abs(np.cos(t)) ** 0.8, yy + ry * np.sin(t), zz) for t in np.arange(12) / 12 * 2 * np.pi] for zz, yy, rx, ry in
                ((z + 0.010, y + 0.020, 0.052, 0.050), (z + 0.050, y + 0.004, 0.043, 0.039), (z + 0.082, y - 0.012, 0.034, 0.028), (z + 0.096, y - 0.016, 0.022, 0.016))])), pale, sharp=70, **lid)
    for s in (1, -1):
        a.add(big(ellipsoid((s * 0.036, y + 0.046, z + 0.046), (0.0215, 0.0180, 0.0150), n=12, k=8, R=rot(0, 0, s * 22))), dark, kind='glow', sharp=80, **lid)
        a.add(big(ellipsoid((s * 0.036, y + 0.045, z + 0.0545), (0.0118, 0.0098, 0.0092), n=10, k=7)), lambda p: np.ones((len(p), 3)), kind='glow', sharp=80, **lid)
        a.add(big(tube([(s * 0.010, y + 0.066, z + 0.058), (s * 0.038, y + 0.078, z + 0.060), (s * 0.072, y + 0.066, z + 0.036)], [0.0085, 0.0120, 0.0070], n=7, steps=6)), old, sharp=80, **lid)
        a.add(big(tube([(s * 0.054, y + 0.086, z + 0.004), (s * 0.098, y + 0.118, z + 0.012), (s * 0.128, y + 0.176, z + 0.040)], [0.0165, 0.0120, 0.0010], n=8, steps=8)), old, sharp=80, **lid)
        a.add(big(ellipsoid((s * 0.0135, y - 0.004, z + 0.0935), (0.0058, 0.0085, 0.0050), n=8, k=6, R=rot(0, 0, s * 18))), dark, kind='glow', sharp=80, **lid)
        for j, (tx, tz, h) in enumerate(((0.012, 0.090, 0.022), (0.026, 0.078, 0.040), (0.034, 0.060, 0.020), (0.039, 0.044, 0.017), (0.043, 0.029, 0.014))):
            a.add(big(tube([(s * tx, y - 0.030, z + tz), (s * (tx + 0.002), y - 0.030 - h, z + tz + 0.003)], [0.0072 if j == 1 else 0.0056, 0.0006], n=6)), pale, sharp=80, **lid)


def make():
    import crate_lord
    return crate(crate_lord)
