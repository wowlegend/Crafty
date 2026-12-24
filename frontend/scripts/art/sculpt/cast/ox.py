"""The Ox (mob type cow): a mountain of wool on neat little hind legs. A hump and a mantle that hang nearly to its knees,
horns wider than it is, one of them chipped, kind eyes under a long pale fringe, a beard. It grazes, and it can be tamed."""
import fur
import numpy as np
from scipy.spatial.transform import Rotation

from _beast import Beast, ease
from build import Character
from rig import bake, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, both, cone, curve, ell, plane, rot, shift, smin

HIDE, HIDE_DEEP, WOOL, WOOL_DEEP, WOOL_LIT, CREAM = '#A2582F', '#7E4229', '#B96B38', '#8F4C2C', '#DDA25E', '#F0D9AE'
NOSE, HORN, HORN_TIP, HOOF, EYE = '#C98F80', '#EADDBB', '#6B5548', '#5B4B48', '#2A1B1C'
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 0.9, 1.4, 4.0, 0.62


# --- Shared with the boar ---------------------------------------------------------------------------------------------
def lock(sh, a, b, c, w, colour, bone, face=None, k=0.012, tip=0.12, n=3, fat=0.6, root=0.75):
    """A hank of hair from a by b to its tip at c, w wide, flat toward `face`."""
    return sh.add(curve([a, b, c], (w * root, w, w * 0.72, w * tip), n, None if face is None else (V(face), fat)), colour, bone, k)



def grain(p):
    """The way the coat lies: back and down, straight down the legs."""
    leg = np.clip((.45 - p[:, 1]) / .15, 0, 1)[:, None]
    side = np.clip(np.abs(p[:, :1]) / .2, 0, 1)
    return (1 - leg) * np.hstack([0 * side, -.35 - .75 * side, -1 + .3 * side]) + leg * [0, -1, -.1]


def pelt(sh, under, spots, flow, length, width, colour, bone, lift=0.03, seed=1, k=0.012, sym=True, **cut):
    """Locks laid like shingles on the prims `under`: from each spot (projected outward from inside) along flow(p)."""
    rng = np.random.default_rng(seed)

    def surf(p):
        d = under[0](p)
        for u in under[1:]:
            d = smin(d, u(p), 0.1)
        return d

    def settle(p):
        for _ in range(12):
            n = np.stack([surf(p[None] + e) - surf(p[None] - e) for e in np.eye(3) * 0.01], 1)[0]
            n = n / max(np.linalg.norm(n), 1e-9)
            p = p - n * surf(p[None])[0] * 0.8
        return p, n
    for q in spots:
        a, n = settle(V(q))
        L, w = length * rng.uniform(0.85, 1.2), width * rng.uniform(0.85, 1.2)
        f = V(flow(a)) + rng.normal(0, 0.10, 3)
        f = f - n * (f @ n)
        f /= np.linalg.norm(f)
        b, m = settle(a + f * L * 0.5)
        c, o = settle(a + f * L)
        args = (a - n * w * 0.3, b + m * lift * 0.5, c + o * lift, w, colour(a, rng), bone(a), n, k)
        lock(sh, *args, **cut)
        if sym and abs(a[0]) > width * 0.4:
            M = V(-1, 1, 1)
            swap = {x[:-1] + ('R' if x[-1] == 'L' else 'L') if x[-2:] in ('_L', '_R') else x: y for x, y in args[5].items()}
            lock(sh, args[0] * M, args[1] * M, args[2] * M, w, args[4], swap, n * M, k, **cut)
    return sh


def along(*stops):
    """Bone weights by depth: stops are (z, bone), nearest behind to furthest ahead."""
    def at(p):
        z = p[2]
        for (z0, a), (z1, b) in zip(stops, stops[1:]):
            if z <= z1:
                u = float(ease((z - z0) / (z1 - z0)))
                return {a: 1 - u, b: u} if a != b else {a: 1.0}
        return {stops[-1][1]: 1.0}
    return at


