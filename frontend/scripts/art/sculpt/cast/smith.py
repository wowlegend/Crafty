"""Mara the Smith (hub NPC, role smith): a powerful, warm woman with a thick copper ponytail tied high in a teal rag,
rolled sleeves, a scorched leather apron, gauntlets, and a hammer she carries on her shoulder like other people carry a
stick. The face and grip helpers here (skin, drop, eyes, fist, grip, plant) also serve cast/guide.py."""
import numpy as np

from _folk import *  # noqa: F403
from build import Character
from rig import back, bake, frame
from sdf import Shell, bezier, hollow, noise, plane, smin, torus

SKIN, SKIN2, BLUSH = '#F2B58E', '#E39A76', '#EC7A62'
HAIR, HAIR2, HAIR3 = '#B9441F', '#8C2F19', '#D4602C'
SHIRT, SHIRT2, TEAL, TEAL2 = '#EFE0BF', '#CDB48A', '#2F8F8C', '#1F6A6C'
APRON, APRON2, GLOVE, GLOVE2 = '#A86E42', '#6E422B', '#7A4C31', '#573A2C'
TROUSER, BOOT = '#56648A', '#5A3E30'
IRON, IRON2, WOOD, BRASS = '#8791A0', '#5C6573', '#A8733F', '#E0A83C'
SCALE, WALK_MPS, WALK_S = 1.17, 0.8, 1.12


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# --- Things laid on another shell's surface ---------------------------------------------------------------------------
def drop(shell, p, lift=0.0):
    """p moved to `lift` metres off a shell's surface."""
    p = np.atleast_2d(V(p)).astype(float)
    for _ in range(6):
        n, g = shell.normal(p, 0.004)
        p = p - n * ((shell.field(p) - lift) / np.maximum(g, 0.5))[:, None]
    return p[0]


def front(shell, x, y, lift=0.0):
    """The point of a shell seen first from the front at (x, y)."""
    z = np.linspace(0.5, -0.3, 1601)
    d = shell.field(np.stack([np.full_like(z, x), np.full_like(z, y), z], 1))
    return V(x, y, z[np.argmax(d < lift)])


def hug(shell, pts, radii, lift=0.0, n=8, flat=None):
    """A curve that lies on a shell."""
    return curve([drop(shell, p, lift) for p in bezier(pts, n)], radii, n, flat)


def skin(shell, lift, sink, region, centre, radius, k=0.0):
    """What lies between `sink` under a shell's surface and `lift` over it, inside region(p) < 0: a decal, a strap, a band.
    k rounds its edge."""
    def f(p):
        d = shell.field(p)
        return -smin(-np.maximum(d - lift, -d - sink), -region(p), k)
    return Prim(f, centre, radius)


def oval(x, y, rx, ry, tilt=0.0):
    """An ellipse seen from the front."""
    c, s = np.cos(np.radians(tilt)), np.sin(np.radians(tilt))

    def f(p):
        u, v = p[:, 0] - x, p[:, 1] - y
        a, b = (u * c + v * s) / rx, (v * c - u * s) / ry
        return np.maximum((np.hypot(a, b) - 1) * min(rx, ry), -p[:, 2])
    return f


def crescent(x, y, w, top, low, tilt=0.0, bow=0.0):
    """A smile seen from the front: w to each side, its upper edge sagging by `top`, its lower by `low`."""
    def f(p):
        u = (p[:, 0] - x) / w
        base = y + tilt * (p[:, 0] - x) + bow * u * u
        up, dn = base - top * (1 - u * u), base - low * (1 - u * u)
        return np.maximum(np.maximum(p[:, 1] - up, dn - p[:, 1]) * 0.8, np.maximum((np.abs(u) - 1) * w, -p[:, 2]))
    return f


def eyes(rig, head, x, y, rx, ry, iris, lash, lid, turn=0.0, squint=(1.0, 1.0), wing=1.0, line_=1.0):
    """Two dark ovals with a coloured glow low in them, a glint, a lash line and a lid that hides in the skull until its
    joint lid_L or lid_R moves it `rig.shut` forward. Returns the shells."""
    ball_, line, spark, lids = Shell('eyes', 0.0045, 170, 'face', ao=0, light=0), Shell('lashes', 0.004, 150, 'face', ao=0, light=0), Shell('glints', 0.003, 60, 'face', ao=0, light=0), Shell('lids', 0.0055, 110, 'face', soft=0.004, ao=0, light=0)
    seam = Shell('lid lines', 0.004, 80, 'face', soft=0.004, ao=0, light=0)
    rig.shut = 0.08
    for s, sg, q in (('_L', 1, squint[0]), ('_R', -1, squint[1])):
        c = front(head, sg * x, y, 0.0) - V(0, 0, 0.006)
        R = rot(-4, sg * (18 + turn), 0)
        rig.joint('lid' + s, 'head', c)
        h = ry * q
        ball_.add(ell(c, (rx, h, 0.0145), R), '#241A20', 'head', 0)
        ball_.paint(ell(c + R @ V(0, -h * 0.62, 0.01), (rx * 0.72, h * 0.42, 0.02), R), iris, 0.012, 0.95)
        top = [c + R @ V(sg * a * rx, b * h, d) for a, b, d in ((-0.92, 0.55, 0.008), (-0.45, 0.98, 0.013), (0.35, 1.0, 0.013), (1.05, 0.55, 0.006), (1.05 + 0.4 * wing, 0.62 + 0.22 * wing, -0.006))]
        line.add(curve(top, [q_ * line_ for q_ in (0.003, 0.0062, 0.0075, 0.0066, 0.002)], 9), lash, 'head', 0.002)
        spark.add(ell(c + R @ V(-0.30 * rx, 0.38 * h, 0.0125), (rx * 0.30, h * 0.26, 0.005), R), '#FFFFFF', 'head', 0)
        spark.add(ball(c + R @ V(0.34 * rx, -0.40 * h, 0.0125), rx * 0.13), '#F3E3D2', 'head', 0)
        b = c - V(0, 0, rig.shut)
        lids.add(ell(b + R @ V(0, 0.002, 0.004), (rx * 1.22, ry * 1.16, 0.0200), R), lid, 'lid' + s, 0)
        low = [b + R @ V(sg * a * rx, k * ry, d) for a, k, d in ((-1.0, -0.46, 0.0155), (-0.4, -0.14, 0.0245), (0.35, -0.12, 0.0245), (1.1, -0.50, 0.0140))]
        seam.add(curve(low, [0.0035, 0.0060, 0.0062, 0.0035], 7), lash, 'lid' + s, 0)
    return [ball_, line, spark, lids, seam]


