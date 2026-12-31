"""The stargazer's hat: midnight felt, tall and crooked, that has been sat on more than once; stars sewn on in gold, a brass buckle, a patch."""
from _hats import *  # noqa: F403

FELT, FELT2, BAND, BRASS, GOLD, PATCH, THREAD = '#2D3560', '#1D2342', '#5B3A26', '#B6904F', '#D9AE4A', '#6E4A6B', '#D9C79A'


def make():
    h = Hat('hat', 0.0032, 4600)
    # The line its tip follows: up, then over to one side and back.
    line = [(0, 0.02, 0), (0.002, 0.11, -0.012), (0.012, 0.19, -0.040), (0.045, 0.245, -0.070), (0.092, 0.262, -0.082), (0.125, 0.235, -0.080)]
    radii = [0.112, 0.082, 0.054, 0.034, 0.020, 0.009]
    pts = [h.put(q) for q in line]
    cone_ = curve(pts, radii, 26)

    def folds(q):
        return 0.0050 * np.sin(q[:, 1] * 95 + 2.2 * np.sin(q[:, 0] * 22) + 1.3 * np.sin(q[:, 2] * 27)) * smooth(0.05, 0.13, q[:, 1]) + 0.0022 * noise(q, 0.018, 4)

    def tall(q, a, r):
        p = O + q @ h.R.T
        d = cone_(p) - folds(q)
        inner = dome(q, r, 0.105, -0.05, 2.6)
        # Hollow where the head is.
        hollow = (((np.minimum(r, 9) / 0.99) ** 2.6 + np.maximum(q[:, 1], 0) ** 2.6 / 0.098 ** 2.6) ** (1 / 2.6) - 1) * 0.105
        return np.maximum.reduce([np.minimum(d, inner), -hollow, 0.0 - q[:, 1]])

    def brim(q, a, r):
        out = np.maximum(0, r - 1.0)
        y = 0.010 * out * np.sin(2 * a + 2.2) + 0.016 * out * np.sin(3 * a) - 0.006 * out + 0.012 * out ** 2 * np.cos(a) - 0.0015 * noise(q, 0.03, 8)
        edge = 1.98 + 0.05 * np.sin(4 * a + 1)
        lip = 0.0030 * bead((r - edge + 0.04) * 0.115, 0.0050)
        return shut(np.abs(q[:, 1] - y) - 0.0032 - lip, np.maximum(0.97 - r, r - edge) * 0.112, 0.002) * 0.85
    h.add(tall, FELT, 0.36)
    h.add(brim, FELT, 0.38, 0.010)
    h.paint(lambda q, a, r: 0.02 - 0.09 * np.abs(noise(q, 0.045, 2)), FELT2, 0.025, 0.7)
    h.add(lambda q, a, r: shut(np.abs(r - 1.075) * 0.115 - 0.0034, np.abs(q[:, 1] - 0.020) - 0.0135, 0.002), BAND, 0.2)
    b = h.rim(0.42, 0.020, 1.14)
    turn = h.R @ rot(0, np.degrees(np.arctan2(np.sin(0.42) / WIDE, np.cos(0.42) / DEEP)), 0)
    h.s.add(Prim(lambda p, B=box(b, (0.019, 0.019, 0.0032), 0.002, turn), C=box(b, (0.012, 0.012, 0.02), 0.002, turn): np.maximum(B(p), -C(p)), b, 0.04), BRASS, 'head', 0.0006)
    h.s.add(box(b + turn @ V(0.004, 0, 0.002), (0.011, 0.0020, 0.0022), 0.001, turn), BRASS, 'head', 0.0006)
    # Stars, each sewn flat on the felt.
    cone_f = lambda p: cone_(p) - folds((p - O) @ h.R)  # noqa: E731
    for a, y, size, spin in ((0.15, 0.085, 0.019, 10), (-0.75, 0.120, 0.013, 40), (0.95, 0.140, 0.014, 0), (-0.10, 0.175, 0.012, 25), (2.2, 0.100, 0.017, 15), (-2.3, 0.110, 0.015, 50), (3.1, 0.165, 0.013, 5), (-1.5, 0.070, 0.012, 20)):
        way = h.R @ V(np.sin(a), 0.35, np.cos(a))
        q = onto(cone_f, 0.0, h.put((0, y, -0.01)) + way * 0.16, way)
        n = way / np.linalg.norm(way)
        u = np.cross(n, (0, 1, 0)); u /= np.linalg.norm(u)  # noqa: E702
        v = np.cross(u, n)

        def star(p, q=q, u=u, v=v, n=n, size=size, spin=spin):
            x, y_ = (p - q) @ u, (p - q) @ v
            t = (np.arctan2(y_, x) + np.radians(spin)) / (2 * np.pi) * 5 % 1.0
            k = np.abs(t - 0.5) * 2
            return np.maximum((np.hypot(x, y_) - size * (1 - 0.56 * (1 - k))) * 0.7, np.abs(cone_f(p)) - 0.0022)
        h.s.add(Prim(star, q, size + 0.012), GOLD, 'head', 0)
    q = onto(cone_f, 0.0, h.rim(-0.35, 0.055, 1.6), h.R @ V(np.sin(-0.35), 0.1, np.cos(-0.35)))
    h.s.paint(box(q, (0.016, 0.018, 0.02), 0.002, h.R @ rot(0, -20, 14)), PATCH, 0.0012)
    return h.done('hat-star', (-0.30, 1.52, -0.34), (0.32, 2.02, 0.34))


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 700
MATTER = {FELT: 'wool', FELT2: 'wool', BAND: 'leather', BRASS: 'plate', GOLD: 'plate', PATCH: 'cloth', THREAD: 'cloth', '*': 'wool'}
