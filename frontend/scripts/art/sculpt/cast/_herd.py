"""What the four beasts of the herds share: one skeleton of hinges, which the card turns itself (src/render/herdMaterial.ts: a leg at its shoulder and its
knee, a neck at its root and its poll, a tail at its dock), and a grazer's body laid over it. A breed says how deep, how long in the leg and how heavy in the
neck it is, as src/render/herdShape.ts has it for the ones far off, so that the two are one beast where they change places."""
import fur
import numpy as np

from build import Character
from rig import Rig
from sdf import Prim, Shell, V, ball, both, cone, curve, ell, noise, plane, rot, shift

EYE, HOOF, INNER = '#140D0B', '#2B2521', '#B98E7C'


class Grazer:
    """legs, barrel, neck, ruff, tall, head, nods: herdShape.ts's own. thick: of its legs. wide: of its neck, from behind."""

    def __init__(self, name, coat, legs=1.0, barrel=1.0, neck=1.0, ruff=0.0, tall=0.0, head=1.0, nods=.16, thick=1.0, wide=1.0, cloven=True, tail=.34, sleek='down'):
        self.name, self.coat, self.B, self.N, self.ruff, self.H, self.nods, self.thick, self.wide, self.cloven, self.hang, self.sleek = name, coat, barrel, neck, ruff, head, nods, thick, wide, cloven, tail, sleek
        up = .86 * (legs - 1)
        self.L, self.Y = (lambda y: y * legs), (lambda y: y + up)
        self.poll, self.root, self.dock = V(0, self.Y(1.56) + tall, .66), V(0, self.Y(1.02), .34), V(0, self.Y(1.05), -.62)
        self.fx, self.hx = .105 * barrel, .10 * barrel
        L = self.L
        r = self.r = Rig()
        r.joint('root', None, (0, 0, 0)).joint('body', 'root', (0, self.Y(.95), 0)).joint('neck', 'body', self.root).joint('head', 'neck', self.poll).joint('tail', 'body', self.dock)
        r.joint('fore_L', 'body', (self.fx, L(.86), .33), sym=True).joint('knee_L', 'fore_L', (self.fx, L(.47), .335), sym=True)
        r.joint('hind_L', 'body', (self.hx, L(.93), -.42), sym=True).joint('hock_L', 'hind_L', (self.hx, L(.5), -.565), sym=True)
        self.sh = []

    def face(self, f, d, x=0.0):
        """A place on the head: f along it from the poll to the nose, d in from its brow, x aside."""
        c, s = np.cos(self.nods), np.sin(self.nods)
        return self.poll + V(x, .012 - (d * c + f * s) * self.H, (f * c - d * s) * self.H)

    def hide(self, tris=5200, voxel=.0115):
        """Barrel, neck and legs in one skin."""
        L, Y, B, N, t, c = self.L, self.Y, self.B, self.N, self.thick, self.coat
        h = self.h = Shell('hide', voxel, tris, soft=.03, edge=.012, light=1.1)
        deep = Y(.95) - .262 * B
        h.add(ell((0, (Y(1.165) + deep) / 2, .13), (.182 * B, (Y(1.165) - deep) / 2, .34)), c, 'body', 0)
        h.add(ell((0, (Y(1.145) + deep + .030) / 2, -.17), (.188 * B, (Y(1.145) - deep - .030) / 2, .32)), c, 'body', .09)
        h.add(ell((0, Y(1.015), -.43), (.150 * B, .150, .225), rot(-6)), c, 'body', .10)
        h.add(ell((.062 * B, Y(1.085), -.38), (.085 * B, .090, .17), rot(-10)), c, 'body', .06, sym=True)        # the croup, two halves of it
        h.add(cone((0, Y(1.155), .30), (0, Y(1.115), .02), .050, .050, flat=((1, 0, 0), .8)), c, 'body', .07)       # the withers
        h.add(ell((0, Y(.92), .40), (.125 * B, .155 + .05 * B, .155)), c, 'body', .08)                              # the breast
        h.add(ell((.052 * B, Y(.865), .485), (.058 * B, .085, .062)), c, 'body', .04, sym=True)
        # The neck, deep from the side and slim from behind, its throat hollow.
        a, b = self.root, self.poll
        way = (b - a) / np.linalg.norm(b - a)
        back = V(0, way[2], -way[1])
        w = self.wide
        for u0, u1, r0, r1, off0, off1, bone in ((-.12, .30, .165 * np.sqrt(N), .122 * np.sqrt(N), -.020, .0, 'neck'), (.25, .66, .125 * np.sqrt(N), .092 * np.sqrt(N), .0, .006, 'neck'), (.62, .97, .094 * np.sqrt(N), .078 * np.sqrt(N) ** .5, .006, .002, 'neck')):
            h.add(cone(a + (b - a) * u0 - back * off0, a + (b - a) * u1 - back * off1, r0, r1, flat=((1, 0, 0), .66 * w / np.sqrt(N))), c, bone, .075)
        h.add(cone(a + (b - a) * -.05 - back * (-.11 * np.sqrt(N)), a + (b - a) * .62 - back * (-.050), .060, .034, flat=((1, 0, 0), .9)), c, 'neck', .06)   # the crest
        # Fore legs: a blade that slopes, a point of the shoulder, the forearm's muscle, flat knees, cannon and sinew, fetlock.
        x = self.fx
        h.add(ell((x * 1.02, Y(.965), .30), (.062 * B, .225, .115), rot(-24, 0, 4)), c, {'fore_L': .35, 'body': .65}, .055, sym=True)
        h.add(ell((x * 1.05, Y(.845), .405), (.060 * B, .080, .080)), c, {'fore_L': .6, 'body': .4}, .045, sym=True)
        h.add(ell((x * 1.06, L(.80), .300), (.068 * t, .135, .098 * t), rot(8)), c, 'fore_L', .05, sym=True)
        h.add(cone((x * 1.02, L(.74), .318), (x, L(.53), .334), .060 * t, .035 * t, flat=((1, 0, 0), .86)), c, 'fore_L', .035, sym=True)
        h.add(ell((x * 1.10, L(.68), .345), (.030 * t, .090, .034 * t)), c, 'fore_L', .025, sym=True)
        h.add(ell((x, L(.47), .341), (.034 * t, .050, .037 * t)), c, {'fore_L': .5, 'knee_L': .5}, .018, sym=True)
        h.add(cone((x, L(.44), .338), (x, L(.14), .332), .0235 * t, .0215 * t), c, 'knee_L', .018, sym=True)
        h.add(cone((x, L(.43), .318), (x, L(.14), .314), .0125 * t, .0125 * t), c, 'knee_L', .012, sym=True)        # the sinew behind it
        h.add(ell((x, L(.118), .330), (.0285 * t, .032, .033 * t)), c, 'knee_L', .014, sym=True)
        h.add(cone((x, L(.112), .334), (x, .066, .354), .0235 * t, .0265 * t), c, 'knee_L', .012, sym=True)
        # Hind legs: haunch, stifle, gaskin, a hock with its point, cannon.
        x = self.hx
        h.add(ell((x * .98, Y(.965), -.455), (.078 * B, .215, .185), rot(-8)), c, {'hind_L': .55, 'body': .45}, .06, sym=True)
        h.add(ell((x * 1.10, L(.865), -.365), (.066 * t, .150, .115 * t), rot(-22)), c, 'hind_L', .05, sym=True)
        h.add(ell((x * 1.0, L(.80), -.505), (.055 * t, .150, .080 * t), rot(10)), c, 'hind_L', .05, sym=True)
        h.add(cone((x * 1.06, L(.78), -.420), (x * 1.0, L(.565), -.528), .066 * t, .034 * t, flat=((1, 0, 0), .82)), c, 'hind_L', .035, sym=True)
        h.add(cone((x, L(.66), -.565), (x, L(.535), -.602), .014 * t, .016 * t), c, 'hind_L', .022, sym=True)        # the great sinew down to the point of the hock
        h.add(ell((x, L(.50), -.566), (.030 * t, .050, .040 * t), rot(-14)), c, {'hind_L': .5, 'hock_L': .5}, .016, sym=True)
        h.add(cone((x, L(.535), -.600), (x, L(.49), -.588), .018 * t, .015 * t), c, {'hind_L': .5, 'hock_L': .5}, .014, sym=True)
        h.add(cone((x, L(.46), -.558), (x, L(.14), -.540), .0245 * t, .0225 * t), c, 'hock_L', .018, sym=True)
        h.add(cone((x, L(.45), -.580), (x, L(.14), -.560), .0125 * t, .0125 * t), c, 'hock_L', .012, sym=True)
        h.add(ell((x, L(.118), -.540), (.0290 * t, .033, .034 * t)), c, 'hock_L', .014, sym=True)
        h.add(cone((x, L(.112), -.536), (x, .066, -.516), .0240 * t, .0270 * t), c, 'hock_L', .012, sym=True)
        self.sh.append(h)
        return h

    def hooves(self, colour=HOOF):
        s, t = Shell('hooves', .0075, 420, soft=.006, edge=.005), self.thick
        for x, z, bone in ((self.fx, .352, 'knee_L'), (self.hx, -.518, 'hock_L')):
            for dx in ((.0165, -.0165) if self.cloven else (0,)):
                r = .0225 if self.cloven else .033
                s.add(cone((x + dx * t, .066, z + .002), (x + dx * 1.15 * t, .012, z + .026), r * t, r * 1.28 * t), colour, bone, .003, sym=True)
        s.keep(plane((0, .002, 0), (0, -1, 0)), .003)
        s.keep(Prim(lambda p: p[:, 1] - .070 + .25 * np.abs(p[:, 2] - np.where(p[:, 2] > 0, .36, -.51)) * 0, (0, 0, 0), 9.0), .003)
        self.sh.append(s)
        return s

    def head(self, jowl=1.05, muzzle=1.05, nose='#2A211E', tris=2300):
        """Skull, cheek, the long bone of the nose, lips and nostrils; eyes under a brow."""
        H, F, c = self.H, self.face, self.coat
        d = self.d = Shell('head', .0068, tris, soft=.014, edge=.006, light=1.1)
        q = np.sqrt(H)
        d.add(ell(F(.03, .020), V(.052, .056, .070) * H ** .8), c, 'head', 0)
        d.add(cone(F(.06, .030), F(.20, .060), .052 * q, .043 * q, flat=((1, 0, 0), .92)), c, 'head', .03)                # the brow
        d.add(ell(F(.085, .088), V(.045, .068 * jowl, .062 * jowl) * q, rot(18)), c, 'head', .035)                              # the cheeks' depth
        d.add(ell(F(.095, .085, .030 * q), V(.022, .050 * jowl, .048 * jowl) * q, rot(18)), c, 'head', .016, sym=True)
        d.add(cone(F(.19, .078), F(.335, .146), .038 * q, .0285 * q * muzzle, flat=((1, 0, 0), .86)), c, 'head', .03)        # the nose
        d.add(cone(F(.17, .118), F(.33, .180), .025 * q, .021 * q * muzzle), c, 'head', .024)                                   # the jaw's bone
        d.add(ell(F(.350, .158), V(.034, .032, .036) * q * muzzle), c, 'head', .020)                                            # the muzzle
        d.add(ell(F(.352, .150, .019 * q), V(.016, .022, .022) * q * muzzle), c, 'head', .010, sym=True)
        d.add(ell(F(.345, .198), V(.022, .015, .024) * q * muzzle), c, 'head', .010)                                            # the lower lip
        d.cut(cone(F(.375, .190), F(.300, .186, .030 * q), .0022, .0022), .004, '#1A1210', sym=True)                             # the mouth
        d.cut(ell(F(.366, .150, .024 * q), V(.0060, .0110, .0085) * q, rot(20, 24, 16)), .005, '#120C0B', sym=True)
        d.add(cone(F(.088, .008, .046 * q), F(.145, .022, .040 * q), .0105 * q, .0085 * q), c, 'head', .012, sym=True)          # over the eye
        self.eye = F(.118, .034, .0455 * q)
        d.cut(ball(self.eye, .0185 * q), .006, '#100A09', sym=True)
        self.sh.append(d)
        e = Shell('eyes', .0042, 240, kind='face', ao=.1, light=0, soft=.001, edge=.001)
        e.add(ball(self.eye - V(.0035, 0, 0), .0178 * q), EYE, 'head', 0, sym=True)
        self.sh.append(e)
        g = Shell('glints', .0022, 50, kind='face', ao=0, light=0)
        g.add(ball(self.eye + V(.0095, .0092, .0070) * q, .0030 * q), '#FFFFFF', 'head', 0, sym=True)
        self.sh.append(g)
        d.paint(ell(F(.366, .160), V(.05, .030, .022) * q * muzzle), nose, .014)
        return d

    def ears(self, long=.15, wide=.036, out=.9, up=.75, back=-.05, rim=None):
        s, c, q = Shell('ears', .0052, 420, soft=.008, edge=.003), self.coat, self.H ** .5
        a = self.face(-.008, -.008, .036 * q)
        d = V(out, up, back) / np.linalg.norm((out, up, back))
        f = np.cross(d, V(0, 0, 1) if abs(d[2]) < .8 else V(0, 1, 0))
        f = np.cross(f, d)
        f = f / np.linalg.norm(f) * (1 if f[2] > 0 else -1)                     # its cup looks ahead
        axis = curve([a - d * .012, a + d * long * .35, a + d * long * .72 + V(0, .004, 0), a + d * long], (.014 * q, wide * .92, wide * .74, .004), 8, flat=(f, .42))
        s.add(axis, c, 'head', 0, sym=True)
        s.cut(curve([a + d * long * .14 + f * .013, a + d * long * .45 + f * .015, a + d * long * .90 + f * .007], (.008, wide * .62, .003), 6, flat=(f, .55)), .005, INNER, sym=True)
        if rim:
            s.paint(ball(a + d * long, long * .30), rim, long * .2)
        self.sh.append(s)
        return s

    def done(self, scale=1.0, **extras):
        return Character(self.name, self.r, self.sh, [], scale=scale, lift=0, size=1.2, extras=extras)


def grain(p):
    """The way the coat lies: back and down, straight down the legs, down the neck."""
    leg = np.clip((.66 - p[:, 1]) / .2, 0, 1)[:, None]
    neck = np.clip((p[:, 2] - .36) / .15, 0, 1)[:, None] * (1 - leg)
    side = np.clip(np.abs(p[:, :1]) / .15, 0, 1)
    return (1 - leg - neck) * np.hstack([0 * side, -.25 - .55 * side, -1 + .2 * side]) + leg * [0, -1, -.15] + neck * [0, -.9, -.7]


__all__ = ['Grazer', 'grain', 'fur', 'np', 'Prim', 'Shell', 'V', 'ball', 'both', 'cone', 'curve', 'ell', 'noise', 'plane', 'rot', 'shift', 'EYE', 'HOOF', 'INNER']
