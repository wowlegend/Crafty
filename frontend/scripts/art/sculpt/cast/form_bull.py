"""What ice makes of the player: a bull the size of a cart, midnight blue under a mantle of snow, its horns and the ridge of
its back grown out of clear ice with the cold's own light in them. It is seen mostly from behind and above, so the hump, the
ridge and the spread of the horns are what make it."""
import fur
import numpy as np

from _beast import Beast
from _ice import Ice
from build import Character
from ox import along, lock, pelt
from sdf import Prim, Shell, V, ball, cone, curve, ell, noise, plane, rot

HIDE, DEEP, LIT = '#2B5C9E', '#173868', '#5C93CC'
SNOW, SNOW2, SNOW3 = '#F4FBFF', '#C9E4F7', '#8FBCE2'
NOSE, HOOF = '#22314F', '#9BDCF5'
DEEP_ICE, CLEAR, PALE_ICE, FROST = '#1F6FE8', '#55A4FF', '#B4D6FF', '#F4F6FF'     # the ice, from its root to its point
ICE, ICE2, HOT = '#35B4F2', '#A6EBFF', '#F4FEFF'
MATTER = {HIDE: 'fur', DEEP: 'fur', LIT: 'fur', SNOW: 'fur', SNOW2: 'fur', SNOW3: 'fur', NOSE: 'leather', HOOF: 'smooth', DEEP_ICE: 'ice', CLEAR: 'ice', PALE_ICE: 'ice', FROST: 'ice', '*': 'fur'}
APART, DEPTH = True, .50
STRANDS, COAT_EVEN = fur.LOCKS, True
COAT_ROUGH, SHINE, GLOW_FINE = .86, 2.4, 2
WALK_MPS, RUN_MPS = 1.3, 6.0


def grain(p):
    """The way the coat lies: back and down, straight down the legs."""
    leg = np.clip((.62 - p[:, 1]) / .15, 0, 1)[:, None]
    side = np.clip(np.abs(p[:, :1]) / .3, 0, 1)
    return (1 - leg) * np.hstack([0 * side, -.35 - .75 * side, -1 + .3 * side]) + leg * [0, -1, -.1]


