"""Aurorel, the Boreal Elk: a stag of moonlit snow, taller than a door, whose antlers have caught the northern lights and will not
let them go. The antlers are the whole idea: ice that runs from sea green to violet, and a curtain of rays standing between them."""
import numpy as np

from _beast import Beast
from _ice import FROST, ICE, PALE_ICE, Ice, eyes, shut
from build import Character
from fur import VARIANTS, Fur
from rig import bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, bezier, both, cone, ell, noise, plane, rot, srgb

PEARL, SNOW, MIST, DUSK, NIGHT = '#F3F8FF', '#FFFFFF', '#A3C6F7', '#86A6EE', '#5C72D6'   # flank, throat and belly, back, legs, over the hooves
FACE, BRIDGE, MUZZLE, INNER = '#F6FAFF', '#BCD3F7', '#7C93DC', '#F2B6D2'
GREEN, CYAN, VIOLET, ROSE = '#4DF0A8', '#3FD9FF', '#9A6BFF', '#FF86D6'                    # the aurora, from its hem up
TEAL, LILAC = '#79E6DC', '#B49CFF'                                                      # its marks, the same light sunk in the coat
IRIS, BRIGHT, DEEP = '#33C7E8', '#A8FFE4', '#4A3FC4'
MAW, NOSTRIL = '#7A3B62', '#34406F'
MATTER = {TEAL: 'down', LILAC: 'down', PEARL: 'down', SNOW: 'down', MIST: 'down', DUSK: 'down', NIGHT: 'down', FACE: 'down', BRIDGE: 'down', MUZZLE: 'leather', INNER: 'skin', MAW: 'flesh', NOSTRIL: 'leather',
          GREEN: 'ice', CYAN: 'ice', VIOLET: 'ice', ROSE: 'ice', ICE: 'ice', PALE_ICE: 'ice', FROST: 'ice', '#3FA2F0': 'ice', IRIS: 'wet', BRIGHT: 'wet', DEEP: 'wet', '#20294A': 'wet', '#0B0D18': 'wet', '*': 'down'}
FINE = {'head': .5, 'ears': .5, 'antlers': 1.6}
DEPTH = .16
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
WALK_MPS, WALK_S, RUN_MPS, RUN_S = 1.4, 1.30, 4.6, .66
LIDS, SCALE = .20, .935
H, C = .165, V(0, 2.665, 1.075)                                      # half the skull's width, and its middle
EYE_AT, EYE_R, EYE_TURN = V(.112, 2.690, 1.172), V(.062, .064, .064), rot(-2, 46, 12)
VEIL = 8                                                              # joints along the curtain
m = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731

GROW, ROOT = 1.32, V(0, 2.80, 1.00)                                  # the antlers over a common stag's, about their roots
big = lambda p: ROOT + (V(p) - ROOT) * GROW  # noqa: E731
# The left antler: (its line, how thick from root to tip).
ANTLER = [([(.075, 2.80, 1.00), (.21, 2.98, .87), (.47, 3.09, .74), (.74, 3.28, .70), (.90, 3.60, .82)], (.054, .050, .046, .034, .008)),
          ([(.11, 2.86, .97), (.17, 2.95, 1.22), (.21, 3.16, 1.37)], (.036, .027, .006)),
          ([(.27, 3.01, .83), (.33, 3.22, .94), (.31, 3.44, 1.01)], (.036, .027, .006)),
          ([(.50, 3.11, .73), (.53, 3.36, .76), (.48, 3.62, .78)], (.036, .028, .006)),
          ([(.70, 3.24, .70), (.93, 3.34, .60), (1.00, 3.55, .53)], (.032, .024, .006)),
          ([(.40, 3.06, .77), (.44, 3.10, .58), (.52, 3.24, .44)], (.030, .020, .005))]
ANTLER = [([big(p) if i or not n else V(p) for i, p in enumerate(line)], tuple(q * 1.36 for q in w)) for n, (line, w) in enumerate(ANTLER)]


