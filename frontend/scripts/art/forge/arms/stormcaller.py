"""Stormcaller (legendary): two blue-steel prongs that lean apart and nearly meet again, a bolt caught standing between them. The
guard is a thunderhead, curled in gold."""
import numpy as np

from kit import Arm
from shape import hull, lathe, plate, spline, sweep_blade, tube
from stuff import gold, ice, leather, srgb, steel

WHITE, BOLT, VIOLET = srgb('#F6F4FF'), srgb('#7FA8FF'), srgb('#6A3CFF')


def _zigzag(g, a, b, n, sway):
    P = np.linspace(a, b, n)
    for i in range(1, n - 1):
        P[i, 0] += (1 if i % 2 else -1) * sway * g.uniform(0.6, 1.0)
        P[i, 1] += g.uniform(-0.25, 0.25) * abs(b[1] - a[1]) / n
        P[i, 2] += g.uniform(-0.3, 0.3) * sway
    return P


def make():
    g = np.random.default_rng(21)
    a = Arm('stormcaller', sizes=((1024, 512), (1024, 1024)), density=1400, extras={'light': 'storm'})
    line = lambda k: ((k.attr('zone') - 2).abs().step(0.5, 0.4))
    blue = steel('#A9C4F2', '#3D5490', rough=0.24, brushed=1.1, scratch=0.3, dirt=0.5, blued='#6C8BE8', ground='#F0F5FF', groove='#FFC94F', seed=2, shine='#FFFFFF')
    del line
    # Each outer edge breaks outward twice, like the bolt it holds.
    for s, top in ((1, 0.800), (-1, 0.862)):
        k = top / 0.83
        path = spline([(s * 0.012, 0.100), (s * 0.0205, 0.17), (s * 0.0330, 0.28 * k), (s * 0.0385, 0.42 * k), (s * 0.0350, 0.57 * k), (s * 0.0235, 0.70 * k), (s * 0.0075, top)], 28)
        out, inn = ('r', 'l') if s > 0 else ('l', 'r')
        rows = []
        for u, o, i in ((0.0, 0.0130, 0.0115), (0.10, 0.0150, 0.0110), (0.22, 0.0165, 0.0115), (0.34, 0.0230, 0.0120), (0.365, 0.0125, 0.0120), (0.50, 0.0150, 0.0118), (0.60, 0.0215, 0.0112), (0.625, 0.0110, 0.0110), (0.76, 0.0125, 0.0098), (0.88, 0.0095, 0.0075), (1.0, 0.0006, 0.0006)):
            t = 0.0078 * (1 - 0.45 * u) if u < 1 else 0.0006
            rows.append({'y': u, out: o, inn: i, 't': t, 'e': min(0.0068, i * 0.6), 'f': 0.0019 if 0.05 < u < 0.8 else 0.0002, 'd': 0.0011 if 0.05 < u < 0.8 else 0.0})
        a.add(sweep_blade(path, rows), blue, sharp=9)

    heat = lambda x0=0.0, w=0.010: (lambda p: WHITE + (BOLT - WHITE) * np.clip(np.abs(p[:, 2:3]) / w, 0, 1) * 0.5)
    main = _zigzag(g, (0, 0.150, 0), (0.0, 0.775, 0), 13, 0.0125)
    a.add(tube(main, np.linspace(0.0050, 0.0022, 13), n=5), heat(), kind='glow', sharp=60)
    for k, light in ((2.2, 0.30), (3.6, 0.14), (5.4, 0.07)):
        a.add(tube(main, np.linspace(0.0050, 0.0022, 13) * k, n=7), lambda p, q=light: np.tile((BOLT * 0.6 + VIOLET * 0.4) * q, (len(p), 1)), kind='veil', sharp=180)
    for y0, x1, y1 in ((0.255, 0.027, 0.300), (0.330, -0.029, 0.385), (0.450, 0.030, 0.505), (0.560, -0.025, 0.605), (0.650, 0.017, 0.690)):
        i = int(np.argmin(np.abs(main[:, 1] - y0)))
        a.add(tube(_zigzag(g, main[i], np.array([x1, y1, 0]), 5, 0.004), [0.0020, 0.0017, 0.0014, 0.0011, 0.0004], n=4), lambda p: np.tile(BOLT * 0.75 + WHITE * 0.25, (len(p), 1)), kind='glow', sharp=60)

    # The core it springs from: a ball of storm glass over a white heart.
    a.add(lathe([(0.0005, 0.1205), (0.0065, 0.1245), (0.0088, 0.133), (0.0065, 0.1415), (0.0005, 0.1455)], 8), lambda p: np.tile(WHITE, (len(p), 1)), kind='glow', sharp=180)
    a.add(lathe([(0.0005, 0.1130), (0.0110, 0.1180), (0.0165, 0.1270), (0.0172, 0.1360), (0.0130, 0.1460), (0.0005, 0.1510)], 14), ice('#B9A8FF', '#4A4CFF', seed=4, body=0.22), kind='ice', sharp=180)

    au = gold('#FFC44C', '#9A5A16', rough=0.22, hammer=0.35, seed=1)
    for s in (1, -1):
        for turn, (cx, cy), r0, start, r in ((1.55, (0.076, 0.104), 0.0260, -100, 0.0098), (1.35, (0.047, 0.066), 0.0155, 60, 0.0070)):
            t = np.linspace(0, turn * 2 * np.pi, 22)
            rad = r0 * (1 - t / t[-1] * 0.82)
            ang = np.radians(start) + (t if start < 0 else -t)
            P = np.stack([s * (cx + rad * np.cos(ang)), cy + rad * np.sin(ang), 0.0016 * np.sin(t)], 1)
            lead = [(0.0, 0.0845, 0), (s * 0.030, 0.0800, 0)] if start < 0 else [(0.0, 0.078, 0), (s * 0.026, 0.0815, 0)]
            P = np.vstack([lead, P])
            a.add(tube(P, [r * 1.05, r, r * 0.95, r * 0.85, r * 0.7, r * 0.55, r * 0.35], n=8, flat=0.92, steps=26), au, sharp=60)
    a.add(plate([(-0.018, 0.064), (0.018, 0.064), (0.0265, 0.084), (0.0205, 0.106), (0.011, 0.114), (-0.011, 0.114), (-0.0205, 0.106), (-0.0265, 0.084)], 0.0140, 0.0035), au, sharp=20)
    for s in (1, -1):
        a.add(hull([(0.0095 * np.sin(t), 0.086 + 0.0125 * np.cos(t), s * 0.0135) for t in np.arange(6) * np.pi / 3] + [(0.0045 * np.sin(t), 0.086 + 0.0065 * np.cos(t), s * 0.0190) for t in np.arange(6) * np.pi / 3]),
              lambda p: VIOLET * 0.35 + BOLT * 0.4 + WHITE * np.clip(1.2 - np.hypot(p[:, 0], p[:, 1] - 0.086) / 0.0085, 0, 1)[:, None] * 0.8, kind='glow', sharp=10)
    a.add(lathe([(0.0138, -0.090), (0.0170, -0.066), (0.0158, -0.028), (0.0178, 0.006), (0.0164, 0.042), (0.0168, 0.066)], 14, squash=0.88), leather('#3557B8', '#101A48', pitch=0.0160, rise=0.0019, wire='#FFD36A', seed=5), sharp=60)
    for y in (0.056, -0.096):
        a.add(lathe([(0.0168, y), (0.0208, y + 0.003), (0.0190, y + 0.006), (0.0208, y + 0.009), (0.0168, y + 0.012)], 16, squash=0.9), au, sharp=40)
    a.add(hull([(0.0125 * np.sin(t), y, 0.0125 * np.cos(t)) for t in np.arange(8) * np.pi / 4 for y in (-0.112, -0.124)] + [(0.006 * np.sin(t), y, 0.006 * np.cos(t)) for t in np.arange(8) * np.pi / 4 for y in (-0.099, -0.140)]),
          ice('#9FB4FF', '#2A3CFF', seed=8, body=0.6), kind='ice', sharp=5)
    a.add(lathe([(0.0005, -0.132), (0.0060, -0.124), (0.0060, -0.112), (0.0005, -0.104)], 6), lambda p: np.tile(BOLT, (len(p), 1)), kind='glow', sharp=180)
    for k in range(4):
        t = np.pi / 4 + np.pi / 2 * k
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(tube([d * 0.0125 + [0, -0.094, 0], d * 0.0172 + [0, -0.108, 0], d * 0.0165 + [0, -0.126, 0], d * 0.0060 + [0, -0.144, 0]], [0.0038, 0.0034, 0.0030, 0.0022], n=6, steps=7, up=d), au, sharp=60)
    a.add(lathe([(0.0005, -0.154), (0.0062, -0.149), (0.0078, -0.143), (0.0005, -0.139)], 10), au, sharp=40)
    return a