def make():
    def more(r):
        r.chain('ruff', 'chest', [(0, .92, .84), (0, .62, .82)], spring=(.45, .25, 5))
        r.chain('tuft', 'tail2', [(0, .62, -1.30), (0, .42, -1.30)], spring=(.3, .2, 5))
    b = Beast('stag', hips=(0, 1.14, -.72), spine=(0, 1.24, -.22), chest=(0, 1.36, .30), neck=(0, 1.34, .76), head=(0, 1.26, 1.10), jaw=(0, 1.06, 1.32),
              ear=(.24, 1.32, 1.12), shoulder=(.36, 1.12, .46), elbow=(.38, .74, .34), wrist=(.36, .15, .44), hip=(.25, 1.04, -.76),
              knee=(.30, .72, -.56), hock=(.28, .47, -.92), paw=(.28, .13, -.80), tail=[(0, 1.26, -1.10), (0, 1.06, -1.27), (0, .82, -1.30)], extra=more)
    r, A, sh = b.rig, b.rig.at, []

    h = Shell('hide', .020, 2600, soft=.07, edge=.02)
    h.add(ell((0, 1.10, -.76), (.36, .35, .44), rot(-10)), HIDE, 'hips', .10)
    h.add(ell((0, 1.06, -.22), (.42, .40, .54), rot(-8)), HIDE, 'spine', .18)
    h.add(ell((0, 1.24, .32), (.52, .56, .54)), HIDE, 'chest', .18)
    h.add(cone((0, 1.36, .66), (0, 1.26, 1.10), .36, .27), HIDE, 'neck', .12)
    h.add(ell((.23, 1.02, -.80), (.21, .34, .31), rot(-10)), HIDE, 'thigh_L', .08, sym=True)          # haunches
    h.add(cone((.27, .90, -.72), (.30, .72, -.58), .20, .135), HIDE, 'thigh_L', .06, sym=True)
    h.add(cone((.30, .72, -.58), (.28, .48, -.88), .135, .092), HIDE, 'shin_L', .05, sym=True)
    h.add(cone((.28, .48, -.89), (.28, .16, -.80), .092, .084), DEEP, 'hock_L', .04, sym=True)
    h.add(ell((.40, 1.06, .44), (.19, .36, .28)), HIDE, 'arm_L', .10, sym=True)                       # shoulders
    h.add(cone((.38, .98, .43), (.38, .70, .36), .22, .155), HIDE, 'arm_L', .06, sym=True)
    h.add(cone((.38, .70, .36), (.365, .44, .41), .150, .105), HIDE, 'fore_L', .05, sym=True)
    h.add(cone((.365, .44, .41), (.36, .16, .435), .105, .094), DEEP, 'fore_L', .04, sym=True)
    h.paint(cone((0, 1.60, .5), (0, 1.52, -1.0), .30, .24), DEEP, .30, .85)
    h.paint(ell((.42, 1.08, .30), (.14, .30, .30)), LIT, .20, .55, sym=True)
    h.paint(ell((.36, 1.08, -.72), (.12, .26, .26)), LIT, .20, .55, sym=True)
    for bone, at in (('hand_L', A('hand_L')), ('foot_L', A('foot_L'))):                               # snow over the hooves
        for a, l in ((-150, .9), (-75, 1.0), (0, .9), (75, 1.0), (150, 1.1)):
            d = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
            lock(h, at + d * .06 + V(0, .15, 0), at + d * .115 + V(0, .05, 0), at + d * .150 + V(0, -.065 * l, 0), .060, SNOW2, bone, d, .018)
            h.ops += [(o, q.mirrored(), k, c, bone[:-1] + 'R') for o, q, k, c, _ in h.ops[-1:]]
    sh.append(h)

    hoof = Shell('hooves', .012, 420, soft=.02)
    for bone in ('hand_L', 'foot_L'):
        at = A(bone)
        for x in (.056, -.056):
            hoof.add(cone((at[0] + x, .082, at[2]), (at[0] + x * 1.12, .048, at[2] + .105), .078, .058), HOOF, bone, .008, sym=True)
    hoof.keep(plane((0, .003, 0), (0, -1, 0)), .006)
    sh.append(hoof)

    # The mantle: hump, shoulders and neck in one drift of snow, laid in rows from the hem up.
    trunk = along((-.55, 'spine'), (-.05, 'spine'), (.28, 'chest'), (.68, 'chest'), (1.02, 'neck'))
    m = Shell('mantle', .021, 3400, soft=.05, edge=.012, light=1.2)
    under = [ell((0, 1.60, .30), (.39, .40, .50), rot(16)), ell((0, 1.32, .44), (.53, .48, .47)), ell((0, 1.36, .86), (.37, .40, .33))]
    for u, bone in zip(under, ({'chest': .8, 'spine': .2}, 'chest', {'neck': .65, 'chest': .35})):
        m.add(u, SNOW3, bone, .12)

    def shade(p, rng):
        ramp = (SNOW3, SNOW2, SNOW, SNOW)
        return ramp[int(np.clip((p[1] - 1.05) / .22 + rng.normal(0, .30), 0, 3))]
    hang, sweep = lambda p: V(0, -1, -.40), lambda p: V(np.sign(p[0]) * .25, -.25, -1)  # noqa: E731
    for i, (y, L, w, start, turns) in enumerate(((1.10, .38, .145, 15, 6), (1.32, .38, .15, 0, 6), (1.54, .37, .145, 15, 6), (1.74, .34, .14, 0, 6))):
        at = [np.radians(start + a * 27) for a in range(turns)]
        pelt(m, under, [(.7 * np.sin(a), y, .46 + .7 * np.cos(a)) for a in at], hang, L, w, shade, trunk, .09, 11 + i, .008, root=.5, tip=.08)
    pelt(m, under, [(x, 2.2, z) for x, z in ((0, .82), (.17, .70), (0, .56), (.18, .42), (0, .28), (.17, .14), (0, .02), (.14, -.10))], sweep, .36, .14, shade, trunk, .10, 31, .010)
    for x, z, y, L in ((0, 1.02, 1.10, .50), (.15, .98, 1.10, .46), (-.15, .98, 1.10, .48), (.28, .88, 1.08, .38), (-.28, .88, 1.08, .42), (.07, .84, 1.02, .46), (-.09, .82, 1.0, .44)):
        lock(m, (x, y, z - .08), (x * 1.1, y - L * .5, z), (x * .9, y - L, z - .06), .105, SNOW if z > .95 else SNOW2, {'ruff0': .6, 'ruff1': .4}, (0, 0, 1), .025)
    sh.append(m)

    # The head: a ram of a brow over small burning eyes, a blunt muzzle.
    EYE_AT = V(.185, 1.235, 1.375)
    d = Shell('head', .013, 1700, soft=.03, edge=.012)
    d.add(ell((0, 1.30, 1.24), (.265, .245, .26)), HIDE, 'head', .06)
    d.add(cone((0, 1.26, 1.32), (0, 1.07, 1.64), .195, .122), HIDE, 'head', .06)
    d.add(ell((.135, 1.150, 1.40), (.075, .095, .16), rot(24, 14, 0)), HIDE, 'head', .05, sym=True)       # the cheekbones
    d.add(ell((0, 1.215, 1.50), (.055, .040, .19), rot(28)), HIDE, 'head', .04)                             # the bridge of the nose
    d.add(ell((0, 1.045, 1.705), (.142, .098, .112), rot(20)), DEEP, 'head', .05)
    d.add(ell((.088, 1.055, 1.765), (.062, .055, .062)), DEEP, 'head', .025, sym=True)                     # the wings of the nostrils
    d.paint(ell((0, .97, 1.66), (.20, .09, .22)), SNOW3, .05, .75)                                          # rimed where it breathes
    d.add(cone((.05, 1.335, 1.45), (.23, 1.375, 1.33), .060, .066), DEEP, 'head', .035, sym=True)       # the brow, drawn down to the nose
    d.add(ell((0, 1.070, 1.795), (.098, .066, .040), rot(-14)), NOSE, 'head', .014)
    d.cut(ell((.082, 1.066, 1.830), (.036, .023, .040), rot(0, 34, 34)), .010, '#0A0F1C', sym=True)
    d.cut(cone((0, 1.050, 1.845), (0, .985, 1.815), .007, .007), .006, '#0E1526')                           # the cleft under it
    d.cut(cone((0, .985, 1.812), (.118, .985, 1.655), .010, .008), .008, '#0E1526', sym=True)               # the mouth, back along the cheek
    d.cut(ball(EYE_AT, .060), .014, '#0E1526', sym=True)
    for s in (1, -1):
        ear = 'ear_L' if s > 0 else 'ear_R'
        d.add(cone((s * .22, 1.36, 1.14), (s * .34, 1.33, 1.12), .055, .048), HIDE, ear, .02)
        d.add(ell((s * .45, 1.30, 1.11), (.17, .082, .036), rot(0, 0, s * -14)), HIDE, ear, .02)
        d.cut(ell((s * .46, 1.297, 1.150), (.125, .050, .026), rot(0, 0, s * -14)), .012, SNOW2)
    sh.append(d)
    j = Shell('jaw', .014, 260, soft=.03)
    j.add(cone((0, 1.06, 1.33), (0, .945, 1.62), .145, .098, flat=((0, 1, 0), .66)), DEEP, 'jaw', .02)
    j.add(ell((0, .945, 1.715), (.078, .036, .052)), DEEP, 'jaw', .02)                                     # the lower lip
    j.paint(ell((0, .92, 1.66), (.20, .06, .2)), SNOW3, .04, .8)
    sh.append(j)
    hair = Shell('forelock', .012, 700, soft=.04, edge=.008)
    hair.add(ell((0, 1.52, 1.17), (.19, .085, .15)), SNOW2, 'head', .03)
    for x, tx, ty, tz, w, c in ((-.15, -.20, 1.40, 1.42, .062, SNOW2), (.15, .19, 1.41, 1.42, .062, SNOW2), (-.075, -.085, 1.30, 1.56, .066, SNOW), (.085, .10, 1.33, 1.54, .064, SNOW), (.005, -.02, 1.26, 1.61, .072, SNOW)):
        lock(hair, (x, 1.54, 1.20), (x * 1.15 + tx * .2, 1.50, 1.36), (tx, ty, tz), w, c, 'head', (0, .5, 1), .014, n=5)
    for x, z, L, w in ((0, 1.52, .34, .070), (.08, 1.46, .28, .064), (-.08, 1.46, .30, .064)):
        lock(hair, (x, .95, z - .03), (x * 1.2, .95 - L * .5, z), (x * .6, .95 - L, z - .06), w, SNOW2, 'jaw', None, .014, n=5)
    sh.append(hair)

    t = Shell('tail', .012, 620, soft=.03)
    for i, (a, c, w0, w1) in enumerate(((A('tail0') + V(0, -.04, .11), A('tail1'), .082, .052), (A('tail1'), A('tail2'), .052, .040), (A('tail2'), V(0, .64, -1.30), .040, .036))):
        t.add(cone(a, c, w0, w1), HIDE, f'tail{i}', .02)
    for i in range(11):
        a, out = np.radians(i * 137.5), .35 + .65 * (i % 3) / 2
        q = V(np.sin(a), 0, np.cos(a)) * .046
        low = .24 + .035 * (i % 4) + .05 * out
        lock(t, V(0, .72 - .01 * i, -1.30) + q * .3, V(0, .48, -1.30) + q * 1.7 * out, V(0, low, -1.30) + q * 1.1 * out, .040, (SNOW, SNOW2, SNOW)[i % 3], {'tuft0': .6, 'tuft1': .4}, None, .010, n=5)
    sh.append(t)

    # --- Ice: cloudy blue where it leaves the beast, clear along its length, white at the points, and the cold's own light in its cracks.
    light = Shell('light', .0085, 900, 'glow', ao=0, edge=.006)
    horn = Ice('horns', .011, 2100, edge=.006, soft=.01)
    for s in (1, -1):
        way = [V(s * .13, 1.46, 1.16), V(s * .46, 1.50, 1.12), V(s * .80, 1.50, 1.24), V(s * .98, 1.72, 1.50), V(s * .94, 2.02, 1.68)]
        w = (.135, .128, .105, .070, .010)
        rough = curve(way, w, 7)
        horn.add(Prim(lambda p, q=rough, s=s: q(p) + .010 * np.abs(noise(p * [1, .7, 1], .085, 90 + s)) - .006 * noise(p, .05, 92), rough.centre, rough.radius), CLEAR, 'head', 0)
        for q, c, k in ((ball(way[0], .22), DEEP_ICE, .30), (ball(way[2], .12), DEEP_ICE, .22), (ball(way[3], .14), PALE_ICE, .22), (ball(way[4], .16), FROST, .20)):
            horn.paint(q, c, k, .9)
        for a, dd, l in (((s * .58, 1.58, 1.12), (s * .3, 1, -.3), .28), ((s * .80, 1.58, 1.20), (s * .35, 1, -.45), .24), ((s * .40, 1.58, 1.12), (s * .1, 1, -.35), .20), ((s * .93, 1.66, 1.36), (s * .7, .8, -.5), .18)):
            horn.grow('head', a, dd, l, .046, 20, base=DEEP_ICE, mid=CLEAR, end=FROST)
        rng, on = np.random.default_rng(5), []
        for t in np.linspace(.06, .86, 15):                                 # one crack along the front of each, which breaks at every step
            i = min(int(t * 4), 3)
            mid, r0 = way[i] + (way[i + 1] - way[i]) * (t * 4 - i), w[i] + (w[i + 1] - w[i]) * (t * 4 - i)
            face = V(-s * .2, .25 + rng.uniform(-.55, .55), 1)
            face /= np.linalg.norm(face)
            ray = mid + face * np.linspace(r0 * 1.5, 0, 200)[:, None]
            on.append(ray[int(np.argmax(horn.field(ray) < 0))] - face * .004)
        for i, (q0, q1) in enumerate(zip(on, on[1:])):
            k = .012 * (1 - i / 16) * rng.uniform(.5, 1.2)
            light.add(cone(q0, q1, k, k * .8), ICE2, 'head', .002)
            if i % 4 == 1:
                light.add(cone(q0, q0 + V(rng.uniform(-.06, .06), rng.choice((-.07, .07)), .0), k * .7, .002), ICE, 'head', .002)
    sh.append(horn)
    gem = Ice('ridge', .012, 2500, edge=.006, soft=.008)
    for bone, a, dd, l, w in ((('chest'), (0, 1.94, .52), (0, 1, -.35), .42, .080), ('chest', (.10, 1.93, .30), (.22, 1, -.45), .54, .092), ('chest', (-.11, 1.93, .22), (-.24, 1, -.5), .48, .084),
                              ('chest', (.19, 1.86, .44), (.55, 1, -.3), .28, .056), ('chest', (-.20, 1.86, .40), (-.6, 1, -.3), .30, .056), ('chest', (.01, 1.92, .12), (.0, .9, -.9), .34, .062),
                              ('spine', (.02, 1.80, .00), (.05, 1, -.6), .46, .084), ('spine', (.02, 1.52, -.26), (-.04, 1, -.6), .36, .072), ('spine', (-.02, 1.45, -.48), (.05, 1, -.65), .31, .064),
                              ('spine', (.10, 1.50, -.20), (.5, 1, -.5), .20, .044), ('spine', (-.10, 1.46, -.36), (-.5, 1, -.5), .20, .044), ('hips', (.09, 1.42, -.60), (.5, 1, -.6), .17, .040),
                              ('hips', (.01, 1.43, -.70), (-.04, 1, -.7), .28, .058), ('hips', (0, 1.38, -.90), (.04, .9, -.8), .23, .050), ('hips', (-.09, 1.40, -.80), (-.5, 1, -.6), .16, .038),
                              ('arm_L', (.52, 1.30, .40), (1, .75, -.35), .30, .060), ('arm_L', (.54, 1.16, .52), (1, .35, .1), .22, .048), ('arm_R', (-.52, 1.30, .40), (-1, .75, -.35), .32, .062), ('arm_R', (-.54, 1.16, .52), (-1, .35, .1), .21, .046),
                              ('thigh_L', (.40, 1.22, -.80), (.8, .9, -.6), .20, .046), ('thigh_R', (-.40, 1.22, -.80), (-.8, .9, -.6), .21, .046)):
        gem.grow(bone, a, dd, l, w, 100 * a[2], base=DEEP_ICE, mid=CLEAR, end=FROST, sink=.16 / l)
        if l > .25:                                                         # a shard of light beside its root
            u = V(dd) / np.linalg.norm(dd)
            side = np.cross(u, (1, 0, 0) if abs(u[0]) < .6 else (0, 0, 1))
            light.add(cone(V(a) + side * w * 1.25, V(a) + side * w * .9 + u * l * .34, w * .24, .003), ICE2, bone, .002)
            light.paint(ball(V(a) + side * w, w * .6), HOT, w)
    sh += [gem, light]
    e = Shell('eyes', .009, 160, 'glow', ao=0)
    e.add(ell(EYE_AT + V(.014, .002, .016), (.019, .015, .034), rot(-14, 35, -16)), ICE2, 'head', 0, sym=True)
    sh.append(e)

    sh += fur.over(sh, {'hide': (2600, .086), 'head': (340, .042), 'mantle': (2700, .15), 'forelock': (300, .08), 'tail': (200, .09)}, grain, width=.42, lift=20, droop=14, sunk=.003, outer=True)
    return Character('form-bull', r, sh, scale=.92, lift=0, size=1.7, extras={'walkMps': WALK_MPS * .92, 'runMps': RUN_MPS * .92})
