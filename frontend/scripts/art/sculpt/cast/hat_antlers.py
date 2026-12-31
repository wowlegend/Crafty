"""The antlers of the forest's own: grown, not shot, on a band of birch bark, with moss where they forked and two last leaves of autumn."""
from _hats import *  # noqa: F403

HORN, BARK, DARK, MOSS, LEAF, CORD = '#C2A77E', '#B9A88C', '#3E332B', '#6F8A3C', '#C8662B', '#7A5236'


def make():
    h = Hat('hat', 0.0032, 5200, tilt=-10)
    h.add(lambda q, a, r: shut(np.abs(r - 1.035) * 0.115 - 0.0036 - 0.0010 * noise(q * [1, 3, 1], 0.02, 5), np.abs(q[:, 1] - 0.022) - 0.0150 - 0.0015 * np.sin(a * 23), 0.002), BARK, 0.2)
    h.paint(lambda q, a, r: np.maximum(np.abs(((q[:, 1] * 1.0 + 0.004 * np.sin(a * 5)) / 0.0085) % 1 - 0.5) * 0.0085 - 0.0011, 0.03 - 0.1 * np.abs(noise(np.stack([a * 0.1, q[:, 1] * 0.4, 0 * a], 1), 0.05, 7))), DARK, 0.0010, 0.85, reach=0.2)
    for y in (0.009, 0.035):
        h.add(lambda q, a, r, y=y: np.hypot((r - 1.075) * 0.115, q[:, 1] - y - 0.0012 * np.sin(a * 60)) - 0.0024, CORD, 0.2, 0.0006)
    for sg in (1, -1):
        def beam(pts, radii, n=16, sg=sg):
            return shift(curve([h.put((sg * x, y, z)) for x, y, z in pts], radii, n), lambda p: 0.0011 * noise(p * [1, 0.35, 1], 0.012, 3))
        main = [(0.082, 0.030, 0.012), (0.110, 0.085, -0.010), (0.165, 0.150, -0.045), (0.200, 0.225, -0.040), (0.190, 0.300, -0.010), (0.165, 0.350, 0.020)]
        h.s.add(beam(main, [0.0170, 0.0150, 0.0135, 0.0115, 0.0085, 0.0030], 30), HORN, 'head', 0.004)
        h.s.add(beam([(0.098, 0.065, 0.0), (0.112, 0.090, 0.050), (0.108, 0.140, 0.085)], [0.0110, 0.0085, 0.0025]), HORN, 'head', 0.008)
        h.s.add(beam([(0.155, 0.138, -0.040), (0.175, 0.185, -0.100), (0.170, 0.245, -0.125)], [0.0110, 0.0085, 0.0025]), HORN, 'head', 0.008)
        h.s.add(beam([(0.198, 0.215, -0.040), (0.235, 0.260, -0.030), (0.250, 0.320, -0.005)], [0.0095, 0.0075, 0.0024]), HORN, 'head', 0.008)
        root = h.put((sg * 0.084, 0.032, 0.012))
        h.s.add(shift(ell(root, (0.026, 0.017, 0.026)), lambda p: 0.0035 * noise(p, 0.008, 11)), MOSS, 'head', 0.004)
        fork = h.put((sg * 0.160, 0.146, -0.043))
        h.s.paint(ball(fork, 0.034), MOSS, 0.018, 0.7)
        for k, (x, y, z, s) in enumerate(((0.176, 0.140, -0.052, 1.0), (0.120, 0.055, 0.022, 0.8))):
            R = h.R @ rot(20 * k, 40 * sg, 60 * sg)
            c = h.put((sg * x, y, z)) + R @ V(0, 0.020 * s, 0)

            def leaf(p, c=c, R=R, s=s):
                q = (p - c) @ R / s
                t = np.clip(q[:, 1] / 0.026, -1, 1)
                w = 0.013 * (1 - t ** 2) ** 0.7 * (0.8 + 0.25 * np.cos(t * 14))
                return np.maximum(np.maximum(np.abs(q[:, 0]) - w, np.abs(q[:, 1]) - 0.026) * 0.7, np.abs(q[:, 2] + 0.2 * np.abs(q[:, 0]) - 0.006 * t ** 2) - 0.0014) * s
            h.s.add(Prim(leaf, c, 0.034), LEAF, 'head', 0.0008)
    return h.done('hat-antlers', (-0.30, 1.60, -0.20), (0.30, 2.06, 0.20))


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 900
MATTER = {HORN: 'bone', BARK: 'wood', DARK: 'wood', MOSS: 'wool', LEAF: 'cloth', CORD: 'cloth', '*': 'bone'}
