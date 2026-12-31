"""The Rune line: a hare kit with crystal buds (runekit), a jackalope with crystal antlers (jackalumen), and the great antelope
they grow into (astralope). One family: long leaf ears with dipped tips, a cream face and bib, sea-green eyes under real lids
that blink, and crystal that goes from violet at the root to ice at the point.

`hare(stage)` builds the first two, `antelope()` the third. Below the colours are the tools the Vault line and the Orrery
borrow too: Gem and shard (crystal), glyph (a rune written in light), eyes (wet, with lids), Floor (what lies down lies on the ground)."""
from types import SimpleNamespace as NS

import numpy as np
from scipy.spatial.transform import Rotation

import matter
import mesh
from _beast import Beast
from build import Character
from fur import Fur
from rig import back as back_, bake, ease, ease_in, ease_out, keys, wave
from sdf import bezier, Prim, Shell, V, ball, both, cone, ell, noise, plane, rot, srgb

COAT, PALE, CREAM, DEEP = '#A585F2', '#CDB6FF', '#FFF6F4', '#5B3CC4'
INNER, NOSE, MOUTH = '#FF9CC6', '#E65C9C', '#6A2A5C'
IRIS, IRIS2, PUPIL, RIM, GLINT = '#2FE6D2', '#0C6FA8', '#0B1030', '#221B4E', '#FFFFFF'
ROOT, HEART, POINT = '#6A2BFF', '#E065FF', '#98F2FF'     # crystal, from the brow out
HOOF = '#8D7BFF'
RUNE, RUNE2 = '#7DF6FF', '#E9FFFF'

MATTER = {COAT: 'down', PALE: 'down', CREAM: 'down', DEEP: 'down', INNER: 'skin', NOSE: 'smooth', MOUTH: 'flesh', IRIS: 'smooth', IRIS2: 'smooth', PUPIL: 'smooth',
          RIM: 'smooth', GLINT: 'smooth', HOOF: 'smooth', '*': 'down'}
FINE = {'lids': .3, 'head': .6, 'ears': .6, 'paws': .6, 'feet': .6, 'nose': .5}
DEPTH = .22
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}


# --- Two materials of these lines' own. Old bronze goes green; what these are made of is kept polished, and is bright on grass.
def _gilt(S):
    return S.k * (.0016 * noise(S.p, .060 * S.k, 3) + .0005 * noise(S.p, .014 * S.k, 4))


def _plank(S):
    return .42 * matter._hair(S)


matter.TABLE.update(gilt=(_gilt, .002, (.27, .42), .48, .05, (.80, .62, .42)), plank=(_plank, .003, (.40, .62), 0.0, .12, (.62, .48, .44)))
matter.TINTS['plank'] = lambda S, t: t * (1 + .10 * matter._strand(S, .0062, 60, 9) + .13 * matter._strand(S, .020, 70, 7))[:, None]


# --- Tools.
def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-9)


def solid(c, N, s, r, worn):
    """A convex stone: where every plane (normal N, distance s from c) is behind. worn rounds its edges."""
    N, s, c = np.asarray(N, float), np.asarray(s, float), V(c)

    def f(p):
        d = (p - c) @ N.T - s + worn
        m = d.max(1)
        return m + worn * np.log(np.exp(np.clip((d - m[:, None]) / worn, -40, 0)).sum(1)) - worn
    return Prim(f, c, r)


def shard(a, b, w, turn=0.0, w1=.72, sides=6, sharp=2.6, worn=.0016):
    """One crystal from a to b, w thick at its foot and w1 of that at its shoulder, ending in an uneven point `sharp` widths long."""
    a, b = V(a), V(b)
    d, ln = unit(b - a), np.linalg.norm(b - a)
    x = unit(np.cross(d, V(.31, .2, 1)))
    y = np.cross(d, x)
    q = np.radians(np.arange(sides) * 360 / sides + turn)
    out = np.outer(np.cos(q), x) + np.outer(np.sin(q), y)
    lean = w * (1 - w1) / ln
    side = out + lean * d
    tilt = 1 / sharp * np.array([1.0, .84, 1.12, .92, 1.06, .88, 1.0, .9])[:sides, None]
    tip = out + d * tilt
    N = np.vstack([side, tip, -d[None]])
    n = np.linalg.norm(N, axis=1, keepdims=True)
    s = np.r_[np.full(sides, w), (ln * tilt[:, 0]) * np.ones(sides), 0.0]
    p = solid(a, N / n, s / n[:, 0], ln + w, worn)
    p.centre, p.radius = (a + b) / 2, ln / 2 + w * 1.2
    return p


class Gem(Shell):
    """What burns has no shade of its own: each face of a crystal is painted by the way it looks, with a brighter rim."""

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        n, _ = self.normal(p, self.voxel * .5)
        f = np.clip(.5 + .5 * (n @ unit((-.45, .70, .45))), 0, 1)[:, None]
        g = np.clip(.5 + .5 * (n @ unit((.8, .1, -.5))), 0, 1)[:, None]
        return np.clip(c * (.12 + .74 * f ** 1.7) + c[:, [2, 0, 1]] * .12 * g ** 2 + .30 * f ** 12, 0, 1), W


def grow(gem, bone, a, b, w, turn=0.0, tone=(0, 1), sym=False, **kw):
    """A shard in `gem`, coloured from `tone`[0] at its foot to [1] at its tip (0 root, .5 heart, 1 point)."""
    a, b = V(a), V(b)
    lerp = lambda k: np.array([np.interp(k, (0, .5, 1), [srgb(c)[i] for c in (ROOT, HEART, POINT)]) for i in range(3)])  # noqa: E731
    q = shard(a, b, w, turn, **kw)
    ln = np.linalg.norm(b - a)
    gem.add(q, lerp(tone[0]), bone, .0015, sym=sym)
    for k in (.30, .55, .80, .97):
        gem.paint(both(shift_out(q, w * .25), plane(a + (b - a) * k, a - b)), lerp(tone[0] + (tone[1] - tone[0]) * k), ln * .28, .85, sym=sym)


def shift_out(prim, by):
    return Prim(lambda p: prim(p) - by, prim.centre, prim.radius + by)


GLYPHS = {  # strokes in a square from -1 to 1: letters nobody has read
    'star': [[(0, 1), (0, -1)], [(-.62, .36), (.62, -.36)], [(.62, .36), (-.62, -.36)]],
    'moon': [[(.35, .95), (-.45, .62), (-.70, 0), (-.45, -.62), (.35, -.95)], [(.15, .30), (.60, 0), (.15, -.30)]],
    'gate': [[(-.60, -.95), (-.60, .35), (0, .95), (.60, .35), (.60, -.95)], [(0, .25), (0, -.55)]],
    'tide': [[(-.65, .75), (.55, .75), (-.55, -.05), (.65, -.05)], [(0, -.05), (0, -.95)]],
}


def glyph(shell, name, bone, at, u, v, size, w, colour=RUNE, on=None, sym=False):
    """A rune in light: `at` its middle, u its right and v its up, half-height `size`. on(points) lays it on a skin."""
    for stroke in GLYPHS[name]:
        fine = []
        for (x0, y0), (x1, y1) in zip(stroke, stroke[1:]):
            fine += [(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k) for k in np.linspace(0, 1, 4)[:-1]]
        fine.append(stroke[-1])
        P = np.array([V(at) + size * (x * V(u) + y * V(v)) for x, y in fine])
        P = on(P) if on else P
        for a, b in zip(P, P[1:]):
            shell.add(cone(a, b, w), colour, bone((a + b) / 2) if callable(bone) else bone, w * .3, sym=sym)


def onto(shell, way, sink=0.0):
    """fn(points) -> where each, falling along `way`, meets the skin of shell."""
    way = unit(way)

    def f(P):
        t = np.linspace(-.6, .6, 601)
        out = []
        for q in P:
            line = q + t[:, None] * way
            d = shell.field(line)
            out.append(line[np.argmax(d < 0)] + way * sink if (d < 0).any() else q)
        return np.array(out)
    return f


