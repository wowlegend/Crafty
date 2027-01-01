"""The Tidewyrm's head: what comes up on the fishing line. A long hunter's skull over a snake's jaw, a frill of ribbed skin that
stands torn behind it, swept horns like old coral with weed caught in them, plates over its brow, and feelers under the chin. Its body is not here: the sea bends that every
frame, so the game lays a hide over a spine (src/fishing/serpent.ts), and `hide.py` paints it from the same colours.

In half-widths of its skull, looking down +Z from where the neck ends; the jaw opens about its own joint."""
import numpy as np

from _made import Made
from build import Character
from rig import Rig
from _scutes import Scutes
from sdf import Shell, V, ball, box, cone, curve, ell, noise, plane, rot, srgb

BACK, SIDE, PALE, BELLY = '#0D4152', '#1A7F84', '#78BFAA', '#DCCDA4'
FIN, FIN_EDGE, SPAR = '#9A2A30', '#F08A3E', '#6A3028'
HORN, HORN_TIP, TOOTH = '#D8C8A4', '#8A4E3A', '#E8DBBA'
PLATE, PLATE_TIP, WEED, WEED_TIP, SHELLS = '#0B3344', '#2E8E92', '#3E5A1E', '#8C9A34', '#CFC6B0'
SOCKET, MAW, TONGUE, EYE, RIM, SLIT = '#071C26', '#5E1630', '#B8485C', '#FFC02E', '#B8481A', '#120804'
MATTER = {BACK: 'scales', SIDE: 'scales', PALE: 'scales', BELLY: 'chitin', FIN: 'sail', FIN_EDGE: 'sail', SPAR: 'chitin', HORN: 'bone', HORN_TIP: 'bone', TOOTH: 'smooth',
          SOCKET: 'leather', MAW: 'flesh', TONGUE: 'flesh', EYE: 'wet', RIM: 'wet', SLIT: 'wet', WEED: 'leather', WEED_TIP: 'leather', SHELLS: 'bone', PLATE: 'chitin', PLATE_TIP: 'chitin', '*': 'scales'}
FINE = {'*': 1.9, 'skull': 1.45, 'jaw': 1.45, 'horns': 1.4, 'teeth': .8, 'frill': 2.4, 'eyes': 1.0, 'mail': 1.4, 'weed': 1.0}
QUALITY = (86, 90, 82)
HINGE = V(0, -.16, .05)

# The frill's ribs on the left side: the angle each stands at, seen from the front, its length, and how far back it leans.
RAYS = [(-66, 1.05, 1.00), (-44, 1.55, 1.10), (-22, 1.90, 1.20), (0, 2.25, 1.20), (21, 2.20, 1.30), (41, 2.50, 1.30), (60, 2.10, 1.45), (78, 1.60, 1.60)]


def grain(p):
    return np.tile([0.0, .10, -1.0], (len(p), 1))


def ray(i, q):
    a, l, back = RAYS[i]
    a = np.radians(a)
    out = V(np.cos(a), np.sin(a), 0)
    return V(0, .10, -.30) + out * (.55 + l * q) + V(0, 0, -back * q ** 1.5)


