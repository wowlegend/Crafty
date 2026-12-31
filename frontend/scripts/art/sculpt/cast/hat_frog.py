"""The frog hat, knitted by somebody who loves you: ribbed green wool, two eyes that look a little different ways, a long smile, flaps with a tassel each."""
from _hats import *  # noqa: F403

GREEN, GREEN2, CREAM, BLACK, PINK, WHITE = '#6FA04A', '#4E7A35', '#E8DDB8', '#1B1916', '#D98C86', '#F2EEDF'


def make():
    h = Hat('hat', 0.0030, 4200)

    def knit(q, a, r):
        k = a / (2 * np.pi) * 54
        up = np.where(q[:, 1] > 0.09, 0.09 + (1.05 - r) * 0.09, q[:, 1]) / 0.0080
        # Each stitch is a V: two strands leaning in to the middle of its column.
        c = np.abs((k % 1.0) - 0.5) * 2
        return (0.0022 * np.sqrt(np.clip(1 - (2 * c - 1) ** 2, 0, 1)) * (0.7 + 0.3 * np.sin(2 * np.pi * (up + 0.42 * c)))) * np.clip(r * 2.2, 0, 1)

    def cap(q, a, r):
        side = np.exp(-(np.abs(np.abs(a) - np.pi / 2 - 0.05) / 0.42) ** 4)  # a flap over each ear
        return dome(q, r, 0.112, -0.012 - 0.095 * side - 0.028 * smooth(2.0, 2.8, np.abs(a)), 2.3, half=0.0055) - knit(q, a, r)
    h.add(cap, GREEN)
    foot = lambda q, a: -0.012 - 0.095 * np.exp(-(np.abs(np.abs(a) - np.pi / 2 - 0.05) / 0.42) ** 4) - 0.028 * smooth(2.0, 2.8, np.abs(a))  # noqa: E731
    h.add(lambda q, a, r: np.hypot((r - 1.03) * 0.112, q[:, 1] - foot(q, a)) * 0.6 - 0.0058 - 0.0010 * np.sin(a * 80 + q[:, 1] * 300), GREEN2, 0.22, 0.003)
    for sg in (1, -1):
        c = h.put((sg * 0.056, 0.118, 0.040))
        h.s.add(shift(ball(c, 0.036), lambda p, c=c: 0.0016 * np.sin(np.arctan2(p[:, 0] - c[0], p[:, 2] - c[2]) * 18) * np.sin((p[:, 1] - c[1]) * 420)), GREEN, 'head', 0.012)
        e = c + h.R @ V(sg * 0.003, 0.004, 0.017)
        h.s.add(ell(e, (0.0245, 0.0250, 0.0230)), WHITE, 'head', 0.001)
        h.s.paint(ball(e + h.R @ V(-sg * 0.003 + 0.0015, 0.0015 * sg, 0.0225), 0.0105), BLACK, 0.0010)
        h.s.paint(ball(e + h.R @ V(-sg * 0.003 + 0.0055, 0.0055, 0.0215), 0.0032), WHITE, 0.0008)
        # A cord with a tassel from each flap.
        t = h.rim(sg * (np.pi / 2 + 0.05), -0.110, 1.05)
        h.s.add(curve([t, t + V(sg * 0.006, -0.030, 0.004), t + V(sg * 0.004, -0.060, 0.010)], [0.0042, 0.0036, 0.0036], 8), GREEN2, 'head', 0.003)
        h.s.add(shift(ell(t + V(sg * 0.004, -0.080, 0.011), (0.017, 0.022, 0.017)), lambda p, t=t: 0.0030 * np.sin(np.arctan2(p[:, 0] - t[0], p[:, 2] - t[2]) * 9 + p[:, 1] * 60)), CREAM, 'head', 0.002)
        h.s.paint(ball(h.rim(sg * 0.62, 0.030, 1.05), 0.015), PINK, 0.004, 0.75)
    # Its smile, one line of black wool, and two holes for a nose.
    h.paint(lambda q, a, r: np.maximum(np.abs(q[:, 1] - 0.018 - 0.028 * (a / 0.62) ** 2 * (np.abs(a) < 0.9)) - 0.0026, (np.abs(a) - 0.60) * 0.1), BLACK, 0.0010)
    for sg in (1, -1):
        h.s.paint(ball(h.rim(sg * 0.075, 0.052, 1.06), 0.0040), BLACK, 0.0010)
    return h.done('hat-frog', (-0.20, 1.40, -0.22), (0.20, 1.84, 0.20))


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 700
MATTER = {WHITE: 'wool', BLACK: 'wool', '*': 'wool'}
