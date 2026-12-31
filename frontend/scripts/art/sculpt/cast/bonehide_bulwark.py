"""The Bonehide Bulwark (an ox braided with a Bonepicker): an ash-white ox that carries a dead giant's bones as its armour. Hoops of rib over
its hump and barrel, a skull over its brow, spurs on its horns, a knot of bone at the end of its tail, and the bind's jade in its eyes."""
import numpy as np

import ox
from _braid import BONE, OLD, PIT, SOUL, SOUL_HOT, both_sides, curved, repaint, rough, spike
from ox import grain  # noqa: F401  (for bake.py)
from sdf import Shell, V, ball, cone, ell, plane, rot

WORN = {ox.HIDE: '#8B8778', ox.HIDE_DEEP: '#5F5C54', ox.WOOL: '#B4B7A2', ox.WOOL_DEEP: '#868A78', ox.WOOL_LIT: '#D5D8C6', ox.CREAM: '#ECEEDF', ox.NOSE: '#5B5653', ox.HORN: BONE, ox.EYE: '#1D2321', '#7A4526': SOUL}


def dress(r, sh):
    repaint(sh, WORN)
    # Hoops: each a pair of ribs that meet in a knuckle over the spine, broad at the top, a point low on the flank.
    c = Shell('hoops', .0110, 4200, soft=.03, edge=.003)
    for i, (z, top, wide, low, thick, bone) in enumerate(((.62, 1.50, .300, .86, .036, {'chest': .5, 'neck': .5}), (.43, 1.67, .405, .66, .046, 'chest'), (.21, 1.70, .440, .60, .050, 'chest'), (-.02, 1.57, .430, .62, .046, {'chest': .4, 'spine': .6}), (-.24, 1.33, .385, .66, .040, 'spine'), (-.45, 1.25, .330, .72, .035, {'spine': .4, 'hips': .6}))):
        c.add(rough(ell((0, top, z - .03), (.085, .062, .080)), .005, .04, i), OLD, bone, .02)

        def rib(side, sg):
            broken = (i, sg) == (3, 1)
            pts = [(0, top, z - .03), (sg * wide * .62, top - .055, z), (sg * wide * 1.02, (top + low) / 2 + .13, z + .015), (sg * wide * 1.0, (top + low) / 2 - .10, z + .040), (sg * wide * .80, low, z + .085)]
            curved(c, pts[:4] if broken else pts, [thick, thick * 1.05, thick * .95, thick * .78, thick * (.55 if broken else .20)], BONE if (i + (sg > 0)) % 2 else '#DCCFAE', bone, .006, 14, flat=((0, 0, 1), 1.35))
            spike(c, (sg * wide * .70, top - .05, z - .01), (sg * .55, 1, -.35), .13 + .03 * (i % 2), .024, bone)
        both_sides(rib)
        spike(c, (0, top + .03, z - .03), (.06 * (-1) ** i, 1, -.50), (.17, .24, .25, .22, .17, .14)[i], .032, bone, bend=(0, -.1, -.15))
    sh.append(c)
    # The skull over its face.
    m = Shell('mask', .0085, 1900, soft=.02, edge=.003)
    m.add(rough(ell((0, 1.155, .995), (.212, .172, .205)), .004, .04), BONE, 'head', 0)
    m.add(cone((0, 1.130, 1.10), (0, .995, 1.375), .150, .098, flat=((0, 1, .4), .80)), BONE, 'head', .05)
    m.add(cone((.075, 1.235, 1.115), (.200, 1.200, 1.045), .042, .042), OLD, 'head', .03, sym=True)
    m.cut(ell((.165, 1.075, 1.120), (.068, .060, .100), rot(0, 40, 0)), .014, PIT, sym=True)
    m.cut(ell((.040, 1.045, 1.385), (.026, .060, .070), rot(-30, 0, 14)), .010, PIT, sym=True)
    m.keep(plane((0, 1.020, 1.10), (0, -1, -.42)), .012)
    for a, b in (((.02, 1.33, 1.02), (.06, 1.27, 1.13)), ((.06, 1.27, 1.13), (.03, 1.21, 1.17)), ((.03, 1.21, 1.17), (.07, 1.15, 1.23))):
        m.cut(cone(a, b, .0055), .002, PIT)
    sh.append(m)
    horns = next(s for s in sh if s.name == 'horns')
    both_sides(lambda side, sg: (spike(horns, (sg * .40, 1.29, .94), (sg * .1, 1, -.1), .15, .026, 'head'), spike(horns, (sg * .60, 1.36, 1.01), (sg * 1, .35, 0), .13, .024, 'head')))
    # Greaves, and the knot at the end of the tail.
    g = Shell('greaves', .0085, 1300, soft=.02, edge=.003)
    for bone, a, b, w in (('fore', (.270, .520, .355), (.258, .230, .410), .078), ('hock', (.205, .420, -.655), (.205, .190, -.565), .062)):
        g.add(rough(cone(V(a), V(b), w, w * .80, flat=((0, 0, 1), .55)), .004, .04), BONE, bone + '_L', .01, sym=True)
        spike(g, V(a) + V(0, .03, .02), (.2, 1, .8), .10, .024, bone + '_L')
        spike(g, (V(a) + V(0, .03, .02)) * [-1, 1, 1], (-.2, 1, .8), .10, .024, bone + '_R')
    k = V(0, .50, -.985)
    g.add(rough(ball(k, .080), .006, .04), OLD, 'tail2', 0)
    for w in ((1, .2, 0), (-1, .1, .1), (.2, -.6, -1), (-.1, -.3, 1), (.5, -1, .1), (-.6, -.9, -.2)):
        spike(g, k + V(w) * .045, w, .105, .024, 'tail2')
    sh.append(g)
    e = Shell('soul', .0075, 260, 'glow', ao=0)
    e.add(ball((.160, 1.072, 1.098), .036), SOUL, 'head', 0, sym=True)
    e.paint(ball((.180, 1.082, 1.128), .016), SOUL_HOT, .014, sym=True)
    sh.append(e)
    return [s for s in sh if s.name not in ('eyes', 'glints', 'lids')]


MATTER = {**{WORN.get(c, c): of for c, of in ox.MATTER.items()}, BONE: 'bone', OLD: 'bone', '#DCCFAE': 'bone', PIT: 'bone', SOUL: 'smooth', SOUL_HOT: 'smooth', '#6E4240': 'leather', '#FFF3D6': 'bone', '#E0A793': 'leather'}
STRANDS, COAT_EVEN, COAT_ROUGH, DEPTH = ox.STRANDS, True, 0.9, 0.6


def make():
    return ox.make('mob-bonehide', dress)
