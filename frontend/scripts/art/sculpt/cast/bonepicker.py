"""The Bonepicker (mob type skeleton): a bone thief made of what it stole. A long grinning skull in a torn hood, a bare
ribcage, a rusted pick in the right fist and a sack of other people's bones on its back. It never stops rattling."""
import numpy as np

from scipy.spatial.transform import Rotation

from _folk import folk_rig, gait, ragged, stride_for
from build import Character
from rig import Pose, back, bake, ease, ease_in, ease_out, keys, rot, wave
from sdf import Prim, Shell, V, ball, both, box, cone, curve, ell, noise, shift, torus

BONE, OLD, PIT = '#F1E6C8', '#C8B187', '#26151A'
CLOTH, LINING, TRIM, HEM = '#5F6B7C', '#353C4E', '#B98544', '#8C98A2'
SACK, ROPE, RUST, IRON, WOOD, EYE = '#A5834F', '#D2B276', '#B4633A', '#8A7D7C', '#7E5836', '#FF3A1C'
SCALE = 1.30
WALK_MPS, WALK_S = 1.15, 0.95
RUN_MPS, RUN_S = 2.6, 0.56
GRIP = V(-0.488, 0.805, 0.03)     # where the pick's handle passes through the right fist


def cloth_lining(sh, wall, colour):
    """Hollow a solid sculpt into cloth `wall` thick, the inside in its own colour."""
    solid = Shell('solid', sh.voxel)
    solid.ops = list(sh.ops)
    lo, hi = solid.bounds()
    sh.cut(Prim(lambda p: solid.field(p) + wall, (lo + hi) / 2, np.linalg.norm(hi - lo)), 0.004)
    return sh.paint(Prim(lambda p: solid.field(p) + wall * 0.55, (0, 0, 0), 9), colour, 0.004)


def long_bone(sh, a, b, r, bone, ends=(1.5, 1.5), across=(1, 0, 0), sym=True, colour=BONE):
    """A shaft pinched in the middle, two knuckles at each end."""
    a, b, x = V(a), V(b), V(across) / np.linalg.norm(across)
    m = a * 0.5 + b * 0.5
    sh.add(cone(a, m, r * 1.12, r * 0.86), colour, bone, 0.012, sym)
    sh.add(cone(m, b, r * 0.86, r * 1.12), colour, bone, 0.004, sym)
    for p, e in ((a, ends[0]), (b, ends[1])):
        for s in (1, -1):
            sh.add(ball(p + x * s * r * e * 0.55, r * e), OLD if colour == BONE else colour, bone, 0.016, sym)


