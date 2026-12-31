"""The Orrery: a clockwork of the heavens that woke. At its heart a globe of night sky with two warm eyes, a sun turning behind it
and a new moon for a collar; about it three great rings, each on its own way, with their planets, and a pendulum of stars below.

It never touches the ground: the clips carry it `UP` metres over its feet. The rings are modelled flat, one within the other,
and every clip lays them where they belong (`wheel`), so nothing can meet: each keeps to its own distance from the heart."""
import numpy as np

from _rune import Floor, close, eyes, shut, unit
from build import Character
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, both, cone, curve, ell, noise, rot, srgb, torus, without

BRASS, BRASS2, ROSE, STEEL = '#B98A3E', '#D9B26A', '#FF8A5E', '#A9BEEE'
NIGHT, VIOLET, CYAN, MOON, MOON2 = '#2C4FD6', '#8440E6', '#1FB4EA', '#EEF2FF', '#BFCBF2'
SEA, LAND, EMBER, EMBER2, AMBER, AMBER2, JADE = '#1FA8E8', '#5FD67A', '#FF5A4A', '#FFB05A', '#F7A84A', '#FFE3A8', '#36D6A8'
IRIS, IRIS2, PUPIL, RIM = '#FFE27A', '#FF8A2A', '#1A1240', '#141A4C'
STAR, STAR2, ICE = '#FFD66B', '#FFF6D0', '#8CF1FF'
MATTER = {BRASS: 'gilt', BRASS2: 'gilt', ROSE: 'gilt', STEEL: 'gilt', NIGHT: 'smooth', VIOLET: 'smooth', CYAN: 'smooth', MOON: 'smooth', MOON2: 'smooth', '*': 'smooth'}

O = V(0, 1.93, 0)                 # the heart
UP = 1.05                         # how high its lowest star hangs over the ground
R0, R1, R2 = .965, 1.165, 1.375   # the rings
FACE = .52


class Sky(Shell):
    """The globe: night, with clouds of violet and sea-green light in it."""

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        sky = np.clip(1 - np.abs(c - srgb(NIGHT)).sum(1, keepdims=True) * 4, 0, 1)      # not on a lash
        q = p + .16 * np.stack([noise(p, .30, s) for s in (3, 4, 5)], 1)
        a = sky * np.clip(noise(q * [1, 1.9, 1], .34, 11) * 1.5 - .05, 0, 1)[:, None]
        b = sky * np.clip(noise(q * [1, 2.3, 1], .26, 17) * 1.7 - .35, 0, 1)[:, None]
        c = c * (1 - a) + srgb(VIOLET) * a
        c = c * (1 - .8 * b) + srgb(CYAN) * .8 * b
        return c, W


def band(R, wide, thick, worn=.006, marks=0, deep=.006, long_=.5):
    """A ring round the heart, lying flat: `wide` across (half), `thick` high (half), its upper and lower faces cut with marks."""
    def f(p):
        q = p - O
        rad = np.hypot(q[:, 0], q[:, 2])
        a, b = np.abs(rad - R) - wide + worn, np.abs(q[:, 1]) - thick + worn
        d = np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - worn
        if marks:
            t = np.arctan2(q[:, 2], q[:, 0]) / (2 * np.pi) * marks
            i = np.round(t)
            far = np.where(i % 5 == 0, 1.0, long_)
            cut = np.exp(-((t - i) * 2 * np.pi * R / marks / .0065) ** 2) * (np.abs(rad - R + wide * (1 - far)) < wide * far * .86)
            d = d + deep * cut
        return d
    return Prim(f, O, R + wide)


def sparkle(s, c, r, colour, bone, w=.20, six=True, turn=0.0):
    """A star: long points up, down and sideways, short ones between."""
    c = V(c)
    a = np.radians(turn)
    x, y = V(np.cos(a), np.sin(a), 0), V(-np.sin(a), np.cos(a), 0)
    s.add(ball(c, r * w * 1.25), STAR2, bone, 0)
    ways = [(x, .78), (-x, .78), (y, 1), (-y, 1)] + ([(V(0, 0, 1), .62), (V(0, 0, -1), .62)] if six else [])
    for d, k in ways:
        s.add(cone(c, c + d * r * k, r * w, r * .018), colour, bone, r * .10)
    for d in ((x + y), (x - y), (-x + y), (-x - y)):
        s.add(cone(c, c + unit(d) * r * .42, r * w * .75, r * .02), colour, bone, r * .08)


