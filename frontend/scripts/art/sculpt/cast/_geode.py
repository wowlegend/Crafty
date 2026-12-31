"""The Geode line: a tortoise whose shell is a geode. The baby carries buds of ice, the youth a crown of spires, and the elder a
whole winter hill: snow, rock, little firs, and a cleft in its side where the crystals shine. All three are laid out about one metre
long; Character.scale makes them their size."""
from types import SimpleNamespace as NS

import numpy as np

import matter
from _ice import FROST, ICE, PALE_ICE, Ice, eyes, shut
from build import Character
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, both, cone, ell, noise, plane, rot, shift

SKIN, SKIN2, CREAM, BLUSH = '#8FDCD3', '#4FB3BE', '#FBF3DC', '#F7A9B4'   # hide, its darker back and knees, throat and belly, cheeks
STONE, STONE2, RIM = '#5E97EA', '#A2CBFA', '#EEF6FF'                      # the shell's plates, their hearts, the frost between them
SNOW, ROCK, FIR, FIR2, BARK = '#FAFDFF', '#7C93BC', '#2FA08A', '#63C9A6', '#8A6A55'
LILAC, HOT = '#8B8CFF', '#EAFBFF'                                         # where a crystal leaves the shell; the light in the cleft
MAW, TONGUE, NAIL, NOSTRIL = '#8A3B5A', '#F391A6', '#EAF6FA', '#2E6F80'
IRIS, BRIGHT, DEEP = '#8F6BFF', '#9FF4FF', '#5A3FE0'
LIP = '#3F7F96'


def _snow(S):
    return S.k * (.0040 * matter.fbm(S.p, .09 * S.k, 3, 211) + .0006 * noise(S.p, .004 * S.k, 212))


def _hide(S):
    """Small round scales, soft with age, one here and there larger."""
    _, e = matter.cells(S.p, .024 * S.k, 221)
    return S.k * (.0030 * matter.smooth(.0, .34, e) + .0016 * noise(S.p, .07 * S.k, 222) + .0003 * noise(S.p, .005 * S.k, 223) - .0020)


matter.TABLE['hide'] = (_hide, .0026, (.44, .66), 0.0, .12, (.62, .78, .86))


def _scute(S):
    """Horn laid down a winter at a time: faint wandering bands under a satin polish."""
    p, k = S.p, S.k
    q = p[:, 1] * 95 / k * .62 + 3.2 * noise(p, .16 * k, 231)
    return k * (.0016 * np.sin(q) + .0030 * noise(p, .10 * k, 232))


def _scute_tint(S, t):
    p, k = S.p, S.k
    return t * (1 + .10 * np.sin(p[:, 1] * 95 / k * .62 + 3.2 * noise(p, .16 * k, 231)) + .10 * noise(p, .05 * k, 233))[:, None]


matter.TABLE['scute'], matter.TINTS['scute'] = (_scute, .005, (.38, .56), 0.0, .06, (.80, .88, 1.0)), _scute_tint
matter.TABLE['snow'] = (_snow, .004, (.80, .92), 0.0, .03, (.80, .88, 1.0))
MATTER = {SKIN: 'hide', SKIN2: 'hide', CREAM: 'hide', BLUSH: 'hide', LIP: 'hide', STONE: 'scute', STONE2: 'scute', RIM: 'snow', SNOW: 'snow', ROCK: 'stone', FIR: 'moss', FIR2: 'moss', BARK: 'bark',
          LILAC: 'ice', ICE: 'ice', PALE_ICE: 'ice', FROST: 'ice', '#3FA2F0': 'ice', MAW: 'flesh', TONGUE: 'flesh', NAIL: 'smooth', NOSTRIL: 'leather',
          IRIS: 'wet', BRIGHT: 'wet', DEEP: 'wet', '#20294A': 'wet', '#0B0D18': 'wet', '*': 'hide'}
FINE = {'head': .55, 'jaw': .55, 'legs': .8, 'shell': .55}

STAGES = {
    1: NS(name='creature-rimelet', scale=1.0, H=.176, C=(0, .368, .370), belly=.160, dome=(.280, .255, .315), leg=.078, neck=.098, lids=.10, size=.75, snout=.0,
          walk=(1.05, .50), run=(3.1, .36)),
    2: NS(name='creature-shardshell', scale=1.5, H=.130, C=(0, .425, .405), belly=.180, dome=(.280, .225, .325), leg=.066, neck=.074, lids=.22, size=.6, snout=.16,
          walk=(1.2, .72), run=(3.6, .44)),
    3: NS(name='creature-geodolith', scale=2.3, H=.116, C=(0, .385, .435), belly=.175, dome=(.305, .205, .360), leg=.084, neck=.090, lids=.33, size=.5, snout=.26,
          walk=(1.3, 1.10), run=(3.8, .62)),
}
LOOK = {1: (-3, 22, -4), 2: (-3, 28, 3), 3: (-3, 34, 8)}               # how the eyes are set


