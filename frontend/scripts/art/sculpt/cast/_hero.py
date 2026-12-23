"""The player seen from outside: a young traveller in the gloves, bracers and rolled sleeves that they see on their own
hands (cast/_hand.py). One skeleton and one body for every hero; the thin hero_*.py files give each its head. No clips: the
game poses it from what a friend is doing (net/ui/heroBody.tsx)."""
import numpy as np

from _folk import folk_rig
from _settler import strap
from build import Character
from rig import frame
import sdf
from sdf import Prim, V, ball, bezier, both, box, cone, curve, ell, hollow, noise, plane, rot, shift, smin, srgb, torus
from smith import crescent, drop, eyes, front, hug, skin, smooth  # noqa: F401  (the hero files take their tools from here)

LEATHER, LEATHER2, STRAP = '#8E5532', '#5E3A28', '#7A4A30'
GOLD, RIM = '#E99A3A', '#FFC766'
TROUSER, BOOT, CUFF, SOLE = '#B8A488', '#74492F', '#B98350', '#3E2D28'
EMBER, EMBER2 = '#FF9A2E', '#FFE08A'
# What a friend's own colour dyes (net/ui/heroBody.tsx): woven nearly white, so any dye takes.
CLOTHES = dict(cloth='#E4E4E6', light='#FFFFFF', deep='#8E8E96', cape='#C2C2C8', trim='#EBC981', scarf='#F1E6CE', scarf2='#DCCBA6')
DYED = ('tunic', 'sleeves', 'rolls', 'cape', 'hood', 'headscarf')
MATTER = {c: m for m, cs in dict(
    leather=(LEATHER, LEATHER2, STRAP, BOOT, CUFF, SOLE), metal=(GOLD, RIM, '#D0822E'),
    cloth=(TROUSER, *CLOTHES.values())).items() for c in cs}
EYE_M = 1.6       # how high the eyes stand, m: the player's own
S = 1.28          # how much larger than life the hands are
GRIP_R = 0.016    # the radius of what the fists close round
TILT = 0.55       # how far the shaft leans out of square with the forearm, toward the fingers


# --- Surfaces -----------------------------------------------------------------------------------------------------------
class Shell(sdf.Shell):
    """A shell of many small parts, quick: a part is measured only by the points near its bounding sphere."""

    def field(self, p):
        d = np.full(len(p), sdf.BIG)
        for op, prim, k, _c, _b in self.ops:
            if op == 'add':
                e = np.linalg.norm(p - prim.centre, axis=1) - prim.radius
                near = e < max(k, 0.02) + 0.01
                if near.any():
                    e[near] = prim(p[near])
                d = smin(d, e, k)
            else:
                e = prim(p)
                d = -smin(-d, e if op == 'cut' else -e, k)
        return d


class Cloth(Shell):
    """Cloth and straps on the trunk: held by chest, waist and hips by height, the skirt pushed about by each thigh."""

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W, ix, y = np.zeros((len(p), len(bones))), bones.index, p[:, 1]
        chest, hips, leg = smooth(0.95, 1.08, y), smooth(0.97, 0.86, y), smooth(0.80, 0.60, y) * 0.80
        left = smooth(-0.07, 0.07, p[:, 0])
        W[:, ix('chest')], W[:, ix('spine')] = chest, (1 - chest) * (1 - hips)
        low = (1 - chest) * hips
        W[:, ix('hips')], W[:, ix('thigh_L')], W[:, ix('thigh_R')] = low * (1 - leg), low * leg * left, low * leg * (1 - left)
        return c, W


class Cape(Shell):
    """The cape's fall, on two chains of three."""

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W, ix, y = np.zeros((len(p), len(bones))), bones.index, p[:, 1]
        fall, a, b = smooth(1.20, 1.09, y), smooth(1.03, 0.89, y), smooth(0.84, 0.70, y)
        W[:, ix('chest')] = 1 - fall
        left = smooth(-0.11, 0.11, p[:, 0])
        for s, side in (('_L', left), ('_R', 1 - left)):
            for i, w in enumerate((1 - a, a * (1 - b), a * b)):
                W[:, ix(f'cape{i}{s}')] = fall * side * w
        return c, W


