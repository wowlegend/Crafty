"""A person's skeleton, bone by bone, on the joints of a real body (human.py): every bone its own size, hung where it hangs in life."""
import numpy as np

from _made import V
from human import Worn
from matter import smooth
from sdf import Prim, ball, bezier, box, cone, ell, noise, rot, shift, without  # noqa: F401


def unit(a):
    return V(a) / max(np.linalg.norm(a), 1e-9)


def curved(s, pts, radii, colour, bone, blend=0.003, n=10, flat=None):
    """One bone along a curve: pts its bends, radii from end to end."""
    P = bezier([V(p) for p in pts], n)
    r = np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(radii)), radii)
    for i in range(len(P) - 1):
        b = bone(P[i]) if callable(bone) else bone
        s.add(cone(P[i], P[i + 1], r[i], r[i + 1], **({'flat': flat} if flat else {})), colour, b, blend)


def shaft(s, a, b, r, bone, colour, old, ends=(1.6, 1.7), across=(1, 0, 0), bow=(0, 0, 0)):
    """A long bone: slim and a little bowed in the middle, two knuckles at each end."""
    a, b = V(a), V(b)
    m, x = (a + b) / 2 + V(bow), unit(np.cross(np.cross(b - a, across), b - a))
    curved(s, [a, a * 0.7 + m * 0.3, m, m * 0.3 + b * 0.7, b], [r * 1.35, r * 0.95, r * 0.82, r * 0.98, r * 1.4], colour, bone, 0.004)
    for p, e in ((a, ends[0]), (b, ends[1])):
        for sg in (1, -1):
            s.add(ell(p + x * sg * r * e * 0.62, (r * e * 0.92, r * e, r * e * 0.98)), old, bone, 0.006)