def held(skin, rig):
    """fn(point) -> the bones that hold the skin of `skin` there, so that light laid on it moves as it does."""
    def f(q):
        w = skin.attributes(V(q)[None], rig.names)[1][0]
        return {n: float(k / w[w > .04].sum()) for n, k in zip(rig.names, w) if k > .04}
    return f


def eyes(C, H, x, y, z, r, turn=28, open_=48, fit=1.06, iris=IRIS, deep=IRIS2, rim=RIM, pupil=PUPIL, lid=COAT, lash=DEEP, voxel=.0030, up=0.0, big=.80, bone='head', slit=1.0):
    """A pair of wet round eyes and their lids: ((shell, shell), place of joint lid_L). Each lid is half a ball round its eye that
    `close` rolls down over it. turn: how far each eye looks outward; open_: how high the lid's edge rests."""
    c = C + H * V(x, y, z)
    q = H * r
    way = unit((np.sin(np.radians(turn)), up, np.cos(np.radians(turn))))
    s = Shell('eyes', voxel, 1100, 'face', ao=.25, edge=.0015)
    s.add(ball(c, q), rim, bone, 0, sym=True)
    s.paint(ball(c + way * q, q * big), iris, q * .10, sym=True)
    s.paint(ball(c + way * q + V(0, q * .62, 0), q * .92), deep, q * .75, .92, sym=True)
    s.paint(ball(c + way * q * .98 - V(0, q * .50, 0), q * .34), '#D8FFF4', q * .50, .55, sym=True)   # light pooled in the lower iris
    s.paint(ell(c + way * q, q * V(.40 * slit, .44, .40)), pupil, q * .10, sym=True)
    for k in (1, -1):                                              # both eyes catch the same light
        o, d = c * V(k, 1, 1), way * V(k, 1, 1)
        side = unit(np.cross((0, 1, 0), d))
        s.paint(ball(o + unit(d - side * .27 + V(0, .33, 0)) * q, q * .21), GLINT, q * .09)
        s.paint(ball(o + unit(d + side * .27 - V(0, .30, 0)) * q, q * .10), GLINT, q * .08)
    a = np.radians(open_)
    l = Shell('lids', voxel * 1.6, 900, 'face', ao=.15, edge=.002)
    flat = unit(way * [1, 0, 1])
    half = plane(c, V(0, -np.cos(a), 0) + flat * np.sin(a))
    l.add(both(ball(c, q * fit), half), lid, 'lid_L', 0, sym=True)
    l.paint(Prim(lambda p: np.abs(half(p)) - q * .20, c, q * 1.2), lash, q * .05, sym=True)
    return (s, l), c


def close(p, by, turn=28):
    """Roll both lids down by degrees, each about its own eye's side."""
    for side, k in (('_L', 1), ('_R', -1)):
        a = np.radians(turn * k)
        p.R[p.rig.i('lid' + side)] = Rotation.from_rotvec(np.radians(by) * V(np.cos(a), 0, -np.sin(a))).as_matrix()
    return p


def sheared(length, least=.024):
    """No stubble: a tuft too short to lie down is a pale fleck on the skin."""
    return np.where(length < least, 0, length)


