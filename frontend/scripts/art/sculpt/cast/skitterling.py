"""The Skitterling: a lamp-eyed pest under a violet dome. Six quick legs, a crest of soft spines, whipping antennae, nippers
it cannot keep still, and an underside it would rather you never saw."""
import numpy as np

from _crawler import Leg, crawl, gait, ground, leg_marks, mix, shell_points
from build import Character
from rig import Pose, Rig, bake, ease_in, ease_out, keys, wave
from sdf import Shell, V, ball, bezier, both, cone, curve, ell, plane, rot, torus

VIOLET, LILAC, DUSK, CREAM, MAUVE, TIP = '#7363C6', '#C3B4F6', '#54499C', '#F3DDB8', '#A593DA', '#F3E4C8'
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.6, 1 / 3, 4.0, 0.2


def legs():
    left = [Leg('1_L', (0.13, 0.20, 0.15), 44, (0.18, 0.33), (0.29, 0.13), 0.35, 0.0, 0.009),
            Leg('2_L', (0.16, 0.20, 0.00), 2, (0.21, 0.35), (0.33, 0.13), 0.39, 0.5, 0.009),
            Leg('3_L', (0.13, 0.20, -0.15), -40, (0.21, 0.33), (0.34, 0.13), 0.41, 0.0, 0.009)]
    return left + [a.mirrored(a.name[0] + '_R', a.phase + 0.5) for a in left]