def stone(name, c, R, r, bone, tris=40):
    """An ember, cut to six sides: unlit, so each facet is painted by the way it faces."""
    g = Gem(name, r * 0.2, tris, 'glow')
    g.add(ell(c, (r, r * 0.8, r), R), EMBER, bone, 0)
    for i in range(6):
        a = np.radians(i * 60 + 15)
        g.cut(plane(c + R @ V(0.78 * r * np.cos(a), 0.62 * r, 0.78 * r * np.sin(a)), R @ V(-np.cos(a), -0.9, -np.sin(a))), 0)
    return g


class Gem(Shell):
    def attributes(self, p, bones):
        _, W = super().attributes(p, bones)
        n, _ = self.normal(p)
        f = np.clip(n @ V(-0.35, 0.75, 0.55), 0, 1)[:, None]
        low, mid, hot = srgb('#E2560F'), srgb(EMBER), srgb(EMBER2)
        return np.where(f < 0.6, low + (mid - low) * f / 0.6, mid + (hot - mid) * (f - 0.6) / 0.4), W


def lock(sh, pts, radii, colour, bones='head', k=0.010, n=8, flat=None):
    """A lock of hair, its stretches hung on successive joints: bones = ((how far along, joint), ...)."""
    P = bezier(pts, n)
    w = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(radii)), radii)
    bones = ((1.0, bones),) if isinstance(bones, str) else bones
    for i in range(n):
        sh.add(cone(P[i], P[i + 1], w[i], w[i + 1], flat), colour, next(b for u, b in bones if (i + 0.5) / n <= u), k)


# --- The body every hero has ---------------------------------------------------------------------------------------------
def palm_frame(r, side):
    """(wrist, along the fingers, along the shaft toward the thumb, into the palm) of a hand at rest."""
    w, e = r.at('hand' + side), r.at('fore' + side)
    d = (w - e) / np.linalg.norm(w - e)
    ax = V(0, 0, 1) - d * d[2]
    ax /= np.linalg.norm(ax)
    inn = np.cross(ax, d)
    return w, d, ax, inn * (1 if inn[0] * w[0] < 0 else -1)


def hero_rig():
    r = folk_rig(hips=0.80, chest=1.08, neck=1.27, head=1.34, shoulder=0.180, elbow=(0.312, 1.020), wrist=(0.412, 0.815), hip=0.088, knee=0.445, lean=0.0)
    r.grips = {}
    for s in ('_L', '_R'):
        w, d, ax, inn = palm_frame(r, s)
        shaft = ax + d * TILT * (1 if s == '_R' else 0.2)
        shaft /= np.linalg.norm(shaft)
        edge = d - shaft * (d @ shaft)
        edge /= np.linalg.norm(edge)
        at = w + d * 0.070 * S + inn * (GRIP_R + 0.013 * S)
        r.joint('grip' + s, 'hand' + s, at)
        r.grips[s] = (at, shaft, edge)
    w, d, _, inn = palm_frame(r, '_L')
    r.joint('fing0', 'hand_L', w + d * 0.076 * S)
    r.joint('fing1', 'fing0', w + d * 0.076 * S + (d * 0.80 + inn * 0.60) * 0.044 * S)
    r.chain('tail', 'head', [(0, 1.615, -0.165), (0, 1.480, -0.235), (0, 1.330, -0.255)], spring=(0.26, 0.22, 6))
    r.chain('lock', 'head', [(0.118, 1.440, 0.075), (0.128, 1.300, 0.120)], spring=(0.26, 0.22, 6), sym=True)
    r.joint('cape', 'chest', (0, 1.215, -0.100))     # the clips lift this one; the springs do the rest
    r.chain('cape', 'cape', [(0.115, 1.170, -0.125), (0.135, 0.965, -0.150), (0.150, 0.775, -0.170)], spring=(0.22, 0.22, 6), sym=True)
    r.chain('scarf', 'chest', [(0.050, 1.225, 0.125), (0.065, 1.130, 0.155)], spring=(0.30, 0.24, 6))
    return r


