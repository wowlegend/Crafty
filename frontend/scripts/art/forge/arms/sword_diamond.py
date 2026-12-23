"""The diamond sword: one great cut gem for a blade, clean where Everfrost is wild. Gold holds it; light runs in its heart."""
import numpy as np

from kit import Arm
from shape import crystal, hull, lathe, loft, plate, rot, spline, tube
from stuff import gold, ice, leather, srgb

SKY, CORE, DEEP = srgb('#38D8F5'), srgb('#F2FFFF'), srgb('#1186D8')


def make():
    a = Arm('sword-diamond', density=1300, extras={'light': 'breathe'})
    # A brilliant's facets, drawn out long: a table down the middle, crown facets that meet the edge at turned corners.
    rows = [(0.090, 0.022, 0.0095, 0.0118), (0.125, 0.034, 0.0125, 0.0140), (0.200, 0.030, 0.0115, 0.0138), (0.275, 0.034, 0.0125, 0.0134), (0.350, 0.0298, 0.0112, 0.0130), (0.425, 0.0335, 0.0122, 0.0126), (0.500, 0.0290, 0.0108, 0.0120),
            (0.575, 0.0325, 0.0118, 0.0114), (0.640, 0.0275, 0.0098, 0.0104), (0.700, 0.0265, 0.0088, 0.0090), (0.800, 0.0008, 0.0004, 0.0008)]
    rings = [np.array([(w, y, 0), (f, y + (0.018 if 0 < i < 9 else 0) * (-1) ** i, t), (-f, y + (0.018 if 0 < i < 9 else 0) * (-1) ** i, t), (-w, y, 0), (-f, y + (0.018 if 0 < i < 9 else 0) * (-1) ** i, -t), (f, y + (0.018 if 0 < i < 9 else 0) * (-1) ** i, -t)]) for i, (y, w, f, t) in enumerate(rows)]
    m = loft(rings)
    m.f = [t for f in m.f for t in ([f] if len(f) != 4 else [(f[0], f[1], f[2]), (f[0], f[2], f[3])])]
    m.zone = [0.0] * len(m.f)
    gem = ice('#8DF3FF', '#16B4EE', seed=14, rough=0.03, body=0.40)
    a.add(m, gem, kind='ice', sharp=1)
    for x, tilt, long, r, z, s in ((0.030, -24, 0.105, 0.0120, 0.004, 1), (-0.030, 24, 0.105, 0.0120, -0.004, 2)):
        a.add(crystal(long, r, 6, tip=0.45, seed=s, slant=0.05).at(x, 0.092, z, rot(0, 0, tilt)), gem, kind='ice', sharp=1)
    y = np.linspace(0.070, 0.700, 16)
    heart = np.stack([0 * y, y, 0 * y], 1)
    a.add(tube(heart, np.interp(y, [0.07, 0.35, 0.70], [0.0046, 0.0036, 0.0004]), n=6), lambda p: CORE + (SKY - CORE) * np.clip((p[:, 1:2] - 0.30) / 0.40, 0, 1), kind='glow', sharp=180)
    for k, light in ((1.8, 0.22), (2.9, 0.11)):
        a.add(tube(heart, np.interp(y, [0.07, 0.35, 0.70], [0.0046, 0.0036, 0.0008]) * k, n=8, flat=0.85), lambda p, q=light: np.tile((SKY * 0.5 + DEEP * 0.5) * q, (len(p), 1)), kind='veil', sharp=180)

    au = gold('#FFC650', '#9C5C14', rough=0.20, hammer=0.2, seed=3)
    for s in (1, -1):
        P = spline([(0, 0.080, 0), (s * 0.044, 0.079, 0), (s * 0.082, 0.094, 0), (s * 0.100, 0.124, 0), (s * 0.096, 0.152, 0)], 13)
        a.add(tube(P, [0.0140, 0.0115, 0.0098, 0.0078, 0.0040, 0.0008], n=8), au, sharp=60)
        P = spline([(s * 0.022, 0.078, 0), (s * 0.046, 0.060, 0), (s * 0.064, 0.060, 0), (s * 0.068, 0.072, 0)], 9)
        a.add(tube(P, [0.0085, 0.0070, 0.0050, 0.0010], n=7), au, sharp=60)
        a.add(tube([(0, 0.076, s * 0.010), (0, 0.098, s * 0.0215), (0, 0.128, s * 0.0170)], [0.0115, 0.0085, 0.0010], n=7, steps=6, up=(1, 0, 0)), au, sharp=60)
        a.add(hull([(0.0085 * np.sin(t), 0.088 + 0.0105 * np.cos(t), s * 0.0255) for t in np.arange(6) * np.pi / 3] + [(0.0040 * np.sin(t), 0.088 + 0.0050 * np.cos(t), s * 0.0315) for t in np.arange(6) * np.pi / 3]),
              lambda p: DEEP * 0.4 + SKY * 0.3 + CORE * 0.6 * np.clip(1.2 - np.hypot(p[:, 0], p[:, 1] - 0.088) / 0.0075, 0, 1)[:, None], kind='glow', sharp=10)
    a.add(plate([(-0.019, 0.062), (0.019, 0.062), (0.0265, 0.080), (0.0215, 0.100), (-0.0215, 0.100), (-0.0265, 0.080)], 0.0150, 0.0040), au, sharp=20)
    a.add(lathe([(0.0140, -0.090), (0.0172, -0.066), (0.0160, -0.028), (0.0180, 0.006), (0.0166, 0.042), (0.0170, 0.064)], 14, squash=0.88), leather('#6A4FC0', '#1E1248', pitch=0.0170, rise=0.0019, seed=4, wire='#FFD36A'), sharp=60)
    for k in (0.054, -0.096):
        a.add(lathe([(0.0170, k), (0.0210, k + 0.003), (0.0194, k + 0.006), (0.0210, k + 0.009), (0.0170, k + 0.012)], 16, squash=0.9), au, sharp=40)
    a.add(hull([(0.0140 * np.sin(t), -0.114, 0.0140 * np.cos(t)) for t in np.arange(8) * np.pi / 4] + [(0.0085 * np.sin(t + 0.39), -0.102, 0.0085 * np.cos(t + 0.39)) for t in np.arange(8) * np.pi / 4] + [(0, -0.150, 0)]), gem, kind='ice', sharp=1)
    for i in range(3):
        d = np.array([np.sin(i * 2.094 + 0.5), 0, np.cos(i * 2.094 + 0.5)])
        a.add(tube([d * 0.0125 + [0, -0.094, 0], d * 0.0178 + [0, -0.108, 0], d * 0.0150 + [0, -0.124, 0], d * 0.0080 + [0, -0.138, 0]], [0.0044, 0.0038, 0.0032, 0.0008], n=6, steps=7, up=d), au, sharp=60)
    return a
