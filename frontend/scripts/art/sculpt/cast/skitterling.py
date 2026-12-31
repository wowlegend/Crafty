"""The Skitterling: a carrion beetle as long as an arm, black with violet and sea green over it like oil on water, banded in rust as such beetles
are. A forked horn that stands out of the grass before the rest of it does, spines round its wing cases, and in the pits of their ribs and down the
seam a cold violet light: in long grass at night that is what is seen of it."""
import numpy as np

from _crawler import Leg
from build import Character
from fur import Fur
from matter import smooth
from rig import Rig
from sdf import Prim, Shell, V, ball, bezier, cone, ell, noise, rot, shift, srgb

OIL, BAND, TIP = '#2F7F86', '#C8602A', '#C9A06A'
VIOLET, BRONZE, BLACK, JOINT, HORN, EYE = '#4B3190', '#A0603C', '#2B2233', '#7B4A35', '#3A2620', '#DB6A1A'
WALK_MPS, RUN_MPS = 1.6, 4.0
GLOW_FINE, SHINE = 2, 3.0
STRANDS = {'hairs': 40, 'wide': (0.009, 0.020), 'spread': 0.90, 'blunt': 0.35}
COAT_ROUGH, FAR_EVERY = 0.85, 6


def legs():
    left = [Leg('1_L', (0.13, 0.20, 0.15), 44, (0.18, 0.33), (0.29, 0.13), 0.35, 0.0, 0.009),
            Leg('2_L', (0.16, 0.20, 0.00), 2, (0.21, 0.35), (0.33, 0.13), 0.39, 0.5, 0.009),
            Leg('3_L', (0.13, 0.20, -0.15), -40, (0.21, 0.33), (0.34, 0.13), 0.41, 0.0, 0.009)]
    return left + [a.mirrored(a.name[0] + '_R', a.phase + 0.5) for a in left]


def leg_shell(leg):
    """A runner's leg: a flat thigh, a thin shin set with spines, and a foot of beads that ends in two hooks."""
    s = Shell('leg' + leg.name, 0.0048, 420, soft=0.003, edge=0.002)
    f, t, z = leg.bones
    h, k, a, e = leg.hip, leg.knee, leg.ankle, leg.tip
    d = (k - h) / np.linalg.norm(k - h)
    n = np.cross(leg.out, V(0, 1, 0))
    s.add(cone(h, h + (k - h) * 0.45, 0.024, 0.031, flat=(n, 0.72)), BLACK, f, 0)
    s.add(cone(h + (k - h) * 0.45, k - d * 0.006, 0.031, 0.019, flat=(n, 0.72)), BLACK, f, 0.004)
    s.add(ball(k, 0.0185), JOINT, {f: 0.5, t: 0.5}, 0.003)
    s.add(cone(k, k + (a - k) * 0.35, 0.0150, 0.0165), BLACK, t, 0.003)
    s.add(cone(k + (a - k) * 0.35, a, 0.0165, 0.0135), BLACK, t, 0.003)
    for i, u in enumerate((0.35, 0.55, 0.75, 0.95)):
        q = k + (a - k) * u
        for sg in (1, -1):
            s.add(cone(q, q + n * sg * 0.022 + (a - k) * 0.12 + leg.out * 0.012, 0.0052, 0.0012), HORN, t, 0.001)
    P = [a + (e - a) * u for u in np.linspace(0.04, 0.96, 6)]
    for i in range(5):
        s.add(cone(P[i], P[i] * 0.2 + P[i + 1] * 0.8, 0.0082, 0.0104), BLACK, z, 0.0015)
    for sg in (1, -1):
        s.add(cone(P[-1], e + leg.out * 0.016 + n * sg * 0.010 - V(0, 0.003, 0), 0.0058, 0.0014), HORN, z, 0.002)
    return s