def aurora(k):
    """The curtain's colour k of the way up, linear."""
    at = np.array([0, .30, .68, 1.0])
    c = np.array([srgb(x) for x in (GREEN, CYAN, VIOLET, ROSE)])
    return np.stack([np.interp(k, at, c[:, i]) for i in range(3)], -1)


def hem(u):
    """The curtain's lower edge, u from -1 (its right antler) to 1: along one beam, over the crown in folds, along the other."""
    u = np.asarray(u, float)
    a = np.abs(u)
    x = np.sign(u) * np.interp(a, [0, .3, .62, 1], [0, .24, .52, .84])
    y = np.interp(a, [0, .3, .62, 1], [2.99, 3.03, 3.14, 3.42])
    z = np.interp(a, [0, .3, .62, 1], [.70, .74, .70, .74]) + .060 * np.sin(u * 9.5 + .4)
    return ROOT + (np.stack([x, y, z], -1) - ROOT) * GROW


class Rays(Fur):
    """The curtain itself: tall thin rays side by side along the hem, cut out by the strand picture. Two skins back
    to back, each lit from its own side."""

    def __init__(self, name, skin, count, seed=1):
        super().__init__(name, skin, count, None, None, seed=seed)

    def grow(self, bones):
        rng = np.random.default_rng(self.seed)
        rows = 4
        P, N, UV, COL, W, T = [], [], [], [], [], []
        first = bones.index('veil0')
        for i in range(self.count):
            u = np.clip(-1 + 2 * (i + .5) / self.count + rng.normal(0, .010), -1, 1)
            b = hem(u) + V(0, -.02, rng.normal(0, .016))
            along = hem(min(u + .02, 1.02)) - hem(max(u - .02, -1.02))
            along = along * [1, .35, 1] / np.linalg.norm(along * [1, .35, 1])
            tall = GROW * (.62 - .26 * abs(u) ** 2) * (.72 + .34 * np.sin(u * 13 + 1.0) ** 2) * rng.uniform(.80, 1.18)
            wide = rng.uniform(.074, .100)
            lean = V(.20 * u + rng.normal(0, .03), 1, -.10 + rng.normal(0, .04))
            kind, flip = rng.integers(0, VARIANTS), rng.random() < .5
            q = np.interp(u, [-1, 1], [0, VEIL - 1])
            j = min(int(q), VEIL - 2)
            w = np.zeros(len(bones))
            w[first + j], w[first + j + 1] = 1 - (q - j), q - j
            shine = rng.uniform(.85, 1.10)
            for face in (1, -1):
                base = sum(len(x) for x in P)
                n = np.cross(along, (0, 1, 0))
                n = n / np.linalg.norm(n) * (1 if n[2] > 0 else -1) * face
                for k in range(rows + 1):
                    t = k / rows
                    c = b + lean * tall * t + V(0, 0, .035 * np.sin(3 * t + 6 * u)) + n * .001 
                    for s in (-1, 1):
                        P.append([c + along * s * wide * (1 - .25 * t)])
                        N.append([n * .98 + V(0, .2, 0)])
                        UV.append([[(kind + .03 + .94 * ((s > 0) ^ flip)) / VARIANTS, .02 + .96 * t]])
                        COL.append([np.clip(aurora(t * 1.05) * shine * 1.35, 0, 1)])
                        W.append([w])
                a, b1 = along, V(0, 1, 0)
                out = np.cross(a, b1) @ n > 0
                for k in range(rows):
                    i0 = base + 2 * k
                    for tri in ((i0, i0 + 1, i0 + 3), (i0, i0 + 3, i0 + 2)):
                        T.append(tri if out else tri[::-1])
        return tuple(np.concatenate(x) for x in (P, N, UV, COL, W)) + (np.array(T),)


def grain(p):
    """Back along the trunk, down the neck's front and the legs, back from the nose."""
    x, y, z = p.T
    w = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1)[:, None]  # noqa: E731
    side = np.clip(np.abs(x) / .30, 0, 1)
    d = np.stack([0 * x, -.30 - .65 * side, -1 + .25 * side], 1)
    neck = w(.46, .66, z) * w(1.70, 1.95, y)
    d = d * (1 - neck) + neck * np.stack([.25 * np.sign(x), -1 + 0 * x, -.45 + 0 * x], 1)
    leg = w(1.50, 1.30, y)
    d = d * (1 - leg) + leg * [0, -1, -.10]
    head = w(.96, 1.06, z) * w(2.42, 2.52, y)
    d = d * (1 - head) + head * np.stack([.4 * np.sign(x), .35 + 0 * x, -1 + 0 * x], 1)
    tail = w(-1.06, -1.12, z)
    return d * (1 - tail) + tail * [0, -1, -.35]