def eyes(sh, r, at, look, size, lid, iris='#7A4526'):
    """A dark wet ball in each side of the head, looking along `look`, and a lid on joint lid_L / lid_R that shuts over it."""
    at, look = V(at), V(look) / np.linalg.norm(look)
    e = Shell('eyes', size / 7, 170, kind='face', ao=0.15, light=0.0, edge=size / 30, soft=0.002)
    w = Shell('glints', size / 12, 60, kind='face', ao=0, light=0)
    li = Shell('lids', size / 7, 150, soft=0.002, ao=0.5)
    for side, M in (('_L', V(1, 1, 1)), ('_R', V(-1, 1, 1))):
        c, d = at * M, look * M
        side_ = np.cross((0, 1, 0), d)
        side_ /= np.linalg.norm(side_)
        up = np.cross(d, side_)
        e.add(ball(c, size), EYE, 'head', 0)
        e.paint(ell(c + d * size * 0.70 - up * size * 0.62, V(0.55, 0.26, 0.55) * size), iris, size * 0.4)
        # Both glints sit toward the same light, so the pair looks at one thing.
        g = d * 0.80 + up * 0.46 + V(0.24, 0, 0)
        g /= np.linalg.norm(g)
        w.add(ell(c + g * size * 0.98, V(0.13, 0.15, 0.06) * size, Rotation.align_vectors([g, up], [(0, 0, 1), (0, 1, 0)], weights=[1e6, 1])[0].as_matrix()), '#FFFFFF', 'head', 0)
        cap = both(ball(c, size * 1.17), plane(c, -up * 0.55 + d * 0.84))
        li.add(cap, lid, 'lid' + side, 0)
    sh += [e, w, li]
    r.lid_axis = {'_L': np.cross((0, 1, 0), look), '_R': np.cross((0, 1, 0), look * V(-1, 1, 1))}
    return sh


def clear(b, s, chin, floor=0.006):
    """Lift the neck until no rest point of `chin` (on the head) is under the ground."""
    at = b.rig.at('head')
    for _ in range(6):
        R, h = b.pose(s).world('head')
        q = (np.array(chin) - at) @ R.T + h
        k = q[:, 1].argmin()
        if q[k, 1] >= floor:
            break
        b.nod(s, 'neck', -np.degrees((floor + 0.004 - q[k, 1]) / (at[2] - b.rig.at('neck')[2] + 0.5)))
    return s


def blink(r, p, shut, sides=('_L', '_R')):
    for s in sides:
        a = r.lid_axis[s] / np.linalg.norm(r.lid_axis[s])
        p.R[r.i('lid' + s)] = Rotation.from_rotvec(a * np.radians(100 * shut)).as_matrix()
    return p


