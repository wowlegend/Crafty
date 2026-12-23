"""The Frontier Spider: eight plated legs with knees over its back, a great round abdomen branded with a pale crescent and
stripes, and a small low head that is all eyes and fangs."""
import numpy as np

from _crawler import Leg, crawl, gait, ground, leg_marks, mix, shell_points, unit
from build import Character
from rig import Pose, Rig, bake, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, both, cone, curve, ell, hollow, rot

SLATE, PALE, SHIN, DEEP, OCHRE, BONE, MARK = '#54628C', '#7387B4', '#98A8CC', '#3C4870', '#C8954A', '#EBDCB4', '#F6CF86'
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.4, 0.6, 3.2, 0.4
BELLY, BELLY_R = V(0, 0.71, -0.50), V(0.43, 0.385, 0.45)
TILT = rot(14)   # its crown leans forward, so the brand shows over the head


def legs():
    left = [Leg('1_L', (0.14, 0.52, 0.30), 52, (0.46, 1.10), (0.78, 0.31), 1.00, 0.00),
            Leg('2_L', (0.19, 0.52, 0.17), 18, (0.52, 1.17), (0.84, 0.32), 1.03, 0.56),
            Leg('3_L', (0.19, 0.52, 0.04), -16, (0.50, 1.10), (0.82, 0.30), 1.00, 0.12),
            Leg('4_L', (0.15, 0.52, -0.05), -40, (0.60, 1.20), (1.00, 0.35), 1.22, 0.68)]
    return left + [a.mirrored(a.name[0] + '_R', a.phase + 0.5) for a in left]


def leg_shells(leg, w, thorn):
    """Slate plates that each flare over the one below, ochre in the gaps, a bone thorn at the knee and a bone spike to stand on."""
    f, t, z = leg.bones
    h, k, a, e = leg.hip, leg.knee, leg.ankle, leg.tip
    n = np.cross(leg.out, V(0, 1, 0))
    on = lambda p, q, u, d=0.0: p + (q - p) * u + unit(np.cross(n, q - p)) * d  # noqa: E731
    plate = Shell('plates' + leg.name, 0.0105, 280, soft=0.012, light=1.4)
    plate.add(curve([on(h, k, 0.08), on(h, k, 0.45, 0.022), on(h, k, 0.80, 0.020), on(h, k, 0.95, 0.012)], [0.050 * w, 0.070 * w, 0.088 * w, 0.084 * w], 7), SLATE, f, 0)
    plate.cut(ball(on(h, k, 1.02, -0.01), 0.074 * w), 0.006, DEEP)
    plate.add(curve([on(k, a, 0.06, 0.020), on(k, a, 0.24, 0.044), on(k, a, 0.52, 0.036)], [0.066 * w, 0.088 * w, 0.064 * w], 6), SLATE, t, 0)
    plate.add(curve([on(k, a, 0.45, 0.034), on(k, a, 0.72, 0.026), on(k, a, 0.95)], [0.044 * w, 0.054 * w, 0.044 * w], 5), SHIN, t, 0)
    plate.paint(cone(on(h, k, 0.3, 0.12), on(h, k, 0.95, 0.12), 0.07), PALE, 0.05, 0.75)
    plate.paint(cone(on(k, a, 0.05, 0.12), on(k, a, 0.42, 0.10), 0.07), PALE, 0.05, 0.75)
    joint = Shell('joints' + leg.name, 0.010, 80, soft=0.02, ao=0.6)
    joint.add(ball(k, 0.070 * w), OCHRE, {f: 0.5, t: 0.5}, 0)
    joint.add(ball(a, 0.046 * w), OCHRE, {t: 0.5, z: 0.5}, 0)
    joint.add(ball(on(h, k, 0.03), 0.066), OCHRE, f, 0)
    spike = Shell('spikes' + leg.name, 0.0085, 84, soft=0.01, ao=0.7)
    spike.add(curve([on(a, e, 0.10, 0.004), on(a, e, 0.42, 0.016), e], [0.040 * w, 0.040 * w, 0.010], 5), BONE, z, 0)
    spike.add(curve([on(k, a, 0.10, 0.07), on(k, a, 0.08 - 0.10 * thorn, 0.115), on(k, a, 0.07 - 0.22 * thorn, 0.125)], [0.036 * w, 0.029 * w, 0.005], 4), BONE, t, 0)
    return [plate, joint, spike]


