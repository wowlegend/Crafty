"""The Boar (mob type pig): a third of it is head and all of it is cheek. A wedge of a skull behind a pink snout, tusks that
hook past its nose, a stiff mane from russet brow to cream rump, dark socks, a tufted tail held like a flag."""
import fur
import numpy as np

from _beast import Beast, ease
from build import Character
from ox import along, blink, clear, eyes, lock, pelt
from rig import bake, ease_in, ease_out, keys, wave
from sdf import Shell, V, ball, cone, curve, ell, plane, rot, srgb

HIDE, DEEP, LIT, CREAM, SOCK = '#97553A', '#6E4234', '#C2875A', '#F3DEB2', '#6E524A'
PINK, NOSTRIL, TUSK, HOOF = '#E8A096', '#8A4A4C', '#F6EBCB', '#4A3E42'
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.1, 0.66, 5.0, 0.42



def grain(p):
    """The way the coat lies: back and down, straight down the legs."""
    leg = np.clip((.45 - p[:, 1]) / .15, 0, 1)[:, None]
    side = np.clip(np.abs(p[:, :1]) / .2, 0, 1)
    return (1 - leg) * np.hstack([0 * side, -.35 - .75 * side, -1 + .3 * side]) + leg * [0, -1, -.1]


def make():
    EYE_AT = (0.128, 0.690, 0.605)

    def more(r):
        r.joint('lid_L', 'head', EYE_AT, sym=True)
        r.chain('cheek', 'head', [(0.17, 0.56, 0.46), (0.20, 0.48, 0.36)], spring=(0.5, 0.25, 4), sym=True)
        r.chain('tuft', 'tail2', [(0, 0.93, -0.66), (0, 1.00, -0.70)], spring=(0.45, 0.2, 2))

    b = Beast('stag', hips=(0, 0.58, -0.35), spine=(0, 0.62, -0.10), chest=(0, 0.63, 0.13), neck=(0, 0.65, 0.30), head=(0, 0.64, 0.42), jaw=(0, 0.53, 0.52),
              ear=(0.125, 0.80, 0.43), shoulder=(0.165, 0.50, 0.17), elbow=(0.165, 0.32, 0.12), wrist=(0.150, 0.075, 0.17), hip=(0.13, 0.52, -0.37),
              knee=(0.15, 0.35, -0.27), hock=(0.14, 0.215, -0.43), paw=(0.14, 0.07, -0.38), tail=[(0, 0.70, -0.53), (0, 0.78, -0.62), (0, 0.87, -0.65)], extra=more)
    r, A, sh = b.rig, b.rig.at, []

    h = Shell('hide', 0.012, 1850, soft=0.04, edge=0.014)
    h.add(ell((0, 0.575, -0.32), (0.212, 0.220, 0.230), rot(-8)), HIDE, 'hips', 0.06)
    h.add(ell((0, 0.545, -0.09), (0.255, 0.245, 0.27)), HIDE, 'spine', 0.10)
    h.add(ell((0, 0.61, 0.14), (0.262, 0.290, 0.240)), HIDE, 'chest', 0.10)
    h.add(cone((0, 0.66, 0.28), (0, 0.65, 0.42), 0.205, 0.180), HIDE, 'neck', 0.06)
    h.add(ell((0.125, 0.51, -0.37), (0.105, 0.155, 0.145), rot(-10)), HIDE, 'thigh_L', 0.04, sym=True)
    h.add(cone((0.140, 0.44, -0.33), (0.148, 0.34, -0.29), 0.090, 0.066), HIDE, 'thigh_L', 0.03, sym=True)
    h.add(cone((0.148, 0.34, -0.29), (0.140, 0.22, -0.42), 0.064, 0.046), SOCK, 'shin_L', 0.025, sym=True)
    h.add(cone((0.140, 0.22, -0.43), (0.140, 0.075, -0.385), 0.046, 0.042), SOCK, 'hock_L', 0.02, sym=True)
    h.add(cone((0.165, 0.48, 0.16), (0.165, 0.31, 0.13), 0.110, 0.076), HIDE, 'arm_L', 0.035, sym=True)
    h.add(cone((0.165, 0.31, 0.13), (0.152, 0.08, 0.165), 0.072, 0.046), SOCK, 'fore_L', 0.025, sym=True)
    h.paint(ell((0, 0.36, -0.10), (0.18, 0.11, 0.36)), LIT, 0.08, 0.8)
    for s, side in ((1, '_L'), (-1, '_R')):
        # Breeches and sleeves: the coat ends in points over the socks.
        for x, y, z, L, bone, f in ((0.215, 0.42, 0.15, 0.17, 'arm', (1, 0, 0)), (0.17, 0.40, 0.235, 0.15, 'arm', (0, 0, 1)), (0.17, 0.40, 0.055, 0.16, 'arm', (0, 0, 1)),
                                    (0.205, 0.44, -0.33, 0.17, 'thigh', (1, 0, 0)), (0.17, 0.46, -0.48, 0.20, 'thigh', (0, 0, 1)), (0.10, 0.45, -0.50, 0.18, 'thigh', (0, 0, 1))):
            lock(h, (s * (x - 0.03), y, z), (s * (x + 0.004), y - L * 0.55, z), (s * (x - 0.012), y - L, z - 0.015), 0.050, HIDE if z > -0.4 else LIT, bone + side, f, 0.010)
    # Two breaks in the coat, a cape's edge behind the shoulder and a short one before the haunch; all the rest lies smooth.
    under = [ell((0, 0.61, 0.14), (0.262, 0.290, 0.240)), ell((0, 0.545, -0.09), (0.255, 0.245, 0.27)), ell((0, 0.575, -0.32), (0.212, 0.220, 0.230), rot(-8))]
    trunk = along((-0.40, 'hips'), (-0.10, 'spine'), (0.13, 'chest'), (0.26, 'chest'))
    for spots, L, w, col in (([(0.3, 0.80, 0.10), (0.3, 0.69, 0.04), (0.3, 0.57, 0.02), (0.3, 0.46, 0.05)], 0.21, 0.074, HIDE),
                             ([(0.3, 0.72, -0.17), (0.3, 0.61, -0.19), (0.3, 0.50, -0.17)], 0.17, 0.064, HIDE)):
        pelt(h, under, spots, lambda p: V(0, -0.45, -1), L, w, lambda p, rng: col, trunk, 0.045, 5, 0.022, root=0.36, tip=0.12)
    sh.append(h)

    hoof = Shell('hooves', 0.007, 300, soft=0.02)
    for bone, at in (('hand_L', A('hand_L')), ('foot_L', A('foot_L'))):
        for x in (0.026, -0.026):
            hoof.add(cone((at[0] + x, 0.042, at[2] + 0.004), (at[0] + x * 1.15, 0.024, at[2] + 0.056), 0.037, 0.026), HOOF, bone, 0.004, sym=True)
    hoof.keep(plane((0, 0.002, 0), (0, -1, 0)), 0.003)
    sh.append(hoof)

    # The mane: two staggered rows of stiff bristles, tallest over the shoulders.
    n = Shell('mane', 0.010, 620, soft=0.04, edge=0.010, light=1.2)
    ramp = [srgb(c) for c in (DEEP, HIDE, LIT, '#DDB47E', CREAM)]
    top = lambda z: float(np.interp(z, (-0.52, -0.33, -0.05, 0.15, 0.32, 0.44, 0.56), (0.68, 0.775, 0.80, 0.865, 0.845, 0.82, 0.76)))  # noqa: E731
    for i, z in enumerate(np.linspace(0.57, -0.46, 18)):
        u = i / 17
        H = float(np.interp(z, (-0.46, -0.1, 0.15, 0.35, 0.57), (0.085, 0.15, 0.20, 0.17, 0.09))) * (0.50, 0.44, 0.54)[i % 3]
        c = ramp[int(u * 4)] * (1 - u * 4 % 1) + ramp[min(4, int(u * 4) + 1)] * (u * 4 % 1)
        x = (0.022, -0.020)[i % 2]
        bone = 'head' if z > 0.46 else along((-0.36, 'hips'), (-0.10, 'spine'), (0.13, 'chest'), (0.26, 'chest'), (0.36, 'neck'), (0.46, 'head'))((0, 0, z))
        lock(n, (x, top(z) - 0.03, z), (x * 1.4, top(z) + H * 0.45, z - 0.025), (x * 2.0, top(z) + H, z - 0.105), 0.076, c, bone, (1, 0, 0), 0.006, tip=0.08, fat=0.42)
    sh.append(n)

    d = Shell('head', 0.009, 1180, soft=0.025, edge=0.010)
    d.add(ell((0, 0.665, 0.48), (0.185, 0.170, 0.170)), HIDE, 'head', 0.05)
    d.add(cone((0, 0.655, 0.54), (0, 0.500, 0.86), 0.150, 0.078), HIDE, 'head', 0.05)
    d.add(ell((0.115, 0.575, 0.52), (0.095, 0.095, 0.115)), HIDE, 'head', 0.05, sym=True)
    d.add(cone((0.05, 0.770, 0.60), (0.145, 0.765, 0.555), 0.028, 0.032), HIDE, 'head', 0.02, sym=True)
    d.add(cone((0, 0.496, 0.885), (0, 0.486, 0.930), 0.090, 0.100, flat=((0, -0.2, 1), 0.55)), PINK, 'head', 0.012)
    d.cut(ell((0.037, 0.488, 0.985), (0.017, 0.024, 0.030), rot(0, 0, -12)), 0.006, NOSTRIL, sym=True)
    d.cut(ball(EYE_AT, 0.036), 0.012, DEEP, sym=True)
    d.paint(ell((0, 0.565, 0.79), (0.085, 0.10, 0.10), rot(25)), LIT, 0.07, 0.8)
    d.paint(ell((0.15, 0.565, 0.56), (0.06, 0.05, 0.08)), CREAM, 0.05, 0.55, sym=True)
    d.paint(ell((0.13, 0.755, 0.60), (0.05, 0.022, 0.05)), CREAM, 0.02, 0.9, sym=True)
    sh.append(d)
    j = Shell('jaw', 0.009, 170, soft=0.02)
    j.add(cone((0, 0.530, 0.52), (0, 0.420, 0.83), 0.092, 0.056, flat=((0, 1, 0), 0.8)), LIT, 'jaw', 0.02)
    sh.append(j)
    t = Shell('tusks', 0.007, 190, soft=0.01, light=0.8, ao=0.6)
    t.add(curve([(0.060, 0.440, 0.790), (0.125, 0.460, 0.830), (0.158, 0.540, 0.850), (0.140, 0.635, 0.835)], (0.032, 0.031, 0.023, 0.005), 8), TUSK, 'jaw', 0)
    t.add(curve([(-0.060, 0.440, 0.790), (-0.122, 0.460, 0.830), (-0.150, 0.525, 0.850), (-0.140, 0.585, 0.845)], (0.032, 0.031, 0.024, 0.010), 8), TUSK, 'jaw', 0)
    sh.append(t)

    e = Shell('ears', 0.007, 270, soft=0.02)
    e.add(curve([(0.115, 0.79, 0.43), (0.185, 0.89, 0.43), (0.245, 1.000, 0.385)], (0.048, 0.068, 0.012), 6, ((0.25, 0, 1), 0.42)), HIDE, 'ear_L', 0.01)
    e.add(curve([(-0.115, 0.79, 0.43), (-0.200, 0.865, 0.44), (-0.300, 0.880, 0.47)], (0.048, 0.068, 0.012), 6, ((-0.25, 0.3, 1), 0.42)), HIDE, 'ear_R', 0.01)
    e.cut(curve([(0.135, 0.82, 0.475), (0.190, 0.89, 0.472), (0.228, 0.965, 0.430)], (0.020, 0.036, 0.008), 5, ((0.25, 0, 1), 0.6)), 0.008, PINK)
    e.cut(curve([(-0.140, 0.815, 0.480), (-0.200, 0.862, 0.488), (-0.275, 0.878, 0.500)], (0.020, 0.036, 0.008), 5, ((-0.25, 0.3, 1), 0.6)), 0.008, PINK)
    e.cut(ball((-0.225, 0.940, 0.45), 0.030), 0.004)
    sh.append(e)

    w = Shell('whiskers', 0.009, 330, soft=0.03, light=1.3)
    for s, side in ((1, '_L'), (-1, '_R')):
        for a, q, c, k, col in (((0.155, 0.62, 0.45), (0.215, 0.56, 0.38), (0.225, 0.50, 0.28), 0.052, LIT), ((0.150, 0.55, 0.48), (0.205, 0.47, 0.42), (0.205, 0.39, 0.34), 0.052, CREAM), ((0.105, 0.50, 0.50), (0.135, 0.42, 0.46), (0.125, 0.33, 0.40), 0.048, CREAM)):
            M = V(s, 1, 1)
            lock(w, V(a) * M, V(q) * M, V(c) * M, k, col, {'head': 0.3, 'cheek0' + side: 0.4, 'cheek1' + side: 0.3}, (s, 0, 0.3), 0.01)
    sh.append(w)

    q = Shell('tail', 0.008, 230, soft=0.03)
    q.add(cone((0, 0.67, -0.50), A('tail1'), 0.036, 0.024), HIDE, 'tail0', 0.012)
    q.add(cone(A('tail1'), A('tail2'), 0.024, 0.020), HIDE, 'tail1', 0.012)
    q.add(cone(A('tail2'), (0, 0.93, -0.66), 0.020, 0.022), HIDE, 'tail2', 0.012)
    for a in (0, 120, 240):
        o = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a))) * 0.024
        lock(q, V(0, 0.91, -0.655) + o * 0.3, V(0, 0.985, -0.68) + o * 1.5, V(0, 1.06 + a * 0.0001, -0.745) + o, 0.034, CREAM, {'tuft0': 0.6, 'tuft1': 0.4}, None, 0.010)
    sh.append(q)
    eyes(sh, r, EYE_AT, (0.70, 0.16, 0.70), 0.031, HIDE, '#6B3A22')
    sh += fur.over(sh, {'hide': (1700, .062), 'head': (420, .028)}, grain, width=.29, lift=18, droop=16)
    sh.append(fur.Fur('bristles', n, 620, lambda p, w: 0.10 + 0.07 * np.exp(-((p[:, 2] - 0.18) / 0.22) ** 2), lambda p, w: np.tile([0, 0.9, -0.75], (len(p), 1)), width=.26, lift=30, droop=14, seed=7))
    return Character('mob-boar', r, sh, motion(b), lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS}, size=0.9)


