"""What ice makes of the player: a bull the size of a cart, midnight blue under a mantle of snow, its horns and the ridge of
its back grown out of clear ice with the cold's own light in them. It is seen mostly from behind and above, so the hump, the
ridge and the spread of the horns are what make it."""
import fur
import numpy as np

from _beast import Beast
from build import Character
from form_golem import Gem, crystal
from ox import along, lock, pelt
from rig import bake, ease_in, ease_out, keys, wave
from sdf import Shell, V, ball, cone, curve, ell, plane, rot

HIDE, DEEP, LIT = '#2B5C9E', '#173868', '#5C93CC'
SNOW, SNOW2, SNOW3 = '#F4FBFF', '#C9E4F7', '#8FBCE2'
NOSE, HOOF = '#22314F', '#9BDCF5'
ICE, ICE2, HOT = '#35B4F2', '#A6EBFF', '#F4FEFF'
MATTER = {HIDE: 'fur', DEEP: 'fur', LIT: 'fur', SNOW: 'fur', SNOW2: 'fur', SNOW3: 'fur', NOSE: 'leather', HOOF: 'smooth', '*': 'fur'}
APART, DEPTH = True, .50
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.3, 1.1, 6.0, .56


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
    d.add(cone((0, 1.26, 1.32), (0, 1.06, 1.66), .205, .160), HIDE, 'head', .07)
    d.add(ell((0, 1.03, 1.70), (.185, .125, .135), rot(20)), DEEP, 'head', .05)
    d.add(cone((.05, 1.335, 1.45), (.23, 1.375, 1.33), .060, .066), DEEP, 'head', .035, sym=True)       # the brow, drawn down to the nose
    d.add(ell((0, 1.065, 1.815), (.120, .068, .045), rot(-14)), NOSE, 'head', .02)
    d.cut(ell((.070, 1.062, 1.860), (.030, .022, .034), rot(0, 20, 30)), .012, '#0E1526', sym=True)
    d.cut(ball(EYE_AT, .060), .014, '#0E1526', sym=True)
    for s in (1, -1):
        ear = 'ear_L' if s > 0 else 'ear_R'
        d.add(cone((s * .22, 1.36, 1.14), (s * .34, 1.33, 1.12), .055, .048), HIDE, ear, .02)
        d.add(ell((s * .45, 1.30, 1.11), (.17, .082, .036), rot(0, 0, s * -14)), HIDE, ear, .02)
        d.cut(ell((s * .46, 1.297, 1.150), (.125, .050, .026), rot(0, 0, s * -14)), .012, SNOW2)
    sh.append(d)
    j = Shell('jaw', .014, 260, soft=.03)
    j.add(cone((0, 1.06, 1.33), (0, .945, 1.64), .150, .118, flat=((0, 1, 0), .72)), DEEP, 'jaw', .02)
    sh.append(j)
    hair = Shell('forelock', .012, 700, soft=.04, edge=.008)
    hair.add(ell((0, 1.52, 1.17), (.19, .085, .15)), SNOW2, 'head', .03)
    for x, tx, ty, tz, w, c in ((-.15, -.20, 1.40, 1.42, .062, SNOW2), (.15, .19, 1.41, 1.42, .062, SNOW2), (-.075, -.085, 1.30, 1.56, .066, SNOW), (.085, .10, 1.33, 1.54, .064, SNOW), (.005, -.02, 1.26, 1.61, .072, SNOW)):
        lock(hair, (x, 1.54, 1.20), (x * 1.15 + tx * .2, 1.50, 1.36), (tx, ty, tz), w, c, 'head', (0, .5, 1), .014, n=5)
    for x, z, L, w in ((0, 1.52, .34, .070), (.08, 1.46, .28, .064), (-.08, 1.46, .30, .064)):
        lock(hair, (x, .95, z - .03), (x * 1.2, .95 - L * .5, z), (x * .6, .95 - L, z - .06), w, SNOW2, 'jaw', None, .014, n=5)
    sh.append(hair)

    t = Shell('tail', .014, 320, soft=.05)
    for i, (a, c, w0, w1) in enumerate(((A('tail0') + V(0, -.04, .11), A('tail1'), .082, .052), (A('tail1'), A('tail2'), .052, .040), (A('tail2'), V(0, .64, -1.30), .040, .036))):
        t.add(cone(a, c, w0, w1), HIDE, f'tail{i}', .02)
    for a in (0, 120, 240):
        q = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a))) * .045
        lock(t, V(0, .70, -1.30) + q * .4, V(0, .50, -1.30) + q * 1.7, V(0, .24, -1.30) + q * .6, .070, SNOW if a else SNOW2, {'tuft0': .6, 'tuft1': .4}, None, .018)
    sh.append(t)

    # --- Ice, with the light in it.
    horn = Gem('horns', .014, 1500, 'glow', edge=.01)
    for s in (1, -1):
        way = [(s * .15, 1.46, 1.16), (s * .46, 1.50, 1.12), (s * .80, 1.50, 1.24), (s * .98, 1.72, 1.50), (s * .94, 2.02, 1.68)]
        horn.add(curve(way, (.135, .128, .105, .070, .010), 7), ICE, 'head', 0)
        horn.paint(cone(way[2], way[3], .16, .20), ICE2, .22)
        horn.paint(ball(way[4], .20), HOT, .22)
        for a, dd, l in (((s * .58, 1.60, 1.12), (s * .3, 1, -.3), .24), ((s * .80, 1.62, 1.20), (s * .35, 1, -.45), .20), ((s * .40, 1.60, 1.12), (s * .1, 1, -.35), .17)):
            horn.add(crystal(a, dd, l, .040, 20), ICE2, 'head', .004)
    sh.append(horn)
    gem = Gem('ridge', .015, 2300, 'glow', edge=.01)
    for bone, a, dd, l, w in ((('chest'), (0, 1.94, .52), (0, 1, -.35), .42, .080), ('chest', (.10, 1.93, .30), (.22, 1, -.45), .50, .088), ('chest', (-.11, 1.93, .22), (-.24, 1, -.5), .46, .082),
                              ('spine', (.02, 1.80, .00), (.05, 1, -.6), .46, .084), ('spine', (.02, 1.52, -.26), (-.04, 1, -.6), .36, .072), ('spine', (-.02, 1.45, -.48), (.05, 1, -.65), .31, .064),
                              ('hips', (.01, 1.43, -.70), (-.04, 1, -.7), .28, .058), ('hips', (0, 1.38, -.90), (.04, .9, -.8), .23, .050),
                              ('arm_L', (.52, 1.30, .40), (1, .75, -.35), .30, .060), ('arm_L', (.54, 1.16, .52), (1, .35, .1), .22, .048), ('arm_R', (-.52, 1.30, .40), (-1, .75, -.35), .32, .062), ('arm_R', (-.54, 1.16, .52), (-1, .35, .1), .21, .046),
                              ('thigh_L', (.40, 1.22, -.80), (.8, .9, -.6), .20, .046), ('thigh_R', (-.40, 1.22, -.80), (-.8, .9, -.6), .21, .046)):
        u = V(dd) / np.linalg.norm(dd)
        gem.add(crystal(V(a) - u * .16, dd, l + .16, w, 100 * a[2]), ICE, bone, .003)
        gem.paint(ball(V(a) + u * l, l * .5), ICE2, l * .6)
        gem.paint(ball(V(a) + u * l, l * .12), HOT, l * .3)
    sh.append(gem)
    e = Shell('eyes', .009, 160, 'glow', ao=0)
    e.add(ell(EYE_AT + V(.014, .002, .016), (.019, .015, .034), rot(-14, 35, -16)), ICE2, 'head', 0, sym=True)
    sh.append(e)

    sh += fur.over(sh, {'hide': (1500, .060), 'mantle': (2300, .15), 'forelock': (260, .08)}, grain, width=.30, lift=18, droop=16)
    return Character('form-bull', r, sh, motion(b), scale=.92, lift=0, size=1.7, extras={'walkMps': WALK_MPS * .92, 'runMps': RUN_MPS * .92})


