"""What the arcane makes of the player: a mountain of violet stone bound in steel, with amethyst grown out of its back and
shoulders and the same light running in its cracks. It stands on the Silt Warden's bones and moves as that does; it is seen
mostly from behind, so that is where the crystals are."""
import numpy as np

import siltwarden as gate
from build import Character
from rig import bake, ease, ease_in, ease_out, keys, rot, wave
from sdf import Shell, V, ball, box, cone, curve, ell, noise, plane
from siltwarden import SIDES, hewn, moves, rubble, skeleton, solid, tone

STONE, LIT, DIM, DEEP = '#6B6286', '#9C93B4', '#4C4464', '#1B1530'
STEEL, STEEL2 = '#8E969C', '#B9C1C6'
AMETHYST, AMETHYST2, HOT = '#8E3BE8', '#C98BFF', '#F6E6FF'
MATTER = {STEEL: 'steel', STEEL2: 'steel', '*': 'stone'}
APART = True
RUN_MPS, RUN_S, STANCE = 7.0, .64, .36
vars(gate).update(STONE=STONE, LIT=LIT, DIM=DIM, DEEP=DEEP)     # its helpers paint with these


class Gem(Shell):
    """What burns has no shade of its own: each face of a crystal is painted by the way it looks."""

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        n, _ = self.normal(p)
        f = np.clip(.5 + .5 * (n @ V(-.45, .70, .30)), 0, 1)[:, None]
        return np.clip(c * (.35 + 1.0 * f) + .10 * f ** 4, 0, 1), W


def crystal(a, d, ln, w, turn=0.0):
    """Six long sides and a point, standing on `a` along d."""
    a, d = V(a), V(d) / np.linalg.norm(d)
    x = np.cross(d, V(.31, .2, 1))
    x /= np.linalg.norm(x)
    y = np.cross(d, x)
    q = np.radians(np.arange(6) * 60 + turn)
    side = np.outer(np.cos(q), x) + np.outer(np.sin(q), y)
    side += np.outer(.10 * np.cos(q * 2 + turn), d)
    tip = side * .78 + d * np.array([.55, .72, .60, .80, .52, .68])[:, None]
    N = np.vstack([side, tip, -d[None]])
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    c = a + d * ln * .5
    s = np.r_[np.full(6, w), (d * ln * .5) @ tip.T / np.linalg.norm(tip, axis=1), ln * .5]
    out = solid(c, N, s, .004)
    out.radius = ln * .5 + w
    return out


