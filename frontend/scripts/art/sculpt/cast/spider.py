"""The Frontier Spider: a hunting spider the size of a pony. Umber velvet, a paler ring at every joint, a cream blaze down a great soft
abdomen, and a low head that is all black eyes and fangs, with venom standing green in them."""
import numpy as np

from _crawler import Leg, unit
from build import Character
from fur import Fur, LOCKS
from matter import smooth
from rig import Rig
from sdf import Prim, Shell, V, ball, bezier, cone, ell, noise, rot, shift, srgb

UMBER, DARK, RING, PALE, SHIELD, FANG, EYE = '#6A4C39', '#33261F', '#D09A58', '#E4CDA2', '#6E523C', '#1D1513', '#120D10'
WALK_MPS, RUN_MPS, SHINE = 1.4, 3.2, 3.0
BELLY, BELLY_R = V(0, 0.71, -0.50), V(0.40, 0.355, 0.47)
TILT = rot(10)
STRANDS, COAT_EVEN = LOCKS, True
COAT_SHARE, COAT_ROUGH, DEPTH, FAR_EVERY = 0.60, 0.88, 0.35, 6
EYES = (((0.052, 0.560, 0.565), 0.040), ((0.122, 0.590, 0.505), 0.027), ((0.030, 0.500, 0.590), 0.0165), ((0.090, 0.505, 0.570), 0.0165))


def legs():
    left = [Leg('1_L', (0.14, 0.52, 0.30), 52, (0.46, 1.10), (0.78, 0.31), 1.00, 0.00),
            Leg('2_L', (0.19, 0.52, 0.17), 18, (0.52, 1.17), (0.84, 0.32), 1.03, 0.56),
            Leg('3_L', (0.19, 0.52, 0.04), -16, (0.50, 1.10), (0.82, 0.30), 1.00, 0.12),
            Leg('4_L', (0.15, 0.52, -0.05), -40, (0.60, 1.20), (1.00, 0.35), 1.22, 0.68)]
    return left + [a.mirrored(a.name[0] + '_R', a.phase + 0.5) for a in left]


