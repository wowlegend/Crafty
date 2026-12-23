"""The Ember Husk (mob type emberhusk): a body burnt to charcoal with the fire still in it. It shows at every joint, in a
net of cracks, through the teeth, and in the split chest where the heart hangs behind the last few ribs."""
import numpy as np

from scipy.spatial.transform import Rotation

from _folk import folk_rig, gait, ragged, stride_for
from build import Character
from rig import Pose, bake, ease, ease_in, ease_out, keys, rot, wave
from sdf import Prim, Shell, V, ball, bezier, box, cone, curve, ell, facets, noise, plane, shift

CHAR, ASH, DEEP, SINGED, CLAW = '#78665A', '#D0C2AF', '#5D4D47', '#8E3A22', '#D3C4AC'
HOT, EMBER, WHITE = '#FF8420', '#EE3E16', '#FFE29A'
RAG = '#8A4A38'
SCALE = 1.40
WALK_MPS, WALK_S = 1.05, 1.15
RUN_MPS, RUN_S = 2.4, 0.66


def chipped(prim, seed, depth=0.022, size=0.125):
    """Charcoal breaks in blocks: dents along the borders of a coarse lattice."""
    def f(p):
        d = prim(p)
        near = np.abs(d) < 0.04     # the lattice is slow, and dents only matter at the skin
        if near.any():
            d[near] += depth * facets(p[near], size, seed) ** 3
        return d
    return Prim(f, prim.centre, prim.radius)


def around(a, b, rad, path, side=1):
    """Points about the limb from a to b: (how far along, degrees round from the front toward its outer side)."""
    a, b = V(a), V(b)
    d = (b - a) / np.linalg.norm(b - a)
    x = V(side, 0, 0) - d * d[0] * side
    x = x / np.linalg.norm(x)
    z = np.cross(x, d) * -side
    z = z if z[2] > 0 else -z
    return [a + (b - a) * u + (z * np.cos(np.radians(g)) + x * np.sin(np.radians(g))) * rad for u, g in path]


class Cracks:
    """Fire in the seams: ribbons laid in a shell's surface, moving with whatever bones hold the clay beneath them."""

    def __init__(self, bones):
        self.bones, self.shells = bones, []

    def add(self, clay, pts, w):
        w *= 1.4
        P = bezier(pts, max(3, 2 * (len(pts) - 1)))
        for _ in range(4):
            n, g = clay.normal(P)
            P = P - n * np.clip(clay.field(P) / np.maximum(g, 0.3), -0.05, 0.05)[:, None]
        n, _ = clay.normal(P)
        _, W = clay.attributes(P, self.bones)
        m = len(P) - 1
        crack = Shell(f'crack {len(self.shells)}', 0.006, 6 * m, kind='glow', soft=0.012, edge=0.012)      # one each: a field of them all is slow
        width = [w * (0.25 + 0.75 * np.sin(np.pi * min(1, i / m * 0.8 + 0.2)) ** 0.8) * (1 + 0.35 * np.sin(i * 2.6 + w * 900)) for i in range(m + 1)]
        for i in range(m):
            hold = W[i] + W[i + 1]
            hold = {b: float(x) for b, x in zip(self.bones, hold / hold.sum()) if x > 0.05}
            hot = (width[i] + width[i + 1]) / 2
            c = HOT if hot > 0.0085 else EMBER
            across = n[i] + n[i + 1]
            q = [P[k] - n[k] * width[k] * 0.12 for k in (i, i + 1)]
            crack.add(cone(*q, width[i], width[i + 1], flat=(across, 0.42)), c, hold, 0.004)
        self.shells.append(crack)