def motion(b):
    r = b.rig
    CHIN = [(0, 0.39, 0.92), (0, 0.485, 0.985), (0.08, 0.42, 0.93), (-0.08, 0.42, 0.93), (0.09, 0.415, 0.80), (-0.09, 0.415, 0.80), (0, 0.365, 0.83)]

    def low(k=1.0, side=0.0, push=0.0):
        """Snout in the turf, k of the way; push shoves it forward."""
        s = b.rest()
        s.hips = s.hips + V(0, -0.035, 0.02 + 0.03 * push) * k
        s.feet[1] = s.feet[1] + V(0, 0, 0.07) * k
        b.nod(s, 'hips', 6 * k)
        b.nod(s, 'chest', (10 + 3 * push) * k)
        b.nod(s, 'neck', 14 * k, 9 * side)
        b.nod(s, 'head', (2 - 16 * push) * k, 12 * side, 5 * side)
        return clear(b, s, CHIN)

    def tail(s, x, wag=0.0):
        for i in range(3):
            b.nod(s, f'tail{i}', x * 0.5, 0, wag * (0.6 + 0.5 * i))

    def idle(t):
        # Three shoves at the turf, then it comes up, chews and looks about with its ears.
        up = keys(t, (0.50, 0), (0.58, 1), (0.82, 1), (0.95, 0))
        shove = sum(np.sin(np.pi * np.clip((t - a) / 0.11, 0, 1)) for a in (0.08, 0.21, 0.36))
        look = keys(t, (0.56, 0), (0.62, 1), (0.70, 1), (0.75, -0.8), (0.83, -0.8), (0.92, 0))
        s = low(1 - 0.85 * up, 0.5 * wave(t, 1) * (1 - up) + 1.1 * look, shove)
        s.hips += V(0.008 * wave(t, 1), 0.004 * wave(t, 3), 0)
        tail(s, 0, 11 * wave(t, 4, 0.1) + 8 * wave(t, 8) * up)
        p = b.pose(s).rot('jaw', 3 + 5 * max(0, wave(t, 8)) + 3 * shove)
        flick = lambda a: np.sin(np.pi * np.clip((t - a) / 0.05, 0, 1)) - 0.5 * np.sin(np.pi * np.clip((t - a - 0.05) / 0.05, 0, 1))  # noqa: E731
        p.rot('ear_L', 0, 0, -36 * flick(0.30) - 26 * flick(0.64)).rot('ear_R', 0, 0, 30 * flick(0.17) + 30 * flick(0.78))
        return blink(r, p, max(0.1, *(np.sin(np.pi * np.clip((t - a) / 0.045, 0, 1)) for a in (0.54, 0.74))))

    def walked(s, t):
        b.nod(s, 'neck', 7 + 3 * wave(t, 2))
        b.nod(s, 'head', -1 + 4 * wave(t, 2, -0.15))
        b.nod(s, 'hips', 0, 4 * wave(t, 1), 4 * wave(t, 1, 0.1))
        s.hips = s.hips + V(0.012 * wave(t, 1, 0.1), 0.028 + 0.010 * wave(t, 2, 0.2), 0)
        tail(s, 0, 16 * wave(t, 1))

    def ran(s, t):
        b.nod(s, 'hips', 8 * wave(t, 1, 0.42))
        b.nod(s, 'neck', 10 + 6 * wave(t, 1, 0.3))
        b.nod(s, 'head', -2 - 7 * wave(t, 1, 0.3))
        tail(s, -14 + 14 * wave(t, 1, 0.2), 6 * wave(t, 1))

    start = low()

    def coil(e, t=1.0):
        """Haunches dropped, snout under, one trotter raking."""
        s = b.blend(start, b.rest(), min(1, e))
        b.nod(s, 'hips', -9 * e)
        b.nod(s, 'chest', 9 * e)
        b.nod(s, 'neck', 24 * e, 7 * e)
        b.nod(s, 'head', 24 * e, 0, 8 * e)
        s.hips = s.hips + V(0, -0.105, -0.15) * e
        s.feet[0] = s.feet[0] + V(0.03, 0, 0.06) * e
        s.feet[2:] = s.feet[2:] + V(0, 0, -0.13) * e
        rake = keys(t, (0.10, 0), (0.28, 1), (0.46, -1, ease_in), (0.62, 1), (0.80, -1, ease_in), (1, -0.2))
        lift = keys(t, (0.08, 0), (0.24, 1), (0.40, 0), (0.48, 0), (0.60, 1), (0.76, 0), (0.84, 0), (1, 0.3))
        s.feet[1] = s.feet[1] + V(0, 0.09 * lift, 0.075 * rake)
        s.paws[1] = rot(45 * lift + 10 * max(0, -rake))
        tail(s, 16 * e, 8 * wave(t, 6) * e)
        return clear(b, s, CHIN)

    def windup(t):
        p = b.pose(coil(keys(t, (0, 0), (0.7, 1), (1, 1.08)), t))
        return blink(r, p.rot('ear_L', -46 * t).rot('ear_R', -46 * t), 0.1 + 0.2 * t)

    def strike(t):
        w = keys(t, (0, 1), (0.12, 0, ease_out), (1, 0))
        e = keys(t, (0, 0), (0.15, 1, ease_out), (0.32, 1), (1, 0))
        hook = keys(t, (0.04, 0), (0.20, 1.15, ease_out), (0.38, 0.92), (0.85, 0))
        s = b.blend(start, coil(1.08), w) if w else b.blend(start, b.rest(), min(1, e))
        s.hips = s.hips + V(0, 0.02, 0.22) * e
        b.nod(s, 'hips', 5 * e - 13 * hook)
        b.nod(s, 'chest', 9 * e - 10 * hook)
        b.nod(s, 'neck', 14 * e - 26 * hook, -12 * hook, -10 * hook)
        b.nod(s, 'head', 14 * e - 30 * hook, -10 * hook, -14 * hook)
        s.feet[0] = s.feet[0] + V(0, 0.05 * hook, 0.13 * e)
        s.feet[1] = s.feet[1] + V(0, 0.02 * hook, 0.20 * e)
        s.feet[2:] = s.feet[2:] + V(0, 0, 0.06) * e
        tail(s, -10 * e)
        p = b.pose(clear(b, s, CHIN)).rot('jaw', 9 * hook)
        return blink(r, p.sym('ear', -46 * max(w, e)), 0.1 + 0.2 * max(w, e))

    def hit(t):
        e = keys(t, (0, 0), (0.17, 1, ease_out), (0.40, 0.55), (1, 0))
        s = b.blend(start, b.take('Idle_HitReact_Left', t, 0.6, 1.0), min(1, e))
        s.hips = s.hips + V(0.02, -0.02, -0.09) * e
        b.nod(s, 'hips', -6 * e)
        b.nod(s, 'neck', -6 * e, 16 * e)
        b.nod(s, 'head', -12 * e, 12 * e, -12 * e)
        tail(s, 40 * e)
        p = b.pose(s).rot('jaw', 10 * e).rot('ear_L', -30 * e).rot('ear_R', -30 * e)
        return blink(r, p, max(0.1, 0.95 * e))

    def death(t):
        s = b.take('Death', keys(t, (0, 0), (0.85, 1, lambda u: u)))
        # The snout smacks down after the ribs do, and the tail last of all.
        b.nod(s, 'head', -10 * keys(t, (0.45, 0), (0.62, 1), (0.74, 0)), 0, 14 * keys(t, (0.5, 0), (0.8, 1)))
        tail(s, 60 * keys(t, (0.55, 0), (0.9, 1, ease_in)))
        p = b.pose(b.blend(start, s, float(ease(t / 0.12)))).rot('jaw', 7 * keys(t, (0, 0), (0.1, 1), (0.6, 0.6), (1, 0.7)))
        return blink(r, p, keys(t, (0, 0.1), (0.1, 0), (0.55, 0.3), (0.92, 1)))

    def joy(t):
        # Two pronks, all four feet off the ground, the second one kicked out to the side; the tail never stops.
        a, c = (np.clip((t - x) / y, 0, 1) for x, y in ((0.14, 0.24), (0.50, 0.26)))
        hop, buck = np.sin(np.pi * a), np.sin(np.pi * c)
        dip = keys(t, (0, 0), (0.09, 1), (0.15, 0), (0.39, 0), (0.44, 1), (0.50, 0), (0.76, 0), (0.81, 0.8), (0.92, 0))
        glad = keys(t, (0, 0), (0.14, 1), (0.82, 1), (1, 0))
        s = low(1 - glad)
        s.hips = s.hips + V(0.05 * buck, 0.19 * hop + 0.16 * buck - 0.06 * dip, 0)
        b.nod(s, 'hips', -12 * wave(a) * hop + 15 * buck, 20 * buck, 10 * buck)
        b.nod(s, 'chest', -8 * buck, -12 * buck)
        b.nod(s, 'neck', -10 * glad + 9 * wave(t, 3) * glad, 0, 10 * wave(t, 2) * glad)
        b.nod(s, 'head', -8 * glad, 10 * wave(t, 2, 0.1) * glad, 16 * wave(t, 2, -0.1) * glad)
        tail(s, -6 * glad, 26 * wave(t, 6) * glad)
        for k in range(4):
            fore = k < 2
            air = 0.19 * hop + (0.15 if fore else 0.24) * buck
            s.feet[k] = V(0.05 * buck, air, (0.07 if fore else -0.07) * hop - (0.0 if fore else 0.15) * buck)
            s.paws[k] = rot(40 * min(1, air * 7))
        p = b.pose(s).rot('jaw', 7 * glad)
        p.rot('ear_L', 0, 0, 16 * wave(t, 4) * glad).rot('ear_R', 0, 0, -16 * wave(t, 4) * glad)
        return blink(r, p, max(0.1, 0.8 * keys(t, (0.2, 0), (0.28, 1), (0.8, 1), (0.88, 0))))

    pts = [((s * x, y, z), n) for s in (1, -1) for x, y, z, n in ((0.27, 0.66, 0.15, 'chest'), (0.25, 0.50, 0.12, 'chest'), (0.24, 0.80, 0.12, 'chest'), (0.24, 0.55, -0.10, 'spine'),
           (0.22, 0.56, -0.36, 'hips'), (0.21, 0.575, 0.52, 'head'), (0.10, 0.49, 0.93, 'head'), (0.16, 0.54, 0.85, 'head'))]
    pts += [((r.at(n)[0] + x, y, r.at(n)[2]), n) for n in ('hand_L', 'hand_R', 'foot_L', 'foot_R') for x in (-0.06, 0.06) for y in (0.0, 0.07)]
    soles = (np.array([p for p, _ in pts]), [n for _, n in pts])
    return [bake(r, 'idle', 4.2, idle, True), bake(r, 'walk', WALK_S, b.gait('Walk', WALK_MPS, WALK_S, duty=0.60, lift=0.075, extra=walked), True),
            bake(r, 'run', RUN_S, b.gait('Gallop', RUN_MPS, RUN_S, duty=0.28, lift=0.12, extra=ran), True), bake(r, 'windup', 0.5, windup),
            bake(r, 'strike', 0.55, strike), bake(r, 'hit', 0.4, hit), bake(r, 'death', 1.1, b.grounded(death, soles)), bake(r, 'joy', 1.2, joy, True)]


# What each colour is made of (matter.py).
MATTER = {HIDE: 'fur', DEEP: 'fur', LIT: 'fur', CREAM: 'fur', SOCK: 'fur', PINK: 'leather', NOSTRIL: 'leather', TUSK: 'bone', HOOF: 'bone', '*': 'smooth'}
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
COAT_ROUGH, DEPTH = 0.86, 0.6