def lids(rig, pose, left=0.0, right=0.0):
    """Shut the eyes (1) or leave them open (0)."""
    for s, v in (('_L', left), ('_R', right)):
        if v > 0.01:
            pose.move('lid' + s, z=rig.shut * min(1, v * 1.4))
    return pose


def blink(t, seconds, *at):
    """How shut the eyes are at t when they blink at each second in `at`."""
    return max([0.0] + [float(np.clip(1.5 - abs(t * seconds - a) / 0.055, 0, 1)) for a in at])


# --- Hands that hold --------------------------------------------------------------------------------------------------
def fist(sh, rig, colour, size, r, side='_R', tilt=0.45, thick=1.0, k=0.012, finger=None):
    """A hand closed round a handle of radius r that crosses the palm; tilt leans the handle toward the fingers' way.
    It leaves the handle's rest place in rig.grips[side] = (centre, axis, across) for grip()."""
    w, e, s, bone = rig.at('hand' + side), rig.at('fore' + side), size, 'hand' + side
    d = (w - e) / np.linalg.norm(w - e)
    ax = V(0, 0, 1) - d * d[2]
    ax = ax / np.linalg.norm(ax) + d * tilt
    ax /= np.linalg.norm(ax)
    inn = np.cross(ax, d)
    inn = inn / np.linalg.norm(inn) * (1 if inn[0] * (1 if side == '_L' else -1) < 0 else -1)
    dd = d - ax * (d @ ax)
    dd /= np.linalg.norm(dd)
    fr = 0.0165 * s * thick
    G = w + d * 0.070 * s + inn * (r + 0.012 * s)
    finger = finger or colour
    sh.add(cone(w - d * 0.02 * s, w + d * 0.052 * s - inn * 0.004 * s, 0.034 * s * thick, 0.047 * s * thick, flat=(inn, 0.74)), colour, bone, k * 1.4)
    for o, q in ((0.039, 0.98), (0.0125, 1.06), (-0.014, 1.02), (-0.0385, 0.90)):
        pts = [G + ax * o * s + (r + fr * 0.75) * (np.cos(a) * dd + np.sin(a) * inn) for a in np.radians((-78, -25, 35, 95, 160))]
        sh.add(curve(pts, [fr * q * 1.12, fr * q * 1.08, fr * q, fr * q * 0.86], 5), finger, bone, k * 0.2)
    sh.add(curve([w + d * 0.018 * s + ax * 0.030 * s, G + ax * 0.050 * s + (r + 0.014 * s) * (-0.7 * dd + 0.55 * inn), G + ax * 0.040 * s + (r + 0.030 * s) * (0.05 * dd + inn),
                  G + ax * 0.012 * s + (r + 0.034 * s) * (0.55 * dd + 0.8 * inn)], [0.022 * s * thick, 0.0195 * s * thick, 0.017 * s * thick, 0.0145 * s * thick], 6), finger, bone, k * 0.5)
    rig.grips = {**getattr(rig, 'grips', {}), side: (G, ax, dd)}
    return G, ax, dd


def grip(rig, pose, side, at, axis, toward, pole, by='chest'):
    """Close hand `side` round a handle passing through `at` along axis, the hand pointing toward. The three are given in
    joint `by`'s rest frame (None: the world), and so is the elbow's pole."""
    G, ax, dd = rig.grips[side]
    BR, bp = pose.world(by) if by else (np.eye(3), np.zeros(3))
    at = bp + BR @ (V(at) - (rig.at(by) if by else 0))
    R = frame(BR @ V(axis), BR @ V(toward)) @ frame(ax, dd).T
    return pose.reach('arm' + side, 'fore' + side, 'hand' + side, at - R @ (G - rig.at('hand' + side)), BR @ V(pole), R)


def plant(rig, pose, L=(0, 0, 0), R=(0, 0, 0), toes=(12, 12), pitch=(0, 0), knees=0.14):
    """Stand each foot at its rest place plus an offset."""
    for s, sg, o, a, q in (('_L', 1, L, toes[0], pitch[0]), ('_R', -1, R, toes[1], pitch[1])):
        pose.reach('thigh' + s, 'shin' + s, 'foot' + s, rig.at('foot' + s) + V(o), (sg * knees, 0, 1), rot(0, sg * a, 0) @ rot(q, 0, 0))
    return pose


# --- Mara -------------------------------------------------------------------------------------------------------------
class Apron(Shell):
    """Leather that hangs from the chest and is pushed about by each thigh on its own side."""

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W, ix, y = np.zeros((len(p), len(bones))), bones.index, p[:, 1]
        chest, hips, leg = smooth(0.94, 1.06, y), smooth(0.96, 0.84, y), smooth(0.82, 0.52, y) * 0.82
        left = smooth(-0.09, 0.09, p[:, 0])
        W[:, ix('chest')] = chest
        W[:, ix('spine')] = (1 - chest) * (1 - hips)
        W[:, ix('hips')] = (1 - chest) * hips * (1 - leg)
        W[:, ix('thigh_L')] = (1 - chest) * hips * leg * left
        W[:, ix('thigh_R')] = (1 - chest) * hips * leg * (1 - left)
        return c, W


