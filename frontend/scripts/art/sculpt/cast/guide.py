"""Old Pike the Warden (hub NPC, role guide): a lean, stooped lookout with a great white beard and a squint, in a hooded
pine-green travelling cloak, leaning on the long pike he is named for."""
import numpy as np

from _folk import *  # noqa: F403
from build import Character
from rig import back, bake, frame
from sdf import Shell, bezier, hollow, noise, plane, shift, smin, torus
from smith import Apron, blink, crescent, drop, eyes, fist, front, grip, hug, lids, plant, put, skin, smooth, turn

SKIN, SKIN2, RUDDY = '#EBB894', '#D09570', '#E07A5E'
WHITE, WHITE2, WHITE3 = '#F7F2E8', '#DAD5CE', '#C2BFC0'
CLOAK, CLOAK2, TRIM, SLEEVE = '#417A5E', '#2F5C4B', '#DDB255', '#49805F'
TUNIC, TUNIC2, BELT, BRASS = '#B9935A', '#8F6C41', '#6B452F', '#E0A83C'
TROUSER, BOOT, BOOT2 = '#887A6E', '#785540', '#9C7552'
WOOD, WOOD2, STEEL, RED = '#A3784C', '#6E4A30', '#AEB9C6', '#C4473A'
SCALE, WALK_MPS, WALK_S = 1.20, 0.55, 1.36
MANTLE = 0.985    # where the cape over his shoulders ends, behind
GRIP = 1.12      # how far up the pike he holds it


class Mantle(Shell):
    """Hood and shoulder cape: the hood turns with the head, the cape rides the chest and lifts with each arm."""

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W, ix, y, x = np.zeros((len(p), len(bones))), bones.index, p[:, 1], p[:, 0]
        hood = smooth(1.335, 1.42, y)
        arm = smooth(0.085, 0.230, np.abs(x)) * (1 - hood) * 0.76
        W[:, ix('head')], W[:, ix('chest')] = hood, (1 - hood) * (1 - arm)
        W[:, ix('arm_L')], W[:, ix('arm_R')] = arm * (x > 0), arm * (x <= 0)
        return c, W / W.sum(1, keepdims=True)


class Fall(Shell):
    """The long back of the cloak, on the two cape chains."""

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W, ix, y = np.zeros((len(p), len(bones))), bones.index, p[:, 1]
        fall, a, b = smooth(1.12, 1.00, y), smooth(0.90, 0.70, y), smooth(0.60, 0.42, y)
        W[:, ix('chest')] = 1 - fall
        for s, side in (('_L', smooth(-0.10, 0.10, p[:, 0])), ('_R', smooth(0.10, -0.10, p[:, 0]))):
            for i, w in enumerate((1 - a, a * (1 - b), a * b)):
                W[:, ix(f'cape{i}{s}')] = fall * side * w
        return c, W


def strand(sh, pts, radii, colour, bones, k=0.010, n=8):
    """A lock of hair whose stretches hang on successive joints: bones = ((how far along, joint), ...)."""
    P = bezier(pts, n)
    w = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(radii)), radii)
    for i in range(n):
        sh.add(cone(P[i], P[i + 1], w[i], w[i + 1]), colour, next(b for u, b in bones if (i + 0.5) / n <= u), k)