def slab(a, b, w):
    """All of the trunk within w of the line a to b seen from the side: a mark on both flanks at once."""
    a, b = V(a)[1:], V(b)[1:]

    def f(p):
        q = p[:, 1:] - a
        t = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(q - t[:, None] * (b - a), axis=1) - w
    return Prim(f, (0, *(a + b) / 2), 9.0)


def both_faces(v, n, uv, c, W, t):
    """Tufts with a second skin on their backs, so light hair stays light from behind."""
    e = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    m_ = np.zeros_like(v)
    for k in range(3):
        np.add.at(m_, t[:, k], e)
    m_ /= np.maximum(np.linalg.norm(m_, axis=1, keepdims=True), 1e-12)
    return np.vstack([v, v - m_ * .0008]), np.vstack([n, n]), np.vstack([uv, uv]), np.vstack([c, c]), np.vstack([W, W]), np.vstack([t, t[:, ::-1] + len(v)])


def make():
    def more(r):
        r.joint('lid_L', 'head', EYE_AT, sym=True)
        for i, p in enumerate(hem(np.linspace(-1, 1, VEIL))):
            r.joint(f'veil{i}', 'head', p)
        r.chain('bib', 'neck', [(0, 1.98, .98), (0, 1.72, .98)], (.45, .25, 3))
    b = Beast('stag', hips=(0, 1.70, -.70), spine=(0, 1.74, -.14), chest=(0, 1.78, .40), neck=(0, 2.00, .68), head=(0, 2.56, .98), jaw=m(0, -.55, .55), ear=m(.72, .42, -.35),
              shoulder=(.235, 1.52, .46), elbow=(.245, 1.04, .33), wrist=(.235, .165, .44), hip=(.190, 1.60, -.74), knee=(.250, 1.14, -.50), hock=(.225, .74, -.96), paw=(.225, .150, -.84),
              tail=[(0, 1.80, -1.06), (0, 1.66, -1.20), (0, 1.48, -1.26)], extra=more)
    r = b.rig
    A = r.at
    r.springs += [('tail1', .5, .3, 2), ('tail2', .4, .3, 2)]

    # --- Trunk, neck, legs.
    s = Shell('body', .0170, 3900, soft=.07, edge=.03)
    s.add(ell((0, 1.66, -.72), (.275, .315, .380), rot(-8)), PEARL, 'hips', 0)
    s.add(cone((0, 1.68, -.55), (0, 1.68, .20), .275, .315, flat=((1, 0, 0), .92)), PEARL, 'spine', .14)
    s.add(ell((0, 1.72, .38), (.310, .420, .400)), PEARL, 'chest', .16)
    s.add(ell((0, 1.98, .36), (.150, .170, .300)), PEARL, 'chest', .14)                                  # withers
    s.add(cone((0, 1.86, .60), (0, 2.28, .84), .300, .205), PEARL, 'neck', .14)
    s.add(cone((0, 2.28, .84), (0, 2.60, 1.00), .205, .150), PEARL, {'neck': .5, 'head': .5}, .08)
    s.add(ell((.165, 1.50, -.74), (.165, .330, .270), rot(-8)), PEARL, 'thigh_L', .12, sym=True)
    s.add(cone((.215, 1.32, -.62), A('shin_L') + V(0, .02, -.02), .165, .105), PEARL, 'thigh_L', .08, sym=True)
    s.add(cone(A('shin_L'), A('hock_L') + V(0, .02, .02), .105, .062), DUSK, 'shin_L', .06, sym=True)
    s.add(cone(A('hock_L') + V(0, .01, 0), A('foot_L') + V(0, .03, 0), .060, .050), DUSK, 'hock_L', .04, sym=True)
    s.add(ell((.215, 1.50, .44), (.135, .330, .215)), PEARL, 'arm_L', .12, sym=True)
    s.add(cone((.235, 1.34, .42), A('fore_L'), .135, .092), PEARL, 'arm_L', .07, sym=True)
    s.add(cone(A('fore_L'), (.240, .62, .39), .090, .060), DUSK, 'fore_L', .05, sym=True)
    s.add(ell((.240, .60, .395), (.066, .085, .070)), DUSK, 'fore_L', .04, sym=True)                     # the knee
    s.add(cone((.240, .58, .39), A('hand_L') + V(0, .03, 0), .054, .048), DUSK, 'fore_L', .04, sym=True)
    s.paint(Prim(lambda p: 1.90 + .03 * noise(p, .2, 3) - p[:, 1] + 9 * np.maximum(0, p[:, 2] - .75), (0, 0, 0), 99), MIST, .30)
    s.paint(Prim(lambda p: p[:, 1] - 1.42 + 9 * np.maximum(0, np.abs(p[:, 0]) - .20), (0, 0, 0), 99), SNOW, .20)
    s.paint(ell((0, 2.0, .95), (.22, .60, .24)), SNOW, .16)
    s.paint(Prim(lambda p: p[:, 1] - .62, (0, 0, 0), 99), NIGHT, .60)
    # Ribbons of the same light along each flank, from the shoulder over the haunch.
    for y0, amp, w, c0, c1, sh_ in ((1.70, .085, .050, TEAL, LILAC, 0.0), (1.56, .070, .036, LILAC, TEAL, 1.9)):
        z = np.linspace(.62, -.98, 15)
        P = [V(0, y0 + amp * np.sin(5.2 * q + sh_) + .10 * (q < -.3) * (-.3 - q), q) for q in z]
        for i in range(14):
            f = np.sin(np.pi * (i + .5) / 14) ** .6
            s.paint(slab(P[i], P[i + 1], w * f), c0 if i < 6 else c1, .070, .80)
    out = [s]

    # --- The head: a long gentle face, dark wet eyes set to the side.
    h = Shell('head', .0085, 2300, soft=.03, edge=.012, ao=.7)
    h.add(ell(m(0, .05, -.10), H * V(.92, .88, 1.05)), FACE, 'head', 0)
    h.add(cone(m(0, -.05, .45), m(0, -.62, 2.25), H * .76, H * .43, flat=((1, 0, 0), .92)), FACE, 'head', H * .5)
    h.add(cone(m(0, .42, .62), m(0, -.30, 2.20), H * .30, H * .26), FACE, 'head', H * .4)
    h.add(ell(m(0, -.66, 2.42), H * V(.47, .43, .40)), FACE, 'head', H * .3)
    h.add(ell(m(.52, -.30, .35), H * V(.34, .50, .60)), FACE, 'head', H * .4, sym=True)
    h.add(cone(m(.40, .52, .62), m(.78, .44, .20), H * .17, H * .15), FACE, 'head', H * .2, sym=True)   # brow
    h.add(cone(m(.42, .72, -.30), m(.47, .98, -.42), H * .36, H * .34), BRIDGE, 'head', H * .2, sym=True)  # the pedicles
    h.cut(ell(EYE_AT, EYE_R * 1.05, EYE_TURN), H * .06, '#B4C8F2', sym=True)
    h.paint(cone(m(0, .75, .2), m(0, -.05, 2.2), H * .46, H * .20), BRIDGE, H * .35)
    h.paint(ell(m(0, -.52, 2.66), H * V(.44, .34, .36)), MUZZLE, H * .14)
    h.cut(ell(m(.24, -.50, 2.74), H * V(.095, .060, .13), rot(0, 30, 24)), H * .05, NOSTRIL, sym=True)
    slit = lambda p: p[:, 1] - (C[1] + H * (-.84 - .22 * np.clip((p[:, 2] - C[2]) / H - 1.55, 0, 2) + .32 * np.clip(1.55 - (p[:, 2] - C[2]) / H, 0, 1)))  # noqa: E731
    h.cut(both(Prim(lambda p: np.abs(slit(p)) - H * .020, m(0, -.8, 1.9), H * 2), plane(m(0, 0, 1.25), (0, 0, -1))), H * .03, MAW)
    out.append(h)
    out += eyes(A, EYE_AT, EYE_R, EYE_TURN, IRIS, BRIGHT, DEEP, BRIDGE, H * .8, lids=LIDS, gaze=-.18)
    ear = Shell('ears', .0085, 800, soft=.02, edge=.008)
    e0, e1, e2 = m(.70, .46, -.36), m(1.55, .78, -.50), m(2.45, .82, -.62)
    fl = ((0, .3, 1), .34)
    ear.add(cone(e0, e1, H * .20, H * .44, flat=fl), BRIDGE, 'ear_L', 0, sym=True)
    ear.add(cone(e1, e2, H * .44, H * .06, flat=fl), BRIDGE, 'ear_L', H * .1, sym=True)
    ear.cut(cone(e0 + H * V(.35, .06, .22), e1 + H * V(.05, 0, .20), H * .12, H * .29, flat=fl), H * .06, INNER, sym=True)
    ear.cut(cone(e1 + H * V(.05, 0, .20), e2 + H * V(-.20, 0, .10), H * .29, H * .04, flat=fl), H * .06, INNER, sym=True)
    out.append(ear)

    # --- Hooves of ice, and frost flowers where they have stood.
    hoof = Ice('hooves', .0085, 1100, edge=.02)
    for n in ('hand_L', 'foot_L'):
        c = A(n) * [1, 0, 1]
        for x in (.040, -.040):
            hoof.add(cone(c + V(x, .085, -.005), c + V(x * 1.15, .034, .070), .056, .040), ICE, n, .008, sym=True)
    hoof.paint(Prim(lambda p: .075 - p[:, 1], (0, 0, 0), 99), PALE_ICE, .05)
    hoof.keep(plane((0, .003, 0), (0, -1, 0)), .004)
    for n, a, l_ in [(n, a, l_) for n in ('hand_L', 'foot_L') for a, l_ in ((100, .16), (150, .13), (205, .17), (255, .12))]:
        q = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
        hoof.grow(n, A(n) + q * .044 + V(0, -.02, 0), q * .75 + V(0, 1, 0), l_, .020, a, tip=.55, base=CYAN, sym=True)
    out.append(hoof)

    # --- The antlers.
    ant = Ice('antlers', .0125, 4200, edge=.02, soft=.02)
    for line, w in ANTLER:
        P, n = bezier(line, 3 * len(line)), 3 * len(line)
        q = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(w)), w)
        for i in range(n):                                             # a piece at a time: far quicker to ask than one long curve
            ant.add(cone(P[i], P[i + 1], q[i], q[i + 1]), CYAN, 'head', .040 if i == 0 else .004, sym=True)
    rise = lambda p, k, f: Prim(lambda q: k - (q[:, 1] + .22 * np.abs(q[:, 0]) + .03 * noise(q, .15, 9)), (0, 0, 0), 99)  # noqa: E731
    ant.paint(Prim(lambda q: (q[:, 1] + .10 * np.abs(q[:, 0])) - 3.08, (0, 0, 0), 99), GREEN, .22)
    ant.paint(rise(None, 3.66, 0), VIOLET, .26)
    ant.paint(rise(None, 4.02, 0), ROSE, .22)
    ant.paint(Prim(lambda q: q[:, 1] - 2.86, (0, 0, 0), 99), PALE_ICE, .12)
    for a, dd, l_, w in (((.13, 2.90, .90), (.2, .8, -.8), .13, .022), ((.24, 3.02, .80), (.1, .6, -1), .11, .020), ((.19, 2.94, .95), (1, .6, .5), .10, .018), ((.60, 3.14, .74), (.5, -.8, .1), .10, .017), ((.36, 3.05, .76), (.2, -1, .1), .12, .018)):
        ant.grow('head', big(a), dd, l_ * 1.3, w * 1.35, 40, tip=.5, base=CYAN, sym=True)
    out.append(ant)

    # What burns in them: the hem of the curtain, and the last hand's breadth of each tine.
    g = Shell('light', .0120, 1500, 'glow', ao=0)
    g.soft = .06
    U = np.linspace(-1, 1, 25)
    P = hem(U)
    for i in range(24):
        q = np.interp((U[i] + U[i + 1]) / 2, [-1, 1], [0, VEIL - 1])
        j = min(int(q), VEIL - 2)
        g.add(cone(P[i], P[i + 1], .022 * (1.12 - .5 * U[i] ** 2), .022 * (1.12 - .5 * U[i + 1] ** 2)), '#8CFFD0', {f'veil{j}': 1 - (q - j), f'veil{j + 1}': q - j}, .004)
    for line, _ in ANTLER:
        a, e = V(line[-1]), bezier(line, 12)[-3]
        g.add(cone(a + (e - a) * .9, a + (a - e) * .12, .0245, .010), '#FFC9F1', 'head', 0, sym=True)
        g.paint(ball(a + (e - a) * 1.0, np.linalg.norm(e - a) * .45), VIOLET, np.linalg.norm(e - a) * .8, sym=True)
    out.append(g)

    tail = Shell('tail', .014, 300, soft=.06, edge=.03)
    T = [A('tail0') + V(0, -.03, .12), A('tail1'), A('tail2'), V(0, 1.34, -1.27)]
    for i, (w0, w1) in enumerate(((.085, .075), (.075, .060), (.060, .020))):
        tail.add(cone(T[i], T[i + 1], w0, w1), MIST if i == 0 else SNOW, f'tail{i}', .03)
    out.append(tail)

    # --- The coat: short on the barrel, a great ruff on the neck, light caught in the crest.
    def long(p, w):
        q = lambda *n: sum(w[x] for x in n)  # noqa: E731
        x, y, z = p.T
        short = .075 * q('hips', 'spine') + .085 * q('chest') + .060 * q('thigh_L', 'thigh_R', 'arm_L', 'arm_R')
        neck = np.clip((z - .42) / .20, 0, 1) * np.clip((y - 1.50) / .20, 0, 1) * np.clip((2.62 - y) / .14, 0, 1)
        front = np.clip((z - (.55 + .55 * (y - 1.9))) / .22, 0, 1)
        return short * (1 - neck) + neck * (.155 + .085 * front)

    def ends(c):
        return np.clip(c * 1.06 + .03, 0, 1)

    def crest(p, w):
        x, y, z = p.T
        top = np.clip((.075 - np.abs(x)) / .03, 0, 1) * np.clip((y - np.interp(z, [-1.0, .2, .5, .95], [1.86, 1.90, 2.05, 2.55])) / .03, 0, 1)
        return top * np.interp(z, [-.45, -.30, .3, .6, 1.0], [.0, .12, .22, .27, .20])

    class Crest(Fur):
        """Hair that has light at its ends: the aurora's colours in turn down the back."""

        def grow(self, bones):
            v, n, uv, c, W, t = super().grow(bones)
            k = np.clip((1.05 - v[:, 2]) / 2.0, 0, 1)
            up = np.clip(uv[:, 1], 0, 1)[:, None] ** .8
            return both_faces(v, n, uv, np.clip(c * (1 - up) + aurora(k) * up * 1.15 + .02, 0, 1), W, t)
    out += [Fur('coat', s, 1380, long, lambda p, w: grain(p), width=.60, lift=20, droop=18, seed=1, tip=ends),
            Crest('crest', s, 260, crest, lambda p, w: np.tile([0, .55, -1.0], (len(p), 1)), width=.52, lift=46, droop=26, seed=2),
            Fur('brush', tail, 150, lambda p, w: .13 + 0 * p[:, 0], lambda p, w: grain(p), width=.55, lift=22, droop=18, seed=3, tip=ends),
            Rays('curtain', s, 68, seed=4)]
    return Character('creature-aurorel', r, out, motion(b), scale=SCALE, lift=-.6, size=1.35, extras={'walkMps': round(WALK_MPS * SCALE, 3), 'runMps': round(RUN_MPS * SCALE, 3)})


