"""The Storm Heron: a wading bird twice a person's height, on legs of copper, in a collar of thundercloud, with a crest of standing
lightning and a beak like a spear. Its wings rest folded; three fans of quills on each (wa, wb, wc) open them like a hand of cards."""
import numpy as np

import matter
from _bell import gold
from _coil import bolt, eyelids, eyes
from build import Character
from form_hawk import Plumage
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, step, wave
from sdf import Prim, Shell, V, ball, bezier, cone, curve, ell, noise, plane, rot, torus

BACK, BACK2, SKY, NIGHT, BREAST, SHADE, FACE = '#3D63C9', '#6C95EE', '#A9CBFF', '#3B3A86', '#FFF8EA', '#C9D8FF', '#FFFBF3'
COPPER, COPPER2, DARK = '#FF9C63', '#FFC49A', '#A8502A'
BEAK, BEAK2, MASK = '#FFB52E', '#FFE08A', '#3A3C7C'
CLOUD, STORM = '#FFFFFF', '#7484DC'
SPARK = '#FFC41C'
IRIS, IRIS2 = '#FFD02E', '#E8741A'
MATTER = {BACK: 'plume', BACK2: 'plume', SKY: 'plume', SHADE: 'plume', NIGHT: 'hair', BREAST: 'plume', COPPER: 'copper', COPPER2: 'copper', DARK: 'copper', BEAK: 'horn', BEAK2: 'horn', CLOUD: 'cloud', STORM: 'cloud', MASK: 'down', FACE: 'down', '*': 'smooth'}
FINE = {'head': .6}
# Small feathers, each over the next; and the horn of a beak.
matter.TABLE['plume'] = (lambda S: S.k * (.0030 * matter._plates(S)[0] + .0012 * matter._strand(S, .0060, 60, 6)), .006, (.62, .85), 0.0, .05, (.74, .74, .86))
matter.TINTS['plume'] = lambda S, t: t * (.86 + .22 * matter._plates(S)[0])[:, None]
matter.TABLE['horn'] = (lambda S: S.k * .0016 * matter._strand(S, .012, 80), .002, (.20, .34), .12, .05, (.80, .62, .40))
LOOK = (.66, .02, .72)
BIG = 1.22      # the head, over life

HIP, KNEE, ANKLE = V(.155, 1.86, -.06), V(.185, 1.02, -.17), V(.20, .085, -.02)
NECK = [V(0, 2.20, .40), V(0, 2.44, .66), V(0, 2.72, .70), V(0, 2.96, .55), V(0, 3.20, .52)]   # its S
HEAD = V(0, 3.33, .66)
SHOULDER, WRIST = V(.20, 2.30, .22), V(.285, 2.24, .34)


def grain(p):
    return np.tile([0.0, -.35, -1.0], (len(p), 1)) * np.where(p[:, 1:2] > 2.5, [1, 2.4, .35], 1.0)