def hands(r, sk):
    """Fingerless gloves: the right closed for good round a shaft, the left with fingers that open and shut."""
    g = Shell('gloves', 0.0066, 600, soft=0.016, edge=0.003, ao=0.8)
    f = Shell('fingers', 0.0056, 490, soft=0.010, edge=0.003, ao=0.8)
    for s in ('_L', '_R'):
        w, d, ax, inn = palm_frame(r, s)
        b = 'hand' + s
        g.add(cone(w - d * 0.028, w + d * 0.01, 0.031, 0.036), LEATHER, {'fore' + s: 0.5, b: 0.5}, 0.012)
        g.add(cone(w - d * 0.01 * S, w + d * 0.050 * S - inn * 0.004 * S, 0.035 * S, 0.0475 * S, flat=(inn, 0.70)), LEATHER, b, 0.016)
    G, shaft, _ = r.grips['_R']
    w, d, ax, inn = palm_frame(r, '_R')
    dd = np.cross(inn, shaft) * np.sign(np.cross(inn, shaft) @ d)
    fr = 0.0158 * S
    for o, q in ((0.0385, 0.98), (0.0125, 1.06), (-0.0135, 1.02), (-0.038, 0.90)):
        P = [G + shaft * o * S + (GRIP_R + fr * 0.8) * (np.cos(a) * dd + np.sin(a) * inn) for a in np.radians((-82, -35, 15, 70, 125, 170))]
        g.add(curve(P[:3], [fr * q * 1.28, fr * q * 1.26], 3), LEATHER, 'hand_R', 0.004)
        f.add(curve([P[1] * 0.35 + P[2] * 0.65, *P[2:]], [fr * q, fr * q, fr * q * 0.84], 6), sk, 'hand_R', 0.002)
    T = [w + d * 0.016 * S + shaft * 0.030 * S, G + shaft * 0.052 * S + (GRIP_R + 0.012 * S) * (-0.6 * dd + 0.6 * inn), G + shaft * 0.043 * S + (GRIP_R + 0.024 * S) * (0.1 * dd + inn), G + shaft * 0.016 * S + (GRIP_R + 0.031 * S) * (0.62 * dd + 0.78 * inn)]
    g.add(curve(T[:3], [0.024 * S, 0.0205 * S, 0.019 * S], 5), LEATHER, 'hand_R', 0.010)
    f.add(curve([T[1] * 0.3 + T[2] * 0.7, T[2] * 0.5 + T[3] * 0.5, T[3]], [0.0165 * S, 0.0165 * S, 0.0140 * S], 5), sk, 'hand_R', 0.002)
    w, d, ax, inn = palm_frame(r, '_L')
    for o, ln, q in ((0.0385, 0.90, 0.98), (0.0125, 1.0, 1.05), (-0.0135, 0.96, 1.02), (-0.038, 0.80, 0.90)):
        way = lambda a: d * np.cos(np.radians(a)) + inn * np.sin(np.radians(a))
        a = w + d * 0.074 * S + ax * o * S * 1.14
        m = a + way(36) * 0.045 * S * ln
        e = m + way(74) * 0.035 * S * ln
        z = e + way(96) * 0.026 * S * ln
        g.add(cone(a - d * 0.012, a + (m - a) * 0.58, fr * q * 1.24, fr * q * 1.18), LEATHER, {'hand_L': 0.35, 'fing0': 0.65}, 0.004)
        f.add(cone(a + (m - a) * 0.40, m, fr * q * 0.98, fr * q * 0.98), sk, 'fing0', 0.002)
        f.add(cone(m, e, fr * q * 0.98, fr * q * 0.92), sk, 'fing1', 0.002)
        f.add(cone(e, z, fr * q * 0.92, fr * q * 0.80), sk, 'fing1', 0.002)
    a = w + d * 0.020 * S + ax * 0.034 * S
    m = a + (d * 0.60 + ax * 0.60 + inn * 0.35) * 0.044 * S
    z = m + (d * 0.90 + ax * 0.10 + inn * 0.45) * 0.036 * S
    g.add(cone(a, a + (m - a) * 1.05, 0.0225 * S, 0.0195 * S), LEATHER, 'hand_L', 0.010)
    f.add(cone(m - (m - a) * 0.3, m, 0.0165 * S, 0.0168 * S), sk, 'hand_L', 0)
    f.add(cone(m, z, 0.0168 * S, 0.0140 * S), sk, 'hand_L', 0.002)
    return [g, f]