class Frill(Made):
    """Thin skin with two sides, hung between two ribs and drawn in between their tips."""

    def web(self, A, B, x, i, scallop=.20, sag=.14, nu=14, nv=17):
        s, t = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, nv), np.linspace(0, 1, nu)))
        at = i * 5.7 + (x > 0) * 31.3  # no two panels are torn alike, and neither are its two sides
        rag = np.abs(noise(np.stack([s * 7 + at, 0 * s, 0 * s], 1), 1.0, 4)) + .7 * np.abs(noise(np.stack([s * 19 + at, 0 * s, 0 * s], 1), 1.0, 9))
        rip = .30 * np.exp(-((s - .5 - .25 * np.sin(at)) / .05) ** 2) * (np.sin(at * 2.3) > -.3)
        reach = .93 * t * (1 - scallop * np.sin(np.pi * s) ** .8 - (.15 * rag + rip) * np.sin(np.pi * s) ** .35)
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
        # Darker beside a rib, and spotted toward its edge as a deep fish's fin is.
        spot = np.clip(noise(P, .16, 7) * 3 - .5, 0, 1) * np.clip(t * 2 - .5, 0, 1)
        c = c * (.62 + .5 * np.sin(np.pi * s) ** .6)[:, None] * (1 - .6 * spot)[:, None]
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
    s.add(ell((0, .05, 2.46), (.30, .20, .32)), SIDE, 'head', .18)
    s.add(curve([(0, .22, 2.30), (0, .40, 2.56), (0, .66, 2.58)], (.11, .075, .008), 6), SPAR, 'head', .05)                # a blade on its nose
    s.add(curve([(0, .02, 2.66), (0, -.10, 2.80), (0, -.26, 2.80)], (.10, .075, .012), 5), HORN, 'head', .05)           # and a beak under it
    s.add(cone((0, .52, .35), (0, .30, 1.95), .20, .12), BACK, 'head', .22)                             # its ridge
    s.add(curve([(.15, .38, 1.62), (.42, .49, 1.12), (.74, .55, .62), (.92, .62, -.10), (.96, .74, -.72)], (.05, .105, .125, .09, .015), 10, flat=((0, 1, 0), .8)), BACK, 'head', .11, sym=True)  # brows, drawn down to the nose
    for x, y, z, l in ((.50, .55, .98, .20), (.70, .60, .66, .30), (.84, .64, .28, .40), (.93, .70, -.12, .50)):      # and the thorns along them
        s.add(cone((x, y, z), (x + .10 * l / .3, y + .40 * l, z - .95 * l), .075, .008), SPAR, 'head', .035, sym=True)
    s.add(cone((.58, -.02, .55), (.76, -.06, -.30), .28, .26), SIDE, 'head', .22, sym=True)             # cheeks
    s.add(curve([(.36, -.07, 2.35), (.54, -.05, 1.3), (.70, -.10, .5)], (.07, .09, .08), 6), PALE, 'head', .07, sym=True)     # a lip
    s.add(ell((.17, .25, 2.46), (.11, .085, .17)), BACK, 'head', .08, sym=True)
    s.cut(ell((.21, .28, 2.60), (.060, .045, .12), rot(0, 24, 0)), .04, SOCKET, sym=True)
    s.cut(ell((.64, .31, .80), (.18, .125, .27), rot(0, 20, -20)), .05, SOCKET, sym=True)
    s.add(curve([(.44, .24, 1.16), (.68, .17, .84), (.80, .25, .46)], (.035, .055, .04), 6), SIDE, 'head', .05, sym=True)  # the lower lid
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

    rng = np.random.default_rng(5)                                                                      # barnacles, old ones, where it lies on the rocks
    for x, y, z in ((.62, .36, -.62), (-.70, .30, -.50), (.30, .50, 1.50), (-.52, .02, 1.20), (.80, .0, .15), (-.34, .66, -.30)):
        for _ in range(5):
            q = V(x, y, z) + rng.uniform(-.13, .13, 3)
            m, _g = s.normal(q[None], .03)
            q = q - m[0] * s.field(q[None])[0]
            s.add(cone(q, q + m[0] * rng.uniform(.04, .075), rng.uniform(.035, .055), .020), SHELLS, 'head', .008)

    def plated(p, n):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        top = np.interp(n[:, 1], (.05, .45, 1), (0, .24, .32)) * np.interp(z, (-1.5, -.4, .6, 1.9, 2.3), (1.15, 1, .72, .50, 0))
        side = np.interp(n[:, 0] * np.sign(p[:, 0]), (.35, .8), (0, .20)) * (z < .35) * (y > -.45)
        out = np.maximum(top, side)
        eye = ((x - .66) / .26) ** 2 + ((y - .30) / .20) ** 2 + ((z - .80) / .38) ** 2 < 1
        gill = (x > .6) & (np.abs(y + .08) < .34) & (z < -.35) & (z > -1.05)
        return np.where(eye | gill | (out < .085), 0, out)
    mail = Scutes('mail', s, plated, grain, (PLATE, PLATE_TIP), tris=6500, gap=.60, high=.8, soft=.05, ao=.9)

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
    for i, z in enumerate(np.linspace(2.66, .58, 16)):
        x = np.interp(z, [.6, 1.3, 2.2, 2.5, 2.7], [.58, .49, .33, .25, .09])
        l = (.20, .44, .30, .60, .26, .38, .22, .50, .28, .34, .20, .36, .22, .26, .18, .14)[i]
        teeth.add(curve([(x, -.12, z), (x * 1.04, -.12 - l * .55, z + .04), (x * .98, -.12 - l, z - .05)], (.044, .032, .004), 4), TOOTH, 'head', 0, sym=True)
    for i, z in enumerate(np.linspace(2.40, .60, 14)):
        x = np.interp(z, [.6, 1.3, 2.1, 2.4], [.46, .35, .23, .08])
        l = (.30, .54, .26, .36, .22, .44, .26, .32, .20, .34, .22, .24, .18, .14)[i]
        teeth.add(curve([(x, -.24, z), (x * 1.10, -.24 + l * .55, z + .05), (x * 1.04, -.24 + l, z - .04)], (.040, .030, .004), 4), TOOTH, 'jaw', 0, sym=True)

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
            w = lambda q: .052 * (1 - q) ** 1.2 + .006  # noqa: E731
            spars.add(cone(a, b, w(k / 6), w((k + 1) / 6)), SPAR, 'head', .02, sym=True)
    frill = Frill('frill', ao=.3)
    for x in (1, -1):
        for i in range(len(RAYS) - 1):
            frill.web(lambda q, i=i: ray(i, q), lambda q, i=i: ray(i + 1, q), x, i)

    eyes = Made('eyes', kind='face', ao=.2)
    for x in (1, -1):
        c, look = V(.615 * x, .30, .81), V(.80 * x, .05, .60)
        look = look / np.linalg.norm(look)
        # A dark ring, a hot middle, and a slit that stands up in it.
        for lo, hi, col in ((0, 4, SLIT), (3, 6, RIM), (5, 8, EYE)):
            prof = [(.0, -.02), (.13, .03), (.148, .09), (.136, .135), (.120, .158), (.098, .176), (.060, .190), (.0, .196)][lo:hi + (hi < 8)]
            eyes.lathe(c - look * .13, look, prof, col, 'head', seg=20)
        eyes.lathe(c - look * .13, look, [(.0, .204), (.040, .200), (.084, .184)][::-1], SLIT, 'head', seg=16, oval=(1.35, .26), up=V(0, 1, 0))

    weed = Made('weed', ao=.3)                                                                           # what hangs from a thing that has slept on the bottom
    for k, (x, y, z, l) in enumerate(((.84, 1.28, -1.4, 1.5), (1.05, 1.50, -1.95, 1.9), (-.70, 1.20, -1.05, 1.3), (-1.02, 1.50, -1.90, 2.1), (-1.28, 1.72, -1.38, 1.2), (1.24, .16, -1.3, 1.1), (-.95, .70, -.70, .9), (.90, 1.34, -1.5, .9))):
        side = np.sign(x)
        pts = [V(x, y, z), V(x + .12 * side, y - .30 * l, z - .10), V(x + .05 * side, y - .66 * l, z - .22 + .08 * np.sin(k)), V(x + .16 * side, y - l, z - .30)]
        weed.sweep(pts, [.050, .085, .065, .008], WEED if k % 3 else WEED_TIP, 'head', seg=5, n=10, thin=.18)
    return Character('tidewyrm', r, [s, mail, jaw, teeth, horns, spars, frill, weed, eyes], [], size=1.0)
