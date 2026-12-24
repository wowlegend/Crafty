"""The Husk (mob type zombie): a farmhand the fields kept. What was a man has dried like maize left standing: skin of ribbed
parchment shrunk onto the bone, peeling into leaves at the neck, wrists and crown, corn silk for hair, kernels for teeth, straw where
there was flesh. He still wears his work shirt, his trousers, a rope and one boot."""
import numpy as np
from scipy.spatial import cKDTree

from _folk import *  # noqa: F403
from _people import Human, Leaves, Made, Worn, given, hold, reshape
from _wear import Straps, gauss
from build import Character
from drape import Cloth, drape
from hair import Hair
from human import Skin
from matter import ridge, smooth
from rig import bake
from sdf import Prim, V, bezier, box, ell, noise, plane, rot, shift

SKIN, DEEP, PIT, SHIRT, TROUSER, BOOT, SOLE, ROPE, ROPE2 = '#E0C896', '#A07E4C', '#3A2A1C', '#93463A', '#44506F', '#5E4433', '#2C211B', '#CBAE76', '#6E5230'
SILK, SILK2, SILK3 = '#6E3520', '#D9B06A', '#A35A30'
LEAF, LEAF2, LEAF3, GREEN, STRAW, TOOTH, TOOTH2, GUM, EYE = '#EEDBA2', '#D2B472', '#A07E48', '#C3BE78', '#E2C67E', '#EBD08A', '#C98F48', '#3E261E', '#DDFFB4'
WALK_MPS, WALK_S, SCALE = 0.92, 1.16, 1.15
LEAVES = (((0, LEAF3), (0.3, LEAF2), (0.75, LEAF), (1, LEAF2)), ((0, LEAF2), (0.4, LEAF), (0.85, LEAF), (1, LEAF3)), ((0, LEAF3), (0.35, GREEN), (0.8, LEAF), (1, LEAF3)),
          ((0, LEAF3), (0.6, LEAF2), (1, LEAF3)))


FACE = {'cheek/*-cheek-volume-decr': 1.2, 'cheek/*-cheek-bones-incr': 0.6, 'cheek/*-cheek-inner-decr': 1.0, 'eyes/*-eye-push1-in': 1.0, 'eyes/*-eye-push2-in': 1.0, 'eyes/*-eye-height2-incr': 1.0, 'eyes/*-eye-height1-incr': 0.9, 'eyes/*-eye-height3-incr': 0.9,
        'nose/nose-hump-incr': 0.7, 'nose/nose-scale-horiz-decr': 0.7, 'forehead/forehead-temple-decr': 1.0, 'head/head-fat-decr': 1.0, 'head/head-age-incr': 0.8,
        'expression/units/caucasian/mouth-open': 0.55, 'expression/units/caucasian/mouth-depression': 0.6, 'expression/units/caucasian/mouth-upward-retraction': 0.5, 'mouth/mouth-scale-horiz-incr': 0.6,
        'mouth/mouth-lowerlip-volume-decr': 1.0, 'mouth/mouth-upperlip-volume-decr': 1.0}
FRAME = {'neck/neck-scale-horiz-decr': 0.8, 'neck/neck-scale-depth-decr': 0.6, 'hands/*-hand-fingers-length-incr': 0.8, 'hands/*-hand-scale-incr': 0.4, 'arms/*-lowerarm-scale-vert-incr': 0.6}


def body(face=True):
    """face=False: the same man as his clothes know him, so a new expression does not send for the tailor."""
    m = Human({'gender': 1, 'age': 0.80, 'muscle': 0.30, 'weight': 0.0, 'proportions': 0.35}, FRAME | (FACE if face else {}), fingers=15 if face else 0, tall=1.76)
    return reshape(m, lambda p: skull(p, m.eyes['_L'][1], mouth(m))) if face else m


def mouth(m):
    """The middle of the open mouth, at the lips."""
    up, low = (m.given(f'helper-{k}-teeth')[0] for k in ('upper', 'lower'))
    return V(0, (up[:, 1].min() + low[np.abs(low[:, 0]) < 0.012][:, 1].max()) / 2, up[:, 2].max() + 0.004)


def skull(p, e, mo):
    """The flesh has gone from under the skin: eyes far back in their sockets, cheeks and temples fallen in, lips drawn off the teeth."""
    q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    x, y, z = q.T
    at = lambda c, w: np.exp(-(((q - V(c)) / V(w)) ** 2).sum(1))  # noqa: E731
    front = smooth(0.05, 0.09, z)
    socket = front * np.exp(-((x - e[0]) / 0.021) ** 2 - ((y - e[1] - 0.002) / 0.0175) ** 2)
    cheek, temple, bone = at((0.052, mo[1] + 0.020, 0.075), (0.022, 0.024, 0.036)), at((0.072, e[1] + 0.028, 0.055), (0.02, 0.028, 0.03)), at((0.056, e[1] - 0.027, 0.105), (0.018, 0.009, 0.03))
    dx = -0.0130 * cheek - 0.0065 * temple + 0.0035 * bone
    dy = 0.0065 * at(mo + V(0, 0.010, 0), (0.026, 0.008, 0.02)) - 0.0050 * at(mo - V(0, 0.013, 0.010), (0.026, 0.008, 0.02))
    dz = -0.0155 * socket - 0.0080 * cheek + 0.0030 * bone + 0.0030 * at((e[0] - 0.004, e[1] + 0.026, 0.145), (0.022, 0.007, 0.02)) - 0.0060 * at((0, mo[1] + 0.034, 0.168), (0.012, 0.010, 0.016))
    return p + np.stack([dx * np.sign(p[:, 0]), dy, dz], 1)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