def arms_shells(r, C):
    """Sleeves rolled to the forearm and the ember-gold bracers."""
    out = []
    sl = Shell('sleeves', 0.0095, 330, soft=0.035, edge=0.005)
    ro = Shell('rolls', 0.0070, 230, soft=0.03, edge=0.003)
    br = Shell('bracers', 0.0062, 380, soft=0.02, edge=0.0025, light=1.2)
    a, e, w = r.at('arm_L'), r.at('fore_L'), r.at('hand_L')
    d, u = (w - e) / np.linalg.norm(w - e), (e - a) / np.linalg.norm(e - a)
    sl.add(cone(a + V(-0.030, 0.004, 0), a + u * 0.10, 0.066, 0.064), C['cloth'], 'arm_L', 0.03, sym=True)
    sl.add(cone(a + u * 0.10, e, 0.062, 0.055), C['cloth'], 'arm_L', 0.03, sym=True)
    sl.add(cone(e, e + d * 0.075, 0.055, 0.056), C['cloth'], 'fore_L', 0.03, sym=True)
    wr = lambda p: 0.0035 * noise(p, 0.035, 4)
    ro.add(shift(torus(e + d * 0.070, 0.050, 0.0175, axis=d + V(0.10, 0, 0.12)), wr), C['light'], 'fore_L', 0.004, sym=True)
    ro.add(shift(torus(e + d * 0.096, 0.046, 0.0160, axis=d - V(0.06, 0, 0.10)), wr), C['cloth'], 'fore_L', 0.004, sym=True)
    b0, b1 = e + d * 0.108, w - d * 0.012
    br.add(cone(b0, b1, 0.0500, 0.0405), GOLD, 'fore_L', 0, sym=True)
    for q, rr, t in ((b0 + d * 0.012, 0.0480, 0.0085), (b1 - d * 0.004, 0.0400, 0.0085)):
        br.add(torus(q, rr, t, axis=d), RIM, 'fore_L', 0.002, sym=True)
    _, _, _, inn = palm_frame(r, '_L')
    seat = b0 + (b1 - b0) * 0.70 - inn * 0.0430
    br.add(ell(seat, (0.022, 0.010, 0.026), frame(np.cross(-inn, d), -inn)), RIM, 'fore_L', 0.004, sym=True)
    out += [sl, ro, br]
    for s, sg in (('_L', 1), ('_R', -1)):
        M = V(sg, 1, 1)
        out.append(stone('spark' + s, (seat - inn * 0.008) * M, frame(np.cross(-inn * M, d * M), -inn * M), 0.0155, 'fore' + s))
    return out


