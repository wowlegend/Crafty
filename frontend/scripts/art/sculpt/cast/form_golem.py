"""What the arcane makes of the player: a mountain of grey stone bound in steel, split open at the heart like a geode, with
amethyst grown out of its back and shoulders and the light of its heart running out in cracks. It stands on the Silt Warden's
bones and moves as that does; it is seen mostly from behind, so that is where the crystals are."""
import numpy as np

import siltwarden as gate
from _ice import Ice
from build import Character
from rig import rot
from sdf import Prim, Shell, V, ball, both, box, cone, ell, noise, plane
from siltwarden import SIDES, hewn, rubble, skeleton, tone

STONE, LIT, DIM, DEEP = '#9A9CAB', '#CBCDD6', '#6E7085', '#17112B'
STEEL, STEEL2 = '#8E969C', '#B9C1C6'
ROOT, AMETHYST, CLEAR, POINT = '#5B28B8', '#A25AF2', '#CFA6FF', '#F2E6FF'      # a crystal from the stone to its point
AGATE, AGATE2 = '#DCD2EC', '#7A56B8'                                            # the bands about the heart
EMBER, LIGHT, HOT = '#5A14B8', '#A95CFF', '#F3E4FF'                             # what glows, from its edge to its core
MATTER = {STEEL: 'steel', STEEL2: 'steel', ROOT: 'ice', AMETHYST: 'ice', CLEAR: 'ice', POINT: 'ice', AGATE: 'smooth', AGATE2: 'smooth', '*': 'stone'}
APART = True
SHINE, GLOW_FINE = 2.4, 2
RUN_MPS = 7.0
vars(gate).update(STONE=STONE, LIT=LIT, DIM=DIM, DEEP=DEEP)     # its helpers paint with these