def motion(b):
    r = b.rig

    def tail(s, up, sway, t, n=1):
        for i in range(3):
            b.nod(s, f'tail{i}', up - 5 * i, 0, (sway + sway * i) * wave(t, n, -.09 * i))
        return s

    def ready(s):
        """Head low and forward, horns to what is ahead."""
        s.hips = s.hips + V(0, -.03, 0)
        b.nod(s, 'neck', 8)
        return b.nod(s, 'head', 8)

    def idle(t):
        s = ready(b.rest())
        br = wave(t, 2)
        s.hips = s.hips + V(.02 * wave(t, 1), .010 * br, 0)
        b.nod(s, 'chest', 1.4 * br)
        b.nod(s, 'neck', 2 * br, 7 * wave(t, 1, .1))
        b.nod(s, 'head', -3 * br, 6 * wave(t, 1, .05), 4 * wave(t, 1, .3))
        paw = np.clip((t - .55) / .3, 0, 1)
        up = np.sin(np.pi * paw)
        s.feet[1] = V(0, .16 * up, .20 * np.sin(2 * np.pi * paw))
        s.paws[1] = rot(45 * up)
        p = b.pose(tail(s, 6, 7, t, 2)).rot('jaw', 4 + 4 * br)
        flick = np.sin(np.pi * np.clip((t - .2) / .06, 0, 1))
        return p.rot('ear_L', 0, 0, 26 * flick + 4 * wave(t, 1)).rot('ear_R', 0, 0, -4 * wave(t, 1) - 22 * np.sin(np.pi * np.clip((t - .45) / .06, 0, 1)))

    def walked(s, t):
        ready(s)
        b.nod(s, 'neck', 3 * wave(t, 2, .05))
        b.nod(s, 'hips', 0, 0, 3 * wave(t, 1, .1))
        s.hips[0] += .035 * wave(t, 1, .1)
        tail(s, 6, 5, t)

    def ran(s, t):
        b.nod(s, 'hips', 5 * wave(t, 1, .42))
        b.nod(s, 'neck', 26 + 5 * wave(t, 1, .3))
        b.nod(s, 'head', 14 - 5 * wave(t, 1, .3))
        for i in range(3):
            b.nod(s, f'tail{i}', 44 - 6 * i + 6 * wave(t, 1, -.15 * i))

    def strike(t):
        """The horns go in low and come up through it."""
        dip = keys(t, (0, 0), (.22, 1, ease_out), (.42, 0, ease_in), (1, 0))
        toss = keys(t, (.18, 0), (.46, 1.1, ease_out), (.62, .8), (1, 0))
        s = ready(b.rest())
        s.hips = s.hips + V(0, -.10 * dip + .02 * toss, .16 * dip + .30 * toss)
        b.nod(s, 'hips', 6 * dip - 5 * toss)
        b.nod(s, 'chest', 10 * dip - 10 * toss)
        b.nod(s, 'neck', 28 * dip - 34 * toss, 0, 7 * toss)
        b.nod(s, 'head', 26 * dip - 26 * toss, 10 * toss)
        for k in (0, 1):
            s.feet[k] = V(0, .10 * np.sin(np.pi * np.clip(t / .4, 0, 1)) * (k == 1), .20 * toss)
        return b.pose(tail(s, 30 * max(dip, toss), 4, t)).rot('jaw', 16 * toss)

    def rear(t):
        """Up on the haunches and down again, both forehooves to the ground together."""
        up = keys(t, (0, 0), (.42, 1, ease_out), (.56, .95), (.72, -.12, ease_in), (1, 0))
        s = ready(b.rest())
        k = max(0, up)
        s.hips = s.hips + V(0, .10 * k - .12 * max(0, -up) * 8, -.30 * k)
        b.nod(s, 'hips', -44 * up)
        b.nod(s, 'neck', 24 * k + 14 * max(0, -up) * 8)
        b.nod(s, 'head', 10 * k)
        for i, a in ((0, 0), (1, .12)):
            s.feet[i] = V(0, 1.10 * k + a * k, -.10 * k)
            s.paws[i] = rot(70 * k)
        return b.pose(tail(s, 26 * k, 4, t)).rot('jaw', 22 * k)

    def roar(t):
        k = keys(t, (0, 0), (.25, 1, ease_out), (.8, 1), (1, 0))
        shake = np.sin(2 * np.pi * 7 * t) * k
        s = ready(b.rest())
        s.hips = s.hips + V(0, -.05 * k, -.06 * k)
        b.nod(s, 'chest', -8 * k)
        b.nod(s, 'neck', -34 * k, 3 * shake)
        b.nod(s, 'head', -16 * k, 4 * shake, 3 * shake)
        return b.pose(tail(s, 34 * k, 6, t, 3)).rot('jaw', 30 * k)

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.42, .55), (1, 0))
        s = ready(b.rest())
        s.hips = s.hips + V(.03, -.05, -.12) * e
        b.nod(s, 'neck', -10 * e, 14 * e)
        b.nod(s, 'head', -8 * e, 10 * e, -10 * e)
        return b.pose(tail(s, 14 * e, 3, t)).rot('jaw', 14 * e)

    def leap(t):
        s = b.rest()
        b.nod(s, 'hips', -8 + 2 * wave(t, 1))
        b.nod(s, 'neck', 14)
        for i in range(4):
            s.feet[i] = V(0, .34 if i < 2 else .16, -.10 if i < 2 else -.42)
            s.paws[i] = rot(50)
        return b.pose(tail(s, 40, 5, t))
    return [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, b.gait('Walk', WALK_MPS, WALK_S, duty=.64, lift=.14, extra=walked), True),
            bake(r, 'run', RUN_S, b.gait('Gallop', RUN_MPS, RUN_S, duty=.34, lift=.24, share=.9, extra=ran), True), bake(r, 'leap', 1.0, leap, True),
            bake(r, 'strike', .45, strike), bake(r, 'stamp', .75, rear), bake(r, 'roar', 1.1, roar), bake(r, 'hit', .35, hit)]