def leg_shell(leg):
    s = Shell('leg' + leg.name, 0.0065, 140, soft=0.010, edge=0.002)
    f, t, z = leg.bones
    h, k, a, e = leg.hip, leg.knee, leg.ankle, leg.tip
    s.add(cone(h, k, 0.030, 0.036), MAUVE, f, 0)
    s.add(cone(k, a, 0.041, 0.024), MAUVE, t, 0.008)
    s.add(cone(a, e, 0.027, 0.008), TIP, z, 0.004)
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

    # The dome: a bowl of shell with a turned rim, open below where the soft part shows.
    d = Shell('dome', 0.011, 560, soft=0.04)
    d.add(ell((0, 0.235, -0.09), (0.275, 0.265, 0.335), rot(-6)), VIOLET, 'body', 0)
    d.keep(plane((0, 0.215, 0), (0, -1, 0.10)), 0.02)
    rim = torus((0, 0.222, -0.09), 0.276, 0.030, (0, 1, -0.10), squash=1.22)
    rim.radius *= 1.3   # torus() leaves its squash out of its bounds
    d.add(rim, LILAC, 'body', 0.006)
    d.cut(ell((0, 0.20, 0.27), (0.21, 0.17, 0.16)), 0.02)                                        # the brow it glowers under
    d.cut(curve([(0.30, 0.24, -0.06), (0.17, 0.46, -0.03), (0, 0.52, 0.0), (-0.17, 0.46, -0.03), (-0.30, 0.24, -0.06)], [0.013] * 2, 10), 0.010)
    d.cut(curve([(0.29, 0.24, -0.20), (0.16, 0.42, -0.20), (0, 0.48, -0.19), (-0.16, 0.42, -0.20), (-0.29, 0.24, -0.20)], [0.013] * 2, 10), 0.010)
    sh.append(d)
    c = Shell('crest', 0.008, 200, soft=0.03, ao=0.6)
    for y, z, q, k in ((0.480, 0.075, 0.040, 0.105), (0.495, -0.105, 0.046, 0.125), (0.410, -0.275, 0.036, 0.095)):
        c.add(curve([(0, y - 0.03, z + 0.02), (0.004, y + k * 0.45, z - 0.015), (0, y + k * 0.8, z - k * 0.8)], [q, q * 0.75, 0.006], 5, flat=((1, 0, 0), 0.7)), LILAC, 'body', 0)
    sh.append(c)
    b = Shell('belly', 0.012, 200, soft=0.04)
    b.add(ell((0, 0.185, -0.07), (0.205, 0.095, 0.275)), CREAM, 'body', 0)
    b.paint(torus((0, 0.10, -0.07), 0.10, 0.012, squash=1.5), '#D9B08A', 0.02)
    sh.append(b)

    h = Shell('face', 0.0085, 340, soft=0.03)
    h.add(ell((0, 0.255, 0.215), (0.165, 0.125, 0.125)), CREAM, 'head', 0)
    h.cut(ell((0.012, 0.168, 0.325), (0.082, 0.022, 0.06), rot(0, 0, 8)), 0.008, '#5A3350')
    sh.append(h)
    # Heavy lids, low on the inside: the whole of its temper.
    w = Shell('lids', 0.0065, 260, soft=0.03, ao=0.6)
    for at, q, x in (((0.082, 0.300, 0.295), 0.088, 1), ((-0.080, 0.292, 0.300), 0.070, -1)):
        w.add(both(ball(at, q + 0.016), plane(V(at) + V(0, 0.030, 0), (0.50 * x, -1, -0.25))), VIOLET, 'head', 0)
        w.add(ball(V(at) + V(0, 0.02, -0.03), q * 0.9), VIOLET, 'head', 0)
    sh.append(w)
    k = Shell('teeth', 0.0045, 80, kind='face', ao=0.4, light=0.3)
    for x, y, q in ((-0.040, 0.172, 1.0), (0.002, 0.176, 0.75), (0.050, 0.184, 1.15)):
        k.add(cone((x, y + 0.008, 0.318 - abs(x) * 0.5), (x + 0.004, y - 0.030 * q, 0.330 - abs(x) * 0.5), 0.014, 0.003), '#FFF6E0', 'head', 0)
    sh.append(k)
    y = Shell('eyes', 0.0075, 280, kind='glow')
    y.add(ball((0.082, 0.300, 0.295), 0.088), '#FFD23E', 'head', 0)
    y.add(ball((-0.080, 0.292, 0.300), 0.070), '#FFD23E', 'head', 0)
    y.paint(ball((0.07, 0.35, 0.39), 0.05), '#FFF6B8', 0.05).paint(ball((-0.085, 0.33, 0.37), 0.04), '#FFF6B8', 0.05)
    sh.append(y)
    u = Shell('pupils', 0.005, 90, kind='face', ao=0, light=0)
    u.add(ell((0.062, 0.272, 0.376), (0.019, 0.040, 0.014), rot(14, -10, -10)), '#3A2A4A', 'head', 0)
    u.add(ell((-0.060, 0.268, 0.364), (0.015, 0.032, 0.013), rot(14, 12, 10)), '#3A2A4A', 'head', 0)
    sh.append(u)

    f = Shell('feelers', 0.0055, 280, soft=0.03, ao=0.5)
    for x in (1, -1):
        P = [r.at(f'feeler{i}_{"L" if x > 0 else "R"}') for i in range(4)] + [V(0.235 * x, 0.585, 0.06)]
        P, wide = bezier(P, 12), np.linspace(0.017, 0.008, 13)
        for i in range(12):
            f.add(cone(P[i], P[i + 1], wide[i], wide[i + 1]), LILAC, f'feeler{i // 3}_{"L" if x > 0 else "R"}', 0.004)
        f.add(ball(P[-1], 0.024), TIP, f'feeler3_{"L" if x > 0 else "R"}', 0.006)
    sh.append(f)
    n = Shell('nippers', 0.0065, 360, soft=0.014, edge=0.003)
    n.add(curve([(0.11, 0.16, 0.24), (0.19, 0.165, 0.30), (0.187, 0.13, 0.37)], [0.026, 0.030, 0.026], 5), MAUVE, 'nip_L', 0, sym=True)
    n.add(ell((0.180, 0.125, 0.405), (0.040, 0.036, 0.048)), MAUVE, 'claw_L', 0.01, sym=True)
    n.add(curve([(0.205, 0.128, 0.43), (0.205, 0.128, 0.485), (0.160, 0.125, 0.525)], [0.024, 0.020, 0.005], 5), TIP, 'claw_L', 0.004, sym=True)
    n.add(curve([(0.155, 0.122, 0.43), (0.136, 0.122, 0.465), (0.145, 0.122, 0.505)], [0.018, 0.015, 0.004], 5), TIP, 'claw_L', 0.004, sym=True)
    sh.append(n)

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

    DOME = shell_points((0, 0.235, -0.09), (0.275, 0.265, 0.335))
    MARKS = leg_marks(L, 0.036) + [('body', DOME[DOME[:, 1] > 0.2], 0.0), ('body', V((0, 0.56, -0.01), (0, 0.595, -0.205)), 0.01)]
    clips = [bake(r, 'idle', 3.0, idle, True), bake(r, 'walk', WALK_S, scurry(WALK_MPS, WALK_S, 0.55, 0.07, 0.008, 0, -10), True),
             bake(r, 'run', RUN_S, scurry(RUN_MPS, RUN_S, 0.45, 0.09, 0.016, 5, -26), True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.5, strike),
             bake(r, 'hit', 0.35, hit), bake(r, 'death', 1.0, death)]
    return Character('mob-skitterling', r, sh, clips, lift=-0.6, size=0.5, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {VIOLET: 'chitin', LILAC: 'chitin', DUSK: 'chitin', CREAM: 'bone', MAUVE: 'chitin', TIP: 'bone', '*': 'chitin'}
