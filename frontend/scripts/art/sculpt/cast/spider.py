"""The Frontier Spider: a hunting spider the size of a pony. Umber velvet, a paler ring at every joint, a cream blaze down a great soft
abdomen, and a low head that is all black eyes and fangs."""
import numpy as np

from _crawler import Leg, crawl, gait, ground, leg_marks, mix, shell_points, unit
from build import Character
from fur import Fur
from matter import smooth
from rig import Pose, Rig, bake, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, bezier, cone, ell, noise, rot, shift

UMBER, DARK, RING, PALE, SHIELD, FANG, EYE = '#5B4334', '#33261F', '#C08A4C', '#E4CDA2', '#6E523C', '#1D1513', '#120D10'
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.4, 0.6, 3.2, 0.4
BELLY, BELLY_R = V(0, 0.71, -0.50), V(0.40, 0.355, 0.47)
TILT = rot(10)
STRANDS = {'hairs': 40, 'wide': (0.009, 0.020), 'spread': 0.90, 'blunt': 0.35}
COAT_ROUGH, DEPTH, FAR_EVERY = 0.88, 0.35, 6
EYES = (((0.052, 0.560, 0.565), 0.040), ((0.122, 0.590, 0.505), 0.027), ((0.030, 0.500, 0.590), 0.0165), ((0.090, 0.505, 0.570), 0.0165))


def legs():
    left = [Leg('1_L', (0.14, 0.52, 0.30), 52, (0.46, 1.10), (0.78, 0.31), 1.00, 0.00),
            Leg('2_L', (0.19, 0.52, 0.17), 18, (0.52, 1.17), (0.84, 0.32), 1.03, 0.56),
            Leg('3_L', (0.19, 0.52, 0.04), -16, (0.50, 1.10), (0.82, 0.30), 1.00, 0.12),
            Leg('4_L', (0.15, 0.52, -0.05), -40, (0.60, 1.20), (1.00, 0.35), 1.22, 0.68)]
    return left + [a.mirrored(a.name[0] + '_R', a.phase + 0.5) for a in left]


def leg_shell(leg, w):
    """One leg, as a spider's is made: a stout thigh, a knee of its own, a shin, and a long foot that ends in two claws."""
    f, t, z = leg.bones
    h, k, a, e = leg.hip, leg.knee, leg.ankle, leg.tip
    n = np.cross(leg.out, V(0, 1, 0))
    on = lambda p, q, u, d=0.0: p + (q - p) * u + unit(np.cross(n, q - p)) * d  # noqa: E731
    s = Shell('leg' + leg.name, 0.0100, 620, soft=0.012, edge=0.003)

    def run(P, radii, bone, k_=0.006):
        P = bezier([V(p) for p in P], 7)
        r = np.interp(np.linspace(0, 1, 8), np.linspace(0, 1, len(radii)), radii)
        for i in range(7):
            s.add(cone(P[i], P[i + 1], r[i] * w, r[i + 1] * w), UMBER, bone, k_)
    run([h, on(h, k, 0.3, 0.018), on(h, k, 0.65, 0.022), on(h, k, 0.94, 0.004)], [0.046, 0.066, 0.064, 0.044], f)
    s.add(ball(on(h, k, 0.985, 0.004), 0.050 * w), UMBER, {f: 0.5, t: 0.5}, 0.010)
    run([on(k, a, 0.05, 0.010), on(k, a, 0.30, 0.022), on(k, a, 0.62, 0.016), on(k, a, 0.95)], [0.046, 0.056, 0.046, 0.032], t)
    s.add(ball(a, 0.034 * w), UMBER, {t: 0.5, z: 0.5}, 0.008)
    run([on(a, e, 0.05), on(a, e, 0.35, 0.012), on(a, e, 0.70, 0.008), on(a, e, 0.97)], [0.030, 0.034, 0.024, 0.017], z)
    for sg in (1, -1):
        s.add(cone(e + n * sg * 0.008 * w + V(0, 0.012, 0), e + n * sg * 0.016 * w + leg.out * 0.034 - V(0, 0.006, 0), 0.0100 * w, 0.0030), FANG, z, 0.003)
    for c, r in ((on(h, k, 0.99), 0.060), (on(k, a, 0.30, 0.02), 0.030), (a, 0.050), (on(a, e, 0.55), 0.030)):
        s.paint(ball(c, r * w), RING, 0.030, 0.85)
    s.paint(ball(on(a, e, 1.0), 0.10 * w), DARK, 0.06, 0.8)
    s.paint(Prim(lambda p: 0.012 - 0.05 * np.maximum(0, noise(p * [1, 0.55, 1], 0.075, 31)), (h + a) / 2, 1.2), DARK, 0.012, 0.55)
    # Spines, in pairs down the shin and the foot, each leaning the way the leg goes.
    for p, q, bone, us, long in ((k, a, t, (0.18, 0.36, 0.54, 0.72, 0.90), 0.105), (a, e, z, (0.20, 0.42, 0.64), 0.075), (h, k, f, (0.55, 0.78), 0.070)):
        d = unit(q - p)
        for i, u in enumerate(us):
            for sg in (1, -1):
                at, way = on(p, q, u + 0.05 * sg, 0.004), unit(d * 0.9 + n * sg * 0.55 - np.cross(n, d) * (0.5 if i % 2 else -0.35))
                s.add(cone(at + way * 0.022, at + way * long * w, 0.0085, 0.0020), FANG, bone, 0.004)
    s.paint(ball(h, 0.13), DARK, 0.09, 0.6)
    s.way = leg.out * 0.5 - V(0, 1, 0)
    return s