# --- The ox -----------------------------------------------------------------------------------------------------------
def make(name='mob-ox', dress=None):
    """dress(rig, shells) may repaint, add and take away: what is braided with it (_braid.py)."""
    EYE_AT = (0.152, 1.065, 1.100)

    def more(r):
        r.joint('lid_L', 'head', EYE_AT, sym=True)
        r.chain('fringe', 'head', [(0, 1.27, 0.98), (0, 1.13, 1.14)], spring=(0.45, 0.25, 5))
        r.chain('beard', 'jaw', [(0, 0.80, 1.08), (0, 0.66, 1.07)], spring=(0.3, 0.22, 5))
        r.chain('ruff', 'chest', [(0, 0.80, 0.66), (0, 0.56, 0.62)], spring=(0.5, 0.25, 5))
        r.chain('tuft', 'tail2', [(0, 0.52, -0.98), (0, 0.40, -0.98)], spring=(0.3, 0.2, 5))

    b = Beast('stag', hips=(0, 0.98, -0.55), spine=(0, 1.04, -0.15), chest=(0, 1.12, 0.22), neck=(0, 1.12, 0.56), head=(0, 1.10, 0.84), jaw=(0, 0.95, 1.04),
              ear=(0.20, 1.14, 0.90), shoulder=(0.27, 0.92, 0.36), elbow=(0.27, 0.60, 0.29), wrist=(0.25, 0.12, 0.36), hip=(0.18, 0.88, -0.58),
              knee=(0.21, 0.59, -0.42), hock=(0.20, 0.39, -0.72), paw=(0.20, 0.11, -0.63), tail=[(0, 1.05, -0.84), (0, 0.90, -0.96), (0, 0.68, -0.98)], extra=more)
    r, A, sh = b.rig, b.rig.at, []

    # Hide: a short-haired barrel that tapers to small hips, and four sturdy legs.
    h = Shell('hide', 0.018, 1500, soft=0.06, edge=0.02)
    h.add(ell((0, 0.92, -0.55), (0.245, 0.235, 0.32), rot(-10)), HIDE, 'hips', 0.08)
    h.add(ell((0, 0.90, -0.16), (0.330, 0.30, 0.40), rot(-8)), HIDE, 'spine', 0.14)
    h.add(ell((0, 1.02, 0.25), (0.36, 0.40, 0.38)), HIDE, 'chest', 0.14)
    h.add(cone((0, 1.12, 0.50), (0, 1.08, 0.86), 0.24, 0.18), HIDE, 'neck', 0.08)
    h.add(ell((0.155, 0.86, -0.60), (0.145, 0.23, 0.205), rot(-10)), HIDE, 'thigh_L', 0.06, sym=True)
    h.add(cone((0.19, 0.76, -0.54), (0.21, 0.58, -0.46), 0.135, 0.095), HIDE, 'thigh_L', 0.05, sym=True)
    h.add(cone((0.21, 0.58, -0.46), (0.20, 0.40, -0.69), 0.095, 0.066), HIDE, 'shin_L', 0.04, sym=True)
    h.add(cone((0.20, 0.40, -0.70), (0.20, 0.13, -0.63), 0.066, 0.060), HIDE_DEEP, 'hock_L', 0.03, sym=True)
    h.add(cone((0.27, 0.86, 0.35), (0.27, 0.58, 0.30), 0.165, 0.115), HIDE, 'arm_L', 0.05, sym=True)
    h.add(cone((0.27, 0.58, 0.30), (0.255, 0.36, 0.33), 0.110, 0.078), HIDE, 'fore_L', 0.04, sym=True)
    h.add(cone((0.255, 0.36, 0.33), (0.25, 0.13, 0.355), 0.078, 0.070), HIDE_DEEP, 'fore_L', 0.03, sym=True)
    h.paint(ell((0, 0.66, -0.22), (0.30, 0.14, 0.46)), CREAM, 0.12, 0.75)
    h.paint(ell((0, 0.86, -0.90), (0.15, 0.24, 0.12)), WOOL_LIT, 0.10, 0.35)
    for z, y, L in ((-0.18, 1.165, 0.24), (-0.36, 1.125, 0.22)):
        lock(h, (0, y - 0.03, z + 0.08), (0, y + 0.015, z - L * 0.4), (0, y + 0.005, z - L), 0.066, WOOL_DEEP, 'spine' if z > -0.3 else 'hips', (0, 1, 0), 0.03)
    # Shag: under the belly, down the breeches and over the knees.
    for x, y, z, L, bone in ((0.20, 0.68, 0.02, 0.20, 'spine'), (0.23, 0.68, -0.16, 0.22, 'spine'), (0.19, 0.69, -0.33, 0.19, 'spine'), (0.0, 0.62, -0.08, 0.17, 'spine'), (0.0, 0.64, -0.28, 0.16, 'spine')):
        lock(h, (x, y + 0.07, z + 0.05), (x * 1.05, y - L * 0.35, z), (x * 0.95, y - L * 0.8, z - 0.07), 0.075, CREAM, bone, (1, 0, 0), 0.02)
        if x:
            lock(h, (-x, y + 0.07, z + 0.05), (-x * 1.05, y - L * 0.35, z), (-x * 0.95, y - L * 0.8, z - 0.07), 0.075, CREAM, bone, (1, 0, 0), 0.02)
    for s, side in ((1, '_L'), (-1, '_R')):
        lock(h, (s * 0.20, 0.80, -0.76), (s * 0.23, 0.68, -0.79), (s * 0.22, 0.54, -0.80), 0.072, WOOL, 'thigh' + side, (0, 0, 1), 0.02)
        lock(h, (s * 0.12, 0.76, -0.77), (s * 0.13, 0.66, -0.79), (s * 0.14, 0.55, -0.79), 0.062, WOOL, 'thigh' + side, (0, 0, 1), 0.02)
        for x, z, L, f in ((0.37, 0.36, 0.26, (1, 0, 0)), (0.30, 0.47, 0.24, (0, 0, 1)), (0.31, 0.21, 0.25, (0, 0, 1))):
            lock(h, (s * x, 0.74, z), (s * (x + 0.02), 0.62, z), (s * (x - 0.02), 0.74 - L * 1.15, z - 0.02), 0.075, WOOL_DEEP, {'arm' + side: 0.75, 'fore' + side: 0.25}, f, 0.015)
    # Feathers over the hooves: four heavy tufts a leg.
    for bone, at in (('hand_L', A('hand_L')), ('foot_L', A('foot_L'))):
        for a, l in ((-150, 0.9), (-75, 1.0), (0, 0.9), (75, 1.0), (150, 1.1)):
            d = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
            lock(h, at + d * 0.045 + V(0, 0.09, 0), at + d * 0.082 + V(0, 0.02, 0), at + d * 0.108 + V(0, -0.055 * l, 0), 0.042, CREAM, bone, d, 0.014)
            h.ops += [(o, p_.mirrored(), k, c, bone[:-1] + 'R') for o, p_, k, c, _ in h.ops[-1:]]
    sh.append(h)

    hoof = Shell('hooves', 0.010, 330, soft=0.02)
    for bone, at in (('hand_L', A('hand_L')), ('foot_L', A('foot_L'))):
        for x in (0.040, -0.040):
            hoof.add(cone((at[0] + x, 0.062, at[2] + 0.005), (at[0] + x * 1.12, 0.036, at[2] + 0.075), 0.056, 0.042), HOOF, bone, 0.006, sym=True)
    hoof.keep(plane((0, 0.002, 0), (0, -1, 0)), 0.004)
    sh.append(hoof)

    # The mantle: hump, shoulders and dewlap in one fleece, laid in rows from the hem up, bleached toward the crest.
    trunk = along((-0.40, 'spine'), (-0.02, 'spine'), (0.22, 'chest'), (0.52, 'chest'), (0.80, 'neck'))
    m = Shell('mantle', 0.018, 2350, soft=0.05, edge=0.010, light=1.5)
    under = [ell((0, 1.27, 0.27), (0.28, 0.33, 0.36), rot(16)), ell((0, 1.03, 0.33), (0.37, 0.36, 0.34)), ell((0, 1.10, 0.62), (0.25, 0.29, 0.24))]
    for u, bone in zip(under, ({'chest': 0.8, 'spine': 0.2}, 'chest', {'neck': 0.65, 'chest': 0.35})):
        m.add(u, WOOL_DEEP, bone, 0.10)

    def hang(p):
        return V(0.0, -1.0, -0.40)

    def sweep(p):
        return V(np.sign(p[0]) * 0.25, -0.25, -1)

    def shade(p, rng):
        ramp = (HIDE_DEEP, WOOL_DEEP, WOOL, WOOL_LIT, CREAM)
        return ramp[int(np.clip((p[1] - 0.82) / 0.20 + rng.normal(0, 0.28), 0, 3))]
    for i, (y, L, w, start, turns) in enumerate(((0.84, 0.30, 0.108, 15, 6), (1.02, 0.30, 0.112, 0, 6), (1.20, 0.29, 0.108, 15, 6), (1.36, 0.27, 0.105, 0, 6))):
        at = [np.radians(start + a * 27) for a in range(turns)]
        pelt(m, under, [(0.5 * np.sin(a), y, 0.36 + 0.5 * np.cos(a)) for a in at], hang, L, w, shade, trunk, 0.075, 11 + i, 0.006, root=0.5, tip=0.08)
    pelt(m, under, [(0, 1.62, 0.74), (0.19, 1.56, 0.66), (0.11, 1.40, 0.90)], lambda p: V(0, -1, 0.5), 0.26, 0.105, shade, trunk, 0.075, 23, 0.008)
    pelt(m, under, [(x, 1.7, z) for x, z in ((0, 0.62), (0.13, 0.52), (0, 0.42), (0.14, 0.32), (0, 0.22), (0.13, 0.12), (0, 0.04))], sweep, 0.27, 0.105, shade, trunk, 0.08, 31, 0.008)
    # The ruff under the throat swings on its own.
    for x, z, y, L in ((0, 0.78, 0.92, 0.36), (0.11, 0.74, 0.92, 0.33), (-0.11, 0.74, 0.92, 0.35), (0.20, 0.66, 0.90, 0.27), (-0.20, 0.66, 0.90, 0.30), (0.05, 0.64, 0.86, 0.34), (-0.07, 0.62, 0.84, 0.32)):
        lock(m, (x, y, z - 0.06), (x * 1.1, y - L * 0.5, z), (x * 0.9, y - L, z - 0.05), 0.075, WOOL_LIT if z > 0.7 else WOOL, {'ruff0': 0.6, 'ruff1': 0.4}, (0, 0, 1), 0.02)
    sh.append(m)

    # Head: a broad kind wedge, pale at the muzzle.
    d = Shell('head', 0.012, 1130, soft=0.03, edge=0.012)
    d.add(ell((0, 1.12, 0.96), (0.195, 0.180, 0.200)), HIDE, 'head', 0.05)
    d.add(cone((0, 1.10, 1.02), (0, 0.96, 1.26), 0.155, 0.125), HIDE, 'head', 0.06)
    d.add(ell((0, 0.935, 1.31), (0.165, 0.105, 0.120), rot(20)), CREAM, 'head', 0.05)
    d.add(cone((0.09, 1.175, 1.10), (0.175, 1.175, 1.03), 0.034, 0.038), HIDE, 'head', 0.03, sym=True)
    d.add(ell((0, 0.975, 1.405), (0.098, 0.056, 0.040), rot(-14)), NOSE, 'head', 0.02)
    d.cut(ell((0.058, 0.972, 1.440), (0.024, 0.018, 0.030), rot(0, 20, 30)), 0.010, '#6E4240', sym=True)
    d.cut(ball(EYE_AT, 0.052), 0.016, HIDE_DEEP, sym=True)
    d.paint(ell((0, 1.06, 1.20), (0.055, 0.16, 0.12), rot(-60)), CREAM, 0.05, 0.85)
    d.paint(ell((0.17, 1.075, 1.08), (0.085, 0.080, 0.085)), CREAM, 0.05, 0.55, sym=True)
    for s in (1, -1):
        e = ell((s * 0.335, 1.115, 0.885), (0.145, 0.070, 0.030), rot(0, 0, s * -14))
        d.add(cone((s * 0.17, 1.15, 0.90), (s * 0.26, 1.135, 0.89), 0.045, 0.040), HIDE, 'ear_L' if s > 0 else 'ear_R', 0.02)
        d.add(e, HIDE, 'ear_L' if s > 0 else 'ear_R', 0.02)
        d.cut(ell((s * 0.345, 1.112, 0.918), (0.105, 0.042, 0.022), rot(0, 0, s * -14)), 0.012, '#E0A793')
    sh.append(d)
    j = Shell('jaw', 0.012, 190, soft=0.03)
    j.add(cone((0, 0.94, 1.03), (0, 0.865, 1.27), 0.105, 0.092, flat=((0, 1, 0), 0.72)), CREAM, 'jaw', 0.02)
    j.paint(ell((0, 0.95, 1.00), (0.2, 0.14, 0.12)), HIDE, 0.08)
    sh.append(j)

    hair = Shell('hair', 0.010, 850, soft=0.045, edge=0.008, light=1.3)
    hair.add(ell((0, 1.285, 0.93), (0.135, 0.065, 0.11)), WOOL_LIT, 'head', 0.03)
    for x, z, tx, ty, tz, w, c in ((-0.13, 0.96, -0.215, 1.135, 1.07, 0.046, WOOL_LIT), (0.13, 0.96, 0.205, 1.155, 1.07, 0.046, WOOL_LIT), (-0.070, 1.0, -0.085, 1.045, 1.22, 0.046, CREAM),
                                   (0.075, 1.0, 0.105, 1.105, 1.20, 0.044, CREAM), (0.005, 1.02, -0.025, 1.00, 1.27, 0.054, CREAM), (0.05, 1.03, 0.055, 1.05, 1.24, 0.040, WOOL_LIT)):
        lock(hair, (x, 1.30, z), (x * 1.15 + tx * 0.2, 1.255, z + 0.115), (tx, ty, tz), w, c, {'head': 0.35, 'fringe0': 0.4, 'fringe1': 0.25}, (0, 0.5, 1), 0.012, n=5)
    for x, z, L, w in ((0, 1.17, 0.30, 0.052), (0.06, 1.12, 0.25, 0.048), (-0.06, 1.12, 0.27, 0.048), (0.03, 1.06, 0.22, 0.046), (-0.035, 1.05, 0.24, 0.046)):
        lock(hair, (x, 0.86, z - 0.03), (x * 1.2, 0.86 - L * 0.5, z), (x * 0.6, 0.86 - L, z - 0.05), w, CREAM if z > 1.1 else WOOL_LIT, {'beard0': 0.6, 'beard1': 0.4}, None, 0.012, n=5)
    sh.append(hair)

    horn = Shell('horns', 0.012, 480, soft=0.02, edge=0.02, light=1.4)
    rings = lambda p: 0.007 * np.clip(np.sin(np.abs(p[:, 0]) * 105), -0.2, 1) * (np.abs(p[:, 0]) < 0.42)  # noqa: E731
    left = curve([(0.10, 1.235, 0.90), (0.33, 1.235, 0.92), (0.56, 1.30, 0.98), (0.685, 1.49, 1.04), (0.665, 1.70, 1.06)], (0.088, 0.084, 0.072, 0.048, 0.010), 12)
    right = curve([(-0.10, 1.235, 0.90), (-0.33, 1.225, 0.93), (-0.57, 1.27, 1.0), (-0.70, 1.44, 1.07), (-0.69, 1.64, 1.10)], (0.088, 0.084, 0.072, 0.050, 0.016), 12)
    horn.add(shift(left, rings), HORN, 'head', 0).add(shift(right, rings), HORN, 'head', 0)
    horn.cut(plane((-0.70, 1.515, 1.08), V(0.45, -1, -0.3)), 0.006, '#FFF3D6')
    horn.cut(ell((-0.655, 1.36, 1.075), (0.045, 0.035, 0.05), rot(0, 0, 40)), 0.006, '#FFF3D6')
    horn.paint(plane((0, 1.52, 0), (0, -1, 0)), HORN_TIP, 0.16)
    sh.append(horn)

    t = Shell('tail', 0.012, 250, soft=0.05)
    for i, (a, c, w0, w1) in enumerate(((A('tail0') + V(0, -0.03, 0.08), A('tail1'), 0.058, 0.036), (A('tail1'), A('tail2'), 0.036, 0.028), (A('tail2'), V(0, 0.55, -0.98), 0.028, 0.026))):
        t.add(cone(a, c, w0, w1), HIDE, f'tail{i}', 0.02)
    for a in (0, 120, 240):
        q = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a))) * 0.03
        lock(t, V(0, 0.59, -0.98) + q * 0.4, V(0, 0.45, -0.98) + q * 1.5, V(0, 0.28 - a * 0.0002, -0.98) + q * 0.6, 0.046, WOOL_LIT if a else CREAM, {'tuft0': 0.6, 'tuft1': 0.4}, None, 0.015)
    sh.append(t)
    eyes(sh, r, EYE_AT, (0.70, 0.10, 0.70), 0.045, HIDE)

    if dress:
        sh = dress(r, sh)
    clips = motion(b, sh)
    sh += fur.over(sh, {'hide': (1100, .060), 'mantle': (1900, .130), 'hair': (480, .100)}, grain, width=.38, lift=18, droop=16)
    return Character(name, r, sh, clips, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS}, size=1.4)