class Floor:
    """The skin's own points, so a body that lies down lies on the ground: floor(p) lifts or lowers the pose's root until the
    lowest of them touches."""

    def __init__(self, rig, shells, skip=()):
        P, W = [], []
        for s in shells:
            if s.kind == 'fur' or s.name in skip:
                continue
            h, s.voxel = s.voxel, s.voxel * 2.2
            v, _ = mesh._net(s)
            s.voxel = h
            v = v[:: max(1, len(v) // 500)]
            P.append(v)
            W.append(s.attributes(v, rig.names)[1])
        self.p, self.w = np.vstack(P), np.vstack(W)

    def points(self, p):
        r, R, T = p.rig, [], []
        for i in range(len(r.names)):
            q = r.offset(i) + p.T[i]
            j = r.parent[i]
            R.append(p.R[i] if j < 0 else R[j] @ p.R[i])
            T.append(q if j < 0 else T[j] + R[j] @ q)
        out = np.zeros_like(self.p)
        for i in range(len(r.names)):
            w = self.w[:, i:i + 1]
            if w.max() > 0:
                out += w * ((self.p - r.pos[i]) @ R[i].T + T[i])
        return out

    def low(self, p):
        return self.points(p)[:, 1].min()

    def __call__(self, p, share=1.0, sink=.004):
        return p.move('root', y=-(self.low(p) + sink) * share)


def shut(t, *at, wide=.030):
    """How far the lids are down, 0 to 1: a quick blink at each moment of `at`."""
    return max([max(0.0, 1 - abs((t - a) / wide)) for a in at] or [0]) ** .6


SHUT = {'runekit': 104, 'jackalumen': 92}


# --- The hares.
EYE_AT = (.500, .035, .455)
KIT = NS(who='runekit', H=.212, head=V(0, .500, .070), muzzle=.82, eye=.495, hips=(0, .215, -.110), spine=(0, .235, -.030), chest=(0, .240, .050), neck=(0, .320, .070),
         fore=((.080, .235, .100), (.098, .140, .070), (.074, .034, .128)), hind=((.095, .205, -.110), (.162, .150, .020), (.150, .046, -.130), (.150, .030, -.006)),
         tail=(0, .225, -.280), paw=.048, foot=.056, leg=.050, belly=1.0, ear=.375, wide=.074, flop=1.0, tuft=1150, walk=(1.15, .42), run=(3.2, .34), hop=.085)
YOUTH = NS(who='jackalumen', H=.178, head=V(0, .905, .300), muzzle=1.05, eye=.465, hips=(0, .560, -.200), spine=(0, .600, -.060), chest=(0, .610, .110), neck=(0, .735, .200),
           fore=((.090, .560, .170), (.112, .350, .105), (.090, .042, .190)), hind=((.100, .550, -.200), (.180, .385, -.040), (.142, .150, -.310), (.142, .036, -.150)),
           tail=(0, .640, -.360), paw=.048, foot=.056, leg=.058, belly=.80, ear=.500, wide=.078, flop=0.0, tuft=1150, walk=(1.3, .52), run=(4.2, .40), hop=.12)


def face(C, H, m, eye):
    """(head, nose): one round form, full cheeks, a soft muzzle. m(x, y, z) is a place on it in half-widths H of the skull."""
    head = Shell('head', .0065, 3000, soft=.016, edge=.005, ao=.6)
    head.add(ell(C, H * V(1.0, .93, .95)), COAT, 'head', 0)
    head.add(ell(m(0, .34, .16), H * V(.84, .62, .74)), COAT, 'head', H * .30)
    head.add(ell(m(.50, -.36, .26), H * V(.54, .50, .58)), CREAM, 'head', H * .30, sym=True)
    head.add(ell(m(0, -.26, .84), H * V(.40, .32, .44)), CREAM, 'head', H * .24)
    head.add(ell(m(.155, -.31, 1.10), H * V(.200, .165, .19)), CREAM, 'head', H * .09, sym=True)   # the lip's two pads
    head.add(ell(m(0, -.50, .98), H * V(.17, .12, .17)), CREAM, 'head', H * .07)                    # chin
    head.add(cone(m(0, .10, .80), m(0, -.10, 1.14), H * .24, H * .15), COAT, 'head', H * .16)
    # A cream face, a blaze of the coat running down to the nose, brows of light over the eyes.
    head.paint(ell(m(0, -.50, .66), H * V(1.06, .56, .92)), CREAM, H * .16)
    head.paint(cone(m(0, .55, .90), m(0, -.02, 1.22), H * .30, H * .06), COAT, H * .12)
    head.paint(ell(m(.50, .50, .72), H * V(.19, .10, .30), rot(0, 0, -14)), CREAM, H * .09, .9, sym=True)
    head.paint(ell(m(.86, -.36, .52), H * V(.26, .17, .26)), INNER, H * .22, .50, sym=True)          # a blush
    head.paint(ball(C + H * V(*EYE_AT), H * (eye + .035)), DEEP, H * .05, .7, sym=True)
    # The mouth: a line under the nose that turns up at both ends.
    lip = [m(0, -.24, 1.36), m(0, -.36, 1.31), m(.10, -.445, 1.26), m(.23, -.44, 1.17), m(.33, -.365, 1.05)]
    fall = onto(head, (0, 0, -1), 0)
    P = fall(np.array([q + V(0, 0, .02) for q in lip]))
    for a, e in zip(P, P[1:]):
        head.cut(cone(a, e, H * .030), H * .02, MOUTH, sym=True)
    nose = Shell('nose', .0035, 260, 'face', ao=.4)
    nose.add(ell(m(.070, -.135, 1.27), H * V(.105, .085, .10)), NOSE, 'head', 0, sym=True)
    nose.add(ell(m(0, -.185, 1.27), H * V(.075, .085, .09)), NOSE, 'head', H * .05)
    return head, nose


def leaf(e0, e1, e2, e3, width, face_):
    """The ears: leaves on three bones, narrow at the root, widest past the middle, pink within, tips dipped in violet."""
    ear = Shell('ears', .0058, 1500, soft=.030, edge=.006, ao=.7)
    spine = bezier([e0 - (e1 - e0) * .10, e1, e2, e3], 12)
    wide = width * np.interp(np.linspace(0, 1, 13), (0, .12, .33, .58, .75, .90, 1), (.40, .52, .86, 1.0, .88, .52, .14))
    of = lambda i: 'ear_L' if i < 4 else 'tip_L' if i < 8 else 'end_L'  # noqa: E731
    for i in range(12):
        ear.add(cone(spine[i], spine[i + 1], wide[i], wide[i + 1], flat=(face_, .34)), COAT, of(i), .004, sym=True)
    cup = spine + np.outer(wide, face_) * .30
    for i in range(1, 10):
        ear.cut(cone(cup[i], cup[i + 1], wide[i] * .60, wide[i + 1] * .60, flat=(face_, .30)), .006, INNER, sym=True)
    ear.paint(ball(e3 + (e3 - e2) * .15, np.linalg.norm(e3 - e2) * .80), DEEP, width * .55, sym=True)
    return ear


def hare(stage):
    L = {1: KIT, 2: YOUTH}[stage]
    H, C, young = L.H, L.head, stage == 1
    m = lambda x, y, z: C + H * V(x, y, z if z < .6 else .6 + (z - .6) * L.muzzle)  # noqa: E731
    (ball_, lids), hinge = eyes(C, H, *EYE_AT, L.eye, turn=33, open_=62 if young else 50, fit=1.12 if young else 1.075)

    # An ear is a leaf: narrow at its root, widest past the middle. Three bones, the outer two loose.
    e0 = m(.36, .74, -.06)
    e1, e2, e3 = e0 + L.ear * V(.10, .34, -.06), e0 + L.ear * V(.22, .68, -.12), e0 + L.ear * V(.30, 1.0, -.10)
    if not young:
        e1, e2, e3 = e0 + L.ear * V(.13, .33, -.12), e0 + L.ear * V(.27, .67, -.24), e0 + L.ear * V(.37, .99, -.30)

    def extra(r):
        r.joint('lid_L', 'head', hinge, sym=True)
        r.joint('tip_L', 'ear_L', e1, sym=True).joint('end_L', 'tip_L', e2, sym=True)
        for n, k in (('tip', .50), ('end', .36)):
            r.springs += [(f'{n}_{s}', k, .22, 1.2) for s in 'LR']
        if L.who == 'jackalumen':
            r.joint('horns', 'head', m(0, .8, .3))

    b = Beast('wolf', L.hips, L.spine, L.chest, L.neck, C - V(0, .45 * H, .25 * H), *L.fore, *L.hind, ear=e0, tail=[L.tail], extra=extra)
    r = b.rig
    r.springs.append(('tail0', .55, .22, 0))
    A = r.at

    head, nose = face(C, H, m, L.eye)
    ear = leaf(e0, e1, e2, e3, L.wide, unit((.30, .10, 1)))

    # --- The body: a pear, heavy behind.
    s = Shell('body', .0085, 2600 if young else 3600, soft=.035, edge=.012, ao=.8)
    q = L.belly
    hy = V(L.hips)
    if young:
        s.add(ell(V(0, .205, -.090), V(.162, .172, .182)), COAT, 'hips', 0)
        s.add(ell(V(0, .235, .030), V(.128, .145, .135)), COAT, 'chest', .08)
        s.add(ell(V(0, .335, .055), V(.110, .090, .105)), COAT, 'neck', .06)
        s.add(ell(V(.112, .148, -.062), V(.084, .130, .138), rot(12, 0, 0)), COAT, 'thigh_L', .040, sym=True)
        s.add(ell(V(.074, .215, .085), V(.045, .085, .060)), COAT, 'arm_L', .035, sym=True)
    else:
        s.add(ell(V(0, .570, -.190), V(.132, .150, .185)), COAT, 'hips', 0)
        s.add(ell(V(0, .585, -.030), V(.108, .118, .170)), COAT, 'spine', .10)
        s.add(ell(V(0, .605, .120), V(.122, .150, .150)), COAT, 'chest', .10)
        s.add(cone(V(0, .680, .160), V(0, .840, .270), .110, .086), COAT, 'neck', .08)
        s.add(cone(V(.092, .540, -.215), V(.158, .400, -.060), .150, .078, flat=((1, 0, 0), .72)), COAT, 'thigh_L', .07, sym=True)
        s.add(ell(V(.088, .500, .150), V(.056, .120, .074)), COAT, 'arm_L', .05, sym=True)
    legs = {n: Shell(n, .0072, t, soft=.022, edge=.010, ao=.8) for n, t in (('fore', 700), ('hind', 800))}
    f_, d_ = (legs['fore'], legs['hind']) if young else (s, s)     # a sitting kit's feet touch: apart, or skin is strung between them
    d_.add(cone(A('thigh_L') * .3 + A('shin_L') * .7, A('shin_L'), L.leg * 1.25, L.leg * 1.05), COAT, 'thigh_L', .04, sym=True)
    d_.add(cone(A('shin_L'), A('hock_L'), L.leg * 1.05, L.leg * .66), COAT, 'shin_L', .030, sym=True)
    f_.add(cone(A('arm_L') + V(0, -.02, 0), A('fore_L'), L.leg * 1.0, L.leg * .84), COAT, 'arm_L', .035, sym=True)
    f_.add(cone(A('fore_L'), A('hand_L') + V(0, .010, -.006), L.leg * .82, L.leg * .62), COAT, 'fore_L', .025, sym=True)
    c = V(L.chest)
    s.paint(ell(c + V(0, .01, .145 * q), V(.100, .150, .110) * (1 if young else 1.05)), CREAM, .05)
    s.paint(ell(V(0, hy[1] - .150, .0), V(.105, .075, .26)), CREAM, .06)
    s.paint(ell(hy + V(0, .19, .05), V(.075, .11, .34)), DEEP, .11, .60)
    f_.paint(cone(A('fore_L') * .35 + A('hand_L') * .65, A('hand_L'), .062, .062), CREAM, .05, sym=True)

    paws = Shell('paws', .0056, 700, soft=.012, edge=.004, ao=.8)
    w = L.paw
    c = A('hand_L') * [1, 0, 1]
    paws.add(ell(c + w * V(0, .74, .10), w * V(.86, .76, 1.08)), CREAM, 'hand_L', .010, sym=True)
    for x in (-.46, 0, .46):
        paws.add(ell(c + w * V(x, .48, .92 - .22 * abs(x)), w * V(.29, .42, .42)), CREAM, 'hand_L', .009, sym=True)
    feet = Shell('feet', .0056, 900, soft=.012, edge=.004, ao=.8)
    w, a, e = L.foot, A('hock_L'), A('foot_L')
    feet.add(cone(a + V(0, -.004, .006), V(e[0], w * .78, e[2] - .01), w * .70, w * .86, flat=((1, 0, 0), .90)), COAT, 'hock_L', .012, sym=True)
    feet.add(ell(V(e[0], w * .74, e[2] + w * .35), w * V(.98, .74, 1.15)), CREAM, 'foot_L', .020, sym=True)
    for x in (-.52, 0, .52):
        feet.add(ell(V(e[0] + w * x, w * .50, e[2] + w * (1.36 - .30 * abs(x))), w * V(.31, .46, .46)), CREAM, 'foot_L', .010, sym=True)
    for x in (paws, feet):
        x.keep(plane((0, .001, 0), (0, -1, 0)), .004)

    tail = Shell('tail', .0075, 420, soft=.02)
    tail.add(ball(V(L.tail) + V(0, .012, -.012), .076 if young else .084), CREAM, 'tail0', 0)

    # --- What it is known by.
    gem = Gem('crystals', .0042 if young else .0050, 900 if young else 2200, 'glow', edge=.003, soft=.004)
    top = onto(head, (0, -1, 0), 0)
    if young:
        for x, z, dx, dz, ln, wd, tn in ((.25, .56, .26, .20, .86, .170, 10), (.45, .44, .80, .04, .48, .110, 40), (.13, .70, -.10, .55, .38, .095, 70)):
            a = top([m(x, 1.4, z)])[0]
            d = unit((dx, 1, dz))
            grow(gem, 'head', a - d * H * .20, a + d * H * ln, H * wd, tn, (.10, 1), sym=True)
    else:
        horns(gem, top([m(.27, 1.4, .46)])[0], H)
    light = Shell('runes', .0032, 420 if young else 700, 'glow', soft=.004, ao=0)
    brow = onto(head, (0, 0, -1), .001)
    u = H * .135
    for q0, q1 in (((0, 1.5), (.62, 0)), ((.62, 0), (0, -1.5))):
        a, e = (C + V(x * u, H * .50 + y * u, H * 1.5) for x, y in (q0, q1))
        P = brow(np.linspace(a, e, 4))
        for i in range(3):
            light.add(cone(P[i], P[i + 1], H * .026), RUNE, 'head', 0, sym=True)
    if not young:
        side = onto(s, (-1, 0, 0), -.0015)
        glyph(light, 'moon', held(s, r), V(.3, .585, -.185), V(0, 0, -1), V(0, 1, 0), .088, .0090, on=side, sym=True)

    # --- Fluff: a bib, cheeks, a cotton tail; the rest is short and close.
    def lay(p, _w=None):
        x, y, z = p.T
        return np.stack([.5 * np.sign(x) * np.clip(np.abs(x) / .05, 0, 1), -.55 + 0 * y, np.where(z > c0[2] + .04, .10, -.9)], 1)
    c0 = V(L.chest)

    def bib(p, W):
        x, y, z = p.T
        front = np.clip((z - c0[2] - .02) / .05, 0, 1) * np.clip((.115 - np.abs(x)) / .03, 0, 1) * np.clip((y - c0[1] + .10) / .05, 0, 1)
        coat = .046 * (W['hips'] + W['chest'] + W['spine'] + W['thigh_L'] + W['thigh_R'] + W['neck']) * np.clip((y - hy[1] + .13) / .06, 0, 1)
        if not young:                                                  # bare about the rune, closer along the back, where low light would catch it
            coat = coat * (1 - .35 * np.clip((y - .62) / .05, 0, 1)) * (W['thigh_L'] + W['thigh_R'] + W['hips'] + W['chest'] + W['spine'] + W['neck'])
            coat = np.where((np.hypot(y - .585, z + .185) < .105) & (np.abs(x) > .05), 0, coat)
        return sheared(np.maximum(front * (.085 if young else .150), coat))

    def cheek(p, W):
        x, y, z = np.abs(p[:, 0] - C[0]) / H, (p[:, 1] - C[1]) / H, (p[:, 2] - C[2]) / H
        k = np.clip((.25 - z) / .3, 0, 1) * np.clip((x - .45) / .3, 0, 1) * np.clip((.20 - y) / .3, 0, 1)
        return H * .40 * k
    pale = lambda c: np.clip(c * 1.10 + .03, 0, 1)  # noqa: E731
    coat = [Fur('coat', s, L.tuft, bib, lay, width=.46, lift=26, droop=20, seed=1, tip=lambda c: np.clip(c * 1.05, 0, 1)),
            Fur('cheeks', head, 170, cheek, lambda p, w: np.stack([np.sign(p[:, 0]) * .7, np.where(p[:, 1] > C[1] + .5 * H, .8, -.45), -.7 + 0 * p[:, 0]], 1), width=.40, lift=26, droop=18, seed=2, tip=pale),
            Fur('cotton', tail, 170, lambda p, w: .046 + 0 * p[:, 0], lambda p, w: np.tile([0, -.8, -.5], (len(p), 1)), width=.55, lift=20, droop=24, seed=3, tip=pale)]
    sh = [head, nose, ball_, lids, ear, s, *(legs.values() if young else ()), paws, feet, tail, gem, light, *coat]
    ex = {'walkMps': L.walk[0], 'runMps': L.run[0]}
    return Character('creature-' + L.who, r, sh, hops(b, L, Floor(r, sh)), scale=1.0, lift=-.6, size=.55 if young else .75, extras=ex)


class Stag(Beast):
    """A Beast whose fore legs fold as an antelope's do: `fore` is the wrist, halfway down, and it bends ahead."""

    def pose(self, s, meta=(0, 0, 0, 0)):
        p, r = super().pose(s, meta), self.rig
        for k, side in ((0, '_L'), (1, '_R')):
            p.R[r.i('fore' + side)] = p.R[r.i('hand' + side)] = np.eye(3)
            p.reach('arm' + side, 'fore' + side, 'hand' + side, r.at('hand' + side) + s.feet[k], (0, 0, 1), end_rot=s.paws[k])
        return p


RUNES = ('star', 'moon', 'gate', 'star', 'moon', 'gate')      # half a turn brings them back


def antelope():
    H, C, scale = .150, V(0, 1.600, .650), 1.0
    m = lambda x, y, z: C + H * V(x * (1 + .10 * max(0, z - .6)), y - .10 * max(0, z - .6), z if z < .6 else .6 + (z - .6) * 1.48)  # noqa: E731
    (ball_, lids), hinge = eyes(C, H, *EYE_AT, .440, turn=34, open_=48, fit=1.085)
    ball_.tris, lids.tris = 1900, 1900                                  # small on so big a body: they need their share
    e0 = m(.50, .62, -.20)
    e1, e2, e3 = e0 + V(.085, .110, -.090), e0 + V(.175, .200, -.190), e0 + V(.255, .270, -.270)
    ring = C + V(0, .46, -.02)

    def extra(r):
        r.joint('lid_L', 'head', hinge, sym=True)
        r.joint('tip_L', 'ear_L', e1, sym=True).joint('end_L', 'tip_L', e2, sym=True)
        for n, k in (('tip', .55), ('end', .42)):
            r.springs += [(f'{n}_{s}', k, .24, 1.0) for s in 'LR']
        r.joint('mane', 'chest', (0, 1.13, .47))
        r.springs.append(('mane', .5, .3, .6))
        r.joint('halo', 'head', ring)
    b = Stag('stag', (0, 1.080, -.420), (0, 1.100, -.080), (0, 1.110, .250), (0, 1.220, .410), C - V(0, .06, .05), (.125, 1.020, .320), (.140, .520, .352), (.136, .085, .330),
             (.125, 1.040, -.430), (.176, .790, -.280), (.146, .450, -.560), (.142, .085, -.490), ear=e0, tail=[(0, 1.200, -.660), (0, 1.110, -.760)], extra=extra)
    r = b.rig
    r.springs.append(('tail1', .5, .25, 1))
    A = r.at
    head, nose = face(C, H, m, .440)
    ear = leaf(e0, e1, e2, e3, .066, unit((.45, .25, 1)))

    s = Shell('body', .0125, 4200, soft=.060, edge=.020, ao=.85)
    k = .12
    s.add(ell(V(0, 1.070, -.430), V(.190, .205, .240)), COAT, 'hips', 0)
    s.add(ell(V(0, 1.045, -.090), V(.182, .200, .330)), COAT, 'spine', k)
    s.add(ell(V(0, 1.070, .260), V(.186, .245, .235)), COAT, 'chest', k)
    s.add(ell(V(0, 1.250, .200), V(.090, .080, .200)), COAT, 'chest', k)
    s.add(cone(V(0, 1.190, .350), V(0, 1.400, .525), .165, .112), COAT, 'neck', k)
    s.add(cone(V(0, 1.400, .525), C + V(0, -.02, -.03), .112, .092), COAT, {'neck': .5, 'head': .5}, .05)
    s.add(cone(V(.100, 1.080, .270), V(.138, .800, .345), .135, .074, flat=((1, 0, 0), .72)), COAT, 'arm_L', .08, sym=True)
    s.add(cone(V(.138, .800, .345), A('fore_L'), .074, .043), COAT, 'arm_L', .05, sym=True)
    s.add(ball(A('fore_L') + V(0, 0, .004), .046), COAT, {'arm_L': .5, 'fore_L': .5}, .03, sym=True)
    s.add(cone(A('fore_L'), A('hand_L') + V(0, .030, 0), .038, .032), COAT, 'fore_L', .02, sym=True)
    s.add(cone(V(.095, 1.060, -.440), V(.160, .800, -.320), .190, .100, flat=((1, 0, 0), .66)), COAT, 'thigh_L', .08, sym=True)
    s.add(cone(V(.160, .800, -.320), A('hock_L') + V(0, .02, .01), .098, .044), COAT, 'shin_L', .06, sym=True)
    s.add(ball(A('hock_L'), .046), COAT, {'shin_L': .5, 'hock_L': .5}, .02, sym=True)
    s.add(cone(A('hock_L'), A('foot_L') + V(0, .030, 0), .040, .033), COAT, 'hock_L', .02, sym=True)
    for n in ('hand_L', 'foot_L'):                                      # a fetlock over each hoof
        s.add(ell(A(n) + V(0, .028, -.004), V(.044, .042, .048)), COAT, n, .03, sym=True)
    s.paint(ell(V(0, 1.42, -.10), V(.25, .28, .90)), DEEP, .22, .80)      # dusk along the back
    s.paint(ell(V(0, .84, -.06), V(.15, .10, .46)), CREAM, .12)
    s.paint(cone(V(0, .86, .46), V(0, 1.52, .72), .13, .10), CREAM, .08)
    for a, e in ((A('fore_L') + V(0, -.06, 0), A('hand_L')), (A('hock_L') + V(0, -.02, 0), A('foot_L'))):
        s.paint(cone(a, e, .075, .085), DEEP, .16, sym=True)
    tail = Shell('tail', .0090, 420, soft=.03)
    tail.add(cone(V(0, 1.190, -.640), V(0, 1.130, -.740), .052, .064), CREAM, 'tail0', 0).add(ball(V(0, 1.090, -.775), .058), CREAM, 'tail1', .04)

    # --- Crystal: antlers like a lyre, hooves, and a few that broke through at the withers.
    gem = Gem('crystals', .0068, 4200, 'glow', edge=.004, soft=.004)
    top = onto(head, (0, -1, 0), 0)([m(.34, 1.4, .22)])[0]
    P = [top + V(*q) for q in ((0, -.030, 0), (.105, .130, -.060), (.255, .270, -.080), (.345, .455, -.010), (.300, .660, .090))]
    W = (.047, .042, .036, .030)
    for i, (a, e) in enumerate(zip(P, P[1:])):
        d = unit(e - a)
        last = i == 3
        grow(gem, 'head', a - d * W[i] * .4, e + d * (0 if last else W[i] * 1.5), W[i], 20 + 35 * i, (.24 * i, min(1, .24 * i + .34)), sym=True, w1=.80, sharp=3.0 if last else 1.7)
    for at, way, ln, w, t0 in ((.55, (.05, .55, .85), .20, .024, .10), (1.05, (-.30, 1, .20), .24, .026, .25), (1.65, (.75, .45, .45), .21, .024, .40), (2.10, (-.45, 1, -.25), .22, .024, .50), (2.60, (1, .55, -.20), .22, .023, .60), (3.25, (.80, .70, .20), .17, .019, .72)):
        i = min(int(at), 3)
        a = P[i] + (P[i + 1] - P[i]) * (at - i)
        grow(gem, 'head', a - unit(way) * w * .6, a + unit(way) * ln, w, 50 * at, (t0, 1), sym=True)
    for z, x, ln, w in ((.25, 0, .190, .036), (.15, .040, .140, .030), (.33, -.034, .130, .027), (.19, -.052, .110, .023), (.30, .046, .095, .022)):
        a = onto(s, (0, -1, 0), .02)([(x, 1.7, z)])[0]
        grow(gem, 'chest', a, a + unit((x * 4, 1, -.55)) * (ln + .02), w, 700 * z, (.15, 1))
    for n in ('hand_L', 'foot_L'):
        c = A(n) * [1, 0, 1]
        for x in (-1, 1):                                              # cloven: two stones, toes ahead
            gem.add(solid(c + V(x * .021, .036, .012), [unit(q) for q in ((1, .25, 0), (-1, .25, 0), (0, .55, 1), (0, .10, -1), (0, 1, 0), (0, -1, 0), (.7, .3, .8), (-.7, .3, .8))], (.021, .021, .050, .042, .038, .036, .041, .041), .07, .003), HEART, n, .001, sym=True)
        gem.paint(plane((0, .020, 0), (0, 1, 0)), ROOT, .05, .8)

    # --- Runes about the antlers, a constellation on each haunch, the family's mark on the brow.
    light = Shell('runes', .0042, 2100, 'glow', soft=.004, ao=0)
    for i, n in enumerate(RUNES):
        a = i * np.pi / 3 + np.pi / 6
        out = V(np.sin(a), 0, np.cos(a))
        glyph(light, n, 'halo', ring + out * .64 + V(0, .075 * (-1) ** i, 0), np.cross((0, 1, 0), out), (0, 1, 0), .078, .0105, RUNE if i % 2 else HEART)
    brow = onto(head, (0, 0, -1), .001)
    u = H * .150
    for q0, q1 in (((0, 1.6), (.62, 0)), ((.62, 0), (0, -1.6))):
        Q = brow(np.linspace(*(m(0, 0, 0) + V(x * u, H * .52 + y * u, H * 1.8) for x, y in (q0, q1)), 4))
        for i in range(3):
            light.add(cone(Q[i], Q[i + 1], H * .028), RUNE, 'head', 0, sym=True)
    side = onto(s, (-1, 0, 0), -.004)
    stars = side([(.4, y, z) for y, z in ((1.175, -.500), (1.095, -.420), (1.120, -.300), (1.010, -.340), (.945, -.440), (1.190, -.190), (1.165, -.060))])
    lines = ((0, 1), (1, 2), (1, 3), (3, 4), (2, 5), (5, 6))
    bone = held(s, r)
    for q, w in zip(stars, (.0130, .0185, .0125, .0150, .0120, .0140, .0110)):
        light.add(ball(q, w), RUNE2, bone(q), .001, sym=True)
    for i, j in lines:
        Q = side(np.linspace(stars[i], stars[j], 4) + V(.15, 0, 0))
        for a, e in zip(Q, Q[1:]):
            light.add(cone(a, e, .0045), RUNE, bone((a + e) / 2), .001, sym=True)

    # --- Coat.
    def lay(p, _w=None):
        x, y, z = p.T
        front = np.clip((z - .36) / .10, 0, 1)
        return np.stack([.35 * np.sign(x), -.45 - .8 * front, -.9 + .85 * front], 1)

    def coat(p, W):
        x, y, z = p.T
        bib = np.clip((z - .33 - .55 * np.clip(y - 1.20, 0, 1)) / .06, 0, 1) * np.clip((y - .82) / .08, 0, 1) * np.clip((1.50 - y) / .10, 0, 1)
        nape = np.clip((y - 1.20) / .08, 0, 1) * np.clip((1.62 - y) / .10, 0, 1) * (W['neck'] + W['chest'])
        trunk = .054 * (W['hips'] + W['spine'] + W['chest'] + W['thigh_L'] + W['thigh_R'] + W['arm_L'] + W['arm_R']) * np.clip((y - .86) / .08, 0, 1) * (1 - .4 * np.clip((y - 1.2) / .06, 0, 1))
        d = np.min([np.linalg.norm(np.stack([y, z], 1) - q[1:], axis=1) for q in (*stars, *((stars[i] + stars[j]) / 2 for i, j in lines))], 0)
        trunk = np.where((d < .036) & (np.abs(x) > .05), 0, trunk)
        return sheared(np.maximum(np.maximum(.200 * bib, .085 * nape), trunk))

    def cheek(p, W):
        x, y, z = np.abs(p[:, 0]) / H, (p[:, 1] - C[1]) / H, (p[:, 2] - C[2]) / H
        return H * .62 * np.clip((.10 - z) / .3, 0, 1) * np.clip((x - .40) / .3, 0, 1) * np.clip((.30 - y) / .3, 0, 1)
    pale = lambda c: np.clip(c * 1.08 + .02, 0, 1)  # noqa: E731
    fur = [Fur('coat', s, 2300, coat, lay, width=.42, lift=24, droop=20, seed=1, tip=pale),
           Fur('cheeks', head, 150, cheek, lambda p, w: np.stack([np.sign(p[:, 0]) * .6, -.6 + 0 * p[:, 1], -.8 + 0 * p[:, 0]], 1), width=.42, lift=24, droop=18, seed=2, tip=pale),
           Fur('plume', tail, 240, lambda p, w: .120 + 0 * p[:, 0], lambda p, w: np.tile([0, -.75, -.6], (len(p), 1)), width=.50, lift=15, droop=20, seed=3, tip=pale)]
    sh = [head, nose, ball_, lids, ear, s, tail, gem, light, *fur]
    ex = {'walkMps': 1.4, 'runMps': 4.5}
    return Character('creature-astralope', r, sh, herd(b, ex, Floor(r, [x for x in sh if x.name not in ('runes', 'crystals', 'ears')])), scale=scale, lift=-.6, size=1.15, extras=ex)


def herd(b, ex, floor):
    r, h = b.rig, b.h

    def show(s, lids=0.0, turn=0.0, ears=(0, 0), tail=0.0, tilt=10.0, lift=0.0, meta=(0, 0, 0, 0)):
        """turn: how far round the runes are, in half circles. They keep level however the head goes."""
        p = b.pose(s, meta)
        close(p, 90 * lids, 34)
        for side, e, x in (('_L', ears[0], 1), ('_R', ears[1], -1)):
            p.rot('ear' + side, -.7 * e, 0, -x * .5 * e).rot('tip' + side, -.2 * e)
        p.rot('tail0', 20 + tail).rot('tail1', .5 * tail)
        W = p.world('head')[0]
        p.R[r.i('halo')] = W.T @ rot(tilt, 0, 4) @ rot(0, 180 * turn, 0)
        p.T[r.i('halo')] = W.T @ V(0, lift, 0)
        return p

    def idle(t):
        s = b.take('Idle', t, .5, 0)
        s.hips = V(.006 * h * wave(t, 1), .006 * h * wave(t, 2), 0)
        look = keys(t, (.10, 0), (.22, 1, ease), (.42, 1), (.54, -.7, ease), (.74, -.7), (.88, 0, ease))
        b.nod(s, 'chest', x=-1.2 * wave(t, 2, .1))
        b.nod(s, 'neck', x=-4 + 2 * wave(t, 1, .2), y=12 * look)
        b.nod(s, 'head', x=3 + 1.5 * wave(t, 2, .3), y=13 * look, z=5 * wave(t, 1, .1))
        tw = keys(t, (.30, 0), (.315, 1), (.35, 0), (.62, 0), (.635, 1), (.67, 0))
        return show(s, shut(t, .12, .56, .59, wide=.020), t, (4 + 24 * tw, 4 + 26 * keys(t, (.46, 0), (.475, 1), (.51, 0))), 7 * wave(t, 2), 10 + 2 * wave(t, 1), .025 * wave(t, 1, .3))

    def step(s, t):
        b.nod(s, 'neck', x=-3 + 3 * wave(t, 2, .1))
        b.nod(s, 'head', x=2 - 3 * wave(t, 2, .2), z=2 * wave(t, 1))
        s.hips = s.hips + V(0, .010 * h * wave(t, 2), 0)

    def leap(s, t):
        b.nod(s, 'neck', x=10 + 6 * wave(t, 1, .1))
        b.nod(s, 'head', x=-8 - 6 * wave(t, 1, .05))
        s.hips = s.hips + V(0, .045 * h * (wave(t, 1, .02) - .4), 0)

    def going(clip, mps, secs, duty, lift, strides, share, extra, ears, turn, land=None):
        """A gait of several strides to a clip, so the runes go round at their own pace: half a circle each `turn` seconds."""
        hold = {}

        class Catch:                                                   # the gait's own state, before it is a pose
            d, h, take, nod = b.d, b.h, b.take, b.nod

            def pose(self, s):
                hold['s'] = s
        g = Beast.gait(Catch(), clip, mps, secs, duty, lift, share, land, (.02 * h, -.02 * h), extra)

        def fn(t):
            u = (t * strides) % 1.0
            g(u)
            return show(hold['s'], shut(t, .37, wide=.03), t * turn, (ears + 5 * wave(u, 1), ears + 5 * wave(u, 1, .1)), 14 * wave(u, 1), 10, .02 * wave(t, 1))
        return bake(r, 'walk' if clip == 'Walk' else 'run', secs * strides, fn, True)

    rear = b.rest()
    rear.hips = V(0, -.03 * h, .02 * h)
    b.nod(rear, 'hips', x=-34)
    b.nod(rear, 'chest', x=-5)
    b.nod(rear, 'neck', x=10)
    b.nod(rear, 'head', x=26)
    rear.feet[0], rear.feet[1] = V(0, .72 * h, .03 * h), V(0, .60 * h, .12 * h)
    rear.paws[0] = rear.paws[1] = rot(62)
    slam = b.rest()
    slam.hips = V(0, -.10 * h, .12 * h)
    b.nod(slam, 'hips', x=11)
    b.nod(slam, 'neck', x=34)
    b.nod(slam, 'head', x=22)
    slam.feet[0], slam.feet[1] = V(0, 0, .22 * h), V(0, 0, .14 * h)

    def windup(t):
        s = b.blend(b.rest(), rear, back_(t))
        return show(s, 0, .5 * ease_in(t, 1.6), (22 * t, 22 * t), 20 * t, 10 - 10 * t, .10 * ease(t))

    def strike(t):
        """Down with both fore hooves, antlers levelled, and the runes flung wide of it."""
        s = b.blend(rear, slam, keys(t, (0, 0), (.17, 1, ease_in)))
        s = b.blend(s, b.rest(), keys(t, (.42, 0), (1, 1, ease)))
        s.hips = s.hips + V(0, -.05 * h * keys(t, (.15, 0), (.24, 1, ease_out), (.42, 0)), 0)
        up = .10 * h * np.sin(np.pi * np.clip((t - .55) / .3, 0, 1))
        s.feet[0] = s.feet[0] + V(0, up, 0)
        return show(s, keys(t, (.10, 0), (.17, .8), (.35, 0)), .5 + 1.5 * ease_out(t, 2.0), (22 - 14 * t, 22 - 14 * t), 20 * (1 - t), 10 * t, .10 * (1 - ease(t / .3)))

    def hit(t):
        s = b.blend(b.rest(), b.take('Idle_HitReact_Left', t, .55, .8), min(1, t * 6) * (1 - ease((t - .7) / .3)))
        e = keys(t, (0, 0), (.18, 1, ease_out), (1, 0, ease))
        b.nod(s, 'neck', x=-10 * e, y=14 * e)
        b.nod(s, 'head', x=-6 * e, z=10 * e)
        return show(s, keys(t, (0, 0), (.12, 1), (.5, 1), (.75, 0)), 0, (44 * e, 40 * e), 10 * e, 10 + 16 * e, -.04 * e)

    def death(t):
        s = b.take('Death', min(1, t * 1.04), 1.0, 1.0)
        k = ease((t - .25) / .6)
        b.nod(s, 'head', z=-26 * k)                                    # so that it lies on its cheek, not on its antlers
        p = show(s, keys(t, (.35, 0), (.60, 1), (1, 1)), .4 * ease_out(t), (24 * k, 24 * k), 0, 10 * (1 - k), 0)
        p = floor(p, ease(min(1, t / .15)))
        # The runes go out of the air, and lie on the grass about its head.
        W, at = p.world('head')
        now = p.world('halo')[1]
        p.T[r.i('halo')] += W.T @ V(0, k * (.17 - now[1]), 0)
        return p

    def joy(t):
        """A stot: up off all four hooves at once, straight as posts, for no reason but the day."""
        air = np.sin(np.pi * np.clip((t - .20) / .52, 0, 1))
        dip = np.sin(np.pi * np.clip(t / .22, 0, 1)) + .9 * np.sin(np.pi * np.clip((t - .70) / .30, 0, 1))
        s = b.rest()
        s.hips = V(0, (.34 * air - .075 * dip) * h, 0)
        b.nod(s, 'hips', x=-7 * np.sin(2 * np.pi * np.clip((t - .20) / .52, 0, 1)), y=6 * wave(t, 1) * air)
        b.nod(s, 'neck', x=-9 * air + 8 * dip)
        b.nod(s, 'head', x=-9 * air + 6 * dip, z=12 * wave(t, 1, .05))
        for k in range(4):
            s.feet[k] = V(0, .34 * h * air * (1.0 if k < 2 else .92), (.05 if k < 2 else -.10) * h * air)
            s.paws[k] = rot(34 * air)
        return show(s, 1.0, t, (16 + 14 * air, 16 + 14 * air), 26 * air, 10, .05 * dip)
    return [bake(r, 'idle', 5.0, idle, True), going('Walk', ex['walkMps'], 1.0, .62, .10 * h, 3, .9, step, 6, 1), going('Gallop', ex['runMps'], .56, .30, .20 * h, 4, .9, leap, 26, 1),
            bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', 1.1, death), bake(r, 'joy', 1.2, joy, True)]


def horns(gem, a, H):
    """A jackalope's: two beams that sweep out, then up, each grown of three shards, with three tines."""
    p1, p2, p3 = a + H * V(.46, .84, -.08), a + H * V(.98, 1.56, .04), a + H * V(.92, 2.50, .26)
    d = unit(p1 - a)
    grow(gem, 'horns', a - d * H * .20, p1 + d * H * .30, H * .200, 15, (0, .36), sym=True, w1=.80, sharp=1.6)
    grow(gem, 'horns', p1 - (p2 - p1) * .10, p2 + (p2 - p1) * .30, H * .165, 40, (.28, .66), sym=True, w1=.78, sharp=1.9)
    grow(gem, 'horns', p2 - (p3 - p2) * .08, p3, H * .135, 5, (.55, 1), sym=True)
    grow(gem, 'horns', p1 + V(0, -.01, 0), p1 + H * V(-.06, .90, .62), H * .110, 25, (.35, 1), sym=True)
    grow(gem, 'horns', p2 + V(0, -.012, 0), p2 + H * V(.80, .74, -.12), H * .100, 60, (.55, 1), sym=True)
    grow(gem, 'horns', a + H * V(.02, .0, .02), a + H * V(-.10, .60, .36), H * .092, 33, (.15, .8), sym=True)


def hops(b, L, floor):
    """A hare never walks: it goes in bounds, the hind feet landing where the fore feet were."""
    r, h, young = b.rig, b.h, L.who == 'runekit'
    big = 1.0 if young else .8

    def show(s, lids=0.0, ears=(0, 0), bend=(0, 0), tail=0.0, meta=(0, 0, 0, 0)):
        # The heel of a foot set down ahead would sink: a hare's foot lies flat from toe to hock.
        p = b.pose(s, [m + np.clip(f[2] / h * 48, 0, 26) for m, f in zip(meta, s.feet)])
        close(p, SHUT[L.who] * lids, 33)
        for side, e, k, x in (('_L', ears[0], bend[0], 1), ('_R', ears[1], bend[1], -1)):
            p.rot('ear' + side, -e, 0, -x * 6 * e / 30)
            p.rot('tip' + side, k * .5)
            p.rot('end' + side, k)
        p.rot('tail0', tail)
        return p
    flop = (0, 62 * L.flop)  # the kit's right ear has not learned to stand

    def idle(t):
        s = b.rest()
        up = keys(t, (.42, 0), (.50, 1, ease), (.74, 1), (.84, 0, ease))      # it hears something, and sits up to look
        s.hips = V(.004 * wave(t, 1), .006 * h * wave(t, 3) + .05 * h * up, -.02 * h * up)
        b.nod(s, 'hips', x=-5 * up)
        b.nod(s, 'chest', x=-1.5 * wave(t, 3, .1) - 6 * up)
        b.nod(s, 'head', x=2 * wave(t, 3, .3) + 9 * up, y=16 * keys(t, (.05, 0), (.13, -1, ease), (.30, -1), (.42, .3, ease), (.52, 1), (.72, 1), (.88, 0, ease)), z=9 * keys(t, (.10, 0), (.18, 1, ease), (.30, 1), (.40, 0), (.56, -1.2, ease), (.72, -1.2), (.84, 0, ease)))
        tw = keys(t, (.20, 0), (.225, 1), (.26, 0), (.28, .8), (.32, 0))
        sniff = 1.2 * wave(t, 24) * keys(t, (.52, 0), (.56, 1), (.70, 1), (.74, 0))
        b.nod(s, 'head', x=sniff)
        return show(s, shut(t, .08, .46, .49, .90, wide=.022), (4 + 20 * tw - 8 * up, 6 - 8 * up), (0, flop[1] * (1 - .55 * up)), 8 * wave(t, 3))

    def hop(high, pitch):
        """What the trunk does through a bound: down on the fore feet, rolling over them, off the hind."""
        def f(s, t):
            fly = np.sin(np.pi * np.clip((t - .56) / .50, 0, 1)) + np.sin(np.pi * np.clip((t + 1 - .56) / .50, 0, 1))
            s.hips = s.hips + V(0, high * fly - .05 * h * np.sin(np.pi * np.clip((t - .30) / .28, 0, 1)), 0)
            b.nod(s, 'hips', x=pitch * wave(t, 1, .08))
            b.nod(s, 'chest', x=-.6 * pitch * wave(t, 1, .16))
            b.nod(s, 'head', x=-.55 * pitch * wave(t, 1, .02) - 2)
        return f

    def bound(mps, secs, duty, high, pitch, lift, ears):
        go = hop(high, pitch)
        land = (.02, .10, .38, .42)
        g = b.gait('Gallop', mps, secs, duty, lift, 0.0, land, (.05 * h, .10 * h), None)

        def fn(t):
            s = b.take('Gallop', 0, 0.0, 0.0)
            hold = {}

            def grab(st):
                hold['s'] = st
                return None
            keep, b.pose = b.pose, grab
            try:
                g(t)
            finally:
                b.pose = keep
            s = hold['s']
            go(s, t)
            return show(s, shut(t, .5, wide=.03) if mps > 2 else 0, (ears + 9 * wave(t, 1, .3), ears + 9 * wave(t, 1, .24)), (6 * wave(t, 1, .1), flop[1] * .8 + 14 * wave(t, 1, .1)), 24 * wave(t, 1, .2), (0, 0, 8, 8))
        return fn
    walk = bound(*L.walk, .50, L.hop * .75, 9 * big, .16 * h + .02, 10)
    run = bound(*L.run, .28, L.hop * (1.0 if young else 1.1), 17 * big, .30 * h, 34)

    low = b.rest()
    low.hips = V(0, -.16 * h, -.18 * h)
    b.nod(low, 'hips', x=8)
    b.nod(low, 'chest', x=12)
    b.nod(low, 'head', x=22)

    def windup(t):
        k = ease_out(t)
        s = b.blend(b.rest(), low, k)
        b.nod(s, 'hips', y=7 * np.sin(34 * t) * k * (1 - .3 * t))     # it wiggles before it goes
        return show(s, .25 * k, (46 * k, 46 * k), (0, flop[1]), 18 * k)

    def strike(t):
        """Off both hind feet, crystals first, home in a tenth of a second; it lands, and hops back."""
        out = keys(t, (0, 0), (.17, 1, ease_out), (.40, .94), (.78, .12, ease), (1, 0, ease))
        s = b.blend(low, b.rest(), keys(t, (0, 0), (.17, .3), (.5, 1), (1, 1)))
        air = np.sin(np.pi * np.clip(t / .42, 0, 1)) + .55 * np.sin(np.pi * np.clip((t - .46) / .36, 0, 1))
        s.hips = s.hips + V(0, .30 * h * air, (1.05 if young else .80) * h * out)
        b.nod(s, 'hips', x=-20 * keys(t, (0, 0), (.10, 1), (.22, -.8), (.45, -.2), (1, 0)))
        b.nod(s, 'head', x=keys(t, (0, 0), (.08, 6), (.17, 34, ease_in), (.26, -14, ease_out), (.5, 4), (1, 0)), z=9 * keys(t, (.17, 0), (.26, 1), (.36, -.7), (.48, 0)))
        for k in range(4):
            back_ = -.20 * h if k > 1 else .16 * h
            s.feet[k] = V(0, (.42 if k < 2 else .22) * h * min(1.0, air), (1.05 if young else .80) * h * out + back_ * min(1.0, air))
            s.paws[k] = rot(26 * min(1.0, air))
        return show(s, keys(t, (0, .25), (.12, 1), (.30, .7), (.45, 0)), (46 - 40 * ease(t), 46 - 40 * ease(t)), (0, flop[1]), 20 * (1 - t))

    def hit(t):
        e = keys(t, (0, 0), (.18, 1, ease_out), (.45, .5), (1, 0, ease))
        s = b.rest()
        s.hips = V(-.05 * h * e, .10 * h * np.sin(np.pi * min(1, t * 1.6)), -.24 * h * e)
        b.nod(s, 'hips', x=-9 * e, z=8 * e)
        b.nod(s, 'head', x=-14 * e, y=20 * e, z=14 * e)
        for k in range(2):
            s.feet[k] = V(0, .16 * h * e, -.06 * h * e)
        return show(s, keys(t, (0, 0), (.12, 1), (.6, 1), (.8, 0)), (46 * e, 30 * e), (0, flop[1]), 0)

    def death(t):
        """A last small hop, over on its side, ears after it."""
        k = keys(t, (.16, 0), (.60, 1, ease_in), (1, 1))
        s = b.rest()
        s.hips = V(0, .16 * h * np.sin(np.pi * min(1, t / .30)) * (t < .30), 0)
        b.nod(s, 'head', x=-10 * np.sin(np.pi * min(1, t / .4)), z=14 * k)
        p = show(s, keys(t, (.35, 0), (.55, 1), (1, 1)), (20 * k, 34 * k), (0, flop[1]), 0)
        p.move('root', x=-(.26 if young else .50) * k).rot('root', z=-(86 - 6 * np.sin(np.pi * np.clip((t - .60) / .22, 0, 1))) * k)
        for a, x in (('thigh', 16), ('arm', -14)):
            p.rot(a + '_L', x=x * k, z=-10 * k).rot(a + '_R', x=.4 * x * k)
        return floor(p, ease(min(1, t / .2)))

    def joy(t):
        """Two leaps for joy, a twist in the air one way, then the other, eyes shut tight."""
        u, way = (t * 2) % 1.0, 1 if t < .5 else -1
        air = np.sin(np.pi * np.clip((u - .18) / .64, 0, 1))
        dip = np.sin(np.pi * np.clip(u / .20, 0, 1)) + np.sin(np.pi * np.clip((u - .80) / .20, 0, 1))
        s = b.rest()
        s.hips = V(0, (.62 if young else .40) * h * air - .11 * h * dip, 0)
        b.nod(s, 'hips', y=24 * way * air, z=-9 * way * air, x=-6 * air)
        b.nod(s, 'chest', y=-13 * way * air)
        b.nod(s, 'head', x=-12 * air + 5 * dip, y=-14 * way * air, z=17 * way * air)
        for k in range(4):
            kick = 1 if k > 1 else -.6
            s.feet[k] = V((.05 if k > 1 else .03) * (1 if k % 2 == 0 else -1) * air, (.62 if young else .40) * h * air * (1.05 if k < 2 else .72), -.16 * h * kick * air)
            s.paws[k] = rot(30 * air)
        return show(s, 1.0, (18 * air + 8, 18 * air + 8), (-14 * air, flop[1] * (1 - .8 * air)), 30 * air)

    def sleep(t):
        """A loaf: down on all four with its feet under it, chin in, ears along its back."""
        a, s = wave(t, 1), b.rest()
        if young:
            s.hips = V(0, -.27 * h + .006 * h * a, -.03 * h)
        else:
            s.hips = V(0, -.36 * h + .005 * h * a, -.02)
            s.feet[:] = [V(0, 0, .13), V(0, 0, .11), V(.01, 0, -.01), V(-.01, 0, -.01)]
        b.nod(s, 'hips', x=-3 if young else 20)
        b.nod(s, 'chest', x=(9 if young else 12) + 1.2 * a)
        b.nod(s, 'head', x=(14 if young else 6) - 1.5 * a)
        return show(s, 1.0, (56, 60), (-10, flop[1] * .5), 8)

    def graze(t):
        """Nose down, and it nibbles; then up on its haunches a moment to see who is about."""
        up = keys(t, (.60, 0), (.68, 1, ease), (.88, 1), (.97, 0, ease))
        s, low_ = b.rest(), 1 - up
        s.hips = V(0, -(.07 if young else .24) * h * low_, .03 * h * low_)
        b.nod(s, 'hips', x=(6 if young else 16) * low_ - 4 * up)
        b.nod(s, 'chest', x=(20 if young else 34) * low_ - 3 * up)
        b.nod(s, 'head', x=(30 + 2.5 * wave(t, 16)) * low_ + (4 + 1.6 * wave(t, 20)) * up, y=11 * wave(t, 1) * low_ + 14 * up)
        return show(s, shut(t, .22, .74, wide=.02), (20 - 14 * up, 24 - 16 * up), (0, flop[1]), 6 * wave(t, 3))

    return [bake(r, 'idle', 4.6, idle, True), bake(r, 'walk', L.walk[1], walk, True), bake(r, 'run', L.run[1], run, True), bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.0, death), bake(r, 'joy', 1.2, joy, True),
            bake(r, 'sleep', 3.8, sleep, True), bake(r, 'graze', 5.4, graze, True)]