def gear(c, R, teeth, thick, holes, turn=0.0):
    """A cog facing Z."""
    c = V(c)

    def f(p):
        q = p - c
        rad, a = np.hypot(q[:, 0], q[:, 1]), np.arctan2(q[:, 1], q[:, 0]) + np.radians(turn)
        tooth = np.clip(np.cos(a * teeth) * 2.6, -1, 1)
        d = np.maximum(rad - R - R * .075 * tooth, np.abs(q[:, 2]) - thick)
        if holes:
            k = (a / (2 * np.pi) * holes) % 1.0 - .5
            h = np.hypot(rad - R * .56, k * 2 * np.pi / holes * R * .56) - R * .20
            d = np.maximum(d, -h)
        return d * .85
    return Prim(f, c, R * 1.1 + thick)


def ringat(R, deg, y=0.0):
    a = np.radians(deg)
    return O + V(R * np.cos(a), y, R * np.sin(a))


def make():
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('hips', 'root', O).joint('head', 'hips', O)
    (ball_, lids), hinge = eyes(O, .52, .375, .10, .655, .335, turn=17, open_=46, iris=IRIS, deep=IRIS2, rim=RIM, pupil=PUPIL, lid=NIGHT, lash=RIM, voxel=.0066, big=.82)
    lids.__class__ = Sky
    r.joint('lid_L', 'head', hinge, sym=True)
    r.joint('sun', 'head', O + V(0, 0, -.16))
    G = [O + V(0, -.02, -.50), O + V(.335, .245, -.47), O + V(-.300, .275, -.47)]
    for i, c in enumerate(G):
        r.joint(f'gear{i}', 'head', c)
    for n in ('ring0', 'ring1', 'frame'):
        r.joint(n, 'hips', O)
    r.joint('beads', 'frame', O)
    foot = O - V(0, R2, 0)
    # The frame is modelled flat like the rings; what hangs from it is modelled where it hangs.
    P = [foot + V(0, -.02, 0), foot + V(0, -.16, 0), foot + V(0, -.33, 0)]
    r.chain('pend', 'hips', P, (.42, .10, 4))
    for side, x in (('_L', 1), ('_R', -1)):
        r.joint('chime0' + side, 'hips', O + V(x * R2 * np.sin(np.radians(24)), -R2 * np.cos(np.radians(24)) - .02, 0))
        r.joint('chime1' + side, 'chime0' + side, O + V(x * R2 * np.sin(np.radians(24)), -R2 * np.cos(np.radians(24)) - .15, 0))
        r.springs += [('chime0' + side, .36, .10, 4), ('chime1' + side, .30, .10, 4)]
    sh = []

    # --- The heart.
    globe = Sky('globe', .015, 1300, soft=.004, ao=.35)
    globe.add(ball(O, FACE), NIGHT, 'head', 0)
    smile = Shell('smile', .0068, 260, soft=.004, light=1.4)
    pts = [O + FACE * 1.004 * unit(V(x, y, 1)) for x, y in ((-.200, -.150), (-.125, -.245), (0, -.285), (.125, -.245), (.200, -.150))]
    smile.add(curve(pts, (.011, .0165, .018, .0165, .011), 12), BRASS2, 'head', 0)
    for e in (pts[0], pts[-1]):
        smile.add(ball(e, .021), BRASS2, 'head', .006)
    moon = Shell('moon', .013, 900, soft=.004, edge=.03, ao=.5)
    cres = without(ell(O + V(0, -.085, .035), V(.735, .720, .170)), Prim(lambda p: np.hypot(p[:, 0], p[:, 1] - O[1] - .150) - .640, O, 9))
    pits = [(ball(O + V(np.cos(np.radians(a)) * k, np.sin(np.radians(a)) * k - .085, .035 + z), w)) for a, k, z, w in ((-70, .640, .190, .075), (-98, .610, .200, .055), (-118, .650, .180, .070), (-48, .650, .165, .050), (-138, .650, .160, .045), (-84, .670, .185, .036))]
    moon.add(cres, MOON, 'head', 0)
    for c in pits:
        moon.cut(c, .02, MOON2)
    for x in (1, -1):                                                  # its horns are capped, each with a bead
        moon.add(ball(O + V(x * .668, .155, .035), .036), BRASS2, 'head', .012)
    sun = Shell('sun', .012, 1500, soft=.004, edge=.006, light=1.4)
    s0 = O + V(0, 0, -.16)
    sun.add(torus(s0, .560, .034, axis=(0, 0, 1)), BRASS, 'sun', 0)
    for i in range(16):
        a = np.radians(i * 22.5)
        d, t = V(np.cos(a), np.sin(a), 0), V(-np.sin(a), np.cos(a), 0)
        if i % 2:                                                      # a flame
            sun.add(curve([s0 + d * .57, s0 + d * .67 + t * .026, s0 + d * .75 - t * .022, s0 + d * .845 + t * .010], (.040, .032, .020, .006), 7, flat=((0, 0, 1), .55)), ROSE, 'sun', .01)
        else:                                                          # a blade
            sun.add(cone(s0 + d * .56, s0 + d * .885, .060, .007, flat=((0, 0, 1), .48)), BRASS2, 'sun', .01)
    sh += [globe, smile, ball_, lids, moon, sun]

    # --- The works, at its back.
    works = Shell('works', .0105, 2300, soft=.004, edge=.006, light=1.5)
    works.add(gear(G[0], .300, 18, .026, 6), BRASS, 'gear0', 0).add(ell(G[0] + V(0, 0, -.02), V(.060, .060, .055)), BRASS2, 'gear0', .01)
    works.add(gear(G[1], .150, 9, .024, 4, 10), ROSE, 'gear1', 0).add(ell(G[1] + V(0, 0, -.02), V(.036, .036, .045)), BRASS2, 'gear1', .008)
    works.add(gear(G[2], .165, 9, .024, 4, 4), STEEL, 'gear2', 0).add(ell(G[2] + V(0, 0, -.02), V(.038, .038, .045)), BRASS2, 'gear2', .008)
    axle = Shell('axle', .010, 160, soft=.004)
    for c, w in zip(G, (.034, .024, .024)):
        axle.add(cone(O + (c - O) * .75, c, w), BRASS, 'head', 0)
    sh += [works, axle]

    # --- The rings.
    a = Shell('ring0', .0120, 2200, soft=.004, edge=.006, light=1.5)
    a.add(band(R0, .048, .021, .018, marks=24, deep=.003), BRASS, 'ring0', 0)
    b = Shell('ring1', .0125, 2000, soft=.004, edge=.006, light=1.5)
    b.add(band(R1, .052, .019, .016, marks=36, deep=.004), ROSE, 'ring1', 0)
    lips = Shell('lips', .0085, 1700, soft=.004, light=1.5)             # apart: a wide flat face and a fine edge cannot share one budget
    for w in (-.050, .050):
        lips.add(band(R1 + w, .0125, .0265, .0115), BRASS2, 'ring1', 0)
    f = Shell('frame', .0145, 2200, soft=.004, edge=.006, light=1.5)
    f.add(band(R2, .024, .060, .008), BRASS, 'frame', 0)
    f.add(band(R2 + .012, .0285, .016, .005), BRASS2, 'frame', 0)
    for i in range(24):
        c = ringat(R2 + .038, 15 * i + 7.5)
        f.add(ball(c, .021), BRASS2, 'frame', .004)
    # Flat, +Z is what stands up once the frame is hung: four stars at its quarters, the tallest on top.
    for deg, ln in ((0, .095), (180, .095), (90, .13)):
        c, d = ringat(R2, deg), unit(ringat(1, deg) - O)
        f.add(cone(c, c + d * ln, .038, .018), BRASS2, 'frame', .012)
    f.add(ball(ringat(R2 + .015, -90), .046), BRASS2, 'frame', .01)

    worlds = Shell('worlds', .0098, 1700, soft=.004, edge=.012, ao=.35)
    mounts = Shell('mounts', .0095, 500, soft=.004, light=1.4)

    def world(bone, R, deg, w, colour, *paints):
        c = ringat(R, deg)
        worlds.add(ball(c, w), colour, bone, 0)
        for prim, col, fe in paints:
            worlds.paint(both(ball(c, w * 1.2), prim(c)), col, fe)
        t = unit(np.cross(c - O, (0, 1, 0)))
        for k in (1, -1):                                              # held in a collar, as a jewel is
            mounts.add(torus(c + t * k * w * .88, w * .42, .011, axis=t), BRASS2, bone, 0)
        return c
    blot = lambda sc, sd, cut: (lambda c: Prim(lambda p: (cut - noise(p - c + 7.3 * sd, sc, sd)) * .05, c, 9))  # noqa: E731
    stripe = lambda n, ph=0.0: (lambda c: Prim(lambda p: .012 * np.cos((p[:, 1] - c[1]) * n + ph + 1.2 * noise(p, .07, 5)), c, 9))  # noqa: E731
    world('ring0', R0, 62, .134, SEA, (blot(.085, 3, .12), LAND, .010), (lambda c: Prim(lambda p: .105 - np.abs(p[:, 1] - c[1]), c, 9), MOON, .02))
    world('ring0', R0, 188, .092, EMBER, (blot(.05, 8, .15), EMBER2, .012))
    world('ring0', R0, 300, .110, '#B77BFF', (stripe(75), '#F1D9FF', .016))
    big = world('ring1', R1, 80, .135, AMBER, (stripe(70), AMBER2, .016), (stripe(38, 2.0), '#E8743A', .02))
    world('ring1', R1, 205, .090, JADE, (blot(.05, 5, .1), '#C9FFE0', .012))
    world('ring1', R1, 318, .078, MOON, (blot(.04, 9, .1), MOON2, .012))
    halo = torus(big, .195, .019, axis=(.35, 1, .2))
    belt = Shell('belt', .0085, 420, soft=.004, light=1.4)
    belt.add(halo, AMBER2, 'ring1', 0)
    sh += [a, b, lips, f, worlds, mounts, belt]

    # --- What shines: stars in the globe, letters round the second ring, the frame's own stars and the ones that run on it.
    lamp = Shell('stars', .0072, 2300, 'glow', soft=.004, ao=0)
    rng = np.random.default_rng(12)
    for i in range(46):
        d = unit(rng.normal(size=3))
        if d[2] > .45 and abs(d[0]) < .72 and -.45 < d[1] < .55:       # not in its eyes
            continue
        lamp.add(ball(O + d * (FACE + .001), rng.choice([.0085, .0115, .017], p=[.5, .35, .15])), STAR2 if i % 3 else ICE, 'head', 0)
    for i in range(18):
        c = ringat(R1, 20 * i + 10)
        d = unit(c - O)
        t = V(-d[2], 0, d[0])
        for y in (-.0165, .0165):
            m = c + V(0, y, 0)
            if i % 3 == 0:
                for u, v in ((1, 1), (1, -1)):
                    lamp.add(cone(m + (d * u + t * v) * .025, m - (d * u + t * v) * .025, .0075), ICE, 'ring1', 0)
            elif i % 3 == 1:
                lamp.add(cone(m + d * .032, m - d * .032, .0075), ICE, 'ring1', 0).add(cone(m + t * .030, m + t * .030 + d * .024, .007), ICE, 'ring1', 0)
            else:
                lamp.add(torus(m, .0245, .0070), ICE, 'ring1', 0)
    # The frame lies flat in the sculpture, so its stars' points turn with it.
    flat = Shell('finials', .0072, 1500, 'glow', soft=.004, ao=0)
    for deg, w in ((90, .200), (0, .120), (180, .120)):
        c = ringat(R2 + (.185 if deg == 90 else .150), deg)
        x, z = unit(ringat(1, deg) - O), V(0, 1, 0)
        t = np.cross(z, x)
        flat.add(ball(c, w * .24), STAR2, 'frame', 0)
        for d, k in ((x, 1), (-x, .85), (t, .78), (-t, .78), (z, .5), (-z, .5)):
            flat.add(cone(c, c + d * w * k, w * .20, w * .018), STAR, 'frame', w * .10)
        for d in (x + t, x - t, -x + t, -x - t):
            flat.add(cone(c, c + unit(d) * w * .42, w * .15, w * .02), STAR, 'frame', w * .08)
    for i in range(3):
        c = ringat(R2, 120 * i + 30)
        flat.add(ball(c, .092), ICE, 'beads', 0)
        flat.paint(ball(c + V(0, .05, 0), .07), '#D8FCFF', .05, .7)
    # The pendulum: a star, on a rod, and a chime at each side.
    hang = Shell('hang', .0085, 700, soft=.02, light=1.4)
    hang.add(torus(P[0] + V(0, .0, 0), .034, .010, axis=(0, 0, 1)), BRASS2, 'pend0', 0)
    hang.add(cone(P[0] + V(0, -.03, 0), P[1], .0125), BRASS, 'pend0', 0).add(ball(P[1], .026), BRASS2, 'pend1', .004).add(cone(P[1], P[2] + V(0, .06, 0), .0125), BRASS, 'pend1', 0)
    hang.add(torus(P[2] + V(0, .02, 0), .082, .013, axis=(0, 0, 1)), BRASS2, 'pend2', 0)
    sparkle(lamp, P[2] + V(0, .02, 0), .245, STAR, 'pend2', .20)
    for side, x in (('_L', 1), ('_R', -1)):
        c0, c1 = r.at('chime0' + side), r.at('chime1' + side)
        hang.add(torus(c0, .026, .0085, axis=(0, 0, 1)), BRASS2, 'chime0' + side, 0).add(cone(c0 - V(0, .025, 0), c1, .010), BRASS, 'chime0' + side, 0)
        sparkle(lamp, c1 - V(0, .085, 0), .115, ICE, 'chime1' + side, .22)
    sh += [hang, lamp, flat]
    ex = {'walkMps': 1.2, 'runMps': 4.2}
    return Character('creature-orrery', r, sh, turning(r, Floor(r, [globe, moon])), scale=1.0, lift=-.6, size=1.5, extras=ex)


