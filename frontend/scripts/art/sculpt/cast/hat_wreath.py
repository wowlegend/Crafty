"""The wreath: willow bent round twice, spring leaves and what grows by the Hearth: poppies, daisies and bluebells. It hides no hair."""
from _hats import *  # noqa: F403

WOOD, LEAF, LEAF2, POPPY, HEART, DAISY, SUN, BELL = '#6B4C31', '#5E8E3A', '#3F6B31', '#D2402F', '#241814', '#F3EFE2', '#E3B23A', '#6C7FD0'


def make():
    h = Hat('hat', 0.0026, 5600, tilt=-10)
    n = np.random.default_rng(4)
    y0 = 0.022
    for j in range(2):
        pts = [h.rim(a, y0 + 0.007 * np.sin(5 * a + j * np.pi), 1.05 + 0.03 * np.cos(5 * a + j * np.pi)) for a in np.linspace(0, 2 * np.pi, 41)]
        h.s.add(curve(pts, [0.0046] * 41, 80), WOOD, 'head', 0.002)
    frame = lambda a: h.R @ rot(0, np.degrees(np.arctan2(np.sin(a) / WIDE, np.cos(a) / DEEP)), 0)  # noqa: E731
    for i in range(34):
        a = 2 * np.pi * i / 34 + n.uniform(-0.05, 0.05)
        R = frame(a) @ rot(n.uniform(-40, 25), 0, 0) @ rot(0, 0, n.uniform(50, 115) * (1 if i % 2 else -1))
        c, long, wide = h.rim(a, y0 + n.uniform(-0.010, 0.012), 1.13), n.uniform(0.020, 0.028), n.uniform(0.008, 0.011)
        mid = c + R @ V(0, long * 0.7, 0.003)

        def leaf(p, mid=mid, R=R, long=long, wide=wide):
            q = (p - mid) @ R
            t = np.clip(q[:, 1] / long, -1, 1)
            w = wide * (1 - t ** 2) ** 0.8 * (1 - 0.25 * t)
            bend = q[:, 2] + 0.006 * t ** 2 - 0.25 * np.abs(q[:, 0]) + 0.0012 * np.abs(np.sin(q[:, 1] * 520 + np.abs(q[:, 0]) * 300)) * 0.5
            return np.maximum(np.maximum(np.abs(q[:, 0]) - w, np.abs(q[:, 1]) - long) * 0.8, np.abs(bend) - 0.0014)
        h.s.add(Prim(leaf, mid, long + 0.006), LEAF if i % 3 else LEAF2, 'head', 0.0008)

    def flower(a, up, kind, size):
        R, c = frame(a) @ rot(-24 + 10 * np.sin(a * 7)), h.rim(a, y0 + up, 1.17)
        if kind == 'poppy':
            for k in range(5):
                P = R @ rot(0, 0, 72 * k) @ rot(28)
                h.s.add(ell(c + P @ V(0, size * 0.62, 0.002), (size * 0.62, size * 0.60, 0.0024), P), POPPY, 'head', 0.0008)
            h.s.add(ball(c + R @ V(0, 0, 0.004), size * 0.26), HEART, 'head', 0.0006)
        elif kind == 'daisy':
            for k in range(12):
                P = R @ rot(0, 0, 30 * k) @ rot(10)
                h.s.add(ell(c + P @ V(0, size * 0.68, 0.001), (size * 0.16, size * 0.42, 0.0018), P), DAISY, 'head', 0.0004)
            h.s.add(ell(c + R @ V(0, 0, 0.003), (size * 0.30, size * 0.30, 0.004), R), SUN, 'head', 0.0004)
        else:
            for k in (-1, 0, 1):
                q = c + R @ V(k * size * 0.75, -0.004 * abs(k), 0.004)
                h.s.add(cone(q + R @ V(0, 0.006, 0), q + R @ V(0, -size * 0.75, 0.004), size * 0.20, size * 0.42), BELL, 'head', 0.0012)
    for i, kind in enumerate(('poppy', 'daisy', 'bell', 'daisy', 'poppy', 'bell', 'daisy', 'poppy', 'daisy', 'bell', 'poppy', 'daisy')):
        a = 2 * np.pi * i / 12 + 0.30
        flower(a, (0.004, -0.004, 0.006)[i % 3], kind, {'poppy': 0.022, 'daisy': 0.020, 'bell': 0.017}[kind] * (1 if i % 2 else 0.88))
    return h.done('hat-wreath', (-0.19, 1.60, -0.21), (0.19, 1.76, 0.21))


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 800
MATTER = {WOOD: 'wood', '*': 'cloth'}
