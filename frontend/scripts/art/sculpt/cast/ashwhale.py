"""The Ashwhale, the Smoulder Leviathan: a whale of ash and ember that swims through the sky. Its back is a crust of cooled lava
broken into plates with the melt alight between them, its throat is pleated with fire, its fins and flukes burn away at their
trailing edges, and it spouts a fountain of sparks. It rests on the ground in the source; the clips hold it up."""
import numpy as np

from _ember import FIRE, GOLD, HOT, blink, blinks, eyes, onto, unit, _smax
from build import Character
from matter import cells
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, bezier, cone, ell, noise, rot

HIDE, HIDE2, BELLY, BLUSH = '#7C71A8', '#5F5590', '#FFE9D6', '#F2A07C'
CRUST, CRUST2, GROOVE = '#8D8199', '#C4B8C4', '#8A2F35'
BALEEN, MAW, TONGUE = '#FFE2A0', '#8E2A3A', '#FF9A88'
IRIS, DEEP = '#FFB728', '#C2500E'
MATTER = {HIDE: 'skin', HIDE2: 'skin', BELLY: 'skin', BLUSH: 'skin', CRUST: 'stone', CRUST2: 'stone', GROOVE: 'flesh', BALEEN: 'bone', MAW: 'flesh', TONGUE: 'flesh',
          IRIS: 'smooth', DEEP: 'smooth', '#2A1420': 'smooth', '#140A12': 'smooth', '#FFFFFF': 'smooth', '*': 'skin'}
HOVER = 1.28
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.4, 2.0, 4.2, 1.0

# The body's line: where its middle runs, and how thick it is there. (z, y, half width, half height)
LINE = np.array([(1.72, .66, .10, .10), (1.55, .655, .285, .215), (1.25, .645, .430, .350), (.85, .635, .530, .465), (.40, .630, .560, .520), (-.10, .640, .500, .480), (-.60, .670, .355, .360),
                 (-1.05, .720, .205, .230), (-1.40, .770, .110, .150), (-1.62, .800, .070, .085)])


def mid(z):
    zs = LINE[::-1, 0]
    return np.array([np.interp(z, zs, LINE[::-1, i]) for i in (1, 2, 3)])


def trunk():
    out = []
    for a, b in zip(LINE, LINE[1:]):
        k = (a[3] + b[3]) / max(a[2] + b[2], 1e-6)          # taller or flatter than round
        flat = ((0, 1, 0), min(k, 1.0)) if k < 1 else ((1, 0, 0), 1 / k)
        m_ = lambda r: r[2] if k < 1 else r[3]  # noqa: E731, B023
        out.append((cone((0, a[1], a[0]), (0, b[1], b[0]), m_(a), m_(b), flat=flat), (a[0] + b[0]) / 2))
    return out


def smile(p, gap=0.0, wall=.42):
    """Over the lower jaw: a long line that dips under the eye and lifts to the lip."""
    z = p[:, 2]
    y = np.interp(z, [.30, .55, .80, 1.05, 1.35, 1.75], [.60, .52, .49, .54, .64, .70])
    return np.maximum(p[:, 1] - y + gap, wall - z) * .85