def make():
    r, sh = Rig(), []
    r.joint('root', None, (0, 0, 0)).joint('hips', 'root', (0, 2.02, -.05)).joint('chest', 'hips', (0, 2.10, .20))
    for i, q in enumerate(NECK):
        r.joint(f'neck{i}', 'chest' if i == 0 else f'neck{i - 1}', q)
    r.joint('head', 'neck4', HEAD + V(0, -.02, -.05)).joint('jaw', 'head', HEAD + V(0, -.04, .08))
    r.joint('lid_L', 'head', HEAD, sym=True)
    r.chain('crest', 'head', [HEAD + V(0, .10, -.10), HEAD + V(0, .20, -.40)], spring=(.40, .30, 0.0))
    r.chain('bib', 'neck0', [V(0, 2.12, .50), V(0, 1.90, .52)], spring=(.25, .25, 4.0))
    r.joint('tail', 'hips', (0, 1.98, -.50))
    r.joint('wing_L', 'chest', SHOULDER, sym=True)
    for n in ('wa', 'wb', 'wc'):
        r.joint(n + '_L', 'wing_L', WRIST, sym=True)
    r.joint('thigh_L', 'hips', HIP, sym=True).joint('shin_L', 'thigh_L', KNEE, sym=True).joint('foot_L', 'shin_L', ANKLE, sym=True).joint('toes_L', 'foot_L', ANKLE + V(0, -.03, .10), sym=True)
    r.joint('bolt', 'hips', (0, 2.06, -.05))

    # --- The body: a boat of feathers, slung between the legs.
    s = Shell('body', .017, 2300, soft=.06, edge=.03, ao=.7)
    s.add(ell((0, 2.10, .14), (.255, .275, .40), rot(-16)), BACK, 'chest', 0)
    s.add(ell((0, 2.02, -.22), (.225, .235, .42), rot(-4)), BACK, 'hips', .12)
    s.add(cone((0, 2.02, -.45), (0, 1.97, -.70), .13, .055, flat=((0, 1, 0), .7)), BACK, 'tail', .10)
    R = [.175, .118, .090, .080, .078, .090]
    P = [*NECK, HEAD + V(0, 0, -.05)]
    Q = bezier(P, 15)
    for i in range(15):
        u = i / 3
        b = min(int(u + .5), 4)
        s.add(cone(Q[i], Q[i + 1], np.interp(u, range(6), R), np.interp(u + 1 / 3, range(6), R)), BACK2 if i > 9 else BACK, f'neck{b}' if u < 4.4 else 'head', .05)
    s.add(cone(HIP + V(-.03, .06, .0), HIP * .62 + KNEE * .38, .125, .050), BACK2, 'thigh_L', .07, sym=True)      # breeches
    s.paint(ell((0, 1.88, .22), (.26, .20, .62), rot(-14)), BREAST, .12)
    for i in range(15):                                                                                           # a white throat
        w = np.interp(i / 3, range(6), R)
        d = Q[i + 1] - Q[i]
        n = V(0, -d[2], d[1]) / np.linalg.norm(d)
        s.paint(cone(Q[i] + n * w, Q[i + 1] + n * w, w * .92, w * .92), BREAST, .05)
    s.paint(ell((0, 2.38, -.05), (.17, .16, .60), rot(-6)), BACK2, .14, .7)
    sh.append(s)

    # --- The head: small beside the beak, white, masked in indigo from the beak to the crest.
    H = HEAD
    h = Shell('head', .0085, 1700, soft=.02, edge=.010, ao=.6)
    h.add(ell(H + BIG * V(0, .01, 0), BIG * V(.128, .120, .165)), FACE, 'head', 0)
    h.add(cone(H + BIG * V(0, .0, .08), H + BIG * V(0, -.012, .20), .118, .080), FACE, 'head', .05)
    h.add(ell(H + BIG * V(0, -.075, .03), BIG * V(.092, .060, .13)), FACE, 'head', .04)
    h.add(cone(H + BIG * V(.050, .085, .13), H + BIG * V(.118, .085, -.03), .026, .036), MASK, 'head', .03, sym=True)
    ex = H + BIG * V(.098, .028, .070)
    h.cut(ell(ex + V(.014, 0, .008), (.058, .066, .060)), .012, MASK, sym=True)
    h.paint(cone(H + BIG * V(.10, .045, .10), H + BIG * V(.12, .080, -.12), .062, .074), MASK, .020, sym=True)
    h.paint(cone(H + BIG * V(.06, .010, .21), H + BIG * V(.10, .030, .10), .022, .048), MASK, .012, sym=True)
    h.paint(ell(H + BIG * V(0, .13, -.06), BIG * V(.10, .055, .16)), MASK, .03)
    sh.append(h)
    hinge = eyes(sh, ex, (.056, .064, .054), LOOK, iris=IRIS, deep=IRIS2, lid=MASK, pupil=.46)
    for side, x in (('_L', 1), ('_R', -1)):
        r.pos[r.i('lid' + side)] = hinge * V(x, 1, 1)
    tip = H + V(0, -.085, 1.13)
    k = Shell('beak', .0085, 1100, soft=.01, edge=.008)
    k.add(curve([H + V(0, .008, .15), H + V(0, -.004, .45), H + V(0, -.040, .80), tip], (.080, .054, .034, .004), 9), BEAK, 'head', 0)
    k.cut(curve([H + V(.066, .026, .25), H + V(.050, .018, .36)], (.008, .004), 3), .006, DARK, sym=True)
    k.paint(cone(H + V(0, .06, .15), H + V(0, -.02, .80), .030, .012), BEAK2, .02)
    k.add(curve([H + V(0, -.050, .13), H + V(0, -.058, .45), H + V(0, -.078, .80), tip + V(0, -.012, -.06)], (.060, .040, .025, .003), 9), BEAK2, 'jaw', 0)
    sh.append(k)

    # --- The collar: a thundercloud about its shoulders, open at the breast.
    c = Shell('collar', .018, 2100, soft=.05, edge=.06, ao=.45, light=.4)
    rng = np.random.default_rng(3)
    for i in range(15):
        a = np.radians(-150 + 300 * i / 14)
        y = V(np.sin(a), 0, -np.cos(a))
        q = V(0, 2.32, .36) + V(y[0] * .27, .06 * -y[2] - .10 * max(0, y[2]), y[2] * .27)
        w = .125 + .030 * np.cos(i * 2.4)
        c.add(ell(q, (w, w * .92, w)), CLOUD, 'chest', .03)
        if i % 2:
            d = V(y[0], .55, y[2]) / np.linalg.norm([1, .55])
            c.add(ball(q + d * w * .75, w * .62), CLOUD, 'neck0' if i % 4 == 1 else 'chest', .025)
        d = V(y[0], -.35, y[2])
        c.add(ball(q + d * w * .70 + rng.normal(0, .012, 3), w * .55), CLOUD, 'chest', .025)
    c.paint(Prim(lambda p: p[:, 1] - 2.33 - .03 * noise(p, .15, 4), (0, 0, 0), 9), STORM, .20)
    sh.append(c)

    # --- Legs of copper: rods with rings, a ball for a knee, long toes.
    g = Shell('legs', .0090, 2300, soft=.012, edge=.006, light=.6)
    for n, a, b, wa, wb in (('thigh_L', HIP * .60 + KNEE * .40, KNEE, .040, .034), ('shin_L', KNEE, ANKLE, .036, .030)):
        g.add(cone(a, b, wa, wb), COPPER, n, 0, sym=True)
        for u in ((.16, .30, .44) if n == 'thigh_L' else (.10, .19, .28, .84, .92)):
            g.add(torus(a + (b - a) * u, wa * 1.10, .014, b - a), COPPER2, n, .006, sym=True)
    g.add(ell(KNEE, (.058, .070, .062)), COPPER2, 'shin_L', .02, sym=True)
    g.add(ball(ANKLE, .047), COPPER, 'foot_L', .02, sym=True)
    claws = Shell('claws', .0065, 700)
    for a, l, bone in ((0, .36, 'toes_L'), (30, .32, 'toes_L'), (-30, .32, 'toes_L'), (180, .20, 'foot_L')):
        d = rot(0, a, 0) @ V(0, 0, 1)
        q = V(ANKLE[0], .060, ANKLE[2])
        toe = [q, q + d * l * .45 + V(0, .018, 0), q + d * l + V(0, -.036, 0)]
        g.add(curve(toe, (.036, .028, .021), 6), COPPER, bone, .014, sym=True)
        g.add(ball(toe[1] + V(0, .002, 0), .033), COPPER2, bone, .01, sym=True)
        claws.add(curve([toe[2], toe[2] + d * .05 + V(0, .002, 0), toe[2] + d * .11 + V(0, -.018, 0)], (.018, .013, .002), 5), DARK, bone, 0, sym=True)
    g.keep(plane((0, .002, 0), (0, -1, 0)), .004)
    sh += [g, claws]

    # --- Feathers: the wings in three fans, plumes on breast and back, the tail.
    light = Shell('light', .0062, 1500, 'glow', ao=0)
    w = Plumage('wings', tris=5200, ao=.35)
    out = V(1, .22, 0)
    great = ((0, BACK), (.40, BACK), (.62, NIGHT), (.90, NIGHT), (1, SKY))
    fans = {'wc_L': [(-7 - 1.6 * i, 1.34 - .055 * i, .076, great) for i in range(7)], 'wb_L': [(-13 - 3.4 * i, .98 - .040 * i, .082, great) for i in range(6)],
            'wa_L': [(-24 - 5.0 * i, .62 - .03 * i, .080, ((0, BACK), (.5, BACK2), (1, SKY))) for i in range(5)]}
    for x, side in ((1, '_L'), (-1, '_R')):
        M = V(x, 1, 1)
        n = out * M
        for j, (bone, quills) in enumerate(fans.items()):
            for i, (a, L, wide, cols) in enumerate(quills):
                d = rot(a, 0, 0) @ V(0, 0, -1) + V(-.10, 0, 0)
                q = WRIST + V(-.020 + .012 * j - .0045 * i, .01 - .028 * i, -.05 - .02 * j)
                P_ = w.feather(q * M, d * M, n, L, wide, cols, bone[:-2] + side, .035, nu=5)
                if bone == 'wc_L' and i % 2 == 0 or bone == 'wb_L' and i == 2:
                    for a_, b_ in zip(range(1, 4), range(2, 5)):
                        zig = V(0, .012, 0) * (-1) ** a_
                        light.add(cone(P_[a_] + n * .010 + zig, P_[b_] + n * .010 - zig, .0085, .0065 if b_ < 4 else .003), SPARK, bone[:-2] + side, .002)
        for row, (L, wide, cols) in enumerate((( .40, .070, ((0, BACK), (.7, BACK2), (1, SKY))), (.29, .062, ((0, BACK), (.6, SKY), (1, BREAST))))):    # coverts
            for i in range(7):
                a = -4 - 9.5 * i
                d = rot(a, 0, 0) @ V(0, 0, -1) + V(-.06, 0, 0)
                q = WRIST + V(.022 + .014 * row - .002 * i, .055 - .035 * i, .03 - .015 * i + .03 * row)
                w.feather(q * M, d * M, n, L, wide, cols, 'wing' + side, .06, nu=5, sides=(1,))
        for i in range(5):     # scapulars, over the wing's root
            q = V(.13 + .025 * i, 2.40 - .022 * i, .16 - .03 * i)
            w.feather(q * M, V(.10, -.22 - .05 * i, -1) * M, V(.75 + .1 * i, .75, 0) * M, .62 - .03 * i, .060, ((0, BACK2), (.6, SKY), (1, BREAST)), 'chest', .02, nu=5, sides=(1,))
    sh.append(w)
    f = Plumage('plumes', tris=2600, ao=.4)
    for i in range(11):        # a long soft bib
        a = np.radians(-62 + 12.4 * i)
        n = V(np.sin(a), .1, np.cos(a))
        q = V(np.sin(a) * .17, 2.17 - .03 * abs(i - 5) % 2 * .03, .38 + np.cos(a) * .15)
        L = .58 - .035 * abs(i - 5) + .05 * (i % 2)
        f.feather(q, V(np.sin(a) * .22, -1, -.10), n, L, .050, ((0, BREAST), (.7, BREAST), (1, SHADE)), {'bib0': .6, 'bib1': .4} if i % 2 else 'bib0', -.05, nu=6)
    for i in range(6):         # the tail
        for x in ((1, -1) if i else (1,)):
            a = np.radians(7 * i)
            f.feather(V(x * .018 * i, 2.03 - .008 * i, -.52), V(x * np.sin(a), -.20, -np.cos(a)), V(0, 1, -.2), .52 - .025 * i, .066, ((0, BACK), (.5, BACK), (.7, NIGHT), (1, SKY)), 'tail', .10, nu=5)
    sh.append(f)
    # Streamers from the nape, and the crest itself, which is lightning.
    for x in (1, -1):
        for i, (up, L, wide) in enumerate(((.16, 1.02, .050), (-.02, .80, .046), (-.24, .58, .044))):
            f.feather(H + V(x * (.045 + .02 * i), .105 - .03 * i, -.10), V(x * (.16 + .05 * i), up, -1), V(x * .55, 1, .1), L, wide,
                      ((0, MASK), (.35, NIGHT), (.60, BACK2), (1, BREAST)), {'crest0': .5, 'crest1': .5} if i == 0 else 'crest0', .20, nu=9)
    for i, (x, up, L, b) in enumerate(((0, 1.15, .66, 'crest0'), (.05, .60, .72, 'crest0'), (-.05, .72, .60, 'crest0'), (.03, 2.3, .46, 'head'), (-.03, .25, .70, 'crest1'))):
        a = H + V(x, .118 - .004 * i, .03 - .050 * i)
        d = V(x * 2.2, up, -1) / np.linalg.norm([x * 2.2, up, 1])
        bolt(light, a, a + d * L, .023, b, seed=60 + i, n=5, wild=.13, tines=1)
    for i, a in enumerate((-118, -62, 40, 96, 150)):      # it flickers in the collar too
        d = V(np.sin(np.radians(a)), .30, -np.cos(np.radians(a)))
        q = V(0, 2.32, .36) + d * V(.36, .2, .36)
        bolt(light, q, q + (d + V(0, .5, 0)) * .30, .017, 'chest', seed=80 + i, n=3, wild=.20, tines=1)
    # Light at the knees and along the beak's edge.
    for x in (1, -1):
        light.add(torus(KNEE * V(x, 1, 1) + V(0, .085, .008), .043, .012, KNEE - HIP), SPARK, 'thigh_L' if x > 0 else 'thigh_R', 0)
        light.add(torus(KNEE * V(x, 1, 1) + V(0, -.085, .012), .041, .012, ANKLE - KNEE), SPARK, 'shin_L' if x > 0 else 'shin_R', 0)
        light.add(curve([H + V(x * .071, -.030, .24), H + V(x * .047, -.036, .45), H + V(x * .029, -.061, .80), tip + V(0, .0, .015)], (.007, .009, .009, .006), 8), SPARK, 'head', 0)
    bolt(light, (0, 2.06, -.50), (0, 2.06, .42), .040, 'bolt', seed=9, n=7, wild=.08)
    gold(light)
    sh.append(light)
    return Character('creature-thunderstilt', r, sh, moves(r, tip), scale=1.0, lift=-.6, size=1.25, extras={'walkMps': 1.3, 'runMps': 4.5})