def make():
    r = folk_rig(hips=0.80, chest=1.08, neck=1.275, head=1.345, shoulder=0.222, elbow=(0.360, 1.02), wrist=(0.468, 0.815), hip=0.10, toe=0.14)
    r.joint('fingers_L', 'hand_L', r.at('hand_L') + (r.at('hand_L') - r.at('fore_L')) / np.linalg.norm(r.at('hand_L') - r.at('fore_L')) * 0.098)
    r.joint('brow_L', 'head', (0.07, 1.57, 0.13), sym=True)
    r.chain('tail', 'head', [(0, 1.775, -0.150), (0.012, 1.840, -0.255), (0.030, 1.745, -0.345)], spring=(0.30, 0.22, 5))
    r.chain('lock', 'head', [(0.142, 1.585, 0.085), (0.168, 1.490, 0.092)], spring=(0.22, 0.2, 5), sym=True)
    r.joint('tongs', 'hips', (0.20, 0.86, -0.06))
    r.joint('ingot', 'spine', (0, 0.96, 0))
    sh = []

    # Head: broad cheeks, a firm jaw, a small turned-up nose.
    h = Shell('head', 0.0075, 1080, soft=0.028, ao=0.65)
    h.add(ell((0, 1.560, -0.010), (0.160, 0.158, 0.165)), SKIN, 'head', 0.05)
    h.add(ell((0, 1.455, 0.040), (0.128, 0.100, 0.112)), SKIN, 'head', 0.07)
    h.add(ell((0, 1.378, 0.098), (0.052, 0.036, 0.040)), SKIN, 'head', 0.05)
    h.add(ell((0.082, 1.452, 0.092), (0.052, 0.044, 0.046)), SKIN, 'head', 0.04, sym=True)
    h.add(cone((0, 1.515, 0.150), (0, 1.476, 0.176), 0.012, 0.0195), SKIN, 'head', 0.022)
    h.add(ell((0.016, 1.470, 0.164), (0.013, 0.011, 0.013)), SKIN, 'head', 0.012, sym=True)
    h.add(ell((0, 1.402, 0.140), (0.034, 0.010, 0.014)), SKIN2, 'head', 0.018)
    h.add(ell((0.160, 1.500, -0.020), (0.018, 0.040, 0.030), rot(0, 22, -12)), SKIN2, 'head', 0.012, sym=True)
    h.cut(ell((0.074, 1.512, 0.162), (0.038, 0.044, 0.026)), 0.030, sym=True)
    h.add(cone((0, 1.24, -0.012), (0, 1.40, -0.002), 0.070, 0.066), SKIN, 'neck', 0.03)
    h.add(ell((0, 1.205, 0.040), (0.105, 0.070, 0.090)), SKIN, 'chest', 0.04)
    h.paint(ell((0.098, 1.452, 0.125), (0.040, 0.028, 0.05)), BLUSH, 0.035, 0.62, sym=True)
    h.paint(ell((0, 1.470, 0.190), (0.024, 0.018, 0.026)), BLUSH, 0.02, 0.45)
    sh.append(h)

    face = Shell('mouth', 0.0042, 150, 'face', ao=0, light=0, edge=0.0006)
    face.add(skin(h, 0.0025, 0.007, crescent(0.006, 1.438, 0.057, 0.005, 0.043, 0.11, 0.006), (0, 1.42, 0.13), 0.09), '#6A2226', 'head', 0)
    sh.append(face)
    face = Shell('teeth', 0.0042, 90, 'face', ao=0, light=0)
    face.add(skin(h, 0.0050, 0.007, crescent(0.006, 1.4345, 0.048, 0.006, 0.0215, 0.11, 0.006), (0, 1.42, 0.13), 0.09), '#FFF6E6', 'head', 0)
    sh.append(face)
    sh += eyes(r, h, 0.0525, 1.497, 0.0285, 0.038, '#3E9A78', '#4A1E18', SKIN)
    brow = Shell('brows', 0.0045, 150, 'face', soft=0.006, ao=0.3)
    brow.add(hug(h, [(0.030, 1.566, 0.16), (0.068, 1.590, 0.15), (0.120, 1.574, 0.12)], [0.0085, 0.0115, 0.003], 0.004, 7), HAIR2, 'brow_L', 0)
    brow.add(hug(h, [(-0.028, 1.556, 0.16), (-0.070, 1.570, 0.15), (-0.120, 1.558, 0.12)], [0.0085, 0.0115, 0.003], 0.004, 7), HAIR2, 'brow_R', 0)
    sh.append(brow)
    soot = Shell('soot', 0.0045, 44, 'face', ao=0, light=0)
    blot = oval(-0.103, 1.440, 0.026, 0.0135, 28)
    soot.add(skin(h, 0.0022, 0.007, lambda p: blot(p) + 0.006 * noise(p, 0.012, 4), (-0.10, 1.44, 0.10), 0.05), '#8A5A48', 'head', 0)
    sh.append(soot)

    # Hair: thick swept locks, each a groove apart, drawn up to a knot.
    knot = V(0, 1.735, -0.120)
    hair = Shell('hair', 0.0085, 806, soft=0.03, edge=0.010)
    hair.add(ell((0, 1.575, -0.030), (0.168, 0.158, 0.168)), HAIR2, 'head', 0.02)
    for a, b, ra, c in (((0.015, 1.665, 0.128), (0.012, 1.755, 0.030), 0.042, HAIR), ((-0.062, 1.655, 0.118), (-0.058, 1.752, 0.020), 0.043, HAIR3), ((-0.120, 1.605, 0.085), (-0.118, 1.710, -0.005), 0.042, HAIR),
                        ((0.082, 1.648, 0.112), (0.080, 1.742, 0.010), 0.043, HAIR3), ((0.134, 1.590, 0.075), (0.134, 1.692, -0.020), 0.041, HAIR),
                        ((0.158, 1.520, 0.000), (0.158, 1.640, -0.075), 0.040, HAIR3), ((-0.158, 1.520, 0.000), (-0.158, 1.640, -0.075), 0.040, HAIR3),
                        ((0.158, 1.535, 0.045), (0.166, 1.630, -0.045), 0.036, HAIR), ((-0.158, 1.535, 0.045), (-0.166, 1.630, -0.045), 0.036, HAIR),
                        ((0.120, 1.450, -0.085), (0.132, 1.590, -0.135), 0.042, HAIR), ((-0.120, 1.450, -0.085), (-0.132, 1.590, -0.135), 0.042, HAIR),
                        ((0.045, 1.420, -0.125), (0.052, 1.580, -0.185), 0.042, HAIR3), ((-0.045, 1.420, -0.125), (-0.052, 1.580, -0.185), 0.042, HAIR)):
        brow_ = a[2] > 0.1  # before the kerchief the locks lie combed together, behind it they stand apart
        hair.add(curve([a, b, knot], [ra * 0.22, ra * (0.70 if brow_ else 0.86), ra, ra * 0.95, ra * 0.75], 8), HAIR if brow_ else c, 'head', 0.045 if brow_ else 0.010)
    hair.cut(ell((0, 1.475, 0.155), (0.140, 0.168, 0.112)), 0.012)
    sh.append(hair)
    rag = Shell('rag', 0.0075, 360, edge=0.004)
    up, across = V(0, 0.80, -0.60), V(0, -0.316, 0.949)
    rag.add(torus(knot + up * 0.024, 0.052, 0.024, axis=up), TEAL2, 'head', 0)
    # A kerchief over the crown from ear to ear, knotted off centre.
    cap = ell((0, 1.578, -0.030), (0.200, 0.186, 0.203))
    band = hollow(Prim(lambda p: smin(cap(p), hair.field(p) - 0.007, 0.03), cap.centre, 0.24), 0.026)
    rag.add(Prim(lambda p: -smin(-band(p), 0.032 - np.abs((p - V(0, 1.74, 0.030)) @ across), 0.012), band.centre, band.radius), TEAL, 'head', 0)
    tie = V(0.062, 1.768, 0.052)
    rag.add(ell(tie, (0.026, 0.022, 0.028), rot(0, 0, -20)), TEAL2, 'head', 0.006)
    for q in ((0.052, 0.052, 0.012), (0.074, -0.010, 0.030)):
        rag.add(curve([tie, tie + V(q) * 0.75, tie + V(q) * 1.45 + V(0, 0.004, 0)], [0.010, 0.027, 0.008], 5, flat=((-0.3, 0.4, 1), 0.45)), TEAL, 'head', 0.006)
    sh.append(rag)
    tail = Shell('ponytail', 0.0095, 360, soft=0.05, edge=0.010)
    for o, tip, ra, c in (((0, 0, 0), (0.035, 1.560, -0.375), 0.066, HAIR), ((0.040, -0.005, 0.010), (0.105, 1.610, -0.330), 0.046, HAIR3), ((-0.042, -0.012, 0.006), (-0.052, 1.590, -0.350), 0.046, HAIR3),
                          ((0.0, 0.030, 0.0), (0.005, 1.690, -0.425), 0.044, HAIR3)):
        o = V(o)
        q = [knot + up * 0.030, V(0.004, 1.838, -0.225) + o, V(0.022, 1.762, -0.322) + o, V(tip)]
        n_, P = 8, bezier(q, 8)
        w = np.interp(np.linspace(0, 1, n_ + 1), (0, 0.3, 0.65, 1), (0.62, 1.0, 0.95, 0.10)) * ra
        for i in range(n_):
            b = ('head', 'tail0', 'tail0', 'tail1', 'tail1', 'tail1', 'tail2', 'tail2')[i]
            tail.add(cone(P[i], P[i + 1], w[i], w[i + 1]), c, b, 0.012)
    sh.append(tail)
    locks = Shell('locks', 0.006, 370, 'body', soft=0.03)
    for sg, s, k in ((1, '_L', 1.0), (-1, '_R', 0.86)):
        P = bezier([(sg * 0.118, 1.640, 0.108), (sg * 0.160, 1.575, 0.112), (sg * 0.166, 1.500, 0.108), (sg * (0.150 + 0.02 * (1 - k)), 1.440 + 0.05 * (1 - k), 0.128)], 7)
        for i in range(7):
            locks.add(cone(P[i], P[i + 1], *np.interp((i / 7, (i + 1) / 7), (0, 0.4, 1), (0.014, 0.021, 0.003))), HAIR3, 'head' if i < 2 else 'lock0' + s if i < 4 else 'lock1' + s, 0.008)
        locks.add(hug(h, [(sg * 0.150, 1.600, 0.075), (sg * 0.165, 1.530, 0.050), (sg * 0.150, 1.440, 0.045)], [0.020, 0.024, 0.003], 0.004, 6), HAIR, 'head', 0.008)
    # A fringe parted over the left brow, laid across the forehead.
    for pts, ra in (([(0.055, 1.705, 0.10), (-0.020, 1.682, 0.13), (-0.092, 1.625, 0.11), (-0.142, 1.545, 0.07)], 0.030), ([(0.050, 1.700, 0.10), (0.012, 1.655, 0.14), (-0.045, 1.612, 0.14)], 0.021),
                    ([(0.050, 1.705, 0.10), (0.098, 1.660, 0.10), (0.140, 1.590, 0.07)], 0.026)):
        locks.add(hug(h, pts, [ra * 0.5, ra, ra * 0.9, 0.003], ra * 0.35, 8), HAIR3 if ra > 0.022 else HAIR, 'head', 0.008)
    sh.append(locks)

    # Shirt: a working man's cut, full at the shoulder, rolled above the elbow, open at the neck.
    s = Shell('shirt', 0.011, 700, soft=0.05)
    s.add(cone((0, 1.155, -0.010), (0, 0.92, 0.0), 0.182, 0.142, flat=((0, 0, 1), 0.80)), SHIRT, 'chest', 0.05)
    s.add(cone((0, 0.95, 0.0), (0, 0.84, 0.0), 0.142, 0.155, flat=((0, 0, 1), 0.84)), SHIRT, 'spine', 0.05)
    s.add(ell((0.074, 1.125, 0.080), (0.084, 0.078, 0.074)), SHIRT, 'chest', 0.05, sym=True)
    s.add(cone((0.03, 1.262, -0.030), (0.205, 1.232, -0.005), 0.062, 0.088), SHIRT, 'chest', 0.05, sym=True)
    s.add(cone((0.235, 1.222, 0.0), (0.282, 1.142, 0.0), 0.093, 0.090), SHIRT, 'arm_L', 0.035, sym=True)
    e = (r.at('fore_L') - r.at('arm_L')) / np.linalg.norm(r.at('fore_L') - r.at('arm_L'))
    s.add(torus(r.at('arm_L') + e * 0.182, 0.066, 0.026, axis=e), SHIRT2, 'arm_L', 0.004, sym=True)
    s.add(torus(r.at('arm_L') + e * 0.220, 0.060, 0.021, axis=e), SHIRT, 'arm_L', 0.003, sym=True)
    s.cut(cone((0, 1.36, 0.03), (0, 1.17, 0.125), 0.082, 0.026), 0.012, SHIRT2)
    s.add(curve([(0.095, 1.300, -0.045), (0.082, 1.290, 0.055), (0.030, 1.195, 0.150)], [0.026, 0.024, 0.012], 7, flat=((1, 0.7, 0.2), 0.6)), SHIRT2, 'chest', 0.008, sym=True)
    s.add(curve([(0.095, 1.300, -0.045), (0, 1.310, -0.090), (-0.095, 1.300, -0.045)], [0.026, 0.028, 0.026], 6), SHIRT2, 'chest', 0.008)
    sh.append(s)

    # Arms like bollards, then gauntlets.
    a = Shell('arms', 0.009, 360, soft=0.03)
    a.add(cone((0.300, 1.12, 0.0), r.at('fore_L'), 0.058, 0.055), SKIN, 'arm_L', 0.02, sym=True)
    a.add(cone(r.at('fore_L'), (0.395, 0.955, 0.004), 0.055, 0.066), SKIN, 'fore_L', 0.025, sym=True)
    a.add(cone((0.395, 0.955, 0.004), r.at('hand_L'), 0.066, 0.046), SKIN, 'fore_L', 0.025, sym=True)
    a.paint(ell((0.355, 1.02, -0.05), (0.03, 0.03, 0.03)), SKIN2, 0.03, 0.6, sym=True)
    sh.append(a)
    g = Shell('gloves', 0.0080, 1150, soft=0.02)
    f = (r.at('hand_L') - r.at('fore_L')) / np.linalg.norm(r.at('hand_L') - r.at('fore_L'))
    at = r.at('hand_L') - f * 0.075
    g.add(cone(at, r.at('hand_L') + f * 0.01, 0.070, 0.052), GLOVE, 'fore_L', 0.015, sym=True)
    g.add(torus(at, 0.064, 0.015, axis=f), APRON, 'fore_L', 0.008, sym=True)
    G, ax, _ = fist(g, r, GLOVE, 1.36, 0.019, thick=1.12)
    hand(g, r, GLOVE, 1.30, curl=0.30, side='_L', sym=False, thick=1.18, spread=1.08)
    for i, (op, pr, k, c, b) in enumerate(g.ops):  # the open hand's fingers turn on their own joint
        if b == 'hand_L' and pr.radius < 0.05 and (pr.centre - r.at('fingers_L')) @ f > 0.0:
            g.ops[i] = (op, pr, k, c, 'fingers_L')
    g.paint(ell(r.at('hand_L') + f * 0.09, (0.09, 0.05, 0.09)), GLOVE2, 0.05, 0.55, sym=True)
    sh.append(g)

    # The hammer, square and heavy, on the handle that the fist holds.
    ham = Shell('hammer', 0.007, 260, soft=0.01, edge=0.0015)
    rod = Shell('handle', 0.007, 120, soft=0.01)
    trim = Shell('brass', 0.006, 260, soft=0.02)
    rod.add(cone(G - ax * 0.135, G + ax * 0.44, 0.0185, 0.0165), WOOD, 'hand_R', 0)
    trim.add(cone(G - ax * 0.150, G - ax * 0.120, 0.025, 0.021), BRASS, 'hand_R', 0.004)
    H, inn = G + ax * 0.43, r.grips['_R'][2]
    B = frame(inn, ax)
    ham.add(box(H, (0.110, 0.054, 0.056), 0.010, B), IRON2, 'hand_R', 0.0)
    for sg in (1, -1):
        ham.add(box(H + inn * sg * 0.104, (0.042, 0.070, 0.072), 0.012, B), IRON, 'hand_R', 0.0)
    trim.add(box(H, (0.022, 0.064, 0.066), 0.010, B), BRASS, 'hand_R', 0.0)
    rod.add(cone(H, H + ax * 0.080, 0.020, 0.018), WOOD, 'hand_R', 0.004)
    rod.paint(cone(G - ax * 0.08, G + ax * 0.10, 0.030), APRON2, 0.006, 0.9)
    sh += [ham, rod]

    # Trousers and boots.
    leg = Shell('trousers', 0.011, 380, soft=0.045)
    leg.add(ell((0, 0.800, -0.010), (0.168, 0.095, 0.135)), TROUSER, 'hips', 0.04)
    leg.add(ell((0.075, 0.775, -0.060), (0.090, 0.085, 0.085)), TROUSER, 'hips', 0.04, sym=True)
    leg.add(cone((0.098, 0.76, 0), (0.114, 0.44, 0.014), 0.106, 0.080), TROUSER, 'thigh_L', 0.04, sym=True)
    leg.add(cone((0.114, 0.44, 0.014), (0.120, 0.27, 0.0), 0.080, 0.086), TROUSER, 'shin_L', 0.025, sym=True)
    sh.append(leg)
    boot = Shell('boots', 0.0095, 520, soft=0.02)
    boot.add(cone((0.118, 0.285, 0.0), (0.121, 0.11, -0.012), 0.088, 0.066), BOOT, 'shin_L', 0.02, sym=True)
    boot.add(torus((0.118, 0.288, 0.0), 0.078, 0.021), APRON, 'shin_L', 0.008, sym=True)
    boot.add(cone((0.121, 0.066, -0.045), (0.130, 0.060, 0.100), 0.064, 0.064), BOOT, 'foot_L', 0.03, sym=True)
    boot.add(ell((0.133, 0.062, 0.120), (0.068, 0.056, 0.062)), APRON2, 'foot_L', 0.012, sym=True)
    boot.keep(plane((0, 0.003, 0), (0, -1, 0)), 0.006)
    boot.paint(box((0, 0.0, 0.04), (0.4, 0.024, 0.4), 0.005), '#3A2A28', 0.006)
    sh.append(boot)

    # The apron: one hide from collarbone to shin, cut to her front.
    form = Shell('form')
    form.ops = [o for o in s.ops[:3]] + [o for o in s.ops[3:5]]
    form.add(cone((0, 0.86, 0.004), (0, 0.44, 0.030), 0.168, 0.212, flat=((0, 0, 1), 0.82)), APRON, 'hips', 0.05)

    def cut_out(p):
        x, y = p[:, 0], p[:, 1]
        w = np.interp(y, (0.42, 0.80, 0.90, 1.02, 1.12, 1.23), (0.205, 0.230, 0.200, 0.158, 0.122, 0.105))
        hem = 0.435 + 0.010 * np.sin(x * 31 + 1) + 0.050 * np.exp(-((x + 0.125) / 0.022) ** 2) + 0.020 * np.exp(-((x - 0.09) / 0.03) ** 2) + 0.10 * smooth(0.12, 0.225, np.abs(x))
        side = np.maximum(np.abs(x) - w, -0.045 - p[:, 2])
        d = np.maximum(np.maximum(y - 1.222 + 0.5 * x * x / 0.1, hem - y), side)
        return d * 0.8
    ap = Apron('apron', 0.009, 680, soft=0.05, edge=0.004)
    ap.add(skin(form, 0.032, -0.006, cut_out, (0, 0.82, 0.05), 0.46, 0.014), APRON, 'hips', 0)
    ap.paint(Prim(lambda p: p[:, 1] - 0.500 - 0.035 * noise(p, 0.05, 2), (0, 0.4, 0), 1), '#4A332C', 0.05, 1.0)
    for x, y, q in ((-0.085, 0.69, 0.024), (0.105, 0.60, 0.030), (0.045, 1.03, 0.017), (-0.05, 0.94, 0.014)):
        ap.paint(Prim(lambda p, x=x, y=y, q=q: np.hypot(p[:, 0] - x, (p[:, 1] - y) * 0.85) - q - 0.008 * noise(p, 0.02, 7), (x, y, 0.2), 0.1), APRON2, 0.018, 0.8)
    pocket = Shell('pocket', 0.0065, 210)
    for c, w, h, b in (((0.0, 1.085), 0.060, 0.042, {'chest': 1}), ((0.100, 0.690), 0.062, 0.062, {'hips': 0.55, 'thigh_L': 0.45})):
        flat = lambda p, c=c, w=w, h=h: np.maximum(np.maximum(np.abs(p[:, 0] - c[0]) - w, np.abs(p[:, 1] - c[1]) - h) + 0.004, -p[:, 2])
        at = front(ap, c[0], c[1])
        pocket.add(skin(form, 0.043, -0.026, flat, at, 0.10, 0.010), APRON, b, 0)
        pocket.add(skin(form, 0.049, -0.026, lambda p, c=c, w=w, h=h: np.maximum(np.maximum(np.abs(p[:, 0] - c[0]) - w - 0.004, np.abs(p[:, 1] - c[1] - h + 0.012) - 0.012), -p[:, 2]), at, 0.10, 0.008), APRON2, b, 0)
    sh.append(ap)
    sh.append(pocket)
    belt = Shell('belt', 0.0075, 520, soft=0.06, edge=0.004)
    waist = Shell('waist')
    waist.ops = list(ap.ops) + list(s.ops[:5]) + list(leg.ops[:3])
    belt.add(skin(waist, 0.018, 0.012, lambda p: np.abs(p[:, 1] - 0.868 - 0.10 * p[:, 0] * (p[:, 2] > 0)) - 0.026, (0, 0.868, 0), 0.24, 0.016), '#5B3B2B', {'hips': 0.6, 'spine': 0.4}, 0)
    c = drop(waist, (0.0, 0.868, 0.20), 0.018)
    trim.add(box(c, (0.040, 0.034, 0.010), 0.008), BRASS, {'hips': 0.6, 'spine': 0.4}, 0.002)
    trim.cut(box(c + V(0, 0, 0.012), (0.024, 0.018, 0.010), 0.004), 0.002, '#6B4A22')
    sh.append(trim)
    for sg in (1, -1):  # the straps run up from the bib, over the shoulders, and cross behind
        belt.add(hug(s, [(sg * 0.088, 1.20, 0.13), (sg * 0.105, 1.27, 0.05), (sg * 0.100, 1.30, -0.05), (sg * 0.03, 1.16, -0.16), (-sg * 0.07, 0.99, -0.13), (-sg * 0.10, 0.88, -0.10)], [0.021], 0.004, 14), APRON2, 'chest', 0)
    sh.append(belt)
    # A wiping rag tucked at the hip, the ponytail's teal again.
    cloth = Shell('cloth', 0.007, 110, soft=0.05)
    cloth.add(curve([(-0.155, 0.885, 0.105), (-0.170, 0.800, 0.135), (-0.178, 0.680, 0.140)], [0.018, 0.034, 0.042], 6, flat=((-0.7, 0, 0.75), 0.42)), TEAL, {'hips': 0.75, 'thigh_R': 0.25}, 0.01)
    cloth.keep(Prim(lambda p: 0.655 + 0.45 * np.abs(p[:, 0] + 0.178) - p[:, 1], (0, 0, 0), 5), 0.003)
    sh.append(cloth)
    tongs = Shell('tongs', 0.006, 170, soft=0.01)
    for sg in (1, -1):
        tongs.add(curve([(0.205 + sg * 0.030, 1.02, -0.075), (0.205 + sg * 0.018, 0.88, -0.065), (0.205 - sg * 0.004, 0.78, -0.060), (0.205 - sg * 0.024, 0.71, -0.060), (0.205 - sg * 0.006, 0.645, -0.060)], [0.0095, 0.0095, 0.012, 0.010, 0.009], 8), IRON2, 'tongs', 0)
    sh.append(tongs)
    hot = Shell('ingot', 0.007, 44, 'glow')
    hot.add(box((0, 0.96, 0.0), (0.024, 0.022, 0.075), 0.008), '#FF9A3C', 'ingot', 0)
    sh.append(hot)

    # --- How she moves ------------------------------------------------------------------------------------------------
    def shoulder_arms(p, lift=0.0, rock=0.0, hip_hand=True, sway=0.0):
        """The hammer lies on her right shoulder; the left fist sits on her hip."""
        grip(r, p, '_R', (-0.205, 1.135 + lift, 0.235), (-0.27 + rock, 0.60, -0.78), (0.30, 0.75, 0.45), (-0.55, -0.9, -0.15))
        if hip_hand:
            HR, hp = p.world('hips')
            at = hp + HR @ (V(0.225, 0.905, 0.035) - r.at('hips'))
            p.reach('arm_L', 'fore_L', 'hand_L', at, (0.9, 0.0, -0.75), HR @ frame(V(-0.45, -0.62, 0.62), V(0.5, 0.35, 0.7)) @ frame(f, V(1, 0, 0)).T)
            p.rot('fingers_L', 0, 0, 0)
        return p

    def stance(t=0.0, k=1.0):
        """Her weight on the left leg, the right foot out ahead of her."""
        p = Pose(r)
        p.move('hips', x=0.030 * k, y=-0.022 * k).rot('hips', 0, -7 * k, 4.5 * k)
        p.rot('spine', -2 * k, 2 * k, -4.0 * k).rot('chest', -3 * k, 5 * k, -3.5 * k).rot('head', 2 * k, 0, 4 * k)
        return p

    def idle(t):
        p, b, w = stance(), wave(t, 1.0 * 1), wave(t, 1, 0.1)
        breath = wave(t, 2)
        look = keys(t, (0, 0), (0.30, 0), (0.40, 1), (0.62, 1), (0.74, 0), (1, 0))
        p.move('hips', x=0.010 * w, y=0.003 * breath).rot('hips', 0, 1.5 * w, 1.0 * w)
        p.rot('spine', -0.8 * breath, 0, -1.2 * w).rot('chest', -1.6 * breath, -2 * w, -0.6 * w)
        p.rot('head', 1.5 * breath - 3 * look, 4 * w - 20 * look, -5 * look).rot('brow_L', 0, 0, 0).move('brow_L', y=0.006 * look).move('brow_R', y=0.009 * look)
        shoulder_arms(p, 0.006 * breath, 0.03 * b)
        lids(r, p, *[blink(t, 4.0, 0.7, 1.45, 3.1)] * 2)
        return plant(r, p, (0.010, 0, -0.015), (-0.045, 0, 0.075), (8, 26))

    def walk(t):
        p = Pose(r)
        gait(r, p, t, stride_for(WALK_MPS / SCALE, WALK_S), lift=0.085, bob=0.018, sway=0.028, roll=5, twist=8, toe_out=9)
        p.rot('spine', 1, 0, 0).rot('chest', 1.2 * wave(t, 2, 0.2), 0, 0).rot('head', -1.5 * wave(t, 2, 0.3), -7 * wave(t, 1, 0.25), 1.5 * wave(t, 1))
        sw = -np.cos(2 * np.pi * (t - 0.02))
        shoulder_arms(p, 0.006 * wave(t, 2, 0.3), 0.02 * wave(t, 1), hip_hand=False)
        arms(r, p, L=(V(0.385, 0.80 + 0.045 * abs(sw), 0.055 + 0.20 * sw), (6 * sw, 0, 0)), pole=(0.55, -0.1, -1))
        p.rot('fingers_L', 0, 0, -28)
        lids(r, p, *[blink(t, WALK_S, 0.5)] * 2)
        return p

    def greet(t):
        up = keys(t, (0, 0), (0.22, 1, back), (0.78, 1), (1, 0))
        flap = wave(t, 1 / 0.21) * keys(t, (0.16, 0), (0.28, 1), (0.70, 1), (0.82, 0))
        p = stance(k=1 - 0.35 * up)
        p.move('hips', x=-0.028 * up, y=0.010 * up).rot('hips', 0, 3 * up, -3.5 * up).rot('chest', -3 * up, -4 * up, 5 * up + 1.2 * flap).rot('head', -4 * up, 3 * up, -9 * up - 1.5 * flap)
        p.move('brow_L', y=0.010 * up).move('brow_R', y=0.010 * up)
        shoulder_arms(p, 0.010 * up)
        rest = [p.R[r.i(n)].copy() for n in ('arm_L', 'fore_L', 'hand_L')]
        CR, cp = p.world('chest')
        at = cp + CR @ (V(0.445 + 0.070 * flap, 1.50 - 0.015 * abs(flap), 0.13) - r.at('chest'))
        p.reach('arm_L', 'fore_L', 'hand_L', at, (0.8, -0.8, -0.2), rot(0, 0, -17 * flap) @ frame(V(0.10, 1, 0.0), V(0, 0, 1)) @ frame(f, V(-0.88, -0.47, 0)).T)
        for n, a in zip(('arm_L', 'fore_L', 'hand_L'), rest):
            p.R[r.i(n)] = turn(a, p.R[r.i(n)], up)
        p.rot('fingers_L', *(up * V(0, 0, 12)))
        wink = keys(t, (0.36, 0), (0.41, 1), (0.60, 1), (0.66, 0))
        lids(r, p, 0, wink)
        p.move('brow_R', y=-0.016 * wink)
        return plant(r, p, (0.010, 0, -0.015), (-0.045, 0, 0.075), (8, 26))

    def work(t):
        # One full blow, the hammer's own bounce for a second, then it is drawn up again from the hips.
        y = keys(t, (0, 0.55), (0.20, 1.0), (0.27, 1.0), (1 / 3, 0.0, ease_in), (13 / 36, 0.0), (0.43, 0.20, ease_out), (0.50, 0.0, ease_in), (37 / 72, 0.0), (0.57, 0.07, ease_out), (0.63, 0.02), (1, 0.55, lambda q: ease_in(q, 1.8)))
        jolt = sum(a * np.exp(-((t - c) / 0.030) ** 2) for a, c in ((1, 0.347), (0.35, 0.507)))
        p = Pose(r)
        p.move('hips', x=-0.012 + 0.020 * y, y=-0.075 + 0.030 * y - 0.012 * jolt, z=-0.045 + 0.01 * y).rot('hips', 8 - 4 * y, -8 * y + 6, 0)
        p.rot('spine', 9 - 9 * y + 2 * jolt, -4 * y, 0).rot('chest', 11 - 15 * y + 3 * jolt, -14 * y + 8, 3 * y).rot('neck', 5).rot('head', 7 + 12 * y - 4 * jolt, 16 * y - 9, 4 - 4 * y)
        p.move('brow_L', y=-0.007).move('brow_R', y=-0.006)
        e = ease(y)
        at = V(-0.130, 0.985, 0.300) * (1 - e) + V(-0.300, 1.480, 0.020) * e + V(-0.05, 0.02, 0.06) * np.sin(np.pi * e)
        ang = np.radians(-1 + 128 * y)
        grip(r, p, '_R', at, (0.13 * (1 - e) - 0.10 * e, np.sin(ang), np.cos(ang)), (0.05, -np.cos(ang * 0.9) + 0.1, np.sin(ang * 0.9) + 0.35), (-0.60, -0.70, -0.5), None)
        # The left hand holds the work steady in the tongs.
        L = V(0.112, 0.900 - 0.006 * jolt, 0.400)
        p.reach('arm_L', 'fore_L', 'hand_L', L + V(0.030, 0.045, -0.080), (0.8, -0.5, -0.6), frame(V(-0.25, -0.35, 0.9), V(0.75, 0.6, 0.2)) @ frame(f, V(1, 0, 0)).T)
        p.rot('fingers_L', 0, 0, -52)
        put(r, p, 'tongs', L, frame(V(-0.40, -0.17, 1), V(0, 1, 0)) @ frame(V(0, -1, 0), V(1, 0, 0)).T, V(0.205, 0.93, -0.066))
        put(r, p, 'ingot', V(-0.018, 0.842 - 0.006 * jolt, 0.730), frame(V(1, 0, 0.40), V(0, 1, 0)), V(0, 0.96, 0))
        lids(r, p, *[max(blink(t, 2.4, 1.7), keys(t, (0.31, 0), (0.335, 1), (0.375, 1), (0.42, 0)))] * 2)
        return plant(r, p, (0.035, 0, 0.115), (-0.060, 0, -0.105), (10, 34))

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'wave', 1.6, greet), bake(r, 'work', 2.4, work, True)]
    return Character('hub-smith', r, sh, clips, scale=SCALE, lift=-0.5, extras={'walkMps': WALK_MPS})


