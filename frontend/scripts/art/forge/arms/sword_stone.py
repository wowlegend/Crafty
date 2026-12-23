"""The stone sword: a tongue of knapped flint wedged in a split branch and lashed there with gut."""
import numpy as np

from kit import Arm
from shape import lathe, leaf, face, loft, spline, tube
from stuff import cord, flint, leather, paint, wood


def make():
    g = np.random.default_rng(7)
    a = Arm('sword-stone', density=1300)
    rows = [(0.060, 0.022, 0.024, 0.0115), (0.110, 0.031, 0.030, 0.0135), (0.175, 0.037, 0.034, 0.0140), (0.240, 0.0345, 0.0375, 0.0138), (0.305, 0.0385, 0.0350, 0.0132), (0.370, 0.0350, 0.0370, 0.0128), (0.435, 0.0375, 0.0335, 0.0120),
            (0.500, 0.0335, 0.0350, 0.0112), (0.565, 0.0345, 0.0300, 0.0102), (0.630, 0.0285, 0.0295, 0.0090), (0.690, 0.0225, 0.0205, 0.0070), (0.745, 0.0125, 0.0120, 0.0045), (0.785, 0.0012, 0.0010, 0.0010)]
    rings = []
    for k, (y, l, r, t) in enumerate(rows):
        j = lambda q: g.uniform(-q, q)
        s = 0.018 if 0 < k < len(rows) - 2 else 0.0
        rings.append(np.array([(r + j(0.0025), y + j(s * 0.6), 0), (r * 0.60 + j(0.003), y + j(s), t * 0.72), (j(0.007), y + j(s), t), (-l * 0.58 + j(0.003), y + j(s), t * 0.74), (-l + j(0.0025), y + j(s * 0.6), 0),
                               (-l * 0.60 + j(0.003), y + j(s), -t * 0.72), (j(0.007), y + j(s), -t), (r * 0.58 + j(0.003), y + j(s), -t * 0.74)]))
    m = loft(rings)
    m.f = [t for f in m.f for t in ([f] if len(f) != 4 else ([(f[0], f[1], f[2]), (f[0], f[2], f[3])] if g.random() < 0.5 else [(f[0], f[1], f[3]), (f[1], f[2], f[3])]))]
    m.zone = [0.0] * len(m.f)

    a.add(m, flint(seed=2, where=lambda k: k.step(k.y, 0.40, 0.10) * 0.55), sharp=2)
    # A branch, split at the top to take the stone.
    bark = wood('#C98A4C', '#5F3517', seed=8, wear=1.0)
    for s in (1, -1):
        P = spline([(0.002, -0.02, 0), (0.0, 0.040, s * 0.009), (-0.001, 0.090, s * 0.0165), (0.003, 0.145, s * 0.0165), (0.001, 0.168, s * 0.0150)], 10)
        a.add(tube(P, [0.0165, 0.0160, 0.0145, 0.0120, 0.0045], n=8, flat=0.62), bark, sharp=70)
    ys = np.linspace(-0.150, 0.045, 9)
    a.add(tube(np.stack([0.0030 * np.sin(ys * 21), ys, 0.0022 * np.cos(ys * 17)], 1), 0.0185 + 0.0014 * np.sin(ys * 44), n=10), bark, sharp=70)
    a.add(tube([(0.012, -0.112, 0.004), (0.028, -0.100, 0.010), (0.033, -0.086, 0.012)], [0.0085, 0.0070, 0.0050], n=7, steps=4), bark, sharp=60)
    gut = cord('#EBDDB4', '#8E7444', pitch=0.0070, rise=0.0016, seed=5)
    for lo, hi, r in ((0.052, 0.086, 0.0312), (0.108, 0.138, 0.0330)):
        a.add(lathe([(r * 0.90, lo), (r, lo + 0.005), (r, hi - 0.005), (r * 0.90, hi)], 14, squash=0.92), gut, sharp=60)
    for s in (1, -1):  # the lashing crosses from one winding to the other
        a.add(tube([(s * 0.020, 0.084, 0.0250), (0.0, 0.098, 0.0310), (-s * 0.020, 0.112, 0.0250)], [0.0040], n=6, steps=6), gut, sharp=80)
        a.add(tube([(s * 0.020, 0.084, -0.0250), (0.0, 0.098, -0.0310), (-s * 0.020, 0.112, -0.0250)], [0.0040], n=6, steps=6), gut, sharp=80)
    a.add(lathe([(0.0222, -0.084), (0.0246, -0.075), (0.0240, 0.028), (0.0218, 0.036)], 12, squash=0.94), leather('#8F6A48', '#3A2614', pitch=0.0190, rise=0.0021, seed=9), sharp=60)
    for i, (dx, dz, c) in enumerate(((0.9, 0.35, '#5CB83A'), (0.55, 0.75, '#86CF4A'))):
        a.add(leaf(0.040 - 0.008 * i, 0.0135, fold=0.3, curl=-0.010, n=5).at(0.031, -0.086, 0.011, R=face((dx, 0.8, dz), (0, -0.3, 1))), paint(c, seed=i), sharp=50)
    return a