def make():
    L = legs()
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('body', 'root', (0, 0.24, 0)).joint('head', 'body', (0, 0.24, 0.20))
    r.joint('nip_L', 'body', (0.11, 0.16, 0.24), sym=True).joint('claw_L', 'nip_L', (0.185, 0.13, 0.37), sym=True)
    r.chain('feeler', 'head', [(0.070, 0.40, 0.30), (0.115, 0.52, 0.34), (0.165, 0.60, 0.27), (0.215, 0.61, 0.16)], spring=(0.22, 0.18, 2), sym=True)
    for leg in L:
        leg.joints(r, 'body')
    sh = [leg_shell(leg) for leg in L]

    # The wing cases: one long dome, split down the middle, ribbed from end to end and pitted between the ribs.
    C, R = V(0, 0.225, -0.115), V(0.218, 0.188, 0.312)

    def ribs(p):
        q = (p - C) / R
        x = np.arctan2(q[:, 0], np.maximum(q[:, 1], 0.02))
        run = smooth(1.0, 0.80, np.abs(q[:, 2]))
        w = np.abs(x) * 5.6
        pits = np.maximum(0, np.sin(p[:, 2] * 210 + 2 * np.floor(w))) ** 2 * np.exp(-((w - np.round(w)) / 0.16) ** 2)
        return run * (0.0030 * np.cos(w * 2 * np.pi) - 0.0028 * pits) - 0.0085 * np.exp(-(p[:, 0] / 0.0048) ** 2) * (q[:, 1] > 0) + 0.0012 * noise(p, 0.02, 3)
    d = Shell('cases', 0.0058, 2900, soft=0.004, edge=0.002)
    d.add(shift(ell(C, R, rot(-4)), ribs), VIOLET, 'body', 0)
    d.keep(Prim(lambda p: 0.196 + 0.05 * np.abs(p[:, 2] + 0.10) - p[:, 1], C, 0.6), 0.006)
    d.add(Prim(lambda p: np.maximum(np.abs(np.linalg.norm((p - C) / (R * [1.03, 1, 1.02]) * [1, 0, 1], axis=1) - 1) * 0.21 - 0.0105, np.abs(p[:, 1] - 0.204 - 0.05 * np.abs(p[:, 2] + 0.10)) - 0.0105), C, 0.42), BRONZE, 'body', 0.004)
    sheen = Prim(lambda p: 0.16 - np.abs((p[:, 0] / 0.22) ** 2 * 0.6 + (p[:, 2] + 0.30) / 0.42 * 0.5 + 0.10 * noise(p, 0.09, 6)) * 0.4, C, 0.5)
    d.paint(sheen, BRONZE, 0.10, 0.55)
    oil = Prim(lambda p: 0.05 * (np.abs(noise(p * [1, 1, 0.6], 0.16, 8)) - 0.32), C, 0.5)
    d.paint(oil, OIL, 0.03, 0.6)
    # Two bands across, notched as if torn.
    for z0, w0 in ((-0.005, 0.030), (-0.255, 0.024)):
        d.paint(Prim(lambda p, z0=z0, w0=w0: np.abs(p[:, 2] - z0 + 0.030 * np.cos(p[:, 0] * 62) - 0.05 * np.abs(p[:, 0])) - w0 - 0.012 * noise(p, 0.03, 9) + 0.5 * np.maximum(0, 0.030 - np.abs(p[:, 0])), C, 0.5), BAND, 0.006, 0.92)
    for i, a in enumerate(np.radians(np.linspace(62, 158, 7))):                                # spines round the rim, longer behind
        out, size = V(np.sin(a), 0, np.cos(a)), 0.030 + 0.007 * i
        q = C + out * R * [1.02, 0, 1.01] + V(0, -0.012 + 0.05 * abs(np.cos(a) * R[2]), 0)
        d.add(cone(q, q + out * size + V(0, 0.010, -0.012), 0.0115, 0.0016), HORN, 'body', 0.004, sym=True)

    def lit(p):
        """The seam, and a row of points in every furrow between the ribs."""
        q = (p - C) / R
        up = smooth(-0.05, 0.25, q[:, 1]) * smooth(1.02, 0.80, np.abs(q[:, 2]))
        seam = np.exp(-(p[:, 0] / 0.0050) ** 2)
        w = np.abs(np.arctan2(q[:, 0], np.maximum(q[:, 1], 0.02))) * 5.6
        n = np.floor(w)
        along = np.sin(p[:, 2] * 105 + 2 * n)
        dots = np.exp(-((w - n - 0.5) / 0.15) ** 2) * smooth(0.62, 0.95, along) * (0.45 + 0.9 * np.clip(noise(p, 0.07, 11) + 0.35, 0, 1))
        t = np.clip(up * np.maximum(seam, dots), 0, 1)
        return np.stack([np.interp(t, (0, 0.4, 1), (0, a, b)) for a, b in zip(srgb('#3B0E96'), srgb('#A866FF'))], 1)
    d.burn = lit
    sh.append(d)

    # The neck shield, with its rolled edge, and the small plate behind it.
    n = Shell('neck', 0.0052, 1700, soft=0.004, edge=0.002)
    N, NR = V(0, 0.232, 0.150), V(0.168, 0.105, 0.110)
    n.add(shift(ell(N, NR, rot(10)), lambda p: -0.006 * np.exp(-(p[:, 0] / 0.006) ** 2) * (p[:, 1] > 0.25) - 0.010 * np.exp(-((np.abs(p[:, 0]) - 0.075) / 0.022) ** 2 - ((p[:, 2] - 0.115) / 0.022) ** 2) + 0.0018 * noise(p, 0.016, 5)), VIOLET, 'body', 0)
    n.add(cone((0.150, 0.222, 0.225), (0.166, 0.214, 0.085), 0.0145, 0.0155), BRONZE, 'body', 0.006, sym=True)
    # The horn: up from the shield and forward, and two tines at its end; a short one on each shoulder.
    P = bezier([V(0, 0.300, 0.175), V(0, 0.400, 0.215), V(0, 0.500, 0.330), V(0, 0.560, 0.450)], 11)
    w = np.interp(np.linspace(0, 1, 12), (0, 0.15, 1), (0.034, 0.023, 0.0125))
    for i in range(11):
        n.add(cone(P[i], P[i + 1], w[i], w[i + 1], flat=((1, 0, 0), 0.8)), HORN if i > 2 else VIOLET, 'body', 0.008 if i < 3 else 0.003)
    n.add(cone(P[-1], P[-1] + V(0.052, 0.028, 0.072), 0.0120, 0.0018), HORN, 'body', 0.004, sym=True)
    n.add(cone(P[6], P[6] + V(0, 0.050, 0.004), 0.0120, 0.0020), HORN, 'body', 0.005)
    n.add(cone((0.100, 0.292, 0.170), (0.150, 0.372, 0.232), 0.0180, 0.0022), HORN, 'body', 0.008, sym=True)
    for c_ in (P[-1] + V(0.052, 0.028, 0.072), V(0.150, 0.372, 0.232), P[6] + V(0, 0.050, 0.004)):
        n.paint(ball(c_, 0.022), TIP, 0.022, 0.85, sym=True)
    n.paint(Prim(lambda p: 0.05 * (np.abs(noise(p, 0.12, 8)) - 0.30), N, 0.18), OIL, 0.03, 0.5)
    n.add(ell((0, 0.335, 0.045), (0.036, 0.020, 0.036), rot(6)), BLACK, 'body', 0.003)
    n.keep(Prim(lambda p: 0.176 - p[:, 1], N, 0.4), 0.006)
    sh.append(n)
    b = Shell('belly', 0.0085, 700, soft=0.01, edge=0.002)
    b.add(shift(ell((0, 0.190, -0.105), (0.188, 0.082, 0.285)), lambda p: 0.0045 * np.sin(p[:, 2] * 85)), BLACK, 'body', 0)
    b.add(ell((0, 0.188, 0.135), (0.135, 0.070, 0.115)), BLACK, 'body', 0.02)
    for leg in L:
        b.add(ball(leg.hip * [0.92, 0.96, 1], 0.036), BLACK, 'body', 0.010)
    sh.append(b)

    h = Shell('face', 0.0050, 1050, soft=0.004, edge=0.002)
    h.add(shift(ell((0, 0.232, 0.265), (0.098, 0.066, 0.090)), lambda p: 0.0016 * noise(p, 0.012, 6)), BLACK, 'head', 0)
    h.add(ell((0, 0.218, 0.335), (0.066, 0.036, 0.048)), BLACK, 'head', 0.014)
    h.add(cone((0.052, 0.272, 0.255), (0.045, 0.262, 0.335), 0.013, 0.008), BLACK, 'head', 0.010, sym=True)
    h.add(ell((0, 0.232, 0.372), (0.044, 0.010, 0.018)), BRONZE, 'head', 0.003)
    h.cut(ball((0.092, 0.252, 0.278), 0.036), 0.003, BLACK, sym=True)
    h.paint(ell((0, 0.290, 0.27), (0.05, 0.03, 0.09)), VIOLET, 0.03, 0.8)
    sh.append(h)
    y = Shell('eyes', 0.0036, 420, kind='glow')
    y.add(ell((0.090, 0.252, 0.278), (0.030, 0.034, 0.036)), EYE, 'head', 0, sym=True)
    y.paint(ball((0.112, 0.274, 0.302), 0.013), '#FFE59A', 0.012, sym=True)
    y.paint(ball((0.100, 0.226, 0.262), 0.030), '#4A1608', 0.018, sym=True)
    sh.append(y)

    f = Shell('feelers', 0.0040, 560, soft=0.002, edge=0.001, ao=0.5)
    for x in (1, -1):
        side = 'L' if x > 0 else 'R'
        P = [r.at(f'feeler{i}_{side}') for i in range(4)] + [V(0.245 * x, 0.580, 0.05)]
        P = bezier([V(0.050 * x, 0.268, 0.325), *P], 15)
        for i in range(15):
            b_ = 'head' if i < 3 else f'feeler{min((i - 3) // 3, 3)}_{side}'
            w = 0.0115 if i == 0 else 0.0088 - 0.0002 * i
            f.add(cone(P[i], P[i] * 0.15 + P[i + 1] * 0.85, w * 0.72, w), BLACK if i < 11 else JOINT, b_, 0.0014)
    sh.append(f)
    # The jaws: two sickles with a tooth on the inside, on the arms that carry them, and the pair of small feelers under them.
    m = Shell('jaws', 0.0042, 900, soft=0.002, edge=0.001)
    for x in (1, -1):
        side = 'L' if x > 0 else 'R'
        arm = bezier([V(p) * [x, 1, 1] for p in ((0.075, 0.190, 0.270), (0.115, 0.170, 0.320), (0.112, 0.160, 0.370))], 5)
        for i in range(5):
            m.add(cone(arm[i], arm[i + 1], 0.0215 - 0.001 * i, 0.0205 - 0.001 * i), BLACK, f'nip_{side}', 0.004)
        P = bezier([V(p) * [x, 1, 1] for p in ((0.112, 0.160, 0.370), (0.128, 0.156, 0.440), (0.092, 0.150, 0.505), (0.030, 0.146, 0.520))], 9)
        w = np.interp(np.linspace(0, 1, 10), (0, 0.3, 1), (0.0235, 0.0200, 0.0024))
        for i in range(9):
            m.add(cone(P[i], P[i + 1], w[i], w[i + 1], flat=((0, 1, 0), 0.72)), HORN, f'claw_{side}', 0.003)
        m.add(cone(P[4], P[4] + V(-0.040 * x, -0.002, 0.004), 0.0125, 0.0024), HORN, f'claw_{side}', 0.005)
        m.add(cone(P[6], P[6] + V(-0.020 * x, -0.002, -0.008), 0.0080, 0.0020), HORN, f'claw_{side}', 0.004)
        Q = bezier([V(p) * [x, 1, 1] for p in ((0.036, 0.180, 0.345), (0.052, 0.150, 0.395), (0.045, 0.110, 0.425), (0.050, 0.085, 0.415))], 6)
        for i in range(6):
            m.add(cone(Q[i], Q[i] * 0.15 + Q[i + 1] * 0.85, 0.0066, 0.0088), JOINT, 'head', 0.0015)
    sh.append(m)
    down = lambda p, w: np.stack([0.3 * np.sign(p[:, 0]), -1 + 0 * p[:, 0], -0.3 + 0 * p[:, 0]], 1)  # noqa: E731
    sh.append(Fur('fringe', b, 260, lambda p, w: 0.034 + 0 * p[:, 0], down, width=0.55, lift=30, droop=14, seed=2, tip=lambda c: np.clip(c * 1.8 + 0.04, 0, 1)))

    return Character('mob-skitterling', r, sh, [], lift=-0.6, size=0.5, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {VIOLET: 'chitin', BRONZE: 'chitin', BLACK: 'chitin', JOINT: 'chitin', HORN: 'chitin', OIL: 'chitin', BAND: 'chitin', TIP: 'chitin', '*': 'chitin'}
