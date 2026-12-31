"""The Moss Brute (mob type moss_brute): a hillside that got up. Chipped boulders hung on a core of earth and roots, moss
and grass over everything that faces the sky, a wind-bent thorn tree on one shoulder and bracket mushrooms on the other, a head no bigger than
its fist sunk between them. What drives it is seen where the stones part, green as sap held to the sun, and its mushrooms shine in the dark. Every boulder is rigid on its own bone, so the stone never bends: only the earth does."""
import numpy as np

from build import Character
from fur import Fur
from rig import Rig, rot
from matter import ridge, smooth
from sdf import Prim, Shell, V, ball, both, cone, curve, ell, noise, plane, shift, srgb

STONE, STONE_LIT, STONE_DIM, EARTH, ROOT = '#9C978C', '#B8B1A2', '#7A7876', '#5E4530', '#7D6246'
MOSS, MOSS_LIT, MOSS_DEEP, CAP, CREAM, BARK, LEAF = '#5B7C34', '#93A84A', '#3E5A2E', '#A8683A', '#DCCBA6', '#6A5140', '#6E8F3A'
EYE = '#DDF08E'
WALK_MPS, GLOW_FINE, SHINE = 1.2, 2, 3.0


def between(t, dim, hot):
    """Black at 0, `dim` half way, `hot` at 1."""
    return np.stack([np.interp(t, (0, 0.5, 1), (0, a, b)) for a, b in zip(srgb(dim), srgb(hot))], 1)


def rock(c, r, seed, R=None, n=19, chip=0.90, worn=0.024):
    """A boulder: the space inside n chipped planes laid round an ellipsoid of radii r. `worn` rounds its edges."""
    c, r, R = V(c), V(r), np.eye(3) if R is None else R
    rng = np.random.default_rng(seed)
    i = np.arange(n) + 0.5
    y, a = 1 - 2 * i / n, i * 2.39996 + rng.uniform(0, 6.28)
    N = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1) + rng.normal(0, 0.16, (n, 3))
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    s = np.linalg.norm(N * r, axis=1) * rng.uniform(chip, 1.0, n)
    W = N @ R.T

    def f(p):
        d = (p - c) @ W.T - s
        m = d.max(1)
        out = m + worn * np.log(np.exp((d - m[:, None]) / worn).sum(1))
        near = np.abs(out) < 0.08
        if near.any():
            q = p[near]
            out[near] += (-0.010 + 0.016 * noise(q, 0.13, seed % 50) + 0.007 * noise(q, 0.045, seed % 50 + 1)          # spalled faces
                          + 0.019 * np.exp(-(noise(q * [1, 1.5, 1], 0.30, seed % 50 + 2) / 0.055) ** 2)        # and a crack or two
                          + 0.005 * np.sin(q[:, 1] * 62 + 3 * noise(q, 0.2, seed % 50 + 3)))                   # laid down in beds
        return out
    out = Prim(f, c, r.max() * 1.35)
    out.planes = lambda p: (p - c) @ W.T - s
    out.up = W[:, 1]
    return out


def tone(sh, rk, seed, strength=0.42):
    """Paint a boulder's faces: the ones that look up lighter, a few of the others darker, edge to edge."""
    rng = np.random.default_rng(seed)
    lit = rk.up + rng.normal(0, 0.35, len(rk.up)) > 0.45
    dim = ~lit & (rng.random(len(lit)) < 0.4)
    for pick, colour in ((lit, STONE_LIT), (dim, STONE_DIM)):
        if pick.any() and not pick.all():
            def won(p, pick=pick):
                d = rk.planes(p)
                return np.maximum(d[:, ~pick].max(1) - d[:, pick].max(1), rk(p) - 0.04)
            sh.paint(Prim(won, rk.centre, rk.radius), colour, 0.02, strength)
    return sh