def brand(p):
    """The abdomen's marking, a flat drawing wrapped over its dome: x across, y from the crown back toward the tail."""
    d = ((p - BELLY) @ TILT) / BELLY_R
    d = d / np.linalg.norm(d, axis=1, keepdims=True)
    q = np.stack([np.abs(np.arcsin(np.clip(d[:, 0], -1, 1))), np.arctan2(-d[:, 2], d[:, 1])], 1) * 0.40

    def stroke(a, b, ra, rb):
        a, b = V(a), V(b)
        u = np.clip((q - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(q - a - u[:, None] * (b - a), axis=1) - (ra + (rb - ra) * u)
    disc = lambda y, r: np.linalg.norm(q - [0, y], axis=1) - r  # noqa: E731
    moon = np.maximum(disc(-0.24, 0.200), -disc(-0.165, 0.158))
    gem = (q[:, 0] / 0.060 + np.abs(q[:, 1] + 0.055) / 0.090 - 1) * 0.045
    return np.minimum.reduce([moon, gem, stroke((0, 0.16), (0.50, -0.02), 0.050, 0.014), stroke((0, 0.34), (0.43, 0.20), 0.043, 0.012),
                              stroke((0, 0.51), (0.31, 0.41), 0.036, 0.010)])


def make():
    L = legs()
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('body', 'root', (0, 0.52, 0.10)).joint('abdomen', 'body', (0, 0.60, -0.12)).joint('head', 'body', (0, 0.50, 0.36))
    r.joint('fang_L', 'head', (0.080, 0.44, 0.56), sym=True).joint('palp_L', 'head', (0.17, 0.43, 0.48), sym=True)
    for leg in L:
        leg.joints(r, 'body')
    sh = [s for leg, w, thorn in zip(L, (1.14, 1.0, 0.95, 1.10) * 2, (1.1, 0.6, 0.35, 0.8, 0.9, 0.7, 0.3, 1.0)) for s in leg_shells(leg, w, thorn)]

    a = Shell('abdomen', 0.016, 600, soft=0.05)
    a.add(ell(BELLY, BELLY_R, TILT), SLATE, 'abdomen', 0)
    a.add(cone((0, 0.58, -0.82), (0, 0.52, -0.98), 0.15, 0.055), DEEP, 'abdomen', 0.10)
    a.add(cone((0, 0.60, -0.02), (0, 0.62, -0.20), 0.10, 0.16), DEEP, {'abdomen': 0.6, 'body': 0.4}, 0.05)
    a.paint(ell((0, 0.38, -0.46), (0.46, 0.20, 0.55)), PALE, 0.12, 0.8)
    sh.append(a)
    m = Shell('brand', 0.010, 700, kind='face', ao=0.5, light=0.4)
    m.add(both(hollow(ell(BELLY, BELLY_R + 0.012, TILT), 0.024), Prim(brand, BELLY, 0.45)), MARK, 'abdomen', 0)
    sh.append(m)

    # The shield the legs come out from under.
    c = Shell('shield', 0.012, 400, soft=0.05)
    c.add(ell((0, 0.545, 0.13), (0.215, 0.125, 0.265)), SLATE, 'body', 0)
    c.add(ell((0, 0.44, 0.12), (0.17, 0.08, 0.24)), OCHRE, 'body', 0.03)
    c.add(cone((0, 0.625, 0.22), (0, 0.70, -0.06), 0.045, 0.065), PALE, 'body', 0.09)
    sh.append(c)

    h = Shell('head', 0.010, 800, soft=0.03)
    h.add(ell((0, 0.520, 0.470), (0.210, 0.155, 0.175)), SLATE, 'head', 0)
    h.add(cone((0.035, 0.600, 0.640), (0.200, 0.722, 0.500), 0.042, 0.011), PALE, 'head', 0.03, sym=True)       # the glare
    h.cut(ell((0.084, 0.522, 0.650), (0.072, 0.064, 0.07)), 0.014, '#3E4860', sym=True)
    h.add(cone((0.078, 0.425, 0.585), (0.092, 0.315, 0.690), 0.074, 0.066), PALE, 'fang_L', 0.02, sym=True)     # chelicerae
    sh.append(h)
    f = Shell('fangs', 0.008, 250, soft=0.02)
    f.add(curve([(0.094, 0.320, 0.695), (0.108, 0.195, 0.745), (0.045, 0.085, 0.700)], [0.054, 0.047, 0.007], 7), BONE, 'fang_L', 0, sym=True)
    sh.append(f)
    q = Shell('palps', 0.009, 270, soft=0.03)
    q.add(curve([(0.17, 0.43, 0.48), (0.265, 0.525, 0.60), (0.290, 0.46, 0.70)], [0.034, 0.042, 0.034], 6), SLATE, 'palp_L', 0, sym=True)
    q.add(curve([(0.290, 0.465, 0.695), (0.285, 0.38, 0.755), (0.262, 0.315, 0.765)], [0.032, 0.036, 0.012], 5), SHIN, 'palp_L', 0, sym=True)
    sh.append(q)
    y = Shell('eyes', 0.007, 340, kind='glow')
    for at, rr in (((0.084, 0.522, 0.622), 0.060), ((0.168, 0.530, 0.575), 0.027), ((0.158, 0.600, 0.585), 0.022)):
        y.add(ball(at, rr), '#FF6A3D', 'head', 0, sym=True)
        y.paint(ball(V(at) + V(-0.1, 0.25, 1) * rr, rr * 0.75), '#FFE0A0', rr * 0.9, sym=True)
    sh.append(y)

    # --- How it moves -------------------------------------------------------------------------------------------------
    def fangs(p, gape, palps=0.0):
        p.sym('fang', -gape * 0.5, 0, gape)
        return p.sym('palp', -palps, palps * 0.6, 0)

    def poised():
        p = Pose(r)
        p.rot('body', -3, 2, 0).rot('abdomen', -4, 0, 0).rot('head', 6, 0, 0)
        return p

    def idle(t):
        p = poised()
        b = wave(t, 2)
        jerk = keys(t, (0, 0), (0.20, 0), (0.225, 1, ease_out), (0.44, 1), (0.465, -0.7, ease_out), (0.80, -0.7), (0.83, 0, ease_out), (1, 0))
        p.move('body', x=0.012 * wave(t, 1), y=0.012 * b, z=0.012 * wave(t, 1, 0.2)).rot('body', 0.8 * b, 2.5 * jerk, 1.2 * wave(t, 1))
        p.rot('abdomen', 2.2 * wave(t, 2, -0.15), 3 * wave(t, 1, 0.1), 0).rot('head', 2 * b, 11 * jerk, 5 * jerk)
        fangs(p, 7 + 7 * wave(t, 5) * (0.5 + 0.5 * wave(t, 1)), 8 * wave(t, 4, 0.1))
        p.rot('palp_L', -10 * max(0, wave(t, 6)))
        # One front leg feels ahead and taps twice; a middle one shifts its foothold.
        up = keys(t, (0.08, 0), (0.16, 1), (0.22, 0.75), (0.245, 0.15, ease_in), (0.29, 0.8, ease_out), (0.315, 0.15, ease_in), (0.36, 0.7, ease_out), (0.44, 0, ease_in), (1, 0))
        out = keys(t, (0.08, 0), (0.18, 1), (0.36, 1), (0.44, 0), (1, 0))
        two = keys(t, (0.56, 0), (0.60, 1, ease_out), (0.64, 0, ease_in), (0.66, 0), (0.70, 0.7, ease_out), (0.74, 0, ease_in), (1, 0))
        return crawl(L, p, {'1_R': (-0.02 * out, 0.30 * up, 0.12 * out), '3_L': (0.05 * two, 0.14 * two, 0.03 * two)})

    def scurry(mps, seconds, duty, lift, bob, lean, crouch):
        def fn(t):
            p = poised()
            p.move('body', x=0.022 * wave(t, 1), y=-crouch + bob * wave(t, 2, 0.1)).rot('body', lean + 2 * wave(t, 2, 0.3), 3.5 * wave(t, 1, 0.1), 2.5 * wave(t, 1))
            p.rot('abdomen', 3 * wave(t, 2, -0.1), -6 * wave(t, 1, 0.05), 3 * wave(t, 1, -0.2)).rot('head', -lean - 2 * wave(t, 2, 0.2), -4 * wave(t, 1, 0.1))
            fangs(p, 10 + 5 * wave(t, 2), 8 * wave(t, 2, 0.2))
            return gait(L, p, t, mps, seconds, duty, lift)
        return fn

    HIGH = {'1_L': V(1.22, 1.92, 0.74), '1_R': V(-1.06, 2.10, 0.60), '2_L': V(1.52, 1.12, 0.60), '2_R': V(-1.54, 0.92, 0.66)}
    REST = {leg.name: leg.tip for leg in L}

    MARKS = leg_marks(L, 0.085) + [('abdomen', shell_points(BELLY, BELLY_R, TILT), 0.0), ('head', V((0.20, 0.722, 0.50), (-0.20, 0.722, 0.50)), 0.024)]

    def rear(p, e, tremble=0.0):
        """The threat: nose up, abdomen down, the front four legs thrown high and wide."""
        p.move('body', y=0.09 * e, z=-0.16 * e).rot('body', -31 * e).rot('abdomen', 9 * e).rot('head', 16 * e)
        fangs(p, 10 * (1 - e) + 34 * e, -26 * e)
        return ({n: (HIGH[n] - REST[n]) * e + V(0, tremble * (1 if n[2] == 'L' else -1), 0) for n in HIGH},
                {n: (0.5, -0.86 + 1.7 * e) for n in ('1_L', '1_R')} | {n: (0.5 + 0.4 * e, -0.86 + 0.75 * e) for n in ('2_L', '2_R')} if e > 0 else {})

    def windup(t):
        e = keys(t, (0, 0), (0.10, -0.12), (0.62, 1.04), (1, 1))
        p = poised()
        tips, toes = rear(p, max(e, 0), 0.02 * np.sin(t * 22 * np.pi) * max(0, t - 0.6))
        p.move('body', y=0.5 * min(e, 0))
        return crawl(L, p, tips, toes)

    def strike(t):
        w = keys(t, (0, 1), (0.18, 0, ease_in), (1, 0))
        e = keys(t, (0, 0), (0.18, 1, ease_in), (0.36, 0.94), (1, 0))
        bite = keys(t, (0, 0), (0.12, 0), (0.20, 1, ease_in), (0.45, 0.8), (1, 0))
        p = poised()
        tips, toes = rear(p, w)
        p.move('body', y=-0.03 * e, z=0.42 * e).rot('body', 9 * e).rot('head', -9 * e).rot('abdomen', -12 * e)
        p.sym('fang', 16 * bite, 0, -14 * bite)
        for n, d in (('1_L', (0.10, 0, 0.30)), ('1_R', (-0.12, 0, 0.26)), ('2_L', (0.06, 0, 0.22)), ('2_R', (-0.06, 0, 0.20))):
            hop = 0.10 * np.sin(np.pi * np.clip((t - 0.5) / 0.4, 0, 1))
            tips[n] = tips[n] + V(d) * e + V(0, hop, 0)
        return crawl(L, p, tips, toes)

    def hit(t):
        e = keys(t, (0, 0), (0.20, 1, ease_out), (0.42, 0.65), (1, 0))
        p = poised()
        p.move('body', x=-0.05 * e, y=-0.15 * e, z=-0.20 * e).rot('body', -13 * e, 12 * e, 8 * e).rot('abdomen', 12 * e, -10 * e).rot('head', -14 * e, 18 * e, 14 * e)
        fangs(p, 30 * e, -20 * e)
        return crawl(L, p, {'1_L': (0.05 * e, 0.42 * e, -0.10 * e), '1_R': (-0.10 * e, 0.24 * e, -0.05 * e), '2_L': (0.05 * e, 0.16 * e, 0)})

    def death(t):
        # It rears from the blow, topples over its own abdomen and closes like a fist; two legs never quite shut.
        up = keys(t, (0, 0), (0.14, 1, ease_out), (0.30, 0.6), (0.50, 0))
        roll = keys(t, (0.10, 0), (0.46, 1, ease_in), (0.56, 0.93), (0.68, 1), (1, 1))
        curl = keys(t, (0.12, 0), (0.44, 0.55), (0.62, 0.50), (0.84, 1.06), (0.94, 1), (1, 1))
        a_ = poised()
        tips, toes = rear(a_, up * 0.6)
        crawl(L, a_, tips, toes)
        dead = Pose(r)
        dead.rot('abdomen', 14, 0, 0).rot('head', 26, 12, 0)
        fangs(dead, 4, 10)
        for i, leg in enumerate(L):
            loose = 1 if leg.name in ('2_L', '4_R') else 0
            leg.fold(dead, 62 + 6 * (i % 3) - 6 * loose, 22 + 8 * (i * 5 % 4) - 34 * loose, 62 - 20 * loose)
        under = keys(t, (0.04, 0), (0.24, 0.9), (0.44, 0.9), (0.84, 1), (1, 1))   # the side it falls on folds first
        p = mix(a_, dead, lambda n: max(curl, under) if n.endswith('_R') and n[:4] in ('femu', 'tibi', 'tars') else curl)
        p.rot('root', -8 * roll, 0, 160 * roll).move('root', x=0.35 * roll, y=0.12 * np.sin(np.pi * np.clip(t / 0.44, 0, 1)))
        return ground(p, MARKS)

    clips = [bake(r, 'idle', 3.0, idle, True), bake(r, 'walk', WALK_S, scurry(WALK_MPS, WALK_S, 0.62, 0.17, 0.014, 0, 0.03), True),
             bake(r, 'run', RUN_S, scurry(RUN_MPS, RUN_S, 0.5, 0.20, 0.022, 3, 0.07), True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.5, strike),
             bake(r, 'hit', 0.35, hit), bake(r, 'death', 1.0, death)]
    return Character('mob-spider', r, sh, clips, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {SLATE: 'chitin', PALE: 'chitin', SHIN: 'chitin', DEEP: 'chitin', OCHRE: 'fur', BONE: 'bone', MARK: 'chitin', '*': 'chitin'}