def moves(r, tip):
    pitch = lambda d: np.degrees(np.arctan2(d[2], d[1]))  # noqa: E731  from straight up, toward +Z
    line = [*NECK, r.at('head')]
    REST = [pitch(b - a) for a, b in zip(line, line[1:])]

    def body(y=0.0, x=0.0, zz=0.0, nod=0.0, chest=0.0):
        p = Pose(r)
        p.base = nod + chest
        return p.move('hips', x, y, zz).rot('hips', nod).rot('chest', chest)

    def neck(p, bend=(0, 0, 0, 0, 0), beak=0.0, yaw=0.0, roll=0.0, to=None, k=1.0):
        """Each part of the neck pitched from its rest by `bend`, or toward the pitches `to` by k; the beak kept `beak` degrees
        below level, whatever the neck does."""
        turned = p.base
        for i in range(5):
            want = bend[i] if to is None else bend[i] * (1 - k) + (to[i] - REST[i]) * k
            p.rot(f'neck{i}', want - turned, yaw * .2, 0)
            turned = want
        return p.rot('head', beak - turned, yaw * .4, roll)

    def feet(p, l=(0, 0, 0), r_=(0, 0, 0), tl=0.0, tr=0.0, curl=(0, 0)):
        """Each sole off its rest by (x, y, z), pitched by t; toes curled while it is in the air."""
        for side, x, o, t, c in (('_L', 1, l, tl, curl[0]), ('_R', -1, r_, tr, curl[1])):
            a = ANKLE * V(x, 1, 1) + V(*o)
            p.reach('thigh' + side, 'shin' + side, 'foot' + side, a, (0, 0, -1), rot(t))
            p.rot('toes' + side, c)
        return p

    def wings(p, up=0.0, fan=0.0, flap=0.0, rear=0.0):
        """up: degrees off the flank; fan 0 to 1: the quills opened; rear: the open wing tipped up to face ahead."""
        for side, x in (('_L', 1), ('_R', -1)):
            p.rot('wing' + side, 0, 0, x * (up + flap)).rot('wa' + side, -12 * fan).rot('wb' + side, -40 * fan).rot('wc' + side, -72 * fan)
            p.rot('wing' + side, rear).rot('wing' + side, 0, 0, x * rear * .55)
        return p

    def lids(p, shut=0.0, smile=0.0):
        return eyelids(p, LOOK, shut, smile, 140, 130)

    def breeze(p, t, a=1.0):
        return p.rot('crest0', 3 * a * wave(t, 2), 4 * a * wave(t, 1, .2)).rot('crest1', 5 * a * wave(t, 2, -.15), 6 * a * wave(t, 1, .05)).rot('bib0', 2 * a * wave(t, 1, .3)).rot('bib1', 3 * a * wave(t, 1, .15))

    def idle(t):
        """It stands as herons do, one leg drawn up; looks about in small quick turns, then is still again."""
        b = wave(t, 2)
        look = keys(t, (.08, 0), (.12, 24, ease_out), (.40, 24), (.45, -20, ease_out), (.70, -20), (.76, 0, ease))
        tilt = keys(t, (.18, 0), (.22, 14, ease_out), (.34, 14), (.38, 0))
        p = body(.012 * b, .055, 0, .8 * b, 0)
        neck(p, (2 * b, 3 * b, 2 * b, 1 * b, 0), 4 + 2 * b, look, tilt)
        lift = .34 + .012 * wave(t, 1, .2)
        feet(p, (-.03, 0, 0), (.03, lift, .10), 0, 62, (0, 34))
        wings(breeze(p, t), 1.5 + 1.5 * b).rot('tail', 3 * wave(t, 2, .2))
        return lids(p, max(keys(t, (.10, 0), (.12, 1), (.135, 0)), keys(t, (.60, 0), (.618, 1), (.63, 1), (.65, 0))))

    def gait(t, mps, T, stance, lift, sink, nod, thrust):
        stride = mps * T * stance
        f = {}
        for side, ph in (('l', 0.0), ('r', .5)):
            z, y, a, down = step(t + ph, stride, lift, stance)
            u = 0 if down else np.sin(np.pi * ((t + ph) % 1 - stance) / (1 - stance))
            f[side] = ((0, y + .02 * (a > 0) * a / 34, z), a if down else a + 46 * u, 0 if not down else -max(a, 0), 40 * u)
        w = wave(t, 1, .02)
        p = body(-sink + .035 * np.cos(4 * np.pi * (t - .05)), .045 * w, 0, nod, 0)
        p.rot('hips', 0, 4 * wave(t, 1, .25), -2.5 * w)
        s = wave(t, 2, .10)                                                  # the head waits, then catches up
        neck(p, tuple(thrust * s * q + e for q, e in zip((1.0, .9, .3, -.7, -.9), (nod * .8, nod * .7, nod * .5, nod * .4, nod * .3))), 5 + 2 * s, -3 * w)
        feet(p, f['l'][0], f['r'][0], f['l'][1], f['r'][1], (f['l'][2] + f['l'][3], f['r'][2] + f['r'][3]))
        return breeze(p, t, 1.4)

    def walk(t):
        return lids(wings(gait(t, 1.3, 1.36, .62, .26, .045, 3, 9), 2 + 2 * wave(t, 2)).rot('tail', 3 * wave(t, 2, .2)))

    def run(t):
        return lids(wings(gait(t, 4.5, .66, .34, .34, .11, 15, 11), 46, .55, 13 * wave(t, 2, .1)).rot('tail', -6 + 5 * wave(t, 2, .2)))
    SPEAR = (100, 116, 122, 122, 118)

    def coiled(k, t=0.0):
        """The neck folded into a tight S, the wings thrown open behind the blow."""
        p = body(-.10 * k, 0, -.12 * k, -10 * k, 0)
        neck(p, tuple(q * k for q in (-34, -44, -30, 6, 44)), 8 * k)
        feet(p, (.02 * k, 0, .20 * k), (-.02 * k, 0, -.16 * k))
        return wings(p, 96 * k, .85 * k, 2 * np.sin(38 * t) * k, 58 * k)

    def windup(t):
        return lids(breeze(coiled(ease_out(t), t), t, 2), .18 * t)

    def strike(t):
        """The spear: from the coil to full stretch in three frames, and lightning goes on from the point."""
        f = keys(t, (0, 0), (.14, 1, ease_out), (.36, .97), (.92, 0, ease), (1, 0))
        c = keys(t, (0, 1), (.13, 0, ease_out), (1, 0))
        p = body(-.10 * c - .17 * f, 0, -.12 * c + .24 * f, -10 * c + 17 * f, 0)
        neck(p, tuple(q * c for q in (-34, -44, -30, 6, 44)), 8 * c + 29 * f, to=SPEAR, k=f)
        feet(p, (.02 * max(c, f), 0, .20 * c + .46 * f), (-.02 * max(c, f), 0, -.16 * c - .26 * f), 0, 22 * f, (0, -22 * f))
        wings(p, 96 * c + 66 * f, .85 * c + .8 * f, 0, 58 * c)
        p.rot('jaw', 9 * keys(t, (0, 0), (.10, 1), (.2, 0)))
        out = keys(t, (.08, 0), (.13, .7), (.19, 1.0), (.34, 1.15), (.40, 0, ease_in))
        if out > 0:      # the bolt waits in the body; here it is put to the point of the beak
            R_, x = p.world('head')
            at = x + R_ @ (tip - r.at('head'))
            d = R_ @ V(0, -.075, 1.0)
            d /= np.linalg.norm(d)
            a = np.degrees(np.arctan2(-d[1], d[2]))
            i = r.i('bolt')
            Rh, xh = p.world('hips')
            p.R[i] = Rh.T @ rot(a)
            p.T[i] = Rh.T @ (at + d * (.53 + .55 * (out - 1)) - xh) - r.offset(i)
        return lids(breeze(p, t, 2), .15 * f)

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.5, .5), (1, 0, ease))
        p = body(-.05 * e, .055 * (1 - e), -.10 * e, -9 * e, 0)
        neck(p, tuple(q * e for q in (-16, -24, -8, 12, 14)), 4 - 26 * e, 16 * e, 14 * e)
        u = 1 - e
        feet(p, (-.03 * u, 0, .10 * e), (.03 * u, .34 * u, .10 - .30 * e), 0, 62 * u, (0, 34 * u))
        return lids(wings(p, 1.5 + 44 * e, .5 * e), .9 * e)

    def death(t):
        """Its knees go; it sinks straight down, folds its wings about itself, and lays its neck along the ground."""
        a = keys(t, (0, 0), (.14, -.05, ease_out), (.62, 1, ease_in), (.70, .97), (.80, 1), (1, 1))
        n = keys(t, (.12, 0), (.74, 1, ease_in), (.84, .97), (.92, 1), (1, 1))
        p = body(-1.72 * a, .055 * (1 - a), .06 * a, 6 * a, 0)
        neck(p, (0, 0, 0, 0, 0), 4 + 8 * n, 0, 4 * n, to=(84, 146, 122, 92, 84), k=n)
        u = max(0, 1 - 2 * a)
        for side, x in (('_L', 1), ('_R', -1)):      # the long shanks fold flat beneath it, knees behind
            o = V(-.03 * u if x > 0 else .03 * u + .02 * a, .34 * u if x < 0 else 0, .10 * u if x < 0 else 0) + V(x * .10 * a, .0, .42 * a)
            p.reach('thigh' + side, 'shin' + side, 'foot' + side, ANKLE * V(x, 1, 1) + o, (x * .25 * a, .12 * a, -1), rot(0))
        w = keys(t, (0, 0), (.30, 1), (.80, 0, ease))
        wings(p, 1.5 + 60 * w + 7 * n, .7 * w)
        p.rot('bib0', -30 * n).rot('bib1', -30 * n).rot('tail', 10 * n)
        return lids(p, keys(t, (.3, 0), (.75, 1), (1, 1)))

    def joy(t):
        """The dance: wings up, a bow and a bounce from foot to foot, the beak pointed at the sky."""
        b = abs(np.sin(2 * np.pi * t))
        up = wave(t, 1)
        p = body(-.10 + .10 * b, .05 * up, 0, -5, 0)
        p.rot('hips', 0, 0, -4 * up)
        neck(p, (-10 - 5 * b, -26, -30 - 6 * b, -8, 12), -34 - 9 * b, 10 * up, 12 * up)
        feet(p, (0, .20 * max(0, up), .04), (0, .20 * max(0, -up), .04), 26 * max(0, up), 26 * max(0, -up), (24 * max(0, up), 24 * max(0, -up)))
        wings(p, 92, .85, 14 * wave(t, 2, .15), 46 + 12 * wave(t, 2, .3)).rot('tail', 9 * wave(t, 2))
        return lids(breeze(p, t, 2), 0, 1)

    def sleep(t):
        """On one leg, the neck folded down between its shoulders, the beak on its breast; the storm in its crest dies down."""
        b = wave(t, 1)
        p = body(-.03 + .012 * b, .060, 0, 2 + .5 * b, 0)
        neck(p, (-46, -58, -40, 26, 62), 66 + 1.5 * b, 9, 5)
        feet(p, (-.03, 0, 0), (.03, .40, .06), 0, 66, (0, 38))
        wings(p, 4 + 1.2 * b).rot('crest0', 12, 0, 0).rot('crest1', 10 + b).rot('bib0', -10).rot('tail', 5)
        return lids(p, 1)

    def graze(t):
        """It fishes in the grass: bowed over its own toes, stock still, then the beak goes down, twice."""
        dip = keys(t, (.40, 0), (.44, 1, ease_out), (.52, .1, ease), (.56, 1, ease_out), (.66, 0, ease), (1, 0))
        b = wave(t, 2)
        p = body(-.16 - .06 * dip, .02 * b, .05, 15 + 3 * dip, 0)
        neck(p, (0, 0, 0, 0, 0), 62 + 16 * dip, 6 * keys(t, (0, 0), (.15, 1, ease), (.34, -1, ease), (.40, 0, ease), (1, 0)), 0, to=(74 + 10 * dip, 104 + 12 * dip, 140 + 14 * dip, 164 + 8 * dip, 160 + 8 * dip), k=1)
        feet(p, (0, 0, .16), (0, 0, -.14))
        wings(breeze(p, t, .6), 3 + b).rot('tail', -4 + 2 * b)
        return lids(p, keys(t, (.70, 0), (.72, 1), (.735, 1), (.76, 0)))
    return [bake(r, 'idle', 4.8, idle, True), bake(r, 'walk', 1.36, walk, True), bake(r, 'run', .66, run, True), bake(r, 'windup', .5, windup),
            bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', 1.1, death), bake(r, 'joy', 1.2, joy, True),
            bake(r, 'sleep', 5.0, sleep, True), bake(r, 'graze', 6.4, graze, True)]
