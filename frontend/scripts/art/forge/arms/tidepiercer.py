"""Tidepiercer (rare): three prongs of sea glass out of a bronze shell, on driftwood the reef had begun to keep."""
import numpy as np

from kit import Arm
from shape import crystal, dome, face, lathe, leaf, rot, spline, sweep_blade, tube
from stuff import bronze, cord, ice, paint, srgb, wood

SEA, FOAM, DEEP = srgb('#1FE0A4'), srgb('#E9FFF2'), srgb('#0A8F86')


def make():
    g = np.random.default_rng(31)
    a = Arm('tidepiercer', sizes=((1024, 512), (1024, 1024)), density=1000, extras={'light': 'breathe'})
    y = np.linspace(-0.680, 0.560, 21)
    r = 0.0142 + 0.0016 * np.sin(y * 17) + 0.0009 * np.sin(y * 41)
    free = np.clip((np.abs(y) - 0.10) / 0.12, 0, 1)
    r = r * free + 0.0140 * (1 - free)
    a.add(tube(np.stack([0.0050 * np.sin(y * 5.3) * free, y, 0.0040 * np.sin(y * 6.7) * free], 1), r, n=9), wood('#CFC4AE', '#84796A', seed=12, rough=0.75, wear=0.6), sharp=70)
    glass = ice('#8CFAD0', '#0DAF8C', seed=6, body=0.55, rough=0.10, frost=lambda k: k.y.step(0.640, 0.585) * 0.75)
    for s, top, out in ((0, 0.945, 0.0), (1, 0.880, 0.066), (-1, 0.880, 0.066)):
        P = spline([(s * 0.006, 0.572), (s * out * 0.75, 0.625), (s * out * 1.05, 0.700), (s * out * 0.98, 0.790), (s * out * 0.80, top)] if s else [(0, 0.572), (0.002, 0.66), (-0.002, 0.76), (0.001, 0.85), (0, top)], 24)
        w = 0.0170 if s == 0 else 0.0145
        rows = []
        for u, k, barb in ((0.0, 0.70, 0), (0.18, 0.80, 0), (0.40, 0.88, 0), (0.62, 1.0, 0), (0.70, 1.05, 1), (0.725, 0.80, 0), (0.86, 0.60, 0), (1.0, 0.02, 0)):
            wide = w * k + 0.0105 * barb
            rows.append(dict(y=u, l=wide, r=wide, t=0.0092 * (1 - 0.55 * u) if u < 1 else 0.0005, e=wide * 0.60, f=0.0020, d=0.0))
        m = sweep_blade(P, rows)
        # The barb's point hangs below its root.
        m = m.warp(lambda v, P=P, w=w: v - np.stack([0 * v[:, 0], 0.030 * np.clip((np.abs(v[:, 0] - np.interp(v[:, 1], P[:, 1], P[:, 0])) - w * 1.02) / 0.010, 0, 1), 0 * v[:, 0]], 1))
        a.add(m, glass, kind='ice', sharp=5)
        core = np.column_stack([P[2:19], np.zeros(17)])
        a.add(tube(core, np.linspace(0.0030, 0.0008, 17), n=5), lambda p: SEA * 0.75 + (FOAM * 0.9 - SEA * 0.75) * np.clip(1 - (p[:, 1:2] - 0.60) / 0.20, 0, 1), kind='glow', sharp=180)
        a.add(tube(core, np.linspace(0.0068, 0.0030, 17), n=6), lambda p: np.tile((SEA * 0.5 + DEEP * 0.5) * 0.20, (len(p), 1)), kind='veil', sharp=180)
    # The shell: ribs fanned both ways out of one hinge.
    cast = bronze('#D99A46', '#35B59A', amount=0.60, seed=3)
    for f in (1, -1):
        for i in range(7):
            t = np.radians(-66 + 22 * i)
            d = np.array([np.sin(t), np.cos(t), 0.10 * f])
            a.add(leaf(0.074 - 0.010 * abs(i - 3) * 0.7, 0.0135, fold=-0.55, curl=-0.010, thick=0.0040, n=5, full=0.72).at(0, 0.548, f * 0.0100, R=face(d, (0, 0, f))), cast, sharp=50)
        a.add(dome(0.0135, 0.0105, 12).at(0, 0.560, f * 0.0165, rot(90 * f)), lambda p: SEA * 0.12 + FOAM * 0.55 * np.clip(1.2 - np.hypot(p[:, 0] + 0.003, p[:, 1] - 0.564) / 0.012, 0, 1)[:, None] ** 1.2 + srgb('#FFC2D8') * 0.10, kind='glow', sharp=180)
    a.add(lathe([(0.0165, 0.498), (0.0200, 0.503), (0.0180, 0.512), (0.0200, 0.522), (0.0225, 0.548), (0.0180, 0.560)], 12), cast, sharp=40)
    # Coral and a few shells have taken the neck and the heel.
    pink = paint('#FF5F6E', rough=0.55, seed=2, light=0.5)
    for (bx, by, bz), n, size in (((0.012, 0.470, 0.006), 5, 1.0), ((-0.012, 0.430, -0.004), 4, 0.8), ((0.012, -0.560, 0.0), 5, 0.9)):
        for _ in range(n):
            out = np.array([np.sign(bx) * g.uniform(0.4, 1.0), g.uniform(-0.2, 1.0), g.uniform(-0.8, 0.8)])
            out /= np.linalg.norm(out)
            b = np.array([bx, by, bz]) * [0.7, 1, 1]
            mid = b + out * 0.020 * size
            tip = mid + (out + [0, 0.8, 0]) * 0.016 * size
            a.add(tube([b, mid, tip], [0.0056 * size, 0.0044 * size, 0.0036 * size], n=6, steps=5), pink, sharp=80)
            side = mid + (np.array([out[2], 0.5, -out[0]]) + out * 0.6) * 0.014 * size
            a.add(tube([mid, side], [0.0040 * size, 0.0032 * size], n=5, steps=3), pink, sharp=80)
    a.add(lathe([(0.0158, -0.092), (0.0172, -0.084), (0.0172, 0.078), (0.0158, 0.086)], 11), cord('#3FC1C9', '#0F4C63', pitch=0.0072, seed=4), sharp=60)
    for k in (-0.100, 0.082, 0.400):
        a.add(lathe([(0.0155, k), (0.0192, k + 0.003), (0.0192, k + 0.010), (0.0155, k + 0.013)], 12), cast, sharp=40)
    a.add(crystal(0.060, 0.0120, 6, tip=0.55, seed=3).at(0.003, -0.672, -0.003, rot(180)), glass, kind='ice', sharp=5)
    a.add(lathe([(0.0125, -0.690), (0.0185, -0.684), (0.0185, -0.668), (0.0140, -0.660)], 11).at(0.001, 0, -0.002), cast, sharp=40)
    return a