def make():
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('body', 'root', (0, .64, .05)).joint('head', 'body', (0, .66, .62)).joint('jaw', 'head', (0, .56, .52))
    for i, z in enumerate((-.35, -.78, -1.20)):
        r.joint(f'tail{i}', 'body' if i == 0 else f'tail{i - 1}', (0, mid(z)[0], z))
    r.joint('fluke_L', 'tail2', (.10, .795, -1.50), sym=True)
    FIN = [V(.44, .46, .52), V(.86, .33, .36), V(1.20, .30, .10), V(1.46, .36, -.22)]
    for i in range(3):
        r.joint(f'fin{i}_L', 'body' if i == 0 else f'fin{i - 1}_L', FIN[i], sym=True)
    r.chain('streamF', 'fin2_L', [FIN[3], FIN[3] + V(.06, .02, -.30)], spring=(.10, .16, 0), sym=True)
    r.chain('streamT', 'fluke_L', [(.80, .86, -1.86), (.86, .88, -2.16)], spring=(.10, .16, 0), sym=True)
    HOLE = V(0, 1.075, .74)
    r.chain('spout', 'head', [HOLE, HOLE + V(0, .28, -.04)])
    r.joint('orbit0', 'body', (0, .64, 0)).joint('orbit1', 'body', (0, .64, -.4))
    sh = []

    form = trunk()
    bone = lambda z: 'head' if z > .60 else 'body' if z > -.20 else 'tail0' if z > -.62 else 'tail1' if z > -1.05 else 'tail2'  # noqa: E731
    s = Shell('body', .0175, 5200, soft=.13, edge=.02)
    for q, z in form:
        s.add(q, HIDE, bone(z), .10)
    s.add(ell((0, .86, .95), (.33, .20, .52), rot(8)), HIDE, 'head', .16)                                  # the brow, down to the lip
    s.add(ell((.36, .66, .82), (.19, .17, .24)), HIDE, 'head', .10, sym=True)                              # round the eye
    s.add(cone((0, .98, -.62), (0, 1.13, -.88), .085, .030, flat=((1, 0, 0), .55)), HIDE2, 'tail0', .10)   # a small hooked back fin
    for z in (-1.0, -1.14, -1.28, -1.41):                                                                  # knuckles down the tail
        s.add(ell((0, mid(z)[0] + mid(z)[2] * .98, z), (.050, .042, .055)), HIDE2, bone(z), .04)
    # Pale beneath, blushing where the pale begins.
    pale = Prim(lambda p: (p[:, 1] - np.interp(p[:, 2], [-1.7, -.9, -.2, .4, .9, 1.7], [.72, .55, .42, .47, .52, .70]) - .03 * noise(p, .22, 3)) * .9, (0, 0, 0), 99.0)
    s.paint(Prim(lambda p: pale(p) - .06, (0, 0, 0), 99.0), BLUSH, .14, .75)
    s.paint(pale, BELLY, .07)
    s.paint(Prim(lambda p: (.98 - p[:, 1]) * .8 + .04 * noise(p, .2, 5), (0, 0, 0), 99.0), HIDE2, .22, .8)
    low = Prim(smile, (0, 0, 0), 99.0)
    s.cut(low, .012, MAW)
    j = Shell('jaw', .0170, 2200, soft=.05, edge=.02, ao=.8)
    for q, z in form[:6]:
        j.add(q, HIDE, 'jaw', .10)
    j.add(ell((0, .55, .98), (.47, .34, .52)), HIDE, 'jaw', .12)                                           # the deep throat of a gulper
    j.paint(Prim(lambda p: pale(p) - .06, (0, 0, 0), 99.0), BLUSH, .12, .6)
    j.paint(Prim(lambda p: pale(p) - .02, (0, 0, 0), 99.0), BELLY, .06)
    j.keep(Prim(lambda p: smile(p, .013, .30), (0, 0, 0), 99.0), .012)
    j.cut(ell((0, .60, .95), (.36, .20, .66)), .04, MAW)
    j.add(ell((0, .44, .92), (.23, .08, .46)), TONGUE, 'jaw', .03)
    s.cut(ell((0, .54, .98), (.37, .20, .60)), .03, MAW)
    mouth = Shell('hearth', .020, 400, 'glow', ao=0)                                                         # the fire at the back of its mouth
    mouth.add(ell((0, .56, .60), (.27, .15, .14)), GOLD, 'body', 0)
    mouth.paint(ell((0, .54, .70), (.15, .10, .08)), HOT, .06)
    bal = Shell('baleen', .010, 900, ao=.6)
    for i in range(20):
        z = .60 + i * .045
        w = mid(z)[1] * (.80 - .10 * (i / 19) ** 3)
        y = float(np.interp(z, [.55, .80, 1.05, 1.35, 1.75], [.52, .49, .54, .64, .70]))
        bal.add(cone((w * .94, y + .045, z), (w * .86, y - .10 + .05 * (i / 19), z - .012), .027, .017, flat=((0, 0, 1), .62)), BALEEN, 'head', .004, sym=True)
    # The skin of it all, for things to be laid on.
    skin = Shell('skin', .02, 0)
    skin.ops = [o for o in s.ops if o[0] == 'add'] + [o for o in j.ops if o[0] == 'add'][:-1]

    # --- The throat's pleats, and the fire down in them.
    def pleat(p):
        """(metres round the body to the nearest pleat, how wide it is here)."""
        z = p[:, 2]
        y, w, h = (np.interp(z, LINE[::-1, 0], LINE[::-1, q]) for q in (1, 2, 3))
        a = np.degrees(np.arctan2(p[:, 0] / w, (y - p[:, 1]) / h))
        near = np.clip(np.round(a / 16.5), -4, 4)
        ends = np.interp(np.abs(near), [0, 4], [1.64, 1.34]), np.interp(np.abs(near), [0, 4], [-.50, -.16]) + .07 * (np.abs(near) % 2)
        t = np.clip((ends[0] - z) / .30, 0, 1) * np.clip((z - ends[1]) / .55, 0, 1)
        out = np.maximum(z - ends[0], ends[1] - z)
        return np.maximum(np.abs(a - near * 16.5) * np.pi / 180 * (w + h) / 2, out), .0215 * np.clip(t, 0, 1) ** .5

    def groove(p):
        g, w = pleat(p)
        return _smax([g - w, -(skin.field(p) + w * 1.1)], .006)
    for q in (s, j):
        q.cut(Prim(groove, (0, .3, .5), 99.0), .014, GROOVE)
    glow = Shell('pleats', .0105, 1900, 'glow', soft=.05, ao=0)
    glow.add(ell((0, .36, .52), (.60, .36, 1.12)), FIRE, 'body', 0)

    def lit(p):
        g, w = pleat(p)
        d = skin.field(p)
        return _smax([g - w * .80, d + .008, -.030 - d], .004)
    glow.field = lit
    base = Shell('base', .02, 0, soft=.13, edge=.02)
    base.ops = [(o, q, k, _lin(CRUST), b) for o, q, k, _c, b in skin.ops if b != 'jaw']

    def held(p, bones):
        W = base.attributes(p, bones)[1]
        W[p[:, 2] > .34] = np.eye(len(bones))[bones.index('jaw')]
        t = np.clip((p[:, 2] + .35) / .7, 0, 1)[:, None] * np.clip(1.5 - (p[:, 2] - .7) / .5, 0, 1)[:, None]
        return _lin(FIRE) * (1 - t) + _lin(GOLD) * t, W
    glow.attributes = held
    sh += [s, j, mouth, bal, glow]

    # --- The crust: plates of cooled lava over the back, the melt alight between them.
    def back(p, k=0.0):
        """Under 0 where the crust lies: a saddle from the brow to the tail with a broken edge."""
        z = p[:, 2]
        edge = np.interp(z, [-1.35, -1.0, -.5, .1, .7, 1.15, 1.42], [1.02, .86, .80, .78, .86, .92, 1.10]) + .060 * noise(p, .20, 8) + .03 * noise(p, .09, 9)
        return (edge - p[:, 1] + k) * .8
    hole = ball(HOLE, .085)

    def plates(p):
        bent = p + .035 * np.stack([noise(p, .16, q) for q in (11, 12, 13)], 1)
        _, e = cells(bent * V(1, 1, .80), .235, 6)
        e2 = e * .235 * .5
        d = skin.field(p)
        dome = .018 * np.clip(e2 / .06, 0, 1) ** .5                                                        # each plate swells to its middle
        return _smax([d - .022 - dome, .0135 - e2, back(p), .012 - (d + .03), -hole(p)], .012)
    cr = Shell('crust', .0135, 5600, soft=.12, edge=.012, ao=.9)
    for q, z in form:
        cr.add(Prim(lambda p: np.full(len(p), 9.0), q.centre, q.radius), CRUST, bone(z), 0)
    cr.field = plates
    # Colour and weights go by the trunk it lies on.
    def attributes(p, bones):
        c, W = base.attributes(p, bones)
        t = np.clip((p[:, 1] - .92) / .22 + .5 * noise(p, .12, 4), 0, 1)[:, None] * .75
        return c * (1 - t) + _lin(CRUST2) * t, W
    cr.attributes = attributes
    melt = Shell('melt', .021, 2600, 'glow', soft=.12, ao=0)
    for o, q, k, _c, b in skin.ops:
        if b != 'jaw':
            melt.ops.append((o, q, k, _lin(FIRE), b))
    inner = melt.field
    melt.field = lambda p: _smax([inner(p) - .009, back(p, .012), -.05 - inner(p), -hole(p)], .008)
    melt.paint(Prim(lambda p: -noise(p, .22, 4) * .12 - .01, (0, 0, 0), 99.0), GOLD, .10)
    melt.paint(Prim(lambda p: .05 - noise(p, .22, 4) * .12, (0, 0, 0), 99.0), HOT, .06)
    sh += [cr, melt]

    fins(sh, FIN)
    spout(sh, HOLE)
    q, n = onto(skin, (1.2, .695, .91), (-1, 0, 0), 1.2)
    s.add(ell(q - V(.05, -.01, .01), (.115, .125, .165)), HIDE, 'head', .06, sym=True)
    eyes(sh, r, q - V(.022, 0, -.012), unit(n * .8 + V(.15, .02, .45)), .110, HIDE2, iris=IRIS, deep=DEEP, open_=.50)
    # A line of lit pores down each side, as other whales have barnacles.
    pores = Shell('pores', .0095, 420, 'glow', soft=.05, ao=0)
    for i, z in enumerate((.42, .26, .06, -.12, -.33, -.50, -.70, -.88, -1.06)):
        c, m_ = onto(skin, (1.2, .70 + .035 * np.sin(i * 2.2) - .02 * (z < -.6), z), (-1, 0, 0), 1.2)
        k = .030 - .0018 * i
        pores.add(ell(c, (k * .5, k, k * 1.25)), HOT if i % 2 else GOLD, bone(z), 0, sym=True)
    sh.append(pores)
    # Cinders that wheel round it.
    cin = Shell('cinders', .0095, 420, 'glow', ao=0)
    rng = np.random.default_rng(9)
    for i in range(16):
        a, R_, z = rng.uniform(0, 6.283), rng.uniform(.78, 1.02), rng.uniform(-1.3, .9)
        q = rng.uniform(.016, .030)
        cin.add(ell((np.cos(a) * R_, .64 + np.sin(a) * R_ * .62, z), (q, q * .7, q * 1.2), rot(*rng.uniform(0, 90, 3))), HOT if i % 3 else GOLD, f'orbit{i % 2}', 0)
    sh.append(cin)
    return Character('creature-ashwhale', r, sh, moves(r), lift=-.6, size=2.2, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


def _lin(c):
    from sdf import srgb
    return srgb(c)


def blade(s, e, pts, chord, thick, bones, top, tips, seed, up=(0, 1, 0)):
    """A fin along pts: chord ahead of and behind its bone, knuckled in front, burning away behind. e: the shell of its fire."""
    n = 14
    P = bezier(pts, n)
    w = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(chord)), chord)
    up = V(up)
    rng = np.random.default_rng(seed)
    for i in range(n):
        d = unit(P[i + 1] - P[i])
        b = unit(np.cross(up, d))
        b = b if b[2] < 0 else -b                                                    # toward its trailing edge
        N = unit(np.cross(d, b))
        name = bones[min(int(i / n * len(bones)), len(bones) - 1)]
        a0 = P[i] + b * w[i] * .30
        for f0, f1, k in ((-.22, -.22, .34), (.10, .10, .42), (.42, .42, .36)):
            s.add(cone(P[i] + b * w[i] * f0, P[i + 1] + b * w[i + 1] * f1, w[i] * k, w[i + 1] * k, flat=(N, thick / .34)), top, name, .02, sym=True)
        if i % 2 == 0 and i < n - 1:
            s.add(ball(P[i] - b * w[i] * .50, w[i] * .13), top, name, .03, sym=True)
        if i > 1:
            q = w[i] * rng.uniform(.50, .85) * tips
            o = a0 + b * w[i] * .34
            lean = d * rng.uniform(.25, .60)
            e.add(cone(o - b * w[i] * .10, o + (b + lean * .5) * q * .55, w[i] * .115, w[i] * .085, flat=(N, .55)), FIRE, name, .006, sym=True)
            e.add(cone(o + (b + lean * .5) * q * .55, o + (b + lean) * q * 1.15, w[i] * .085, .006, flat=(N, .7)), FIRE, name, .004, sym=True)
            e.paint(ball(o - b * w[i] * .08, w[i] * .16), HOT, w[i] * .16, sym=True)
            e.paint(ball(o + b * w[i] * .10, w[i] * .20), GOLD, w[i] * .16, sym=True)


