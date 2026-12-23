"""The Skitterling: a carrion beetle as long as a forearm, violet-black and bronze like oil on water. Ribbed wing cases, a neck shield, feelers that
never stop, and jaws made for whatever has stopped moving."""
import numpy as np

from _crawler import Leg, crawl, gait, ground, leg_marks, mix, shell_points
from build import Character
from fur import Fur
from matter import smooth
from rig import Pose, Rig, bake, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, bezier, cone, ell, noise, rot, shift

VIOLET, BRONZE, BLACK, JOINT, HORN, EYE = '#5D3F9E', '#A0603C', '#2B2233', '#7B4A35', '#3A2620', '#F0A02C'
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.6, 1 / 3, 4.0, 0.2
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
    d = Shell('cases', 0.0062, 2100, soft=0.004, edge=0.002)
    d.add(shift(ell(C, R, rot(-4)), ribs), VIOLET, 'body', 0)
    d.keep(Prim(lambda p: 0.196 + 0.05 * np.abs(p[:, 2] + 0.10) - p[:, 1], C, 0.6), 0.006)
    d.add(Prim(lambda p: np.maximum(np.abs(np.linalg.norm((p - C) / (R * [1.03, 1, 1.02]) * [1, 0, 1], axis=1) - 1) * 0.21 - 0.0105, np.abs(p[:, 1] - 0.204 - 0.05 * np.abs(p[:, 2] + 0.10)) - 0.0105), C, 0.42), BRONZE, 'body', 0.004)
    sheen = Prim(lambda p: 0.16 - np.abs((p[:, 0] / 0.22) ** 2 * 0.6 + (p[:, 2] + 0.30) / 0.42 * 0.5 + 0.10 * noise(p, 0.09, 6)) * 0.4, C, 0.5)
    d.paint(sheen, BRONZE, 0.10, 0.55)
    sh.append(d)

    # The neck shield, with its rolled edge, and the small plate behind it.
    n = Shell('neck', 0.0056, 1000, soft=0.004, edge=0.002)
    N, NR = V(0, 0.232, 0.150), V(0.168, 0.105, 0.110)
    n.add(shift(ell(N, NR, rot(10)), lambda p: -0.006 * np.exp(-(p[:, 0] / 0.006) ** 2) * (p[:, 1] > 0.25) - 0.010 * np.exp(-((np.abs(p[:, 0]) - 0.075) / 0.022) ** 2 - ((p[:, 2] - 0.115) / 0.022) ** 2) + 0.0018 * noise(p, 0.016, 5)), VIOLET, 'body', 0)
    n.add(cone((0.150, 0.222, 0.225), (0.166, 0.214, 0.085), 0.0145, 0.0155), BRONZE, 'body', 0.006, sym=True)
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
    y.paint(ball((0.108, 0.272, 0.300), 0.020), '#FFE59A', 0.016, sym=True)
    y.paint(ball((0.098, 0.232, 0.262), 0.024), '#A8501A', 0.020, sym=True)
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

    # --- How it moves -------------------------------------------------------------------------------------------------
    def nips(p, lift=0.0, spread=0.0, snap=0.0):
        p.sym('nip', -lift, spread, 0)
        return p.sym('claw', 0, -snap, 0)

    def feel(p, t, amt=1.0, sweep=0.0):
        p.rot('feeler0_L', sweep + 7 * amt * wave(t, 2), 0, 9 * amt * wave(t, 1, 0.1))
        return p.rot('feeler0_R', sweep + 8 * amt * wave(t, 3, 0.3), 0, 7 * amt * wave(t, 2, 0.2))

    def low():
        return Pose(r).rot('body', -3).rot('head', 3, 0, -4)

    def idle(t):
        p = low()
        look = keys(t, (0, 0), (0.14, 0), (0.16, 1, ease_out), (0.36, 1), (0.38, -1, ease_out), (0.56, -1), (0.58, 0.25, ease_out), (0.84, 0.25), (0.86, 0, ease_out), (1, 0))
        hop = keys(t, (0.62, 0), (0.66, -0.4), (0.69, 1, ease_out), (0.73, 0, ease_in), (0.76, -0.35), (0.82, 0), (1, 0))
        p.move('body', x=0.01 * look, y=0.006 * wave(t, 6) + 0.05 * hop).rot('body', 1.5 * wave(t, 3) - 5 * max(hop, 0), 6 * look, 2 * wave(t, 2))
        p.rot('head', 2 * wave(t, 3, 0.2), 9 * look, 14 * look)
        nips(p, 6 * wave(t, 4), 8 * wave(t, 2, 0.2), 14 * max(0, wave(t, 6)))
        feel(p, t)
        tap = keys(t, (0.18, 0), (0.21, 1), (0.235, 0.1, ease_in), (0.26, 1, ease_out), (0.285, 0.1, ease_in), (0.31, 1, ease_out), (0.34, 0, ease_in), (1, 0))
        tips = {a.name: V(0, 0.045 * max(hop, 0), 0) for a in L}
        tips['1_L'] = tips['1_L'] + V(0, 0.09 * tap, 0.05 * tap)
        return crawl(L, p, tips)

    def scurry(mps, seconds, duty, lift, bob, lean, sweep):
        def fn(t):
            p = low()
            p.move('body', x=0.012 * wave(t, 1), y=bob * (1 + wave(t, 2, 0.1))).rot('body', lean + 2 * wave(t, 2, 0.3), 5 * wave(t, 1, 0.1), 5 * wave(t, 1))
            p.rot('head', -lean, -5 * wave(t, 1, 0.1), -5 * wave(t, 1, -0.1))
            nips(p, 14 + 6 * wave(t, 1), 6, 16 * max(0, wave(t, 1, 0.2)))
            feel(p, t, 0.0, sweep)
            return gait(L, p, t, mps, seconds, duty, lift)
        return fn

    def coil(p, e, q=0.0):
        p.move('body', y=-0.035 * e, z=-0.13 * e).rot('body', -15 * e + q, 0, 7 * e).rot('head', 7 * e, 0, 5 * e)
        p.rot('feeler0_L', -34 * e, 0, 0).rot('feeler0_R', -42 * e, 0, 0)
        return nips(p, 46 * e, 34 * e, -30 * e)

    CLAWING = {'1_L': V(0.05, 0.10, 0.02), '1_R': V(-0.05, 0.13, 0)}

    def windup(t):
        e = keys(t, (0, 0), (0.12, -0.15), (0.7, 1.05), (1, 1))
        p = coil(low(), e, 1.8 * np.sin(t * 24 * np.pi) * max(0, t - 0.5))
        lift = keys(t, (0.1, 0), (0.5, 1), (1, 1))
        return crawl(L, p, {n: v * lift for n, v in CLAWING.items()})

    def strike(t):
        w = keys(t, (0, 1), (0.18, 0, ease_in), (1, 0))
        e = keys(t, (0, 0), (0.18, 1, ease_in), (0.34, 0.92), (1, 0))
        air = keys(t, (0, 0), (0.10, 1, ease_out), (0.22, 0, ease_in), (1, 0))
        p = coil(low(), w)
        p.move('body', y=0.10 * air - 0.02 * e, z=0.26 * e).rot('body', 14 * e).rot('head', -8 * e).rot('feeler0_L', 30 * e).rot('feeler0_R', 24 * e)
        nips(p, 12 * e, -14 * e, 24 * e)
        back_ = np.clip((t - 0.40) / 0.5, 0, 1)
        tips = {}
        for i, a in enumerate(L):
            hop = 0.05 * np.sin(np.pi * np.clip(back_ * 1.6 - 0.6 * (i % 2), 0, 1))
            tips[a.name] = CLAWING.get(a.name, V(0, 0, 0)) * w + V(0, 0.05 * air + hop, 0.18 * e)
        return crawl(L, p, tips)

    def hit(t):
        e = keys(t, (0, 0), (0.2, 1, ease_out), (0.45, 0.6), (1, 0))
        hop = keys(t, (0, 0), (0.2, 1, ease_out), (0.5, 0, ease_in), (1, 0))
        p = low()
        p.move('body', y=0.06 * hop - 0.03 * e, z=-0.12 * e).rot('body', -20 * e, 16 * e, 14 * e).rot('head', -10 * e, 14 * e, 18 * e)
        p.rot('feeler0_L', 30 * e).rot('feeler0_R', 38 * e)
        nips(p, 40 * e, 30 * e, -20 * e)
        return crawl(L, p, {'1_L': (0.04 * e, 0.16 * e, 0), '1_R': (-0.04 * e, 0.10 * e, 0), '2_L': (0.03 * e, 0.08 * e, 0)})

    def death(t):
        # Knocked head over heels, it lands on its own dome, rocks like a bowl and folds up.
        roll = keys(t, (0, 0), (0.34, 1, lambda u: u), (1, 1))
        rock = np.sin((t - 0.34) * 24) * np.exp(-(t - 0.34) * 6.5) * (1 - t) if t > 0.34 else 0.0
        curl = keys(t, (0.30, 0), (0.50, 0.25), (0.85, 1), (1, 1))
        kick = np.sin(t * 60) * keys(t, (0.05, 0), (0.3, 1), (0.75, 0), (1, 0))
        flung, shut = Pose(r), Pose(r)
        for i, a in enumerate(L):
            a.fold(flung, -14 + 14 * kick * (-1) ** i, -26, -10)
            a.fold(shut, 62 + 6 * (i % 3), 0 + 8 * (i * 2 % 3), 62)
        flung.rot('head', -12).rot('feeler0_L', 108, 0, -14).rot('feeler0_R', 116, 0, 18)
        shut.rot('head', 16, 0, 12).rot('feeler0_L', 98, 0, -20).rot('feeler0_R', 106, 0, 26)
        nips(flung, 30, 30, -20)
        nips(shut, -20, -18, 12)
        stand = crawl(L, low())
        p = mix(mix(stand, flung, np.clip(t / 0.12, 0, 1)), shut, curl)
        p.rot('root', -8 * roll + 26 * rock, 0, 160 * roll + 30 * rock)
        p.move('root', x=0.10 * roll, y=0.42 * np.sin(np.pi * np.clip(t / 0.34, 0, 1)), z=-0.10 * roll)
        return ground(p, MARKS)

    DOME = shell_points((0, 0.225, -0.115), (0.218, 0.188, 0.312))
    MARKS = leg_marks(L, 0.036) + [('body', DOME[DOME[:, 1] > 0.2], 0.0), ('body', V((0, 0.41, -0.05), (0, 0.41, -0.20)), 0.01)]
    clips = [bake(r, 'idle', 3.0, idle, True), bake(r, 'walk', WALK_S, scurry(WALK_MPS, WALK_S, 0.55, 0.07, 0.008, 0, -10), True),
             bake(r, 'run', RUN_S, scurry(RUN_MPS, RUN_S, 0.45, 0.09, 0.016, 5, -26), True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.5, strike),
             bake(r, 'hit', 0.35, hit), bake(r, 'death', 1.0, death)]
    return Character('mob-skitterling', r, sh, clips, lift=-0.6, size=0.5, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {VIOLET: 'chitin', BRONZE: 'chitin', BLACK: 'chitin', JOINT: 'chitin', HORN: 'chitin', '*': 'chitin'}