def make():
    r, sh = skeleton(), []

    def stone(bone, tris, voxel, *items, knob=None):
        s = Shell(bone, voxel, tris, soft=.004, edge=.004, light=2.0)
        if knob:
            s.add(ball(r.at(bone), knob), DEEP, bone, .01)
        for i, rk in enumerate(items):
            s.add(rk, STONE, bone, .010)
            tone(s, rk, len(bone) * 17 + i * 5)
        s.paint(gate.Prim(lambda p: .20 - noise(p, .30, 17), r.at(bone), gate.BIG), DIM, .35, .40)
        sh.append(s)
        return s

    chest = stone('chest', 900, .017, rubble((0, 1.98, .02), (.62, .46, .46), 3, n=17, worn=.016), rubble((0, 2.34, -.18), (.60, .40, .40), 6, n=15, worn=.016),
                  rubble((.30, 1.72, .12), (.30, .24, .30), 9), rubble((-.30, 1.72, .12), (.30, .24, .30), 11), knob=.24)
    stone('spine', 200, .018, rubble((0, 1.46, -.03), (.36, .19, .30), 41), knob=.2)
    stone('hips', 280, .018, rubble((0, 1.17, -.03), (.44, .20, .33), 44, n=15))
    pads = {'_L': stone('pad_L', 420, .018, rubble((.88, 2.36, -.02), (.38, .34, .40), 21, n=16, worn=.014), rubble((1.06, 2.12, .02), (.24, .20, .28), 24)),
            '_R': stone('pad_R', 420, .018, rubble((-.84, 2.30, -.02), (.40, .36, .42), 34, n=16, worn=.014), rubble((-1.02, 2.06, .02), (.24, .20, .28), 37))}
    head = stone('head', 560, .012, hewn((0, 2.62, .36), (.205, .175, .20), 51, top=.84, bottom=.94, chips=4, bite=.03), hewn((0, 2.47, .43), (.165, .075, .15), 53, rot(6), top=1.05, chips=2, bite=.02, worn=.008))
    for x in (1, -1):
        head.add(hewn(V(x * .100, 2.70, .545), (.115, .038, .060), 51 + x, rot(10, x * 20, x * 13), chips=1, bite=.02, worn=.007), LIT, 'head', .008)
    head.cut(box((0, 2.625, .57), (.15, .040, .09), .012), .004, DEEP)
    fores = {}
    for side, x in SIDES:
        stone('arm' + side, 200, .018, rubble((x * .92, 1.84, -.02), (.20, .27, .21), 61 + x, rot(0, 0, x * 14)), knob=.17)
        fores[side] = stone('fore' + side, 420, .018, rubble((x * 1.02, 1.22, .02), (.29, .38, .30), 64 + x, rot(-12, 0, x * 3), n=16, worn=.014), knob=.16)
        c, q = V(x * 1.03, .66, .15), 1.16
        fist = [hewn(c + V(0, .05, -.05) * q, V(.225, .15, .20) * q, 71 + x, top=.90, chips=3)]
        for i, o in enumerate((-.155, 0.0, .155)):
            fist.append(hewn(c + V(o, 0, .17) * q, V(.071, .135, .095) * q, 72 + i, rot(-8), top=.9, chips=2, bite=.03, worn=.009))
            fist.append(hewn(c + V(o, -.165, .03) * q, V(.069, .080, .17) * q, 75 + i, chips=2, bite=.03, worn=.009))
        fist.append(hewn(c + V(-x * .235, -.06, .08) * q, V(.060, .09, .16) * q, 79, rot(-26, x * 8, 0), chips=2, bite=.03, worn=.009))
        stone('hand' + side, 520, .015, *fist, knob=.15)
        stone('thigh' + side, 200, .018, rubble((x * .33, .88, 0), (.23, .23, .25), 101 + x, rot(-8, 0, x * 8)), knob=.17)
        stone('shin' + side, 260, .018, rubble((x * .375, .46, 0), (.26, .25, .27), 105 + x, n=15), knob=.15)
        toes = [hewn((x * (.41 + dx), .10, z), (w, .10, .13), 111 + i, rot(0, x * (5 + dx * 60), 0), top=.86, chips=2, bite=.03) for i, (dx, z, w) in enumerate(((-.155, .30, .095), (.015, .335, .085), (.165, .29, .075)))]
        stone('foot' + side, 300, .016, hewn((x * .405, .135, .02), (.27, .135, .27), 117 + x, rot(0, x * 5, 0), top=.80, chips=3), *toes).keep(plane((0, .003, 0), (0, -1, 0)), .003)
    apron = stone('apron', 180, .016, hewn((0, .90, .31), (.19, .26, .055), 47, top=1.08, bottom=.80, chips=2, bite=.05))

    # --- Steel: a girdle, a band on each forearm and shin.
    band_ = {}
    for bone, c, half, R, n in (('hips', (0, 1.33, -.03), (.41, .060, .315), None, 340), ('fore_L', (1.045, 1.50, -.05), (.235, .060, .24), rot(-12, 0, 3), 200), ('fore_R', (-1.045, 1.50, -.05), (.235, .060, .24), rot(-12, 0, -3), 200),
                                ('fore_L', (.99, .96, .085), (.262, .050, .262), rot(-12, 0, 3), 200), ('fore_R', (-.99, .96, .085), (.262, .050, .262), rot(-12, 0, -3), 200),
                                ('shin_L', (.385, .27, -.01), (.262, .045, .272), rot(6, 0, 2), 160), ('shin_R', (-.385, .27, -.01), (.262, .045, .272), rot(6, 0, -2), 160)):
        g = band_.setdefault(bone, Shell('band_' + bone, .011, 0, soft=.004, edge=.006, light=1.6))
        g.tris += n
        g.add(hewn(c, half, 0, R, sides=10, chips=0, worn=.010), STEEL, bone, .002)
        M = np.eye(3) if R is None else R
        for y in (-1, 1):
            g.add(hewn(V(c) + M @ V(0, y * half[1] * .8, 0), (half[0] * 1.05, half[1] * .22, half[2] * 1.05), 0, R, sides=10, chips=0, worn=.006), STEEL2, bone, .002)
    band_['hips'].add(cone((0, 1.33, .28), (0, 1.33, .36), .125, .105), STEEL, 'hips', .004)
    sh += band_.values()

    # --- The light: crystals, and what runs in the cracks. Each is a groove in its stone with a bright cord laid along it.
    gem = Gem('crystals', .012, 2600, 'glow', edge=.01)
    for bone, a, d, ln, w in (
            ('lintel', (.05, 2.46, -.36), (.05, 1, -.42), 1.02, .125), ('lintel', (.30, 2.42, -.34), (.42, 1, -.38), .74, .098), ('lintel', (-.22, 2.42, -.36), (-.36, 1, -.42), .82, .105),
            ('lintel', (.17, 2.30, -.46), (.22, .62, -1), .56, .082), ('lintel', (-.10, 2.24, -.48), (-.12, .45, -1), .60, .088), ('lintel', (-.42, 2.34, -.34), (-.85, .75, -.55), .50, .072),
            ('pad_L', (.92, 2.52, -.06), (.30, 1, -.18), .68, .100), ('pad_L', (1.10, 2.44, .02), (.85, .85, .1), .50, .078), ('pad_L', (.86, 2.46, -.28), (.1, .7, -.8), .44, .070),
            ('pad_R', (-.88, 2.48, -.06), (-.35, 1, -.15), .78, .110), ('pad_R', (-1.06, 2.40, .06), (-.9, .75, .2), .52, .080), ('pad_R', (-.80, 2.42, -.30), (-.1, .7, -.8), .48, .074),
            ('fore_L', (1.24, 1.30, -.06), (1, .55, -.35), .40, .066), ('fore_L', (1.20, 1.14, -.14), (.8, .15, -.7), .32, .054), ('fore_R', (-1.24, 1.30, -.06), (-1, .55, -.35), .42, .068), ('fore_R', (-1.20, 1.14, -.14), (-.8, .15, -.7), .30, .052)):
        c = crystal(V(a) - V(d) / np.linalg.norm(d) * .10, d, ln + .10, w, 100 * a[0])
        gem.add(c, AMETHYST, bone, .002)
        e = V(a) + V(d) / np.linalg.norm(d) * ln
        gem.paint(ball(e, ln * .34), AMETHYST2, ln * .40)
        gem.paint(ball(e, ln * .10), HOT, ln * .25)
    sh.append(gem)

    light = Shell('light', .0085, 1700, 'glow', soft=.004, edge=.01)

    def vein(s, bone, way, *pts, w=.017):
        """A cord of light along the face of `s` that looks `way`."""
        way, out = V(way) / np.linalg.norm(way), []
        for p in pts:
            t = np.linspace(1.0, -1.0, 401)
            f = s.field(V(p) + t[:, None] * way)
            if (f < 0).any():
                out.append(V(p) + way * t[int(np.argmax(f < 0))])
        fine = np.interp(np.linspace(0, 1, 6), [0, .25, .7, 1], [.45, 1, .8, .12])
        s.cut(curve(out, tuple(w * 1.35 * fine), 5 * len(out)), .012, DEEP)
        light.add(curve([q - way * w * .35 for q in out], tuple(w * fine), 5 * len(out)), AMETHYST2, bone, .003)
    F, K = (0, .1, 1), (0, .15, -1)
    for way in (F, K):
        m = 1 if way is F else -1
        vein(chest, 'chest', way, (.02 * m, 2.24, 0), (.05 * m, 2.10, 0), (-.04 * m, 2.00, 0), (.03 * m, 1.86, 0), (-.02 * m, 1.74, 0), (.03 * m, 1.62, 0), w=.026)
        vein(chest, 'chest', way, (-.04 * m, 2.00, 0), (.12 * m, 2.03, 0), (.20 * m, 1.95, 0), (.34 * m, 2.02, 0), (.42 * m, 1.96, 0), (.54 * m, 2.02, 0))
        vein(chest, 'chest', way, (.05 * m, 2.10, 0), (-.12 * m, 2.15, 0), (-.20 * m, 2.07, 0), (-.34 * m, 2.14, 0), (-.46 * m, 2.06, 0))
        vein(chest, 'chest', way, (.03 * m, 1.86, 0), (-.12 * m, 1.83, 0), (-.20 * m, 1.90, 0), (-.32 * m, 1.82, 0), (-.44 * m, 1.86, 0))
        vein(chest, 'chest', way, (.20 * m, 1.95, 0), (.24 * m, 1.84, 0), (.20 * m, 1.75, 0), (.30 * m, 1.66, 0), w=.013)
    for side, x in SIDES:
        for z in (1, -1):
            vein(pads[side], 'pad' + side, (0, .15, z), (x * .66, 2.42, 0), (x * .76, 2.35, 0), (x * .84, 2.39, 0), (x * .94, 2.28, 0), (x * 1.02, 2.32, 0), (x * 1.12, 2.22, 0))
            vein(pads[side], 'pad' + side, (0, .15, z), (x * .84, 2.39, 0), (x * .87, 2.26, 0), (x * .81, 2.20, 0), (x * .86, 2.12, 0), w=.013)
            vein(fores[side], 'fore' + side, (x * .5, 0, z), (x * .98, 1.42, 0), (x * 1.04, 1.34, 0), (x * .97, 1.27, 0), (x * 1.05, 1.18, 0), (x * 1.0, 1.10, 0), (x * 1.04, 1.02, 0))
    vein(apron, 'apron', (0, 0, 1), (0, 1.09, .3), (.05, 1.01, .3), (-.03, .95, .3), (.04, .86, .3), (-.02, .79, .3), (.01, .72, .3), w=.014)
    light.add(ball((0, 1.33, .36), .078), AMETHYST2, 'hips', 0)
    light.paint(ball((0, 1.33, .43), .05), HOT, .04)
    sh.append(light)
    eyes = Shell('eyes', .0075, 160, 'glow', edge=.01)
    for x in (.080, -.080):
        eyes.add(ell((x, 2.622, .530), (.050, .024, .024), rot(0, x * 200, x * 150)), HOT, 'eyes', 0)
    sh.append(eyes)
    return Character('form-golem', r, sh, moves(r, more=lambda *tools: strides(r, *tools)), scale=.66, lift=0, size=1.9, extras={'walkMps': gate.WALK_MPS * .66, 'runMps': RUN_MPS * .66})