def make():
    r, sh = skeleton(), []

    def stone(bone, tris, voxel, *items, knob=None):
        s = Shell(bone, voxel, tris, soft=.004, edge=.004, light=2.0)
        if knob:
            s.add(ball(r.at(bone), knob), DEEP, bone, .01)
        for i, rk in enumerate(items):
            s.add(rk, STONE, bone, .010)
            tone(s, rk, len(bone) * 17 + i * 5)
        s.paint(Prim(lambda p: .20 - noise(p, .30, 17), r.at(bone), gate.BIG), DIM, .35, .40)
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

    # --- Amethyst: lit by the day like any stone, clear toward its points.
    gem = Ice('crystals', .010, 4200, edge=.006, soft=.008)
    for bone, a, d, ln, w in (
            ('lintel', (.05, 2.46, -.36), (.05, 1, -.42), 1.02, .140), ('lintel', (.30, 2.42, -.34), (.42, 1, -.38), .74, .105), ('lintel', (-.22, 2.42, -.36), (-.36, 1, -.42), .82, .112),
            ('lintel', (.17, 2.30, -.46), (.22, .62, -1), .56, .088), ('lintel', (-.10, 2.24, -.48), (-.12, .45, -1), .60, .094), ('lintel', (-.42, 2.34, -.34), (-.85, .75, -.55), .50, .078),
            ('lintel', (.18, 2.50, -.30), (.16, 1, -.10), .46, .062), ('lintel', (-.08, 2.50, -.26), (-.12, 1, .0), .36, .054), ('lintel', (.44, 2.28, -.38), (.75, .5, -.8), .36, .058),
            ('lintel', (.04, 2.10, -.48), (.1, .15, -1), .32, .060), ('lintel', (-.28, 2.16, -.46), (-.45, .2, -1), .36, .060), ('lintel', (.30, 2.12, -.46), (.5, .1, -1), .30, .052),
            ('pad_L', (.92, 2.52, -.06), (.30, 1, -.18), .68, .108), ('pad_L', (1.10, 2.44, .02), (.85, .85, .1), .50, .084), ('pad_L', (.86, 2.46, -.28), (.1, .7, -.8), .44, .074),
            ('pad_L', (1.02, 2.50, -.20), (.6, .9, -.5), .34, .052), ('pad_L', (.78, 2.54, .02), (-.1, 1, .2), .30, .048),
            ('pad_R', (-.88, 2.48, -.06), (-.35, 1, -.15), .78, .118), ('pad_R', (-1.06, 2.40, .06), (-.9, .75, .2), .52, .086), ('pad_R', (-.80, 2.42, -.30), (-.1, .7, -.8), .48, .078),
            ('pad_R', (-1.02, 2.44, -.22), (-.6, .8, -.6), .34, .052), ('pad_R', (-.74, 2.50, .04), (.1, 1, .25), .30, .046),
            ('fore_L', (1.24, 1.30, -.06), (1, .55, -.35), .40, .072), ('fore_L', (1.20, 1.14, -.14), (.8, .15, -.7), .32, .058), ('fore_L', (1.20, 1.42, -.02), (.9, .9, .0), .24, .044),
            ('fore_R', (-1.24, 1.30, -.06), (-1, .55, -.35), .42, .074), ('fore_R', (-1.20, 1.14, -.14), (-.8, .15, -.7), .30, .056), ('fore_R', (-1.20, 1.42, -.02), (-.9, .9, .0), .26, .044)):
        gem.grow(bone, a, d, ln, w, 100 * a[0], base=ROOT, mid=AMETHYST, end=POINT)
        gem.paint(ball(V(a) + V(d) / np.linalg.norm(d) * ln * .72, ln * .16), CLEAR, ln * .30)

    # --- Its heart: the chest has split, and inside it is a geode, banded at the lip, every crystal pointing at the middle.
    light = Shell('light', .0085, 2600, 'glow', soft=.004, edge=.008)
    at, half = V(.01, 1.97, .50), V(.27, .25, .27)
    torn = lambda p: ell(at, half, rot(0, 0, -16))(p) + .045 * noise(p, .16, 301) + .020 * noise(p, .05, 302)  # noqa: E731
    front = plane((0, 0, .18), (0, 0, -1))
    for off, colour in ((.075, AGATE2), (.055, AGATE), (.034, AGATE2), (.022, AGATE)):
        chest.paint(both(Prim(lambda p, off=off: torn(p) - off, at, .6), front), colour, .008, .92)
    chest.cut(Prim(torn, at, .6), .012, ROOT)
    rng = np.random.default_rng(7)
    for i in range(46):
        h, a = 1 - (i + .5) / 46 * 1.05, i * 2.39996
        n = V(np.cos(a) * np.sqrt(1 - min(1, h * h)), np.sin(a) * np.sqrt(1 - min(1, h * h)), -h)
        root = at + half * n * .98
        ln, w = rng.uniform(.09, .17), rng.uniform(.022, .036)
        way = (at + V(0, 0, .10) - root) + rng.normal(0, .05, 3)
        if h < .28:                                                         # the ones at the lip take the daylight
            gem.grow('chest', root, way, ln * .8, w, 40 * i, base=ROOT, mid=AMETHYST, end=POINT)
        else:
            way = way / np.linalg.norm(way)
            light.add(cone(root - way * .03, root + way * ln, w, w * .25), LIGHT, 'chest', .003)
            light.paint(ball(root + way * ln, ln * .30), HOT, ln * .5)
    light.add(ell(at - V(0, 0, .215), (.15, .14, .03)), EMBER, 'chest', .01)

    # --- And the light that runs from it, in cracks: each breaks at every step, forks, and dies away to a hair.
    def crack(s, bone, way, a, b, w=.016, forks=2, seed=0):
        """A crack in the face of `s` that looks `way`, from a to b."""
        r_, way = np.random.default_rng(seed), V(way) / np.linalg.norm(way)
        a, b = V(a), V(b)
        ln = np.linalg.norm(b - a)
        pts, j = [a, b], .17 * ln
        while len(pts) < 9:
            out = [pts[0]]
            for q0, q1 in zip(pts, pts[1:]):
                t = np.cross(way, q1 - q0)
                out += [(q0 + q1) / 2 + t / (np.linalg.norm(t) + 1e-9) * r_.uniform(.35, 1) * r_.choice((-1, 1)) * j, q1]
            pts, j = out, j * .55
        on = []
        for p in pts:
            t = np.linspace(1.0, -1.0, 401)
            f = s.field(p + t[:, None] * way)
            if (f < 0).any():
                on.append(p + way * t[int(np.argmax(f < 0))])
        on = [q for i, q in enumerate(on) if i == 0 or np.linalg.norm(q - on[i - 1]) < .5 * ln]
        if len(on) < 3:
            return
        fine = np.linspace(1, .10, len(on)) * r_.uniform(.65, 1.15, len(on))
        for q0, q1, w0, w1 in zip(on, on[1:], fine * w, fine[1:] * w):
            s.cut(cone(q0, q1, w0 * 1.7, w1 * 1.7), .008, DEEP)
            light.add(cone(q0 - way * w0 * .7, q1 - way * w1 * .7, w0, w1), LIGHT, bone, .002)
        light.paint(ball(on[0], ln * .22), HOT, ln * .35, .9)
        light.paint(ball(on[-1], ln * .18), EMBER, ln * .35, .9)
        for i in range(forks):
            k = r_.integers(2, len(on) - 2) if len(on) > 5 else 1
            side = np.cross(way, b - a) * r_.choice((-1, 1))
            crack(s, bone, way, pts[k], pts[k] + (b - a) * .30 + side * r_.uniform(.25, .5), w * .6, 0, seed + 50 + i)

    F, K = (0, .1, 1), (0, .15, -1)
    for i, (a, b, w) in enumerate((((.22, 2.08, 0), (.52, 2.24, 0), .020), ((.25, 1.90, 0), (.50, 1.74, 0), .016), ((-.22, 2.10, 0), (-.50, 2.20, 0), .018), ((-.22, 1.86, 0), (-.46, 1.66, 0), .020), ((.02, 1.74, 0), (.07, 1.56, 0), .018))):
        crack(chest, 'chest', F, a, b, w, 2, 11 + i)
    for i, (a, b, w) in enumerate((((.0, 2.12, 0), (.08, 1.60, 0), .026), ((.04, 1.98, 0), (.50, 2.08, 0), .019), ((-.02, 1.94, 0), (-.50, 2.02, 0), .019), ((.05, 1.80, 0), (.40, 1.66, 0), .016), ((.0, 1.84, 0), (-.40, 1.72, 0), .016))):
        crack(chest, 'chest', K, a, b, w, 2, 31 + i)
    for side, x in SIDES:
        for z in (1, -1):
            crack(pads[side], 'pad' + side, (0, .15, z), (x * .84, 2.46, 0), (x * 1.06, 2.14, 0), .018, 2, 61 + z + x)
            crack(fores[side], 'fore' + side, (x * .5, 0, z), (x * 1.10, 1.44, 0), (x * .96, 1.04, 0), .016, 2, 71 + z + x)
    crack(apron, 'apron', (0, 0, 1), (.03, 1.10, .3), (-.02, .72, .3), .013, 1, 81)
    light.add(ball((0, 1.33, .36), .078), LIGHT, 'hips', 0)
    light.paint(ball((0, 1.33, .43), .05), HOT, .04)
    sh.append(gem)
    sh.append(light)
    eyes = Shell('eyes', .0075, 160, 'glow', edge=.01)
    for x in (.080, -.080):
        eyes.add(ell((x, 2.622, .530), (.050, .024, .024), rot(0, x * 200, x * 150)), HOT, 'eyes', 0)
    sh.append(eyes)
    return Character('form-golem', r, sh, scale=.66, lift=0, size=1.9, extras={'walkMps': gate.WALK_MPS * .66, 'runMps': RUN_MPS * .66})