class Rope(Worn):
    """Rope along any lines: smooth tubes for a mesh, and three strands laid round each other for the texture to be read from."""

    def __init__(self, man, name, r=0.0085, lay=0.040, **k):
        super().__init__(man, name, 0.003, 1, **k)
        self.r, self.turn, self.runs = r, lay, []

    def along(self, pts, bone):
        pts = np.asarray(pts, float)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        at = np.linspace(0, s[-1], int(s[-1] / 0.0016))
        P = np.stack([np.interp(at, s, pts[:, i]) for i in range(3)], 1)
        T = unit(np.gradient(P, axis=0))
        X = unit(np.cross(T, [0.13, 0.2, 0.97] if abs(T[:, 2]).mean() < 0.8 else [0, 1, 0]))
        run = (P, T, X, np.cross(T, X), at, cKDTree(P))
        self.runs.append(run)

        def strands(p):
            d, i = run[5].query(p)
            o = p - P[i]
            phi = np.arctan2((o * run[3][i]).sum(1), (o * X[i]).sum(1)) - (at[i] + (o * T[i]).sum(1)) / self.turn * 2 * np.pi
            return d, np.abs(np.cos(1.5 * phi))
        c, far = (P.min(0) + P.max(0)) / 2, np.linalg.norm(np.ptp(P, 0)) / 2 + self.r

        def form(p):
            d, h = strands(p)
            return (d - self.r * (0.66 + 0.34 * h ** 0.6)) * 0.7
        self.add(Prim(form, c, far), ROPE, bone, 0)
        self.paint(Prim(lambda p: np.where(strands(p)[0] < 1.3 * self.r, strands(p)[1] - 0.30, 1.0) * 0.01, c, far), ROPE2, 0.006, 0.85)

    def lay(self, p):
        d = np.stack([r[5].query(p)[0] for r in self.runs]).argmin(0)
        out = np.zeros_like(p)
        for j, (P, T, *_, tree) in enumerate(self.runs):
            on = d == j
            if on.any():
                i = tree.query(p[on])[1]
                out[on] = unit(T[i] + 1.1 * np.cross(T[i], unit(p[on] - P[i])))
        return out

    def cloth(self, seg=6, every=0.016):
        v, n, t = [], [], []
        for P, T, X, Y, at, _ in self.runs:
            i = np.linspace(0, len(P) - 1, max(4, int(at[-1] / every))).astype(int)
            a = np.arange(seg) * 2 * np.pi / seg
            ring = X[i][:, None] * np.cos(a)[None, :, None] + Y[i][:, None] * np.sin(a)[None, :, None]
            fat = np.ones(len(i))
            fat[[0, -1]] = 0.55
            base, k, j = sum(map(len, v)), np.arange(seg), np.arange(len(i) - 1)[:, None] * seg
            v.append((P[i][:, None] + ring * self.r * 0.92 * fat[:, None, None]).reshape(-1, 3)), n.append(ring.reshape(-1, 3))
            q = np.stack([j + k, j + (k + 1) % seg, j + seg + (k + 1) % seg, j + seg + k], 2).reshape(-1, 4) + base
            end = (len(i) - 1) * seg + base
            t += [q[:, [0, 1, 2]], q[:, [0, 2, 3]], np.stack([[base, base + b_ + 1, base + b_] for b_ in range(1, seg - 1)]), np.stack([[end, end + b_, end + b_ + 1] for b_ in range(1, seg - 1)])]
        v, n, t = np.vstack(v), np.vstack(n), np.vstack(t)
        side = (np.cross(v[t[0, 1]] - v[t[0, 0]], v[t[0, 2]] - v[t[0, 0]]) * n[t[0, 0]]).sum()
        return v, n, t if side > 0 else t[:, ::-1]


