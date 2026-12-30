"""A village hen: a russet layer, broad as a loaf, gold in the neck, a red comb that flops over one eye. She holds her head still in the
world while her body walks out from under it, and then thrusts it on: that is what makes a hen of her."""
import numpy as np

import _coil
import matter
from _coil import eyelids, eyes
from build import Character
from form_hawk import Plumage
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, step, wave
from sdf import Shell, V, ball, bezier, cone, curve, ell, noise, plane, rot, shift

BACK, BREAST, DOWN, GOLD, HONEY, DARK, TAIL, SHEEN = '#B0501E', '#C9682A', '#D98A48', '#E09A34', '#F0BE62', '#7A3214', '#33241C', '#2F5246'
COMB, WATTLE, LEG, SCALE, BEAK, HORN, CLAW = '#D42A1E', '#C22420', '#E2B048', '#F0CC78', '#E0B45C', '#C08A3C', '#8A6A3C'
IRIS, IRIS2 = '#FFB040', '#F08A20'
_coil.SCLERA = '#5A2410'     # a bird shows no white
matter.TABLE['plume'] = (lambda S: S.k * (.0030 * matter._plates(S)[0] + .0012 * matter._strand(S, .0060, 60, 6)), .006, (.62, .85), 0.0, .05, (.74, .74, .86))
matter.TINTS['plume'] = lambda S, t: t * (.86 + .22 * matter._plates(S)[0])[:, None]
MATTER = {**{c: 'plume' for c in (BACK, BREAST, DOWN, GOLD, HONEY, DARK, TAIL, SHEEN)}, COMB: 'skin', WATTLE: 'skin', LEG: 'leather', SCALE: 'leather', BEAK: 'leather', HORN: 'leather', CLAW: 'leather',
          IRIS: 'wet', IRIS2: 'wet', '*': 'plume'}
FINE = {'head': .6, 'comb': .6, 'legs': .7}
LOOK = (.86, .02, .50)

HIP, KNEE, ANKLE = V(.042, .160, .012), V(.049, .086, -.022), V(.049, .016, .004)
NECK = [V(0, .250, .088), V(0, .292, .114), V(0, .332, .122)]
HEAD = V(0, .376, .134)
WING = V(.074, .252, .056)


def grain(p):
    return np.tile([0.0, -.55, -1.0], (len(p), 1)) * np.where((p[:, 1:2] > .28) & (p[:, 2:3] > .05), [1, 2.4, .5], 1.0)