def make():
    r = folk_rig(hips=0.80, chest=1.08, neck=1.265, head=1.335, shoulder=0.182, elbow=(0.318, 1.02), wrist=(0.425, 0.815), hip=0.085, lean=0.02)
    f = (r.at('hand_L') - r.at('fore_L')) / np.linalg.norm(r.at('hand_L') - r.at('fore_L'))
    r.joint('fingers_L', 'hand_L', r.at('hand_L') + f * 0.088)
    r.joint('brow_L', 'head', (0.06, 1.565, 0.13), sym=True)
    r.chain('beard', 'head', [(0, 1.350, 0.140), (0, 1.235, 0.170), (0, 1.120, 0.180)], spring=(0.32, 0.25, 5))
    r.chain('tache', 'head', [(0.080, 1.425, 0.150)], spring=(0.4, 0.25, 4), sym=True)
    r.chain('peak', 'head', [(0, 1.690, -0.190), (0.010, 1.670, -0.290)], spring=(0.3, 0.22, 5))
    r.chain('cape', 'chest', [(0.120, 1.100, -0.150), (0.140, 0.800, -0.120), (0.155, 0.510, -0.085)], spring=(0.26, 0.24, 7), sym=True)
    r.joint('spear', 'root', (-0.37, 0, 0.24))
    r.chain('tassel', 'spear', [(-0.37, 1.900, 0.262)], spring=(0.15, 0.15, 8))
    sh = []

    # Head: long, hollow under high cheekbones, with a nose that has been in the weather for seventy years.
    h = Shell('head', 0.0075, 900, soft=0.028, ao=0.6)
    h.add(ell((0, 1.560, -0.012), (0.144, 0.155, 0.156)), SKIN, 'head', 0.05)
    h.add(ell((0, 1.450, 0.040), (0.106, 0.100, 0.104)), SKIN, 'head', 0.06)
    h.add(cone((0.028, 1.556, 0.128), (0.098, 1.560, 0.084), 0.024, 0.020), SKIN, 'head', 0.03, sym=True)
    h.add(ell((0.076, 1.468, 0.094), (0.040, 0.030, 0.036), rot(0, 0, 14)), SKIN, 'head', 0.03, sym=True)
    h.add(cone((0, 1.535, 0.140), (0, 1.498, 0.182), 0.0135, 0.020), SKIN, 'head', 0.020)
    h.add(cone((0, 1.498, 0.182), (0, 1.462, 0.190), 0.020, 0.0275), SKIN, 'head', 0.012)
    h.add(ell((0.024, 1.462, 0.170), (0.017, 0.0145, 0.018)), SKIN, 'head', 0.010, sym=True)
    h.cut(ell((0.062, 1.510, 0.152), (0.033, 0.030, 0.026)), 0.022, sym=True)
    h.add(cone((0, 1.23, 0.004), (0, 1.40, 0.004), 0.052, 0.050), SKIN2, 'neck', 0.03)
    h.paint(ell((0.084, 1.466, 0.12), (0.034, 0.022, 0.05)), RUDDY, 0.035, 0.6, sym=True)
    h.paint(ell((0, 1.462, 0.212), (0.030, 0.024, 0.030)), RUDDY, 0.022, 0.65)
    sh.append(h)
    face = Shell('mouth', 0.0042, 60, 'face', ao=0, light=0)
    face.add(skin(h, 0.003, 0.007, crescent(0.002, 1.418, 0.044, 0.002, 0.034, 0.06, 0.008), (0, 1.40, 0.13), 0.09), '#7A302C', 'head', 0)
    sh.append(face)
    ey = eyes(r, h, 0.0595, 1.501, 0.0255, 0.0325, '#4F93CF', '#7A503E', SKIN, squint=(0.74, 1.0), wing=0.0, line_=0.72)
    for sg in (1, -1):  # the bag under each eye, and the lines that fifty years of looking into the wind leave beside it
        ey[1].add(hug(h, [(sg * 0.040, 1.476, 0.16), (sg * 0.064, 1.468, 0.16), (sg * 0.090, 1.478, 0.14)], [0.002, 0.0038, 0.002], 0.0005, 5), SKIN2, 'head', 0)
        for y0, y1 in ((1.510, 1.522), (1.500, 1.494)):
            ey[1].add(hug(h, [(sg * 0.100, y0, 0.12), (sg * 0.120, y1, 0.10)], [0.0032, 0.0018], 0.0005, 3), SKIN2, 'head', 0)
    ey[1].tris = 200
    sh += ey
    brow = Shell('brows', 0.0055, 240, 'face', soft=0.006, ao=0.3, edge=0.003)
    for sg, s, up in ((1, '_L', -0.007), (-1, '_R', 0.009)):
        for (x0, y0), (x1, y1), (x2, y2), ra in (((0.024, 1.566), (0.064, 1.584), (0.118, 1.556), 0.0155), ((0.034, 1.574), (0.078, 1.598), (0.134, 1.588), 0.0135), ((0.022, 1.560), (0.052, 1.568), (0.098, 1.536), 0.0105)):
            brow.add(hug(h, [(sg * x0, y0 + up * 0.3, 0.17), (sg * x1, y1 + up, 0.16), (sg * x2, y2 + up, 0.13)], [ra * 0.7, ra, 0.003], 0.008, 6), WHITE if ra > 0.0125 else WHITE2, 'brow' + s, 0.004)
    sh.append(brow)

    # The beard: combed locks from ear to ear, three great waves to his belt; the moustache rides over it.
    beard = Shell('beard', 0.0095, 930, soft=0.05, edge=0.010, ao=0.7)
    beard.add(cone((0, 1.350, 0.085), (0, 1.200, 0.160), 0.075, 0.080, flat=((0, 0, 1), 0.6)), WHITE2, {'head': 0.5, 'beard0': 0.5}, 0.02)
    beard.add(cone((0, 1.200, 0.160), (0.005, 1.030, 0.170), 0.080, 0.045, flat=((0, 0, 1), 0.5)), WHITE2, {'beard0': 0.4, 'beard1': 0.6}, 0.02)
    hang = ((0.30, 'head'), (0.52, 'beard0'), (0.76, 'beard1'), (1.0, 'beard2'))
    for x, y0, z0, mid, tip, ra, c in ((0.0, 1.362, 0.112, (0.004, 1.200, 0.205), (0.020, 0.905, 0.196), 0.050, WHITE), (0.052, 1.378, 0.108, (0.070, 1.215, 0.188), (0.052, 0.955, 0.190), 0.046, WHITE2), (-0.052, 1.378, 0.108, (-0.068, 1.215, 0.188), (-0.040, 0.945, 0.190), 0.046, WHITE2),
                                       (0.092, 1.410, 0.075, (0.120, 1.255, 0.150), (0.098, 1.045, 0.165), 0.043, WHITE), (-0.092, 1.410, 0.075, (-0.118, 1.250, 0.150), (-0.092, 1.030, 0.165), 0.043, WHITE),
                                       (0.104, 1.425, 0.066, (0.134, 1.330, 0.122), (0.142, 1.170, 0.135), 0.032, WHITE2), (-0.104, 1.425, 0.066, (-0.134, 1.330, 0.122), (-0.144, 1.150, 0.135), 0.032, WHITE2)):
        sg = np.sign(x) or 1
        wave_ = V(sg * 0.018, 0, 0.004)
        strand(beard, [(x, y0, z0), V(mid), (V(mid) + V(tip)) / 2 - wave_, V(tip)], [ra * 0.45, ra, ra * 0.86, 0.004], c, hang, 0.012, 9)
    for sg in (1, -1):  # sideburns
        beard.add(curve([(sg * 0.136, 1.560, 0.045), (sg * 0.130, 1.500, 0.058), (sg * 0.112, 1.420, 0.070)], [0.010, 0.018, 0.022], 5), WHITE, 'head', 0.012)
    sh.append(beard)
    tache = Shell('moustache', 0.0065, 340, soft=0.03, ao=0.5)
    for sg in (1, -1):
        d = 0.0 if sg > 0 else 0.008
        strand(tache, [(sg * 0.003, 1.446, 0.178), (sg * 0.046, 1.444, 0.174), (sg * 0.100, 1.408 - d, 0.158), (sg * 0.150, 1.396 - d, 0.138), (sg * 0.182, 1.438 - d, 0.122)], [0.017, 0.027, 0.025, 0.016, 0.003], WHITE,
               ((0.40, 'head'), (1.0, 'tache0' + ('_L' if sg > 0 else '_R'))), 0.008, 9)
    sh.append(tache)
    tuft = Shell('forelock', 0.0065, 150)
    for pts, ra, c in (([(0.055, 1.705, 0.08), (0.000, 1.678, 0.13), (-0.060, 1.640, 0.13), (-0.105, 1.630, 0.10)], 0.021, WHITE), ([(0.050, 1.700, 0.08), (0.030, 1.665, 0.13), (-0.015, 1.632, 0.15)], 0.015, WHITE2), ([(0.055, 1.700, 0.08), (0.085, 1.665, 0.11), (0.110, 1.625, 0.10)], 0.017, WHITE)):
        tuft.add(hug(h, pts, [ra * 0.6, ra, ra * 0.8, 0.003], 0.008, 7), c, 'head', 0.006)
    sh.append(tuft)

    # The cloak: a hood set back from the brow and a cape over the shoulders, then a long fall behind.
    def hem(p):
        """Height above the cape's scalloped edge: low behind, higher where the arms come out."""
        return p[:, 1] - MANTLE - 0.10 * smooth(-0.12, 0.08, p[:, 2]) + 0.018 * np.cos(np.arctan2(p[:, 0], -p[:, 2]) * 5)
    top = Shell('hood form')
    top.add(ell((0, 1.560, -0.040), (0.196, 0.196, 0.200)), CLOAK, 'head', 0)
    top.add(cone((0, 1.690, -0.130), (0.012, 1.655, -0.320), 0.105, 0.020), CLOAK, 'head', 0.06)
    top.add(cone((0, 1.42, -0.040), (0, 1.26, -0.020), 0.150, 0.150, flat=((0, 0, 1), 0.92)), CLOAK, 'chest', 0.05)
    top.add(cone((0.05, 1.245, -0.015), (0.225, 1.165, 0.005), 0.110, 0.112), CLOAK, 'chest', 0.06, sym=True)
    top.add(cone((0, 1.24, -0.030), (0, 0.95, -0.022), 0.160, 0.255, flat=((0, 0, 1), 0.80)), CLOAK, 'chest', 0.05)
    for a, b, c in (((0.150, 1.345, 0.060), (0.185, 1.400, -0.060), (0.150, 1.470, -0.170)), ((0.110, 1.325, -0.140), (0.150, 1.385, -0.140), (0.120, 1.520, -0.225)), ((0.060, 1.330, 0.150), (0.120, 1.270, 0.110), (0.210, 1.255, 0.030))):
        top.cut(curve([a, b, c], [0.003, 0.012, 0.003], 7), 0.035, sym=True)                                  # where the cloth gathers
    wall = hollow(Prim(top.field, (0, 1.36, -0.05), 0.55), 0.024)

    def keep(p):
        x, y, z = p.T
        slot = np.maximum(np.where(y < 1.30, np.abs(x) - 0.030 - 0.42 * np.maximum(0, 1.27 - y), 9), 0.02 - z)  # open down the front
        rim = np.where(y > 1.30, z - 0.105 + 0.10 * (y - 1.53), -9)                                              # and before the brow
        return np.maximum(np.maximum(-hem(p), rim), -slot) * 0.75
    cl = Mantle('mantle', 0.0105, 1040, edge=0.008)
    cl.add(Prim(lambda p: -smin(-wall(p), -keep(p), 0.012), wall.centre, wall.radius), CLOAK, 'chest', 0)
    cl.paint(Prim(lambda p: top.field(p) + 0.013, (0, 1, 0), 2), CLOAK2, 0.004, 1.0)
    sh.append(cl)

    # The clay hangs forward of plumb, because his stoop swings it back again.
    def sway(y):
        return 0.21 * np.clip((1.16 - y) / 0.92, 0, 1.1)

    def folds(p):
        th = np.arctan2(p[:, 0], -p[:, 2] + sway(p[:, 1]))
        return (0.024 * np.cos(th * 7 + 0.6 + 0.5 * p[:, 1]) + 0.008 * np.cos(th * 12)) * smooth(1.10, 0.55, p[:, 1])
    drape = shift(cone((0, 1.16, -0.040), (0, 0.24, 0.150), 0.205, 0.285, flat=((0, 0, 1), 0.78)), folds)
    sheet = hollow(Prim(drape.f, (0, 0.66, 0.0), 0.58), 0.027)

    def back_only(p):
        x, y, z = p.T
        th = np.arctan2(x, -z + sway(y))
        low = 0.225 + 0.016 * np.cos(th * 9 + 1) + 0.045 * np.exp(-((th - 0.75) / 0.12) ** 2)
        return np.maximum(np.maximum(low - y, y - 1.13), z - 0.020 - sway(y)) * 0.75
    fl = Fall('fall', 0.0105, 600, edge=0.008)
    fl.add(Prim(lambda p: -smin(-sheet(p), -back_only(p), 0.014), sheet.centre, sheet.radius), CLOAK, 'chest', 0)
    fl.paint(Prim(lambda p: p[:, 1] - 0.33 - 0.03 * noise(p, 0.07, 3), (0, 0, 0), 1), '#5B5A40', 0.09, 0.7)
    fl.paint(Prim(lambda p: folds(p) + 0.006, (0, 0, 0), 1), CLOAK2, 0.022, 0.75)
    fl.paint(Prim(lambda p: drape(p) + 0.016, (0, 1, 0), 2), CLOAK2, 0.004, 1.0)
    sh.append(fl)
    patch = Fall('patch', 0.007, 90)
    cloth = Shell('drape')
    cloth.add(drape, CLOAK, 'chest', 0)
    patch.add(skin(cloth, 0.011, 0.004, lambda p: np.maximum(np.abs((p[:, 0] - 0.10) * 0.96 + (p[:, 1] - 0.66) * 0.27) - 0.052, np.abs((p[:, 1] - 0.66) * 0.96 - (p[:, 0] - 0.10) * 0.27) - 0.058) + 0.3 * (p[:, 2] > 0.02), (0.10, 0.66, -0.12), 0.11, 0.008), TUNIC, 'chest', 0)
    sh.append(patch)

    # A rolled hem of ochre round the hood's mouth, and a braid along the cape's edge.
    rim_ = []
    for a in np.radians(np.linspace(-80, 260, 17)):
        q = np.linspace(0.02, 0.30, 281)
        x, y = q * np.cos(a), 1.53 + q * np.sin(a)
        z = 0.105 - 0.10 * (y - 1.53)
        i = int(np.argmax(top.field(np.stack([x, y, z], 1)) + 0.011 > 0)) or 200
        rim_.append(V(x[i], y[i], z[i]))
    trim = Mantle('trim', 0.0075, 480, edge=0.004)
    trim.add(curve(rim_, [0.0145], 30), TRIM, 'head', 0)
    trim.add(skin(top, 0.0075, 0.008, lambda p: np.maximum(np.abs(hem(p) - 0.024) - 0.0125, p[:, 2] + 0.035), (0, 1.05, -0.03), 0.36, 0.006), TRIM, 'chest', 0)
    sh.append(trim)
    clasp = Shell('clasp', 0.006, 230, soft=0.03, edge=0.003)
    for sg in (1, -1):
        clasp.add(ell(front(top, sg * 0.058, 1.245, 0.004), (0.024, 0.024, 0.012), rot(-20, sg * 24, 0)), BRASS, 'chest', 0)
    clasp.add(torus(r.at('hand_L') - f * 0.036, 0.047, 0.0175, axis=f), TRIM, 'fore_L', 0, sym=True)
    sh.append(clasp)

    # Tunic, belt, sleeves.
    tu = Apron('tunic', 0.0105, 480, soft=0.05)
    tu.add(cone((0, 1.175, 0.010), (0, 0.92, 0.004), 0.142, 0.116, flat=((0, 0, 1), 0.84)), TUNIC, 'chest', 0.05)
    tu.add(cone((0.03, 1.235, -0.005), (0.160, 1.205, 0.010), 0.055, 0.066), TUNIC, 'chest', 0.05, sym=True)
    tu.add(cone((0, 0.90, 0.004), (0, 0.60, 0.012), 0.122, 0.178, flat=((0, 0, 1), 0.84)), TUNIC, 'hips', 0.04)
    tu.cut(cone((0, 0.70, 0.012), (0, 0.46, 0.012), 0.118, 0.182, flat=((0, 0, 1), 0.84)), 0.01, TUNIC2)
    tu.keep(Prim(lambda p: 0.585 - p[:, 1] + 0.012 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 7), (0, 0.6, 0), 5), 0.006)
    tu.cut(Prim(lambda p: np.maximum(np.maximum(np.abs(p[:, 0] - 0.012) - 0.16 * (0.74 - p[:, 1]), p[:, 1] - 0.74), -p[:, 2]) * 0.8, (0, 0.6, 0.1), 0.3), 0.004, TUNIC2)
    tu.paint(Prim(lambda p: np.abs(p[:, 1] - 0.615) - 0.012, (0, 0, 0), 1), TUNIC2, 0.008, 0.9)
    tu.paint(Prim(lambda p: np.maximum(0.085 - np.abs(p[:, 0]), 1.13 - p[:, 1]), (0, 0, 0), 1), CLOAK2, 0.02)
    sh.append(tu)
    belt = Shell('belt', 0.0075, 420, soft=0.06, edge=0.003)
    waist = {'hips': 0.6, 'spine': 0.4}
    belt.add(skin(tu, 0.016, 0.010, lambda p: np.abs(p[:, 1] - 0.880) - 0.024, (0, 0.88, 0), 0.2, 0.014), BELT, waist, 0)
    belt.add(curve([(0.118, 0.862, 0.075), (0.150, 0.790, 0.092), (0.153, 0.735, 0.092)], [0.034, 0.047, 0.040], 5, flat=((1, 0, 0.75), 0.62)), BELT, {'hips': 0.8, 'thigh_L': 0.2}, 0.008)
    belt.add(curve([(0.122, 0.845, 0.118), (0.166, 0.812, 0.108), (0.158, 0.838, 0.055)], [0.028, 0.034, 0.028], 5, flat=((1, 0, 0.75), 0.45)), TUNIC2, {'hips': 0.8, 'thigh_L': 0.2}, 0.003)
    sh.append(belt)
    # The lookout's spyglass, slung at the right hip, and his buckle.
    glass = Shell('spyglass', 0.006, 220, soft=0.01, edge=0.003)
    a_, b_ = V(-0.128, 0.905, 0.085), V(-0.172, 0.690, 0.165)
    d_ = (b_ - a_) / np.linalg.norm(b_ - a_)
    glass.add(cone(a_, a_ + d_ * 0.10, 0.0185, 0.0185), BRASS, waist, 0)
    glass.add(cone(a_ + d_ * 0.10, b_, 0.0250, 0.0265), BELT, waist, 0)
    for u, q in ((0.0, 0.024), (0.105, 0.030), (0.215, 0.033)):
        glass.add(torus(a_ + d_ * u, q - 0.007, 0.0085, axis=d_), BRASS, waist, 0)
    c = front(tu, 0.0, 0.880, 0.018)
    glass.add(torus(c, 0.022, 0.0075, axis=(0, 0.1, 1)), BRASS, waist, 0)
    sh.append(glass)
    sl = Shell('sleeves', 0.0095, 300, soft=0.035)
    sl.add(cone(r.at('arm_L') + V(-0.010, -0.012, 0), r.at('fore_L'), 0.052, 0.052), SLEEVE, 'arm_L', 0.02, sym=True)
    sl.add(cone(r.at('fore_L'), r.at('hand_L') - f * 0.045, 0.052, 0.060), SLEEVE, 'fore_L', 0.02, sym=True)
    sh.append(sl)

    # Old hands, all knuckle: one closed on the pike, one free.
    ha = Shell('hands', 0.0072, 960, soft=0.02, ao=0.8)
    for s_ in ('_L', '_R'):
        w = r.at('hand' + s_)
        fs = f * (V(1, 1, 1) if s_ == '_L' else V(-1, 1, 1))
        ha.add(cone(w - fs * 0.05, w + fs * 0.01, 0.033, 0.032), SKIN, {'fore' + s_: 0.5, 'hand' + s_: 0.5}, 0.012)
    fist(ha, r, SKIN, 1.28, 0.017, tilt=0.35)
    n0 = len(ha.ops)
    hand(ha, r, SKIN, 1.32, curl=0.20, side='_L', sym=False, spread=1.22, k=0.011)
    for i in range(n0, len(ha.ops)):
        op, pr, k, c, b = ha.ops[i]
        if pr.radius < 0.05 and (pr.centre - r.at('fingers_L')) @ f > 0.0:
            ha.ops[i] = (op, pr, k, c, 'fingers_L')
    sh.append(ha)

    # Thin shanks in tall, much-mended boots.
    leg = Shell('trousers', 0.011, 260, soft=0.045, ao=0.5)
    leg.add(ell((0, 0.795, 0.0), (0.125, 0.085, 0.105)), TROUSER, 'hips', 0.03)
    leg.add(cone((0.082, 0.76, 0), (0.097, 0.44, 0.012), 0.078, 0.058), TROUSER, 'thigh_L', 0.03, sym=True)
    leg.add(cone((0.097, 0.44, 0.012), (0.103, 0.30, 0.0), 0.058, 0.060), TROUSER, 'shin_L', 0.02, sym=True)
    sh.append(leg)
    boot = Shell('boots', 0.0095, 500, soft=0.02)
    boot.add(cone((0.101, 0.345, 0.0), (0.105, 0.11, -0.012), 0.068, 0.054), BOOT, 'shin_L', 0.02, sym=True)
    boot.add(torus((0.101, 0.350, 0.0), 0.060, 0.019), BOOT2, 'shin_L', 0.006, sym=True)
    for y, t_ in ((0.255, 14), (0.190, -12)):
        boot.add(torus((0.103, y, -0.004), 0.054, 0.0125, axis=rot(t_, 0, 8) @ V(0, 1, 0)), BOOT2, 'shin_L', 0.004, sym=True)
    boot.add(cone((0.105, 0.056, -0.045), (0.116, 0.050, 0.110), 0.053, 0.051), BOOT, 'foot_L', 0.03, sym=True)
    boot.keep(plane((0, 0.003, 0), (0, -1, 0)), 0.006)
    boot.paint(box((0, 0.0, 0.04), (0.4, 0.020, 0.4), 0.005), '#3E2D28', 0.006)
    sh.append(boot)

    # The pike: a peeled ash pole with a bend in it, a winged head, a red tassel.
    P0 = r.at('spear')
    pole = Shell('pole', 0.0075, 240, soft=0.01, edge=0.004)
    pole.add(curve([P0 + V(0, 0.02, 0), P0 + V(0.006, 0.55, -0.005), P0 + V(0, GRIP, 0), P0 + V(-0.005, 1.55, 0.004), P0 + V(0, 1.93, 0)], [0.0165, 0.0185, 0.0165, 0.0175, 0.0165], 10), WOOD, 'spear', 0)
    for y, q in ((0.42, 0.024), (0.86, 0.023), (1.50, 0.023)):
        pole.add(ball(P0 + V(0.006, y, 0.004), q), WOOD, 'spear', 0.016)
    pole.paint(Prim(lambda p: np.abs(p[:, 1] - GRIP) - 0.095, (0, 0, 0), 1), WOOD2, 0.005, 1.0)
    sh.append(pole)
    head_ = Shell('pike head', 0.0062, 260, soft=0.01, edge=0.002)
    T = P0 + V(0, 1.93, 0)
    head_.add(cone(T - V(0, 0.05, 0), T + V(0, 0.06, 0), 0.026, 0.017), STEEL, 'spear', 0)
    head_.add(cone(T + V(0, 0.05, 0), T + V(0, 0.13, 0), 0.018, 0.056, flat=((0, 0, 1), 0.34)), STEEL, 'spear', 0.012)
    head_.add(cone(T + V(0, 0.13, 0), T + V(0, 0.335, 0), 0.056, 0.004, flat=((0, 0, 1), 0.34)), STEEL, 'spear', 0.008)
    for sg in (1, -1):
        head_.add(curve([T + V(0, 0.01, 0), T + V(sg * 0.045, 0.015, 0), T + V(sg * 0.075, 0.050, 0)], [0.014, 0.013, 0.004], 5), STEEL, 'spear', 0.006)
    head_.add(cone(P0 + V(0, 0.005, 0), P0 + V(0, 0.07, 0), 0.012, 0.022), STEEL, 'spear', 0)
    sh.append(head_)
    tas = Shell('tassel', 0.006, 130, soft=0.02)
    tas.add(torus(T - V(0, 0.055, 0), 0.020, 0.012), RED, 'spear', 0)
    tas.add(curve([T + V(0, -0.050, 0.024), T + V(-0.012, -0.110, 0.042), T + V(-0.008, -0.215, 0.036)], [0.012, 0.024, 0.026], 6), RED, 'tassel0', 0.006)
    tas.keep(Prim(lambda p: (T[1] - 0.225 + 0.012 * np.cos(np.arctan2(p[:, 0] - T[0], p[:, 2] - T[2] - 0.036) * 5)) - p[:, 1], (0, 0, 0), 5), 0.004)
    sh.append(tas)

    # --- How he moves -------------------------------------------------------------------------------------------------
    def stoop(k=1.0):
        p = Pose(r)
        return p.rot('spine', 7 * k).rot('chest', 11 * k).rot('neck', 9 * k).rot('head', -20 * k)

    def lean_on(p, foot=(-0.36, 0.0, 0.30), at=(-0.325, 0.25), toward=(0.25, 0.30, 1.0)):
        """Stand the pike's foot on a spot and close the right hand on it over (x, z) of `at`; both in the world."""
        B, hx = V(foot), V(at[0], 0, at[1])
        flat = np.hypot(hx[0] - B[0], hx[2] - B[2])
        up = V(hx[0] - B[0], np.sqrt(GRIP ** 2 - flat ** 2), hx[2] - B[2]) / GRIP
        S = frame(up, V(0, 0, 1)) @ frame(V(0, 1, 0), V(0, 0, 1)).T
        put(r, p, 'spear', B, S, P0)
        return grip(r, p, '_R', B + up * GRIP, up, toward, (-0.8, -0.7, -0.5), None)

    def belt_hand(p, dy=0.0):
        """The left thumb hooked in his belt."""
        HR, hp = p.world('hips')
        at = hp + HR @ (V(0.182, 0.948 + dy, 0.150) - r.at('hips'))
        p.reach('arm_L', 'fore_L', 'hand_L', at, (0.9, -0.1, -0.7), HR @ frame(V(-0.45, -0.75, 0.42), V(0.55, 0.1, 0.8)) @ frame(f, V(1, 0, 0)).T)
        return p.rot('fingers_L', 0, 0, -18)

    def idle(t):
        breath, w = wave(t, 2), wave(t, 1, 0.05)
        look = keys(t, (0, 0), (0.22, 0), (0.34, 1), (0.52, 1), (0.66, -0.55), (0.80, -0.55), (0.92, 0), (1, 0))
        p = stoop()
        p.move('hips', x=-0.020 + 0.012 * w, y=-0.030 + 0.003 * breath, z=0.006 * w).rot('hips', 0, 5, -3.0 - 1.2 * w)
        p.rot('spine', -0.8 * breath, 0, 2.5 + 1.2 * w).rot('chest', -1.6 * breath, -3 + 3 * look, 1.5 + 0.6 * w)
        p.rot('head', 1.6 * wave(t, 2, -0.08) - 3 * abs(look), 24 * look, -4 - 3 * look)
        p.move('brow_R', y=0.006 * max(0, look)).move('brow_L', y=-0.003 * max(0, look))
        lean_on(p, (-0.375, 0, 0.290), (-0.320 + 0.006 * w, 0.235 + 0.004 * breath))
        belt_hand(p, 0.004 * breath)
        lids(r, p, *[blink(t, 4.0, 0.95, 2.45, 3.45)] * 2)
        return plant(r, p, (0.030, 0, 0.050), (-0.010, 0, -0.030), (20, 14), knees=0.2)

    def walk(t):
        p = stoop(1.15)
        stride = stride_for(WALK_MPS / SCALE, WALK_S)
        gait(r, p, t, stride, lift=0.06, bob=0.012, sway=0.024, roll=3.5, twist=7, toe_out=12)
        p.move('hips', y=-0.022).rot('chest', 1.5 * wave(t, 2, 0.2), 0, 0).rot('head', -1.5 * wave(t, 2, 0.3), 5 * wave(t, 1, 0.1), 2 * wave(t, 1))
        # The pike goes with the left foot: planted while that foot bears, then lifted and set down ahead.
        z, y, _, _ = step(t, stride, 0.07, 0.6)
        zc = 0.255 + 0.50 * z
        lean_on(p, (-0.375, y, 0.285 + z), (-0.330 + p.world('hips')[1][0] * 0.4, zc))
        sw = np.cos(2 * np.pi * (t - 0.02))
        arms(r, p, L=(V(0.330, 0.80 + 0.02 * abs(sw), 0.040 - 0.120 * sw), (4 * sw, 0, 0)), pole=(0.5, -0.1, -1))
        p.rot('fingers_L', 0, 0, -16)
        lids(r, p, *[blink(t, WALK_S, 0.6)] * 2)
        return p

    def greet(t):
        up = keys(t, (0, 0), (0.24, 1, back), (0.76, 1), (1, 0))
        flap = wave(t, 1 / 0.24) * keys(t, (0.18, 0), (0.30, 1), (0.66, 1), (0.80, 0))
        p = stoop(1 - 0.35 * up)
        p.move('hips', x=-0.020 - 0.022 * up, y=-0.030 + 0.010 * up).rot('hips', 0, 5 - 2 * up, -3 - 1.5 * up)
        p.rot('spine', 0, 0, 2.5).rot('chest', 0, -3 + 6 * up, 1.5 + 5 * up + flap).rot('head', -3 * up, 6 * up, -4 - 7 * up - 1.5 * flap)
        p.move('brow_R', y=0.010 * up).move('brow_L', y=0.012 * up)
        lean_on(p, (-0.375, 0, 0.290), (-0.320 - 0.012 * up, 0.235))
        belt_hand(p)
        rest = [p.R[r.i(n)].copy() for n in ('arm_L', 'fore_L', 'hand_L')]
        CR, cp = p.world('chest')
        at = cp + CR @ (V(0.405 + 0.060 * flap, 1.455, 0.190) - r.at('chest'))
        p.reach('arm_L', 'fore_L', 'hand_L', at, (0.8, -0.9, -0.2), rot(0, 0, -16 * flap) @ frame(V(0.10, 1, 0.0), V(0, 0, 1)) @ frame(f, V(-0.88, -0.47, 0)).T)
        for n, a in zip(('arm_L', 'fore_L', 'hand_L'), rest):
            p.R[r.i(n)] = turn(a, p.R[r.i(n)], up)
        p.R[r.i('fingers_L')] = rot(0, 0, -18 + 38 * up)
        smile = keys(t, (0.30, 0), (0.35, 1), (0.64, 1), (0.70, 0))
        lids(r, p, smile, smile)
        return plant(r, p, (0.030, 0, 0.050), (-0.010, 0, -0.030), (20, 14), knees=0.2)

    def work(t):
        # On watch: he shades his eyes, sweeps the far line from one end to the other, and rises on his toes for a better look.
        pan = keys(t, (0, 1), (0.10, 1), (0.42, -1), (0.62, -1), (0.94, 1), (1, 1))
        tip = keys(t, (0.44, 0), (0.50, 1, ease_out), (0.58, 1), (0.66, 0))
        breath = wave(t, 2)
        p = stoop(0.75 - 0.25 * tip)
        p.move('hips', x=0.020 * pan, y=-0.045 + 0.050 * tip + 0.002 * breath, z=0.045 + 0.015 * tip).rot('hips', 4, 9 * pan, 0)
        p.rot('spine', 2, 6 * pan, -1.5 * pan).rot('chest', 1 - breath * 0.8, 9 * pan, 0).rot('neck', 4, 5 * pan).rot('head', 4 - 2 * tip, 13 * pan, -3 * pan)
        p.move('brow_L', y=-0.004).move('brow_R', y=-0.006)
        lean_on(p, (-0.370, 0, 0.330), (-0.330 + 0.012 * pan, 0.270))
        HR, hp = p.world('head')
        at = hp + HR @ (V(0.160, 1.622, 0.180) - r.at('head'))
        p.reach('arm_L', 'fore_L', 'hand_L', at, HR @ V(1, -0.35, 0.1), HR @ frame(V(-0.93, 0.20, 0.30), V(0.25, -0.15, 1.0)) @ frame(f, V(0, 0, 1)).T)
        p.rot('fingers_L', *(0, 0, 0))
        lids(r, p, *[max(0, blink(t, 3.0, 0.75, 2.5))] * 2)
        return plant(r, p, (0.020, 0.030 * tip, 0.110), (-0.010, 0.030 * tip, -0.080), (14, 22), (24 * tip, 24 * tip), knees=0.2)

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'wave', 1.6, greet), bake(r, 'work', 3.0, work, True)]
    return Character('hub-guide', r, sh, clips, scale=SCALE, lift=-0.5, extras={'walkMps': WALK_MPS})


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', SKIN2: 'skin', RUDDY: 'skin', WHITE: 'hair', WHITE2: 'hair', WHITE3: 'hair', CLOAK: 'cloth', CLOAK2: 'cloth', TRIM: 'cloth', SLEEVE: 'cloth', TUNIC: 'leather', TUNIC2: 'leather', BELT: 'leather', BRASS: 'metal', TROUSER: 'cloth', BOOT: 'leather', BOOT2: 'leather', WOOD: 'bark', WOOD2: 'bark', STEEL: 'metal', RED: 'cloth', '*': 'smooth'}
