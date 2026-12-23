"""How the player's body moves. A key pose is a dict of numbers (`K`): where the hips are, how the trunk turns, where each
foot stands, where the right fist is and how the shaft and the leading edge of what it holds point, where the left hand
is. `play` joins key poses with splines that never overshoot; `solve` puts the limbs on them.

Hands are given in the chest's rest frame, so a clip looks right played on the upper body alone. Feet are offsets from
where they rest, in the world (or, as `fh` goes to 1, in the hips' frame): (x, y, z, pitch, toes out); the sole stands on
the ground whatever its pitch."""
import numpy as np
from scipy.interpolate import PchipInterpolator

import glb
import rig as rigging
from rig import Pose, bake, frame, keys, rot, step, wave
from sdf import V
from smith import blink, lids, turn

WALK_MPS, WALK_S, WALK_STANCE = 1.6, 1.0, 0.52
RUN_MPS, RUN_S, RUN_STANCE = 5.2, 0.62, 0.25

IDLE = dict(
    h=(0.022, -0.024, 0.0), hr=(0, -10, 3), sp=(0, 3, -3), ch=(-2, 8, -2), nk=(0, 0, 0), hd=(1, 4, 3),
    R=(-0.345, 0.800, 0.085), Rb=(-0.26, -0.26, 0.93), Re=(0, -1, -0.2), Rp=(-0.8, -0.3, -1),
    L=(0.150, 0.968, 0.150), Lf=(-0.85, 0.42, 0.10), Lm=(-0.10, -0.1, -1), Lp=(1.0, -0.35, -0.55), Lc=(0.85,),
    fl=(0.015, 0, 0.035, 0, 12), fr=(-0.040, 0, -0.050, 0, 30), kl=(0.15, 0, 1), kr=(-0.30, 0, 1), fh=(0,),
    cp=(0, 0, 0), sc=(0, 0), tl=(0,), lid=(0,))


def K(base=IDLE, **kw):
    assert not set(kw) - set(IDLE), kw
    return {**base, **kw}


def about(axis, deg):
    """The turn of deg degrees about an axis."""
    x, y, z = V(axis) / np.linalg.norm(axis)
    k, a = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]), np.radians(deg)
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


def quat(R):
    return glb.quat(R)


def unquat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def play(marks, loop=False):
    """fn(t) -> K through marks [(t, K), ...]. The two hands' frames go by the shortest turn from key to key."""
    if loop:
        marks = [(marks[-1][0] - 1, marks[-1][1]), *marks, (marks[0][0] + 1, marks[0][1]), (marks[1][0] + 1, marks[1][1])]
    T = np.array([m[0] for m in marks], float)
    lines = {n: PchipInterpolator(T, np.array([V(np.atleast_1d(m[1][n])) for m in marks]), axis=0) for n in IDLE if n not in ('Rb', 'Re', 'Lf', 'Lm')}
    for a, b in (('Rb', 'Re'), ('Lf', 'Lm')):
        q = [quat(frame(V(m[1][a]), V(m[1][b]))) for m in marks]
        for i in range(1, len(q)):
            q[i] = q[i] if q[i] @ q[i - 1] >= 0 else -q[i]
        lines[a + b] = PchipInterpolator(T, np.array(q), axis=0)

    def at(t):
        k = {n: f(t) for n, f in lines.items() if len(n) < 4}
        for a, b in (('Rb', 'Re'), ('Lf', 'Lm')):
            F = unquat(lines[a + b](t))
            k[a], k[b] = F[:, 0], F[:, 1]
        return k
    return at


def limb(p, joints, target, pole, bend, end_rot):
    """Two-bone reach, twisted by the plane the limb bends in, so an elbow may swing anywhere without a flip. bend: the
    way the joint points at rest (+1 a knee, -1 an elbow)."""
    r = p.rig
    u, l, e = joints
    PR = p.world(r.names[r.parent[r.i(u)]])[0]
    p.R[r.i(u)] = np.eye(3)
    root = p.world(u)[1]
    d1, d2 = r.offset(r.i(l)), r.offset(r.i(e))
    a, b = np.linalg.norm(d1), np.linalg.norm(d2)
    to = V(target) - root
    dist = max(np.linalg.norm(to), 1e-6)
    x, full = to / dist, (a + b) * 0.995
    D = min(dist, full) if dist < full * 0.97 else full * (1 - 0.03 * np.exp(-(dist - full * 0.97) / (full * 0.03)))
    D = max(D, abs(a - b) + 0.05)
    ca = np.clip((a * a + D * D - b * b) / (2 * a * D), -1, 1)
    n = np.cross(x, V(pole))
    n /= np.linalg.norm(n)
    mid = x * (a * ca) + np.cross(n, x) * (a * np.sqrt(1 - ca * ca))

    def lay(rest, now):
        m = np.cross(rest, V(0, 0, bend))
        return frame(now, np.cross(n, now)) @ frame(rest, np.cross(m, rest)).T
    Ru, Rl = lay(d1, mid), lay(d2, x * D - mid)
    # The end's roll is shared with the bone above it, as a forearm does.
    E, d = Rl.T @ end_rot, d2 / b
    q = quat(E)
    roll = np.degrees(2 * np.arctan2(q[:3] @ d, q[3]))
    roll = (roll + 180) % 360 - 180
    share = about(d, roll * 0.55) if bend < 0 else np.eye(3)
    p.R[r.i(u)], p.R[r.i(l)], p.R[r.i(e)] = PR.T @ Ru, Ru.T @ Rl @ share, share.T @ E
    return p


SOLE = [V(0, -0.085, -0.075), V(0, -0.085, 0.120), V(0, -0.062, 0.172)]     # heel, ball and toe from the ankle


