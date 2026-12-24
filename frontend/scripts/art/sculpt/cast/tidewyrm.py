"""The Tidewyrm's head: what comes up on the fishing line. A long hunter's skull over a snake's jaw, a frill of ribbed skin that
stands open behind it, swept horns like old coral, and feelers under the chin. Its body is not here: the sea bends that every
frame, so the game lays a hide over a spine (src/fishing/serpent.ts), and `hide.py` paints it from the same colours.

In half-widths of its skull, looking down +Z from where the neck ends; the jaw opens about its own joint."""
import numpy as np

from _made import Made
from build import Character
from rig import Rig
from sdf import Shell, V, ball, box, cone, curve, ell, plane, rot, srgb

BACK, SIDE, PALE, BELLY = '#0F5A70', '#1E9E9C', '#6CCBB4', '#F0E2BC'
FIN, FIN_EDGE, SPAR = '#E8532E', '#FFB45C', '#B9502E'
HORN, HORN_TIP, TOOTH = '#E9DCC0', '#B06A4C', '#FBF6E6'
SOCKET, MAW, TONGUE, EYE, SLIT = '#0A2A38', '#7A1E38', '#D8566A', '#FFCB3A', '#1A0E08'
MATTER = {BACK: 'scales', SIDE: 'scales', PALE: 'scales', BELLY: 'chitin', FIN: 'sail', FIN_EDGE: 'sail', SPAR: 'chitin', HORN: 'bone', HORN_TIP: 'bone', TOOTH: 'smooth',
          SOCKET: 'leather', MAW: 'flesh', TONGUE: 'flesh', EYE: 'wet', SLIT: 'wet', '*': 'scales'}
FINE = {'*': 1.9, 'skull': 1.45, 'jaw': 1.45, 'horns': 1.4, 'teeth': .8, 'frill': 2.4, 'eyes': 1.0}
QUALITY = (86, 90, 82)
HINGE = V(0, -.16, .05)

# The frill's ribs on the left side: the angle each stands at, seen from the front, its length, and how far back it leans.
RAYS = [(-62, 1.15, .95), (-34, 1.75, 1.05), (-6, 2.15, 1.10), (22, 2.35, 1.15), (48, 2.20, 1.25), (72, 1.75, 1.40)]


def grain(p):
    return np.tile([0.0, .10, -1.0], (len(p), 1))


def ray(i, q):
    a, l, back = RAYS[i]
    a = np.radians(a)
    out = V(np.cos(a), np.sin(a), 0)
    return V(0, .10, -.30) + out * (.55 + l * q) + V(0, 0, -back * q ** 1.5)