def plates(P):
    """The middles of the shell's plates on the dome: three down the spine, a ring of eight round them, a skirt of twelve."""
    c, d = V(0, P.belly + .01, -.03), V(P.dome)
    way = [(0, 90)] + [(90, 52), (-90, 52)] + [(a, 38) for a in (0, 180, 45, 135, -45, -135)] + [(a + 14, 6) for a in range(0, 360, 30)]
    out = []
    for a, h in way:                                   # a: round from the left side; h: up from the rim
        a, h = np.radians(a), np.radians(h)
        out.append(c + d * V(np.cos(a) * np.cos(h), np.sin(h), np.sin(a) * np.cos(h)))
    return c, d, np.array(out)


def tortoise(stage):
    P, S = STAGES[stage], stage
    H, C, y0 = P.H, V(P.C), P.belly
    m = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731
    c, d, plate = plates(P)
    e_at, e_r, e_R = m((.50, .54, .60)[S - 1], .06, .56), H * V(.36, .37, .365) * (1.0, .84, .72)[S - 1], rot(*LOOK[S])

    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('body', 'root', (0, y0 + .02, -.02))
    nb = V(0, y0 + .035, .235)
    r.joint('neck', 'body', nb).joint('neck1', 'neck', nb * .5 + (C + V(0, -H * .5, -H * .5)) * .5).joint('head', 'neck1', C + V(0, -H * .35, -H * .45))
    r.joint('jaw', 'head', m(0, -.36, .0)).joint('lid_L', 'head', e_at, sym=True)
    r.joint('tail0', 'body', (0, y0 + .01, -.335)).joint('tail1', 'tail0', (0, y0 - .045, -.405))
    lx, lz = d[0] * .66, d[2] * .58
    r.joint('arm_L', 'body', (lx, y0 - .004, lz), sym=True).joint('fore_L', 'arm_L', (lx + .030, y0 * .55, lz - .012), sym=True).joint('hand_L', 'fore_L', (lx + .030, .042, lz + .022), sym=True)
    r.joint('thigh_L', 'body', (lx - .01, y0 - .004, -lz - .04), sym=True).joint('shin_L', 'thigh_L', (lx + .026, y0 * .55, -lz - .018), sym=True).joint('foot_L', 'shin_L', (lx + .026, .042, -lz - .05), sym=True)
    for i, at in enumerate(((0, y0 + d[1] * .95, -.03), (.15, y0 + d[1] * .7, .02), (-.15, y0 + d[1] * .7, -.05))):
        r.joint(f'chime{i}', 'body', at)
        r.springs.append((f'chime{i}', .85, .10, 0))
    A = r.at

    # --- The head: round, blunt, a wide mouth that smiles by itself.
    head, jaw = (Shell(n, H * .042, t, soft=H * .10, edge=H * .04, ao=.7) for n, t in (('head', 1200), ('jaw', 600)))
    sn = P.snout
    form = [(ell(m(0, .06, 0), H * V(.98, .90, .98)), SKIN, 0), (ell(m(0, -.20, .52 + sn * .6), H * V(.74, .54, .60 + sn * .5)), SKIN, H * .34), (ell(m(.52, -.26, .22), H * V(.44, .42, .46)), SKIN, H * .28)]
    smile = lambda p: p[:, 1] - (C[1] + H * (-.42 + .27 * np.clip(np.abs(p[:, 0] - C[0]) / (H * .82), 0, 1.2) ** 2.2 + .05 * np.cos(np.clip(p[:, 0] / (H * .22), -np.pi, np.pi))))  # noqa: E731
    for sh_, bone in ((head, 'head'), (jaw, 'jaw')):
        for q, col, k in form:
            sh_.add(q, col, bone, k)
            if q.centre[0] > 0:
                sh_.add(q.mirrored(), col, bone, k)
        sh_.paint(Prim(lambda p: smile(p) - H * .02, C, 99), CREAM, H * .10)
        sh_.paint(both(ell(m(0, -.8, .2), H * V(1.1, .62, 1.6)), plane(m(0, -.2, 0), (0, 1, 0))), CREAM, H * .2)
        sh_.paint(ell(m(.80, -.20, .52), H * V(.20, .16, .24)), BLUSH, H * .20, .85, sym=True)
    chin = ell(m(0, -.52, .62 + sn * .5), H * V(.88, .62, .72 + sn * .5))        # the jaw ends where the jowl does, under the cheek
    under = lambda k: both(Prim(lambda p: smile(p) * .8 + k, C, H * 3), chin)  # noqa: E731
    head.cut(under(0), H * .02)
    jaw.keep(under(H * .008), H * .02)
    skinned = lambda p: np.min([q(p) for q, _, _ in form] + [form[2][0](p * [-1, 1, 1])], 0)  # noqa: E731
    deep = lambda p: skinned(p) + H * .07  # noqa: E731    under the skin: the mouth's own flesh
    for sh_ in (head, jaw):
        sh_.paint(both(Prim(lambda p: np.maximum(np.abs(smile(p)) - H * .035, deep(p)), C, H * 3), chin), MAW, H * .03)
        sh_.paint(both(Prim(lambda p: np.maximum(np.abs(smile(p)) - H * .010, -.4 * deep(p) - H * .02), C, H * 3), both(plane(m(0, 0, .30), (0, 0, -1)), chin)), LIP, H * .022)
    jaw.cut(ell(m(0, -.36, .60 + sn * .5), H * V(.50, .13, .50 + sn * .4)), H * .03, MAW)
    jaw.add(ell(m(0, -.46, .62 + sn * .5), H * V(.30, .08, .36)), TONGUE, 'jaw', H * .02)
    head.cut(ell(e_at, e_r * 1.06, e_R), H * .05, '#5FB9BE', sym=True)
    head.cut(ell(m(.15, -.10, 1.08 + sn * 1.05), H * V(.050, .040, .09)), H * .03, NOSTRIL, sym=True)
    if S > 1:
        head.add(cone(m(.34, .40, .74), m(.92, .42, .34), H * .15, H * .15), SKIN2, 'head', H * .12, sym=True)      # brows of an old friend
    head.paint(Prim(lambda p: (C[1] + H * (.52 - .10 * noise(p, H * .5, 3))) - p[:, 1], C, 99), SKIN2, H * .22, .9)   # the crown, darker
    for x, y, z, q in ((.0, .86, .42, .11), (.30, .80, .40, .085), (.62, .62, .26, .075), (.16, .92, .10, .08), (.46, .80, .0, .07)):
        head.paint(ball(m(x, y, z), H * q * 1.4), RIM, H * .06, .95, sym=x > 0)                                      # freckles of frost
    face = eyes(A, e_at, e_r, e_R, IRIS, BRIGHT, DEEP, SKIN, H, lids=P.lids, slit=1.0, gaze=-.16)

    # --- Neck, legs, tail.
    s = Shell('legs', .0105, 1600, soft=.03, edge=.012)
    w = P.neck
    s.add(ell((0, y0 + .035, .02), d * V(.80, .34, .84)), CREAM, 'body', 0)
    s.add(cone(A('neck') + V(0, 0, -.05), A('neck1'), w * 1.18, w), SKIN, 'neck', .04)
    s.add(cone(A('neck1'), C + V(0, -H * .10, -H * .25), w, w * .96), SKIN, 'neck1', .03)
    for a, b, e, g in (('arm_L', 'fore_L', 'hand_L', 1.0), ('thigh_L', 'shin_L', 'foot_L', 1.06)):
        l_ = P.leg * g
        s.add(cone(A(a) + V(-.012, -.026, 0), A(b), l_ * .92, l_ * .98), SKIN, a, .035, sym=True)
        s.add(cone(A(b), A(e) + V(0, .012, 0), l_ * .98, l_ * .92), SKIN, b, .03, sym=True)
        f = A(e) * [1, 0, 1]
        s.add(ell(f + V(0, .036, .014), V(l_ * 1.10, .050, l_ * 1.18)), SKIN, e, .02, sym=True)
        s.paint(ell(A(b) + V(.02, -.01, .03), l_ * V(1.0, .8, 1.0)), SKIN2, .035, .75, sym=True)
        for x, y, z in ((.5, .3, .8), (.95, .6, .1), (.2, .9, .9), (.8, -.3, .5)):                                 # studs of frost on the shins
            s.paint(ball(A(b) + V(x, y, z) * l_ * 1.02, l_ * .20), RIM, .012, .95, sym=True)
    s.paint(ell((0, C[1] - H * .9, .40), (.06, .20, .20)), CREAM, .06)
    s.add(cone(A('tail0') + V(0, 0, .04), A('tail1'), .050, .030), SKIN, 'tail0', .03)
    s.add(cone(A('tail1'), A('tail1') + V(0, -.02, -.07), .030, .008), SKIN, 'tail1', .02)
    s.keep(plane((0, .002, 0), (0, -1, 0)), .006)
    nails = Shell('nails', .0050, 260, edge=.003)
    for e in ('hand_L', 'foot_L'):
        f, l_ = A(e) * [1, 0, 1], P.leg
        for a in (-38, 0, 38):
            q = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
            nails.add(ell(f + q * l_ * 1.12 + V(0, .022, .010), V(.24, .26, .26) * l_ * (1.05 if a == 0 else .95)), NAIL, e, 0, sym=True)
    nails.keep(plane((0, .001, 0), (0, -1, 0)), .003)

    # --- The shell: plates with a groove between them full of frost, and a rim that turns up.
    def near(p):
        D = np.linalg.norm((p[:, None] - plate[None]) / np.sqrt(d * d.mean()), axis=2)
        D.sort(1)
        return D[:, 0], D[:, 1] - D[:, 0]

    def relief(p):
        a, b = near(p)
        return .020 * matter.smooth(.0, .055, b) + .014 * matter.smooth(.20, .0, a)
    dome = both(ell(c, d), plane((0, y0 - .012, 0), (0, -1, 0)))
    sh = Shell('shell', .0100, 3600, soft=.02, edge=.010)
    sh.add(shift(dome, relief), STONE, 'body', 0)
    lip = lambda p: .010 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 12 + .6)  # noqa: E731    one scallop to a plate
    sh.add(shift(ell((0, y0 + .012, c[2]), (d[0] + .056, .040, d[2] + .060)), lip), STONE, 'body', .034)
    sh.paint(Prim(lambda p: .5 * (near(p)[0] - .115), c, 99), STONE2, .05, .85)
    sh.paint(Prim(lambda p: near(p)[1] - .030 + 9 * np.maximum(0, y0 + .028 - p[:, 1]), c, 99), RIM, .020)
    sh.paint(Prim(lambda p: p[:, 1] - (y0 + .006) - .010 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 24), c, 99), RIM, .012)
    if S == 3:                                                         # the hill hides all but its skirt
        sh.cut(plane((0, y0 + .115, 0), (0, -1, 0)), .02)
        sh.tris = 2600
    out = [head, jaw, *face, s, nails, sh]

    # --- What grows on it.
    ice = Ice('ice', (.0065, .0070, .0075)[S - 1], (1500, 2100, 3000)[S - 1], edge=.006, soft=.01)
    rng = np.random.default_rng(12)
    glow = Ice('light', .0085, 700, 'glow', ao=0, edge=.006)

    def skin_at(p):
        """Where the shell's surface is, straight out through p, and which way it faces."""
        u = (V(p) - c) / np.linalg.norm(V(p) - c)
        t = np.linspace(.6, .0, 240)
        f = sh.field(c + t[:, None] * u)
        at = c + u * t[int(np.argmax(f < 0))]
        n = (at - c) / d ** 2
        return at, n / np.linalg.norm(n)

    def cluster(p, ln, w, n, bone, lean=.75, up=.35, seed=0):
        """One tall crystal with its young about it."""
        g = np.random.default_rng(seed)
        at, no = skin_at(p)
        no = no + V(0, up, 0)
        no /= np.linalg.norm(no)
        x = np.cross(no, V(0, .2, 1))
        x /= np.linalg.norm(x)
        y = np.cross(no, x)
        ice.grow(bone, at, no, ln, w, g.uniform(0, 60), tip=.42, base=LILAC, sink=.25)
        for i in range(n):
            a = 2 * np.pi * (i + g.uniform(-.2, .2)) / n
            o = x * np.cos(a) + y * np.sin(a)
            ice.grow(bone, at + o * w * 1.25, no + o * lean, ln * g.uniform(.38, .62), w * g.uniform(.55, .75), g.uniform(0, 60), tip=.45, base=LILAC, sink=.3)
    if S == 1:
        cluster(plate[0], .185, .040, 4, 'chime0', seed=1)
        for i, (k, l_, b) in enumerate(((1, .110, 'chime1'), (2, .125, 'chime2'), (3, .095, 'body'), (4, .10, 'body'), (6, .075, 'body'), (7, .085, 'body'))):
            cluster(plate[k], l_, .026, 2, b, seed=3 + i)
        ice.grow('head', m(0, .94, .34), (0, 1, .15), H * .38, H * .125, 10, tip=.6, base=LILAC)
        ice.grow('head', m(.14, .92, .30), (.6, 1, .1), H * .22, H * .085, 40, tip=.6, base=LILAC)
    elif S == 2:
        cluster(plate[0], .355, .048, 5, 'chime0', seed=1)
        for i, (k, l_, w_, b) in enumerate(((1, .235, .036, 'chime1'), (2, .260, .038, 'chime2'), (3, .200, .032, 'body'), (4, .215, .034, 'body'), (5, .165, .028, 'body'), (6, .150, .028, 'body'), (7, .175, .029, 'body'), (8, .160, .028, 'body'))):
            cluster(plate[k], l_, w_, 3, b, seed=3 + i)
        for x, y, z, l_ in ((0, .90, .50, .62), (.26, .86, .40, .46), (.52, .74, .22, .34)):
            ice.grow('head', m(x, y, z), (x * .9, 1, -.35), H * l_, H * .13, 30 * x, tip=.6, base=LILAC, sym=x > 0)
    else:
        hill(out, ice, glow, rng, d, c, y0)
        for x, y, z, l_ in ((0, .88, .56, .80), (.28, .86, .44, .62), (.56, .74, .22, .50)):
            ice.grow('head', m(x, y, z), (x * .9, 1, -.55), H * l_, H * .15, 30 * x, tip=.6, base=LILAC, sym=x > 0)
        for x, l_ in ((0, .40), (.30, .30)):                                                                       # and a beard of icicles
            ice.grow('jaw', m(x, -.66, .62), (x * .3, -1, .10), H * l_, H * .11, 20, tip=.8, base=LILAC, sym=x > 0)
        out.append(glow)
    out.append(ice)
    return Character(P.name, r, out, moves(r, P, y0), scale=P.scale, lift=-.6, size=P.size, extras={'walkMps': P.walk[0], 'runMps': P.run[0]})