# --- Moves. A ring is laid by (tilt toward you, tilt to its left, how far round it leans, how far round it has turned, ahead).
REST = {'ring0': (24, 6, 0, 0, 0), 'ring1': (58, 0, 35, 0, 0), 'frame': (-90, 0, 0, 0, 0)}


def turning(r, floor):
    def wheel(p, n, tx, tz, lean, spin, ahead=0.0, move=(0, 0, 0)):
        p.R[r.i(n)] = rot(0, lean, 0) @ rot(tx, 0, tz) @ rot(0, spin, 0)
        p.T[r.i(n)] = V(0, 0, ahead) + V(move)

    def show(turn=0.0, x=0, y=0, z=0, rx=0, ry=0, rz=0, face=(0, 0, 0), lids=0.0, rings=None, gears=None, sway=0.0, beads=None, move=None):
        """turn: how many whole turns the clip has given the first ring; the rest follow it by their gearing."""
        p = Pose(r)
        p.move('hips', x, UP + y, z).rot('hips', rx, ry, rz).rot('head', *face)
        close(p, 84 * lids, 17)
        g = 360 * turn if gears is None else gears
        p.rot('sun', z=-g / 4 if gears is None else -g)
        p.rot('gear0', z=g).rot('gear1', z=-2 * g).rot('gear2', z=-2 * g)
        lay = {'ring0': (24, 6, 0, -360 * turn, 0), 'ring1': (58, 0, 35 + 360 * turn, 360 * turn, 0), 'frame': (-90, 0, 5 * np.sin(2 * np.pi * turn), 0, 0)}
        lay.update(rings or {})
        for n, a in lay.items():
            wheel(p, n, *a, *(() if move is None else ((0,) if len(a) < 5 else ()) + (move.get(n, (0, 0, 0)),)))
        if move is None:                                               # what hangs from the frame goes where it goes
            for n in ('pend0', 'chime0_L', 'chime0_R'):
                p.move(n, z=lay['frame'][4])
        p.rot('beads', y=120 * turn if beads is None else beads)
        for i in range(3):
            p.rot(f'pend{i}', x=-rx * (.75 if i == 0 else 0), z=sway * (1 - .25 * i))
        for s in ('_L', '_R'):
            p.rot('chime0' + s, x=-rx * .75, z=1.2 * sway).rot('chime1' + s, z=.5 * sway)
        return p

    def idle(t):
        look = keys(t, (.14, 0), (.24, 1, ease), (.42, 1), (.54, -1, ease), (.72, -1), (.84, 0, ease))
        return show(t, y=.07 * wave(t, 2), rz=1.6 * wave(t, 1), face=(3 * wave(t, 2, .2), 13 * look, 6 * wave(t, 1, .1)), lids=shut(t, .20, .50, .53, .88, wide=.016), sway=7 * wave(t, 2, .1))

    def drift(t):
        return show(t, y=.06 * wave(t, 2), rx=7 + 1.5 * wave(t, 2, .2), rz=3 * wave(t, 1), face=(-4, 4 * wave(t, 1, .2), 3 * wave(t, 1, .1)), lids=shut(t, .60, wide=.02), sway=8 * wave(t, 2, .1))

    def surge(t):
        return show(t, y=.05 * wave(t, 1), rx=20 + 2 * wave(t, 1, .2), rz=3 * wave(t, 1, .3), face=(-13, 0, 2 * wave(t, 1)), sway=5 * wave(t, 1), rings={'ring1': (58, 0, 35 + 360 * t, 720 * t, 0)})

    # Aimed: every ring square to what it faces, one behind another, like the barrel of a telescope.
    AIM = {'ring0': (90, 0, 0, 0, .02), 'ring1': (90, 0, 0, 0, -.12), 'frame': (-90, 0, 0, 0, -.22)}
    mix = lambda a, b, k: tuple(np.array(a) * (1 - k) + np.array(b) * k)  # noqa: E731

    def windup(t):
        k, s = ease(t / .8), 360 * ease_in(t, 1.8)
        rings = {n: mix(REST[n] if n != 'ring1' else (58, 0, 35, 0, 0), AIM[n], k) for n in AIM}
        rings['ring0'] = (*rings['ring0'][:3], -s, rings['ring0'][4])
        rings['ring1'] = (*rings['ring1'][:3], s, rings['ring1'][4])
        return show(0, y=.10 * k, z=-.34 * k, rx=-7 * k, face=(3 * k, 0, 0), rings=rings, gears=360 * ease_in(t), lids=.30 * k, sway=3 * wave(t, 3) * k, beads=120 * ease_in(t))

    def strike(t):
        """The rings run out ahead of it, the smallest furthest, and the light goes down them."""
        fire = keys(t, (0, 0), (.16, 1, ease_out), (.34, .92), (.62, .1, ease), (.72, 0), (1, 0))
        home = ease((t - .45) / .55)
        s = 360 * (1 + 2 * ease_out(t, 2.2))
        out = {'ring0': 1.25, 'ring1': .85, 'frame': .42}
        rings = {}
        for n in AIM:
            a = mix(AIM[n], REST[n], home)
            rings[n] = (*a[:3], {'ring0': -s, 'ring1': s, 'frame': 0}[n], a[4] + out[n] * fire)
        lunge = keys(t, (0, -.34), (.16, .30, ease_out), (.34, .26), (1, 0, ease))
        return show(0, y=.10 * (1 - ease(t / .5)), z=lunge, rx=keys(t, (0, -7), (.16, 9, ease_out), (.40, 5), (1, 0, ease)), face=keys(t, (0, V(3, 0, 0)), (.16, V(-5, 0, 0)), (1, V(0, 0, 0))), rings=rings, gears=720 * ease_out(t),
                    lids=keys(t, (0, .30), (.10, 0), (.16, 0), (.24, .55), (.45, 0)), beads=120 + 240 * ease_out(t), sway=0)

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.5, -.3, ease), (.78, .12, ease), (1, 0, ease))
        rings = {'ring0': (24 - 34 * e, 6 + 26 * e, 0, 50 * e, 0), 'ring1': (58 + 26 * e, -22 * e, 35 + 30 * e, -60 * e, 0), 'frame': (-90 + 10 * e, 0, 14 * e, 0, 0)}
        return show(0, y=-.06 * e, z=-.22 * e, rx=-10 * e, rz=8 * e, face=(-10 * e, 14 * e, 12 * e), rings=rings, gears=-60 * e, lids=keys(t, (0, 0), (.12, 1), (.55, 1), (.8, 0)), beads=-30 * e, sway=-14 * e)

    LOW = .800                                                  # the globe rests in its moon, the moon on the grass

    def death(t):
        """It runs down. The rings come loose one after another, ring on the ground like coins, and lie about it; the eyes close last."""
        fall = keys(t, (.06, 0), (.52, 1, ease_in), (.60, .96, ease_out), (.68, 1, ease_in), (1, 1))
        rings, move = {}, {}
        for n, at, y0, x0, z0 in (('frame', .50, .050, 0, -.02), ('ring1', .60, .030, .05, .03), ('ring0', .68, .020, -.04, .02)):
            k = keys(t, (.08, 0), (at, 1, ease_in), (1, 1))
            ring_ = 9 * np.exp(-9 * max(0, t - at)) * np.sin(46 * max(0, t - at)) * (t > at) * (1 - ease((t - .85) / .15))
            to = (0, 0, 0, 0, 0)
            a = np.array(mix(REST[n], to, k))
            a[0] += abs(ring_)
            a[3] = (80 if n != 'frame' else 0) * k
            rings[n] = tuple(a)
            high = O[1] + (UP * (1 - fall) - (O[1] - LOW) * fall)      # the heart, now
            size = {'ring0': R0, 'ring1': R1, 'frame': R2}[n]
            want = y0 + size * np.sin(np.radians(abs(ring_)))
            move[n] = (x0 * k, (want - high) * k, z0 * k)
        p = show(0, y=-(UP + O[1] - LOW) * fall, face=(-16 * fall, 0, 5 * fall), rings=rings, gears=200 * ease_out(t), lids=keys(t, (.55, 0), (.86, 1, ease), (1, 1)), beads=60 * ease_out(t), move=move)
        # The pendulum lies down before the globe does.
        lie = keys(t, (.10, 0), (.50, 1, ease_in), (1, 1))
        high = p.world('hips')[1][1]
        for n, x, z in (('pend0', .10, .95), ('chime0_L', .75, .62), ('chime0_R', -.75, .62)):
            i = r.i(n)
            p.T[i] = (V(x, .05 - high, z) - (r.at(n) - O)) * lie
            p.R[i] = rot(0, 20 * x * lie, 0) @ rot(-88 * lie, 0, 0) @ rot(0, 0, 0)
        return p

    def joy(t):
        """It bounces on the air, shuts its eyes, and everything it has goes round."""
        up = abs(np.sin(2 * np.pi * t))
        return show(t, y=.26 * up, ry=10 * wave(t, 1), rz=7 * wave(t, 1, .25), face=(-6 * up, 0, 13 * wave(t, 1, .1)), lids=1.0, sway=16 * wave(t, 2, .2),
                    rings={'ring0': (24 + 10 * wave(t, 1), 6, 0, -360 * t, 0), 'ring1': (58, 0, 35 + 360 * t, 360 * t, 0)})

    def sleep(t):
        """The sky at rest: low over the grass, every ring come level about it, and one star still going round."""
        b = wave(t, 1)
        flat = {n: tuple(v) for n, v in (('ring0', (8, 0, 0, 0, 0)), ('ring1', (5, 0, 35, 0, 0)), ('frame', (0, 0, 0, 0, 0)))}
        return show(0, y=-.42 * (UP + O[1] - .8) + .035 * b, rx=4, rz=1.5 * b, face=(17 + 1.5 * b, 0, 5), rings=flat, lids=1.0, sway=2 * b, beads=120 * t)

    def graze(t):
        """It reads the ground as others read the sky: down close, its face bent to it, the rings turning over as it goes from one thing to the next."""
        s = keys(t, (0, 0), (.14, 1, ease), (.42, 1), (.58, -1, ease), (.86, -1), (1, 0, ease))
        return show(t, y=-.30 * (UP + O[1] - .8) + .03 * wave(t, 2), rx=9, face=(24 + 2 * wave(t, 2), 17 * s, 7 * s), lids=max(.18, shut(t, .16, .60, wide=.018)), sway=5 * wave(t, 2, .1))
    return [bake(r, 'idle', 7.0, idle, True), bake(r, 'walk', 4.0, drift, True), bake(r, 'run', 2.0, surge, True), bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.2, death), bake(r, 'joy', 1.2, joy, True),
            bake(r, 'sleep', 6.0, sleep, True), bake(r, 'graze', 7.0, graze, True)]