def motion(b, sh):
    r = b.rig
    CHIN = [(0, 0.96, 1.45), (0, 0.83, 1.33), (0.12, 0.86, 1.36), (-0.12, 0.86, 1.36)]

    def low(k=1.0, side=0.0, s=None):
        """Head down in the grass, k of the way, swung to one side."""
        s = s or b.rest()
        s.hips = s.hips + V(0, -0.05, 0.02) * k
        s.feet[1] = s.feet[1] + V(0, 0, 0.16) * k
        b.nod(s, 'hips', 5 * k)
        b.nod(s, 'chest', 12 * k)
        b.nod(s, 'neck', 34 * k, 8 * side)
        b.nod(s, 'head', -4 * k, 10 * side, 6 * side)
        return clear(b, s, CHIN)

    def idle(t):
        up = keys(t, (0.42, 0), (0.56, 1), (0.74, 1), (0.92, 0))
        s = low(1 - 0.62 * up, 0.5 * wave(t, 1) * (1 - up) + 0.55 * up)
        s.hips += V(0.018 * wave(t, 1), 0.006 * wave(t, 2), 0)
        b.nod(s, 'chest', 1.0 * wave(t, 2))
        for i in range(3):
            b.nod(s, f'tail{i}', 0, 0, (7 + 7 * i) * wave(t, 2, -0.09 * i))
        p = b.pose(s)
        nibble = wave(t, 9) * (1 - up) + 0.9 * wave(t, 6) * up
        p.rot('jaw', 5 + 5 * nibble, 3 * wave(t, 6, 0.25) * up).rot('head', 2.0 * wave(t, 9, 0.2) * (1 - up))
        flick = np.sin(np.pi * np.clip((t - 0.20) / 0.07, 0, 1)) - 0.6 * np.sin(np.pi * np.clip((t - 0.27) / 0.07, 0, 1))
        p.rot('ear_L', 0, 0, 34 * flick + 4 * wave(t, 1)).rot('ear_R', 0, 0, 30 * np.sin(np.pi * np.clip((t - 0.62) / 0.08, 0, 1)) - 4 * wave(t, 1))
        return blink(r, p, max(keys(t, (0.50, 0), (0.525, 1), (0.56, 0)), 0.18 * (1 - up)))

    def walked(s, t):
        b.nod(s, 'neck', 9 + 4 * wave(t, 2, 0.05)).hips[1] += 0.03
        b.nod(s, 'head', -4 + 3 * wave(t, 2, -0.1))
        b.nod(s, 'hips', 0, 0, 3.0 * wave(t, 1, 0.1))
        s.hips[0] += 0.03 * wave(t, 1, 0.1)
        for i in range(3):
            b.nod(s, f'tail{i}', 0, 0, 6 * wave(t, 1, -0.1 * i))

    def ran(s, t):
        b.nod(s, 'hips', 5 * wave(t, 1, 0.42))
        b.nod(s, 'neck', 14 + 5 * wave(t, 1, 0.3))
        b.nod(s, 'head', -6 - 5 * wave(t, 1, 0.3))
        for i in range(3):
            b.nod(s, f'tail{i}', 28 - 5 * i + 5 * wave(t, 1, -0.15 * i))
    gallop = b.gait('Gallop', RUN_MPS, RUN_S, duty=0.34, lift=0.17, share=0.9, extra=ran)

    start = low(1.0)

    def coil(e, t=1.0):
        """Weight back over the haunches, brow to the ground, one forehoof raking the turf."""
        s = b.blend(start, b.rest(), min(1, e))
        b.nod(s, 'hips', 7 * e)
        b.nod(s, 'chest', 10 * e)
        b.nod(s, 'neck', 22 * e, -6 * e)
        b.nod(s, 'head', 34 * e)
        s.hips = s.hips + V(0, -0.12, -0.20) * e
        s.feet[2:] = s.feet[2:] + V(0, 0, -0.13) * e
        rake = keys(t, (0.15, 0), (0.42, 1), (0.72, -1, ease_in), (1, -0.25))
        lift = keys(t, (0.12, 0), (0.36, 1), (0.60, 0.0), (0.8, 0.0), (1, 0.35))
        s.feet[1] = s.feet[1] + V(0, 0.17 * lift, 0.13 * rake)
        s.paws[1] = rot(45 * lift + 8 * max(0, -rake))
        for i in range(3):
            b.nod(s, f'tail{i}', 34 * e - 6 * i)
        return clear(b, s, CHIN)

    def windup(t):
        p = b.pose(coil(keys(t, (0, 0), (0.75, 1), (1, 1.06)), t))
        p.rot('ear_L', 0, 26 * t, 0).rot('ear_R', 0, -26 * t, 0)
        return blink(r, p, 0.18 + 0.1 * t)

    def strike(t):
        w = keys(t, (0, 1), (0.13, 0, ease_out), (1, 0))
        e = keys(t, (0, 0), (0.16, 1, ease_out), (0.34, 1.0), (1, 0))
        toss = keys(t, (0.05, 0), (0.24, 1.15, ease_out), (0.42, 0.9), (0.9, 0))
        s = b.blend(start, coil(1.06, 1), w)
        out = min(1, e)
        if w == 0:
            s = b.blend(start, b.rest(), out)
        s.hips = s.hips + V(0, 0.01, 0.30) * e
        b.nod(s, 'hips', 5 * e - 6 * toss)
        b.nod(s, 'chest', 8 * e - 10 * toss)
        b.nod(s, 'neck', 26 * e - 42 * toss, 0, 5 * toss)
        b.nod(s, 'head', 20 * e - 28 * toss, 9 * toss, 0)
        s.feet[0] = s.feet[0] + V(0, 0, 0.16) * e
        s.feet[1] = s.feet[1] + V(0, 0, 0.30) * e
        s.feet[2:] = s.feet[2:] + V(0, 0, 0.05) * e
        for i in range(3):
            b.nod(s, f'tail{i}', 34 * max(w, e) - 6 * i)
        return blink(r, b.pose(clear(b, s, CHIN)), 0.28 * max(w, e) + 0.18 * (1 - max(w, e)))

    def hit(t):
        e = keys(t, (0, 0), (0.17, 1, ease_out), (0.42, 0.55), (1, 0))
        s = b.blend(start, b.take('Idle_HitReact_Left', t, 0.6, 1.0), min(1, e))
        s.hips = s.hips + V(0.03, -0.05, -0.12) * e
        b.nod(s, 'neck', -4 * e, 14 * e)
        b.nod(s, 'head', -6 * e, 10 * e, -10 * e)
        p = b.pose(s).rot('jaw', 14 * e)
        p.rot('ear_L', 0, 0, -26 * e).rot('ear_R', 0, 0, 26 * e)
        return blink(r, p, max(0.18, 0.9 * e))

    def death(t):
        s = b.take('Death', keys(t, (0, 0), (0.9, 1, lambda u: u)), 1.0, 1.0)
        # It goes down on its ribs, but the horns keep the brow up: the head comes to rest on its chin.
        down = keys(t, (0.3, 0), (0.62, 1, ease_in), (0.74, 0.86), (0.86, 1))
        b.nod(s, 'head', 0, 0, 62 * down)
        b.nod(s, 'neck', 0, 0, -8 * down)
        p = b.pose(b.blend(start, s, float(ease(t / 0.12))))
        return blink(r, p, keys(t, (0, 0.18), (0.1, 0), (0.55, 0.3), (0.95, 1)))

    def joy(t):
        hop = np.sin(np.pi * np.clip((t - 0.16) / 0.26, 0, 1)) + 0.45 * np.sin(np.pi * np.clip((t - 0.52) / 0.20, 0, 1))
        dip = keys(t, (0, 0), (0.11, 1), (0.17, 0), (0.42, 0), (0.47, 1), (0.53, 0), (0.72, 0), (0.77, 0.6), (0.9, 0))
        glad = keys(t, (0, 0), (0.16, 1), (0.80, 1), (1, 0))
        s = low(1 - glad)
        s.hips = s.hips + V(0, 0.24 * hop - 0.09 * dip, 0)
        rear = keys(t, (0.12, 0), (0.24, 1), (0.40, -0.9), (0.52, 0), (0.60, 0.5), (0.70, -0.4), (0.8, 0))
        b.nod(s, 'hips', -13 * rear)
        b.nod(s, 'neck', -18 * glad + 14 * wave(t, 3, 0.1) * glad, 0, 9 * wave(t, 2) * glad)
        b.nod(s, 'head', -6 * glad, 12 * wave(t, 2, 0.1) * glad, 15 * wave(t, 2, -0.1) * glad)
        for i in range(3):
            b.nod(s, f'tail{i}', 40 * glad - 4 * i, 0, (16 + 10 * i) * wave(t, 5, -0.08 * i) * glad)
        for k in range(4):
            air = max(0, 0.24 * hop + (0.13 if k < 2 else -0.13) * rear * (hop > 0))
            s.feet[k] = V(0, air * 0.95, (0.10 if k < 2 else -0.10) * hop)
            s.paws[k] = rot(38 * min(1, air * 5))
        p = b.pose(s).rot('jaw', 9 * glad)
        p.rot('ear_L', 0, 0, 14 * wave(t, 4) * glad).rot('ear_R', 0, 0, -14 * wave(t, 4) * glad)
        return blink(r, p, max(0.18 * (1 - glad), 0.75 * glad * keys(t, (0.2, 0), (0.3, 1), (0.8, 1), (0.9, 0))))

    # What may touch the ground when it goes down.
    pts = [((0.42, 1.04, 0.34), 'chest'), ((0.36, 1.35, 0.26), 'chest'), ((0.40, 0.80, 0.34), 'chest'), ((0.34, 0.94, -0.16), 'spine'), ((0.32, 0.92, -0.6), 'hips'),
           ((0.16, 0.93, 1.31), 'head'), ((0.19, 1.12, 0.96), 'head')]
    pts += [((s * (abs(A[0]) + x), y, A[2]), n) for n in ('hand_L', 'hand_R', 'foot_L', 'foot_R') for A in (r.at(n),) for s in (np.sign(A[0]),) for x in (-0.09, 0.09) for y in (0.0, 0.1)]
    pts += [((-p[0], p[1], p[2]), n) for p, n in pts[:7]]
    soles = (np.array([p for p, _ in pts]), [n for _, n in pts])
    return [bake(r, 'idle', 4.6, idle, True), bake(r, 'walk', WALK_S, b.gait('Walk', WALK_MPS, WALK_S, duty=0.66, lift=0.11, extra=walked), True),
            bake(r, 'run', RUN_S, gallop, True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.55, strike), bake(r, 'hit', 0.4, hit),
            bake(r, 'death', 1.1, b.grounded(death, soles)), bake(r, 'joy', 1.2, joy, True)]


# What each colour is made of (matter.py).
MATTER = {HIDE: 'fur', HIDE_DEEP: 'fur', WOOL: 'fur', WOOL_DEEP: 'fur', WOOL_LIT: 'fur', CREAM: 'fur', NOSE: 'leather', HORN: 'bone', HORN_TIP: 'bone', HOOF: 'bone', EYE: 'smooth', '*': 'fur'}
STRANDS = {'hairs': 46, 'wide': (0.011, 0.024), 'spread': 0.86, 'blunt': 0.35}
COAT_ROUGH, DEPTH = 0.86, 0.6