def make():
    r = folk_rig(hips=0.84, chest=1.14, neck=1.36, head=1.41, shoulder=0.245, elbow=(0.415, 1.010), wrist=(0.520, 0.690), hip=0.115,
                 knee=0.465, ankle=0.090, lean=0.0)
    r.joint('jaw', 'head', (0, 1.505, 0.02))
    r.joint('eyes', 'head', (0, 1.577, 0.14))
    r.joint('flap_L', 'hips', r.at('thigh_L'), sym=True)
    r.joint('heart', 'chest', (0.01, 1.14, 0.07))
    sh = []
    ck = Cracks(r.names)

    # Torso: a barrel of burnt slabs on a waist eaten almost through.
    t = Shell('torso', 0.0105, 950, soft=0.03, edge=0.010)
    t.add(chipped(cone((0, 1.235, -0.005), (0, 1.045, 0.012), 0.208, 0.146, flat=((0, 0, 1), 0.82)), 3), CHAR, 'chest', 0.05)
    t.add(chipped(ell((0.03, 1.305, -0.085), (0.225, 0.115, 0.125)), 4), CHAR, 'chest', 0.05)
    t.add(box((0.118, 1.240, 0.112), (0.108, 0.078, 0.060), 0.028, rot(-10, 20, -10)), CHAR, 'chest', 0.014, sym=True)
    t.add(box((0.108, 1.095, 0.090), (0.080, 0.050, 0.050), 0.022, rot(10, 22, -18)), CHAR, 'chest', 0.012, sym=True)
    t.add(box((-0.02, 1.225, -0.175), (0.085, 0.105, 0.045), 0.025, rot(8, 0, 14)), CHAR, 'chest', 0.012)
    t.add(cone((0, 1.02, -0.02), (0, 0.90, -0.015), 0.088, 0.092, flat=((0, 0, 1), 0.85)), DEEP, 'spine', 0.02)
    t.add(chipped(ell((0, 0.840, 0.0), (0.150, 0.080, 0.120)), 5), CHAR, 'hips', 0.02)
    wide = shift(ell((0.004, 1.170, 0.170), (0.088, 0.180, 0.135), rot(0, 0, -7)), lambda p: 0.022 * noise(p, 0.045, 7))
    t.cut(wide, 0.008, SINGED)
    t.paint(shift(wide, lambda p: 0 * p[:, 0] + 0.012), '#D2481C', 0.02)
    t.paint(Prim(lambda p: 1.335 - p[:, 1] - 0.05 * noise(p, 0.07, 4), (0, 0, 0), 9), ASH, 0.07, 0.85)
    sh.append(t)
    t.paint(Prim(lambda p: 0.03 * (0.80 - facets(p, 0.125, 3)), (0, 0, 0), 9), SINGED, 0.012, 0.55)
    trunk = ((0, 1.36, 0), (0, 0.90, 0), 0.20)
    for path, w in (([(0.30, 14), (0.20, 38), (0.26, 62), (0.12, 84)], 0.012), ([(0.24, 50), (0.42, 62), (0.52, 84)], 0.009), ([(0.36, -14), (0.42, -42), (0.30, -66), (0.36, -96)], 0.012),
                    ([(0.70, 12), (0.76, 40), (0.68, 66)], 0.009), ([(0.02, 170), (0.18, 186), (0.34, 172), (0.52, 190), (0.72, 178)], 0.013),
                    ([(0.19, 184), (0.14, 150), (0.24, 128)], 0.010), ([(0.52, 188), (0.62, 152), (0.56, 126)], 0.009),
                    ([(1.08, 30), (1.16, 6), (1.10, -26), (1.18, -52)], 0.009)):
        ck.add(t, around(*trunk, path), w)
    fire = Shell('fire', 0.009, 200, kind='glow', soft=0.05, edge=0.03)
    fire.add(ell((0.004, 1.170, 0.044), (0.096, 0.175, 0.045), rot(0, 0, -7)), '#D8380F', 'chest', 0)
    fire.add(ell((0.004, 1.185, 0.066), (0.062, 0.120, 0.042), rot(0, 0, -7)), HOT, 'chest', 0.02)
    fire.add(cone((0, 1.005, -0.015), (0, 0.915, -0.012), 0.102, 0.104, flat=((0, 0, 1), 0.85)), EMBER, 'spine', 0)
    sh.append(fire)
    waist = Shell('waist', 0.0085, 200, soft=0.03)       # what is left of the belly: cords of char round the fire
    for g in (-62, -8, 48, 118, 180, 242):
        waist.add(curve(around((0, 1.06, -0.01), (0, 0.86, -0.01), 0.108, [(0, g - 9), (0.5, g + 6), (1, g - 2)]), [0.036, 0.022, 0.036], 5), DEEP, 'spine', 0.006)
    sh.append(waist)
    heart = Shell('heart', 0.008, 90, kind='glow', edge=0.02)
    heart.add(ball((-0.002, 1.205, 0.098), 0.052), WHITE, 'heart', 0.02)
    heart.add(cone((0.008, 1.175, 0.100), (0.020, 1.100, 0.100), 0.040, 0.012), '#FFB84A', 'heart', 0.02)
    sh.append(heart)
    ribs = Shell('last ribs', 0.0065, 160, soft=0.004)
    for a, b, c in (((0.115, 1.262, 0.140), (0.030, 1.236, 0.186), (-0.070, 1.262, 0.160)), ((-0.112, 1.160, 0.140), (-0.010, 1.142, 0.186), (0.085, 1.176, 0.150)),
                    ((0.100, 1.105, 0.130), (0.055, 1.084, 0.166), (-0.008, 1.094, 0.160))):
        ribs.add(curve([a, b, c], [0.020, 0.012, 0.007], 6), DEEP, 'chest', 0.006)
    sh.append(ribs)

    rag = Shell('rag', 0.0095, 210, soft=0.05)
    rag.add(cone((0.0, 0.862, 0.0), (0.0, 0.62, 0.0), 0.162, 0.200, flat=((0, 0, 1), 0.82)), RAG, 'hips', 0.02)
    rag.add(cone((0.10, 0.74, 0), (0.115, 0.56, 0.01), 0.125, 0.125), RAG, {'hips': 0.3, 'flap_L': 0.7}, 0.05, sym=True)
    solid = Shell('solid', 0.0095)
    solid.ops = list(rag.ops)
    rag.cut(Prim(lambda p: solid.field(p) + 0.022, (0, 0.7, 0), 0.4), 0.004)
    rag.cut(cone((0, 0.95, 0), (0, 0.835, 0), 0.20, 0.135), 0.01)
    rag.keep(ragged(0.725, 0.21, 6, 21), 0.005)
    rag.paint(Prim(lambda p: p[:, 1] - 0.655 - 0.06 * noise(p, 0.08, 6), (0, 0, 0), 9), '#3F3130', 0.10, 0.9)
    sh.append(rag)

    # Head: a burnt skull, all brow and jaw, the furnace showing through eyes and teeth.
    h = Shell('head', 0.0085, 980, soft=0.006, edge=0.008)
    h.add(chipped(ell((0, 1.612, -0.015), (0.150, 0.132, 0.160)), 6, 0.012, 0.10), CHAR, 'head', 0.04)
    h.add(ell((0, 1.530, 0.080), (0.092, 0.060, 0.085)), CHAR, 'head', 0.05)
    h.add(cone((0.010, 1.603, 0.165), (0.138, 1.668, 0.085), 0.031, 0.036), CHAR, 'head', 0.018, sym=True)
    h.add(cone((0.066, 1.532, 0.130), (0.142, 1.580, 0.035), 0.027, 0.030), CHAR, 'head', 0.022, sym=True)
    h.add(cone((0, 1.575, 0.160), (0, 1.532, 0.176), 0.015, 0.019), CHAR, 'head', 0.02)
    h.add(cone((0, 1.33, -0.02), (0, 1.48, -0.02), 0.088, 0.078), DEEP, 'neck', 0.03)
    h.cut(ell((0.068, 1.579, 0.160), (0.050, 0.026, 0.050), rot(0, 12, 25)), 0.008, '#2A1512', sym=True)
    h.cut(ell((0.016, 1.540, 0.192), (0.010, 0.022, 0.030), rot(0, 0, 24)), 0.005, '#2A1512', sym=True)
    h.cut(ell((0.112, 1.525, 0.085), (0.028, 0.030, 0.055)), 0.015, DEEP, sym=True)
    h.cut(ell((0, 1.462, 0.130), (0.066, 0.030, 0.090)), 0.01, '#3A1812')
    for x, y, q in ((0.058, 1.444, 0.018), (0.022, 1.452, 0.015), (-0.018, 1.446, 0.016), (-0.056, 1.436, 0.020)):
        h.add(cone((x, 1.492, 0.150 - abs(x) * 0.6), (x * 1.02, y, 0.156 - abs(x) * 0.6), q, 0.004), ASH, 'head', 0.006)
    crown = (((0.002, 1.700, 0.070), (0.016, 1.815, 0.085), (-0.012, 1.985, 0.030), 0.043), ((0.078, 1.690, 0.040), (0.120, 1.775, 0.045), (0.138, 1.865, 0.00), 0.037),
             ((-0.080, 1.690, 0.040), (-0.125, 1.800, 0.045), (-0.180, 1.930, -0.01), 0.040), ((0.122, 1.655, -0.045), (0.195, 1.725, -0.060), (0.250, 1.840, -0.10), 0.036),
             ((-0.125, 1.645, -0.050), (-0.185, 1.690, -0.075), (-0.225, 1.755, -0.12), 0.034), ((0.034, 1.710, -0.080), (0.055, 1.830, -0.115), (0.030, 1.950, -0.19), 0.042),
             ((-0.055, 1.685, -0.115), (-0.085, 1.775, -0.165), (-0.110, 1.830, -0.24), 0.035))
    for root, mid, tip, ra in crown:
        h.add(curve([root, mid, tip], [ra * 1.15, ra * 0.80, 0.006], 6, flat=((0, 0, 1), 0.8)), CHAR, 'head', 0.022)
    h.paint(Prim(lambda p: 1.80 - p[:, 1] - 0.03 * noise(p, 0.05, 2), (0, 0, 0), 9), ASH, 0.09, 0.9)
    h.paint(ell((0, 1.66, 0.13), (0.17, 0.030, 0.10)), ASH, 0.03, 0.5)
    sh.append(h)
    for pts, w in (([(0.046, 1.70, 0.125), (0.060, 1.755, 0.10), (0.058, 1.80, 0.09)], 0.009), ([(-0.036, 1.665, 0.150), (-0.045, 1.72, 0.12), (-0.040, 1.79, 0.09), (-0.03, 1.86, 0.08)], 0.011),
                   ([(-0.140, 1.62, 0.04), (-0.155, 1.60, -0.05), (-0.12, 1.64, -0.14)], 0.009), ([(0.145, 1.61, 0.02), (0.15, 1.57, -0.06), (0.10, 1.60, -0.15)], 0.009),
                   ([(0.00, 1.72, -0.15), (0.02, 1.64, -0.18), (-0.02, 1.56, -0.16), (0.0, 1.47, -0.10)], 0.012)):
        ck.add(h, pts, w)
    j = Shell('jaw', 0.008, 270, soft=0.004)
    j.add(curve([(0.122, 1.545, 0.010), (0.110, 1.450, 0.045), (0.062, 1.402, 0.128), (0, 1.392, 0.158), (-0.062, 1.402, 0.128), (-0.110, 1.450, 0.045), (-0.122, 1.545, 0.010)],
                [0.022, 0.032, 0.030, 0.036, 0.030, 0.032, 0.022], 12), CHAR, 'jaw', 0.02)
    for x, y, s in ((0.066, 1.440, 0.052), (0.028, 1.430, 0.040), (-0.020, 1.430, 0.058), (-0.064, 1.440, 0.044)):
        j.add(cone((x, y - 0.015, 0.150 - abs(x) * 0.75), (x * 0.95, y + s, 0.160 - abs(x) * 0.75), 0.018, 0.004), ASH, 'jaw', 0.006)
    sh.append(j)
    maw = Shell('maw', 0.006, 180, kind='glow', edge=0.012)
    maw.add(ell((0, 1.462, 0.064), (0.086, 0.044, 0.074)), HOT, {'head': 0.5, 'jaw': 0.5}, 0)
    maw.paint(ell((0, 1.452, 0.12), (0.040, 0.022, 0.03)), WHITE, 0.03)
    for s in (1, -1):
        maw.add(ell((s * 0.066, 1.577, 0.138), (0.040, 0.0190, 0.022), rot(0, s * 12, s * 25)), HOT, 'eyes', 0)
        maw.add(ell((s * 0.060, 1.575, 0.151), (0.020, 0.0110, 0.014), rot(0, s * 12, s * 25)), WHITE, 'eyes', 0)
    sh.append(maw)

    # Arms too long for it, the left shoulder split into standing shards.
    a = Shell('arms', 0.0095, 760, soft=0.010, edge=0.009)
    a.add(chipped(ell((0.272, 1.305, 0.0), (0.098, 0.094, 0.100)), 11), CHAR, 'arm_L', 0.04, sym=True)
    a.add(chipped(cone((0.300, 1.225, 0.0), (0.394, 1.047, 0.0), 0.070, 0.054), 12), CHAR, 'arm_L', 0.03, sym=True)
    a.add(chipped(cone((0.421, 0.988, 0.004), (0.478, 0.830, 0.010), 0.054, 0.076), 13), CHAR, 'fore_L', 0.03, sym=True)
    a.add(cone((0.478, 0.830, 0.010), (0.518, 0.705, 0.018), 0.070, 0.046), CHAR, 'fore_L', 0.02, sym=True)
    a.add(cone((0.462, 0.950, -0.03), (0.525, 0.985, -0.115), 0.036, 0.006), CHAR, 'fore_L', 0.02, sym=True)      # a spur of elbow
    a.add(box((0.515, 0.840, 0.012), (0.034, 0.095, 0.058), 0.020, rot(0, 0, 20)), CHAR, 'fore_L', 0.010, sym=True)
    a.add(box((0.372, 1.150, 0.010), (0.030, 0.070, 0.056), 0.020, rot(0, 0, 29)), CHAR, 'arm_L', 0.010, sym=True)
    for root, tip, ra in (((0.265, 1.36, 0.02), (0.385, 1.535, -0.05), 0.042), ((0.325, 1.33, -0.02), (0.485, 1.420, -0.09), 0.039), ((0.245, 1.35, -0.06), (0.325, 1.470, -0.19), 0.037)):
        a.add(curve([root, (V(root) + V(tip)) / 2 + V(0.016, -0.014, 0), tip], [ra, ra * 0.75, 0.006], 5), CHAR, 'arm_L', 0.015)
    a.paint(Prim(lambda p: 1.350 - p[:, 1] - 0.05 * noise(p, 0.06, 9), (0, 0, 0), 9), ASH, 0.06, 0.85)
    a.paint(shift(ell((0.52, 0.82, 0.0), (0.05, 0.12, 0.09)), lambda p: 0.04 * noise(p, 0.05, 6)), ASH, 0.05, 0.55, sym=True)
    sh.append(a)
    for s in (1, -1):
        up, low = ((s * 0.245, 1.34, 0), (s * 0.40, 1.04, 0), 0.08), ((s * 0.42, 0.99, 0), (s * 0.52, 0.70, 0.02), 0.07)
        for limb, path, w in ((up, [(0.05, -20), (0.22, 20), (0.16, 60), (0.30, 95)], 0.011), (up, [(0.23, 22), (0.48, 8), (0.66, 34), (0.92, 18)], 0.011), (up, [(0.30, 150), (0.55, 178), (0.85, 160)], 0.010),
                              (low, [(0.04, 20), (0.25, 40), (0.42, 14), (0.68, 34), (0.86, 18)], 0.012), (low, [(0.42, 16), (0.50, -30), (0.40, -64)], 0.009), (low, [(0.10, 130), (0.36, 160), (0.62, 134), (0.80, 156)], 0.010)):
            ck.add(a, around(*limb, path, s), w * (1.0 if s > 0 else 0.92))
    hands = Shell('hands', 0.0072, 840, soft=0.004, edge=0.006)
    w, d, inn, out = r.at('hand_L'), V(0.340, -0.940, 0), V(-0.940, -0.340, 0), V(0, 0, 1)
    hands.add(cone(w - d * 0.02, w + d * 0.075, 0.046, 0.062, flat=(inn, 0.68)), DEEP, 'hand_L', 0.02, sym=True)
    for o, ln in ((0.062, 0.92), (0.006, 1.08), (-0.052, 0.90)):       # three talons and a thumb: fewer, longer, further apart
        k = w + d * 0.105 + out * o
        m = k + (d * 0.90 + inn * 0.25 + out * o * 3.4) * 0.082 * ln
        t_ = m + (d * 0.78 + inn * 0.60 + out * o * 1.2) * 0.060 * ln
        hands.add(cone(k - d * 0.03, m, 0.028, 0.023), DEEP, 'hand_L', 0.014, sym=True)
        hands.add(cone(m, t_, 0.0255, 0.019), DEEP, 'hand_L', 0.006, sym=True)
        hands.add(curve([t_ - d * 0.005, t_ + (d * 0.6 + inn * 0.7) * 0.045 * ln, t_ + (d * 0.75 + inn * 1.65) * 0.052 * ln], [0.018, 0.013, 0.003], 4), CLAW, 'hand_L', 0.003, sym=True)
    k = w + d * 0.035 + out * 0.050 + inn * 0.012
    m = k + (d * 0.55 + out * 0.70 + inn * 0.35) * 0.066
    hands.add(cone(k, m, 0.028, 0.022), DEEP, 'hand_L', 0.014, sym=True)
    hands.add(curve([m, m + (d * 0.8 + out * 0.2 + inn * 0.4) * 0.045, m + (d * 1.1 + inn * 1.1) * 0.055], [0.021, 0.014, 0.003], 4), CLAW, 'hand_L', 0.004, sym=True)
    sh.append(hands)
    for s in (1, -1):
        w = r.at('hand_L') * [s, 1, 1]
        ck.add(hands, [w + V(s * (0.05 + 0.01 * i), -0.01 - 0.05 * i, z) for i, z in enumerate((0.0, 0.022, 0.0, 0.012))], 0.009)
    joints = Shell('joints', 0.010, 140, kind='glow', soft=0.05)
    joints.add(cone((0.395, 1.045, 0.0), (0.422, 0.985, 0.004), 0.044, 0.044), HOT, {'arm_L': 0.5, 'fore_L': 0.5}, 0, sym=True)
    joints.add(cone((0.123, 0.53, 0.010), (0.127, 0.45, 0.012), 0.047, 0.046), HOT, {'thigh_L': 0.5, 'shin_L': 0.5}, 0, sym=True)
    joints.paint(Prim(lambda p: 0.05 * noise(p, 0.06, 5), (0, 0, 0), 9), EMBER, 0.04)
    sh.append(joints)

    g = Shell('legs', 0.0105, 530, soft=0.010, edge=0.009)
    g.add(chipped(cone((0.112, 0.780, 0.0), (0.124, 0.530, 0.012), 0.098, 0.064), 14), CHAR, 'thigh_L', 0.03, sym=True)
    g.add(chipped(cone((0.126, 0.440, 0.010), (0.132, 0.290, 0.0), 0.058, 0.068), 15), CHAR, 'shin_L', 0.02, sym=True)
    g.add(cone((0.132, 0.290, 0.0), (0.135, 0.110, -0.010), 0.062, 0.042), CHAR, 'shin_L', 0.02, sym=True)
    g.add(box((0.142, 0.660, 0.050), (0.056, 0.090, 0.040), 0.022, rot(-3, 24, 4)), CHAR, 'thigh_L', 0.010, sym=True)
    g.add(box((0.138, 0.330, 0.040), (0.042, 0.085, 0.034), 0.020, rot(4, 20, 2)), CHAR, 'shin_L', 0.010, sym=True)
    g.add(ell((0.125, 0.488, 0.048), (0.054, 0.060, 0.034)), ASH, {'thigh_L': 0.5, 'shin_L': 0.5}, 0.008, sym=True)
    sh.append(g)
    for s in (1, -1):
        up, low = ((s * 0.112, 0.78, 0), (s * 0.124, 0.53, 0.01), 0.08), ((s * 0.126, 0.43, 0.01), (s * 0.135, 0.12, -0.01), 0.06)
        for limb, path, w in ((up, [(0.30, 6), (0.48, 34), (0.66, 10), (0.92, 28)], 0.011), (up, [(0.50, 34), (0.58, 74), (0.44, 108)], 0.009), (up, [(0.40, 180), (0.62, 150), (0.90, 172)], 0.010),
                              (low, [(0.10, 60), (0.34, 34), (0.52, 60), (0.80, 36)], 0.010)):
            ck.add(g, around(*limb, path, s), w)
    ft = Shell('feet', 0.0085, 360, soft=0.004, edge=0.006)
    ft.add(cone((0.135, 0.150, -0.010), (0.136, 0.085, -0.020), 0.038, 0.046), CHAR, 'foot_L', 0.03, sym=True)
    ft.add(cone((0.135, 0.056, -0.050), (0.142, 0.052, 0.075), 0.050, 0.055, flat=((0, 1, 0), 0.85)), CHAR, 'foot_L', 0.03, sym=True)
    for x, z in ((0.092, 0.165), (0.145, 0.185), (0.196, 0.155)):
        ft.add(cone((0.142 + (x - 0.142) * 0.6, 0.050, 0.070), (x, 0.030, z), 0.031, 0.026), DEEP, 'foot_L', 0.010, sym=True)
        ft.add(cone((x, 0.032, z), (x + (x - 0.142) * 0.2, 0.010, z + 0.055), 0.021, 0.004), CLAW, 'foot_L', 0.004, sym=True)
    ft.keep(plane((0, 0.004, 0), (0, -1, 0)), 0.006)
    sh.append(ft)
    sh += ck.shells

    return Character('mob-emberhusk', r, sh, moves(r), scale=SCALE, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# --- How it moves -----------------------------------------------------------------------------------------------------
def aim(x, y):
    """The rotation whose first axis is x and whose second leans toward y."""
    x = V(x) / np.linalg.norm(x)
    y = V(y) - x * (x @ V(y))
    y = y / np.linalg.norm(y)
    return np.stack([x, y, np.cross(x, y)], 1)


def turn_between(A, B, t):
    return A @ Rotation.from_rotvec(Rotation.from_matrix(A.T @ B).as_rotvec() * t).as_matrix()


def moves(r):
    rest = {'_L': aim((0.340, -0.940, 0), (-0.940, -0.340, 0)), '_R': aim((-0.340, -0.940, 0), (0.940, -0.340, 0))}

    def claw(p, s_, at, fingers, palm, pole=(0.7, 0.1, -0.8)):
        """A hand at a place in the character's own space, its talons along fingers, its palm toward palm."""
        sg = 1 if s_ == '_L' else -1
        p.reach('arm' + s_, 'fore' + s_, 'hand' + s_, at, V(pole[0] * sg, pole[1], pole[2]), aim(fingers, palm) @ rest[s_].T)

    def dress(p):
        for s_ in ('_L', '_R'):
            p.R[r.i('flap' + s_)] = turn_between(np.eye(3), p.R[r.i('thigh' + s_)], 0.8)
        return p

    def tread(p, s_, z, y, pitch, out=14, x=0.0, pole=0.22):
        """A foot z ahead of rest and y up, turned about its heel or its claws, so whichever touches holds its place."""
        sg, R = (1 if s_ == '_L' else -1), rot(pitch, 0, 0)
        pivot = V(0, -0.080, 0.215) if pitch > 0 else V(0, -0.085, -0.090)
        yaw = rot(0, sg * out, 0)
        p.reach('thigh' + s_, 'shin' + s_, 'foot' + s_, r.at('foot' + s_) + V(sg * x, y, z) + yaw @ (pivot - R @ pivot), (sg * pole, 0, 1), yaw @ R)

    def stance(p, L=(0.14, 0, 0), R=(-0.10, 0, 0)):
        for s_, f in (('_L', L), ('_R', R)):
            tread(p, s_, *f, out=18, x=0.045, pole=0.35)
        return dress(p)

    def prowl(k=1.0):
        p = Pose(r)
        p.move('hips', y=-0.115 * k, z=-0.05 * k).rot('hips', 12 * k)
        return p.rot('spine', 17 * k).rot('chest', 16 * k).rot('neck', 12 * k).rot('head', -44 * k)

    REST_L = dict(at=V(0.40, 0.66, 0.42), fingers=V(0.10, -0.72, 0.68), palm=V(-0.75, -0.45, -0.35))
    REST_R = dict(at=V(-0.44, 0.60, 0.26), fingers=V(-0.10, -0.85, 0.45), palm=V(0.80, -0.30, -0.35))

    def mix(a, b, k):
        return {n: V(a[n]) * (1 - k) + V(b[n]) * k for n in a}

    def hold(p, L, R, dl=(0, 0, 0), dr=(0, 0, 0)):
        claw(p, '_L', L['at'] + V(dl), L['fingers'], L['palm'])
        claw(p, '_R', R['at'] + V(dr), R['fingers'], R['palm'])
        return p

    def idle(t):
        # It heaves like a bellows, and the head hunts from side to side below the shoulders.
        p = prowl()
        b = wave(t, 2)
        p.move('hips', x=0.022 * wave(t, 1), y=0.010 * b).rot('hips', 0, 4 * wave(t, 1), 3 * wave(t, 1))
        p.rot('spine', -1.5 * b).rot('chest', -3.0 * b, 3 * wave(t, 1, 0.1), -3 * wave(t, 1)).move('chest', y=0.006 * b)
        p.rot('head', 3 * wave(t, 2, -0.12), 15 * wave(t, 1, 0.2), -7 * wave(t, 1, 0.1)).rot('jaw', 6 + 5 * wave(t, 2, 0.05)).move('heart', y=0.006 * wave(t, 6), z=0.010 * wave(t, 6))
        hold(p, REST_L, REST_R, (0.012 * wave(t, 1), 0.016 * b, 0.018 * wave(t, 1, 0.2)), (0.012 * wave(t, 1), 0.016 * wave(t, 2, -0.06), -0.018 * wave(t, 1, 0.15)))
        return stance(p)

    def walk(t):
        # A stalk: shoulders roll over planted feet, the arms swing low like chains.
        step_len = stride_for(WALK_MPS / SCALE, WALK_S, 0.62)
        p = prowl()
        gait(r, p, t, step_len, bob=0.022, sway=0.040, roll=6, twist=12, stance=0.62)
        p.move('hips', y=-0.012)
        p.rot('chest', 3 * wave(t, 2, 0.1), 0, -8 * wave(t, 1, 0.05)).rot('head', 4 * wave(t, 2, 0.35), -5 * wave(t, 1, 0.25), 5 * wave(t, 1, 0.1)).rot('jaw', 7 + 4 * wave(t, 2, 0.2))
        for s_, ph in (('_L', t % 1), ('_R', (t + 0.5) % 1)):
            u, v = ph / 0.62, (ph - 0.62) / 0.38
            if u < 1:
                tread(p, s_, step_len * (0.5 - u) + 0.02, 0, keys(u, (0, -10), (0.2, 0, ease_out), (0.62, 0), (1, 32, ease_in)), x=0.012)
            else:
                tread(p, s_, step_len * (ease(v) - 0.5) + 0.02, 0.10 * np.sin(np.pi * v), keys(v, (0, 32), (0.4, 28), (1, -10)), x=0.012)
        k = wave(t, 1, 0.22)
        hold(p, mix(REST_L, dict(at=V(0.42, 0.60, 0.12), fingers=V(0.1, -0.95, 0.1), palm=V(-0.85, 0, -0.35)), 0.5 + 0.5 * k),
             mix(REST_L_R, dict(at=V(-0.42, 0.60, 0.12), fingers=V(-0.1, -0.95, 0.1), palm=V(0.85, 0, -0.35)), 0.5 - 0.5 * k), (0, 0.02 * wave(t, 2), 0), (0, 0.02 * wave(t, 2), 0))
        return dress(p)

    REST_L_R = {n: v * V(-1, 1, 1) for n, v in REST_L.items()}

    def run(t):
        # A lope that is mostly falling forward, each arm clawing the ground nearer.
        st = 0.38
        stride = stride_for(RUN_MPS / SCALE, RUN_S, st)
        hop = np.cos(4 * np.pi * (t - 0.19))
        p = prowl()
        p.move('hips', x=0.03 * wave(t, 1, 0.07), y=0.035 - 0.045 * hop, z=0.02).rot('hips', 10, -15 * wave(t, 1, 0.31), 6 * wave(t, 1, 0.07))
        p.rot('spine', 3 + 3 * hop, 10 * wave(t, 1, 0.31)).rot('chest', 2 + 4 * hop, 20 * wave(t, 1, 0.31), -7 * wave(t, 1, 0.07))
        p.rot('head', -14 - 6 * np.cos(4 * np.pi * (t - 0.27)), -12 * wave(t, 1, 0.31), 6 * wave(t, 1, 0.15)).rot('jaw', 16 + 6 * hop)
        for s_, ph in (('_L', t), ('_R', t + 0.5)):
            u, v = (ph % 1) / st, (ph % 1 - st) / (1 - st)
            if u < 1:
                tread(p, s_, stride * (0.5 - u) + 0.05, 0, keys(u, (0, -6), (0.25, 0), (0.55, 0), (1, 38, ease_in)), 8, -0.01)
            else:
                z = keys(v, (0, -0.5), (0.25, -0.62, ease_out), (0.80, 0.68), (1, 0.5)) * stride
                tread(p, s_, z + 0.05, keys(v, (0, 0), (0.34, 0.22), (0.68, 0.18), (1, 0, ease_in)), keys(v, (0, 38), (0.25, 62), (0.7, 2), (1, -6)), 8, -0.01)
        for s_, sg, k in (('_L', 1, wave(t, 1, 0.31)), ('_R', -1, -wave(t, 1, 0.31))):
            a = mix(dict(at=V(sg * 0.30, 0.98, 0.72), fingers=V(0, 0.15, 1), palm=V(-0.3 * sg, -1, 0.1)), dict(at=V(sg * 0.50, 0.66, -0.12), fingers=V(sg * 0.25, -0.75, -0.6), palm=V(-0.7 * sg, 0.1, 0.5)), 0.5 + 0.5 * k)
            claw(p, s_, a['at'] + V(sg * 0.10 * (1 - k * k), 0.03 * hop, 0), a['fingers'], a['palm'])
        return dress(p)

    HIGH = dict(at=V(-0.52, 1.52, -0.22), fingers=V(-0.25, 0.85, -0.45), palm=V(0.35, 0.35, 0.9))
    GUARD = dict(at=V(0.34, 1.02, 0.50), fingers=V(-0.15, 0.35, 0.9), palm=V(-0.5, -0.75, 0.3))
    THRU = dict(at=V(-0.02, 1.08, 0.80), fingers=V(0.45, -0.10, 0.9), palm=V(0.75, -0.55, -0.35))
    DONE = dict(at=V(0.42, 0.64, 0.52), fingers=V(0.80, -0.55, 0.25), palm=V(0.05, -0.55, -0.85))
    BEHIND = dict(at=V(0.58, 0.92, -0.22), fingers=V(0.65, -0.65, -0.35), palm=V(-0.65, -0.65, 0.2))

    def coil(p, e, shake=0.0):
        p.move('hips', x=-0.05 * e, y=-0.02 * e, z=-0.09 * e).rot('hips', -8 * e, -22 * e, -3 * e).rot('spine', -14 * e, -12 * e).rot('chest', -16 * e, -18 * e, 8 * e)
        return p.rot('neck', 0, 14 * e).rot('head', 12 * e, 34 * e, -6 * e + 50 * shake).rot('jaw', 6 + 20 * e).move('heart', z=0.03 * e)

    def windup(t):
        e = keys(t, (0, 0), (0.62, 1), (1, 1.06))
        shake = 0.010 * np.sin(t * 70) * np.clip((t - 0.55) * 4, 0, 1) * (t < 0.999)
        p = coil(prowl(), e, shake)
        bow = np.sin(np.pi * min(e, 1))
        hold(p, mix(REST_L, GUARD, e), mix(REST_R, HIGH, e), (0.05 * bow, shake, 0), (-0.16 * bow, shake, -0.05 * bow))
        return stance(p, L=(0.14 + 0.05 * e, 0, 0), R=(-0.10 - 0.05 * e, 0, 8 * e))

    def strike(t):
        # One raking blow, shoulder to opposite hip, with the whole back behind it.
        w = keys(t, (0, 1.06), (0.17, 0, ease_in), (1, 0))
        e = keys(t, (0, 0), (0.17, 0.75, lambda u: ease_in(u, 1.5)), (0.32, 1.04, ease_out), (0.50, 1.0), (1, 0))
        p = coil(prowl(), w)
        p.move('hips', y=-0.045 * e, z=0.15 * e).rot('hips', 4 * e, 24 * e, 3 * e).rot('spine', 5 * e, 14 * e).rot('chest', 4 * e, 24 * e, -8 * e).rot('head', -6 * e, -34 * e, 6 * e).rot('jaw', 22 * e)
        if t < 0.17:
            k = ease_in(t / 0.17, 1.5)
            a = mix(mix(REST_R, HIGH, 1.06), THRU, k)
            a['at'] = a['at'] + V(-0.06, 0.12, 0.10) * np.sin(np.pi * k)
        elif t < 0.34:
            k = ease_out((t - 0.17) / 0.17, 1.8)
            a = mix(THRU, DONE, k)
            a['at'] = a['at'] + V(0.05, 0, 0.08) * np.sin(np.pi * k)
        else:
            k = keys(t, (0.34, 0), (0.50, 0.03), (1, 1))
            a = mix(DONE, REST_R, k)
            a['at'] = a['at'] + V(0, 0.04, 0.22) * np.sin(np.pi * k)
        c = mix(mix(REST_L, GUARD, w), BEHIND, min(e, 1))
        swing = np.sin(np.pi * min(e, 1))
        hold(p, c, a, (0.12 * swing, -0.16 * swing, 0))
        z = keys(t, (0, -0.153), (0.17, 0.12), (0.55, 0.12), (0.95, -0.10))
        y = keys(t, (0, 0), (0.08, 0.05), (0.16, 0, ease_in), (0.55, 0), (0.75, 0.05), (0.95, 0))
        return stance(p, L=(0.14 + 0.053 * w, 0, 22 * e), R=(z, y, 8.5 * w))

    def jolt(p, e):
        p.move('hips', y=-0.02 * e, z=-0.10 * e).rot('hips', -12 * e, -10 * e).rot('spine', -16 * e).rot('chest', -18 * e, -22 * e, 6 * e)
        return p.rot('head', -4 * e, -20 * e, -16 * e).rot('jaw', 6 + 26 * e)

    FLUNG_L = dict(at=V(0.62, 1.05, 0.10), fingers=V(0.7, 0.5, 0.4), palm=V(-0.3, -0.2, 1))
    FLUNG_R = dict(at=V(-0.60, 0.95, 0.02), fingers=V(-0.7, 0.1, 0.5), palm=V(0.2, -0.4, 1))

    def hit(t):
        e = keys(t, (0, 0), (0.17, 1, ease_out), (0.40, 0.65), (0.75, -0.08), (1, 0))
        p = jolt(idle(0), e)
        p.rot('jaw', -6)
        o = (0.018 * wave(0, 1, 0.2), 0.016 * wave(0, 2, -0.06), 0.018 * wave(0, 1, 0.15))
        hold(p, mix(REST_L, FLUNG_L, e), mix(REST_R, FLUNG_R, e), (0, 0, o[0]), (0, o[1], -o[2]))
        return stance(p, R=(-0.10, 0, 10 * max(e, 0)))

    def blend(a, b, k):
        p = Pose(r)
        p.R = [turn_between(x, y, k) for x, y in zip(a.R, b.R)]
        p.T = [x * (1 - k) + y * k for x, y in zip(a.T, b.T)]
        return p

    # What can touch the ground when it is down: (bone, rest position, radius).
    TOUCH = [('chest', (0.03, 1.305, -0.16), 0.05), ('chest', (0.2, 1.31, -0.10), 0.09), ('chest', (-0.17, 1.31, -0.10), 0.09), ('hips', (0, 0.84, -0.07), 0.055), ('hips', (0.09, 0.84, -0.03), 0.07),
             ('hips', (-0.09, 0.84, -0.03), 0.07), ('head', (-0.11, 1.83, -0.24), 0.01), ('head', (0.03, 1.95, -0.19), 0.01), ('head', (0, 1.612, -0.09), 0.09), ('jaw', (0, 1.392, 0.158), 0.036)]
    TOUCH += [(b + s_, V(q) * [sg, 1, 1], ra) for s_, sg in (('_L', 1), ('_R', -1)) for b, q, ra in
              (('foot', (0.135, 0.052, -0.05), 0.052), ('foot', (0.145, 0.015, 0.23), 0.012), ('foot', (0.20, 0.015, 0.20), 0.012), ('shin', (0.125, 0.47, 0.03), 0.055), ('arm', (0.40, 1.04, 0), 0.055),
               ('fore', (0.525, 0.985, -0.115), 0.01), ('fore', (0.50, 0.76, 0.01), 0.07), ('hand', (0.55, 0.60, 0.0), 0.045), ('hand', (0.55, 0.42, 0.0), 0.02), ('arm', (0.325, 1.47, -0.19), 0.01))]
    TOUCH += [('chest', (x, y, -0.225), 0.014) for x in (-0.10, 0.06) for y in (1.13, 1.32)]

    def ground(p):
        low = 9.0
        for n, q, ra in TOUCH:
            R, at = p.world(n)
            low = min(low, (at + R @ (V(q) - r.at(n)))[1] - ra)
        return low

    def death(t):
        # The blow opens it up, the knees go, and it drops on its back with its chest to the sky.
        shot = jolt(prowl(), 1.0)
        hold(shot, FLUNG_L, FLUNG_R)
        stance(shot, R=(-0.10, 0, 10))
        reel = jolt(prowl(0.4), 1.15)
        reel.move('hips', y=-0.10, z=-0.14).rot('head', 26, 10)
        hold(reel, dict(FLUNG_L, at=V(0.50, 1.22, 0.42)), dict(FLUNG_R, at=V(-0.48, 1.10, 0.40)))
        stance(reel, L=(0.14, 0, 0), R=(-0.20, 0, 14))
        sit = jolt(prowl(0.3), 0.8)
        sit.move('hips', y=-0.33, z=-0.30).rot('hips', -26).rot('head', 30, 10)
        hold(sit, dict(at=V(0.46, 1.00, 0.36), fingers=V(0.2, 0.7, 0.6), palm=V(-0.4, 0, 1)), dict(at=V(-0.46, 0.90, 0.30), fingers=V(-0.2, 0.7, 0.6), palm=V(0.4, 0, 1)))
        stance(sit, L=(0.18, 0, 0), R=(0.04, 0, 0))
        flat = Pose(r)
        flat.rot('root', -79).move('root', z=0.62)
        flat.rot('hips', 0, 4, 4).rot('spine', -3, 0, 4).rot('chest', -4, 0, 5).rot('neck', 14).rot('head', 8, -26, 14).rot('jaw', 20)
        flat.rot('thigh_L', -52, 0, 14).rot('shin_L', 88).rot('foot_L', -10, 20).rot('thigh_R', -13, 0, -16).rot('shin_R', 12).rot('foot_R', 30, -40)
        flat.rot('arm_L', -9, 0, 62).rot('fore_L', -4, 0, 34).rot('hand_L', 0, 60, 10).rot('arm_R', 15, 0, 8).rot('fore_R', -8, 0, -20).rot('hand_R', -4, -60, 0)
        cuts = ((0, idle(0)), (0.10, shot, ease_out), (0.26, reel, ease), (0.46, sit, ease_in), (0.70, dress(flat), lambda u: ease_in(u, 1.7)))
        p = cuts[-1][1]
        for (t0, a), (t1, b, e) in zip([c[:2] for c in cuts], cuts[1:]):
            if t < t1:
                p = blend(a, b, e((t - t0) / (t1 - t0)))
                break
        else:
            p = blend(p, p, 0)
            n = np.exp(-(t - 0.70) * 14) * np.sin((t - 0.70) * 38)      # it lands hard: head and arms bounce once
            p.rot('head', 16 * n).rot('arm_L', -14 * n).rot('arm_R', -10 * n).rot('thigh_L', -8 * n).rot('chest', 3 * n)
        out = keys(t, (0.74, 0), (0.84, 1))       # the eyes and the heart go out; the cracks smoulder on
        p.move('eyes', z=-0.09 * out).move('heart', z=-0.13 * out)
        if t > 0.10:
            hop = 0.05 * max(0, np.sin(np.pi * np.clip((t - 0.70) / 0.14, 0, 1)))
            p.move('root', y=-0.004 - ground(p) + hop)
        return p

    return [bake(r, 'idle', 3.6, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'run', RUN_S, run, True), bake(r, 'windup', 0.5, windup),
            bake(r, 'strike', 0.55, strike), bake(r, 'hit', 0.42, hit), bake(r, 'death', 1.15, death)]


# What each colour is made of (matter.py).
MATTER = {CHAR: 'bark', ASH: 'stone', DEEP: 'bark', SINGED: 'bark', CLAW: 'bone', HOT: 'smooth', EMBER: 'smooth', WHITE: 'smooth', RAG: 'cloth', '*': 'bark'}