def trunk(r, C):
    """Tunic, belt, strap, satchel, pauldron, scarf and cape. Returns (shells, tunic)."""
    tu = Cloth('tunic', 0.0100, 610, edge=0.004)
    tu.add(cone((0, 1.165, -0.002), (0, 0.93, 0.002), 0.158, 0.112, flat=((0, 0, 1), 0.80)), C['cloth'], 'chest', 0.05)
    tu.add(ell((0.066, 1.140, 0.052), (0.078, 0.070, 0.062)), C['cloth'], 'chest', 0.05, sym=True)
    tu.add(cone((0.03, 1.248, -0.012), (0.165, 1.216, -0.002), 0.052, 0.066), C['cloth'], 'chest', 0.05, sym=True)
    tu.add(cone((0, 0.90, 0.002), (0, 0.60, 0.006), 0.122, 0.212, flat=((0, 0, 1), 0.82)), C['cloth'], 'hips', 0.035)
    folds = lambda p: 0.011 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 9 + 0.7) * smooth(0.86, 0.62, p[:, 1])
    SKIRT = len(tu.ops) - 1
    tu.ops[-1] = (*tu.ops[-1][:1], shift(tu.ops[-1][1], folds), *tu.ops[-1][2:])
    tu.cut(cone((0, 0.70, 0.006), (0, 0.44, 0.006), 0.130, 0.222, flat=((0, 0, 1), 0.82)), 0.008, C['deep'])
    # The hem: long behind and at the left, cut up to a split over the right thigh.
    hem = lambda p: p[:, 1] - 0.578 - 0.035 * smooth(0.05, -0.18, p[:, 0]) - 0.020 * smooth(-0.02, 0.14, p[:, 2]) - 0.17 * np.clip(1 - np.abs(p[:, 0] + 0.062) / 0.050, 0, 1) * (p[:, 2] > 0)
    tu.keep(Prim(lambda p: -hem(p) * 0.6, (0, 0.6, 0), 5), 0.006)
    band = Cloth('hem', 0.0080, 260, edge=0.003)
    form = Shell('form')
    form.ops = [o for o in tu.ops if o[0] == 'add']
    skirt = Shell('skirt')
    skirt.ops = [tu.ops[SKIRT]]
    band.add(skin(skirt, 0.0075, 0.016, lambda p: (np.abs(hem(p) - 0.012) - 0.0150) * 0.6, (0, 0.66, 0), 0.30, 0.006), C['trim'], 'hips', 0)
    be = Cloth('belt', 0.0072, 330, edge=0.003)
    be.add(skin(tu, 0.013, 0.010, lambda p: np.abs(p[:, 1] - 0.885 + 0.05 * p[:, 0]) - 0.0235, (0, 0.885, 0), 0.22, 0.012), STRAP, 'hips', 0)
    # The strap runs from the right shoulder down to the bag at the left hip, before and behind.
    way = [(-0.145, 1.36, 0), (-0.098, 1.23, 0), (0.030, 1.03, 0), (0.150, 0.86, 0), (0.200, 0.74, 0)]
    for side in (1, -1):
        be.add(both(skin(form, 0.013, 0.008, lambda p, side=side: p[:, 1] - (1.40 if side > 0 else 1.17), (0, 1.05, 0), 0.4, 0.004), strap(way, 0.0190, side)), STRAP, 'chest', 0)
    be.add(ell((-0.150, 0.838, 0.080), (0.040, 0.050, 0.034), rot(0, -52, 0)), LEATHER, 'hips', 0.004)              # a coin purse
    be.add(ell((-0.152, 0.868, 0.083), (0.043, 0.022, 0.038), rot(0, -52, 0)), LEATHER2, 'hips', 0.004)
    bag = Cloth('satchel', 0.0085, 230, edge=0.003)
    c, R = V(0.222, 0.765, 0.030), rot(0, 6, 9)
    bag.add(box(c, (0.040, 0.078, 0.092), 0.026, R), LEATHER, 'hips', 0)
    bag.add(box(c + R @ V(0.012, 0.030, 0), (0.040, 0.056, 0.098), 0.022, R), CUFF, 'hips', 0.002)
    bag.add(cone(c + R @ V(0.045, 0.045, 0.0), c + R @ V(0.052, -0.038, 0.0), 0.012), LEATHER2, 'hips', 0.002)
    metal = Cloth('buckles', 0.0058, 160, edge=0.002, light=1.2)
    q = front(tu, 0.022, 0.884, 0.013)
    metal.add(torus(q, 0.026, 0.0085, axis=(0.06, 0.05, 1)), RIM, 'hips', 0)
    metal.add(ball(c + R @ V(0.058, -0.030, 0.0), 0.0125), RIM, 'hips', 0)
    metal.add(torus(front(form, 0.006, 1.066, 0.014), 0.0205, 0.0065, axis=(0, 0.15, 1)), GOLD, 'chest', 0)

    # One pauldron, on the arm that leads: a forged cap over two flaring lames.
    pa = Shell('pauldron', 0.0070, 390, edge=0.0025, light=1.2)
    hold = 'arm_L'                                  # it is centred on the shoulder joint, so it turns with the arm whole
    u = (r.at('fore_L') - r.at('arm_L')) / np.linalg.norm(r.at('fore_L') - r.at('arm_L'))
    o, tip = V(0.186, 1.226, -0.002), frame(np.cross(-u, V(0, 0, 1)), -u)
    for s0, s1, r0, r1, c in ((0.062, 0.112, 0.076, 0.089, '#D0822E'), (0.020, 0.070, 0.086, 0.099, GOLD)):
        pa.add(both(cone(o + u * (s0 - 0.03), o + u * (s1 + 0.03), r0 - 0.006, r1 + 0.008), both(plane(o + u * s1, u), plane(o + u * s0, -u))), c, hold, 0)
        pa.add(torus(o + u * s1, r1 - 0.001, 0.0075, axis=u), RIM, hold, 0.002)
    pa.add(both(ell(o, (0.099, 0.090, 0.103), tip), plane(o + u * 0.028, u)), GOLD, hold, 0)
    pa.add(torus(o + u * 0.028, 0.0965, 0.0085, axis=u), RIM, hold, 0.002)
    top = o + tip @ V(0.0, 0.088, 0.016)
    pa.add(ell(top, (0.030, 0.014, 0.030), tip), RIM, hold, 0.004)
    gem = stone('shoulder ember', top + tip @ V(0, 0.011, 0), tip, 0.0210, hold)

    sc = Shell('scarf', 0.0088, 320, soft=0.03, edge=0.005)
    neck = {'chest': 0.75, 'neck': 0.25}
    rough = lambda p: 0.006 * noise(p * V(1, 2.2, 1), 0.06, 5)
    sc.add(shift(torus((0, 1.268, 0.004), 0.094, 0.034, axis=(0.05, 1, 0.30)), rough), C['scarf'], neck, 0.008)
    sc.add(shift(torus((0.004, 1.300, 0.004), 0.080, 0.028, axis=(-0.10, 1, 0.22)), rough), C['scarf2'], neck, 0.004)
    sc.add(ell((0.052, 1.232, 0.124), (0.030, 0.028, 0.024)), C['scarf2'], 'chest', 0.008)
    lock(sc, [(0.052, 1.225, 0.128), (0.066, 1.135, 0.152), (0.074, 1.020, 0.150)], (0.020, 0.036, 0.040), C['scarf'], ((0.25, 'chest'), (0.6, 'scarf0'), (1.0, 'scarf1')), 0.008, 6, ((0.15, 0, 1), 0.42))
    sc.cut(box((0.076, 0.985, 0.15), (0.08, 0.020, 0.08), 0.002, rot(0, 0, 22)), 0.003)
    return [tu, band, be, bag, metal, pa, gem, sc, *cape(C)], tu