def put(rig, pose, name, at, R, grab):
    """Turn and carry a loose joint so that the rest point `grab` on it stands at `at`, turned by R in the world."""
    i = rig.i(name)
    PR, pp = pose.world(rig.names[rig.parent[i]])
    pose.R[i] = PR.T @ R
    pose.T[i] = PR.T @ (V(at) - R @ (V(grab) - rig.pos[i]) - pp) - rig.offset(i)
    return pose


def turn(A, B, t):
    """Part of the way from one rotation to another, by the shortest turn."""
    D = A.T @ B
    a = np.arccos(np.clip((np.trace(D) - 1) / 2, -1, 1))
    if a < 1e-5:
        return B
    x = V(D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1])
    x = x / max(np.linalg.norm(x), 1e-9)
    K = np.array([[0, -x[2], x[1]], [x[2], 0, -x[0]], [-x[1], x[0], 0]])
    a *= t
    return A @ (np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K)


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', SKIN2: 'skin', BLUSH: 'skin', HAIR: 'hair', HAIR2: 'hair', HAIR3: 'hair', SHIRT: 'cloth', SHIRT2: 'cloth', TEAL: 'cloth', TEAL2: 'cloth', APRON: 'leather', APRON2: 'leather', GLOVE: 'leather', GLOVE2: 'leather', TROUSER: 'cloth', BOOT: 'leather', IRON: 'metal', IRON2: 'metal', WOOD: 'bark', BRASS: 'metal', '*': 'smooth'}