def stones(sh, seed, *items, k=0.012):
    """Boulders with painted faces: (centre, radii, bone[, rotation[, chip]])."""
    for i, (c, r, bone, *more) in enumerate(items):
        rk = rock(c, r, seed + i * 7, *more[:1], **({'chip': more[1]} if len(more) > 1 else {}))
        sh.add(rk, STONE, bone, k)
        tone(sh, rk, seed + i)
    return sh


def strand(sh, a, b, c, w, bone):
    """A hank of hanging moss, fat in the middle, from a by b to its tip at c."""
    sh.add(curve([a, b, c], (w * 0.8, w, w * 0.8, 0.012), 6, flat=((V(b) - V(0, b[1], 0)) * [1, 0, 1], 0.65)), MOSS, bone, 0.02)


def blanket(under, thick, y, tilt=(0, 0)):
    """A skin of moss over the part of `under` above y (tilted by x and z), to close the gaps between the pillows."""
    c = np.mean([u.centre for u in under], 0)

    def f(p):
        return np.maximum(np.min([u(p) for u in under], 0) - thick, (y + (p - c) @ V(tilt[0], 0, tilt[1]) - p[:, 1]) * 0.8)
    return Prim(f, c, max(np.linalg.norm(u.centre - c) + u.radius for u in under) + thick)