def fins(sh, FIN):
    s = Shell('fins', .0115, 3000, soft=.09, edge=.02)
    e = Shell('fringe', .0095, 2600, 'glow', soft=.09, ao=0)
    blade(s, e, [FIN[0] - V(.16, -.04, -.04), *FIN], (.34, .36, .32, .25, .11), .105, ['fin0_L', 'fin0_L', 'fin1_L', 'fin2_L'], HIDE, 1.0, 3)
    blade(s, e, [V(0, .800, -1.44), V(.24, .800, -1.50), V(.52, .815, -1.66), V(.80, .860, -1.88)], (.20, .30, .27, .10), .090, ['tail2', 'fluke_L', 'fluke_L', 'fluke_L'], HIDE, 1.0, 5)
    s.paint(Prim(lambda p: (p[:, 1] - np.where(p[:, 2] < -1.2, .80 + .10 * np.clip(np.abs(p[:, 0]) - .3, 0, 1) ** 1.5, np.interp(np.abs(p[:, 0]), [.3, .86, 1.2, 1.46], [.45, .32, .29, .35]))) * 1.0 + .006, (0, 0, 0), 99.0), BELLY, .012)
    # Ribbons of flame from each tip.
    t = Shell('streams', .0085, 1100, 'glow', soft=.08, ao=0)
    for stem, a, d in (('streamF', FIN[3], V(.10, .03, -.62)), ('streamT', V(.80, .86, -1.86), V(.10, .04, -.62))):
        pts = [a - unit(d) * .06, a + d * .30 + V(.03, .04, 0), a + d * .62 + V(-.01, -.03, 0), a + d + V(.03, .03, 0)]
        P = bezier(pts, 9)
        q = np.interp(np.linspace(0, 1, 10), [0, .25, .7, 1], [.030, .034, .020, .005])
        for i in range(9):
            t.add(cone(P[i], P[i + 1], q[i], q[i + 1], flat=((1, .3, 0), .6)), FIRE, f'{stem}{0 if i < 4 else 1}_L', .006, sym=True)
        t.paint(ball(P[1], .12), GOLD, .16, sym=True)
    sh += [s, e, t]