def cape(C):
    """A short cape, longer at the left, hung from under the scarf."""
    th = lambda p: np.arctan2(p[:, 0], -p[:, 2])
    folds = lambda p: (0.026 * np.cos(th(p) * 6 + 0.5) + 0.008 * np.cos(th(p) * 11)) * smooth(1.16, 0.70, p[:, 1])
    drape = shift(cone((0, 1.235, -0.004), (0, 0.55, -0.055), 0.180, 0.268, flat=((0, 0, 1), 0.74)), folds)
    sheet = hollow(Prim(drape.f, (0, 0.90, -0.03), 0.48), 0.022)
    hem = lambda p: p[:, 1] - 0.640 - 0.10 * smooth(0.20, -0.20, p[:, 0]) - 0.014 * np.cos(th(p) * 6 + 0.5)

    def keep(p):
        x, y, z = p.T
        yoke = y - 1.262 + 0.30 * np.maximum(np.abs(x) - 0.06, 0)
        return np.maximum(np.maximum(-hem(p), yoke), z + 0.028 + 0.10 * (1.2 - y)) * 0.75
    ca = Cape('cape', 0.0098, 460, edge=0.006)
    ca.add(Prim(lambda p: -smin(-sheet(p), -keep(p), 0.012), sheet.centre, sheet.radius), C['cape'], 'chest', 0)
    ca.paint(Prim(lambda p: drape(p) + 0.014, (0, 1, 0), 2), C['deep'], 0.004, 1.0)
    ca.paint(Prim(lambda p: folds(p) + 0.006, (0, 0, 0), 1), C['deep'], 0.022, 0.55)
    tr = Cape('cape trim', 0.0080, 150, edge=0.003)
    solid = Shell('drape')
    solid.add(drape, C['trim'], 'chest', 0)
    tr.add(skin(solid, 0.0055, 0.010, lambda p: np.maximum(np.abs(hem(p) - 0.030) - 0.0120, p[:, 2] + 0.055 + 0.10 * (1.2 - p[:, 1])), (0, 0.70, -0.10), 0.34, 0.005), C['trim'], 'chest', 0)
    return [ca, tr]