def hill(out, ice, glow, rng, d, c, y0):
    """The elder's back: a ridge of rock under snow, a great spire, firs in the lee of it, a cleft full of light."""
    h = Shell('hill', .0105, 3000, soft=.02, edge=.010)
    rough = lambda p: .034 * matter.fbm(p, .16, 3, 31) + .030 * (.5 - np.abs(noise(p * [1, .55, 1], .13, 33)))  # noqa: E731
    for q in (ell((0, y0 + .115, -.045), (.278, .190, .328)), cone((.02, y0 + .20, -.12), (.035, y0 + .42, -.150), .165, .045), cone((-.10, y0 + .20, .06), (-.115, y0 + .315, .045), .120, .045),
              cone((.10, y0 + .16, .13), (.105, y0 + .25, .120), .100, .045), cone((-.06, y0 + .16, -.24), (-.07, y0 + .27, -.245), .100, .040)):
        h.add(shift(q, rough), ROCK, 'body', .05)
    HOLES = (((.262, y0 + .165, .015), (.095, .070, .135), (1, .42, .18), 24), ((-.255, y0 + .150, -.120), (.080, .058, .110), (-1, .45, -.25), -20))
    for at, q, _, turn in HOLES:                                      # a cleft: two bites, not one round hole
        T = rot(turn)
        h.cut(ell(at, q, T), .016, LILAC)
        h.cut(ell(V(at) + T @ V(0, q[1] * .45, q[2] * .45), V(q) * V(.9, .75, .55), rot(-turn * 1.5)), .016, LILAC)
    # Snow lies on whatever looks up, and hangs over the edges of the shell.
    lies = Prim(lambda p: .10 * (.50 + .16 * noise(p, .07, 35) - h.normal(p, .012)[0][:, 1]), c, 99)
    h.paint(lies, SNOW, .022)
    out.append(h)
    snow = Shell('snow', .0105, 1500, soft=.02, edge=.01)
    for i in range(15):
        a = 2 * np.pi * (i + rng.uniform(-.25, .25)) / 15
        q = V(np.cos(a) * d[0] * .93, y0 + .070 + rng.uniform(-.012, .02), c[2] + np.sin(a) * d[2] * .93)
        w = rng.uniform(.046, .070)
        snow.add(ell(q, V(w * 1.25, w * .62, w * 1.25)), SNOW, 'body', .035)
        if i % 2:
            snow.add(cone(q, q + V(np.cos(a) * .028, -.052, np.sin(a) * .028), w * .55, w * .30), SNOW, 'body', .030)
    for q, w in (((.03, y0 + .435, -.150), (.060, .034, .060)), ((-.115, y0 + .335, .045), (.060, .030, .060)), ((.105, y0 + .275, .120), (.058, .028, .058)), ((-.07, y0 + .295, -.245), (.052, .028, .052))):
        snow.add(ell(q, w), SNOW, 'body', .03)
    out.append(snow)

    def ground(x, z):
        y = np.linspace(y0 + .6, y0, 300)
        p = np.stack([np.full(300, x), y, np.full(300, z)], 1)
        return y[int(np.argmax(np.minimum(h.field(p), snow.field(p)) < 0))]
    firs = Shell('firs', .0055, 2400, soft=.01, edge=.004)
    for x, z, t, lean in ((-.155, .135, .155, -.10), (-.085, .195, .120, .05), (-.200, .035, .115, -.12), (.165, -.215, .145, .10), (.095, -.275, .110, .06), (.045, .205, .100, .02), (-.175, -.045, .095, -.1)):
        g = V(x, ground(x, z) - .008, z)
        up = V(lean, 1, .02)
        firs.add(cone(g, g + up * t * .3, t * .070, t * .055), BARK, 'body', 0)
        for i, (y, q) in enumerate(((.20, .30), (.42, .24), (.64, .17))):
            a, b = g + up * t * y, g + up * t * (y + .40)
            tier = shift(cone(a, b, t * q * 1.15, t * .015), lambda p, a=a: .006 * np.sin(np.arctan2(p[:, 2] - a[2], p[:, 0] - a[0]) * 7))
            firs.add(both(tier, plane(a, (0, -1, 0))), FIR if i < 2 else FIR2, 'body', .002)
            firs.paint(both(cone(a + up * t * .10, b + up * t * .05, t * q * 1.1, t * .03), plane(a + up * t * .20, (0, -1, 0))), SNOW, t * .06, .95)
    out.append(firs)

    # The spire and its court.
    for x, z, dx, dz, l_, w, b in ((.045, -.125, .03, -.06, .43, .062, 'chime0'), (.115, -.090, .38, .02, .29, .046, 'chime1'), (-.035, -.165, -.32, -.18, .31, .048, 'chime2'), (.055, -.205, .12, -.50, .25, .042, 'body'),
                                   (.010, -.050, -.12, .40, .22, .040, 'body'), (.145, -.150, .72, -.22, .20, .036, 'chime1'), (-.085, -.110, -.75, .06, .20, .036, 'chime2'), (-.120, .075, -.25, .15, .17, .032, 'body'), (.120, .125, .35, .25, .16, .030, 'body')):
        ice.grow(b, (x, ground(x, z) - .015, z), (dx, 1, dz), l_, w, rng.uniform(0, 60), tip=.40, base=LILAC, sink=.22)
    for at, q, way, turn in HOLES:
        at, way = V(at), V(way) / np.linalg.norm(way)
        T = rot(turn)
        glow.add(ell(at - way * q[0] * .55, V(q) * V(.55, .80, .80), T), '#4F7BFF', 'body', .002)
        glow.paint(ball(at - way * q[1] * .1 + T @ V(0, 0, q[2] * .1), q[1] * .45), '#8FD8FF', q[1] * 1.1)
        for i in range(17):                                            # crystals all round the cleft, and out of its heart
            a, deep = 2.4 * i, np.sqrt((i + .5) / 17)
            o = T @ V(0, np.sin(a) * q[1] * .95 * deep, np.cos(a) * q[2] * .95 * deep)
            (glow if i % 3 == 0 else ice).grow('body', at + o - way * (.052 - .040 * deep), way - o / np.linalg.norm(o) * .30 * deep + o * 3 * (1 - deep), rng.uniform(.060, .095) * (1.15 - .35 * deep), rng.uniform(.012, .019), 40 * i, tip=.5, base='#3F6BFF' if i % 3 == 0 else LILAC, mid='#4FB4FF' if i % 3 == 0 else PALE_ICE, end=PALE_ICE if i % 3 == 0 else FROST)
    for i in range(14):                                               # icicles along the rim
        a = 2 * np.pi * (i + .5) / 14
        if abs(np.sin(a)) < .93:
            q = V(np.cos(a) * (d[0] + .030), y0 - .012, c[2] + np.sin(a) * (d[2] + .034))
            ice.grow('body', q, (np.cos(a) * .12, -1, np.sin(a) * .12), rng.uniform(.040, .070), .0125, 30 * i, tip=.85, base=PALE_ICE, sink=.2)