def blaze(p):
    """How cream the abdomen is at p, 0 to 1: a spear down the middle of its back and four pairs of bars behind that."""
    d = ((p - BELLY) @ TILT) / BELLY_R
    x, up, z = np.abs(d[:, 0]) + 0.05 * noise(p, 0.05, 3), d[:, 1], -d[:, 2]
    spear = 0.13 + 0.10 * np.clip(0.2 - z, 0, 1) - 0.12 * np.clip(z - 0.1, 0, 1)
    u = (z + 0.55 * x - 0.05) / 0.245
    bars = np.abs(u - np.round(u)) - (0.23 - 0.20 * x) + 3 * np.maximum(0, x - 0.62) + 3 * np.maximum(0, 0.18 - x) + 3 * np.maximum(0, -0.6 - u)
    return smooth(0.03, -0.03, np.minimum(x - spear, bars * 0.5)) * smooth(-0.15, 0.15, up)


def make(name='mob-spider', dress=None):
    """dress(rig, legs, shells) may repaint, add and take away: what is braided with it (_braid.py)."""
    L = legs()
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('body', 'root', (0, 0.52, 0.10)).joint('abdomen', 'body', (0, 0.60, -0.12)).joint('head', 'body', (0, 0.50, 0.36))
    r.joint('fang_L', 'head', (0.080, 0.44, 0.56), sym=True).joint('palp_L', 'head', (0.17, 0.43, 0.48), sym=True)
    for leg in L:
        leg.joints(r, 'body')
    legs_ = [leg_shell(leg, w) for leg, w in zip(L, (1.12, 1.0, 0.95, 1.08) * 2)]
    sh = [*legs_]

    a = Shell('abdomen', 0.0150, 2300, soft=0.03, edge=0.004)
    a.add(shift(ell(BELLY, BELLY_R, TILT), lambda p: 0.012 * noise(p, 0.17, 2) + 0.005 * noise(p, 0.05, 6)), UMBER, 'abdomen', 0)
    a.add(ell(BELLY + V(0, 0.03, 0.18), (0.30, 0.27, 0.26)), UMBER, 'abdomen', 0.08)
    a.add(cone((0, 0.58, -0.88), (0, 0.55, -1.00), 0.075, 0.030), DARK, 'abdomen', 0.06)
    a.add(cone((0.035, 0.585, -0.93), (0.052, 0.565, -1.045), 0.024, 0.010), DARK, 'abdomen', 0.02, sym=True)
    a.add(cone((0, 0.57, -0.02), (0, 0.61, -0.17), 0.060, 0.090), DARK, {'abdomen': 0.6, 'body': 0.4}, 0.05)
    a.paint(Prim(lambda p: 0.05 * (0.5 - blaze(p)), BELLY, 0.7), PALE, 0.045, 0.95)
    a.paint(ell((0, 0.40, -0.48), (0.42, 0.16, 0.52)), DARK, 0.14, 0.75)
    sh.append(a)

    # The shield the legs come out from under: low behind, high at the head, grooves running out from a dimple to each leg.
    c = Shell('shield', 0.0095, 1500, soft=0.02, edge=0.003)

    def grooves(p):
        q = p - V(0, 0, 0.08)
        th = np.arctan2(q[:, 0], q[:, 2])
        r = np.hypot(q[:, 0], q[:, 2])
        return -0.009 * np.exp(-(np.sin(th * 4.0) / 0.30) ** 2) * smooth(0.03, 0.09, r) * smooth(0.27, 0.16, r) - 0.018 * np.exp(-(r / 0.030) ** 2) + 0.002 * noise(p, 0.02, 4)
    c.add(shift(ell((0, 0.535, 0.115), (0.225, 0.105, 0.265)), grooves), SHIELD, 'body', 0)
    c.add(ell((0, 0.46, 0.11), (0.165, 0.065, 0.225)), DARK, 'body', 0.03)
    for leg in L:
        c.add(cone(leg.hip * [0.62, 1, 1] - V(0, 0.018, 0) + V(0, 0, 0.03 * (0.12 - leg.hip[2])), leg.hip, 0.050, 0.046), DARK, 'body', 0.018)
    c.paint(Prim(lambda p: np.abs(p[:, 0]) - 0.030 - 0.05 * smooth(0.10, 0.30, p[:, 2]) + 0.006 * noise(p, 0.02, 9) + 3 * np.maximum(0, 0.56 - p[:, 1]), (0, 0.6, 0.1), 0.4), PALE, 0.020, 0.75)
    c.paint(Prim(lambda p: 0.545 - p[:, 1] + 0.02 * noise(p, 0.03, 8), (0, 0.5, 0.1), 0.4), DARK, 0.035, 0.7)
    sh.append(c)

    h = Shell('head', 0.0080, 1500, soft=0.012, edge=0.003)
    h.add(shift(ell((0, 0.535, 0.435), (0.150, 0.125, 0.165)), lambda p: 0.004 * noise(p, 0.03, 5)), SHIELD, 'head', 0)
    h.add(ell((0, 0.580, 0.300), (0.145, 0.085, 0.150)), SHIELD, 'head', 0.05)
    h.cut(cone((0, 0.70, 0.52), (0, 0.66, 0.36), 0.022, 0.012), 0.03)
    for sg in (1, -1):                                       # the jaws hang from under the eyes, each as thick as a wrist
        for q0, q1, r0, r1 in (((0.066, 0.470, 0.540), (0.076, 0.390, 0.635), 0.066, 0.072), ((0.076, 0.390, 0.635), (0.080, 0.290, 0.655), 0.072, 0.052)):
            h.add(cone(V(q0) * [sg, 1, 1], V(q1) * [sg, 1, 1], r0, r1), UMBER, 'fang_L' if sg > 0 else 'fang_R', 0.018)
    for at, rr in EYES:
        h.cut(ball(V(at) * [1, 1, 1] + V(0, 0, 0.004), rr * 1.06), 0.006, DARK, sym=True)
    h.paint(ell((0, 0.52, 0.57), (0.135, 0.055, 0.05)), PALE, 0.022, 0.8)
    h.paint(ell((0.078, 0.33, 0.66), (0.06, 0.05, 0.06)), RING, 0.03, 0.8, sym=True)
    sh.append(h)
    f = Shell('fangs', 0.0062, 460, soft=0.004, edge=0.002)
    for sg in (1, -1):
        P = bezier([V(p) * [sg, 1, 1] for p in ((0.080, 0.285, 0.665), (0.094, 0.215, 0.725), (0.074, 0.135, 0.735), (0.040, 0.085, 0.690))], 8)
        rr = np.interp(np.linspace(0, 1, 9), (0, 0.25, 1), (0.034, 0.033, 0.004))
        for i in range(8):
            f.add(cone(P[i], P[i + 1], rr[i], rr[i + 1]), FANG, 'fang_L' if sg > 0 else 'fang_R', 0.003)
    sh.append(f)
    q = Shell('palps', 0.0080, 760, soft=0.012, edge=0.003)
    for sg in (1, -1):
        b_ = 'palp_L' if sg > 0 else 'palp_R'
        for P, thick in ((((0.13, 0.46, 0.47), (0.215, 0.545, 0.585), (0.245, 0.505, 0.675)), (0.034, 0.037, 0.031)), (((0.245, 0.505, 0.675), (0.250, 0.40, 0.745), (0.225, 0.300, 0.770)), (0.031, 0.034, 0.030))):
            P = bezier([V(p) * [sg, 1, 1] for p in P], 6)
            rr = np.interp(np.linspace(0, 1, 7), (0, 0.5, 1), thick)
            for i in range(6):
                q.add(cone(P[i], P[i + 1], rr[i], rr[i + 1]), UMBER, b_, 0.004)
        q.paint(ball(V(0.245, 0.505, 0.675) * [sg, 1, 1], 0.045), RING, 0.03, 0.8)
        q.paint(ball(V(0.225, 0.290, 0.775) * [sg, 1, 1], 0.055), DARK, 0.03, 0.9)
    sh.append(q)
    y = Shell('eyes', 0.0052, 620, soft=0.001, ao=0.4)
    for at, rr in EYES:
        y.add(ball(at, rr), EYE, 'head', 0, sym=True)
    sh.append(y)
    g = Shell('gleam', 0.0050, 220, kind='glow')             # a hunter's eyes give the light back
    for at, rr in EYES[:2]:
        g.add(ell(V(at) + V(0.006, -0.004, 0.62) * rr, (rr * 0.60, rr * 0.60, rr * 0.42)), '#FF8A3C', 'head', 0, sym=True)
        g.paint(ball(V(at) + V(0, 0, 1.0) * rr, rr * 0.34), '#FFE3A8', rr * 0.4, sym=True)
    sh.append(g)

    pale = lambda c: np.clip(c * 1.25 + 0.02, 0, 1)  # noqa: E731
    out = lambda p, w: np.stack([np.sign(p[:, 0]) * 0.35, -0.25 + 0 * p[:, 0], -1.0 + 0 * p[:, 0]], 1)  # noqa: E731
    sh.append(Fur('down', a, 1050, lambda p, w: 0.062 + 0.030 * smooth(0.0, -0.9, p[:, 2]), out, width=0.55, lift=26, droop=16, seed=1, tip=pale))
    for i, s in enumerate(legs_):
        sh.append(Fur(f'bristles{i}', s, 150, lambda p, w: 0.050 * smooth(0.02, 0.10, p[:, 1]), lambda p, w, d=s.way: np.tile(d, (len(p), 1)), width=0.42, lift=34, droop=10, seed=3 + i, tip=pale))
    sh.append(Fur('beard', h, 260, lambda p, w: 0.050 * smooth(0.50, 0.44, p[:, 1]) + 0.024 * (p[:, 1] < 0.60), lambda p, w: np.stack([0.2 * np.sign(p[:, 0]), -1.0 + 0 * p[:, 0], 0.25 + 0 * p[:, 0]], 1), width=0.50, lift=22, droop=14, seed=12, tip=pale))
    sh.append(Fur('feelers', q, 130, lambda p, w: 0.040 + 0 * p[:, 0], lambda p, w: np.stack([0.4 * np.sign(p[:, 0]), -0.8 + 0 * p[:, 0], 0.3 + 0 * p[:, 0]], 1), width=0.45, lift=30, droop=10, seed=13, tip=pale))

    if dress:
        sh = dress(r, L, sh)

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
    return Character(name, r, sh, clips, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {UMBER: 'velvet', DARK: 'velvet', RING: 'velvet', PALE: 'velvet', SHIELD: 'chitin', FANG: 'chitin', EYE: 'wet', '*': 'velvet'}