def motion(b):
    r = b.rig

    def done(s, t, beat=1, lid=0.0, blow=0.0, jaw=0.0):
        """Pose it, with the curtain rippling `beat` waves a clip and streaming back by `blow` degrees."""
        p = b.pose(s)
        for i in range(VEIL):
            a = 2 * np.pi * (beat * t - i * .19)
            p.rot(f'veil{i}', x=9 * np.sin(a) - blow, z=6 * np.sin(a + 1.3)).move(f'veil{i}', 0, .010 * np.sin(a + .6), .018 * np.sin(a))
        shut(p, EYE_TURN, LIDS, lid * .62)
        return p

    def tail(s, up, sway, t, n=1):
        for i in range(3):
            b.nod(s, f'tail{i}', up, 0, sway * wave(t, n, -.1 * i))
        return s

    def ears(s, back=0.0, l=0.0, r_=0.0):  # noqa: E741
        b.nod(s, 'ear_L', y=back + l)
        b.nod(s, 'ear_R', y=-back - r_)
        return s

    def blink(t, *at):
        return max(np.sin(np.pi * np.clip((t - a) / .045, 0, 1)) for a in at)

    def idle(t):
        """It stands as if listening to the sky: the great head turns slowly, one ear at a time."""
        s = b.rest()
        br = wave(t, 2)
        look = keys(t, (0, 0), (.22, 1, ease), (.45, 1), (.62, -.6, ease), (.82, -.6), (1, 0, ease))
        s.hips = V(.012 * wave(t, 1), .010 * br, 0)
        b.nod(s, 'chest', x=-.8 * br)
        b.nod(s, 'neck', x=1.5 * br, y=9 * look, z=-2 * look)
        b.nod(s, 'head', x=2 - 1.5 * br, y=9 * look, z=3 * look)
        ears(s, 0, 24 * keys(t, (.26, 0), (.29, 1), (.36, 0)), 24 * keys(t, (.66, 0), (.69, 1), (.76, 0)))
        lift_ = np.sin(np.pi * np.clip((t - .48) / .16, 0, 1))
        s.feet[1] = V(0, .10 * lift_, .06 * lift_)
        s.paws[1] = rot(30 * lift_)
        return done(tail(s, 2, 6, t, 2), t, 2, blink(t, .20, .60, .92))

    def walked(s, t):
        b.nod(s, 'hips', z=2 * wave(t, 1, .1))
        b.nod(s, 'neck', x=-3 + 3 * wave(t, 2, .05))
        b.nod(s, 'head', x=2 - 2 * wave(t, 2, .05))
        tail(s, 4, 6, t)

    def ran(s, t):
        b.nod(s, 'neck', x=9 + 4 * wave(t, 1, .3))
        b.nod(s, 'head', x=4 - 4 * wave(t, 1, .3))
        tail(s, -34, 6, t)
        ears(s, 30)

    def gait(clip, mps, T, duty, lift, extra, blow, share):
        f = {}

        def keep(s, t):
            extra(s, t)
            f['s'] = s
        g = b.gait(clip, mps, T, duty=duty, lift=lift, share=share, extra=keep)

        def fn(t):
            g(t)
            return done(f['s'], t, 1, 0, blow)
        return fn

    LOW = b.rest()                                                     # antlers levelled, one hoof ready
    LOW.hips = V(0, -.10, -.16)
    b.nod(LOW, 'hips', x=3)
    b.nod(LOW, 'chest', x=5)
    b.nod(LOW, 'neck', x=44)
    b.nod(LOW, 'head', x=8)
    ears(LOW, 34)

    def windup(t):
        s = b.blend(b.rest(), LOW, ease_out(t))
        up = np.sin(np.pi * np.clip(t / .8, 0, 1))
        s.feet[0] = V(0, .26 * up, .10 * up - .10 * ease(t))
        s.paws[0] = rot(48 * up)
        return done(tail(s, -10 * t, 0, t), t, 1, .12 * t, -10 * t)
    HIGH = b.rest()
    HIGH.hips = V(0, -.02, .34)
    b.nod(HIGH, 'hips', x=-7)
    b.nod(HIGH, 'chest', x=-7)
    b.nod(HIGH, 'neck', x=-16)
    b.nod(HIGH, 'head', x=-14)

    def strike(t):
        """A sweep of the antlers, low to high, with the lights streaming after them."""
        low = b.blend(LOW, LOW, 0)
        low.feet[0] = V(0, 0, -.10)
        if t < .17:
            s = b.blend(low, HIGH, ease_in(t / .17, 1.5))
        else:
            s = b.blend(HIGH, b.rest(), keys(t, (.17, 0), (.42, .12), (1, 1, ease)))
        k = keys(t, (0, 0), (.17, 1), (.45, .8), (1, 0))
        b.nod(s, 'neck', y=12 * np.sin(np.pi * min(1, t / .45)))
        for i in (0, 1):
            s.feet[i] = s.feet[i] * (1 - k) + V(0, .14 * np.sin(np.pi * np.clip(t / .17, 0, 1)), .42 + .10 * i) * k
        for i in (2, 3):
            s.feet[i] = V(0, 0, .12 * k * (i - 1.5))
        ears(s, 30 * (1 - t))
        return done(tail(s, -14 * k, 0, t), t, 1, 0, 34 * np.sin(np.pi * min(1, t / .5)) - 10 * (1 - min(1, t / .17)))

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.45, .5), (1, 0))
        s = b.rest()
        s.hips = V(.03, -.06, -.12) * e
        b.nod(s, 'neck', x=-12 * e, y=14 * e)
        b.nod(s, 'head', x=-6 * e, z=-8 * e)
        ears(s, 34 * e)
        return done(s, t, 1, .8 * e, -18 * e)

    def joy(t):
        """It bows its crown to you, eyes shut, and paws the snow like a fawn."""
        s = b.rest()
        a = wave(t, 1)
        s.hips = V(.03 * a, .020 * abs(wave(t, 1)) - .04, 0)
        b.nod(s, 'hips', y=3 * a)
        b.nod(s, 'chest', x=3)
        b.nod(s, 'neck', x=20 + 5 * wave(t, 2, .1), y=5 * a)
        b.nod(s, 'head', x=12 + 5 * wave(t, 2, .3), z=11 * a, y=4 * a)
        for i in (0, 1):
            f = max(0, wave(t, 1, .5 * i))
            s.feet[i] = V(0, .24 * f, .10 * f)
            s.paws[i] = rot(44 * f)
        ears(s, 16 + 10 * wave(t, 2))
        return done(tail(s, -26, 16, 2 * t, 2), t, 2, .97)

    def death(t):
        """It folds its legs like a resting fawn, and lays its head on the snow."""
        k = keys(t, (0, 0), (.62, 1, ease_in), (.74, .97), (.84, 1), (1, 1))
        n = keys(t, (0, 0), (.25, -.15), (.90, 1, ease), (1, 1))
        s = b.rest()
        s.hips = V(0, -1.29 * k, 0)
        b.nod(s, 'hips', z=4 * k, x=2 * np.sin(np.pi * k))
        b.nod(s, 'neck', x=60 * n, y=12 * n)
        b.nod(s, 'head', x=-22 * n, y=6 * n, z=8 * n)
        for i in range(4):
            up = np.sin(np.pi * k)
            s.feet[i] = V((.16 if i % 2 == 0 else -.16) * k, -.075 * k * 0 + .05 * up, ((.16 if i < 2 else .66) + .05 * (i % 2)) * k)
            s.paws[i] = rot(60 * k if i < 2 else 20 * k)
        ears(s, 26 * n)
        return done(tail(s, 6 * k, 0, t), t, 1, max(0, n), -20 * k)
    return [bake(r, 'idle', 5.0, idle, True), bake(r, 'walk', WALK_S, gait('Walk', WALK_MPS, WALK_S, .62, .20, walked, 8, 1.0), True), bake(r, 'run', RUN_S, gait('Gallop', RUN_MPS, RUN_S, .34, .34, ran, 26, .8), True),
            bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', 1.2, death), bake(r, 'joy', 1.3, joy, True)]