class Skeleton:
    def __init__(self, man, rig, bone='#E9DDBE', old='#BFA57A', pit='#2A1C16', tooth='#EFE3C2'):
        self.m, self.r, self.A = man, rig, man.at
        self.c = (bone, old, pit, tooth)
        # A bare jaw swings from under the ear, not from the chin its flesh moved by.
        self.eye = man.eyes['_L'][1]
        self.hinge = V(0, self.eye[1] - 0.030, 0.020)
        rig.pos[rig.i('jaw')] = self.hinge

    def skull(self, tris=2600, gone=(2,), lost=(1, 6)):
        """The skull and the jaw it dropped. gone, lost: teeth that are missing above and below."""
        B, O, P, T = self.c
        E = self.eye
        o = lambda x, y, z: V(x, E[1] + y, E[2] + z - 0.117)  # noqa: E731  measured from between the eyes
        s = Worn(self.m, 'skull', 0.0034, tris, edge=0.0015, ao=1.0, follow=8)
        s.add(ell(o(0, 0.036, 0.018), (0.072, 0.074, 0.092)), B, 'head', 0)
        s.add(ell(o(0, 0.052, 0.060), (0.058, 0.050, 0.048)), B, 'head', 0.03)
        s.add(ell(o(0.040, 0.030, -0.012), (0.034, 0.052, 0.062)), B, 'head', 0.03, sym=True)
        s.add(ell(o(0, -0.010, -0.038), (0.050, 0.034, 0.040)), O, 'head', 0.03)
        s.add(ell(o(0, -0.052, 0.085), (0.033, 0.034, 0.030)), B, 'head', 0.022)
        s.add(cone(o(0.007, 0.019, 0.112), o(0.049, 0.021, 0.090), 0.0085, 0.0085), B, 'head', 0.010, sym=True)
        s.add(cone(o(0.050, 0.021, 0.088), o(0.053, -0.018, 0.082), 0.0075, 0.0080), B, 'head', 0.007, sym=True)
        s.add(cone(o(0.024, -0.029, 0.103), o(0.053, -0.020, 0.080), 0.0095, 0.0095), B, 'head', 0.009, sym=True)
        s.add(cone(o(0.055, -0.018, 0.078), o(0.071, -0.014, 0.020), 0.0062, 0.0055), O, 'head', 0.006, sym=True)
        s.add(cone(o(0, 0.008, 0.113), o(0, -0.012, 0.122), 0.0085, 0.0060), B, 'head', 0.007)
        s.cut(ell(o(0.030, 0.000, 0.108), (0.0190, 0.0165, 0.030), rot(0, 14, -8)), 0.004, P, sym=True)
        s.cut(ell(o(0.0062, -0.030, 0.120), (0.0088, 0.0190, 0.034), rot(0, 0, 12)), 0.0025, P, sym=True)
        s.cut(ell(o(0.078, 0.008, 0.052), (0.013, 0.030, 0.030)), 0.012, O, sym=True)
        s.cut(ell(o(0.046, -0.058, 0.070), (0.014, 0.024, 0.030)), 0.010, O, sym=True)
        s.paint(ell(o(0.030, 0.0, 0.104), (0.0185, 0.0160, 0.030)), P, 0.004, sym=True)
        s.paint(shift(ell(o(0, -0.05, 0.05), (0.09, 0.05, 0.10)), lambda p: 0.03 * noise(p, 0.03, 3)), O, 0.03, 0.6)
        crack = bezier([o(0.020, 0.112, 0.060), o(0.036, 0.090, 0.082), o(0.026, 0.066, 0.098), o(0.044, 0.044, 0.096), o(0.040, 0.030, 0.100)], 26)
        for i in range(len(crack) - 1):
            s.cut(cone(crack[i], crack[i + 1], 0.0022), 0.001, P)
        # Teeth, each on its own root.
        for row, y, bone, miss, z0 in (('up', -0.0775, 'head', gone, 0.0), ('low', -0.0925, 'jaw', lost, -0.004)):
            sh = s if row == 'up' else None
            if sh is None:
                break
            for i in range(10):
                if i not in miss:
                    self._tooth(sh, i, o, y, z0, bone, 1)
        self.o = o
        j = Worn(self.m, 'jawbone', 0.0032, round(tris * 0.42), edge=0.0015, ao=1.0, follow=8)
        for a, b, r1, r2 in (((0.058, -0.022, 0.018), (0.054, -0.078, 0.022), 0.0072, 0.0098), ((0.054, -0.078, 0.022), (0.036, -0.103, 0.072), 0.0100, 0.0092), ((0.036, -0.103, 0.072), (0.012, -0.112, 0.102), 0.0094, 0.0112),
                             ((0.057, -0.030, 0.034), (0.052, -0.074, 0.040), 0.0050, 0.0080)):
            j.add(cone(o(*a), o(*b), r1, r2), B, 'jaw', 0.010, sym=True)
        j.add(cone(o(-0.012, -0.113, 0.101), o(0.012, -0.113, 0.101), 0.0118), B, 'jaw', 0.008)
        j.add(ball(o(0, -0.118, 0.106), 0.0085), B, 'jaw', 0.008)
        j.paint(shift(ell(o(0, -0.09, 0.03), (0.09, 0.03, 0.05)), lambda p: 0.02 * noise(p, 0.03, 5)), O, 0.03, 0.7)
        for i in range(10):
            if i not in lost:
                self._tooth(j, i, o, -0.0935, -0.004, 'jaw', -1)
        return [s, j]

    def _tooth(self, s, i, o, y, z0, bone, way):
        a = np.radians((i - 4.5) * 15.5)
        x, z = 0.0275 * np.sin(a) * 1.02, 0.078 + z0 + 0.0315 * np.cos(a)
        w = (0.0046, 0.0042, 0.0044, 0.0050, 0.0054)[int(abs(i - 4.5))]
        s.add(box(o(x, y - way * 0.0015 * (i % 2), z), (w * 0.82, 0.0082, 0.0040), 0.0022, rot(0, np.degrees(a), ((i * 7) % 5 - 2) * 2.4)), self.c[3], bone, 0.0010)

    def trunk(self, tris=5200, snapped=(7,)):
        """The backbone from the skull to the hips, twelve pairs of ribs, the breastbone, the shoulder blades and the pelvis."""
        B, O, P, _ = self.c
        A = self.A
        s = Worn(self.m, 'ribs', 0.0042, tris, edge=0.0015, ao=1.0, follow=10)
        neck, chest, waist, hips = A['neck'][1], A['chest'][1], A['spine'][1], A['hips'][1]
        top = self.o(0, -0.030, -0.030)
        back = [top, V(0, neck + 0.02, -0.020), V(0, neck - 0.07, -0.045), V(0, chest, -0.070), V(0, waist + 0.10, -0.055), V(0, waist, -0.026), V(0, hips + 0.02, -0.030), V(0, hips - 0.02, -0.048)]
        spine = bezier(back, 21)
        for i, q in enumerate(spine[1:]):
            t = unit(spine[min(i + 2, len(spine) - 1)] - spine[i])
            size = np.interp(i / 20, (0, 0.3, 1), (0.0125, 0.0155, 0.0205))
            b = 'neck' if q[1] > neck else 'chest' if q[1] > (A['chest'][1] + A['spine2'][1]) / 2 else 'spine2' if q[1] > (A['spine2'][1] + waist) / 2 else 'spine' if q[1] > (waist + hips) / 2 else 'hips'
            s.add(cone(q - t * size * 0.55, q + t * size * 0.55, size, size * 0.94), B, b, 0.0025)
            s.add(cone(q, q + V(0, -0.012, -size * 2.1), size * 0.42, size * 0.26), O, b, 0.004)
            s.add(cone(q, q + V(size * 1.75, 0.002, -size * 0.7), size * 0.36, size * 0.26), O, b, 0.004, sym=True)
        # Ribs: each leaves the backbone, falls away round the side and rises a little to the breastbone; the last two end in the air.
        high, low = neck - 0.045, chest - 0.125
        st = [V(0, neck - 0.075, 0.066), V(0, chest - 0.075, 0.102)]
        for i in range(11):
            u = i / 10
            y = high + (low - high) * u
            q = spine[np.abs(spine[:, 1] - y).argmin()]
            w = 0.066 + 0.070 * np.sin(np.pi * min(1, 0.16 + 0.62 * u)) ** 0.9
            deep = 0.052 + 0.052 * np.sin(np.pi * min(1, 0.10 + 0.62 * u))
            fall = 0.030 + 0.050 * u
            fr = np.clip(u * 1.32, 0, 1)
            front = st[0] * (1 - fr) + st[1] * fr
            path = [q + V(0.010, 0.004, -0.004), q + V(w * 0.62, 0.010, -0.018), V(w, y - fall * 0.50, 0.004), V(w * 0.88, y - fall, deep * 0.72), V(0.036, y - fall * 0.98, deep + 0.012), front + V(0.013, 0, 0)]
            if i > 8:
                path = path[:4 if i == 10 else 5]
            r = 0.0062 if i else 0.0070
            for sg in (1, -1):
                pts = [p * [sg, 1, 1] for p in path]
                if i in snapped and sg < 0:
                    pts = pts[:4]
                curved(s, pts, [r * 1.15, r, r * 0.95, r * 0.95, r * 0.8], B if (i + (sg > 0)) % 3 else O, 'chest' if y > A['spine2'][1] + 0.02 else {'spine2': 0.5, 'chest': 0.5}, 0.0022, 12, flat=((0, 1, 0), 1.35))
        s.add(cone(st[0] + V(0, 0.026, -0.004), st[0] - V(0, 0.02, 0), 0.0190, 0.0125, flat=((0, 0, 1), 0.45)), B, 'chest', 0.005)
        s.add(cone(st[0] - V(0, 0.02, 0), st[1] - V(0, 0.012, 0), 0.0135, 0.0150, flat=((0, 0, 1), 0.45)), B, 'chest', 0.005)
        s.add(cone(st[1] - V(0, 0.012, 0), st[1] - V(0, 0.040, 0.002), 0.0070, 0.0035), O, 'chest', 0.005)
        for sd, sg in (('_L', 1), ('_R', -1)):
            a = A['arm' + sd]
            curved(s, [st[0] + V(sg * 0.014, 0.022, 0), V(sg * 0.075, neck - 0.040, 0.054), V(sg * 0.125, a[1] + 0.040, 0.010), a + V(-sg * 0.016, 0.030, -0.006)], [0.0095, 0.0070, 0.0072, 0.0105], B, {'clav' + sd: 0.7, 'chest': 0.3}, 0.003, 12)
            blade = V(sg * 0.092, a[1] - 0.052, -0.088)
            R = rot(8, sg * 24, sg * -8)
            s.add(shift(ell(blade, (0.040, 0.066, 0.0058), R), lambda p: 0.0016 * noise(p, 0.02, 4)), B, {'clav' + sd: 0.6, 'chest': 0.4}, 0.004)
            s.add(cone(blade + V(-sg * 0.030, 0.030, -0.006), a + V(-sg * 0.006, 0.022, -0.026), 0.0062, 0.0098), O, {'clav' + sd: 0.7, 'chest': 0.3}, 0.005)
            s.add(cone(blade + V(sg * 0.022, 0.030, 0.004), a + V(-sg * 0.020, 0.0, -0.008), 0.0085, 0.0145), B, {'clav' + sd: 0.7, 'chest': 0.3}, 0.006)
        # The pelvis: two wings on the rump bone, and the ring they close in front.
        h = A['thigh_L']
        p = Worn(self.m, 'pelvis', 0.0044, 1100, edge=0.0015, ao=1.0, follow=10)
        p.add(shift(ell(V(0.078, hips + 0.030, -0.022), (0.056, 0.060, 0.0085), rot(-12, 48, -22)), lambda q: 0.0015 * noise(q, 0.02, 4)), B, 'hips', 0, sym=True)
        curved(p, [V(0.030, hips + 0.066, -0.062), V(0.085, hips + 0.094, -0.030), V(0.128, hips + 0.058, 0.036)], [0.0095, 0.0085, 0.0095], B, 'hips', 0.006)
        curved(p, [V(-0.030, hips + 0.066, -0.062), V(-0.085, hips + 0.094, -0.030), V(-0.128, hips + 0.058, 0.036)], [0.0095, 0.0085, 0.0095], B, 'hips', 0.006)
        p.add(ell(V(0, hips - 0.008, -0.058), (0.040, 0.060, 0.020), rot(18, 0, 0)), O, 'hips', 0.010)
        p.add(ball(h + V(-0.010, 0.006, 0.002), 0.0300), B, 'hips', 0.012, sym=True)
        p.cut(ball(h + V(0.008, -0.002, 0.002), 0.0255), 0.003, P, sym=True)
        curved(p, [h + V(-0.020, 0.016, 0.020), V(0.050, hips - 0.045, 0.062), V(0.010, hips - 0.062, 0.066)], [0.0115, 0.0085, 0.0110], B, 'hips', 0.006)
        curved(p, [(h + V(-0.020, 0.016, 0.020)) * [-1, 1, 1], V(-0.050, hips - 0.045, 0.062), V(-0.010, hips - 0.062, 0.066)], [0.0115, 0.0085, 0.0110], B, 'hips', 0.006)
        for sg in (1, -1):
            curved(p, [(h + V(-0.012, -0.018, -0.010)) * [sg, 1, 1], V(sg * 0.068, hips - 0.118, -0.018), V(sg * 0.040, hips - 0.105, 0.030), V(sg * 0.012, hips - 0.068, 0.062)], [0.0120, 0.0130, 0.0085, 0.0095], B, 'hips', 0.006)
        p.paint(shift(ell(V(0, hips, -0.02), (0.15, 0.07, 0.08)), lambda q: 0.03 * noise(q, 0.03, 8)), O, 0.04, 0.5)
        return [s, p]

    def limbs(self, tris=3400):
        B, O, _, _ = self.c
        A = self.A
        s = Worn(self.m, 'limbs', 0.0042, tris, edge=0.0015, ao=0.9, follow=6)
        for sd, sg in (('_L', 1), ('_R', -1)):
            a, e, w = A['arm' + sd], A['fore' + sd], A['hand' + sd]
            d, f = unit(e - a), unit(w - e)
            side = unit(np.cross(d, f)) * sg
            s.add(ball(a + V(-sg * 0.004, 0.004, 0), 0.0215), B, 'arm' + sd, 0.005)
            shaft(s, a + d * 0.012, e - d * 0.010, 0.0112, 'arm' + sd, B, O, (1.35, 1.75), side)
            curved(s, [e - f * 0.022 - side * 0.006, e + f * 0.03 - side * 0.010, (e + w) / 2 - side * 0.016, w - f * 0.012 - side * 0.013], [0.0135, 0.0098, 0.0072, 0.0072], B, 'fore' + sd, 0.004)
            curved(s, [e + f * 0.012 + side * 0.012, (e + w) / 2 + side * 0.016, w - f * 0.010 + side * 0.009], [0.0085, 0.0074, 0.0135], B, 'fore' + sd, 0.004)
            s.add(ball(e - f * 0.012 - side * 0.004, 0.0150), O, 'fore' + sd, 0.008)
            h, k, t = A['thigh' + sd], A['shin' + sd], A['foot' + sd]
            d, f = unit(k - h), unit(t - k)
            s.add(ball(h + V(sg * 0.004, 0, 0.002), 0.0238), B, 'thigh' + sd, 0.004)
            curved(s, [h + V(sg * 0.006, 0, 0), h + V(sg * 0.034, -0.012, 0), h + V(sg * 0.044, -0.050, 0.002)], [0.0130, 0.0135, 0.0165], B, 'thigh' + sd, 0.008, 6)
            shaft(s, h + V(sg * 0.042, -0.052, 0.002), k - d * 0.012, 0.0140, 'thigh' + sd, B, O, (1.0, 1.75), (1, 0, 0), (0, 0, 0.010))
            shaft(s, k - d * -0.024, t + V(-sg * 0.008, 0.022, 0), 0.0128, 'shin' + sd, B, O, (1.80, 1.30), (1, 0, 0), (0, 0, 0.004))
            curved(s, [k + V(sg * 0.030, -0.040, -0.014), (k + t) / 2 + V(sg * 0.030, 0, -0.012), t + V(sg * 0.026, 0.004, -0.004)], [0.0092, 0.0058, 0.0098], B, 'shin' + sd, 0.004)
            s.add(shift(ell(k + V(0, 0.004, 0.036), (0.0190, 0.0215, 0.0105)), lambda p: 0.001 * noise(p, 0.01, 4)), B, {'shin' + sd: 0.5, 'thigh' + sd: 0.5}, 0.003)
        s.paint(Prim(lambda p: 0.03 * noise(p * [1, 0.6, 1], 0.05, 9), (0, 0.8, 0), 1.4), O, 0.03, 0.55)
        return s

    def hands(self, tris=2600, curl=(0.0, 0.0)):
        """Wrists, palms and fingers, on the joints that close them."""
        B, O, _, _ = self.c
        A, m = self.A, self.m
        s = Worn(m, 'hands', 0.0030, tris, edge=0.001, ao=0.9, follow=5)
        for sd in ('_L', '_R'):
            h, k, f1 = A['hand' + sd], A['fing0' + sd], A['fing1' + sd]
            d, across = unit(k - h), A['index' + sd] - A['pinky' + sd]
            across = unit(across - d * (across @ d))
            up = unit(np.cross(across, d))
            for j in range(6):
                s.add(ell(h + d * (0.004 + 0.012 * (j % 2)) + across * (j // 2 - 1) * 0.0135 + up * 0.002 * (-1) ** j, (0.0092, 0.0088, 0.0085)), (O, B)[j % 2], 'hand' + sd, 0.003)
            for i, (x, ln) in enumerate(((1.0, 0.97), (0.34, 1.06), (-0.33, 1.0), (-1.0, 0.80))):
                nk = k + across * x * 0.0285 + d * (0.004 * (1.2 - abs(x + 0.1)))
                s.add(cone(h + d * 0.022 + across * x * 0.0165, nk - d * 0.004, 0.0056, 0.0062), B, 'hand' + sd, 0.002)
                s.add(ball(nk, 0.0082), O, 'hand' + sd, 0.002)
                g = unit(f1 - k)
                p1 = nk + g * np.linalg.norm(f1 - k) * 1.02 * ln
                bend = unit(g * 0.93 - up * 0.38 * np.sign((up @ (f1 - k - d * np.linalg.norm(f1 - k)))) * -1)
                p2 = p1 + bend * 0.0265 * ln
                p3 = p2 + bend * 0.0215 * ln
                s.add(cone(nk + g * 0.004, p1, 0.0060, 0.0050), B, 'fing0' + sd, 0.002)
                s.add(ball(p1, 0.0068), O, 'fing1' + sd, 0.002)
                s.add(cone(p1, p2, 0.0052, 0.0044), B, 'fing1' + sd, 0.002)
                s.add(ball(p2, 0.0058), O, 'fing1' + sd, 0.002)
                s.add(cone(p2, p3, 0.0050, 0.0026), B, 'fing1' + sd, 0.002)
            t = A['thumb' + sd]
            q = unit(t - h)
            s.add(cone(h + d * 0.010 + across * 0.016, t, 0.0062, 0.0070), B, 'hand' + sd, 0.003)
            s.add(ball(t, 0.0084), O, 'thumb' + sd, 0.002)
            g = unit(q * 0.6 + d * 0.8)
            s.add(cone(t, t + g * 0.029, 0.0062, 0.0056), B, 'thumb' + sd, 0.002)
            s.add(ball(t + g * 0.029, 0.0068), O, 'thumb' + sd, 0.002)
            s.add(cone(t + g * 0.029, t + g * 0.053, 0.0056, 0.0028), B, 'thumb' + sd, 0.002)
        return s

    def feet(self, tris=1900):
        B, O, _, _ = self.c
        A = self.A
        s = Worn(self.m, 'feet', 0.0036, tris, edge=0.001, ao=0.9, follow=5)
        for sd, sg in (('_L', 1), ('_R', -1)):
            t, b = A['foot' + sd], A['toe' + sd]
            way = unit((b - t) * [1, 0, 1])
            out = V(way[2], 0, -way[0]) * sg * -1
            s.add(ell(t + V(0, -0.012, -0.034), (0.0195, 0.0230, 0.0330), rot(-10, 0, 0)), O, 'foot' + sd, 0.008)
            s.add(ell(t + V(0, -0.004, 0.010), (0.0215, 0.0180, 0.0240)), B, 'foot' + sd, 0.008)
            for i in range(3):
                s.add(ell(t + way * 0.042 + out * (i - 1) * 0.017 + V(0, -0.018, 0), (0.0110, 0.0125, 0.0150)), (B, O, B)[i], 'foot' + sd, 0.004)
            for i, x in enumerate((-1.0, -0.45, 0.05, 0.55, 1.0)):              # from the big toe out
                r = 0.0090 if i == 0 else 0.0062
                k = b + out * x * -0.036 * -1 + way * (-0.004 - 0.012 * (i / 4) ** 1.5) + V(0, 0.016 - b[1], 0)
                s.add(cone(t + way * 0.052 + out * x * 0.022 + V(0, -0.026, 0), k, r * 0.92, r), B, 'foot' + sd, 0.003)
                s.add(ball(k, r * 1.30), O, 'foot' + sd, 0.002)
                e = k + way * (0.030 if i == 0 else 0.022) + V(0, -0.002, 0)
                s.add(cone(k, e, r * 0.92, r * 0.80), B, 'toe' + sd, 0.002)
                s.add(cone(e, e + way * 0.018 - V(0, 0.004, 0), r * 0.85, r * 0.45), B, 'toe' + sd, 0.002)
        return s