def moves(r, P, y0):
    A, S = r.at, int(1 + (P.scale > 1.2) + (P.scale > 2))
    heavy = (0, .5, 1)[S - 1]
    LEGS = [('arm_L', 'fore_L', 'hand_L', -1), ('arm_R', 'fore_R', 'hand_R', -1), ('thigh_L', 'shin_L', 'foot_L', 1), ('thigh_R', 'shin_R', 'foot_R', 1)]

    def put(body=(0, 0, 0, 0, 0, 0), neck=(0, 0), look=(0, 0, 0), jaw=0.0, lid=0.0, tail=0.0, tuck=0.0, feet=None):
        """body: moved x y z, turned x y z. neck: pitch, and yaw shared down it. tuck: how far the head is drawn in (0 to 1).
        feet: four of (x, y, z, pitch) from their places at rest."""
        p = Pose(r)
        p.move('body', *body[:3]).rot('body', *body[3:])
        p.rot('neck', x=neck[0], y=neck[1] * .5).rot('neck1', x=-neck[0] * .5, y=neck[1] * .5)
        p.move('neck', 0, -.03 * tuck, -.10 * tuck).move('neck1', 0, -.015 * tuck, -.06 * tuck).move('head', 0, 0, -.03 * tuck)
        p.rot('head', *look).rot('jaw', x=jaw)
        shut(p, rot(*LOOK[S]), P.lids, lid * (.67, .67, .69)[S - 1])
        p.rot('tail0', y=tail).rot('tail1', y=tail * 1.3)
        for i, (a, b, e, pole) in enumerate(LEGS):
            x, y, z, pitch = ([(0, 0, 0, 0)] * 4 if feet is None else feet)[i]
            p.reach(a, b, e, A(e) + V(x, y, z), (0, 0, pole), end_rot=rot(pitch))
        return p

    def blink(t, *at):
        return max(np.sin(np.pi * np.clip((t - a) / .055, 0, 1)) for a in at)

    def idle(t):
        """It breathes, looks about, and hums: a sway that the crystals answer."""
        br = wave(t, 2)
        look = keys(t, (0, 0), (.18, 1, ease), (.42, 1), (.60, -.8, ease), (.80, -.8), (.96, 0, ease))
        hum = np.sin(np.pi * np.clip((t - .20) / .24, 0, 1))
        return put((.004 * wave(t, 1), .006 * br, 0, .8 * br, 0, 1.6 * wave(t, 1)), (-5 - 9 * hum + 2 * br, 26 * look), (4 - 4 * hum + 2 * wave(t, 2, .2), 5 * look, (10 - 4 * heavy) * look), 3 + 4 * hum, max(blink(t, .10, .54, .59, .90), .75 * hum), 16 * wave(t, 3 if S < 3 else 2))

    def gait(mps, T, duty, lift, off, bob, sway, nod, pitch=0.0):
        half = mps / P.scale * T * duty / 2

        def fn(t):
            feet = []
            for o in off:
                u = (t + o) % 1.0
                if u < duty:
                    v = u / duty
                    feet.append((0, 0, half * (1 - 2 * v), keys(v, (0, -8), (.15, 0), (.8, 0), (1, 14))))
                else:
                    v = (u - duty) / (1 - duty)
                    feet.append((0, lift * np.sin(np.pi * v ** .85), half * (-1 + 2 * ease(v)), keys(v, (0, 14), (.4, 34), (1, -8))))
            return put((sway * .012 * wave(t, 1), bob * wave(t, 2, .1), 0, pitch * wave(t, 1, .1), 2.5 * sway * wave(t, 1, .2), 5 * sway * wave(t, 1, .02)), (nod * wave(t, 2, .3) - 3, 0), (2 - nod * .6 * wave(t, 2, .25), 0, -4 * sway * wave(t, 1, .02)), 3, 0, 20 * wave(t, 1), feet=feet)
        return fn
    walk = gait(P.walk[0], P.walk[1], .62, .055, (0, .5, .55, .05), .006, 1.2 - .4 * heavy, 5)
    run = gait(P.run[0], P.run[1], .42, .085, (0, .10, .50, .60), .016, .5, 9, pitch=6 - 2 * heavy)

    COIL = dict(body=(0, -.015, -.075, -13, 0, 0), neck=(6, 0), look=(12, 0, 0), jaw=0, lid=.25, tuck=1.0, feet=[(.02, .10, -.02, 20), (0, 0, 0, 0), (.01, 0, 0, 0), (0, 0, 0, 0)])

    def mix(a, b, k):
        out = {}
        for n in ('body', 'neck', 'look', 'jaw', 'lid', 'tuck', 'feet', 'tail'):
            x, y = (np.asarray(q.get(n, {'body': (0,) * 6, 'neck': (0, 0), 'look': (0, 0, 0), 'feet': np.zeros((4, 4))}.get(n, 0.0)), float) for q in (a, b))
            out[n] = x * (1 - k) + y * k
        return out

    def windup(t):
        """The head goes in, one great foot comes up."""
        k = ease_out(t)
        q = mix({}, COIL, k)
        q['body'][5] += 1.5 * np.sin(26 * t) * k
        return put(**q)
    SLAM = dict(body=(0, -.022, .105, 7, 0, 0), neck=(4, 0), look=(8, 0, 0), jaw=16, lid=0, tuck=-.45, feet=[(.03, 0, .10, 0), (-.03, 0, .06, 0), (0, 0, 0, 8), (0, 0, 0, 8)])

    def strike(t):
        """All its weight comes down behind a stamp and a butt of the brow."""
        if t < .17:
            q = mix(COIL, SLAM, ease_in(t / .17, 1.6))
        else:
            q = mix(SLAM, {}, keys(t, (.17, 0), (.40, .10), (1, 1, ease)))
            q['body'][1] += -.012 * np.sin((t - .17) * 40) * max(0, 1 - (t - .17) * 5)
        return put(**q)

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.5, .7), (1, 0))
        return put((0, -.02 * e, -.05 * e, -6 * e, 4 * e, 5 * e), (0, 0), (6 * e, 0, 0), 6 * e, .95 * e, 0, tuck=1.0 * e)

    def joy(t):
        """A dance on the spot: neck right out, eyes shut, stamping left and right so the whole shell rings."""
        a = wave(t, 1)
        feet = [(0, .055 * max(0, wave(t, 1, .5 * (i in (1, 2)))), 0, 14 * max(0, wave(t, 1, .5 * (i in (1, 2))))) for i in range(4)]
        return put((.022 * a, .012 * abs(a), 0, 3 * wave(t, 2), 5 * a, 6 * a), (-20 + 5 * wave(t, 2, .2), -14 * a), (-8 + 6 * wave(t, 2, .1), -4 * a, -12 * a), 16 + 5 * wave(t, 2), .97, 34 * wave(t, 2), tuck=-.5, feet=feet)

    drop = (y0 + .035 - P.dome[1] * .34) - .006 if S < 3 else .098     # belly to the ground; the elder rests on its rim

    def chin(a):
        """How high the chin is with the neck bowed by a, its body down."""
        R, at = put((0, -drop, 0, 2, 0, 3), (a, 6), (-a * .5, 0, 10), tuck=-.4).world('head')
        return (at + R @ (V(P.C) - A('head') + P.H * V(0, -.86, .5)))[1]
    bow = min(np.arange(0, 80, 1.0), key=lambda a: abs(chin(a) - .004))

    def death(t):
        """It sinks where it stands and lays its chin down."""
        k = keys(t, (0, 0), (.45, 1, ease_in), (.58, .94), (.70, 1), (1, 1))
        h_ = keys(t, (0, 0), (.20, -.3), (.75, 1, ease_in), (1, 1))
        feet = [(.125 * k, 0, .05 * k, 0), (-.125 * k, 0, .05 * k, 0), (.115 * k, 0, -.05 * k, 0), (-.115 * k, 0, -.05 * k, 0)]
        return put((0, -drop * k, 0, 2 * k, 0, 3 * k), (bow * h_, 6 * h_), (-bow * .5 * h_, 0, 10 * h_), 6 * h_, max(0, h_), 0, tuck=-.4 * h_, feet=feet)

    # The brow over which its chin comes to the grass, standing with its fore quarters let down.
    LOW = (0, -drop * .42, .03, 5, 0, 0)

    def bite(a):
        R, at = put(LOW, (a, 0), (-a * .30, 0, 0), tuck=-.4).world('head')
        return (at + R @ (V(P.C) - A('head') + P.H * V(0, -.86, .5)))[1]
    graze_ = min(np.arange(0, 90, 1.0), key=lambda a: abs(bite(a) - .012))

    def sleep(t):
        """Into the shell: head in, feet in, the rim on the ground. A stone, but for its breath."""
        b = wave(t, 1)
        feet = [(-.02, 0, -.05, 0), (.02, 0, -.05, 0), (-.02, 0, .05, 0), (.02, 0, .05, 0)]
        return put((0, -drop + .005 * (1 + b), 0, 1.0 + .4 * b, 0, 0), (12, 0), (4 + b, 0, 0), 0, 1, 0, tuck=1.0, feet=feet)

    def graze(t):
        """It crops the ground before it, a mouthful at a time, and lifts its chin to chew."""
        up = keys(t, (.52, 0), (.62, 1, ease), (.86, 1), (.97, 0, ease))
        chew, pull = wave(t, 8) * (.45 + .55 * up), max(0, wave(t, 4)) * (1 - up)
        a = graze_ * (1 - .62 * up) - 5 * pull
        return put(LOW, (a, 12 * wave(t, 1) * (1 - up)), (-a * .30 + 2 * pull, 0, 3 * wave(t, 2) * (1 - up)), 5 + 5 * chew, max(.16, blink(t, .30, .70)), 5 * wave(t, 1), tuck=-.4 * (1 - up))
    return [bake(r, 'idle', 4.4, idle, loop=True), bake(r, 'walk', P.walk[1], walk, loop=True), bake(r, 'run', P.run[1], run, loop=True), bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.1, death), bake(r, 'joy', 1.2, joy, loop=True),
            bake(r, 'sleep', 5.0, sleep, True), bake(r, 'graze', 6.0, graze, True)]