def make():
    r, sh = Rig(), []
    r.joint('root', None, (0, 0, 0)).joint('hips', 'root', (0, .205, -.020)).joint('chest', 'hips', (0, .212, .045))
    for i, q in enumerate(NECK):
        r.joint(f'neck{i}', 'chest' if i == 0 else f'neck{i - 1}', q)
    r.joint('head', 'neck2', HEAD + V(0, -.012, -.006)).joint('jaw', 'head', HEAD + V(0, -.006, .020))
    r.joint('lid_L', 'head', HEAD, sym=True)
    r.chain('comb', 'head', [HEAD + V(0, .032, .012), HEAD + V(.005, .072, .000)], spring=(.45, .16, 0.0))
    r.chain('wattle', 'head', [HEAD + V(.011, -.025, .030), HEAD + V(.012, -.062, .032)], spring=(.30, .14, 3.0), sym=True)
    r.joint('tail', 'hips', (0, .248, -.122))
    r.joint('wing_L', 'chest', WING, sym=True).joint('wtip_L', 'wing_L', WING + V(.016, -.012, -.060), sym=True)
    r.joint('thigh_L', 'hips', HIP, sym=True).joint('shin_L', 'thigh_L', KNEE, sym=True).joint('foot_L', 'shin_L', ANKLE, sym=True)

    # --- The body: a deep round breast, a back that runs down and up again into the tail, breeches of down.
    s = Shell('body', .0052, 1900, soft=.022, edge=.012, ao=.7)
    ruffle = lambda p: .0018 * noise(p, .018, 3)  # noqa: E731
    s.add(shift(ell((0, .204, -.022), (.086, .080, .108), rot(8)), ruffle), BACK, 'hips', 0)
    s.add(shift(ell((0, .200, .052), (.080, .082, .076)), ruffle), BREAST, 'chest', .040)
    s.add(cone((0, .226, -.084), (0, .272, -.146), .054, .024, flat=((1, 0, 0), .8)), BACK, 'tail', .035)
    s.add(ell((0, .164, -.064), (.066, .046, .060)), DOWN, 'hips', .035)
    P = [V(0, .226, .062), *NECK[1:], HEAD + V(0, -.004, -.004)]
    Q, R = bezier(P, 10), (.066, .044, .031, .026)
    for i in range(10):
        u = i / 10 * 3
        s.add(cone(Q[i], Q[i + 1], np.interp(u, range(4), R), np.interp(u + .3, range(4), R)), GOLD, f'neck{min(int(u), 2)}', .020)
    s.add(cone(HIP + V(.002, .010, -.004), HIP * .30 + KNEE * .70, .040, .0165), DOWN, 'thigh_L', .022, sym=True)
    s.paint(ell((0, .140, .00), (.080, .036, .110)), DOWN, .040, .8)
    sh.append(s)

    # --- The head: small, bare and red about the eye, a comb of five points that has fallen to the left.
    H, B = HEAD, 1.24                                                      # a fifth over life, to be read from ten steps
    h = Shell('head', .0028, 1100, soft=.007, edge=.003, ao=.6)
    h.add(ell(H, B * V(.0265, .0275, .0320)), GOLD, 'head', 0)
    h.add(cone(H + B * V(0, .002, .012), H + B * V(0, -.003, .034), B * .0215, B * .0125), WATTLE, 'head', .010)
    ex = H + B * V(.0195, .0050, .0110)
    h.paint(ell(ex, B * V(.0135, .0155, .0185)), WATTLE, .005, sym=True)
    h.paint(ell(H + B * V(.026, -.010, -.010), B * V(.009, .008, .007)), '#F2E4D0', .003, sym=True)
    h.cut(ell(ex + B * V(.004, 0, .002), B * V(.0095, .0108, .0108)), .003, WATTLE, sym=True)
    sh.append(h)
    hinge = eyes(sh, ex, B * V(.0090, .0102, .0102), LOOK, iris=IRIS, deep=IRIS2, lid=WATTLE, pupil=.42)
    for side, x in (('_L', 1), ('_R', -1)):
        r.pos[r.i('lid' + side)] = hinge * V(x, 1, 1)
    k = Shell('beak', .0019, 420, soft=.003, edge=.002)
    k.add(curve([H + B * V(0, .003, .026), H + B * V(0, .001, .046), H + B * V(0, -.011, .060)], B * V(.0135, .0088, .0014), 7), BEAK, 'head', 0)
    k.cut(cone(H + B * V(.0075, .004, .042), H + B * V(.0062, .004, .047), B * .0016, B * .0014), .001, HORN, sym=True)
    k.add(curve([H + B * V(0, -.008, .022), H + B * V(0, -.010, .040), H + B * V(0, -.012, .050)], B * V(.0110, .0070, .0016), 6), HORN, 'jaw', 0)
    sh.append(k)
    c = Shell('comb', .0021, 900, soft=.004, edge=.002, ao=.4, light=.4)
    c.add(ell(H + B * V(0, .027, .006), B * V(.0054, .0110, .0330)), COMB, 'head', 0)
    for z, up, w in ((.034, .016, .0062), (.020, .028, .0072), (.004, .036, .0078), (-.013, .032, .0074), (-.028, .020, .0062)):
        a = H + B * V(0, .026, z)
        c.add(curve([a, a + B * V(.003, up * .6, -.002), a + B * V(.012, up, -.007)], (B * w, B * w * .82, B * w * .30), 5, flat=((1, 0, 0), .55)), COMB, {'comb0': .6, 'comb1': .4}, .004)
    c.add(ell(H + B * V(.0100, -.031, .025), B * V(.0054, .0175, .0105), rot(0, 0, 6)), WATTLE, 'wattle0_L', .003, sym=True)
    sh.append(c)

    # --- Yellow legs, and toes with a claw on each.
    g = Shell('legs', .0026, 1100, soft=.004, edge=.002, light=.5)
    scute = lambda p: .0005 * np.sin(p[:, 1] * 900)  # noqa: E731
    g.add(cone(HIP * .35 + KNEE * .65, KNEE, .0120, .0098), LEG, 'thigh_L', 0, sym=True)
    g.add(shift(cone(KNEE, ANKLE, .0095, .0080), scute), LEG, 'shin_L', .004, sym=True)
    g.add(ball(ANKLE, .0105), SCALE, 'foot_L', .005, sym=True)
    for a, L in ((2, .062), (34, .054), (-30, .054), (180, .028)):
        d = rot(0, a, 0) @ V(0, 0, 1)
        q = V(ANKLE[0], .0125, ANKLE[2])
        g.add(curve([q, q + d * L * .5 + V(0, .003, 0), q + d * L + V(0, -.005, 0)], (.0088, .0074, .0056), 6), LEG, 'foot_L', .004, sym=True)
        g.add(curve([q + d * L + V(0, -.004, 0), q + d * (L + .009) + V(0, -.002, 0), q + d * (L + .017) + V(0, -.009, 0)], (.0046, .0034, .0008), 4), CLAW, 'foot_L', .001, sym=True)
    g.keep(plane((0, .001, 0), (0, -1, 0)), .001)
    sh.append(g)

    # --- Feathers: folded wings, hackles over the shoulders, a saddle, and the tail held high.
    w = Plumage('wings', tris=2600, ao=.35)
    for x, side in ((1, '_L'), (-1, '_R')):
        M = V(x, 1, 1)
        n = V(1, .30, 0) * M
        for i in range(7):                                                # the flight feathers, gone dark
            d = rot(9 - 6.0 * i, 0, 0) @ V(0, 0, -1) + V(.02 - .02 * i, 0, 0)
            w.feather((WING + V(.019 - .0010 * i, -.010 - .010 * i, -.020)) * M, d * M, n, .150 - .009 * i, .0150, ((0, BACK), (.5, DARK), (1, TAIL)), 'wtip' + side, .03, nu=5)
        for row, (L, wide, cols, up, z) in enumerate(((.088, .0145, ((0, BACK), (.7, BREAST), (1, DARK)), .004, .004), (.060, .0135, ((0, DARK), (.6, BACK), (1, GOLD)), .010, .024))):
            for i in range(6):
                d = rot(4 - 8.0 * i, 0, 0) @ V(0, 0, -1) + V(.02, 0, 0)
                w.feather((WING + V(.023 + .004 * row - .0006 * i, up - .0110 * i, z - .002 * i)) * M, d * M, n, L, wide, cols, 'wing' + side, .04, nu=4, sides=(1,))
    sh.append(w)
    f = Plumage('plumes', tris=3000, ao=.4)
    rng = np.random.default_rng(4)
    for row, (u, L, wide, count) in enumerate(((.88, .040, .0100, 13), (.70, .048, .0110, 13), (.50, .056, .0125, 15), (.30, .064, .0145, 17), (.10, .070, .0165, 17))):         # hackles
        q0, d0 = Q[int(u * 10)], Q[int(u * 10) + 1] - Q[int(u * 10)]
        d0 = d0 / np.linalg.norm(d0)
        rad = np.interp(u * 3, range(4), R)
        for i in range(count):
            a = 2 * np.pi * (i + .5 * (row % 2)) / count
            n = np.cos(a) * V(1, 0, 0) + np.sin(a) * np.cross(d0, V(1, 0, 0))
            f.feather(q0 + n * (rad + .0075 - .0030 * row / 3), -d0 * 1.0 + n * .30, n, L * rng.uniform(.9, 1.1), wide, ((0, GOLD), (.6, GOLD), (.85, HONEY), (1, BREAST)), ('neck2', {'neck2': .5, 'neck1': .5}, 'neck1', {'neck1': .4, 'neck0': .6}, {'neck0': .7, 'chest': .3})[row], .04, nu=4, sides=(1,))
    for row, (y, z, ry) in enumerate(((.222, .108, .080), (.200, .124, .087), (.176, .122, .087), (.152, .106, .080), (.134, .080, .066))):      # the breast, scalloped
        for i in range(11):
            a = np.radians(-80 + 16 * (i + .5 * (row % 2) - .25))
            n = V(np.sin(a), .10 - .22 * row, np.cos(a))
            n = n / np.linalg.norm(n)
            f.feather(V(np.sin(a) * ry, y, .040 + np.cos(a) * (z - .034)) + n * .006, V(np.sin(a) * .10, -1, -.10 - .30 * row), n, .044, .0180, ((0, BACK), (.55, BREAST), (1, DOWN)), 'chest', .06, nu=4, sides=(1,))
    for i in range(12):                                                   # the saddle, falling either side of the back
        a = (-1) ** i * (6 + 7.5 * (i // 2))
        n = V(np.sin(np.radians(a)), np.cos(np.radians(a)), 0)
        f.feather(V(0, .204, -.064 - .004 * (i % 3)) + n * V(.082, .080, 0), V(np.sin(np.radians(a)) * .8, -.10 + .15 * np.cos(np.radians(a)), -1), n, .080, .0120, ((0, BACK), (.6, BREAST), (1, GOLD)), 'hips', .10, nu=4, sides=(1,))
    for i in range(6):                                                    # the tail, folded like a roof
        for x in ((1, -1) if i else (1,)):
            up = 1.35 - .17 * i
            f.feather(V(x * (.004 + .0056 * i), .262 - .006 * i, -.116), V(x * (.05 + .05 * i), up, -1), V(x, .25, .1 * i), (.126 - .007 * i), .0215, ((0, DARK), (.35, TAIL), (.75, TAIL), (1, SHEEN)), 'tail', .10, nu=5)
    sh.append(f)
    return Character('hub-hen', r, sh, moves(r), scale=1.2, lift=0, size=.44, extras={'walkMps': .41, 'runMps': 2.04})


def moves(r):
    def body(y=0.0, z=0.0, nod=0.0, x=0.0, sway=0.0):
        p = Pose(r)
        p.base = nod
        return p.move('hips', x, y, z).rot('hips', nod, 0, sway)

    def neck(p, bend=(0, 0, 0), beak=0.0, yaw=0.0, roll=0.0):
        """Each part of the neck pitched from its rest by `bend` in the world, and the beak `beak` below level, whatever the body does."""
        turned = p.base
        for i in range(3):
            p.rot(f'neck{i}', bend[i] - turned, yaw * .25, 0)
            turned = bend[i]
        return p.rot('head', beak - turned, yaw * .25, roll)

    def feet(p, l=(0, 0, 0), r_=(0, 0, 0), tl=0.0, tr=0.0):
        for side, x, o, t in (('_L', 1, l, tl), ('_R', -1, r_, tr)):
            p.reach('thigh' + side, 'shin' + side, 'foot' + side, ANKLE * V(x, 1, 1) + V(*o), (0, 0, -1), rot(t))
        return p

    def wings(p, out=0.0, up=0.0):
        """out: off the flank, degrees; up: how far the tips are fanned up."""
        for side, x in (('_L', 1), ('_R', -1)):
            p.rot('wing' + side, up * .3, x * -out * .35, x * out).rot('wtip' + side, up, x * -out * .25, 0)
        return p

    def lids(p, t, *at, shut=0.0):
        k = max([shut, *(np.sin(np.pi * np.clip((t - a) / .022, 0, 1)) for a in at)])
        return eyelids(p, LOOK, k)

    def jerk(t, *kv):
        """Held, then all at once to the next: how a bird looks about."""
        v = kv[0][1]
        for a, w in kv[1:]:
            v = v + (w - v) * ease(np.clip((t - a) / .018, 0, 1))
        return v

    def idle(t):
        br = wave(t, 3)
        yaw = jerk(t, (0, 0), (.09, 38), (.21, 12), (.33, -44), (.45, -40), (.52, 4), (.66, 30), (.78, -16), (.92, 0))
        roll = jerk(t, (0, 0), (.13, 16), (.21, 0), (.37, -20), (.52, 0), (.70, 14), (.78, 0))
        up = jerk(t, (0, 0), (.21, -7), (.33, 4), (.52, -9), (.78, 3), (.92, 0))
        p = body(y=.0016 * br, nod=1.0 * br, sway=1.5 * wave(t, 1))
        neck(p, (up, up * .6, up * .2), up * .3, yaw, roll).rot('tail', 3 * jerk(t, (0, 0), (.33, 1), (.40, 0), (.66, 1), (.72, 0)))
        return lids(feet(wings(p, .6 * br)), t, .10, .335, .53, .79)

    def gait(t, seconds, mps, run=0.0):
        stance = .62 - .22 * run
        half = mps * seconds * stance
        fl, fr = step(t, half, .030 + .030 * run, stance), step(t + .5, half, .030 + .030 * run, stance)
        lift = lambda f: (0, f[1] * .35 if f[3] else f[1], f[0])  # noqa: E731
        u = (2 * t + .12) % 1.0                                             # a hold and a thrust to every step
        hold = .66
        far = mps * seconds / 2 * hold
        z = far * (.5 - u / hold) if u < hold else far * (-.5 + ease((u - hold) / (1 - hold)))
        thrust = 0 if u < hold else np.sin(np.pi * (u - hold) / (1 - hold))
        tip = np.degrees(np.arctan2(z * (1 - .6 * run), .135))
        p = body(y=-.004 + .006 * abs(wave(t, 1, .1)) - .010 * run, nod=2 + 13 * run + 1.5 * thrust, x=.006 * wave(t, 1, .02), sway=-4.5 * wave(t, 1, .02) * (1 - .3 * run))
        neck(p, (tip + 24 * run, tip * 1.1 + 20 * run, tip * .7 + 8 * run), 3 + 5 * thrust + 4 * run, 0, 0)
        p.rot('tail', 4 * thrust + 10 * run, 5 * wave(t, 1))
        flap = run * (26 + 24 * wave(t, 2))
        wings(p, flap, run * (30 + 26 * wave(t, 2, -.12)))
        return feet(p, lift(fl), lift(fr), fl[2] * .8, fr[2] * .8)

    def walk(t):
        return lids(gait(t, .62, .34), t)

    def run(t):
        return lids(gait(t, .30, 1.7, 1.0), t)

    def down(t, k, far=0.0, hit=0.0):
        """Tipped over her feet, k of the way to the ground with her beak."""
        p = body(y=-.022 * k, z=-.014 * k, nod=34 * k + 3 * hit)
        neck(p, (112 * k + 5 * hit, (128 + 5 * hit) * k, (140 + 4 * hit) * k), (74 - 8 * hit) * k, far * k, 0)
        return p.rot('tail', 10 * k + 6 * hit)

    def peck(t):
        """Three pecks, a look, two more, and the head comes up with something in it."""
        k = keys(t, (0, 0), (.08, 1, ease_out), (.40, .96), (.47, .10, ease), (.58, .10), (.65, 1, ease_out), (.86, .96), (.95, 0, ease), (1, 0))
        hit = max(np.sin(np.pi * np.clip((t - a) / .055, 0, 1)) for a in (.10, .19, .29, .67, .76))
        far = 14 * jerk(t, (0, -.4), (.17, .6), (.27, -.2), (.60, 1), (.74, .2), (.95, -.4))
        p = down(t, k * (1 - .10 * (1 - hit)), far, hit)
        for a in (.49, .53, .97):                                          # swallowed
            p.rot('head', -7 * np.sin(np.pi * np.clip((t - a) / .03, 0, 1)))
        p.rot('jaw', 14 * hit)
        return lids(feet(wings(p, 2 * hit)), t, .50, .90)

    def scratch(t):
        """One foot rakes the earth back, the other, and she steps back to see what is there."""
        p = body(y=-.006, z=-.010, nod=10, sway=0)
        L, R_, tl, tr = [0, 0, 0], [0, 0, 0], 0, 0
        for a, foot in ((.06, 0), (.20, 0), (.36, 1), (.50, 1)):
            u = np.clip((t - a) / .13, 0, 1)
            if 0 < u < 1:
                z, y = keys(u, (0, 0), (.35, .062, ease_out), (.62, -.070, ease_in), (1, 0, ease)), keys(u, (0, 0), (.20, .036), (.38, .004), (.62, .010), (.80, .030), (1, 0))
                turn_ = keys(u, (0, 0), (.3, -18), (.62, 52), (1, 0))
                (L if foot == 0 else R_)[1:] = [y, z]
                tl, tr = (turn_, tr) if foot == 0 else (tl, turn_)
        side = keys(t, (0, 0), (.05, 1, ease), (.32, 1), (.38, -1, ease), (.62, -1), (.68, 0, ease), (1, 0))
        p.move('hips', -.020 * side).rot('hips', 0, 0, 7 * side)
        k = keys(t, (0, .12), (.62, .12), (.70, 1, ease_out), (.93, 1), (1, .12, ease))
        hit = max(np.sin(np.pi * np.clip((t - a) / .05, 0, 1)) for a in (.73, .83))
        q = p.base + 26 * k
        p.rot('hips', 26 * k).move('hips', 0, -.018 * k, -.006 * k)
        p.base = q
        neck(p, (112 * k + 5 * hit, 128 * k + 5 * hit, 140 * k), 74 * k - 8 * hit, 18 * side * (1 - k), 8 * side * (1 - k))
        return lids(feet(wings(p, 5 * abs(side)), L, R_, tl, tr), t, .34, .66)

    def preen(t):
        """Round over her shoulder, and her beak runs down one feather after another."""
        k = keys(t, (0, 0), (.12, 1, ease), (.86, 1), (1, 0, ease))
        nib = wave(t, 11) * k
        p = body(nod=-4 * k, sway=-3 * k)
        turned = p.base
        for i, (x, y) in enumerate(((-10, 46), (24, 52), (46, 50))):
            p.rot(f'neck{i}', (x - (turned if i == 0 else 0)) * k * (.5 if i else 1), y * k, 0)
        p.rot('head', (26 + 5 * nib + 10 * wave(t, 2)) * k, 24 * k, 20 * k).rot('jaw', 8 * max(0, nib))
        p.rot('wing_L', 0, -6 * k, 16 * k).rot('wtip_L', 10 * k, 0, 0)
        return lids(feet(p), t, shut=.55 * k)

    def roost(t):
        """Down on her keel with her feathers out, asleep but for one look."""
        br = wave(t, 2)
        p = body(y=-.104 + .0020 * br, z=.004, nod=-3 + 1.2 * br)
        wake = keys(t, (.60, 0), (.62, 1), (.70, 1), (.76, 0))
        neck(p, (-30 + 12 * wake, 16 - 8 * wake, 34 - 26 * wake), 16 - 14 * wake, 20 * wake, 0)
        wings(p, 6 + 1.5 * br, -4).rot('tail', 12)
        for side, x in (('_L', 1), ('_R', -1)):
            p.reach('thigh' + side, 'shin' + side, 'foot' + side, ANKLE * V(x, 1, 1) + V(0, 0, .012), (0, 0, -1), rot(0))
        return lids(p, t, shut=1 - wake)
    return [bake(r, 'idle', 5.6, idle, loop=True), bake(r, 'walk', .62, walk, loop=True), bake(r, 'run', .30, run, loop=True), bake(r, 'peck', 3.2, peck, loop=True),
            bake(r, 'scratch', 3.4, scratch, loop=True), bake(r, 'preen', 3.6, preen, loop=True), bake(r, 'roost', 6.0, roost, loop=True)]