def spout(sh, o):
    """A crater for a blowhole, and out of it a fountain of fire that curls over like a fern."""
    rim = Shell('crater', .011, 500, ao=.5)
    for i in range(9):
        a = np.radians(i * 40)
        rim.add(ell(o + V(np.cos(a) * .085, .012 + .012 * (i % 2), np.sin(a) * .095), (.042, .036, .042)), CRUST2 if i % 2 else CRUST, 'head', .02)
    f = Shell('fountain', .0105, 2600, 'glow', soft=.10, ao=0)
    f.add(ell(o + V(0, -.005, 0), (.085, .035, .09)), HOT, 'head', 0)
    f.add(cone(o, o + V(0, .34, -.03), .058, .046), GOLD, {'spout0': .8, 'spout1': .2}, .02)
    f.paint(cone(o, o + V(0, .26, -.02), .06, .03), HOT, .04)
    rng = np.random.default_rng(2)
    for i in range(7):
        a = np.radians(i * 360 / 7 + 12)
        d = V(np.cos(a), 0, np.sin(a) * .9)
        h, w = rng.uniform(.50, .64), rng.uniform(.20, .30)
        pts = [o + V(0, .22, -.02), o + d * w * .28 + V(0, h * .86, -.03), o + d * w * .78 + V(0, h, -.04), o + d * w * 1.22 + V(0, h * .78, -.05), o + d * w * 1.10 + V(0, h * .58, -.05)]
        P = bezier(pts, 10)
        q = np.interp(np.linspace(0, 1, 11), [0, .3, .7, 1], [.036, .032, .022, .006])
        for k in range(10):
            f.add(cone(P[k], P[k + 1], q[k], q[k + 1]), GOLD if k < 5 else FIRE, {'spout0': max(0, 1 - k / 4), 'spout1': min(1, k / 4)}, .008)
        e = P[-1] + V(0, -.075, 0)
        f.add(cone(e + V(0, .045, 0), e, .005, .021), GOLD, 'spout1', 0)                                    # a drop that falls from it
        f.add(ball(o + d * w * rng.uniform(.3, .8) + V(0, h + rng.uniform(.06, .16), 0), rng.uniform(.010, .018)), HOT, 'spout1', 0)
    sh += [rim, f]