def solve(r, k):
    p = Pose(r)
    p.move('hips', *k['h']).rot('hips', *k['hr']).rot('spine', *k['sp']).rot('chest', *k['ch']).rot('head', *(V(k['nk']) + V(k['hd'])))
    CR, cp = p.world('chest')
    chest = r.at('chest')
    at, shaft, edge = r.grips['_R']
    H = CR @ frame(V(k['Rb']), V(k['Re'])) @ frame(shaft, edge).T
    limb(p, ('arm_R', 'fore_R', 'hand_R'), cp + CR @ (V(k['R']) - chest) - H @ (at - r.at('hand_R')), CR @ V(k['Rp']), -1, H)
    d = r.at('hand_L') - r.at('fore_L')
    d = d / np.linalg.norm(d)
    ax = V(0, 0, 1) - d * d[2]
    inn = np.cross(ax, d)
    inn = inn / np.linalg.norm(inn) * (-1 if inn[0] > 0 else 1)
    H = CR @ frame(V(k['Lf']), V(k['Lm'])) @ frame(d, inn).T
    limb(p, ('arm_L', 'fore_L', 'hand_L'), cp + CR @ (V(k['L']) - chest), CR @ V(k['Lp']), -1, H)
    c, hinge = float(k['Lc'][0]), np.cross(d, inn)
    p.R[r.i('fing0')], p.R[r.i('fing1')] = about(hinge, -42 + 78 * c), about(hinge, -52 + 88 * c)
    for s in ('_L', '_R'):   # what is held: +Y up the shaft, +X the leading edge, +Z the flat
        _, y, x = r.grips[s]
        p.R[r.i('grip' + s)] = np.stack([x, y, np.cross(x, y)], 1)
    HR, hp = p.world('hips')
    fh = float(np.clip(k['fh'][0], 0, 1))
    for s, sg, f, pole in (('_L', 1, k['fl'], k['kl']), ('_R', -1, k['fr'], k['kr'])):
        F = rot(0, sg * f[4], 0) @ rot(f[3], 0, 0)
        rest = r.at('foot' + s)
        w = rest + V(f[:3])
        w[1] += -min((F @ q)[1] for q in SOLE) - 0.085
        hw = hp + HR @ (rest + V(f[:3]) - r.at('hips'))
        limb(p, ('thigh' + s, 'shin' + s, 'foot' + s), w * (1 - fh) + hw * fh, V(pole) * (1 - fh) + HR @ V(pole) * fh, 1, turn(F, HR @ F, fh))
    p.rot('cape', k['cp'][0]).sym('cape1', k['cp'][1]).sym('cape2', k['cp'][2])
    p.rot('scarf0', float(k['sc'][0])).rot('scarf1', float(k['sc'][1])).rot('tail0', float(k['tl'][0]))
    return lids(r, p, *[float(k['lid'][0])] * 2)


def plus(k, **kw):
    """k with amounts added."""
    return {**k, **{n: V(np.atleast_1d(k[n])) + V(np.atleast_1d(v)) for n, v in kw.items()}}


def cut(*marks):
    """Swing marks (t, K, blade direction): each gets the edge that leads along the blade's own path."""
    B = [V(m[2]) / np.linalg.norm(m[2]) for m in marks]
    out = []
    for i, (t, k, _) in enumerate(marks):
        way = B[min(i + 1, len(B) - 1)] - B[max(i - 1, 0)]
        out.append((t, {**k, 'Rb': B[i], 'Re': way - B[i] * (way @ B[i])}))
    return out


def shared_keys(times, vals, tol):
    """In place of glb's own thinning, which gives every track times of its own: the widest even spacing that stays within
    twice tol, so a clip's tracks share a few lists of times. Twenty clips weigh a fifth less for it."""
    n = len(times)
    for gap in (12, 8, 6, 4, 3, 2) if n > 12 else ():
        keep = np.unique([*range(0, n, gap), n - 1])
        near = np.stack([np.interp(times, times[keep], c) for c in vals[keep].T], 1)
        if np.abs(near - vals).max() < tol * 2:
            return keep
    return np.arange(n)


glb._thin = shared_keys