def leg_shell(leg, w):
    """One leg, as a spider's is made: a thigh that swells and thins, a knee with a length of its own, a shin armed with spines, and a long thin foot that
    ends in two claws. Slender, because its hair is what makes it thick."""
    f, t, z = leg.bones
    h, k, a, e = leg.hip, leg.knee, leg.ankle, leg.tip
    n = np.cross(leg.out, V(0, 1, 0))
    on = lambda p, q, u, d=0.0: p + (q - p) * u + unit(np.cross(n, q - p)) * d  # noqa: E731
    s = Shell('leg' + leg.name, 0.0088, 1250, soft=0.010, edge=0.003)

    def run(P, radii, bone, k_=0.006, colour=UMBER):
        P = bezier([V(p) for p in P], 7)
        r = np.interp(np.linspace(0, 1, 8), np.linspace(0, 1, len(radii)), radii)
        for i in range(7):
            s.add(cone(P[i], P[i + 1], r[i] * w, r[i + 1] * w), colour, bone, k_)
    run([h, on(h, k, 0.28, 0.020), on(h, k, 0.62, 0.030), on(h, k, 0.86, 0.016)], [0.036, 0.060, 0.050, 0.030], f)
    # The knee lies along the bend, a hard cap with a groove at each end of it.
    run([on(h, k, 0.90, 0.014), k + V(0, 0.010, 0), on(k, a, 0.11, 0.012)], [0.033, 0.045, 0.033], {f: 0.5, t: 0.5}, 0.004)
    run([on(k, a, 0.15, 0.010), on(k, a, 0.34, 0.024), on(k, a, 0.66, 0.018), on(k, a, 0.95)], [0.027, 0.043, 0.034, 0.021], t)
    s.add(ball(a, 0.024 * w), UMBER, {t: 0.5, z: 0.5}, 0.006)
    run([on(a, e, 0.06), on(a, e, 0.35, 0.012), on(a, e, 0.70, 0.008), on(a, e, 0.97)], [0.018, 0.022, 0.015, 0.009], z)
    for sg in (1, -1):
        s.add(cone(e + n * sg * 0.006 * w + V(0, 0.012, 0), e + n * sg * 0.016 * w + leg.out * 0.040 - V(0, 0.006, 0), 0.0085 * w, 0.0022), FANG, z, 0.003)
    # Spines, in pairs down the shin and the foot, each standing off toward the tip.
    for p, q, us, bone, out, long in ((k, a, (0.30, 0.48, 0.66, 0.84), t, 0.024, 0.105), (a, e, (0.16, 0.40, 0.64), z, 0.012, 0.080)):
        d = unit(q - p)
        for i, u in enumerate(us):
            for sg in (1, -1):
                at, way = on(p, q, u, out * 0.4), unit(n * sg * 0.75 - unit(np.cross(n, d)) * (0.5 if i % 2 else -0.35) + d * 0.75)
                s.add(cone(at + way * 0.018 * w, at + way * long * w, 0.0062, 0.0014), FANG, bone, 0.002)
    dapple = lambda p, m, s_: m * noise(p, 0.05, s_)  # noqa: E731
    for c, r, much in ((k, 0.060, 0.95), (on(k, a, 0.10), 0.036, 0.9), (on(h, k, 0.90), 0.036, 0.9), (a, 0.032, 0.9)):
        s.paint(Prim(lambda p, c=c, r=r * w: np.linalg.norm(p - c, axis=1) - r + dapple(p, 0.018, 17), c, r * w + 0.05), RING, 0.016, much)
    for c in (on(h, k, 0.83), on(k, a, 0.17), on(k, a, 0.92), on(a, e, 0.10)):   # the soft skin between, dark
        s.paint(ball(c, 0.020 * w), DARK, 0.022, 0.8)
    s.paint(Prim(lambda p: 0.012 - 0.05 * np.maximum(0, noise(p * [1, 0.55, 1], 0.075, 32)), (h + a) / 2, 1.2), DARK, 0.030, 0.6)
    s.paint(ball(on(a, e, 1.0), 0.16 * w), DARK, 0.10, 0.8)
    s.way = leg.out * 0.30 - V(0, 1, 0)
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

    a = Shell('abdomen', 0.0150, 1500, soft=0.03, edge=0.004)
    a.add(shift(ell(BELLY, BELLY_R, TILT), lambda p: 0.012 * noise(p, 0.17, 2) + 0.005 * noise(p, 0.05, 6)), UMBER, 'abdomen', 0)
    a.add(ell(BELLY + V(0, 0.03, 0.18), (0.30, 0.27, 0.26)), UMBER, 'abdomen', 0.08)
    a.add(cone((0, 0.58, -0.88), (0, 0.55, -1.00), 0.075, 0.030), DARK, 'abdomen', 0.06)
    a.add(cone((0.035, 0.585, -0.93), (0.052, 0.565, -1.045), 0.024, 0.010), DARK, 'abdomen', 0.02, sym=True)
    a.add(cone((0, 0.57, -0.02), (0, 0.61, -0.17), 0.060, 0.090), DARK, {'abdomen': 0.6, 'body': 0.4}, 0.05)
    a.paint(Prim(lambda p: 0.05 * (0.5 - blaze(p)), BELLY, 0.7), PALE, 0.045, 0.95)
    a.paint(ell((0, 0.40, -0.48), (0.42, 0.16, 0.52)), DARK, 0.14, 0.75)
    sh.append(a)

    # The shield the legs come out from under: low behind, high at the head, grooves running out from a dimple to each leg.
    c = Shell('shield', 0.0095, 1100, soft=0.02, edge=0.003)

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
    # Venom, seen through the horn: brightest at the point.
    if not dress:
        f.burn = lambda p: smooth(0.27, 0.10, p[:, 1])[:, None] ** 1.6 * (srgb('#4FB81E') * 0.6 + smooth(0.16, 0.085, p[:, 1])[:, None] * srgb('#C8FF7A'))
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
    sh.append(Fur('down', a, 1500, lambda p, w: 0.082 + 0.045 * smooth(-0.1, -0.9, p[:, 2]), out, width=0.46, lift=26, droop=14, seed=1, tip=pale, sunk=.003, outer=True))
    for i, s in enumerate(legs_):
        sh.append(Fur(f'bristles{i}', s, 420, lambda p, w: (0.080 + 0.040 * noise(p, 0.02, 41)) * smooth(0.02, 0.22, p[:, 1]) + 0.012, lambda p, w, d=s.way: np.tile(d, (len(p), 1)), width=0.34, lift=36, droop=16, seed=3 + i, sunk=.003, outer=True, tip=lambda c_: np.clip(c_ * 1.7 + 0.03, 0, 1)))
    sh.append(Fur('beard', h, 260, lambda p, w: 0.050 * smooth(0.50, 0.44, p[:, 1]) + 0.024 * (p[:, 1] < 0.60), lambda p, w: np.stack([0.2 * np.sign(p[:, 0]), -1.0 + 0 * p[:, 0], 0.25 + 0 * p[:, 0]], 1), width=0.40, lift=22, droop=14, seed=12, tip=pale, sunk=.003, outer=True))
    sh.append(Fur('feelers', q, 130, lambda p, w: 0.040 + 0 * p[:, 0], lambda p, w: np.stack([0.4 * np.sign(p[:, 0]), -0.8 + 0 * p[:, 0], 0.3 + 0 * p[:, 0]], 1), width=0.36, lift=30, droop=10, seed=13, tip=pale, sunk=.003, outer=True))

    if dress:
        sh = dress(r, L, sh)

    return Character(name, r, sh, [], lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {UMBER: 'velvet', DARK: 'velvet', RING: 'velvet', PALE: 'velvet', SHIELD: 'chitin', FANG: 'chitin', EYE: 'wet', '*': 'velvet'}
