"""The Grimhound (a Duskhound braided with a Bonepicker): an ash-pale hound that wears its own bones outside. A skull for a face, a cage of
ribs over its flanks, a row of spines down its back, and the bind's jade alight in its eyes and under its ribs."""
import numpy as np

import _wolf
from _braid import BONE, OLD, PIT, SOUL, SOUL_HOT, both_sides, curved, rough, spike
from _wolf import FINE, grain, look, make_wolf  # noqa: F401  (FINE, grain: for bake.py)
from sdf import Shell, V, ball, cone, ell, plane, rot


def bones(r, at, H, body, head, sh):
    A = r.at
    # The skull it looks out of: laid over the brow and down the muzzle, open at the eyes and the nose.
    m = Shell('mask', .0052, 2300, soft=.010, edge=.002, ao=1.0)
    m.add(rough(ell(at(0, .16, .02), H * V(1.10, .92, 1.08)), .0022, .035), BONE, 'head', 0)
    m.add(cone(at(0, .02, .55), at(0, -.10, 2.42), H * .74, H * .40, flat=((0, 1, 0), .86)), BONE, 'head', H * .24)
    m.add(cone(at(0, .30, .75), at(0, .10, 2.30), H * .26, H * .15), BONE, 'head', H * .16)
    m.add(cone(at(.26, .56, .92), at(.82, .40, .40), H * .23, H * .19), OLD, 'head', H * .12, sym=True)
    m.add(cone(at(.80, -.06, .95), at(.98, -.02, .05), H * .15, H * .15), BONE, 'head', H * .12, sym=True)
    m.cut(ell(at(.54, .15, 1.05), H * V(.30, .21, .44), rot(0, 18, -10)), H * .06, PIT, sym=True)
    m.cut(ell(at(.13, -.02, 2.62), H * V(.12, .20, .42), rot(0, 0, 12)), H * .05, PIT, sym=True)
    m.cut(ell(at(.93, .10, .45), H * V(.16, .26, .34)), H * .08, OLD, sym=True)
    m.keep(plane(at(0, -.40, 0), (0, -1, .10)), H * .05)
    for a, b in (((.18, 1.06, .20), (.30, .84, .62)), ((.30, .84, .62), (.20, .64, .86)), ((.20, .64, .86), (.34, .44, 1.0))):
        m.cut(cone(at(*a), at(*b), H * .028), H * .01, PIT)
    for x, z, l in ((.34, 2.26, .46), (.37, 1.86, .24), (.41, 1.52, .22), (.46, 1.20, .19)):
        m.add(cone(at(x, -.32, z), at(x * .97, -.36 - l, z + .06), H * .085, H * .014), BONE, 'head', H * .02, sym=True)
    # Ribs: out of the spine, round the flanks and in under the chest.
    c = Shell('cage', .0068, 3300, soft=.02, edge=.002)
    for i, (z, w, low) in enumerate(((.30, .205, .575), (.19, .222, .555), (.08, .222, .560), (-.03, .208, .585), (-.13, .190, .620))):
        bone = 'chest' if i < 3 else 'spine'

        def rib(side, sg, z=z, w=w, low=low, bone=bone, i=i):
            pts = [(sg * .012, .985, z - .02), (sg * .115, 1.020, z - .045), (sg * w, .860, z - .040), (sg * w * .96, .700, z + .005), (sg * w * .58, low, z + .050)]
            curved(c, pts if (i, sg) != (3, -1) else pts[:4], [.0165, .0150, .0145, .0135, .0070], BONE if (i + (sg > 0)) % 3 else OLD, bone, .003, 12, flat=((0, 1, 0), 1.0))
        both_sides(rib)
    # The spine stands out of the coat, each bone with its own spur.
    for i, (y, z, l, bone) in enumerate(((1.115, .43, .13, 'neck'), (1.065, .33, .17, 'chest'), (1.045, .22, .20, 'chest'), (1.030, .11, .19, 'chest'), (1.010, .00, .165, 'spine'), (.990, -.11, .145, 'spine'), (.975, -.22, .13, 'spine'), (.965, -.33, .115, 'hips'), (.950, -.44, .095, 'hips'))):
        c.add(rough(ell((0, y - .030, z), (.034, .030, .046))), OLD, bone, .008)
        spike(c, (0, y - .010, z), (.05 * (-1) ** i, 1, -.55), l, .019, bone, bend=(0, -.10, -.16))
    for bone, a, b, w in (('fore', (.137, .435, .240), (.140, .200, .325), .034), ('hock', (.136, .270, -.590), (.138, .120, -.515), .031)):
        c.add(rough(cone(V(a), V(b), w, w * .72, flat=((0, 0, 1), .55))), BONE, bone + '_L', .008, sym=True)
        spike(c, V(a) + V(.010, .015, -.020), (.25, .5, -1), .085, .013, bone + '_L')
        spike(c, (V(a) + V(.010, .015, -.020)) * [-1, 1, 1], (-.25, .5, -1), .085, .013, bone + '_R')
    both_sides(lambda side, sg: spike(c, (sg * .135, .800, .335), (sg * .75, .55, -.35), .125, .021, 'arm' + side))
    # The bind's own light: in the sockets, and where the heart was.
    g = Shell('soul', .0050, 420, 'glow', ao=0)
    g.add(ell(at(.505, .150, .97), H * V(.165, .120, .12)), SOUL, 'eyes', 0, sym=True)
    g.paint(ball(at(.53, .16, 1.08), H * .085), SOUL_HOT, H * .06, sym=True)
    for sg in (1, -1):
        for z, y in ((.245, .80), (.135, .79), (.025, .80), (-.080, .815)):
            g.add(cone((sg * .166, y + .085, z - .035), (sg * .172, y - .075, z + .010), .012, .007), SOUL, 'chest' if z > 0 else 'spine', 0)
    sh['eyes'].kind = 'gone'
    return [m, c, g]


LOOK = look(back='#A7A299', side='#D2CDBF', belly='#EEE9DC', face='#8D8780', sock='#5A565A', eye='#2B2320', mane='#A39E92', coat=.74, count=2100, tint=1.16, slim=.92, more=bones)
MATTER = {**_wolf.matter(LOOK), BONE: 'bone', OLD: 'bone', PIT: 'bone', SOUL: 'smooth', SOUL_HOT: 'smooth'}
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
COAT_ROUGH, DEPTH = 0.9, 0.6


def make():
    c = make_wolf('mob-grimhound', LOOK, scale=1.18)
    c.shells = [s for s in c.shells if getattr(s, 'kind', '') != 'gone']
    return c