def legs_shells(r):
    leg = Shell('trousers', 0.0105, 320, soft=0.045, ao=0.7)
    leg.add(ell((0, 0.795, 0.0), (0.138, 0.090, 0.112)), TROUSER, 'hips', 0.03)
    leg.add(cone((0.085, 0.76, 0), (0.100, 0.445, 0.012), 0.086, 0.064), TROUSER, 'thigh_L', 0.03, sym=True)
    leg.add(cone((0.100, 0.445, 0.012), (0.106, 0.32, 0.0), 0.064, 0.066), TROUSER, 'shin_L', 0.02, sym=True)
    bo = Shell('boots', 0.0088, 560, soft=0.020, edge=0.0035)
    bo.add(cone((0.105, 0.335, 0.004), (0.108, 0.12, -0.012), 0.074, 0.054), BOOT, 'shin_L', 0.02, sym=True)
    bo.add(shift(torus((0.105, 0.345, 0.004), 0.062, 0.0245, axis=(0.04, 1, 0.10)), lambda p: 0.003 * noise(p, 0.03, 2)), CUFF, 'shin_L', 0.005, sym=True)
    bo.add(torus((0.108, 0.150, -0.008), 0.056, 0.0125, axis=(0, 1, -0.35)), LEATHER2, 'shin_L', 0.004, sym=True)
    bo.add(cone((0.108, 0.066, -0.045), (0.116, 0.058, 0.090), 0.056, 0.056), BOOT, 'foot_L', 0.03, sym=True)
    bo.add(ell((0.120, 0.064, 0.118), (0.058, 0.052, 0.058)), LEATHER, 'foot_L', 0.014, sym=True)
    bo.keep(plane((0, 0.003, 0), (0, -1, 0)), 0.006)
    bo.paint(box((0, 0.0, 0.04), (0.4, 0.022, 0.4), 0.004), SOLE, 0.005)
    return [leg, bo]