def make():
    m, dummy = body(), body(False)
    r = m.rig()
    A, e, mo = m.at, m.eyes['_L'][1], mouth(m)
    neck, waist, top = A['neck'][1], A['spine'][1], m.v[:, 1].max()
    r.chain('hair', 'head', [(0.0, top - 0.10, -0.07), (0.0, top - 0.24, -0.11)], spring=(0.25, 0.25, 4))
    for sd in ('_L', '_R'):
        a, b = A['hand' + sd], A['fing0' + sd]
        inn = np.cross(unit(b - a), unit(A['thumb' + sd] - a))
        q = a + (b - a) * 0.78
        out = m.cloud.near(np.array([q + inn * 0.05, q - inn * 0.05]))[1]
        palm = out[0] if abs(out[0][0]) and out[0][0] * a[0] < out[1][0] * a[0] else out[1]
        r.joint('grip' + sd, 'hand' + sd, q + palm * 0.030)
    sh = []

    # --- What he wears ------------------------------------------------------------------------------------------------
    belt = waist - 0.045
    knee = A['shin_R'] + V(0.004, 0.012, 0.055)
    RIPS = ((V(-0.055, neck - 0.215, -0.13), V(0.018, 0.095, 0.08), 0.35), (V(-0.085, belt + 0.125, 0.13), V(0.030, 0.045, 0.07), -0.5), (V(0.10, neck - 0.33, -0.11), V(0.012, 0.055, 0.07), -0.3))

    def rip(p, grow=0.0):
        """Below 0 where the shirt has gone: long tears down its back, a hole at the ribs."""
        d = np.full(len(p), 9.0)
        for c, half, lean in RIPS:
            q = p - c
            q = np.stack([q[:, 0] + lean * q[:, 1], q[:, 1], q[:, 2]], 1) / (half + grow)
            d = np.minimum(d, np.linalg.norm(q, axis=1) - 1 + 0.35 * noise(p, 0.022, 17) * (grow == 0))
        return d
    hole = lambda p, k_=1.0: np.linalg.norm((p - knee) / (V(0.038, 0.036, 0.06) * k_), axis=1) - 1 + 0.3 * noise(p, 0.02, 18) * (k_ == 1)  # noqa: E731
    legs = drape(dummy, lambda p: (p[:, 1] < belt + 0.03) & (m.down(p) < 0) & (m.down(p, 'leg') < 1.60 + 0.10 * noise(p * [1, 0.3, 1], 0.035, 3)) & (hole(p) > 0), ease=0.022,
                 tight=lambda p: 0.32 * np.exp(-((p[:, 1] - belt) / 0.02) ** 2) - 0.09 * np.clip((0.8 - p[:, 1]) / 0.3, 0, 1), frames=46, neat=1, key='husk')
    side = lambda p: np.where(p[:, 0] > 0, 1.52, 0.86)  # noqa: E731  one sleeve is torn off above the elbow
    shirt = drape(dummy, lambda p: (p[:, 1] > A['hips'][1] - 0.075 + 0.05 * noise(p * [1, 0.2, 1], 0.05, 5)) & (m.down(p) < side(p) + 0.09 * noise(p, 0.03, 7))
                  & (np.hypot(p[:, 0], (p[:, 2] - 0.01) * 1.1) > 0.074 - 0.5 * np.maximum(0, neck - 0.05 - p[:, 1])) & (p[:, 1] < neck + 0.02)
                  & ~((np.abs(p[:, 0] - 0.012) < 0.20 * np.maximum(0, p[:, 1] - neck + 0.20)) & (p[:, 2] > 0.02)) & (rip(p) > 0),
                  ease=0.028, tight=lambda p: 0.2 * np.exp(-((p[:, 1] - belt - 0.02) / 0.018) ** 2) - 0.07, frames=46, neat=1, wear=[legs], key='husk')
    seam = lambda p, x, w=0.004: np.exp(-(x / w) ** 2)  # noqa: E731

    def stitched(p, hem):
        return 0.0016 * smooth(0.016, 0.008, hem) - 0.0012 * seam(p, hem - 0.016, 0.0022)

    s = Cloth(m, 'shirt', shirt, SHIRT, relief=stitched, tris=3000, ao=0.9)
    dirt = lambda a, k, sd: (lambda p: a * noise(p, k, sd))  # noqa: E731
    s.paint(shift(ell((0.0, belt - 0.10, 0), (0.30, 0.075, 0.30)), dirt(0.05, 0.05, 5)), '#5A3A2C', 0.07, 0.75)
    s.paint(shift(ell((0.05, neck - 0.10, 0), (0.24, 0.09, 0.20)), dirt(0.05, 0.05, 9)), '#B0705C', 0.09, 0.6)     # the sun has had its shoulders
    sh.append(s)
    t = Cloth(m, 'trousers', legs, TROUSER, relief=stitched, tris=2300)
    t.paint(shift(ell((0, 0.10, 0), (0.6, 0.34, 0.4)), dirt(0.10, 0.07, 6)), '#5B5346', 0.12, 0.75)
    for sg in (1, -1):
        kn = A['shin_L'] * [sg, 1, 1]
        t.paint(shift(ell(kn + V(0, 0.02, 0.07), (0.055, 0.075, 0.06)), dirt(0.02, 0.03, 8)), '#7A84A0', 0.03, 0.7)
    sh.append(t)
    # A rope for a belt: twice round, tied in front.
    tight = Straps(m, 'line', [legs, shirt])
    line, _ = tight.round((0, belt + 0.012, 0), (0.05, 1, 0.06), 0.012, 0.004, ROPE, n=72)
    b = Rope(m, 'rope', follow=30, ao=0.8)
    c = line.mean(0)
    a_ = (np.arctan2(line[:, 0], line[:, 2] - c[2]) - np.arctan2(-0.05, 0.13)) % (2 * np.pi)
    line = line[np.argsort(a_)]
    out = unit((line - c) * [1, 0, 1])
    turn = np.linspace(-0.5, 0.5, len(line))[:, None] * [0, 1, 0] * 0.019
    line = line + out * 0.003
    b.along(np.vstack([line + turn + V(0, 0.009, 0), line + turn - V(0, 0.010, 0)]), 'skin')
    kn = m.v[(np.abs(m.v[:, 0] + 0.05) < 0.01) & (np.abs(m.v[:, 1] - belt) < 0.02)]
    kn = line[(line[:, 2] - 3 * np.abs(line[:, 0] + 0.05)).argmax()] + V(0, 0, 0.007)
    for pts in ([V(-0.012, 0.010, 0.002), V(0.004, 0.016, 0.010), V(0.013, 0, 0.012), V(0.002, -0.015, 0.012), V(-0.013, -0.004, 0.012), V(-0.004, 0.012, 0.014), V(0.010, 0.006, 0.008)],
                [V(0.0, 0, 0.008), V(-0.016, -0.045, 0.014), V(-0.026, -0.11, 0.004), V(-0.024, -0.18, 0.004)], [V(0.0, 0, 0.008), V(0.018, -0.035, 0.014), V(0.026, -0.08, 0.004), V(0.020, -0.125, 0.006)]):
        b.along(kn + bezier(pts, 40), 'hips')
    sh.append(b)

    # --- The man himself: dry skin over bone --------------------------------------------------------------------------
    def pucker(p, d):
        """Skin that has shrunk on what is under it: long creases that run the way d says (how much p is squeezed on each axis)."""
        return -0.0020 * ridge(p * d, 0.030, 3) * smooth(-0.3, 0.3, noise(p, 0.09, 4)) + 0.0010 * noise(p * d, 0.013, 5)

    def cords(p):
        """The two cords of the neck, the hollow between them, and the ribs under the open shirt."""
        a, z = V(0.060, e[1] - 0.055, -0.012), V(0.012, neck - 0.085, 0.052)
        q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
        u = np.clip((q - a) @ (z - a) / ((z - a) @ (z - a)), 0, 1)
        d = np.linalg.norm(q - a - u[:, None] * (z - a), axis=1)
        on = smooth(0.02, 0.2, u) * smooth(1.02, 0.9, u)
        rib = np.sin((p[:, 1] - 0.35 * q[:, 0]) * 2 * np.pi / 0.030) * smooth(neck - 0.085, neck - 0.12, p[:, 1]) * smooth(0.0, 0.02, q[:, 0])
        return on * (0.0055 * gauss(d, 0.0085) - 0.0035 * gauss(d - 0.019, 0.009)) + 0.0022 * rib

    def dried(p):
        y = p[:, 1]
        face = smooth(neck + 0.02, neck + 0.07, y)
        # Where the shirt covers him the skin is sunk, or a far copy of few triangles would show it through the cloth.
        bare = np.minimum(rip(p, 0.012) * 0.05, np.where(p[:, 2] > 0.0, np.abs(p[:, 0] - 0.012) - 0.20 * np.maximum(0, y - neck + 0.21), 9))
        hid = smooth(0.004, 0.030, bare) * smooth(neck - 0.045, neck - 0.080, y)
        return pucker(p, [1, 0.32, 1]) * (1 - 0.35 * face) + cords(p) - 0.018 * hid

    def sinew(sd):
        el, wr = A['fore' + sd], A['hand' + sd]
        ax = unit(wr - el)

        def f(p):
            q = p - 0.72 * ((p - el) @ ax)[:, None] * ax
            fore = smooth(0.0, 0.05, (p - el) @ ax) * smooth(0.02, -0.03, (p - wr) @ ax)
            return pucker(q, [1, 1, 1]) - 0.0045 * fore * smooth(-0.1, 0.5, noise(q, 0.026, 33)) - 0.0012
        return f

    front = lambda p: (p[:, 1] > neck - 0.27) & (np.abs(p[:, 0]) < 0.11) & (p[:, 2] > 0.03)  # noqa: E731
    h = Skin(m, 'head', lambda p: (m.down(p) < 0) & ((p[:, 1] > neck - 0.09) | front(p) | (rip(p, 0.065) < 0)), SKIN, relief=dried, tris=5400, edge=0.004)

    def drawn(p):
        """The grain of the face: down from the crown, round the eyes, in to the mouth."""
        q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
        d = q - e
        near = np.exp(-(np.linalg.norm(d, axis=1) / 0.028) ** 2)[:, None]
        to = unit(mo - q) * np.exp(-(np.linalg.norm(q - mo, axis=1) / 0.05) ** 2)[:, None]
        f = V(0, -1, 0.0) * (1 - near) + near * np.stack([d[:, 1], -d[:, 0], 0 * d[:, 0]], 1) * 45 + 0.8 * to
        return f * np.stack([np.sign(p[:, 0]), np.ones(len(p)), np.ones(len(p))], 1)
    h.lay = drawn
    h.paint(shift(ell(e + V(0.001, 0.001, 0.006), (0.027, 0.020, 0.026)), dirt(0.004, 0.012, 2)), DEEP, 0.022, 0.9, sym=True)
    h.paint(ell(e + V(0, 0.001, 0.004), (0.019, 0.0135, 0.022)), PIT, 0.012, 0.95, sym=True)
    h.paint(shift(ell((0.054, mo[1] + 0.010, 0.055), (0.017, 0.030, 0.032)), dirt(0.006, 0.014, 6)), DEEP, 0.024, 0.75, sym=True)
    h.paint(ell(mo + V(0, -0.012, -0.012), (0.030, 0.022, 0.024)), PIT, 0.012, 0.85)
    h.paint(shift(ell((0, mo[1] + 0.052, mo[2] + 0.005), (0.012, 0.007, 0.014)), dirt(0.002, 0.01, 3)), DEEP, 0.010, 0.8)
    h.paint(shift(ell((0, top - 0.02, -0.03), (0.10, 0.05, 0.11)), dirt(0.03, 0.03, 12)), DEEP, 0.05, 0.6)
    h.paint(shift(ell((0, neck - 0.01, 0.03), (0.09, 0.045, 0.09)), dirt(0.03, 0.02, 13)), DEEP, 0.04, 0.7)
    for c, half, _ in RIPS:
        h.paint(shift(ell(c, half + 0.03), dirt(0.02, 0.03, 19)), DEEP, 0.04, 0.8)
    h.paint(ell((0, neck - 0.23, 0.10), (0.10, 0.10, 0.10)), PIT, 0.08, 0.8)
    sh.append(h)
    # His teeth are kernels, and some have dropped.
    cob = Worn(m, 'teeth', 0.0016, 700, ao=0.7, edge=0.0012)
    pick = np.random.default_rng(5)
    for jaw, bone, gone, sg in (('upper', 'head', (8,), -1), ('lower', 'jaw', (3,), 1)):
        v = m.given(f'helper-{jaw}-teeth')[0]
        v = v[(v[:, 2] > 0.09)]
        a = np.arctan2(v[:, 0], v[:, 2] - 0.085)
        for i, w in enumerate(np.linspace(-0.92, 0.92, 11)):
            near = v[np.argsort(np.abs(a - w))[:7]]
            c, n = near.mean(0), V(np.sin(w), 0, np.cos(w))
            if i in gone:
                continue
            tall = pick.uniform(0.0066, 0.0078)
            cob.add(box(c - n * (0.0005 + 0.003 * abs(w)) + V(0, sg * (tall - 0.0055), 0), (0.0034, tall, 0.0030), 0.0024, rot(0, np.degrees(w), pick.normal(0, 4)), pinch=-0.18 * sg), TOOTH if pick.random() < 0.7 else TOOTH2, bone, 0)
    sh += [cob, given(m, 'tongue', ['helper-tongue'], GUM, 'jaw', ao=1.0, tris=120)]
    eyes = Worn(m, 'eyes', 0.0022, 240, kind='glow')
    for sd in ('_L', '_R'):
        eyes.add(ell(m.eyes[sd][1] + V(0, 0, -0.003), (0.0134, 0.0134, 0.0122)), EYE, 'head', 0)
    sh.append(eyes)
    for sd, sg, start in (('_L', 1, 1.25), ('_R', -1, 0.55)):
        a = Skin(m, 'arm' + sd, lambda p, g=sg, u=start: (p[:, 0] * g > 0) & (m.down(p) > u), SKIN, relief=sinew(sd), tris=1700)
        ax = unit(A['hand' + sd] - A['fore' + sd])
        a.lay = lambda p, ax=ax: np.tile(ax, (len(p), 1))
        for f, w in (('fing1', 0.055), ('thumb', 0.030)):  # the fingers have gone the colour of old stalks
            a.paint(shift(ell(A[f + sd] + unit(A['fing1' + sd] - A['hand' + sd]) * 0.030, (w, w, w)), dirt(0.02, 0.02, 14)), LEAF3, 0.05, 0.8)
        a.paint(shift(ell(A['hand' + sd], (0.05, 0.05, 0.05)), dirt(0.025, 0.02, 24)), DEEP, 0.04, 0.6)
        a.paint(shift(ell(A['fore' + sd], (0.05, 0.05, 0.05)), dirt(0.02, 0.02, 25)), DEEP, 0.04, 0.7)
        sh.append(a)
    # One bare foot, one boot.
    f = Skin(m, 'bare foot', lambda p: (p[:, 0] < 0) & ((p[:, 1] < A['foot_R'][1] + 0.27) & (m.down(p, 'leg') > 1) | (hole(p, 1.9) < 0)), SKIN, relief=lambda p: pucker(p, [1, 0.32, 1]) - 0.001 - 0.014 * smooth(0.1, 0.8, hole(p, 1.2)) * (p[:, 1] > knee[1] - 0.12), tris=1100)
    f.paint(shift(ell(knee, (0.06, 0.06, 0.05)), dirt(0.02, 0.02, 16)), DEEP, 0.03, 0.8)
    f.paint(shift(ell(A['toe_R'] + V(0, -0.01, 0.04), (0.08, 0.04, 0.08)), dirt(0.02, 0.02, 15)), LEAF3, 0.05, 0.9)
    sh.append(f)
    ank = A['foot_L']
    boot = Worn(m, 'boot', 0.0045, 1300, follow=4)
    form = m.plain(10)
    shaft = lambda p: 0.011 + 0.014 * smooth(ank[1] + 0.04, ank[1] + 0.22, p[:, 1]) + 0.003 * noise(p * [1, 2.2, 1], 0.035, 21) * smooth(0.25, 0.10, p[:, 1])  # noqa: E731
    boot.add(Prim(lambda p: form(p) - shaft(p), ank, 0.45), BOOT, 'skin', 0)
    boot.keep(plane((0.02, 0, 0), (-1, 0, 0)), 0.002)
    boot.keep(plane((0, ank[1] + 0.21, 0), (0.12, 1, 0.1)), 0.004)
    boot.cut(Prim(lambda p: form(p) - 0.006 - 0.5 * np.maximum(0, ank[1] + 0.19 - p[:, 1]) * -1, ank + V(0, 0.2, 0), 0.10), 0.002, '#3A2A20')
    boot.add(Prim(lambda p: np.maximum(form(p * [1, 0, 1] + V(0, 0.022, 0)) - 0.017, np.abs(p[:, 1] - 0.006) - 0.011), (ank[0], 0, 0.05), 0.25), SOLE, 'skin', 0.003)
    boot.within((0.01, -0.03, -0.17), (0.34, ank[1] + 0.25, 0.30))
    boot.keep(plane((0, -0.004, 0), (0, -1, 0)), 0.003)
    sh.append(boot)

    # --- The maize in him ---------------------------------------------------------------------------------------------
    rng = np.random.default_rng(11)
    lv = Leaves(m, 'leaves', tris=4200, ao=0.45)
    bent = lambda lo, hi: rng.uniform(lo, hi)  # noqa: E731
    hue = lambda: LEAVES[rng.choice(4, p=(0.4, 0.3, 0.15, 0.15))]  # noqa: E731
    # The ruff: his own skin, peeled down off the neck in layers as a cob is.
    for ringy, n, ln, w, bend, dy in ((neck - 0.005, 12, 0.150, 0.050, 0.60, -0.20), (neck + 0.028, 11, 0.125, 0.042, 0.75, 0.10), (neck + 0.055, 8, 0.090, 0.034, 0.60, 0.45)):
        for i in range(n):
            if bent(0, 1) < 0.12:
                continue
            a = (i + bent(-0.45, 0.45)) * 2 * np.pi / n + ringy * 40
            ahead = np.exp(-(((a + np.pi) % (2 * np.pi) - np.pi) / 0.6) ** 2)  # short under the chin: a ruff, not a beard
            q, nn = lv.root((0.07 * np.sin(a), ringy + bent(-0.012, 0.012), A['neck'][2] + 0.07 * np.cos(a)))
            d = nn * bent(0.5, 1.0) + V(0, dy + bent(-0.25, 0.2), 0) + V(bent(-0.35, 0.35), 0, bent(-0.3, 0.3))
            lv.blade(q - nn * 0.006, d, V(0, 1, 0) + nn * 0.2, ln * bent(0.55, 1.2) * (1 - 0.5 * ahead), w * bent(0.55, 1.15) * (1 - 0.25 * ahead), hue(), bend * bent(0.5, 1.5), 0.28, 6, twist=bent(-0.9, 0.9))
    # The forearms are half unwrapped, the points toward the elbow standing off.
    for sd, sg in (('_L', 1), ('_R', -1)):
        el, wr = A['fore' + sd], A['hand' + sd]
        ax = unit(wr - el)
        u = unit(np.cross(ax, V(0, 0, 1)))
        w_ = np.cross(ax, u)
        for i in range(10 if sg < 0 else 7):
            a, tt = i * 2.4, (bent(0.82, 0.99) if sg > 0 else bent(0.35, 0.98))
            q, nn = lv.root(el + (wr - el) * tt + (u * np.cos(a) + w_ * np.sin(a)) * 0.035)
            lv.blade(q - nn * 0.004, -ax + nn * bent(0.15, 0.5), nn, bent(0.07, 0.13) * (0.6 if sg > 0 else 1), bent(0.022, 0.036), hue(), -bent(0.2, 0.8), 0.3, 5, twist=bent(-0.6, 0.6))
    # The crown: leaves laid back from the brow, each row over the next, as on a cob half peeled.
    heart = V(0, e[1] + 0.020, -0.012)
    back = lambda p: V(0, -0.10, -0.22)  # noqa: E731
    for lift, n, wide, off, ln in ((-66, 6, 45, 0.006, 0.12), (-18, 8, 75, 0.008, 0.13), (22, 11, 100, 0.010, 0.14), (50, 11, 98, 0.013, 0.14), (70, 10, 80, 0.016, 0.12)):
        # lift: degrees from straight up toward the brow; the front rows lie on top
        for i in range(n):
            a = np.radians((i / (n - 1) - 0.5) * 2 * wide + bent(-7, 7))
            z = np.radians(abs(lift) + bent(-8, 6))
            q, nn = lv.root(heart + 0.12 * V(np.sin(a) * np.sin(max(z, 0.7)), np.cos(z), np.sin(z) * np.cos(a) * np.sign(lift)))
            d = V(q[0] * bent(1, 5), bent(-0.1, 0.25), -1)
            lv.lie(q - nn * 0.003, d, ln * bent(0.7, 1.25), bent(0.034, 0.050), hue(), off=off + bent(-0.001, 0.002), tip=bent(0.002, 0.020) + 0.022 * (rng.random() < 0.15), nu=5, twist=bent(-0.35, 0.35), bone='head', steer=back, rise=0.3)
    for sg in (1, -1):  # strips that have come away at the temple, the cheek and the jaw
        for y, z, ln, w in ((e[1] - 0.005, 0.045, 0.085, 0.020), (e[1] - 0.045, 0.040, 0.070, 0.017), (mo[1] - 0.030, 0.045, 0.065, 0.020)):
            q, nn = lv.root((sg * 0.09, y + bent(-0.008, 0.008), z + bent(-0.01, 0.01)))
            low = y < mo[1]
            lv.lie(q, V(0, bent(-0.5, -0.1), -1), ln * bent(0.7, 1.2), w, hue(), off=0.001, tip=bent(0.014, 0.034), late=1.8, nu=5, twist=bent(-0.5, 0.5), bone='jaw' if low else 'head')
    sh.append(lv)
    st = Made('straw', tris=900, ao=0.7)

    def tuft(at, d, n, ln, spread, bone):
        for _ in range(n):
            e = V(d) / np.linalg.norm(d) + rng.normal(0, spread, 3)
            p0 = V(at) + rng.normal(0, 0.010, 3)
            p2 = p0 + e / np.linalg.norm(e) * ln * bent(0.6, 1.2)
            st.sweep([p0, (p0 + p2) / 2 + rng.normal(0, 0.012, 3), p2], [0.0021, 0.0019, 0.0010], STRAW if rng.random() < 0.7 else LEAF2, bone, seg=3, n=3)
    for sd, tt in (('_L', 1.5), ('_R', 0.9)):
        el, wr, so = A['fore' + sd], A['hand' + sd], A['arm' + sd]
        at, ax = (el + (wr - el) * (tt - 1), wr - el) if tt > 1 else (so + (el - so) * tt, el - so)
        q, nn = lv.root(at + V(0, 0, 0.04))
        q2, n2 = lv.root(at + V(0, -0.04, -0.02))
        tuft(q, ax / np.linalg.norm(ax) + nn * 0.3, 14, 0.085, 0.22, ('fore' if tt > 1 else 'arm') + sd)
        tuft(q2, ax / np.linalg.norm(ax) + n2 * 0.3, 12, 0.08, 0.22, ('fore' if tt > 1 else 'arm') + sd)
    q, nn = lv.root((0.012, neck - 0.175, 0.2))
    tuft(q + V(0, 0, 0.004), V(0.0, -0.75, 0.6), 22, 0.085, 0.24, 'chest')
    q, nn = lv.root((0.11, A['hips'][1] - 0.01, 0.12))
    tuft(q + nn * 0.02, V(0.1, -1, 0.1), 14, 0.10, 0.16, 'hips')
    q, nn = lv.root(RIPS[1][0])
    tuft(q + nn * 0.004, V(-0.2, -0.7, 0.8), 14, 0.075, 0.26, 'spine2')
    q, nn = lv.root(knee)
    tuft(q + nn * 0.004, V(0, -0.8, 0.7), 9, 0.055, 0.25, {'thigh_R': 0.5, 'shin_R': 0.5})
    sh.append(st)

    # --- Corn silk ----------------------------------------------------------------------------------------------------
    def scalp(p):
        """Under the leaves: a band round the back of the head from ear to ear, and here and there between them."""
        y, z = p[:, 1] - e[1], p[:, 2]
        ear = (np.abs(p[:, 0]) > 0.055) & (y < 0.014) & (z > -0.018)
        band = (y > -0.050) & (y < 0.045 - 0.4 * np.maximum(0, z)) & (z < 0.028)
        return ((band | ((y >= 0.03) & (z < 0.05) & (noise(p, 0.016, 73) > 0.62))) & ~ear & (m.down(p) < 0)).astype(float)

    def falls(p, t, root):
        """Limp: down past the ears, and a little ahead, for he goes with his head hung. What grows between the leaves runs back first."""
        o = root - heart
        w = smooth(0.05, 0.40, t)[:, None] * 0.999 + 0.001
        w = np.where((o[:, 1] > 0.03)[:, None], w, np.minimum(1, 0.7 + w))
        return np.stack([o[:, 0] * 6, 0.1 - 0 * t, -1 + 0 * t], 1) * (1 - w) + np.stack([o[:, 0] * 5.5 * (1 - 0.8 * t), -1 + 0 * t, 0.10 - 0.55 * (1 - t) ** 2], 1) * w

    def follows(p, t, names):
        """Loose from the skull a third of the way down, then on the two springs behind the head."""
        W = np.zeros((len(p), len(names)))
        a, b_ = smooth(0.25, 0.6, t), smooth(0.6, 1.0, t)
        W[:, names.index('head')], W[:, names.index('hair0')], W[:, names.index('hair1')] = 1 - a, a * (1 - b_), a * b_
        return W
    long = lambda q: 0.27 + 0.10 * noise(q, 0.04, 71)  # noqa: E731
    sh.append(Hair('silk', m, scalp, 165, long, falls, (SILK, SILK2, SILK3), width=0.011, steps=8, lift=0.20, stiff=0.7, weight=0.4, off=0.0045, layers=4, bones=follows, seed=4, wave=0.004))
    wisp = lambda p: ((np.abs(np.abs(p[:, 0]) - 0.044) < 0.020) & (p[:, 2] > 0.02) & (np.abs(p[:, 1] - e[1] - 0.103) < 0.008)).astype(float)  # noqa: E731
    fall = lambda p, t, root: np.stack([np.sign(root[:, 0]) * (0.16 - 0.3 * t), 0.15 - 2.2 * t, 1.0 - 1.4 * t], 1)  # noqa: E731
    sh.append(Hair('wisps', m, wisp, 10, lambda q: 0.21 + 0.06 * noise(q, 0.02, 72), fall, (SILK3, SILK2, SILK2), width=0.0065, steps=8, lift=0.15, stiff=0.6, weight=0.4, off=0.007, layers=2, seed=8, wave=0.006))

    # --- How it moves -------------------------------------------------------------------------------------------------
    def slump(amt=1.0):
        p = Pose(r)
        p.rot('spine', 9 * amt, 0, 2).rot('spine2', 9 * amt, 0, 2).rot('chest', 10 * amt, 0, 3).rot('neck', 8 * amt).rot('head', -12 * amt, 0, -10)
        p.rot('jaw', 5).rot('clav_L', 0, 0, 7).rot('clav_R', 0, 0, 2)
        return p

    def curl(p, a=1.0):
        for sd, sg in (('_L', 1), ('_R', -1)):
            p.rot('fing0' + sd, 8 * a, 0, -sg * 8 * a).rot('fing1' + sd, 8 * a, 0, -sg * 10 * a)
        return p

    HANG_L, HANG_R = V(0.22, -0.88, 0.22), V(0.16, -0.90, 0.16)

    def hang(p, l=(0, 0, 0), rr=(0, 0, 0)):
        return hold(r, p, V(HANG_L) + V(l), V(HANG_R) + V(rr))

    def legs_(p, spread=0.0, out=10):
        return stand(r, p, spread, out)

    def idle(t):
        p, b = curl(slump()), wave(t, 2)
        p.move('hips', x=0.02 * wave(t, 1), y=-0.035 + 0.004 * b).rot('hips', 0, 3 * wave(t, 1), 2)
        p.rot('chest', -1.8 * b).rot('head', 2.5 * wave(t, 2, -0.1), 9 * wave(t, 1, 0.1), 4 * wave(t, 1, 0.3)).rot('jaw', 3 * wave(t, 2, 0.1))
        hang(p, (0.02 * wave(t, 1), 0.01 * b, 0.03 * wave(t, 1, 0.2)), (0.02 * wave(t, 1), 0.01 * b, -0.03 * wave(t, 1, 0.1)))
        return legs_(p)

    def walk(t):
        p = curl(slump(), 0.6)
        gait(r, p, t, stride_for(WALK_MPS / SCALE, WALK_S), lift=0.07, bob=0.018, sway=0.04, roll=5, twist=9, limp=1.0, toe_out=10, width=-0.05)
        p.move('hips', y=-0.035)
        p.rot('chest', 3 * wave(t, 2, 0.1), 0, 5 * wave(t, 1, 0.1)).rot('head', 4 * wave(t, 2, 0.3), 5 * wave(t, 1), -5 * wave(t, 1, 0.2)).rot('jaw', 5 * abs(wave(t, 1)))
        return hold(r, p, (V(0.10 + 0.04 * wave(t, 1), -0.42 + 0.05 * wave(t, 2, 0.2), 0.78 + 0.05 * wave(t, 1, 0.1)), (-20 + 8 * wave(t, 1, 0.4), 0, 0)),
                    (V(0.06, -0.62 + 0.05 * wave(t, 2, 0.35), 0.62 - 0.05 * wave(t, 1, 0.1)), (-24 + 8 * wave(t, 1, 0.1), 0, 0)))

    UP_L, UP_R, DOWN_L, DOWN_R, ROUND = V(0.26, 0.66, 0.22), V(0.34, 0.52, 0.10), V(-0.20, -0.02, 0.92), V(-0.12, -0.14, 0.88), V(0.30, 0.0, 0.62)

    def windup(t):
        e = keys(t, (0, 0), (0.7, 1), (1, 1.08))
        p = curl(slump(1 - 1.5 * e), 1 + e)
        p.move('hips', y=-0.035 - 0.05 * e, z=-0.09 * e).rot('hips', -6 * e, -16 * e)
        p.rot('chest', -10 * e, -14 * e).rot('head', 6 * e, 22 * e, 6 * e).rot('jaw', 16 * e)
        k, bow = 0.014 * np.sin(t * 60) * max(0, e - 0.6), np.sin(np.pi * min(1, max(0, e)))
        hold(r, p, (HANG_L * (1 - e) + (UP_L + V(0, k, 0)) * e + ROUND * bow, (-40 * e, 0, 0)), (HANG_R * (1 - e) + (UP_R - V(0, k, 0)) * e + ROUND * bow, (-50 * e, 0, 0)), pole=(1, 0.1, -0.5))
        return legs_(p, 0.02, 14)

    def strike(t):
        e = keys(t, (0, 0), (0.28, 1, ease_in), (0.45, 1.05), (1, 0.0))
        w = keys(t, (0, 1), (0.28, 0, ease_in), (1, 0))
        p = curl(slump(1 - 1.5 * w), 1 + w)
        p.move('hips', y=-0.085 - 0.03 * e, z=-0.09 * w + 0.16 * e).rot('hips', -6 * w + 14 * e, -16 * w + 14 * e)
        p.rot('spine', 8 * e).rot('chest', -10 * w + 8 * e, -14 * w + 12 * e).rot('head', 6 * w - 18 * e, 22 * w, 0).rot('jaw', 16 * w + 18 * e)
        hold(r, p, (UP_L * w + (DOWN_L * e + HANG_L * (1 - e)) * (1 - w) + ROUND * (0.5 * np.sin(np.pi * w) + 0.3 * np.sin(np.pi * min(1, e)) * (t > 0.45)), (-40 * w + 30 * e, 0, 0)), (UP_R * w + (DOWN_R * e + HANG_R * (1 - e)) * (1 - w) + ROUND * (0.5 * np.sin(np.pi * w) + 0.3 * np.sin(np.pi * min(1, e)) * (t > 0.45)), (-50 * w + 30 * e, 0, 0)), pole=(1, 0.1, -0.5))
        return legs_(p, 0.02, 14)

    def hit(t):
        e = keys(t, (0, 0), (0.18, 1, ease_out), (0.4, 0.7), (1, 0, ease))
        p = curl(slump(1 - 1.6 * e))
        p.move('hips', y=-0.035 - 0.05 * e, z=-0.10 * e).rot('hips', -10 * e, 12 * e).rot('chest', -14 * e, 20 * e, -6 * e).rot('head', -26 * e, 24 * e, 12 * e).rot('jaw', 20 * e)
        hang(p, V(0.26, 0.55, 0.16) * e, V(0.22, 0.42, 0.40) * e)
        return legs_(p)

    def death(t):
        # Struck upright, a beat on its heels, then it goes at the knees and folds onto its face.
        up = keys(t, (0, 0), (0.12, 1, ease_out), (0.34, 1), (0.55, 0))
        kn = keys(t, (0.22, 0), (0.52, 1, ease_in), (1, 1))
        fl = keys(t, (0.46, 0), (0.80, 1, ease_in), (0.88, 0.95), (1, 1))
        p = curl(slump((1 - 1.4 * up) * (1 - fl)))
        p.rot('root', 90 * fl).move('root', y=0.11 * fl, z=0.18 * kn - 0.30 * fl)
        p.move('hips', y=-0.035 - 0.40 * kn * (1 - fl), z=-0.06 * up)
        p.rot('hips', -8 * up + 6 * kn * (1 - fl), 10 * up).rot('chest', -12 * up + 8 * kn * (1 - fl), 8 * up).rot('head', -20 * up + 14 * kn * (1 - fl) - 12 * fl, 62 * fl, 10 * up).rot('jaw', 18 * up + 6 * fl)
        for s_, sg in (('_L', 1), ('_R', -1)):
            p.rot('thigh' + s_, -52 * kn * (1 - fl) - 7 * fl, 0, sg * 4 * fl).rot('shin' + s_, 100 * kn * (1 - fl * 0.97)).rot('foot' + s_, 62 * fl)
        hang(p, V(0.22, 0.50, 0.10) * up + V(0.34, 1.42, -0.06) * fl, V(0.18, 0.38, 0.30) * up + V(0.26, 0.16, -0.02) * fl)
        return p

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.55, strike),
             bake(r, 'hit', 0.42, hit), bake(r, 'death', 1.1, death)]
    return Character('mob-husk', r, sh, clips, scale=SCALE, lift=-0.6, extras={'walkMps': WALK_MPS})


# What each colour is made of (matter.py).
FAR_KEEPS = ('leaves',)  # small parts his outline is made of
FAR_TRIS = 1700
MATTER = {SKIN: 'husk', DEEP: 'husk', PIT: 'husk', GREEN: 'husk', LEAF: 'husk', LEAF2: 'husk', LEAF3: 'husk', STRAW: 'smooth', SHIRT: 'cloth', TROUSER: 'cloth', '#5A3A2C': 'cloth', '#B0705C': 'cloth', '#5B5346': 'cloth',
          '#7A84A0': 'cloth', BOOT: 'leather', SOLE: 'leather', '#3A2A20': 'leather', ROPE: 'hair', ROPE2: 'hair', TOOTH: 'skin', TOOTH2: 'skin', GUM: 'flesh', '*': 'husk'}
