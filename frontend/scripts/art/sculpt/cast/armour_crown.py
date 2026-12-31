"""The golden crown: a band of beaten gold, eight points, a stone at every other one. It sits on the hair and hides none of it."""
from _armour import *  # noqa: F403

GOLD, DEEP, RED, BLUE = '#E2B34C', '#A97A2C', '#A8283A', '#2F6FB5'


def make():
    S = Suit()
    c = S.shell('crown', 0.0026, 3000, follow=0)
    o = V(0, 1.708, -0.006)
    tilt = rot(-9)

    def at(p):
        q = (p - o) @ tilt
        return q, np.arctan2(q[:, 0] / 0.108, q[:, 2] / 0.122)

    def band_(p):
        q, a = at(p)
        r = np.hypot(q[:, 0] / 0.108, q[:, 2] / 0.122)
        lean = 1 + 0.9 * np.maximum(0, q[:, 1])
        sheet = np.abs(r - lean) * 0.112 - 0.0026
        k = (a / (2 * np.pi) * 8) % 1 - 0.5                                # 0 at a point
        big = (np.floor(a / (2 * np.pi) * 8) % 2) == 0
        high = 0.016 + np.where(big, 0.050, 0.034) * np.clip(1 - np.abs(k) / 0.46, 0, 1) ** 1.35
        rolled = 0.0026 * np.maximum(bead(q[:, 1] + 0.012, 0.0045), bead(q[:, 1] - 0.012, 0.0035))
        return np.maximum.reduce([sheet - rolled, q[:, 1] - high, -0.0165 - q[:, 1]]) * 0.8
    c.add(Prim(band_, o, 0.19), GOLD, 'head', 0)
    c.paint(Prim(lambda p: np.abs(at(p)[0][:, 1]) - 0.0070, o, 0.2), DEEP, 0.002, 0.7)
    for i in range(8):
        a = 2 * np.pi * (i + 0.5) / 8 - np.pi
        big = i % 2 == 0
        up, out = 0.016 + (0.050 if big else 0.034), 1 + 0.9 * 0.05
        tip = o + tilt @ V(np.sin(a) * 0.108 * out, up + 0.002, np.cos(a) * 0.122 * out)
        c.add(ball(tip, 0.0062 if big else 0.0048), GOLD, 'head', 0.001)
        q = o + tilt @ V(np.sin(a) * 0.111, 0, np.cos(a) * 0.125)
        R = tilt @ rot(0, np.degrees(np.arctan2(np.sin(a) / 0.108, np.cos(a) / 0.122)), 0)
        c.add(ell(q, (0.0110, 0.0085, 0.0062), R), GOLD, 'head', 0.001)
        c.add(ell(q + R @ V(0, 0, 0.0030), (0.0085, 0.0062, 0.0058), R), RED if big else BLUE, 'head', 0.0004)
    c.within((-0.16, 1.66, -0.18), (0.16, 1.81, 0.17))
    return Character('armour-crown', S.rig, S.sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 500
MATTER = {GOLD: 'plate', DEEP: 'plate', RED: 'gem', BLUE: 'gem', '*': 'plate'}