def clips(r):
    out = []

    def add(name, seconds, fn, loop=False, fps=30):
        rigging.FPS = fps
        out.append(bake(r, name, seconds, lambda t: solve(r, fn(t)), loop))
        rigging.FPS = 30

    # --- Standing and going ---------------------------------------------------------------------------------------------
    def idle(t):
        b, w = wave(t, 2), wave(t, 1)
        look = keys(t, (0, 0), (0.24, 0), (0.36, 1), (0.52, 1), (0.66, -0.5), (0.80, -0.5), (0.94, 0), (1, 0))
        k = plus(IDLE, h=(0.008 * w, 0.004 * b, 0), hr=(0, 1.5 * w, 0.8 * w), sp=(-0.7 * b, 0, -0.8 * w), ch=(-1.4 * b, 2 * look, -0.4 * w), hd=(1.2 * b - 3 * abs(look), 20 * look, -3 * look),
                 R=(0, 0.005 * b, 0.004 * w), Rb=(0.02 * w, 0.03 * w, 0), L=(0, 0.004 * b, 0.003 * b))
        k['lid'] = (blink(t, 4.0, 1.05, 2.45, 3.3),)
        return k

    def going(t, mps, seconds, stance, lift, bob, sway, roll, twist, toe):
        """Hips, feet and the counter-turning chest of a gait."""
        stride = mps * seconds * stance
        s1, c1 = wave(t, 1, 0.05), wave(t, 1, 0.25)
        k = dict(h=V(sway * s1, -bob * (1 + np.cos(4 * np.pi * (t - stance / 2 + 0.02))) , 0), hr=V(0, -twist * c1, roll * s1), sp=V(0, twist * 0.8 * c1, -roll * 0.6 * s1), ch=V(0, twist * 1.2 * c1, -roll * 0.5 * s1))
        for n, ph in (('fl', t), ('fr', t + 0.5)):
            z, y, pitch, planted = step(ph, stride, lift, stance)
            k[n] = V(0, 0 if planted else y - np.sin(np.radians(max(pitch, 0))) * 0.10 * 0, z, pitch, toe)
        return k

    def walk(t):
        g = going(t, WALK_MPS, WALK_S, WALK_STANCE, 0.075, 0.018, 0.016, 3.5, 8, 7)
        sw = np.cos(2 * np.pi * (t - 0.03))            # +1 with the left foot ahead: the right hand is ahead too
        k = K(**g, hd=V(-2 + 1.2 * wave(t, 2, 0.2), -4 * wave(t, 1, 0.25), 1.5 * wave(t, 1)), nk=(3, 0, 0),
              R=(-0.350, 0.815 + 0.02 * abs(sw), 0.090 + 0.110 * sw), Rb=(-0.26, -0.20 + 0.10 * sw, 0.93), Re=(0, -1, -0.2),
              L=(0.340, 0.835 + 0.03 * abs(sw), 0.050 - 0.170 * sw), Lf=(0.02, -1, 0.10 - 0.35 * sw), Lm=(-1, 0, -0.15), Lc=(0.62,), Lp=(0.6, -0.1, -1), kl=(0.12, 0, 1), kr=(-0.12, 0, 1),
              cp=(11 + 2 * wave(t, 2, 0.1), 0, 0))
        k['h'] = k['h'] + V(0, -0.030, 0)
        k['sp'], k['ch'] = k['sp'] + V(3, 0, 0), k['ch'] + V(1 + 1.2 * wave(t, 2, 0.2), 0, 0)
        k['lid'] = (blink(t, WALK_S, 0.5),)
        return k

    def run(t):
        g = going(t, RUN_MPS, RUN_S, RUN_STANCE, 0.30, 0.030, 0.010, 4, 13, 4)
        sw = np.cos(2 * np.pi * (t - 0.06))
        up, dn = max(sw, 0), max(-sw, 0)
        k = K(**g, nk=(-8, 0, 0), hd=V(-13 + 2 * wave(t, 2, 0.3), -5 * wave(t, 1, 0.25), 2 * wave(t, 1)),
              R=(-0.325 + 0.05 * up, 0.965 + 0.09 * up, 0.075 + 0.205 * sw), Rb=(-0.34, 0.05 + 0.42 * sw, 0.9), Re=(0, -1, 0.1), Rp=(-0.7, 0.1, -1),
              L=(0.290 - 0.08 * dn, 0.985 + 0.14 * dn - 0.02 * up, 0.050 - 0.215 * sw), Lf=(-0.25 * dn, -0.15 + 0.75 * dn - 0.30 * up, 0.9), Lm=(-1, 0, -0.1), Lc=(1,), Lp=(0.6, 0.1, -1),
              kl=(0.08, 0, 1), kr=(-0.08, 0, 1), cp=(50 + 5 * wave(t, 2, 0.1), 14 + 10 * wave(t, 2, 0.4), 0), tl=(28,))
        k['h'] = k['h'] + V(0, -0.035, 0)
        k['hr'], k['sp'], k['ch'] = k['hr'] + V(12, 0, 0), k['sp'] + V(8, 0, 0), k['ch'] + V(5 + 2 * wave(t, 2, 0.2), 0, 0)
        return k

    # --- Water and air --------------------------------------------------------------------------------------------------
    PRONE = K(h=(0, -0.06, -0.12), hr=(64, 0, 0), sp=(4, 0, 0), ch=(-4, 0, 0), nk=(-22, 0, 0), hd=(-34, 0, 0), fh=(1,), kl=(0.3, 0, 1), kr=(-0.3, 0, 1), Rp=(-1, -0.5, -0.3), Lp=(1, -0.5, -0.3), Lc=(0.05,),
              cp=(14, 0, 0), sc=(30, 0))

    def swim(t):
        stroke = play([(0.0, K(PRONE, L=(0.10, 1.60, 0.13), Lf=(-0.05, 1, 0.05), Lm=(0.6, 0, 0.8), R=(-0.12, 1.66, 0.14), Rb=(-0.92, 0.36, 0.1), Re=(0.36, 0.92, 0))),
                       (0.36, K(PRONE, L=(0.44, 1.38, 0.12), Lf=(0.75, 0.6, 0.2), Lm=(0.45, -0.6, 0.6), R=(-0.48, 1.40, 0.10), Rb=(-0.80, -0.45, 0.35), Re=(-0.45, 0.88, 0.1))),
                       (0.58, K(PRONE, L=(0.24, 1.08, 0.20), Lf=(-0.5, 0.75, 0.3), Lm=(-0.6, -0.5, 0.2), R=(-0.30, 1.12, 0.20), Rb=(-0.95, 0.10, 0.25), Re=(0.1, 0.95, 0.3))),
                       (0.78, K(PRONE, L=(0.10, 1.30, 0.19), Lf=(-0.15, 1, 0.1), Lm=(0, -0.2, 1), R=(-0.14, 1.36, 0.19), Rb=(-0.95, 0.25, 0.15), Re=(0.25, 0.95, 0.1)))], True)(t)
        lift = np.exp(-((t - 0.52) / 0.16) ** 2)
        kick = 2 * np.pi * t
        k = plus(stroke, h=(0, 0.030 * lift, 0), hr=(-8 * lift, 0, 0), ch=(-10 * lift, 0, 0), hd=(-3 * lift, 0, 0), cp=(6 * np.sin(kick), 0, 0))
        for n, ph in (('fl', 0), ('fr', np.pi)):
            a = np.sin(2 * kick + ph)
            k[n] = V(0, 0.035 + 0.02 * a, -0.03 + 0.125 * a, 52 + 14 * np.cos(2 * kick + ph), 4)
        return k

    AIR = K(h=(0, 0.03, 0), hr=(8, -6, 0), sp=(3, 0, 0), ch=(-4, 6, 0), hd=(3, 0, 0), R=(-0.480, 1.130, 0.070), Rb=(-0.58, 0.30, 0.76), Re=(-0.15, -1, 0.25), L=(0.420, 1.235, 0.020), Lf=(0.80, 0.05, 0.50), Lm=(-0.1, -1, 0.1), Lc=(0.15,),
            Lp=(0.3, -1, -0.5), Rp=(-0.3, -1, -0.5), fl=(0.01, 0.24, 0.170, 16, 6), fr=(-0.02, 0.09, -0.200, 48, 12), cp=(58, 14, 0), sc=(-55, 0), tl=(30,))
    jump = play([(0, IDLE), (0.36, K(h=(0, -0.150, -0.02), hr=(18, -6, 0), sp=(12, 0, 0), ch=(10, 4, 0), hd=(-24, 2, 0), R=(-0.40, 0.830, -0.080), Rb=(-0.35, -0.10, 0.9), L=(0.330, 0.85, -0.130), Lf=(0.1, -0.9, -0.4), Lm=(-1, 0, 0), Lc=(0.5,))),
                 (0.66, K(AIR, h=(0, 0.055, 0.02), hr=(4, -6, 0), fl=(0.02, 0.05, 0.04, 34, 10), fr=(-0.03, 0.02, -0.09, 52, 20), cp=(-4, 0, 0), sc=(0, 0), hd=(-8, 0, 0))), (1, AIR)])

    def fall(t):
        a, b = wave(t, 1), wave(t, 1, 0.25)
        return plus(AIR, R=(0, 0.022 * a, 0.012 * b), L=(0, 0.026 * a, 0.014 * b), Rb=(0, 0.10 * a, 0), sp=(0, 0, 1.5 * b), fl=(0, 0.025 * b, 0.03 * a, 0, 0), fr=(0, 0.02 * b, -0.03 * a, 4 * a, 0), cp=(5 * a, 8 * b, 0))

    CROUCH = K(h=(0.01, -0.270, -0.04), hr=(20, -8, 0), sp=(14, 2, 0), ch=(8, 6, 0), hd=(-26, 2, 2), R=(-0.460, 0.930, 0.050), Rb=(-0.62, 0.02, 0.75), Re=(-0.1, -1, 0), L=(0.300, 0.900, 0.250), Lf=(0.30, -0.8, 0.5), Lm=(-0.2, -0.5, -0.9), Lc=(0.2,),
               fl=(0.06, 0, 0.100, 0, 14), fr=(-0.07, 0, -0.110, 14, 28), cp=(26, 0, 0))
    land = play([(0, AIR), (0.14, K(AIR, h=(0, -0.02, 0), fl=(0.05, 0, 0.09, 8, 12), fr=(-0.06, 0, -0.10, 24, 24))), (0.42, CROUCH), (1, IDLE)])

    # --- The blade ------------------------------------------------------------------------------------------------------
    STANCE = dict(fl=(0.075, 0, 0.220, 0, 8), fr=(-0.095, 0, -0.215, 14, 46), kl=(0.15, 0, 1), kr=(-0.35, 0, 1))
    GUARD = dict(L=(0.300, 0.990, 0.140), Lf=(-0.35, 0.35, 0.85), Lm=(-0.7, -0.3, -0.3), Lc=(0.9,), Lp=(0.9, -0.5, -0.8))    # the off arm, tucked for balance
    BACK = dict(L=(0.390, 0.980, -0.120), Lf=(0.55, -0.55, -0.45), Lm=(-0.4, -0.5, -0.6), Lc=(0.5,), Lp=(0.7, 0.2, -1))      # thrown behind by the blow

    # The end of one cut is the start of the next: the fist has already turned over for the way back.
    LEFT = K(**STANCE, **BACK, h=(0.040, -0.125, 0.075), hr=(5, 16, 0), sp=(8, 18, 2), ch=(9, 30, 5), nk=(0, -18, 0), hd=(-14, -32, -2), R=(0.115, 0.985, 0.300), Rb=(0.88, 0.10, 0.46), Re=(-0.46, 0.1, 0.88), Rp=(-0.8, -0.8, 0.1), cp=(6, 0, 0))
    s1 = K(LEFT, Rp=(-0.8, -0.7, -0.2))
    swing1 = play([(0, IDLE), *cut(
        (0.22, K(**STANCE, **GUARD, h=(-0.050, -0.085, -0.045), hr=(0, -20, 0), sp=(-3, -20, -3), ch=(-6, -28, -6), nk=(0, 18, 0), hd=(6, 36, 3), R=(-0.400, 1.225, -0.010), Rp=(-0.7, -0.9, -0.5)), (-0.52, 0.50, -0.70)),
        (0.36, K(s1, h=(-0.010, -0.095, 0.010), hr=(1, -8, 0), sp=(1, -4, 0), ch=(0, -6, 0), nk=(0, 4, 0), hd=(0, 10, 0), R=(-0.430, 1.190, 0.160)), (-0.95, 0.24, 0.16)),
        (0.46, K(s1, hr=(2, 6, 0), sp=(3, 6, 0), ch=(3, 8, 2), nk=(0, -6, 0), hd=(-3, -10, 0), R=(-0.250, 1.120, 0.360)), (-0.55, 0.06, 0.84)),
        (0.56, K(s1, R=(-0.020, 1.050, 0.385)), (0.28, -0.08, 0.96)),
        (0.70, K(s1, h=(0.046, -0.130, 0.082), ch=(10, 37, 6), hd=(-15, -38, -2), R=(0.120, 0.985, 0.305)), (0.90, -0.16, 0.40)),
    ), (1, LEFT)])

    RIGHT = K(**STANCE, h=(-0.030, -0.095, 0.030), hr=(0, -14, 0), sp=(-2, -16, -3), ch=(-6, -26, -6), nk=(0, 14, 0), hd=(4, 34, 4), Rp=(-0.5, -0.9, -0.3), L=(0.260, 1.010, 0.240), Lf=(-0.2, 0.5, 0.85), Lm=(-0.6, -0.5, 0), Lc=(0.9,), Lp=(0.9, -0.5, -0.8), cp=(6, 0, 0))
    s2 = K(RIGHT)
    swing2 = play([(0, LEFT), *cut(
        (0.12, K(LEFT, ch=(10, 36, 6), R=(0.130, 1.000, 0.280)), (0.96, 0.02, 0.26)),
        (0.24, K(LEFT, hr=(2, 8, 0), sp=(3, 8, 0), ch=(3, 14, 0), nk=(0, -6, 0), hd=(-4, -12, 0), R=(-0.010, 1.090, 0.385)), (0.72, 0.06, 0.69)),
        (0.34, K(s2, hr=(1, 0, 0), sp=(1, 0, 0), ch=(0, 0, 0), nk=(0, 0, 0), hd=(-2, 2, 0), R=(-0.240, 1.170, 0.390)), (0.05, 0.16, 0.98)),
        (0.44, K(s2, R=(-0.440, 1.230, 0.250)), (-0.76, 0.28, 0.58)),
        (0.56, K(s2, ch=(-8, -33, -7), R=(-0.480, 1.250, 0.090)), (-0.90, 0.40, -0.12)),
    ), (0.66, K(s2, ch=(-8, -32, -7), R=(-0.480, 1.235, 0.090), Rb=(-0.88, 0.42, -0.20), Re=(-0.2, 0.05, -0.95))), (1, IDLE)])

    # Overhead: up on the toes, then the whole weight behind the edge.
    DOWN = K(**STANCE, **BACK, h=(0.0, -0.165, 0.090), hr=(14, 6, 0), sp=(14, 2, 0), ch=(14, 2, 2), nk=(-8, 0, 0), hd=(-22, -2, 0), R=(-0.090, 0.960, 0.400), Rp=(-0.9, -0.6, -0.1), cp=(-6, 0, 0))
    DOWN['fr'], DOWN['fl'] = (-0.065, 0, -0.230, 34, 30), (0.050, 0, 0.240, 0, 8)
    HIGH = K(**STANCE, h=(-0.010, 0.012, -0.010), hr=(-6, -10, 0), sp=(-7, -5, 0), ch=(-8, -8, -4), hd=(10, 14, 0), R=(-0.275, 1.490, -0.010), Rp=(-0.8, -0.2, 0.7), L=(0.260, 1.330, 0.270), Lf=(0.1, 0.8, 0.6), Lm=(-0.2, -0.5, 0.8), Lc=(0.4,), Lp=(0.8, -0.8, -0.3), cp=(10, 0, 0))
    HIGH['fl'], HIGH['fr'] = (0.03, 0.03, 0.09, 20, 8), (-0.05, 0, -0.10, 30, 34)
    swing3 = play([(0, IDLE), (0.14, K(HIGH, h=(0, -0.03, 0), R=(-0.370, 1.230, 0.180), Rb=(-0.30, 0.86, 0.35), Re=(0.1, 0.35, -0.9), Rp=(-0.9, -0.6, -0.4))), *cut(
        (0.32, HIGH, (-0.10, 0.58, -0.80)),
        (0.42, K(HIGH, h=(0, -0.03, 0.03), hr=(2, 0, 0), sp=(0, 0, 0), ch=(0, 0, 0), hd=(0, 4, 0), R=(-0.255, 1.490, 0.200)), (-0.10, 0.99, 0.10)),
        (0.50, K(DOWN, h=(0, -0.10, 0.07), R=(-0.150, 1.260, 0.400)), (-0.06, 0.45, 0.90)),
        (0.58, DOWN, (0.0, -0.42, 0.90)),
        (0.64, K(DOWN, h=(0.0, -0.175, 0.095), R=(-0.075, 0.900, 0.360)), (0.02, -0.60, 0.78))),
        (0.76, K(DOWN, R=(-0.080, 0.905, 0.365), Rb=(0.02, -0.56, 0.80), Re=(0, -0.80, -0.56))), (1, IDLE)])

    COIL = K(h=(-0.070, -0.165, -0.075), hr=(4, -26, 0), sp=(2, -16, 0), ch=(0, -26, -6), nk=(0, 22, 0), hd=(0, 34, 2), fl=(0.075, 0, 0.300, 0, 6), fr=(-0.110, 0, -0.230, 0, 58), kl=(0.15, 0, 1), kr=(-0.6, 0, 1),
             R=(-0.330, 1.330, -0.050), Rb=(-0.42, 0.42, -0.80), Re=(-0.2, 0.85, 0.5), Rp=(-0.8, -0.3, -0.4), L=(0.060, 1.170, 0.400), Lf=(-0.2, 0.35, 0.9), Lm=(-0.2, -0.9, 0.3), Lc=(0.05,), Lp=(0.9, -0.6, -0.1), cp=(4, 0, 0))

    charge = play([(0, IDLE), (0.40, K(COIL, h=(-0.02, -0.07, -0.03), R=(-0.430, 1.130, 0.060), Rb=(-0.72, 0.62, 0.05), Re=(-0.3, -0.2, -0.9))), (0.80, K(COIL, h=(-0.060, -0.140, -0.066), ch=(0, -29, -6))), (1, COIL)])
    LOW = K(**BACK, h=(0.050, -0.210, 0.100), hr=(12, 26, 0), sp=(12, 14, 0), ch=(12, 24, 6), nk=(-6, -16, 0), hd=(-18, -30, 0), fl=(0.060, 0, 0.270, 0, 14), fr=(-0.090, 0, -0.260, 40, 30), kl=(0.2, 0, 1), kr=(-0.2, 0, 1),
            R=(0.055, 0.935, 0.405), Rp=(-0.8, -0.7, 0.0), cp=(-2, 0, 0))
    heavy = play([(0, COIL), *cut(
        (0.10, K(COIL, h=(-0.058, -0.110, -0.060), hd=(0, 38, 2), R=(-0.320, 1.390, -0.050)), (-0.40, 0.50, -0.76)),
        (0.20, K(COIL, h=(-0.01, -0.10, 0.02), hr=(4, -4, 0), sp=(2, -4, 0), ch=(0, -8, 0), nk=(0, 6, 0), hd=(-2, 8, 0), R=(-0.350, 1.440, 0.170), Rp=(-0.8, -0.6, 0.1), L=(0.30, 1.08, 0.20)), (-0.52, 0.84, 0.10)),
        (0.28, K(LOW, h=(0.03, -0.15, 0.07), hr=(8, 10, 0), sp=(8, 6, 0), ch=(8, 8, 2), nk=(-4, -6, 0), hd=(-12, -10, 0), R=(-0.200, 1.210, 0.390)), (-0.26, 0.40, 0.87)),
        (0.36, K(LOW, R=(-0.030, 0.960, 0.400)), (0.30, -0.32, 0.88)),
        (0.46, K(LOW, h=(0.054, -0.225, 0.105), ch=(13, 28, 6)), (0.80, -0.50, 0.30))),
        (0.62, K(LOW, h=(0.052, -0.215, 0.100), R=(0.045, 0.940, 0.405), Rb=(0.84, -0.36, 0.40), Re=(0.30, 0.0, -0.95))), (0.76, K({**IDLE, **BACK}, R=(-0.110, 0.960, 0.400), Rb=(0.42, -0.12, 0.90), Re=(0, -1, -0.2), h=(0.03, -0.12, 0.05), ch=(6, 8, 0), hd=(-6, -4, 0))), (0.88, K(R=(-0.300, 0.880, 0.280), Rb=(-0.05, -0.20, 0.95), h=(0.02, -0.06, 0.02))), (1, IDLE)])

    THRUST = K(**STANCE, h=(0.000, -0.080, 0.070), hr=(4, -10, 0), sp=(4, -10, 0), ch=(4, -20, 0), nk=(0, 12, 0), hd=(-6, 26, 0), L=(0.085, 1.235, 0.425), Lf=(-0.10, 0.92, 0.10), Lm=(0, -0.1, 1), Lc=(-0.05,), Lp=(0.8, -0.8, -0.2),
               R=(-0.420, 0.860, -0.040), Rb=(-0.55, -0.35, 0.72), cp=(12, 0, 0))
    cast = play([(0, IDLE), (0.24, K(**STANCE, h=(0.010, -0.050, -0.030), hr=(0, 14, 0), sp=(-2, 12, 0), ch=(-3, 18, 0), nk=(0, -10, 0), hd=(2, -22, 0), L=(0.300, 1.090, 0.030), Lf=(-0.1, 0.85, 0.45), Lm=(-0.5, -0.4, 0.8), Lc=(0.9,), Lp=(0.8, -0.6, -1), R=(-0.380, 0.900, 0.160))),
                 (0.44, THRUST), (0.64, K(THRUST, h=(0, -0.074, 0.062), L=(0.085, 1.240, 0.410), Lc=(0.0,))), (1, IDLE)])

    # --- Trouble --------------------------------------------------------------------------------------------------------
    hurt = play([(0, IDLE), (0.22, K(h=(-0.010, -0.075, -0.075), hr=(-9, -18, 0), sp=(-8, -6, 0), ch=(-12, -10, 4), nk=(8, 0, 0), hd=(16, 8, 10), R=(-0.440, 0.960, 0.030), Rb=(-0.60, 0.10, 0.78), Re=(0, -1, 0.1), L=(0.230, 1.060, 0.270), Lf=(-0.6, 0.6, 0.4), Lm=(-0.3, -0.2, -0.9), Lc=(0.5,),
                                          fr=(-0.06, 0, -0.17, 8, 36), lid=(1,), cp=(-6, 0, 0))), (0.50, K(h=(0, -0.055, -0.045), hr=(-3, -14, 0), ch=(2, 0, 3), hd=(6, 6, 6), fr=(-0.05, 0, -0.12, 4, 34), R=(-0.400, 0.880, 0.060), lid=(1,))), (0.70, K(h=(0.01, -0.035, -0.02), lid=(0,))), (1, IDLE)])

    # A roll over the right shoulder. The blade is held out along the axis it turns about, so it never digs in.
    BALL = K(hr=(180, 0, 0), sp=(38, 0, 0), ch=(36, 0, 0), nk=(28, 0, 0), hd=(26, 0, 0), fh=(1,), fl=(0.02, 0.36, 0.20, 30, 0), fr=(-0.02, 0.33, 0.17, 30, 0), kl=(0.2, 0, 1), kr=(-0.2, 0, 1),
             R=(-0.400, 0.980, 0.260), Rb=(-0.97, 0.05, 0.10), Re=(0.1, -0.1, 0.97), L=(0.230, 0.900, 0.330), Lf=(-0.7, -0.4, 0.4), Lm=(-0.3, -0.5, -0.8), Lc=(0.8,), cp=(-6, 0, 0), lid=(1,))
    TILT = 14
    dodge = play([(0, IDLE), (0.15, K(BALL, h=(0, -0.250, 0.06), hr=(42, 0, TILT * 0.4), sp=(24, 0, 0), ch=(20, 0, 0), nk=(4, 0, 0), hd=(2, 0, 0), fh=(0,), fl=(0.03, 0, 0.08, 10, 8), fr=(-0.03, 0, -0.14, 46, 12), L=(0.17, 1.00, 0.44), Lf=(-0.4, 0.2, 0.8), Lm=(0, -1, 0.2), Lc=(0.2,), lid=(0,))),
                  (0.26, K(BALL, h=(0, 0.045, 0.05), hr=(92, 0, TILT))), (0.38, K(BALL, h=(0, -0.060, 0.03), hr=(150, 0, TILT))), (0.54, K(BALL, h=(0, -0.330, 0.0), hr=(222, 0, TILT))),
                  (0.70, K(BALL, h=(0, -0.510, -0.02), hr=(296, 0, TILT * 0.5), sp=(30, 0, 0), ch=(28, 0, 0), hd=(14, 0, 0))),
                  (0.84, K(CROUCH, h=(0, -0.350, -0.06), hr=(380, 0, 0), sp=(24, 0, 0), fh=(0,), lid=(0,))), (1, plus(IDLE, hr=(360, 0, 0)))])

    LIE = K(h=(0.02, -0.655, -0.200), hr=(-86, 0, 4), sp=(2, 0, 2), ch=(4, 0, 3), nk=(10, 0, 0), hd=(8, 24, 6), R=(-0.440, 1.010, -0.050), Rb=(-0.62, -0.78, 0.0), Re=(-0.78, 0.62, 0.0), Rp=(-1, 0.0, 0.25), L=(0.400, 1.290, -0.080), Lf=(0.55, 0.80, 0.0), Lm=(0, 0.1, 1), Lc=(0.45,), Lp=(1, -0.6, 0.3),
            fl=(0.05, 0, 0.300, -18, 20), fr=(-0.08, 0, 0.440, -64, 34), kl=(0.35, 1, 0.5), kr=(-0.5, 1, 0.2), cp=(-7, -4, -2), sc=(-20, 0), tl=(-12,), lid=(1,))
    down = play([(0, IDLE), (0.14, K(h=(0, -0.09, -0.07), hr=(-12, -10, 0), sp=(-10, 0, 0), ch=(-12, 0, 4), hd=(14, 6, 6), R=(-0.460, 1.05, 0.10), Rb=(-0.75, 0.15, 0.6), L=(0.36, 1.15, 0.20), Lf=(0.5, 0.6, 0.5), Lm=(-0.2, -0.3, 0.9), Lc=(0.2,), fr=(-0.06, 0, -0.13, 6, 34), lid=(1,), cp=(6, 0, 0))),
                 (0.36, K(LIE, h=(0.01, -0.42, -0.18), hr=(-24, -6, 2), sp=(8, 0, 0), ch=(8, 0, 2), hd=(-4, 8, 4), R=(-0.470, 1.02, 0.08), Rb=(-0.85, 0.0, 0.4), Re=(-0.4, -0.3, -0.9), L=(0.42, 1.10, -0.02), fl=(0.03, 0, 0.12, -6, 14), fr=(-0.05, 0, 0.02, 0, 30), kl=(0.3, 0.3, 1), kr=(-0.4, 0.3, 1), cp=(48, 30, 20), tl=(10,))),
                 (0.52, K(LIE, h=(0.02, -0.655, -0.20), hr=(-46, -2, 3), sp=(12, 0, 0), ch=(12, 0, 2), hd=(-14, 10, 4), fl=(0.05, 0.05, 0.24, -26, 18), fr=(-0.07, 0.04, 0.32, -50, 32), cp=(52, 34, 22))),
                 (0.70, K(LIE, hd=(-8, 20, 6))), (0.79, K(LIE, h=(0.02, -0.640, -0.20), hr=(-80, 0, 4), ch=(4, 0, 3), hd=(6, 22, 6))), (0.90, LIE), (1, LIE)])

    # --- With friends ---------------------------------------------------------------------------------------------------
    HELLO = K(h=(-0.022, -0.012, 0), hr=(0, -4, -3), sp=(-2, 2, 3), ch=(-4, 2, 5), hd=(-3, 0, -8), L=(0.420, 1.485, 0.110), Lf=(0.15, 1, 0.05), Lm=(-0.05, -0.05, 1), Lc=(-0.02,), Lp=(0.8, -0.8, -0.1))

    def greet(t):
        k = play([(0, IDLE), (0.10, K(L=(0.330, 1.120, 0.260), Lf=(0.2, 0.6, 0.7), Lm=(-0.6, 0, 0.6), Lc=(0.5,))), (0.24, plus(HELLO, L=(0, 0.02, 0))), (0.32, HELLO), (0.74, HELLO), (0.88, K(L=(0.340, 1.080, 0.240), Lf=(0.1, 0.4, 0.9), Lm=(-0.8, 0, 0.3), Lc=(0.5,))), (1, IDLE)])(t)
        f = wave(t, 5, 0.0) * keys(t, (0.20, 0), (0.30, 1), (0.68, 1), (0.80, 0))
        k = plus(k, L=(0.060 * f, -0.010 * abs(f), 0), ch=(0, 0, 1.5 * f), hd=(0, 0, -2 * f))
        k['Lf'] = V(k['Lf']) + V(0.32 * f, 0, 0)
        k['lid'] = (keys(t, (0.34, 0), (0.38, 1), (0.60, 1), (0.65, 0)),)
        return k

    DIP = K(h=(0, -0.190, -0.02), hr=(14, -4, 0), sp=(10, 0, 0), ch=(8, 0, 0), hd=(-18, 0, 0), R=(-0.390, 0.900, 0.120), Rb=(-0.50, 0.30, 0.80), Re=(0, -1, 0.3), L=(0.290, 0.900, 0.130), Lf=(-0.1, -0.2, 1), Lm=(-1, 0, 0), Lc=(1,), fl=(0.03, 0, 0.03, 0, 14), fr=(-0.05, 0, -0.03, 0, 24), cp=(8, 0, 0))
    UP = K(h=(0, 0.215, 0.0), hr=(-4, -6, 0), sp=(-6, 0, 3), ch=(-9, -6, 8), hd=(-4, 6, -6), R=(-0.300, 1.665, 0.040), Rb=(-0.16, 0.95, -0.24), Re=(0.1, 0.24, 0.95), Rp=(-1, -0.3, 0.1), L=(0.250, 1.080, 0.200), Lf=(-0.35, 0.75, 0.5), Lm=(-0.6, 0.1, -0.7), Lc=(1,), Lp=(0.8, -0.8, -0.8),
           fl=(0.02, 0.215, 0.05, 40, 12), fr=(-0.03, 0.290, -0.16, 62, 20), cp=(16, 0, 0), lid=(1,))
    PROUD = K(UP, h=(0.01, -0.02, 0), hr=(0, -6, 0), fl=IDLE['fl'], fr=IDLE['fr'], sp=(-3, 0, 2), ch=(-5, -4, 5), cp=(4, 0, 0))
    cheer = play([(0, IDLE), (0.15, DIP), (0.24, K(UP, h=(0, 0.06, 0), R=(-0.340, 1.340, 0.220), Rb=(-0.35, 0.85, 0.38), Re=(0.1, -0.4, 0.9), fl=(0.02, 0.03, 0.03, 46, 12), fr=(-0.04, 0.03, -0.06, 52, 20), cp=(-6, 0, 0))), (0.34, UP), (0.45, K(UP, h=(0, 0.04, 0), fl=(0.03, 0.01, 0.03, 34, 12), fr=(-0.05, 0.02, -0.04, 38, 22), cp=(34, 0, 0))),
                  (0.52, K(PROUD, h=(0.0, -0.115, 0), hr=(6, -6, 0), R=(-0.310, 1.560, 0.060))), (0.64, K(PROUD, R=(-0.295, 1.670, 0.040))), (0.76, K(PROUD, h=(0.01, -0.03, 0))), (0.90, K(R=(-0.390, 1.05, 0.22), Rb=(-0.40, 0.45, 0.75), Re=(0, -0.85, 0.5))), (1, IDLE)])

    SEAT = K(h=(0, -0.675, -0.120), hr=(-14, 0, 0), sp=(10, 0, 0), ch=(9, 4, 0), nk=(0, 0, 0), hd=(-6, 4, 3), fl=(0.030, 0, 0.300, 0, 14), fr=(0.080, 0.0, 0.250, 6, 62), kl=(0.20, 1.0, 0.5), kr=(-1, 0.35, 0.35),
             R=(-0.375, 0.870, 0.190), Rb=(-0.40, -0.12, 0.90), Re=(-0.1, -1, -0.15), Rp=(-0.9, 0.1, -0.8), L=(0.165, 1.075, 0.330), Lf=(-0.35, -0.75, 0.55), Lm=(-0.2, -0.5, -0.8), Lc=(0.35,), Lp=(1, -0.4, -0.2), cp=(32, 34, 24), tl=(0,))

    def sit(t):
        b, w = wave(t, 1), wave(t, 1, 0.2)
        k = plus(SEAT, h=(0.004 * w, 0.001 * b, 0), sp=(-0.8 * b, 0, 1.2 * w), ch=(-1.6 * b, 2 * w, 0), hd=(1.4 * b, -7 * w, 2 * b), L=(0, 0.004 * b, 0))
        k['lid'] = (blink(t, 3.0, 0.9, 2.2),)
        return k

    MOUNT = K(h=(0, 0, 0), hr=(8, 0, 0), sp=(8, 0, 0), ch=(4, 0, 0), nk=(-6, 0, 0), hd=(-12, 0, 0), fl=(0.265, 0.150, 0.020, -8, 14), fr=(-0.265, 0.150, 0.020, -8, 14), kl=(0.75, 0, 1), kr=(-0.75, 0, 1),
              R=(-0.215, 0.960, 0.330), Rb=(-0.42, 0.52, 0.74), Re=(0.0, -0.8, 0.58), Rp=(-1, -0.3, -0.6), L=(0.150, 0.985, 0.330), Lf=(-0.25, -0.15, 0.95), Lm=(-0.35, -0.9, -0.2), Lc=(1,), Lp=(1, -0.3, -0.6), cp=(28, 0, 0))

    def ride(t):
        a, b = wave(t, 1), wave(t, 1, -0.12)
        return plus(MOUNT, h=(0, 0.030 * a, 0.012 * b), hr=(-5 * a, 0, 0), sp=(3 * b, 0, 0), ch=(4 * b, 0, 0), hd=(-3 * b, 0, 0), R=(0, -0.015 * b, 0.014 * b), L=(0, -0.018 * b, 0.016 * b), Rb=(0, 0.06 * b, 0),
                    fl=(0, 0.018 * a, -0.012 * b, 3 * b, 0), fr=(0, 0.018 * a, -0.012 * b, 3 * b, 0), cp=(8 * b, 0, 0))

    for name, seconds, fn, loop in (('idle', 4.0, idle, True), ('walk', WALK_S, walk, True), ('run', RUN_S, run, True), ('swim', 1.2, swim, True), ('jump', 0.4, jump, False), ('fall', 0.8, fall, True), ('land', 0.3, land, False)):
        add(name, seconds, fn, loop)
    for name, seconds, fn in (('swing1', 0.35, swing1), ('swing2', 0.35, swing2), ('swing3', 0.5, swing3), ('charge', 0.6, charge), ('heavy', 0.55, heavy)):
        add(name, seconds, fn, fps=30 if name == 'charge' else 40)
    for name, seconds, fn, loop in (('cast', 0.4, cast, False), ('hurt', 0.35, hurt, False), ('dodge', 0.45, dodge, False), ('down', 0.9, down, False), ('wave', 1.6, greet, False), ('cheer', 1.4, cheer, False), ('sit', 3.0, sit, True), ('ride', 1.0, ride, True)):
        add(name, seconds, fn, loop)
    return out