def moves(r):
    def swim(p, t, amp, n=1, fin=1.0, lag=.13):
        """The beat runs back from the chest: small at the head, wide at the flukes."""
        w = lambda k: np.sin(2 * np.pi * (n * t - lag * k))  # noqa: E731
        p.rot('body', amp * .16 * w(0)).rot('head', -amp * .20 * w(-.4))
        for i, k in enumerate((.42, .70, .95)):
            p.rot(f'tail{i}', amp * k * w(i + 1.0))
        p.sym('fluke', amp * .45 * w(4.4), 0, amp * .35 * w(4.2))
        for i, k in enumerate((.7, .8, 1.0)):
            p.sym(f'fin{i}', 0, 0, fin * 13 * k * np.sin(2 * np.pi * (n * t - .12 * i + .1)))
        p.sym('fin0', fin * 6 * np.sin(2 * np.pi * (n * t + .3)), 0, 0)
        return p

    def fire(p, t, n=1, up=0.0, blow=0.0):
        """The fountain breathes and leans; the cinders wheel."""
        k = .5 - .5 * np.cos(2 * np.pi * n * t)
        p.move('spout0', y=.03 * k + up).move('spout1', y=.05 * k + .5 * up)
        p.rot('spout0', blow * .5 + 3 * wave(t, n, .1), 0, 3 * wave(t, n)).rot('spout1', blow * .6 + 7 * wave(t, n, -.1), 9 * wave(t, n, .2), 7 * wave(t, n, -.2))
        p.rot('orbit0', 0, 0, 360 * t).rot('orbit1', 0, 0, -360 * t)
        return p

    def idle(t):
        p = Pose(r).move('root', y=HOVER + .07 * wave(t, 1), x=.03 * wave(t, 1, .25))
        p.rot('root', 2 * wave(t, 1, .3), 3 * wave(t, 1, .1), 3.5 * wave(t, 1, .55))
        swim(p, t, 9, 1, .8)
        p.rot('head', 0, 6 * wave(t, 1, .05), 0).rot('jaw', 1 + 1 * wave(t, 2))
        return blink(fire(p, t, 2), blinks(t, .22, .70))

    def walk(t):
        p = Pose(r).move('root', y=HOVER + .06 * wave(t, 1, .2))
        p.rot('root', 2 + 2 * wave(t, 1, .1), 0, 2 * wave(t, 1, .4))
        return blink(fire(swim(p, t, 14, 1, 1.1).rot('jaw', 2), t, 1, 0, -12), blinks(t, .4, w=.03))

    def run(t):
        p = Pose(r).move('root', y=HOVER + .07 * wave(t, 1, .2))
        p.rot('root', 3 + 4 * wave(t, 1, .1))
        swim(p, t, 20, 1, .7)
        p.sym('fin0', 0, -24, -14).sym('fin1', 0, -14, 0)                            # fins laid back along the flanks
        return fire(p.rot('jaw', 1), t, 1, -.06, -46)

    def coil(k, t=0.0):
        p = Pose(r).move('root', y=HOVER + .16 * k, z=-.46 * k)
        p.rot('root', -13 * k).rot('body', -4 * k).rot('head', -11 * k).rot('jaw', 24 * k)
        for i, a in enumerate((9, 14, 18)):
            p.rot(f'tail{i}', a * k)
        p.sym('fluke', 12 * k).sym('fin0', 0, 16 * k, 26 * k).sym('fin1', 0, 0, 16 * k).sym('fin2', 0, 0, 14 * k)
        return p

    def windup(t):
        return fire(coil(ease_out(t)).rot('root', 0, 0, 2 * np.sin(22 * t) * t), t * .125, 8, .10 * t, 0)

    def strike(t):
        """The gulp: it falls on what is before it with its whole weight, and shuts."""
        a = keys(t, (0, 1), (.16, 0, ease_out), (1, 0))
        out = keys(t, (0, 0), (.16, 1, ease_out), (.34, .92), (1, 0, ease))
        p = coil(a).move('root', y=-.34 * out, z=1.0 * out).rot('root', 15 * keys(t, (0, 0), (.16, 1, ease_out), (.40, .3), (1, 0)))
        p.rot('jaw', 40 * keys(t, (0, .1), (.09, 1, ease_out), (.20, 0, ease_in), (1, .06)))
        p.rot('head', -12 * keys(t, (0, 0), (.09, 1), (.20, -.8), (.5, 0)))
        for i, q in enumerate((8, 13, 17)):
            p.rot(f'tail{i}', q * keys(t, (0, 0), (.18, -1.3, ease_out), (.45, 1), (.72, -.4), (1, 0)))
        p.sym('fin0', 0, -34 * out, -30 * out).sym('fin1', 0, -10 * out, -14 * out)
        return fire(p, .125 + t * .55, 1, .22 * out, -26 * out)

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.45, .5), (1, 0))
        p = swim(Pose(r), 0, 9, 1, .8).move('root', y=HOVER - .08 * e, z=-.22 * e).rot('root', -7 * e, 7 * e, 13 * e)
        p.rot('head', -6 * e, 9 * e).rot('jaw', 1 + 15 * e).rot('tail0', 10 * e).rot('tail1', 13 * e).sym('fin0', 0, 0, 24 * e).rot('body', 0)
        p.rot('root', 2 * wave(0, 1, .3) * (1 - e), 3 * wave(0, 1, .1) * (1 - e), 3.5 * wave(0, 1, .55) * (1 - e)).rot('head', 0, 6 * wave(0, 1, .05) * (1 - e))
        return blink(fire(p, 0, 1, -.10 * e, 14 * e), e)

    def death(t):
        """Its fire goes down into it, and it settles on the ground like a ship."""
        k = keys(t, (.10, 0), (.62, 1, ease_in), (1, 1))
        j = keys(t, (.62, 0), (.71, 1, ease_out), (.84, 0))
        lie = ease(np.clip((t - .45) / .4, 0, 1))
        p = swim(Pose(r), .1 * t, 9 * (1 - k), 1, .8 * (1 - k))
        p.move('root', y=HOVER * (1 - k) + .05 * j - .05 * lie, z=.10 * k)
        p.rot('root', 9 * np.sin(np.pi * min(1, t / .62)) + 4 * lie, 0, 12 * np.sin(np.pi * min(1, t / .5)) * (1 - lie) + 7 * lie)
        for i, a in enumerate((-4, -7, -8)):
            p.rot(f'tail{i}', a * lie - 8 * (k - lie))
        p.sym('fin0', 0, -10 * lie, -9 * lie + 26 * (k - lie)).sym('fin1', 0, 0, -3 * lie + 16 * (k - lie)).sym('fin2', 0, 0, -9 * lie)
        p.rot('head', 2 * lie).rot('jaw', 1 - lie)
        fire(p, .125 * t, 1, -.62 * k, 0)
        p.move('orbit0', y=-2.6 * k).move('orbit1', y=-2.6 * k)                    # its cinders go out
        return blink(p, min(1, 1.4 * k))

    def joy(t):
        """It rolls from side to side in the air, eyes shut, clapping its fins, and blows its fountain high."""
        w = wave(t, 1)
        p = Pose(r).move('root', y=HOVER + .10 + .10 * wave(t, 2, .1), x=.10 * w).rot('root', -8 + 3 * wave(t, 2), 5 * w, 30 * w)
        swim(p, t, 17, 1, 0)
        for i, a in enumerate((26, 18, 14)):
            p.sym(f'fin{i}', 0, 0, a * np.sin(2 * np.pi * (2 * t - .10 * i)))
        p.rot('head', -6, 0, -8 * w).rot('jaw', 11 + 5 * wave(t, 2))
        return blink(fire(p, t, 2, .16 + .05 * wave(t, 2), 0), 1)

    def sleep(t):
        """Hung in the air close over the ground, as the great ones sleep in the sea: fins down, its fires low."""
        b = wave(t, 1)
        p = Pose(r).move('root', y=HOVER * .46 + .05 * b).rot('root', 5 + 1.2 * wave(t, 1, .2), 0, 4 + 1.5 * wave(t, 1, .3))
        swim(p, t, 3, 1, .25)
        p.sym('fin0', 0, -14, -26).sym('fin1', 0, -8, -16).sym('fin2', 0, 0, -10).rot('head', 6 + b)
        return blink(fire(p, t, 1, -.16, 12), 1)

    def graze(t):
        """It feeds as whales do: nose down along the ground, the great mouth ajar, turning slowly from one side to the other."""
        w = wave(t, 1)
        p = Pose(r).move('root', y=HOVER * .55 + .05 * wave(t, 2)).rot('root', 13 + 2 * wave(t, 2, .1), 7 * w, 9 * wave(t, 1, .2))
        swim(p, t, 9, 1, .8)
        p.rot('head', 5, 9 * wave(t, 1, .06)).rot('jaw', 13 + 6 * wave(t, 2, .3)).sym('fin0', 0, -10, -8)
        return blink(fire(p, t, 2), max(.15, blinks(t, .30, .80)))
    return [bake(r, 'idle', 4.6, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'run', RUN_S, run, True), bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.3, death), bake(r, 'joy', 1.6, joy, True),
            bake(r, 'sleep', 6.4, sleep, True), bake(r, 'graze', 6.4, graze, True)]

