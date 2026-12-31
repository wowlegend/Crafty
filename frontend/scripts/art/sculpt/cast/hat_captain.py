"""The captain's hat: black felt turned up on three sides, edged in gold braid, a white plume that the sea has not beaten yet."""
from _hats import *  # noqa: F403

FELT, FELT2, GOLD, PLUME, PLUME2, SILVER = '#2B2622', '#1A1715', '#D0A145', '#EDE6D6', '#B9B0A0', '#C9CED2'


def make():
    h = Hat('hat', 0.0030, 4600)

    def turned_up(a):
        """0 at one of its three corners, 1 in the middle of a side: a corner looks ahead."""
        return np.abs(np.sin(1.5 * a)) ** 0.8

    def brim(q, a, r):
        side, out = turned_up(a), np.maximum(0, r - 1.02)
        # It climbs the crown at the sides, and runs out to a point at the corners.
        far = 1.98 - 0.50 * side
        climb = out / (far - 1.02)
        y = side * 0.092 * climb ** 0.9 * np.where(climb > 1, 1.0, 1.0) + (1 - side) * 0.030 * climb ** 2
        sheet = (np.abs(q[:, 1] - y) - 0.0045 * (1 + 1.4 * side)) * 0.45
        return shut(sheet, np.maximum(0.98 - r, r - far) * 0.112, 0.002)

    def braid(q, a, r):
        side = turned_up(a)
        far = 1.98 - 0.50 * side
        y = side * 0.092 + (1 - side) * 0.030
        return np.hypot((r - far) * 0.112, q[:, 1] - y) * 0.7 - 0.0052 - 0.0012 * np.sin(a * 110)
    h.add(lambda q, a, r: dome(q, r, 0.110, -0.004, 2.8) - 0.0010 * noise(q, 0.02, 3), FELT)
    h.add(brim, FELT, 0.36, 0.006)
    h.add(braid, GOLD, 0.36, 0.001)
    h.paint(lambda q, a, r: 0.02 - 0.09 * np.abs(noise(q, 0.05, 6)), FELT2, 0.03, 0.8)
    # A cockade at the left, and the plume it holds, swept back over the crown.
    a = 1.05
    c = h.rim(a, 0.060, 1.62)
    R = h.R @ rot(0, np.degrees(np.arctan2(np.sin(a) / WIDE, np.cos(a) / DEEP)), 0) @ rot(-20)
    h.s.add(ell(c, (0.019, 0.019, 0.006), R), SILVER, 'head', 0.001)
    h.s.add(ell(c + R @ V(0, 0, 0.005), (0.010, 0.010, 0.005), R), GOLD, 'head', 0.0006)
    line = np.array([h.put(q) for q in ((0.150, 0.075, 0.075), (0.160, 0.140, 0.020), (0.150, 0.185, -0.060), (0.115, 0.195, -0.150), (0.080, 0.160, -0.225), (0.070, 0.110, -0.260))])
    from sdf import bezier
    path = np.array(bezier(line, 60))
    tree = cKDTree(path)  # noqa: F405

    def plume(p):
        d, i = tree.query(p)
        t = i / (len(path) - 1)
        on = path[i]
        # Two rows of soft barbs that lean out and hang: broad from the side and from behind alike.
        way = path[np.minimum(i + 1, len(path) - 1)] - path[np.maximum(i - 1, 0)]
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        side = np.cross(way, V(-0.55, 0.62, 0.56))
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        q = p - on
        x = (q * side).sum(1)
        rest = np.sqrt(np.maximum(d ** 2 - x ** 2, 0)) + 0.0
        wide = 0.056 * np.clip(np.sin(np.pi * np.clip(0.08 + 0.95 * t, 0, 1)) ** 0.6, 0.05, 1)
        barbs = 0.0045 * np.sin((i * 0.0062 - np.abs(x) * 0.55) * 900)
        return np.maximum((np.abs(x) - wide - barbs) * 0.6, (rest - 0.0150 * (1 - 0.62 * np.abs(x) / 0.056) - 0.0012 * np.sin((i * 0.0062 - np.abs(x) * 0.55) * 900)) * 0.7)
    h.s.add(Prim(plume, path[30], 0.24), PLUME, 'head', 0.001)
    h.s.paint(Prim(lambda p: tree.query(p)[0] - 0.0028, path[30], 0.24), PLUME2, 0.002, 0.8)
    return h.done('hat-captain', (-0.27, 1.56, -0.36), (0.28, 1.92, 0.31))


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 800
MATTER = {FELT: 'wool', FELT2: 'wool', GOLD: 'plate', SILVER: 'plate', PLUME: 'cloth', PLUME2: 'cloth', '*': 'wool'}