def make():
    r = Rig()
    r.joint('root', None, (0, 0, 0))
    r.joint('hips', 'root', (0, 1.24, -0.12)).joint('spine', 'hips', (0, 1.50, -0.08)).joint('chest', 'spine', (0, 1.98, 0.06))
    r.joint('neck', 'chest', (0, 2.24, 0.48)).joint('head', 'neck', (0, 2.27, 0.62)).joint('jaw', 'head', (0, 2.20, 0.72))
    r.joint('arm_L', 'chest', (0.84, 2.30, 0.12), sym=True).joint('fore_L', 'arm_L', (1.16, 1.52, 0.06), sym=True)
    r.joint('hand_L', 'fore_L', (1.26, 0.74, 0.26), sym=True)
    r.joint('thigh_L', 'hips', (0.36, 1.18, -0.10), sym=True).joint('shin_L', 'thigh_L', (0.45, 0.68, 0.04), sym=True)
    r.joint('foot_L', 'shin_L', (0.48, 0.20, -0.08), sym=True)
    r.chain('tree', 'chest', [(0.62, 2.78, -0.10), (0.66, 3.08, -0.18)], spring=(0.55, 0.18, 1))
    r.chain('beard', 'jaw', [(0, 2.06, 0.88), (0, 1.92, 0.90)], spring=(0.3, 0.25, 5))
    r.chain('skirtF', 'hips', [(0, 1.16, 0.38)], spring=(0.4, 0.25, 5)).chain('skirtB', 'hips', [(0, 1.16, -0.48)], spring=(0.4, 0.25, 5))
    sh = []

    # The earth: a stooped barrel with roots for sinew, showing in every joint between the stones.
    e = Shell('earth', 0.021, 1000, soft=0.14, edge=0.012)
    e.add(ell((0, 2.02, 0.06), (0.66, 0.46, 0.46), rot(24)), EARTH, 'chest', 0.1)
    e.add(ell((0, 1.60, 0.09), (0.60, 0.42, 0.48)), EARTH, 'spine', 0.16)
    e.add(ell((0, 1.26, -0.05), (0.53, 0.29, 0.41)), EARTH, 'hips', 0.14)
    e.add(cone((0, 2.16, 0.30), (0, 2.26, 0.56), 0.24, 0.19), EARTH, {'neck': 0.6, 'chest': 0.4}, 0.08)
    for s, x in (('_L', 1), ('_R', -1)):
        e.add(cone((x * 0.55, 2.22, 0.10), (x * 0.86, 2.24, 0.10), 0.26, 0.21), EARTH, 'chest', 0.08)
        e.add(cone((x * 0.88, 2.20, 0.10), (x * 1.16, 1.52, 0.06), 0.16, 0.14), EARTH, 'arm' + s, 0.05)
        e.add(cone((x * 1.16, 1.52, 0.06), (x * 1.26, 0.74, 0.26), 0.14, 0.13), EARTH, 'fore' + s, 0.05)
        e.add(cone((x * 0.33, 1.20, -0.10), (x * 0.45, 0.68, 0.04), 0.21, 0.17), EARTH, 'thigh' + s, 0.07)
        e.add(cone((x * 0.45, 0.68, 0.04), (x * 0.48, 0.22, -0.06), 0.17, 0.15), EARTH, 'shin' + s, 0.05)
    for pts, rad in ((((0.42, 2.05, 0.46), (0.22, 1.78, 0.57), (0.05, 1.50, 0.585), (-0.18, 1.26, 0.40)), (0.055, 0.05, 0.045, 0.03)),
                     (((-0.40, 2.02, 0.46), (-0.30, 1.72, 0.54), (-0.36, 1.42, 0.45), (-0.44, 1.22, 0.20)), (0.05, 0.05, 0.04, 0.03)),
                     (((0.10, 1.60, 0.59), (0.34, 1.40, 0.47), (0.46, 1.24, 0.25)), (0.04, 0.04, 0.03)),
                     (((0.18, 2.10, -0.42), (0.10, 1.76, -0.41), (0.20, 1.46, -0.40), (0.10, 1.20, -0.40)), (0.045, 0.045, 0.038, 0.025)),
                     (((-0.20, 2.10, -0.42), (-0.14, 1.78, -0.41), (-0.24, 1.50, -0.38), (-0.12, 1.22, -0.40)), (0.04, 0.045, 0.034, 0.02)),
                     (((0.54, 2.02, -0.08), (0.60, 1.74, -0.12), (0.54, 1.46, -0.14), (0.44, 1.24, -0.22)), (0.05, 0.045, 0.04, 0.03)),
                     (((-0.54, 2.02, -0.08), (-0.61, 1.76, -0.10), (-0.55, 1.48, -0.16), (-0.46, 1.24, -0.20)), (0.05, 0.045, 0.04, 0.03))):
        e.add(curve(pts, rad, 10), ROOT, {'spine': 0.7, 'chest': 0.3}, 0.03)
    joints = np.array([(x * a, b, c) for x in (1, -1) for a, b, c in ((1.16, 1.52, 0.06), (0.86, 2.24, 0.10), (1.26, 0.80, 0.24), (0.45, 0.68, 0.04), (0.34, 1.18, -0.08))])

    def sap(p):
        """It wells up at the breast and in every joint, and runs in threads between."""
        near = np.maximum(1.15 * np.exp(-(np.linalg.norm((p - V(0.03, 1.74, 0.50)) / V(1.2, 1.3, 1), axis=1) / 0.30) ** 2), 0.75 * np.exp(-(np.min([np.linalg.norm(p - q, axis=1) for q in joints], 0) / 0.19) ** 2))
        thread = np.clip((ridge(p * [1, 0.45, 1], 0.17, 5) - 0.35) / 0.5, 0, 1)
        return between(np.clip(near * (0.10 + 0.70 * noise(p, 0.09, 6)) + 1.1 * thread * np.maximum(near, 0.28), 0, 1), '#4E9A12', '#E8FF7A')
    e.burn = sap
    sh.append(e)
    pl = Shell('plates', 0.018, 1000, soft=0.02, edge=0.004, light=1.5)
    stones(pl, 61, ((-0.05, 1.92, 0.52), (0.15, 0.12, 0.09), 'spine'), ((0.30, 1.56, 0.50), (0.12, 0.10, 0.08), 'spine'), ((0.45, 1.86, 0.38), (0.12, 0.14, 0.10), 'spine'),
           ((0.46, 1.25, 0.03), (0.19, 0.19, 0.30), 'hips', rot(0, 0, -18)), ((-0.47, 1.27, 0.01), (0.18, 0.21, 0.31), 'hips', rot(0, 10, 16)),
           ((0.04, 1.93, -0.42), (0.27, 0.19, 0.14), 'chest', rot(-8)), ((-0.05, 1.60, -0.38), (0.21, 0.16, 0.12), 'spine', rot(6)), ((0.03, 1.33, -0.40), (0.17, 0.13, 0.11), 'hips', rot(14)),
           ((0.32, 1.80, -0.36), (0.20, 0.17, 0.13), 'chest', rot(0, -24, 10)), ((-0.35, 1.84, -0.34), (0.19, 0.20, 0.13), 'chest', rot(0, 24, -14)), ((0.27, 1.48, -0.34), (0.19, 0.15, 0.13), 'spine', rot(8, -20, 0)),
           ((-0.30, 1.45, -0.32), (0.17, 0.17, 0.13), 'spine', rot(0, 22, 12)), ((0.55, 1.62, 0.06), (0.12, 0.19, 0.22), 'spine'), ((-0.56, 1.66, 0.08), (0.12, 0.17, 0.20), 'spine', rot(0, 0, 10)),
           ((-0.32, 1.50, 0.46), (0.15, 0.13, 0.10), 'spine', rot(0, -20, 12)), ((0.04, 1.32, 0.40), (0.17, 0.12, 0.11), 'hips', rot(-10)), ((-0.36, 1.86, 0.42), (0.15, 0.14, 0.11), 'spine', rot(0, -24, -8)), ((0.02, 1.66, 0.55), (0.13, 0.11, 0.09), 'spine', rot(0, 0, 14)))
    sh.append(pl)

    # The boulders of the back and shoulders. The left one is the bigger: it carries the tree.
    big = Shell('shoulders', 0.026, 620, soft=0.01, edge=0.004, light=1.5)
    L_ = rock((0.80, 2.43, 0.06), (0.50, 0.40, 0.50), 4, rot(0, 12, -10), chip=0.84)
    R_ = rock((-0.78, 2.36, 0.10), (0.46, 0.38, 0.44), 11, rot(6, -10, 12))
    B_ = rock((0.05, 2.36, -0.26), (0.66, 0.42, 0.40), 23, rot(-24, 0, 4))
    for i, rk in enumerate((L_, R_, B_)):
        big.add(rk, STONE, 'chest', 0.012)
        tone(big, rk, 40 + i)
    sh.append(big)

    # Arms: a slab above the elbow, a longer, heavier one below, the right heavier than the left; then the fists.
    arm = Shell('arms', 0.024, 600, soft=0.01, edge=0.004, light=1.5)
    stones(arm, 101, ((1.03, 1.90, 0.09), (0.25, 0.36, 0.27), 'arm_L', rot(0, 0, 22)), ((-1.03, 1.90, 0.09), (0.26, 0.35, 0.28), 'arm_R', rot(0, 20, -22)),
           ((1.22, 1.17, 0.15), (0.29, 0.42, 0.30), 'fore_L', rot(-14, 30, 7)), ((-1.23, 1.15, 0.15), (0.33, 0.44, 0.34), 'fore_R', rot(-14, -30, -7)))
    sh.append(arm)
    f = Shell('fists', 0.019, 820, soft=0.012, edge=0.004, light=1.5)
    for s, x, q in (('_L', 1, 1.0), ('_R', -1, 1.12)):
        c = V(x * 1.27, 0.50, 0.28)
        stones(f, 131 if x > 0 else 163, (c + V(0, 0.04, -0.05), V(0.24, 0.25, 0.25) * q, 'hand' + s))
        for i, z in enumerate((-0.17, -0.02, 0.13)):   # three stone fingers curled under, knuckles to the ground
            stones(f, 200 + i * 3 + (x > 0) * 40, (c + V(-x * 0.03, -0.17, z + 0.02) * q, V(0.20, 0.125, 0.088) * q, 'hand' + s, rot(0, 0, x * 8), 0.88), k=0.008)
        stones(f, 230 + (x > 0) * 9, (c + V(-x * 0.10, -0.02, 0.24) * q, V(0.11, 0.17, 0.10) * q, 'hand' + s, rot(-20, x * 20, x * 24), 0.88), k=0.008)
    sh.append(f)

    leg = Shell('legs', 0.021, 800, soft=0.01, edge=0.004, light=1.5)
    stones(leg, 301, ((0.42, 0.94, -0.02), (0.27, 0.30, 0.28), 'thigh_L', rot(-14, 0, 10)), ((-0.42, 0.94, -0.02), (0.27, 0.31, 0.29), 'thigh_R', rot(-14, 30, -10)),
           ((0.48, 0.45, 0.0), (0.27, 0.29, 0.29), 'shin_L', rot(10, 0, 0)), ((-0.48, 0.45, 0.0), (0.28, 0.28, 0.28), 'shin_R', rot(10, 40, 0)))
    for s, x in (('_L', 1), ('_R', -1)):
        stones(leg, 340 + x * 5, ((x * 0.49, 0.16, 0.0), (0.29, 0.20, 0.33), 'foot' + s, rot(8, x * 8, 0), 0.88))
        for i, (dx, z, w) in enumerate(((-0.17, 0.33, 0.125), (0.03, 0.37, 0.115), (0.20, 0.30, 0.10))):
            stones(leg, 363 + i * 2 + x * 9, ((x * (0.51 + dx), 0.09, z), (w, 0.115, 0.17), 'foot' + s, rot(10, x * (4 + dx * 60), 0), 0.9), k=0.03)
    leg.keep(plane((0, 0.004, 0), (0, -1, 0)), 0.004)
    sh.append(leg)

    # The head: a brow like a lintel, eyes far back under it, an underbite with two stub teeth.
    h = Shell('head', 0.013, 700, soft=0.012, edge=0.004, light=1.5)
    skull = rock((0, 2.42, 0.66), (0.265, 0.27, 0.26), 71, rot(0, 0, 3), chip=0.86)
    h.add(skull, STONE, 'head', 0.01)
    tone(h, skull, 5)
    h.cut(ell((0.108, 2.395, 0.90), (0.085, 0.066, 0.10)), 0.012, '#33261C', sym=True)
    h.paint(ell((0.108, 2.395, 0.86), (0.095, 0.07, 0.12)), '#33261C', 0.02, sym=True)
    brow = rock((0.0, 2.520, 0.845), (0.285, 0.076, 0.115), 78, rot(18, 0, -2), n=14, chip=0.82, worn=0.008)
    h.add(brow, STONE_LIT, 'head', 0.012)
    h.add(rock((0.005, 2.35, 0.92), (0.062, 0.10, 0.08), 82, rot(-18), n=11, chip=0.85, worn=0.006), STONE_LIT, 'head', 0.012)
    for x in (1, -1):
        h.add(rock((x * 0.185, 2.30, 0.80), (0.085, 0.075, 0.10), 84 + x, chip=0.9), STONE, 'head', 0.012)
    sh.append(h)
    j = Shell('jaw', 0.013, 300, soft=0.012, edge=0.004, light=1.5)
    jaw = rock((0, 2.165, 0.82), (0.225, 0.105, 0.17), 91, rot(-8), n=17, chip=0.88)
    j.add(jaw, STONE, 'jaw', 0.01)
    tone(j, jaw, 9)
    for x, q in ((0.115, 1.0), (-0.12, 0.8)):
        j.add(rock((x, 2.265, 0.925), (0.036 * q, 0.066 * q, 0.032), 95, rot(0, 0, -x * 60), n=11, chip=0.9), CREAM, 'jaw', 0.004)
    sh.append(j)
    eyes = Shell('eyes', 0.009, 88, kind='glow')
    eyes.add(ell((0.108, 2.382, 0.880), (0.034, 0.022, 0.026), rot(0, 0, 16)), EYE, 'head', 0, sym=True)
    sh.append(eyes)

    # Turf: moss and grass over the back, a cap, a sleeve on each limb where the rain sits, and roots that hang from the hips.
    # Under the grass it is a thin lumpy skin; the blades are real ones.
    lumps = lambda p: 0.020 * noise(p, 0.17, 9) + 0.009 * noise(p, 0.06, 10)  # noqa: E731
    m = Shell('moss', 0.024, 1000, soft=0.05, edge=0.03, light=0.6)
    m.add(shift(blanket([L_, B_, R_], 0.034, 2.42, (0, 0.42)), lumps), MOSS, 'chest', 0.02)
    m.paint(ell((0, 2.0, -0.62), (1.5, 0.42, 0.7)), MOSS_DEEP, 0.2, 0.6)
    for q, w in (((0.72, 2.80, 0.16), 0.24), ((-0.55, 2.76, 0.20), 0.20), ((0.05, 2.80, -0.18), 0.28), ((-0.90, 2.62, -0.12), 0.18)):
        m.paint(ell(q, V(1.2, 0.7, 1) * w), MOSS_LIT, w * 0.8, 0.7)
    sh.append(m)
    t = Shell('tufts', 0.019, 460, soft=0.02, edge=0.02, light=0.6)
    A = {o[4]: o[1] for o in arm.ops}
    G = {o[4]: o[1] for o in leg.ops if o[4]}
    for rk, y, bone, tilt in ((A['fore_L'], 1.40, 'fore_L', (0.5, -0.3)), (A['fore_R'], 1.42, 'fore_R', (-0.6, 0.4)), (A['arm_L'], 2.02, 'arm_L', (0.6, 0.2)), (A['arm_R'], 2.06, 'arm_R', (-0.6, 0)),
                              (G['shin_L'], 0.60, 'shin_L', (-0.4, 0.3)), (G['thigh_R'], 1.10, 'thigh_R', (0.4, 0)), (G['shin_R'], 0.64, 'shin_R', (0.5, 0.2))):
        t.add(shift(blanket([rk], 0.026, y, tilt), lumps), MOSS, bone, 0.01)
    sh.append(t)
    cap = Shell('cap', 0.014, 240, soft=0.03, edge=0.02, light=0.6)
    cap.add(shift(blanket([skull, brow], 0.020, 2.565, (0.1, 0.10)), lumps), MOSS, 'head', 0.01)
    sh.append(cap)
    bd = Shell('beard', 0.013, 260, soft=0.05, edge=0.02, light=0.5)
    for x, z, ln, w in ((0.0, 0.93, 0.30, 0.060), (0.12, 0.90, 0.22, 0.050), (-0.105, 0.905, 0.25, 0.054), (0.20, 0.83, 0.14, 0.042), (-0.195, 0.83, 0.16, 0.044)):
        strand(bd, (x, 2.155, z), (x * 1.08, 2.10 - ln * 0.4, z + 0.045), (x * 0.95 + 0.02, 2.10 - ln, z + 0.01), w,
               {'jaw': 0.5, 'beard0': 0.5} if ln < 0.2 else {'jaw': 0.2, 'beard0': 0.45, 'beard1': 0.35})
    sh.append(bd)
    sk = Shell('skirt', 0.015, 420, soft=0.05, edge=0.02, light=0.5)
    rng = np.random.default_rng(12)
    for a in (-52, -38, -24, -11, 3, 16, 29, 44, 142, 156, 169, 182, 195, 209, 222):   # roots, torn out of the bank it slept in
        d, ln, w = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a))), rng.uniform(0.20, 0.46), rng.uniform(0.020, 0.034)
        at = V(0, 1.24, -0.05) + d * V(0.50, 0, 0.40)
        side = V(d[2], 0, -d[0]) * rng.uniform(-0.07, 0.07)
        sk.add(curve([at + V(0, 0.06, 0) - d * 0.04, at + d * 0.045 + side - V(0, ln * 0.40, 0), at + d * 0.03 - side - V(0, ln * 0.75, 0), at + d * 0.05 + side * 0.4 - V(0, ln + 0.06, 0)], (w * 1.3, w, w * 0.7, 0.008), 9), ROOT,
               {'hips': 0.55, 'skirt' + ('F0' if abs(a) < 90 else 'B0'): 0.45}, 0.015)
    sh.append(sk)

    # What grows on it.
    tr = Shell('trunk', 0.011, 420, soft=0.05, edge=0.01)
    tr.add(curve([(0.60, 2.66, -0.06), (0.50, 2.86, -0.10), (0.66, 3.00, -0.18), (0.60, 3.18, -0.26), (0.74, 3.32, -0.34)], (0.074, 0.052, 0.046, 0.034, 0.014), 12), BARK, 'tree0', 0.01)
    tr.add(curve([(0.64, 2.98, -0.17), (0.82, 3.06, -0.14), (0.92, 3.22, -0.20), (1.06, 3.28, -0.22)], (0.036, 0.028, 0.020, 0.009), 8), BARK, 'tree1', 0.02)
    tr.add(curve([(0.61, 3.16, -0.25), (0.46, 3.26, -0.30), (0.40, 3.40, -0.36)], (0.026, 0.019, 0.008), 6), BARK, 'tree1', 0.015)
    for a, L in ((0.3, 0.24), (1.6, 0.18), (2.7, 0.26), (4.3, 0.22), (5.4, 0.20)):
        tr.add(curve([V(0.60, 2.74, -0.07), V(0.60 + 0.10 * np.cos(a), 2.72, -0.07 + 0.10 * np.sin(a)), V(0.60 + L * np.cos(a + 0.3), 2.66, -0.07 + L * np.sin(a + 0.3))], (0.045, 0.034, 0.012), 6), BARK, {'chest': 0.8, 'tree0': 0.2}, 0.03)
    sh.append(tr)
    lf = Shell('leaves', 0.017, 300, soft=0.05, edge=0.03, light=0.6)
    for c, q in (((0.70, 3.40, -0.34), (0.19, 0.10, 0.17)), ((1.00, 3.30, -0.20), (0.17, 0.08, 0.14)), ((0.40, 3.42, -0.36), (0.13, 0.07, 0.12)), ((0.86, 3.50, -0.36), (0.13, 0.07, 0.12))):
        lf.add(shift(ell(c, q), lambda p: 0.034 * noise(p, 0.075, 12)), LEAF, 'tree1', 0.01)
        lf.paint(ell(V(c) - [0, q[1] * 1.0, 0], (q[0], q[1] * 0.7, q[2])), MOSS_DEEP, 0.06, 0.8)
    sh.append(lf)
    mu = Shell('brackets', 0.010, 900, soft=0.01, edge=0.004)
    caps = []
    for y, a, q, rk, x in ((2.60, 20, 0.15, R_, -0.78), (2.50, 34, 0.12, R_, -0.78), (2.66, 48, 0.10, R_, -0.78), (2.44, 14, 0.09, R_, -0.78), (2.38, 42, 0.075, R_, -0.78), (2.52, 78, 0.13, R_, -0.78), (2.42, 92, 0.10, R_, -0.78),
                           (2.44, -14, 0.11, L_, 0.80), (2.34, -30, 0.085, L_, 0.80), (2.54, -34, 0.07, L_, 0.80)):   # brackets, one over the other, on the shoulders' faces
        d = V(-np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
        o = V(x, y, 0.10)
        g = np.linspace(0.8, 0, 200)
        o = o + d * g[np.argmax(rk(o + d * g[:, None]) < 0.004)]
        caps.append((o, q))
        lip = shift(ell(o, (q, q * 0.30, q), rot(-10)), lambda p: 0.006 * noise(p, 0.035, 3))
        mu.add(both(lip, plane(o - V(0, q * 0.06, 0), (0, -1, 0))), CAP, 'chest', 0.004)
        mu.paint(both(plane(o - V(0, q * 0.02, 0), (0, 1, 0)), ball(o, q * 1.3)), CREAM, 0.004)
        for w in (0.55, 0.78):                                               # its years, ring on ring
            mu.paint(Prim(lambda p, o=o, r_=q * w: np.abs(np.linalg.norm(p - o, axis=1) - r_) - q * 0.05, o, q * 1.4), '#7C4526', 0.006, 0.6)  # noqa: B023
        mu.paint(Prim(lambda p, o=o, q=q: np.maximum(q * 0.86 - np.linalg.norm(p - o, axis=1), np.linalg.norm(p - o, axis=1) - q * 1.3), o, q * 1.4), CREAM, 0.008, 0.8)  # noqa: B023

    def gills(p):
        """The rim, and all of the under side."""
        t = np.zeros(len(p))
        for o, q in caps:
            r_ = np.linalg.norm(p - o, axis=1) / q
            t = np.maximum(t, (r_ < 1.25) * np.maximum(0.85 * smooth(0.0, -0.12, (p[:, 1] - o[1]) / q), 0.7 * smooth(0.80, 0.98, r_)))
        return between(t * (0.8 + 0.3 * noise(p, 0.03, 7)), '#1E8C86', '#B8FFE6')
    mu.burn = gills
    sh.append(mu)

    pale = lambda c: np.clip(c * V(1.25, 1.22, 1.05) + 0.02, 0, 1)  # noqa: E731
    down = lambda p, w: np.stack([p[:, 0] * 0.6, -0.5 + 0 * p[:, 0], p[:, 2] * 0.9], 1)  # noqa: E731
    fall = lambda p, w: np.tile([0, -1.0, 0.10], (len(p), 1))  # noqa: E731
    sh += [
        Fur('turf', m, 1450, lambda p, w: 0.105 + 0.05 * noise(p, 0.22, 4) + 0.075 * np.clip((2.62 - p[:, 1]) / 0.25, 0, 1), down, width=0.40, lift=54, droop=44, seed=1, tip=pale),
        Fur('sleeves', t, 520, lambda p, w: 0.080 + 0.03 * noise(p, 0.15, 5), down, width=0.40, lift=46, droop=44, seed=2, tip=pale),
        Fur('hairline', cap, 200, lambda p, w: 0.090 + 0 * p[:, 0], lambda p, w: np.stack([p[:, 0], -0.3 + 0 * p[:, 0], p[:, 2] - 0.66], 1), width=0.36, lift=40, droop=46, seed=3, tip=pale),
        Fur('whiskers', bd, 230, lambda p, w: 0.13 + 0 * p[:, 0], fall, width=0.34, lift=20, droop=20, seed=4, tip=pale),
        Fur('foliage', lf, 620, lambda p, w: 0.085 + 0 * p[:, 0], lambda p, w: np.stack([p[:, 0] - 0.72, -0.35 + 0 * p[:, 0], p[:, 2] + 0.3], 1), width=0.62, lift=48, droop=38, seed=5, tip=pale),
    ]

    return Character('mob-mossbrute', r, sh, scale=1.0, lift=-0.6, size=1.9, extras={'walkMps': WALK_MPS})


# What each colour is made of (matter.py).
MATTER = {STONE: 'stone', STONE_LIT: 'stone', STONE_DIM: 'stone', EARTH: 'stone', ROOT: 'bark', BARK: 'bark', LEAF: 'moss', EYE: 'smooth', MOSS: 'moss', MOSS_LIT: 'moss', MOSS_DEEP: 'moss', CAP: 'leather', CREAM: 'bone', '*': 'stone'}
STRANDS = {'hairs': 34, 'wide': (0.012, 0.026), 'spread': 0.92, 'blunt': 0.3}
COAT_ROUGH, DEPTH, FAR_EVERY = 0.9, 0.3, 7
QUALITY = 80, 80, 74     # rough stone all over: a finer picture of it is only a bigger one