# --- Heads -------------------------------------------------------------------------------------------------------------
def head(r, F):
    """The face: F gives skin, blush, lip, iris, lash, brow, and the build: jaw, wide, nose, eye. Returns (shells, head)."""
    j, w, n = F.get('jaw', 1), F.get('wide', 1), F.get('nose', 1)
    sk, sk2 = F['skin'], F['skin2']
    h = Shell('head', 0.0078, 720, soft=0.028, ao=0.55)
    h.add(ell((0, 1.565, -0.010), (0.153 * w, 0.152, 0.158)), sk, 'head', 0.05)
    h.add(ell((0, 1.460, 0.038), (0.114 * w * j, 0.098, 0.106)), sk, 'head', 0.07)
    h.add(ell((0, 1.383, 0.092), (0.040 * j, 0.032, 0.036)), sk, 'head', 0.05)
    h.add(ell((0.076 * w, 1.462, 0.090), (0.046, 0.042, 0.042)), sk, 'head', 0.04, sym=True)
    h.add(cone((0, 1.518, 0.146), (0, 1.482, 0.166 + 0.006 * n), 0.011 * n, 0.0170 * n), sk, 'head', 0.022)
    h.add(ell((0.014 * n, 1.476, 0.156), V(0.012, 0.010, 0.012) * n), sk, 'head', 0.012, sym=True)
    h.add(ell((0.153 * w, 1.500, -0.018), (0.017, 0.038, 0.029), rot(0, 22, -12)), sk, 'head', 0.012, sym=True)
    h.cut(ell((0.072, 1.516, 0.158), (0.038, 0.044, 0.026)), 0.030, sym=True)
    h.add(cone((0, 1.23, -0.010), (0, 1.40, -0.004), 0.058, 0.056), sk, 'neck', 0.03)
    h.paint(ell((0.092, 1.458, 0.125), (0.036, 0.024, 0.05)), F['blush'], 0.035, 0.6, sym=True)
    h.paint(ell((0, 1.476, 0.186), (0.022, 0.016, 0.024)), F['blush'], 0.02, 0.4)
    h.paint(ell((0.158 * w, 1.500, -0.012), (0.012, 0.022, 0.016)), sk2, 0.012, 0.8, sym=True)
    if 'stubble' in F:
        h.paint(Prim(lambda p: np.maximum(p[:, 1] - 1.412 - 0.75 * np.maximum(np.abs(p[:, 0]) - 0.030, 0), 0.02 - p[:, 2]), (0, 1.4, 0), 1), F['stubble'], 0.020, 0.55)
    m = Shell('mouth', 0.0042, 50, 'face', ao=0, light=0)
    m.add(skin(h, 0.0025, 0.007, crescent(0.006, 1.430, F.get('smile', 0.040), 0.000, 0.022, F.get('smirk', 0.10), 0.008), (0, 1.42, 0.13), 0.08), F['lip'], 'head', 0)
    es = eyes(r, h, 0.0525, 1.505, 0.0275, 0.0375 * F.get('eye', 1), F['iris'], F['lash'], sk, wing=F.get('wing', 0.6))
    for s, t in zip(es, (100, 80, 32, 64, 50)):
        s.tris = t
    b = Shell('brows', 0.0045, 84, 'face', soft=0.006, ao=0.3)
    t = F.get('thick', 1)
    b.add(hug(h, [(0.028, 1.568, 0.16), (0.068, 1.588, 0.15), (0.116, 1.574, 0.12)], [0.0080 * t, 0.0105 * t, 0.003], 0.004, 6), F['brow'], 'head', 0)
    b.add(hug(h, [(-0.028, 1.562, 0.16), (-0.070, 1.578, 0.15), (-0.118, 1.562, 0.12)], [0.0080 * t, 0.0105 * t, 0.003], 0.004, 6), F['brow'], 'head', 0)
    return [h, m, *es, b], h


def matter(face, *hair):
    """What a hero's paint is made of."""
    return {**MATTER, **{c: 'hair' for c in hair}, **{face[k]: 'skin' for k in ('skin', 'skin2', 'blush', 'lip', 'stubble') if k in face},
            face['brow']: 'hair', '*': 'smooth'}


def make_hero(palette, look):
    """palette: what of CLOTHES is this one's own. look: name, face (see head) and hair(rig, head, palette)."""
    r = hero_rig()
    palette = dict(CLOTHES, **palette)
    face, h = head(r, look['face'])
    body, _ = trunk(r, palette)
    shells = [*face, *look['hair'](r, h, palette), *body, *arms_shells(r, palette), *hands(r, look['face']['skin']), *legs_shells(r)]
    return Character(look['name'], r, shells, [], scale=EYE_M / 1.505, lift=0,
                     extras={'fists': {s[1]: {'shaft': fist[1].round(4).tolist(), 'edge': fist[2].round(4).tolist()} for s, fist in r.grips.items()}})