def make():
    r = folk_rig(hips=0.93, chest=1.23, neck=1.48, head=1.55, shoulder=0.215, elbow=(0.350, 1.155), wrist=(0.462, 0.885), hip=0.105,
                 knee=0.505, ankle=0.085, lean=0.0)
    r.joint('jaw', 'head', (0, 1.675, 0.015))
    r.joint('eyes', 'head', (0, 1.760, 0.13))
    r.joint('hood', 'head', (0, 1.570, -0.05))
    r.chain('peak', 'hood', [(0.0, 1.970, -0.20), (0.03, 1.950, -0.33)], spring=(0.35, 0.3, 5))
    r.chain('cape', 'chest', [(0, 1.310, -0.20), (0, 1.070, -0.25), (0, 0.850, -0.29)], spring=(0.3, 0.3, 6))
    r.joint('sleeve_L', 'chest', r.at('arm_L'), sym=True)
    r.joint('flap_L', 'hips', r.at('thigh_L'), sym=True)
    r.joint('sack', 'chest', (0, 1.350, -0.24))
    r.joint('pick', 'hand_R', GRIP)
    sh = []

    # Skull: a broad cranium on a long pinched face, brows that scowl, cheekbones that stand clear of the jaw.
    h = Shell('skull', 0.0085, 880, soft=0.003)
    h.add(ell((0, 1.822, -0.02), (0.164, 0.146, 0.182)), BONE, 'head', 0.05)
    h.add(ell((0, 1.698, 0.085), (0.092, 0.090, 0.095)), BONE, 'head', 0.055)
    h.add(cone((0.018, 1.792, 0.176), (0.128, 1.838, 0.112), 0.026, 0.030), BONE, 'head', 0.03, sym=True)
    h.add(cone((0.068, 1.698, 0.150), (0.140, 1.722, 0.080), 0.026, 0.024), BONE, 'head', 0.025, sym=True)
    h.add(cone((0.140, 1.722, 0.080), (0.158, 1.742, -0.03), 0.021, 0.018), OLD, 'head', 0.02, sym=True)
    h.add(cone((0.052, 1.642, 0.118), (0, 1.642, 0.152), 0.028, 0.030), BONE, 'head', 0.03, sym=True)
    h.cut(ell((0.071, 1.760, 0.166), (0.054, 0.048, 0.066), rot(0, 14, 22)), 0.014, PIT, sym=True)
    h.cut(ell((0.013, 1.700, 0.190), (0.012, 0.026, 0.040), rot(0, 0, 20)), 0.006, PIT, sym=True)
    h.cut(ell((0.108, 1.655, 0.070), (0.034, 0.036, 0.060)), 0.02, OLD, sym=True)
    h.cut(ell((0.172, 1.785, 0.065), (0.022, 0.040, 0.060)), 0.03, sym=True)
    h.paint(ell((0.071, 1.760, 0.140), (0.052, 0.046, 0.070), rot(0, 14, 22)), PIT, 0.012, sym=True)
    h.paint(shift(ell((0, 1.670, 0.06), (0.12, 0.05, 0.14)), lambda p: 0.02 * noise(p, 0.05, 3)), OLD, 0.05, 0.7)
    sh.append(h)
    crack = Shell('crack', 0.004, 90, kind='face', light=0, ao=0)
    for path in ([(0.045, 1.948, 0.085), (0.066, 1.915, 0.120), (0.040, 1.885, 0.147), (0.062, 1.845, 0.166)], [(0.050, 1.897, 0.137), (0.090, 1.890, 0.118)]):
        path = [V(q) - h.normal(V(q)[None])[0][0] * (h.field(V(q)[None])[0] + 0.001) for q in path]
        crack.add(curve(path, [0.0035, 0.0065, 0.0055, 0.0030], 6), PIT, 'head', 0.002)
    sh.append(crack)
    j = Shell('jaw', 0.008, 240, soft=0.003)
    j.add(curve([(0.126, 1.692, 0.005), (0.112, 1.600, 0.030), (0.062, 1.558, 0.118), (0, 1.548, 0.146), (-0.062, 1.558, 0.118), (-0.112, 1.600, 0.030),
                 (-0.126, 1.692, 0.005)], [0.018, 0.027, 0.027, 0.032, 0.027, 0.027, 0.018], 14), BONE, 'jaw', 0.02)
    j.add(cone((-0.03, 1.540, 0.150), (0.03, 1.540, 0.150), 0.022), BONE, 'jaw', 0.02)
    sh.append(j)
    # Two shells, or the rows would melt together and stretch when the jaw drops.
    upper, lower = (Shell(n, 0.0045, 130, kind='face', soft=0.002, light=0.3, ao=0.5) for n in ('upper teeth', 'lower teeth'))
    for i, a in enumerate(np.radians([-62, -40, -20, -1, 19, 40, 61])):
        x, z = 0.078 * np.sin(a), 0.066 + 0.098 * np.cos(a)
        if i != 4:
            upper.add(box((x, 1.618 + 0.004 * (i % 2), z), (0.0125, 0.021, 0.008), 0.006, rot(0, np.degrees(a), (i % 3 - 1) * 5)), '#FFF6DC', 'head', 0.001)
        if i not in (0, 2, 6):
            lower.add(box((x * 0.92, 1.580, z - 0.012), (0.0115, 0.017, 0.008), 0.006, rot(0, np.degrees(a), (i % 2) * 8 - 4)), '#F4E4B8', 'jaw', 0.001)
    sh += [upper, lower]
    eyes = Shell('eyes', 0.005, 130, kind='glow', edge=0.004)
    for s in (1, -1):
        eyes.add(ell((s * 0.066, 1.758, 0.128), (0.034, 0.025, 0.020), rot(0, 0, s * 20)), EYE, 'eyes', 0)
        eyes.add(ell((s * 0.063, 1.758, 0.140), (0.018, 0.013, 0.014), rot(0, 0, s * 20)), '#FFD36A', 'eyes', 0)
    sh.append(eyes)

    # Spine and ribs. Few ribs, and thick: gaps must still show at ten metres.
    b = Shell('ribs', 0.0085, 800, soft=0.003)
    for w, y, z in ((0.150, 1.395, 0.125), (0.176, 1.315, 0.150), (0.178, 1.233, 0.150), (0.156, 1.155, 0.128)):
        b.add(curve([(0.015, y + 0.030, -0.105), (w * 0.72, y + 0.030, -0.098), (w, y, 0.0), (w * 0.74, y - 0.030, z * 0.78), (0.018, y - 0.012, z)],
                    [0.016, 0.019, 0.020, 0.019, 0.015], 9), BONE, 'chest', 0.010, sym=True)
    b.add(cone((0, 1.415, 0.118), (0, 1.160, 0.142), 0.024, 0.018, flat=((0, 0, 1), 0.6)), BONE, 'chest', 0.012)
    b.add(cone((0, 1.170, 0.140), (0.004, 1.115, 0.130), 0.016, 0.008), OLD, 'chest', 0.012)
    b.add(cone((0, 1.470, -0.07), (0, 1.160, -0.10), 0.030, 0.032), OLD, 'chest', 0.012)
    b.add(cone((0.02, 1.445, 0.10), (0.170, 1.440, 0.03), 0.019, 0.021), BONE, 'chest', 0.015, sym=True)
    b.cut(ell((-0.165, 1.240, 0.085), (0.05, 0.034, 0.05)), 0.004, PIT)        # one rib long since snapped
    sh.append(b)
    s = Shell('spine', 0.009, 210, soft=0.004)
    for y, z, bone in ((1.115, -0.085, {'spine': 0.4, 'chest': 0.6}), (1.055, -0.065, 'spine'), (0.995, -0.050, {'spine': 0.5, 'hips': 0.5})):
        s.add(cone((0, y - 0.014, z), (0, y + 0.014, z), 0.040, 0.034), BONE, bone, 0.006)
        s.add(cone((0, y, z - 0.02), (0, y - 0.018, z - 0.075), 0.015, 0.011), OLD, bone, 0.01)
    for y, z, bone in ((1.505, -0.035, {'chest': 0.4, 'neck': 0.6}), (1.555, -0.020, {'neck': 0.5, 'head': 0.5})):
        s.add(cone((0, y - 0.012, z), (0, y + 0.012, z), 0.036, 0.032), BONE, bone, 0.006)
    sh.append(s)
    p = Shell('pelvis', 0.009, 260, soft=0.003)
    p.add(ell((0.088, 0.955, -0.015), (0.075, 0.074, 0.040), rot(-14, 30, -26)), BONE, 'hips', 0.02, sym=True)
    p.add(ell((0, 0.945, -0.050), (0.055, 0.060, 0.038)), OLD, 'hips', 0.03)
    p.add(cone((0.105, 0.900, 0.0), (0.025, 0.865, 0.045), 0.036, 0.024), BONE, 'hips', 0.02, sym=True)
    p.cut(ell((0.080, 0.995, 0.035), (0.055, 0.050, 0.040)), 0.02, OLD, sym=True)
    sh.append(p)

    # Limbs: every bone its own piece, so nothing bends that should not, and all of it can come apart.
    a = Shell('humerus', 0.009, 200, soft=0.002)
    long_bone(a, (0.222, 1.425, 0.0), (0.345, 1.170, 0.0), 0.0215, 'arm_L', (1.75, 1.35), (1, 0.4, 0))
    sh.append(a)
    f = Shell('forearm', 0.0075, 270, soft=0.002)
    f.add(cone((0.356, 1.168, -0.026), (0.460, 0.905, 0.010), 0.021, 0.0135), BONE, 'fore_L', 0.006, sym=True)
    f.add(cone((0.352, 1.138, 0.012), (0.462, 0.908, 0.042), 0.0135, 0.020), BONE, 'fore_L', 0.006, sym=True)
    f.add(ball((0.349, 1.170, -0.014), 0.031), OLD, 'fore_L', 0.02, sym=True)
    f.add(ell((0.462, 0.900, 0.025), (0.026, 0.024, 0.036)), OLD, 'fore_L', 0.02, sym=True)
    sh.append(f)

    hl = Shell('open hand', 0.0058, 430, soft=0.002)
    w, d = r.at('hand_L'), V(0.383, -0.924, 0)
    out, inn = V(0, 0, 1), V(-0.924, -0.383, 0)
    hl.add(ell(w + d * 0.012, (0.024, 0.026, 0.036)), OLD, 'hand_L', 0.012)
    for i, (o, ln) in enumerate(((0.040, 0.92), (0.014, 1.05), (-0.013, 1.0), (-0.038, 0.82))):
        k = w + d * 0.090 + out * o * 1.25 + inn * -0.006
        m = k + (d * 0.92 + inn * 0.30 + out * o * 3) * 0.066 * ln
        t = m + (d * 0.70 + inn * 0.75) * 0.048 * ln
        e = t + (d * 0.25 + inn * 0.95) * 0.042 * ln
        hl.add(cone(w + d * 0.02 + out * o * 0.6, k, 0.0115, 0.0125), BONE, 'hand_L', 0.008)
        hl.add(ball(k, 0.0165), OLD, 'hand_L', 0.008)
        hl.add(cone(k, m, 0.0125, 0.0105), BONE, 'hand_L', 0.006)
        hl.add(ball(m, 0.0145), OLD, 'hand_L', 0.007)
        hl.add(cone(m, t, 0.0110, 0.0095), BONE, 'hand_L', 0.006)
        hl.add(cone(t, e, 0.0115, 0.0045), BONE, 'hand_L', 0.006)
    k = w + d * 0.045 + out * 0.062 + inn * 0.012
    m = k + (d * 0.75 + out * 0.45 + inn * 0.35) * 0.052
    hl.add(cone(w + d * 0.012 + out * 0.02, k, 0.0135, 0.0145), BONE, 'hand_L', 0.008)
    hl.add(cone(k, m, 0.0125, 0.0115), BONE, 'hand_L', 0.006)
    hl.add(cone(m, m + (d * 0.8 + inn * 0.6) * 0.042, 0.0120, 0.0045), BONE, 'hand_L', 0.006)
    sh.append(hl)
    # The right hand is a fist closed round the handle, which runs front to back through it.
    hr = Shell('fist', 0.0058, 330, soft=0.002)
    w, d = r.at('hand_R'), V(-0.383, -0.924, 0)
    inn = V(0.924, -0.383, 0)
    g = V(GRIP[0], GRIP[1], 0)
    hr.add(ell(w + d * 0.012, (0.024, 0.026, 0.036)), OLD, 'hand_R', 0.012)
    for o, q in ((0.046, 0.94), (0.016, 1.0), (-0.014, 1.0), (-0.043, 0.92)):
        z = V(0, 0, w[2] + 0.004 + o)
        ring = [g + z + (np.cos(t) * -inn + np.sin(t) * d) * 0.037 * q for t in np.radians([-22, 40, 105, 170, 215])]
        hr.add(cone(w + d * 0.02 + out * o * 0.5, ring[0], 0.0115, 0.0130), BONE, 'hand_R', 0.008)
        hr.add(ball(ring[0], 0.0175), OLD, 'hand_R', 0.008)
        for u, v, ra in zip(ring, ring[1:], (0.0135, 0.0130, 0.0120, 0.0105)):
            hr.add(cone(u, v, ra, ra * 0.95), BONE, 'hand_R', 0.005)
    hr.add(curve([w + d * 0.015 + out * 0.03, g + V(0, 0, w[2] + 0.075) - d * 0.035 + inn * 0.01, g + V(0, 0, w[2] + 0.066) + inn * 0.036 + d * 0.012],
                 [0.0135, 0.0145, 0.0095], 5), BONE, 'hand_R', 0.006)
    sh.append(hr)

    t = Shell('femur', 0.0095, 190, soft=0.002)
    long_bone(t, (0.108, 0.885, 0.0), (0.116, 0.532, 0.012), 0.0250, 'thigh_L', (1.45, 1.45))
    sh.append(t)
    c = Shell('shin', 0.0085, 270, soft=0.002)
    c.add(cone((0.112, 0.480, 0.014), (0.122, 0.105, 0.0), 0.0275, 0.0175), BONE, 'shin_L', 0.006, sym=True)
    c.add(cone((0.150, 0.455, -0.012), (0.148, 0.115, -0.014), 0.0125, 0.0135), BONE, 'shin_L', 0.004, sym=True)
    c.add(ell((0.117, 0.482, 0.006), (0.049, 0.026, 0.036)), OLD, 'shin_L', 0.018, sym=True)
    c.add(ell((0.117, 0.518, 0.048), (0.026, 0.031, 0.017)), BONE, 'shin_L', 0.008, sym=True)
    c.add(ell((0.130, 0.105, -0.004), (0.040, 0.023, 0.030)), OLD, 'shin_L', 0.018, sym=True)
    sh.append(c)
    ft = Shell('feet', 0.0075, 390, soft=0.002)
    ft.add(ell((0.125, 0.056, -0.045), (0.032, 0.034, 0.045)), OLD, 'foot_L', 0.02, sym=True)
    ft.add(ell((0.126, 0.066, 0.015), (0.040, 0.030, 0.050)), BONE, 'foot_L', 0.025, sym=True)
    for i, (x, ln) in enumerate(((-0.036, 1.0), (-0.012, 1.02), (0.012, 0.94), (0.036, 0.82))):
        k = V(0.128 + x * 1.15, 0.036, 0.045 + 0.075 * ln)
        ft.add(cone((0.127 + x * 0.6, 0.058, 0.03), k, 0.0140, 0.0145), BONE, 'foot_L', 0.008, sym=True)
        ft.add(ball(k, 0.0185), OLD, 'foot_L', 0.007, sym=True)
        ft.add(cone(k, k + V(x * 0.35, -0.018, 0.066 * ln), 0.0140, 0.0075), BONE, 'foot_L', 0.005, sym=True)
    sh.append(ft)

    # The hood and mantle.
    m = Shell('hood', 0.0095, 590, soft=0.02)
    m.add(ell((0, 1.812, -0.050), (0.232, 0.222, 0.232)), CLOTH, 'hood', 0.05)
    m.add(cone((0, 1.670, -0.045), (0, 1.540, -0.040), 0.195, 0.165), CLOTH, {'hood': 0.8, 'chest': 0.2}, 0.06)
    m.add(curve([(0, 1.955, -0.12), (0.01, 2.010, -0.26), (0.03, 1.955, -0.38), (0.05, 1.830, -0.44)], [0.125, 0.085, 0.052, 0.014], 8), CLOTH, {'hood': 0.5, 'peak0': 0.5}, 0.05)
    cloth_lining(m, 0.024, LINING)
    m.cut(cone((0, 1.770, 0.06), (0, 1.770, 0.44), 0.180, 0.30, flat=((1, 0, 0), 0.90)), 0.012)
    m.cut(cone((0, 1.590, 0.06), (0, 1.510, 0.40), 0.10, 0.25), 0.012)
    m.keep(ragged(1.55, 0.05, 11, 4), 0.004)
    m.add(curve([(0.120, 1.585, 0.110), (0.178, 1.690, 0.080), (0.186, 1.810, 0.060), (0.130, 1.945, 0.060), (0.010, 2.002, 0.075), (-0.115, 1.955, 0.060), (-0.186, 1.815, 0.060),
                 (-0.180, 1.690, 0.080), (-0.115, 1.590, 0.110)], [0.012, 0.022, 0.024, 0.024, 0.029, 0.022, 0.024, 0.022, 0.010], 18), HEM, 'hood', 0.012)
    sh.append(m)

    c = Shell('mantle', 0.011, 650, soft=0.05)
    c.add(cone((0, 1.500, -0.03), (0, 1.430, -0.02), 0.150, 0.205, flat=((0, 0, 1), 0.82)), CLOTH, 'chest', 0.05)
    c.add(cone((0.10, 1.455, -0.02), (0.235, 1.405, -0.01), 0.095, 0.082), CLOTH, {'chest': 0.7, 'sleeve_L': 0.3}, 0.06, sym=True)
    c.add(cone((0.235, 1.405, -0.01), (0.290, 1.305, -0.01), 0.082, 0.090), CLOTH, {'chest': 0.3, 'sleeve_L': 0.7}, 0.04, sym=True)
    c.add(cone((0, 1.430, -0.10), (0, 1.170, -0.13), 0.215, 0.235, flat=((0, 0, 1), 0.62)), CLOTH, {'chest': 0.6, 'cape0': 0.4}, 0.05)
    c.add(cone((0, 1.170, -0.13), (0, 0.930, -0.16), 0.235, 0.26, flat=((0, 0, 1), 0.62)), CLOTH, 'cape1', 0.05)
    c.add(cone((0, 0.930, -0.16), (0, 0.50, -0.20), 0.26, 0.30, flat=((0, 0, 1), 0.62)), CLOTH, 'cape2', 0.05)
    folds = lambda q: 0.012 * np.sin(np.arctan2(q[:, 0], -q[:, 2] - 0.02) * 9) * np.clip((1.32 - q[:, 1]) * 2.2, 0, 1)
    c.ops = [(o, shift(pr, folds), k, col, bo) for o, pr, k, col, bo in c.ops]
    patches = Shell('patches', 0.0075, 150, soft=0.02, ao=0.6)
    outside = Shell('outside', 0.011)
    outside.ops = list(c.ops)
    for at, turn, half, bone in (((0.165, 1.425, 0.12), rot(0, 0, -30), (0.046, 0.042, 0.10), 'chest'), ((-0.10, 0.90, -0.30), rot(0, 0, 9), (0.062, 0.070, 0.10), 'cape1')):
        patches.add(both(box(at, half, 0.006, turn), Prim(lambda q: outside.field(q) - 0.007, at, 0.3)), TRIM, bone, 0)
    sh.append(patches)
    cloth_lining(c, 0.024, LINING)
    c.cut(cone((0, 1.630, -0.03), (0, 1.450, -0.03), 0.150, 0.110), 0.01)
    c.cut(Prim(lambda q: np.maximum(np.maximum(q[:, 1] - 1.315 - 0.02 * np.sin(q[:, 0] * 60), -(q[:, 2] + 0.105 - 0.03 * np.sin(q[:, 1] * 21))), -2 + 0 * q[:, 0]), (0, 1, 0), 9), 0.008)
    c.keep(ragged(0.80, 0.22, 11, 6), 0.005)
    c.cut(ell((0.115, 0.930, -0.36), (0.034, 0.060, 0.12), rot(0, 0, 24)), 0.006)
    c.paint(Prim(lambda q: q[:, 1] - 0.77 - 0.05 * noise(q, 0.09, 2), (0, 0, 0), 9), '#7A7568', 0.10, 0.8)
    sh.append(c)

    # The rag about its hips.
    g = Shell('rag', 0.009, 250, soft=0.05)
    g.add(cone((0, 0.935, -0.005), (0, 0.710, 0.0), 0.150, 0.195, flat=((0, 0, 1), 0.80)), CLOTH, {'hips': 1}, 0.02)
    g.add(cone((0.09, 0.790, 0), (0.105, 0.56, 0.01), 0.125, 0.125), CLOTH, {'hips': 0.3, 'flap_L': 0.7}, 0.05, sym=True)
    cloth_lining(g, 0.022, LINING)
    g.cut(cone((0, 1.020, 0), (0, 0.915, 0), 0.18, 0.125), 0.01)
    g.keep(ragged(0.77, 0.17, 7, 12), 0.005)
    sh.append(g)
    o = Shell('rope', 0.0075, 180, soft=0.02)
    o.add(torus((0, 0.918, -0.004), 0.146, 0.020, squash=0.82), ROPE, 'hips', 0)
    o.add(ball((0.070, 0.916, 0.112), 0.031), ROPE, 'hips', 0.008)
    o.add(curve([(0.070, 0.916, 0.120), (0.092, 0.830, 0.148), (0.086, 0.750, 0.162)], [0.016, 0.015, 0.019], 5), ROPE, 'hips', 0.008)
    sh.append(o)

    # The sack: a hunch in silhouette, other people's bones standing out of it.
    k = Shell('sack', 0.011, 220, soft=0.02)
    k.add(ell((0.01, 1.170, -0.345), (0.165, 0.185, 0.125), rot(-8, 0, 8)), SACK, 'sack', 0.04)
    k.add(cone((-0.02, 1.330, -0.32), (-0.035, 1.405, -0.315), 0.080, 0.095), SACK, 'sack', 0.05)
    k.cut(cone((-0.034, 1.395, -0.315), (-0.045, 1.530, -0.31), 0.066, 0.10), 0.01, '#54402A')
    k.paint(box((0.07, 1.130, -0.45), (0.055, 0.06, 0.08), 0.01, rot(0, 0, 14)), TRIM, 0.006)
    sh.append(k)
    q = Shell('loot', 0.0085, 190, soft=0.002)
    long_bone(q, (-0.02, 1.290, -0.33), (0.175, 1.610, -0.455), 0.020, 'sack', (1, 1.75), (1, -0.3, 0), sym=False)
    long_bone(q, (-0.05, 1.290, -0.31), (-0.195, 1.540, -0.430), 0.0175, 'sack', (1, 1.7), (1, 0.4, 0), sym=False, colour=OLD)
    q.add(torus((-0.024, 1.345, -0.318), 0.080, 0.016), ROPE, 'sack', 0)
    sh.append(q)

    # The pick, along +Z from the fist, its long beak hanging down: down is the way it bites.
    k = Shell('handle', 0.0085, 80, soft=0.01)
    k.add(curve([GRIP + V(0, 0, -0.20), GRIP + V(0, 0.006, 0.15), GRIP + V(0, -0.004, 0.40), GRIP + V(0, 0, 0.66)], [0.021, 0.018, 0.019, 0.022], 8), WOOD, 'pick', 0)
    k.add(torus(GRIP + V(0, 0, -0.10), 0.019, 0.010, axis=(0, 0, 1)), ROPE, 'pick', 0.004)
    sh.append(k)
    k = Shell('pick head', 0.0085, 230, soft=0.01)
    at = GRIP + V(0, 0, 0.60)
    k.add(box(at, (0.036, 0.055, 0.045), 0.012), IRON, 'pick', 0.01)
    k.add(curve([at, at + V(0, -0.14, 0.012), at + V(0, -0.27, -0.040), at + V(0, -0.375, -0.125)], [0.043, 0.038, 0.026, 0.005], 8, flat=((1, 0, 0), 0.62)), IRON, 'pick', 0.015)
    k.add(curve([at, at + V(0, 0.12, 0.008), at + V(0, 0.225, -0.030)], [0.043, 0.036, 0.034], 6, flat=((1, 0, 0), 0.60)), IRON, 'pick', 0.015)
    k.add(box(at + V(0, 0.235, -0.036), (0.046, 0.018, 0.022), 0.008, rot(18, 0, 0)), IRON, 'pick', 0.015)
    k.paint(shift(ell(at + V(0, -0.07, 0.0), (0.2, 0.23, 0.10)), lambda p: 0.06 * noise(p, 0.05, 7)), RUST, 0.03, 0.95)
    k.paint(shift(ball(at + V(0, 0.22, -0.03), 0.05), lambda p: 0.03 * noise(p, 0.04, 9)), RUST, 0.03, 0.9)
    sh.append(k)

    clips = moves(r)
    return Character('mob-bonepicker', r, sh, clips, scale=SCALE, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# --- How it moves -----------------------------------------------------------------------------------------------------

def aim(x, y):
    """The rotation whose first axis is x and whose second leans toward y."""
    x = V(x) / np.linalg.norm(x)
    y = V(y) - x * (x @ V(y))
    y = y / np.linalg.norm(y)
    return np.stack([x, y, np.cross(x, y)], 1)


def turn_between(A, B, t):
    return A @ Rotation.from_rotvec(Rotation.from_matrix(A.T @ B).as_rotvec() * t).as_matrix()


def snap(t, *at, hold=0.72):
    """Bones do not ease about: hold a value, then flick to the next. `at` are evenly spaced around the loop."""
    n = len(at)
    i = int(t * n) % n
    u = max(0, (t * n) % 1 - hold) / (1 - hold)
    return at[i] + (at[(i + 1) % n] - at[i]) * back(u, 2.2)


def moves(r):
    grip_off = GRIP - r.at('hand_R')
    rest_pick = aim((0, 0, 1), (0, -1, 0))
    rest_open = aim((0.383, -0.924, 0), (-0.924, -0.383, 0))

    def wield(p, at, shaft, beak, pole=(-0.8, -0.5, -0.6)):
        """Right fist at a place in the chest's rest frame, the handle along shaft, the long point toward beak."""
        CR, cp = p.world('chest')
        R = CR @ aim(shaft, beak) @ rest_pick.T
        p.reach('arm_R', 'fore_R', 'hand_R', cp + CR @ (V(at) - r.at('chest')) - R @ grip_off, CR @ V(pole), R)

    def open_hand(p, at, fingers, palm, pole=(0.8, -0.4, -0.7)):
        CR, cp = p.world('chest')
        p.reach('arm_L', 'fore_L', 'hand_L', cp + CR @ (V(at) - r.at('chest')), CR @ V(pole), CR @ aim(fingers, palm) @ rest_open.T)

    def there(p, a):
        """A hold given in the character's space, as the chest sees it."""
        CR, cp = p.world('chest')
        return {n: CR.T @ (v - cp) + r.at('chest') if n == 'at' else CR.T @ v for n, v in a.items()}

    def dress(p):
        """The cloth on its shoulders and hips goes part of the way with the limb beneath."""
        for s_ in ('_L', '_R'):
            for cloth, limb, k in (('sleeve', 'arm', 0.55), ('flap', 'thigh', 0.8)):
                p.R[r.i(cloth + s_)] = turn_between(np.eye(3), p.R[r.i(limb + s_)], k)
        return p

    def feet(p, L=(0, 0, 0, 0), R=(0, 0, 0, 0), out=(14, 20)):
        """Each foot moved (x, y, z, pitch) from where it rests."""
        for s_, sg, f, o in (('_L', 1, L, out[0]), ('_R', -1, R, out[1])):
            p.reach('thigh' + s_, 'shin' + s_, 'foot' + s_, r.at('foot' + s_) + V(f[:3]), (sg * 0.30, 0, 1), rot(0, sg * o, 0) @ rot(f[3], 0, 0))
        return p

    def tread(p, s_, z, y, pitch, out=12, x=0.0, pole=0.15):
        """A foot z ahead of rest and y up, turned about its heel or its toes, so whichever touches holds its place."""
        sg, R = (1 if s_ == '_L' else -1), rot(pitch, 0, 0)
        pivot = V(0, -0.075, 0.185) if pitch > 0 else V(0, -0.082, -0.085)
        yaw = rot(0, sg * out, 0)
        p.reach('thigh' + s_, 'shin' + s_, 'foot' + s_, r.at('foot' + s_) + V(sg * x, y, z) + yaw @ (pivot - R @ pivot), (sg * pole, 0, 1), yaw @ R)

    def crouch(k=1.0):
        p = Pose(r)
        p.move('hips', y=-0.075 * k, z=-0.03 * k).rot('hips', 8 * k)
        p.rot('cape0', -16 * k).rot('cape1', -9 * k)  # cloth hangs straight, whatever the back does
        return p.rot('spine', 13 * k).rot('chest', 13 * k).rot('neck', 14 * k).rot('head', -34 * k)

    CARRY = dict(at=V(-0.40, 1.09, 0.27), shaft=V(-0.42, 0.88, 0.05), beak=V(-0.25, -0.05, 1))
    CLAW = dict(at=V(0.40, 1.06, 0.22), fingers=V(0.10, -0.45, 0.9), palm=V(-0.6, -0.75, -0.2))
    STANCE = dict(L=(0.045, 0, 0.09, 0), R=(-0.055, 0, -0.08, 0))

    def mix(a, b, k):
        return {n: V(a[n]) * (1 - k) + V(b[n]) * k for n in a}

    def idle(t):
        p = crouch()
        rattle = 0.9 * np.sin(2 * np.pi * 18 * t) * np.clip(np.sin(2 * np.pi * 2 * t) * 3 - 2, 0, 1)
        p.move('hips', x=snap(t, 0.018, 0.018, -0.022, -0.022), y=0.008 * wave(t, 2)).rot('hips', 0, 0, snap(t, 2, 2, -3, -3))
        p.rot('chest', -2.0 * wave(t, 2) + rattle, snap(t, -4, 5, 5, -4), snap(t, -3, -3, 4, 4))
        p.rot('neck', rattle, 0, 0).rot('head', snap(t, 0, 4, -3, 0), snap(t, 6, 24, -22, -12), snap(t, -9, 7, 12, -9))
        p.rot('jaw', 5 + 9 * max(0, wave(t, 8)) * (0.25 < t < 0.5) + 3 * abs(rattle))
        k = wave(t, 2, -0.08)
        wield(p, CARRY['at'] + V(0.004 * k, 0.014 * k, 0), CARRY['shaft'] + V(0, 0, 0.05 * k + 0.02 * rattle), CARRY['beak'])
        open_hand(p, CLAW['at'] + V(0, 0.012 * k, 0.01 * rattle), CLAW['fingers'] + V(0, 0.15 * k, 0), CLAW['palm'])
        return dress(feet(p, **STANCE))

    def walk(t):
        # A prowl on springs: high knees, a dip and a pop on each step, the skull nodding against the beat.
        p = crouch(0.9)
        step_len = stride_for(WALK_MPS / SCALE, WALK_S, 0.58)
        gait(r, p, t, step_len, lift=0.15, bob=0.030, sway=0.026, roll=6, twist=11, width=0.02, toe_out=12, stance=0.58)
        p.move('hips', y=-0.035)
        for s_, ph in (('_L', t % 1), ('_R', (t + 0.5) % 1)):
            u, v = ph / 0.58, (ph - 0.58) / 0.42
            if u < 1:
                tread(p, s_, step_len * (0.5 - u), 0, keys(u, (0, -14), (0.2, 0, ease_out), (0.62, 0), (1, 34, ease_in)), x=0.02)
            else:
                tread(p, s_, step_len * (ease(v) - 0.5), 0.13 * np.sin(np.pi * v), keys(v, (0, 34), (0.4, 30), (1, -14)), x=0.02)
        p.rot('chest', 4 * wave(t, 2, 0.15), 0, 4 * wave(t, 1, 0.05))
        p.rot('head', 7 * wave(t, 2, 0.38), 5 * wave(t, 1, 0.3), 8 * wave(t, 1, 0.12)).rot('jaw', 4 + 9 * max(0, wave(t, 2, 0.3)))
        s_ = wave(t, 1, 0.25)
        wield(p, CARRY['at'] + V(0, 0.03 * wave(t, 2, 0.1), 0.09 * s_), CARRY['shaft'] + V(0.05 * wave(t, 1), 0, -0.22 * s_), CARRY['beak'])
        open_hand(p, CLAW['at'] + V(0, 0.03 * wave(t, 2, 0.15), -0.13 * s_), CLAW['fingers'] + V(0, -0.25 * s_, 0), CLAW['palm'])
        return dress(p)

    def run(t):
        # Nothing on it weighs anything: long leaps, pick cocked over the shoulder, the other hand already grabbing.
        stance, stride = 0.36, stride_for(RUN_MPS / SCALE, RUN_S, 0.36)
        p = crouch(1.0)
        hop = np.cos(4 * np.pi * (t - 0.18))
        p.move('hips', x=0.02 * wave(t, 1, 0.07), y=0.005 - 0.045 * hop).rot('hips', 12, -13 * wave(t, 1, 0.32), 5 * wave(t, 1, 0.07))
        p.rot('spine', 4, 8 * wave(t, 1, 0.32)).rot('chest', 5 + 4 * hop, 14 * wave(t, 1, 0.32), -4 * wave(t, 1, 0.07))
        p.rot('head', -20 - 7 * np.cos(4 * np.pi * (t - 0.26)), -4 * wave(t, 1, 0.32), 9 * wave(t, 1, 0.16)).rot('jaw', 9 + 8 * np.cos(4 * np.pi * (t - 0.30)))
        for s_, ph in (('_L', t), ('_R', t + 0.5)):
            u, v = (ph % 1) / stance, (ph % 1 - stance) / (1 - stance)
            if u < 1:
                tread(p, s_, stride * (0.5 - u) + 0.03, 0, keys(u, (0, -8), (0.25, 0), (0.55, 0), (1, 38, ease_in)), 6, -0.02)
            else:
                z = keys(v, (0, -0.5), (0.25, -0.62, ease_out), (0.80, 0.72), (1, 0.5)) * stride
                tread(p, s_, z + 0.03, keys(v, (0, 0), (0.34, 0.27), (0.68, 0.22), (1, 0, ease_in)), keys(v, (0, 38), (0.25, 66), (0.7, 2), (1, -8)), 6, -0.02)
        k, b = wave(t, 1, 0.32), np.cos(4 * np.pi * (t - 0.26))
        wield(p, V(-0.44, 1.42 + 0.03 * b, 0.12 + 0.07 * k), V(-0.38, 0.80, -0.42 - 0.12 * k), V(-0.1, 0.45, 0.9))
        open_hand(p, V(0.36, 1.50 + 0.03 * b - 0.05 * k, 0.44 - 0.13 * k), V(-0.05, 0.55 + 0.2 * k, 0.8), V(-0.35, -0.8, 0.5))
        return dress(p)

    BACK = dict(at=V(-0.47, 1.93, 0.05), shaft=V(-0.10, 0.80, -0.60), beak=V(0, 0.60, 0.80))
    POINT = dict(at=V(0.50, 1.40, 0.43), fingers=V(0.12, 0.35, 0.93), palm=V(-0.3, -0.9, 0.3))

    def coil(p, e, shake=0.0):
        p.move('hips', x=-0.03 * e, y=-0.045 * e, z=-0.12 * e).rot('hips', -10 * e, -14 * e, 3 * e)
        p.rot('spine', -11 * e, -6 * e).rot('chest', -17 * e, -10 * e, 7 * e).rot('neck', 4 * e, 10 * e).rot('head', 10 * e, 18 * e, 5 * e + 60 * shake).rot('jaw', 5 + 22 * e)
        return p

    def windup(t):
        e = keys(t, (0, 0), (0.62, 1), (1, 1.07))
        shake = 0.010 * np.sin(t * 70) * np.clip((t - 0.55) * 4, 0, 1) * (t < 0.999)
        p = coil(crouch(), e, shake)
        a = mix(CARRY, BACK, e)
        # The fist rounds the shoulder instead of cutting through it.
        wield(p, a['at'] + V(-0.14, 0, 0.05) * np.sin(np.pi * min(e, 1)) + V(shake, 0, 0), a['shaft'], a['beak'], (-0.9, 0.1 * e - 0.5, -0.5))
        c = mix(CLAW, POINT, e)
        open_hand(p, c['at'], c['fingers'] + V(shake * 6, 0, 0), c['palm'])
        lift = np.sin(np.pi * 0.62 * min(e, 1))
        return dress(feet(p, L=(0.045, 0.10 * lift, 0.09 + 0.05 * e, -14 * e), R=STANCE['R']))

    OVER = dict(at=V(-0.30, 1.84, 0.40), shaft=V(0.12, 0.90, 0.10), beak=V(0, 0, 1))
    BITE = dict(at=V(-0.03, 0.72, 0.90), shaft=V(0.10, -0.60, 0.79), beak=V(0, -0.79, -0.60))     # on the ground, not on the body

    def strike(t):
        # Contact by a tenth of a second; the point sticks, it wrenches it free and skips back.
        w = keys(t, (0, 1.07), (0.17, 0, ease_in), (1, 0))
        e = keys(t, (0, 0), (0.17, 1, lambda u: ease_in(u, 1.6)), (0.42, 1.04), (0.56, 0.80, ease_in), (1, 0, ease))
        p = coil(crouch(), w)
        p.move('hips', y=-0.10 * e, z=0.17 * e).rot('hips', 10 * e, 16 * e).rot('spine', 8 * e, 8 * e).rot('chest', 7 * e, 12 * e).rot('head', -20 * e, -20 * e).rot('jaw', 16 * e)
        if t < 0.085:
            a = mix({n: v * 1.07 + CARRY[n] * -0.07 for n, v in BACK.items()}, OVER, ease_in(t / 0.085, 1.3))
        elif t < 0.17:
            a = mix(OVER, there(p, BITE), ease_out((t - 0.085) / 0.085, 1.2))
        else:
            k = keys(t, (0.17, 0), (0.42, 0), (0.56, 0.24, ease_out), (1, 1))
            a = mix(there(p, BITE), CARRY, k)
            a['at'] = a['at'] + V(-0.06, 0.12, 0.05) * np.sin(np.pi * k)
        judder = 0.9 * np.sin(t * 110) * keys(t, (0.17, 1), (0.36, 0)) * (t > 0.17)
        p.rot('chest', judder)
        wield(p, a['at'], a['shaft'], a['beak'], (-0.9, -0.3, -0.5))
        c = mix(mix(CLAW, POINT, w), dict(at=V(0.46, 1.20, -0.20), fingers=V(0.5, 0.1, -0.85), palm=V(0, -0.9, -0.3)), e)
        open_hand(p, c['at'], c['fingers'], c['palm'])
        lift = keys(t, (0, 0.10 * np.sin(np.pi * 0.62)), (0.15, 0, ease_in), (0.55, 0), (0.75, 0.07), (0.95, 0))
        z = keys(t, (0, 0.143), (0.15, 0.34), (0.55, 0.34), (0.95, 0.09))
        return dress(feet(p, L=(0.045, lift, z, -14 * w), R=(-0.055, 0.035 * e, -0.08, 26 * e)))

    def jolt(p, e, k=1.0):
        """A blow: every joint jumps out of its socket, then the lot clacks home."""
        p.move('hips', y=-0.05 * e, z=-0.10 * e).rot('hips', -10 * e, 12 * e).rot('spine', -10 * e, 8 * e).rot('chest', -14 * e, 18 * e, -6 * e)
        p.rot('head', -18 * e, 22 * e, 16 * e).rot('jaw', 32 * e)
        p.move('spine', y=0.025 * e * k).move('chest', y=0.035 * e * k, z=-0.02 * e).move('head', y=0.055 * e * k, z=-0.02 * e)

    def hit(t):
        e = keys(t, (0, 0), (0.17, 1, ease_out), (0.36, 0.62), (0.62, -0.12), (1, 0))
        p = idle(0)
        jolt(p, e)
        a, c = mix(CARRY, dict(at=V(-0.48, 1.30, 0.20), shaft=V(-0.85, 0.50, 0.1), beak=V(-0.1, 0.2, 1)), e), mix(CLAW, dict(at=V(0.50, 1.38, 0.18), fingers=V(0.6, 0.7, 0.3), palm=V(0, -0.2, 1)), e)
        k0 = wave(0, 2, -0.08)
        wield(p, a['at'] + V(0.004, 0.014, 0) * k0, a['shaft'] + V(0, 0, 0.05 * k0), a['beak'])
        open_hand(p, c['at'] + V(0, 0.012 * k0, 0), c['fingers'] + V(0, 0.15 * k0, 0), c['palm'])
        for n in ('arm_L', 'arm_R', 'fore_L', 'fore_R'):
            p.move(n, x=(0.03 if n.endswith('L') else -0.03) * max(e, 0))
        return dress(feet(p, **STANCE))

    # Death. Each piece: when it lets go, how long it falls, where its joint lands (x, z), how it lies, and the balls
    # (rest position, radius) it can rest on.
    def lying(bone, along, face=(0, -1, 0)):
        """A limb laid along a heading: its length from this joint to the next, its inner side toward face."""
        d, i_ = bone
        return aim(along, face) @ aim(d, i_).T

    def ends(a, b, q):
        return [(r.at(a), q), (r.at(b), q)]

    arm, fore, leg = ((0.383, -0.924, 0), (-0.924, -0.383, 0)), ((0.383, -0.924, 0), (-0.924, -0.383, 0)), ((0, -1, 0), (0, 0, 1))
    armr = ((-0.383, -0.924, 0), (0.924, -0.383, 0))
    w, wr = r.at('hand_L'), r.at('hand_R')
    PIECES = {
        'hips': (0.10, 0.30, -0.02, -0.16, rot(0, 30, 0) @ rot(-74, 0, 0), [((0.13, 0.96, -0.03), 0.05), ((-0.13, 0.96, -0.03), 0.05), ((0, 0.93, -0.06), 0.05), ((0.12, 0.72, -0.12), 0.045), ((-0.12, 0.72, -0.12), 0.045)]),
        'chest': (0.12, 0.36, 0.0, 0.02, rot(0, 10, 0) @ rot(66, 0, 0) @ rot(0, 16, 0), [((0, 1.41, 0.13), 0.03), ((0.15, 1.22, 0.10), 0.03), ((-0.15, 1.22, 0.10), 0.03), ((0, 1.12, 0.13), 0.03), ((0.30, 1.33, 0.05), 0.06), ((-0.30, 1.33, 0.05), 0.06)]),
        'head': (0.14, 0.40, 0.10, 0.52, rot(0, 24, 0) @ rot(-6, 0, 27), [((0.05, 1.64, 0.13), 0.03), ((-0.05, 1.64, 0.13), 0.03), ((0.10, 1.60, -0.05), 0.06), ((-0.10, 1.60, -0.05), 0.06), ((-0.03, 1.80, -0.05), 0.225)]),
        'jaw': (0.10, 0.46, -0.30, 0.74, rot(0, -56, 0) @ rot(4, 0, 0), [((0, 1.548, 0.146), 0.032), ((0.112, 1.60, 0.03), 0.027), ((-0.112, 1.60, 0.03), 0.027)]),
        'arm_L': (0.13, 0.36, 0.34, 0.12, lying(arm, (0.5, 0, 0.85)), ends('arm_L', 'fore_L', 0.055)),
        'fore_L': (0.11, 0.40, 0.60, 0.34, lying(fore, (-0.25, 0, 1)), ends('fore_L', 'hand_L', 0.032)),
        'hand_L': (0.09, 0.44, 0.46, 0.76, lying(fore, (-0.7, 0, 0.8)), [(w, 0.03), (w + V(0.035, -0.083, 0.04), 0.018), (w + V(0.035, -0.083, -0.04), 0.018), (w + V(-0.02, -0.225, 0), 0.012)]),
        'arm_R': (0.12, 0.36, -0.36, 0.06, lying(armr, (-0.9, 0, 0.3)), ends('arm_R', 'fore_R', 0.055)),
        'fore_R': (0.10, 0.38, -0.44, 0.30, lying(armr, (-0.6, 0, 0.8)), ends('fore_R', 'hand_R', 0.032)),
        'hand_R': (0.08, 0.40, -0.66, 0.40, lying(armr, (-0.9, 0, 0.2)), [(wr, 0.036), (V(*GRIP), 0.055), (GRIP + V(0, 0, 0.05), 0.05)]),
        'pick': (0.10, 0.44, -0.86, -0.16, aim((-0.42, 0, 0.9), (0.9, 0.0, 0.42)) @ rest_pick.T, [(GRIP + V(0, 0, 0.60), 0.046), (GRIP + V(0, 0, -0.2), 0.024), (GRIP + V(0, -0.37, 0.48), 0.012)]),
        'thigh_L': (0.06, 0.30, 0.16, -0.10, lying(leg, (0.95, 0, -0.35), (0, 1, 0)), ends('thigh_L', 'shin_L', 0.046)),
        'shin_L': (0.05, 0.28, 0.24, 0.30, lying(leg, (0.9, 0, 0.55), (0, 1, 0)), ends('shin_L', 'foot_L', 0.042)),
        'foot_L': (0.04, 0.26, 0.76, 0.10, rot(0, 60, 0) @ rot(0, 0, -78), [((0.17, 0.05, -0.04), 0.022), ((0.17, 0.05, 0.10), 0.026), ((0.10, 0.03, -0.06), 0.02)]),
        'thigh_R': (0.07, 0.30, -0.12, -0.22, lying(leg, (-0.85, 0, -0.55), (0, 1, 0)), ends('thigh_R', 'shin_R', 0.046)),
        'shin_R': (0.06, 0.28, -0.10, 0.62, lying(leg, (-0.95, 0, -0.18), (0, 1, 0)), ends('shin_R', 'foot_R', 0.042)),
        'foot_R': (0.05, 0.30, -0.62, 0.72, rot(0, -120, 0) @ rot(168, 0, 0), [((-0.125, 0.09, 0.0), 0.03), ((-0.125, 0.045, 0.12), 0.02), ((-0.125, 0.06, -0.05), 0.04)]),
        'sack': (0.12, 0.46, 0.18, -0.50, rot(0, 24, 0) @ rot(-74, 0, 0) @ rot(0, 0, 10), [((0.01, 1.17, -0.345), 0.125), ((0.02, 1.12, -0.345), 0.13), ((0.175, 1.61, -0.455), 0.035), ((-0.195, 1.54, -0.43), 0.035)]),
    }

    def standing(t):
        p = idle(0)
        jolt(p, keys(t, (0, 0), (0.10, 1, ease_out), (1, 1)))
        p.move('hips', y=-0.10 * ease_in(t / 0.2, 2) * (t < 0.3))
        k = keys(t, (0, 0), (0.10, 1, ease_out))
        a = mix(CARRY, dict(at=V(-0.50, 1.34, 0.18), shaft=V(-0.85, 0.50, 0.1), beak=V(-0.1, 0.2, 1)), k)
        c = mix(CLAW, dict(at=V(0.50, 1.40, 0.18), fingers=V(0.6, 0.7, 0.3), palm=V(0, -0.2, 1)), k)
        wield(p, a['at'], a['shaft'], a['beak'])
        open_hand(p, c['at'], c['fingers'], c['palm'])
        return dress(feet(p, **STANCE))

    def death(t):
        # The blow lands and whatever held it together lets go, from the ankles up.
        p = standing(min(t, 0.16))
        put = {}
        for n in r.names:
            if n in PIECES and t > PIECES[n][0]:
                at, dur, x, z, R1, balls = PIECES[n]
                R0, p0 = standing(at).world(n)
                u = (t - at) / dur
                p1 = V(x, 0.004 - min((R1 @ (V(b) - r.at(n)))[1] - q for b, q in balls), z)
                h = p0[1] - p1[1]
                m = p0 + (p1 - p0) * ease_out(u / 1.25, 1.5)
                if u < 1:
                    m[1] = p0[1] - h * (u * u * 1.0 if h > 0 else u)
                    R = turn_between(R0, R1, 0.86 * u ** 1.2)
                else:  # one low bounce, then still
                    b = min((u - 1) / 0.42, 1)
                    m[1] = p1[1] + min(0.10 * abs(h) + 0.02, 0.085) * 4 * b * (1 - b)
                    R = turn_between(R0, R1, 0.86 + 0.14 * ease_out(b, 1.6))
                put[n] = (R, m)
        for n in r.names:
            if n in put:
                i = r.i(n)
                PR, pp = p.world(r.names[r.parent[i]])
                p.R[i] = PR.T @ put[n][0]
                p.T[i] = PR.T @ (put[n][1] - pp) - r.offset(i)
        fall = keys(t, (0.12, 0), (0.55, 1))
        for n in ('sleeve_L', 'sleeve_R', 'flap_L', 'flap_R'):
            p.R[r.i(n)] = turn_between(p.R[r.i(n)], np.eye(3), fall)
        p.rot('cape0', 8 * fall).rot('cape1', -2 * fall).rot('cape2', 12 * fall)
        p.rot('hood', -6 * fall).move('eyes', z=-0.10 * keys(t, (0.62, 0), (0.70, 1)))      # and the lights go out
        return p

    return [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'run', RUN_S, run, True), bake(r, 'windup', 0.5, windup),
            bake(r, 'strike', 0.55, strike), bake(r, 'hit', 0.42, hit), bake(r, 'death', 1.15, death)]


# What each colour is made of (matter.py).
MATTER = {BONE: 'bone', OLD: 'bone', PIT: 'bone', CLOTH: 'cloth', LINING: 'cloth', TRIM: 'cloth', HEM: 'cloth', SACK: 'cloth', ROPE: 'straw', RUST: 'metal', IRON: 'metal', WOOD: 'bark', '*': 'bone'}