def strides(r, put, table, off, between, REST):
    """What the Silt Warden never does: run, leap and beat its chest."""
    def foot(phase):
        q, half = phase % 1.0, RUN_MPS * RUN_S * STANCE / 2
        if q < STANCE:
            u = q / STANCE
            return 0.0, half * (1 - 2 * u), keys(u, (0, -10), (.2, 0), (.7, 0), (1, 26, ease_in))
        u = (q - STANCE) / (1 - STANCE)
        return .46 * np.sin(np.pi * u ** .8), half * (-1 + 2 * ease(u)), keys(u, (0, 26), (.35, 50), (1, -10))

    def run(t):
        L, R = foot(t), foot(t + .5)
        turn, fly = wave(t, 1, .16), .5 - .5 * np.cos(4 * np.pi * (t - STANCE / 2))
        return put(table(hips=(.05 * wave(t, 1, .02), -.20 + .22 * fly, 0, 20, -11 * turn, 3 * wave(t, 1, .02)), spine=(8, 6 * turn, 0), chest=(10 - 3 * fly, 14 * turn, 0), head=(-26, -8 * turn, 0),
                         lintel=(0, 0, 0), apron=(-30 + 14 * wave(t, 2),), fL=(-.03, *L), fR=(.03, *R),
                         hL=(1.10, 1.02 + .16 * abs(turn), .40 - .85 * turn, -30 + 34 * turn, 0, 6), hR=(-1.10, 1.02 + .16 * abs(turn), .40 + .85 * turn, -30 - 34 * turn, 0, -6), pL=(.6, .1, -1), pR=(-.6, .1, -1)))

    def leap(t):
        k = wave(t, 1)
        return put(table(hips=(0, .06, 0, 8, 0, 2 * k), spine=(4, 0, 0), chest=(2, 0, 0), head=(4, 0, 0), apron=(-24,), fL=(.04, .34, .30, 14), fR=(-.04, .16, -.44, 40),
                         hL=(1.34, 1.95 + .06 * k, .42, -80, 0, 34), hR=(-1.34, 1.90 - .06 * k, .42, -80, 0, -34), pL=(1, -.2, -.4), pR=(-1, -.2, -.4)))
    IN = table(hips=(0, -.16, .02, 8, 0, 0), spine=(8, 0, 0), chest=(12, 0, 0), head=(-6, 0, 0), fL=(.10, 0, .06, 0), fR=(-.10, 0, -.06, 0), hL=(.36, 1.72, .84, -120, 0, 50), hR=(-.36, 1.78, .84, -120, 0, -50), pL=(1, -.1, .1), pR=(-1, -.1, .1))
    OUT = table(hips=(0, -.06, -.06, -8, 0, 0), spine=(-7, 0, 0), chest=(-14, 0, 0), head=(-20, 0, 0), fL=(.10, 0, .06, 0), fR=(-.10, 0, -.06, 0), hL=(1.72, 1.98, .28, -70, 0, 76), hR=(-1.72, 1.98, .28, -70, 0, -76), pL=(.3, -1, -.4), pR=(-.3, -1, -.4))

    def roar(t):
        """Both fists to the chest, twice, then flung wide."""
        half = off(IN, hL=(.42, .16, .10, 0, 0, 0), hR=(-.42, .16, .10, 0, 0, 0), chest=(-8, 0, 0))
        return put(between(t, (0, REST), (.14, half), (.22, IN, ease_in), (.32, half), (.40, IN, ease_in), (.56, OUT, ease_out), (.80, off(OUT, chest=(-3, 0, 0))), (1, REST)))
    return [bake(r, 'run', RUN_S, run, True), bake(r, 'leap', 1.0, leap, True), bake(r, 'roar', 1.3, roar)]
