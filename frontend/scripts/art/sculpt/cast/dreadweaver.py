"""The Dreadweaver (a spider braided with a Husk): the great spider gone the grey of the grave, its legs still wound in burial cloth, and where
its feelers were a dead man's two arms, reaching. The bind's jade burns in its eyes and in the seam sewn up its back."""
import numpy as np

import spider
from _braid import OLD, SOUL, SOUL_HOT, both_sides, curved, repaint, unit
from sdf import Prim, Shell, V, ball, bezier, cone, ell, noise, rot, shift, torus
from spider import BELLY, BELLY_R, TILT, COAT_EVEN, COAT_SHARE, FAR_EVERY, STRANDS  # noqa: F401  (for bake.py)

VELVET, DEEP, PALE = '#3E4A46', '#171D1C', '#B4BBA2'
WORN = {spider.UMBER: VELVET, spider.DARK: DEEP, spider.RING: '#73867A', spider.PALE: PALE, spider.SHIELD: '#333D3A', '#FF8A3C': SOUL, '#FFE3A8': SOUL_HOT}
DEAD, DEAD2, NAIL, CLOTH, CLOTH2, ROPE = '#8FA27C', '#5E7058', '#2C2A24', '#D2C8AE', '#A3977C', '#8A7148'


def dress(r, L, sh):
    repaint(sh, WORN)
    sh = [s for s in sh if s.name not in ('palps', 'feelers')]
    # The arms: a shoulder grown out beside the jaws, a long forearm, a hand that hangs open.
    a = Shell('arms', .0062, 2800, soft=.012, edge=.003)

    def arm(side, sg):
        bone = 'palp' + side
        s, e, w = V(sg * .150, .490, .420), V(sg * .345, .610, .660), V(sg * .250, .420, .960)
        lean = lambda p: .0045 * noise(p * [1, .5, 1], .030, 5) + .002 * noise(p, .010, 6)  # noqa: E731
        for p, q, r0, r1 in ((s, s * .45 + e * .55, .064, .060), (s * .45 + e * .55, e, .060, .044), (e, e * .55 + w * .45, .046, .050), (e * .55 + w * .45, w, .050, .030)):
            a.add(shift(cone(p, q, r0, r1), lean), DEAD, bone, .012)
        a.add(shift(ball(e + V(sg * .008, .010, -.004), .046), lean), DEAD2, bone, .014)
        d, across = unit(w - e), V(sg * .92, .10, .30)
        palm = w + d * .055
        a.add(shift(ell(palm, (.052, .022, .058), rot(28, sg * -14, sg * 8)), lean), DEAD, bone, .016)
        for i, x in enumerate((-.045, -.016, .014, .043)):
            k = palm + unit(across) * x * sg + d * .040
            f = unit(d * .75 + V(sg * x * 2.2, -.35 - .10 * i, .45))
            m_, t = k + f * .066, k + f * .066 + unit(f + V(0, -.85, .1)) * (.060 - .006 * abs(i - 1.5))
            for p, q, r0, r1 in ((k, m_, .0145, .0125), (m_, t, .0130, .0090)):
                a.add(cone(p, q, r0, r1), DEAD, bone, .005)
            a.add(ball(m_, .0155), DEAD2, bone, .004)
            a.add(cone(t, t + unit(t - m_) * .034 + V(0, -.006, 0), .0085, .0012), NAIL, bone, .002)
        th = palm - unit(across) * sg * .046 - d * .012
        a.add(cone(th, th + V(-sg * .046, -.030, .046), .0165, .0120), DEAD, bone, .008)
        a.add(cone(th + V(-sg * .046, -.030, .046), th + V(-sg * .046, -.076, .076), .0120, .0020), NAIL, bone, .004)
        # What is left of its sleeve, tied off above the elbow.
        for j in range(5):
            u = .16 + .11 * j
            q = s * (1 - u) + e * u
            a.add(torus(q, .061 - .002 * j, .0125, axis=unit(e - s) + V(.10 * (-1) ** j, 0, .06)), (CLOTH, CLOTH2)[j % 2], bone, .004)
    both_sides(arm)
    sh.append(a)
    # Burial cloth, wound about the thighs and the shins and coming loose.
    b = Shell('wraps', .0080, 2600, soft=.006, edge=.002)
    for n, leg in enumerate(L):
        f, t, _ = leg.bones
        side, w = np.cross(leg.out, V(0, 1, 0)), (1.12, 1.0, .95, 1.08)[n % 4]
        for p, q, bone, us, bow, radii, off, end_ in ((leg.hip, leg.knee, f, (0, .28, .62, .86), (0, .020, .030, .016), (.036, .060, .050, .032), .34, .80), (leg.knee, leg.ankle, t, (.15, .34, .66, .95), (.010, .024, .018, 0), (.030, .043, .034, .024), .14, .62)):
            if (n * 5 + (bone == t)) % 3 == 2:
                continue
            # A sleeve wound on in overlapping turns, each a step over the one before.
            axis, up = unit(q - p), unit(np.cross(side, q - p))
            along = bezier([p + (q - p) * u + up * d for u, d in zip(us, bow)], 20)
            slant, pitch = unit(axis + V(.30 * (-1) ** n, .10, .16)), .034

            def wound(x, p=p, slant=slant, pitch=pitch, n=n):
                u = ((x - p) @ slant + .004 * noise(x, .05, 20 + n)) / pitch
                return .0090 * (u - np.floor(u)) - .0045 + .0012 * noise(x, .030, 30 + n)
            r_ = np.interp(np.linspace(0, 1, 21), np.linspace(0, 1, 4), radii) * w + .0215
            i0, i1 = round(off * 20), round(end_ * 20)
            for i in range(i0, i1):
                b.add(shift(cone(along[i], along[i + 1], r_[i], r_[i + 1]), wound), CLOTH if (n + (i > (i0 + i1) / 2)) % 3 else CLOTH2, bone, .002)
            # Grave dirt lies in the fold under each turn.
            b.paint(Prim(lambda x, wound=wound, m=(along[i0] + along[i1]) / 2, far=np.linalg.norm(along[i1] - along[i0]) * .6 + .05: np.maximum(wound(x) + .0022, np.linalg.norm(x - m, axis=1) - far),
                         (along[i0] + along[i1]) / 2, .6), '#4A4436', .0030, .8)
            end = along[i0 + 1] - up * r_[i0]
            curved(b, [end - V(0, .05, 0), end - V(.02 * (-1) ** n, .14, .01), end - V(-.015 * (-1) ** n, .23 + .03 * (n % 3), -.02)], [.022, .018, .010], CLOTH, bone, .004, 6, flat=((leg.out[0], 0, leg.out[2]), .30))
    sh.append(b)
    # Its down lies close, like a moth's.
    for f in sh:
        if f.name == 'down':
            f.count, f.wide, f.lift, f.droop, f.length = 1080, .50, 13, 6, lambda p, w: .046 + 0 * p[:, 0]
        elif f.name.startswith('bristles'):
            f.count, f.length = 180, lambda p, w, long=f.length: long(p, w) * (b.field(p) > .020)  # and no hair comes through the cloth
    # The seam up its back: split once, sewn with rope, and lit from inside.
    back = [BELLY + TILT @ (V(.020 * np.sin(9 * z), np.sqrt(max(0, 1 - z * z)), z) * BELLY_R) for z in np.linspace(.62, -.86, 13)]
    g = Shell('seam', .0070, 620, 'glow', ao=0)
    for p, q in zip(back, back[1:]):
        g.add(cone(p + V(0, .004, 0), q + V(0, .004, 0), .0165, .0165, flat=((1, 0, 0), .8)), SOUL, 'abdomen', .004)
    g.paint(shift(ell(BELLY + V(0, .33, 0), (.010, .10, .5)), lambda p: 0 * p[:, 0]), SOUL_HOT, .010)
    s = Shell('stitches', .0068, 700, soft=.01, edge=.002)
    for i, p in enumerate(back[1:-1]):
        tilt = V(0, 0, .030 * (-1) ** i)
        curved(s, [p + V(-.078, -.012, 0) - tilt, p + V(-.030, .022, 0) - tilt * .4, p + V(.030, .022, 0) + tilt * .4, p + V(.078, -.012, 0) + tilt], [.0105, .0095, .0095, .0105], ROPE, 'abdomen', .002, 7)
        for sg, e in ((-1, -tilt), (1, tilt)):
            s.add(ball(p + V(sg * .080, -.012, 0) + e, .0155), OLD, 'abdomen', .003)
    return [*sh, g, s]


COAT_ROUGH, DEPTH = 0.9, 0.35
MATTER = {**{WORN.get(c, c): of for c, of in spider.MATTER.items()}, DEAD: 'husk', DEAD2: 'husk', NAIL: 'bone', CLOTH: 'cloth', CLOTH2: 'cloth', ROPE: 'leather', OLD: 'leather', SOUL: 'smooth', SOUL_HOT: 'smooth'}


def make():
    return spider.make('mob-dreadweaver', dress)
