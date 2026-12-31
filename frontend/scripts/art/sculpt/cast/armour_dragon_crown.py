"""The crown of the Dragon King: what the first dragon's head left. Two swept horns and five shorter ones on a brow of its own black scales, an
ember still alight behind them."""
from _armour import *  # noqa: F403

SCALE, HORN, TIP, GOLD, EMBER = '#2B2733', '#4A3F42', '#D8C6A6', '#C79A45', '#E0512A'


def make():
    S = Suit()
    c = S.shell('crown', 0.0030, 5200, follow=0)
    o = V(0, 1.690, 0.000)
    tilt = rot(-10)

    def ring_(p):
        q = (p - o) @ tilt
        a = np.arctan2(q[:, 0], q[:, 2])
        r = np.hypot(q[:, 0] / 0.110, q[:, 2] / 0.126)
        brow = 0.026 * np.clip(np.cos(a), 0, 1) ** 6
        lap = ((a / (2 * np.pi) * 26 + 0.5 * np.floor((q[:, 1] + 0.03) / 0.014)) % 1 - 0.5) ** 2
        over = 0.0040 * (1 - ((q[:, 1] + 0.03 + 0.020 * lap) / 0.014) % 1)
        return np.maximum(np.abs(r - 1 - 0.7 * np.maximum(0, q[:, 1])) * 0.116 - 0.0038 - over, np.maximum(q[:, 1] - 0.020 - 0.4 * brow, -0.020 - brow - q[:, 1])) * 0.8
    c.add(Prim(ring_, o, 0.19), SCALE, 'head', 0)
    c.paint(Prim(lambda p: -((p - o) @ tilt)[:, 1] + 0.016 + 0.0104 * np.clip(np.cos(np.arctan2(((p - o) @ tilt)[:, 0], ((p - o) @ tilt)[:, 2])), 0, 1) ** 6, o, 0.2), GOLD, 0.002)

    def horn(root, *way, w=0.018, n=9):
        pts = [V(root), *[V(x) for x in way]]
        tube = curve(pts, (w, w * 0.92, w * 0.66, w * 0.34, 0.003), n)
        c.add(shift(tube, lambda p: 0.0016 * np.sin(np.linalg.norm(p - pts[0], axis=1) * 520)), HORN, 'head', 0.004)
        c.paint(ball(pts[-1], np.linalg.norm(pts[-1] - pts[0]) * 0.55), TIP, 0.05, 0.9)
        c.add(torus(pts[0] + (pts[1] - pts[0]) * 0.22, w * 1.08, 0.0036, axis=pts[1] - pts[0]), GOLD, 'head', 0.001)
    for s in (1, -1):
        horn((s * 0.088, 1.700, 0.030), (s * 0.150, 1.740, -0.010), (s * 0.180, 1.810, -0.085), (s * 0.165, 1.895, -0.135), (s * 0.120, 1.950, -0.130), w=0.021, n=12)
        horn((s * 0.105, 1.692, -0.020), (s * 0.145, 1.715, -0.060), (s * 0.150, 1.760, -0.120), w=0.014)
        horn((s * 0.052, 1.712, 0.098), (s * 0.066, 1.752, 0.100), (s * 0.070, 1.792, 0.082), w=0.011)
    horn((0, 1.718, 0.122), (0, 1.768, 0.130), (0, 1.822, 0.108), w=0.013)
    q = V(0, 1.690, 0.136)
    c.add(ell(q, (0.0165, 0.0210, 0.0100), rot(-12)), GOLD, 'head', 0.001)
    c.add(ell(q + V(0, 0, 0.0050), (0.0120, 0.0160, 0.0085), rot(-12)), EMBER, 'head', 0.0004)
    c.within((-0.23, 1.62, -0.19), (0.23, 1.98, 0.18))
    return Character('armour-dragon-crown', S.rig, S.sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 800
MATTER = {SCALE: 'chitin', HORN: 'bone', TIP: 'bone', GOLD: 'plate', EMBER: 'gem', '*': 'chitin'}