class Frill(Made):
    """Thin skin with two sides, hung between two ribs and drawn in between their tips."""

    def web(self, A, B, x, scallop=.22, sag=.10, nu=10, nv=8):
        s, t = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, nv), np.linspace(0, 1, nu)))
        reach = t * (1 - scallop * np.sin(np.pi * s) ** .8)
        P = np.array([A(q) for q in reach]) * (1 - s)[:, None] + np.array([B(q) for q in reach]) * s[:, None]
        P[:, 2] -= sag * np.sin(np.pi * s) * np.sqrt(t)
        P = P * [x, 1, 1]
        G = P.reshape(nu, nv, 3)
        n = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1)).reshape(-1, 3)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        q = np.arange(nu * nv).reshape(nu, nv)
        quad = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
        tri = np.vstack([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
        edge = np.clip((t - .40) / .60, 0, 1)[:, None] ** 1.3
        c = srgb(FIN) * (1 - edge) + srgb(FIN_EDGE) * edge
        for up in (1, -1):
            base = sum(map(len, self.v))
            self.v.append(P + n * .014 * up), self.n.append(n * up), self.c.append(c), self.b.append('head')
            self.t.extend(((tri if up > 0 else tri[:, ::-1]) + base).tolist())
        self.tree = None


def make():
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('head', 'root', (0, 0, 0)).joint('jaw', 'head', HINGE)

    s = Shell('skull', .034, 9000, soft=.05, edge=.03)
    s.add(ell((0, .16, -.05), (.80, .68, .95)), SIDE, 'head', 0)
    s.add(cone((0, .0, -.4), (0, -.04, -1.6), .74, .80), SIDE, 'head', .3)                              # the neck comes in here
    s.add(cone((0, .16, .5), (0, .04, 2.30), .58, .29, flat=((0, 1, 0), .74)), SIDE, 'head', .34)       # the snout
    s.add(ell((0, .05, 2.50), (.36, .24, .32)), SIDE, 'head', .20)
    s.add(cone((0, .52, .35), (0, .30, 1.95), .20, .12), BACK, 'head', .22)                             # its ridge
    s.add(curve([(.17, .42, 1.55), (.42, .60, 1.05), (.72, .72, .45), (.98, .66, -.45)], (.08, .15, .17, .03), 9), BACK, 'head', .14, sym=True)  # brows, drawn down to the nose
    s.add(cone((.58, -.02, .55), (.76, -.06, -.30), .28, .26), SIDE, 'head', .22, sym=True)             # cheeks
    s.add(curve([(.36, -.07, 2.35), (.54, -.05, 1.3), (.70, -.10, .5)], (.07, .09, .08), 6), PALE, 'head', .07, sym=True)     # a lip
    s.add(ell((.17, .25, 2.46), (.11, .085, .17)), BACK, 'head', .08, sym=True)
    s.cut(ell((.21, .28, 2.60), (.060, .045, .12), rot(0, 24, 0)), .04, SOCKET, sym=True)
    s.cut(ell((.62, .33, .80), (.17, .13, .25), rot(0, 20, -16)), .06, SOCKET, sym=True)
    s.add(curve([(.44, .24, 1.16), (.68, .19, .84), (.80, .27, .46)], (.045, .075, .05), 6), SIDE, 'head', .05, sym=True)  # the lower lid
    s.cut(box((0, -.62, 1.35), (1.2, .46, 1.6), .05), .05, MAW)
    s.cut(ell((0, -.18, 1.2), (.34, .14, .95)), .06, MAW)
    for i in range(3):                                                                                  # gills
        s.cut(ell((.86 - .02 * i, -.08, -.45 - .24 * i), (.16, .34, .035), rot(14, 30, 0)), .04, SOCKET, sym=True)
    for i, z in enumerate((1.75, 1.42, 1.08, .74, .40)):                                                # a crest of low blades up the snout
        s.add(cone((0, .40 + .05 * i, z), (0, .62 + .09 * i, z - .26), .085 + .012 * i, .012, flat=((1, 0, 0), .5)), SPAR, 'head', .03)
    for x, y, z in ((.52, .56, .02), (.68, .32, -.28), (.46, .74, -.34), (.78, .10, -.02)):             # knots behind the eye
        s.add(cone((x, y, z), (x * 1.16, y * 1.16, z - .22), .09, .015), SPAR, 'head', .04, sym=True)
    s.paint(ell((0, .72, .5), (.62, .34, 2.3)), BACK, .34)
    s.paint(ell((.62, .10, 1.3), (.24, .10, 1.2)), PALE, .16, .8, sym=True)

    jaw = Shell('jaw', .030, 3600, soft=.05, edge=.03, ao=.8)
    jaw.add(cone((0, -.36, .0), (0, -.30, 2.24), .50, .23, flat=((0, 1, 0), .56)), SIDE, 'jaw', 0)
    jaw.add(cone((.52, -.18, -.05), (.40, -.30, .95), .23, .16), SIDE, 'jaw', .18, sym=True)
    jaw.add(ell((0, -.30, 2.28), (.26, .15, .24)), SIDE, 'jaw', .12)
    jaw.cut(plane((0, -.17, 0), (0, -1, -.03)), .04, MAW)
    jaw.cut(ell((0, -.16, 1.1), (.29, .12, .90)), .05, MAW)
    jaw.add(curve([(0, -.28, .3), (0, -.16, 1.0), (0, -.24, 1.72)], (.17, .16, .05), 6, flat=((0, 1, 0), .45)), TONGUE, 'jaw', .03)
    jaw.paint(ell((0, -.66, 1.0), (.46, .30, 1.7)), BELLY, .18)
    for x, z, l in ((.10, 1.95, .62), (.24, 1.62, .95), (.34, 1.15, .72)):                              # feelers
        jaw.add(curve([(x, -.40, z), (x * 1.5, -.40 - l * .5, z - .05), (x * 2.2, -.40 - l * .85, z - .34), (x * 2.4, -.40 - l, z - .72)], (.055, .042, .028, .008), 8), SPAR, 'jaw', .04, sym=True)

    teeth = Shell('teeth', .016, 3400, 'face', ao=.5)
    for i, z in enumerate(np.linspace(2.70, .62, 12)):
        x = np.interp(z, [.6, 1.3, 2.2, 2.5, 2.7], [.58, .49, .33, .25, .09])
        l = (.26, .40, .52, .34, .26, .34, .42, .28, .22, .26, .20, .16)[i]
        teeth.add(curve([(x, -.12, z), (x * 1.04, -.12 - l * .55, z + .04), (x * .98, -.12 - l, z - .05)], (.055, .042, .006), 4), TOOTH, 'head', 0, sym=True)
    for i, z in enumerate(np.linspace(2.40, .62, 10)):
        x = np.interp(z, [.6, 1.3, 2.1, 2.4], [.46, .35, .23, .08])
        l = (.34, .48, .30, .24, .32, .38, .26, .22, .20, .16)[i]
        teeth.add(curve([(x, -.24, z), (x * 1.10, -.24 + l * .55, z + .05), (x * 1.04, -.24 + l, z - .04)], (.050, .038, .006), 4), TOOTH, 'jaw', 0, sym=True)

    horns = Shell('horns', .030, 5200, soft=.05, edge=.05)
    horns.add(curve([(.40, .62, -.30), (.66, 1.22, -1.0), (1.02, 1.55, -1.95), (.98, 2.20, -2.75)], (.21, .19, .12, .015), 12), HORN, 'head', 0, sym=True)
    horns.add(curve([(.70, 1.20, -1.0), (.98, 1.42, -1.25), (1.32, 1.86, -1.40)], (.12, .09, .012), 6), HORN, 'head', .06, sym=True)
    horns.add(curve([(.98, 1.52, -1.85), (1.30, 1.62, -2.15), (1.62, 1.98, -2.42)], (.09, .065, .010), 6), HORN, 'head', .05, sym=True)
    horns.add(curve([(.74, .20, -.50), (1.12, .22, -1.05), (1.38, .02, -1.70)], (.15, .11, .012), 7), HORN, 'head', 0, sym=True)
    for c, e in (((1.0, 2.05, -2.55), .55), ((1.30, 1.80, -1.38), .32), ((1.55, 1.9, -2.36), .32), ((1.32, .06, -1.55), .35)):
        horns.paint(ball(c, e), HORN_TIP, .45, sym=True)

    spars = Shell('spars', .026, 4600, soft=.05, edge=.03)
    for i in range(len(RAYS)):
        for k in range(6):
            a, b = ray(i, k / 6), ray(i, (k + 1) / 6 * 1.03)
            w = lambda q: .070 * (1 - q) + .014  # noqa: E731
            spars.add(cone(a, b, w(k / 6), w((k + 1) / 6)), SPAR, 'head', .02, sym=True)
    frill = Frill('frill', ao=.3)
    for x in (1, -1):
        for i in range(len(RAYS) - 1):
            frill.web(lambda q, i=i: ray(i, q), lambda q, i=i: ray(i + 1, q), x)

    eyes = Made('eyes', kind='face', ao=.2)
    for x in (1, -1):
        c, look = V(.60 * x, .33, .81), V(.80 * x, .02, .60)
        look = look / np.linalg.norm(look)
        eyes.lathe(c - look * .15, look, [(.0, -.02), (.15, .03), (.165, .09), (.135, .165), (.085, .205), (.0, .218)], EYE, 'head', seg=20)
        eyes.lathe(c - look * .15, look, [(.0, .228), (.040, .224), (.078, .210)][::-1], SLIT, 'head', seg=16, oval=(1.6, .34), up=V(0, 1, 0))
    return Character('tidewyrm', r, [s, jaw, teeth, horns, spars, frill, eyes], [], size=1.0)
