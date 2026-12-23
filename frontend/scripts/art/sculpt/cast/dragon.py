"""The Shadow Dragon: four strong legs, a long neck under a crown of horns, wings of skin over long fingers, and a fire inside
that shows between the plates of its throat and chest. It faces +Z; the game's origin is 0.8 m over its feet, as the fight has
always had it (render/BossEntity.jsx). What glows is a mesh of its own (`APART`), which the fight brightens to tell a blow.

The clips are of two kinds. Loops: idle, walk (at DRAGON_WALK_MPS), glide, flap, hover. Held poses, which the game scrubs from the
fight's own timers and lays over a loop on the bones they move: windup_bite, bite, windup_breath, breath, roar, hit, stagger,
death. So those turn joints from rest, and leave alone what they do not mean to hold."""
import numpy as np

from _beast import Beast, State
from build import Character
from merchant import Made
from rig import Pose, bake, ease, ease_in, ease_out, keys, wave
from sdf import Shell, V, ball, box, cone, curve, ell, plane, rot, srgb

# Every colour of it, here.
SCALE, BACK, DEEP, BELLY, BELLY2 = '#5B45C8', '#33239A', '#241A6B', '#F0B65A', '#D98A3C'
SAIL, SAIL_EDGE, SPAR = '#C02BB0', '#FF7A6B', '#4A34B0'
HORN, HORN_TIP, CLAW, SPIKE = '#EADFC8', '#7A5A8C', '#1E1830', '#8E4FE0'
SOCKET, MAW, TONGUE, TOOTH = '#120C22', '#5E1730', '#C2415E', '#FBF4E0'
EYE, EMBER, FIRE = '#E9B8FF', '#FF7A2A', '#FFD27A'

APART = True
FINE = {'*': 2.3, 'head': 1.25, 'jaw': 1.25, 'horns': 1.6, 'teeth': .8, 'sail': 2.6, 'claws': 1.0}


def painted(**colours):
    """The same dragon in other colours: names from the lists above. Returns what each is made of."""
    globals().update(colours)
    return {SCALE: 'scales', BACK: 'scales', DEEP: 'scales', BELLY: 'chitin', BELLY2: 'chitin', SAIL: 'sail', SAIL_EDGE: 'sail', SPAR: 'scales', HORN: 'bone',
            HORN_TIP: 'bone', CLAW: 'smooth', SPIKE: 'chitin', SOCKET: 'leather', MAW: 'flesh', TONGUE: 'flesh', TOOTH: 'smooth', '*': 'scales'}


MATTER = painted()
WALK_MPS = 4.0

HIPS, SPINE, CHEST = (0, 2.00, -1.20), (0, 2.10, -.35), (0, 2.15, .60)
NECK = [(0, 2.55, 1.25), (0, 3.08, 1.74), (0, 3.62, 2.02)]
HEAD = (0, 4.05, 2.42)
TAIL = [(0, 1.95, -1.85), (0, 1.72, -2.65), (0, 1.42, -3.45), (0, 1.14, -4.25), (0, .92, -5.05), (0, .78, -5.85), (0, .72, -6.60)]
SH, EL, WR = V(.55, 2.78, .55), V(2.05, 3.25, -.10), V(3.65, 3.62, .80)
TIPS = [V(7.60, 3.35, .15), V(7.05, 2.95, -2.00), V(5.35, 2.65, -3.35)]
SPUR, FLANK = V(2.85, 2.35, -2.75), V(.62, 2.05, -1.95)
FINGERS = ('f1', 'f2', 'f3')
WING = ('wing', 'wfore', 'wspur', 'f1a', 'f1b', 'f2a', 'f2b', 'f3a', 'f3b')


def grain(p):
    """Scales lie back along the trunk and up the neck, and down the legs."""
    x, y, z = p.T
    d = np.tile([0.0, -.12, -1.0], (len(p), 1))
    leg = np.clip((1.5 - y) / .4, 0, 1) * (np.abs(x) > .45) * (z > -2.4)
    d = d * (1 - leg[:, None]) + leg[:, None] * [0, -1, -.05]
    neck = (np.clip((z - 1.0) / .3, 0, 1) * np.clip((3.75 - y) / .2, 0, 1) * np.clip((y - 2.2) / .3, 0, 1))[:, None]
    return d * (1 - neck) + neck * [0, -.80, -.62]


class Dragon(Beast):
    """A Beast with joints the borrowed wolf has not: they follow their parents until a move turns them."""

    def __init__(self):
        def more(r):
            r.joint('wing_L', 'chest', SH, sym=True).joint('wfore_L', 'wing_L', EL, sym=True).joint('wspur_L', 'wing_L', EL + V(.05, -.02, -.05), sym=True)
            for f, tip in zip(FINGERS, TIPS):
                r.joint(f'{f}a_L', 'wfore_L', WR, sym=True).joint(f'{f}b_L', f'{f}a_L', bow(WR, tip, .5), sym=True)
        super().__init__('wolf', HIPS, SPINE, CHEST, NECK[0], HEAD, (.74, 1.98, .72), (.98, 1.12, .42), (.92, .20, .80), (.72, 1.82, -1.20), (1.04, 1.12, -.72),
                         (.98, .66, -1.62), (.96, .16, -1.28), jaw=(0, 3.90, 2.62), tail=TAIL, extra=more)
        r = self.rig
        # The neck has three joints, not one: the two over the first are put in before the head.
        for i in (1, 2):
            at = r.names.index('head')
            r.names.insert(at, f'neck{i}'), r.pos.insert(at, V(NECK[i])), r.parent.insert(at, at - 1)
            r.parent[:] = [p + 1 if j > at and p >= at else p for j, p in enumerate(r.parent)]
            r.parent[at + 1] = at
        self.follow = [n for n in r.names if n not in self.trunk and n != 'jaw' and not n.startswith(('root', 'arm', 'fore', 'hand', 'thigh', 'shin', 'hock', 'foot'))]

    def filled(self, s):
        r = self.rig
        for i, n in enumerate(r.names):
            if n in self.follow:
                s.turns[n] = s.turns[r.names[r.parent[i]]]
        return s

    def take(self, *a, **k):
        return self.filled(super().take(*a, **k))

    def rest(self):
        return self.filled(super().rest())

    def aim(self, s, joint, tip, d, side):
        """Turn a wing joint so that what runs from it to `tip` points along d (left side's, mirrored for the right), with the chest."""
        d = V(d) * [side, 1, 1]
        a = (V(tip) - SH_OF[joint]) * [side, 1, 1]
        s.turns[joint + ('_L' if side > 0 else '_R')] = s.turns['chest'] @ align(a / np.linalg.norm(a), d / np.linalg.norm(d))


def bow(a, b, t):
    """A finger from a to b, bowed up a little."""
    return a + (b - a) * t + V(0, .26 * np.sin(np.pi * t), 0)


def align(a, b):
    c, v = float(a @ b), np.cross(a, b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / max(1 + c, 1e-3)


SH_OF = {'wing': SH, 'wfore': EL, 'wspur': EL, **{f'{f}a': WR for f in FINGERS}, **{f'{f}b': bow(WR, t, .5) for f, t in zip(FINGERS, TIPS)}}
ENDS = {'wing': EL, 'wfore': WR, 'wspur': SPUR, **{f'{f}a': bow(WR, t, .5) for f, t in zip(FINGERS, TIPS)}, **{f'{f}b': t for f, t in zip(FINGERS, TIPS)}}
SPREAD = {j: (ENDS[j] - SH_OF[j]) / np.linalg.norm(ENDS[j] - SH_OF[j]) for j in WING}
FOLD = {'wing': (.40, .55, -.95), 'wfore': (.10, .50, 1.0), 'wspur': (.25, -.75, -.80), 'f1a': (.16, .10, -1), 'f1b': (.05, -.25, -1), 'f2a': (.20, -.10, -1), 'f2b': (.02, -.45, -1),
        'f3a': (.26, -.34, -1), 'f3b': (.02, -.70, -1)}


def beat(arm, hand, sweep=0.0, close=0.0):
    """The wings held out, arm and hand raised by so many degrees, swept forward, the fingers closed toward the body."""
    out = {}
    for j in WING:
        a = arm if j in ('wing', 'wspur') else arm * .55 + hand * .45 if j == 'wfore' else hand
        if j.endswith('b'):
            a = a * 1.1 + (hand - arm) * .25
        out[j] = rot(0, -sweep - (close if j[0] == 'f' else 0), 0) @ rot(0, 0, a) @ SPREAD[j]
    return out


def mix(a, b, k):
    return {j: V(a[j]) * (1 - k) + V(b[j]) * k for j in WING}


class Sail(Made):
    """A wing's skin: panels hung between two ribs, sagging, scalloped at the free edge, thin, with two sides."""

    def panel(self, A, B, wa, wb, scallop, sag, nu=9, nv=7, x=1):
        s, t = np.meshgrid(np.linspace(0, 1, nv), np.linspace(0, 1, nu))
        s, t = s.ravel(), t.ravel()
        reach = 1 - scallop * np.sin(np.pi * s) ** .8
        P = np.array([A(q) for q in t * reach]) * (1 - s)[:, None] + np.array([B(q) for q in t * reach]) * s[:, None]
        P[:, 1] -= sag * np.sin(np.pi * s) * np.sqrt(t)
        G = P.reshape(nu, nv, 3)
        n = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1)).reshape(-1, 3)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        n[(n[:, 1] < 0)] *= -1
        q = np.arange(nu * nv).reshape(nu, nv)
        quad = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
        tri = np.vstack([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
        fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
        tri[fn[:, 1] < 0] = tri[fn[:, 1] < 0][:, ::-1]
        edge = np.clip((t - .45) / .55, 0, 1)[:, None] ** 1.4
        c = srgb(SAIL) * (1 - edge) + srgb(SAIL_EDGE) * edge
        def skin(_v, s=s, t=t * reach):
            out = {}
            for w, k in ((wa(t), 1 - s), (wb(t), s)):
                for b, a in w.items():
                    out[b] = out.get(b, 0) + a * k
            return out
        for up in (1, -1):
            base = sum(map(len, self.v))
            v, nn, tt, b = P + n * .012 * up, n * up, tri if up > 0 else tri[:, ::-1], skin
            if x < 0:
                v, nn, tt = v * [-1, 1, 1], nn * [-1, 1, 1], tt[:, ::-1]
                b = lambda _v, w=skin: {(k[:-2] + '_R' if k.endswith('_L') else k): a for k, a in w(_v).items()}  # noqa: E731
            self.v.append(v), self.n.append(nn), self.c.append(c), self.b.append(b)
            self.t.extend((tt + base).tolist())
        self.tree = None


def wings(sail):
    line = lambda a, b: (lambda q: a + (b - a) * q)  # noqa: E731
    rib = [lambda q, t=t: bow(WR, t, q) for t in TIPS]
    on = [lambda q, f=f: {f'{f}a_L': np.clip((.62 - q) / .24, 0, 1), f'{f}b_L': 1 - np.clip((.62 - q) / .24, 0, 1)} for f in FINGERS]
    spur = lambda q: EL + (SPUR - EL) * q + V(0, .12 * np.sin(np.pi * q), 0)  # noqa: E731
    root = line(SH + V(0, -.05, -.2), FLANK)
    body = lambda q: {'chest': np.clip(1 - q * 1.6, 0, 1), 'spine': np.clip(1 - np.abs(q - .55) * 2.2, 0, 1) + 1e-3, 'hips': np.clip(q * 1.6 - .8, 0, 1)}  # noqa: E731
    for x in (1, -1):
        sail.panel(rib[0], rib[1], on[0], on[1], .24, .16, x=x)
        sail.panel(rib[1], rib[2], on[1], on[2], .22, .20, x=x)
        sail.panel(rib[2], spur, on[2], lambda q: {'wspur_L': np.clip(q * 4, 0, 1), 'wfore_L': 1 - np.clip(q * 4, 0, 1)}, .20, .24, nv=10, x=x)
        sail.panel(spur, root, lambda q: {'wspur_L': np.clip(q * 4, 0, 1), 'wing_L': 1 - np.clip(q * 4, 0, 1)}, body, .16, .22, nv=10, x=x)
        # The skin before the arm, from the shoulder to the wrist.
        arm = lambda q: SH + (EL - SH) * min(1, q * 2) + (WR - EL) * max(0, q * 2 - 1)  # noqa: E731
        fore = lambda q: arm(q) * .45 + (SH + V(0, .05, .35) + (WR - SH) * q) * .55  # noqa: E731
        w = lambda q: {'wing_L': np.clip((.62 - q) / .24, 0, 1), 'wfore_L': 1 - np.clip((.62 - q) / .24, 0, 1)}  # noqa: E731
        sail.panel(arm, fore, w, w, 0, .02, nv=4, x=x)


def make(name='boss-dragon', scale=1.0, lift=-.8, burning=False):
    """`burning`: its crest is fire."""
    b = Dragon()
    r = b.rig
    A = r.at
    necks = [V(*CHEST) + V(0, .10, .25), *map(V, NECK), V(*HEAD)]
    thick = [.62, .50, .39, .33, .31]

    # --- The trunk: a deep keel of a chest, a drawn-in waist, haunches; the neck and the tail grow out of it.
    s = Shell('body', .040, 9000, soft=.16, edge=.05)
    k = .34
    s.add(ell((0, 2.06, .55), (.74, .86, .98)), SCALE, 'chest', k)
    s.add(cone((0, 2.05, .2), (0, 2.02, -.9), .66, .54, flat=((1, 0, 0), .92)), SCALE, 'spine', k)
    s.add(ell((0, 1.98, -1.28), (.60, .64, .80)), SCALE, 'hips', k)
    for i, n in enumerate(('chest', 'neck', 'neck1', 'neck2')):
        s.add(cone(necks[i], necks[i + 1], thick[i], thick[i + 1]), SCALE, n, .22)
    tail = [V(p) for p in TAIL] + [V(0, .74, -7.30)]
    tw = [.50, .39, .30, .225, .165, .115, .075, .035]
    for i in range(7):
        s.add(cone(tail[i], tail[i + 1], tw[i], tw[i + 1]), SCALE, f'tail{i}', .16)
    # Shoulders and haunches, legs, the root of each wing.
    s.add(ell((.60, 1.92, .66), (.34, .58, .46)), SCALE, 'arm_L', .24, sym=True)
    s.add(cone(A('arm_L') + V(.06, -.05, 0), A('fore_L'), .36, .22), SCALE, 'arm_L', .16, sym=True)
    s.add(cone(A('fore_L'), A('hand_L') + V(0, .06, -.04), .215, .155), SCALE, 'fore_L', .12, sym=True)
    s.add(cone(A('fore_L') + V(.02, .10, -.10), A('fore_L') + V(.10, .02, -.42), .10, .012), SPIKE, 'fore_L', .05, sym=True)
    s.add(ell((.60, 1.74, -1.14), (.36, .66, .58)), SCALE, 'thigh_L', .24, sym=True)
    s.add(cone(A('thigh_L') + V(.06, -.2, .10), A('shin_L'), .42, .26), SCALE, 'thigh_L', .16, sym=True)
    s.add(cone(A('shin_L'), A('hock_L'), .25, .155), SCALE, 'shin_L', .12, sym=True)
    s.add(cone(A('hock_L'), A('foot_L') + V(0, .04, -.04), .155, .140), SCALE, 'hock_L', .10, sym=True)
    s.add(cone(A('hock_L') + V(0, .02, -.06), A('hock_L') + V(.02, .10, -.36), .09, .012), SPIKE, 'hock_L', .05, sym=True)
    s.add(cone(SH + V(-.10, -.10, 0), SH + V(.35, .10, -.10), .30, .20), SCALE, {'chest': .5, 'wing_L': .5}, .20, sym=True)
    # Feet: a palm and four toes.
    for n, z in (('hand_L', .06), ('foot_L', .08)):
        c = A(n) * [1, 0, 1]
        s.add(ell(c + V(0, .15, z), (.23, .15, .27)), SCALE, n, .08, sym=True)
        for x, a, l in ((-.15, -16, .42), (0, 0, .50), (.15, 16, .42)):
            d = rot(0, a, 0) @ V(0, 0, 1)
            s.add(cone(c + V(x, .13, z + .08), c + V(x, .085, z + .08) + d * l, .105, .078), SCALE, n, .05, sym=True)
        s.add(cone(c + V(0, .12, z - .12), c + V(0, .08, z - .42), .09, .06), SCALE, n, .05, sym=True)
    s.keep(plane((0, .004, 0), (0, -1, 0)), .02)
    # Paint: a dark saddle, deeper toward the feet, the belly's gold under it all.
    s.paint(cone((0, 3.05, .7), (0, 2.75, -1.5), .62, .56), BACK, .40)
    for i in range(3):
        s.paint(cone(necks[i + 1] + V(0, .20, -.30), necks[i + 2] + V(0, .16, -.27), .30, .24), BACK, .22)
    for i in range(7):
        s.paint(cone(tail[i] + V(0, tw[i] * .9, 0), tail[i + 1] + V(0, tw[i + 1] * .9, 0), tw[i] * .8, tw[i + 1] * .9 + .02), BACK, .14)
    s.paint(ell((1.0, .15, .9), (.7, .55, .9)), DEEP, .5, sym=True)
    s.paint(ell((1.0, .15, -1.3), (.7, .60, .9)), DEEP, .5, sym=True)

    # --- The plates of throat, chest and belly, each over the next.
    belly = Shell('plates', .028, 4200, soft=.16, edge=.02)
    path = curve([(0, 3.86, 2.62), (0, 3.20, 2.36), (0, 2.42, 1.92), (0, 1.42, 1.62), (0, 1.26, .70), (0, 1.36, -.4), (0, 1.40, -1.3), (0, 1.50, -2.2), (0, 1.22, -3.2), (0, .92, -4.2)], (.1, .1), 40)
    from sdf import bezier  # noqa: F401
    pts = spline([(0, 3.80, 2.56), (0, 3.34, 2.36), (0, 2.80, 2.02), (0, 2.18, 1.74), (0, 1.62, 1.42), (0, 1.27, .80), (0, 1.24, .1), (0, 1.36, -.6), (0, 1.40, -1.3), (0, 1.46, -2.0), (0, 1.32, -2.75), (0, 1.12, -3.5), (0, .95, -4.25), (0, .80, -5.0)], 34)
    half = np.interp(np.linspace(0, 1, 34), [0, .12, .3, .42, .55, .68, .8, 1], [.20, .24, .36, .50, .48, .36, .24, .10])
    del path
    for i in range(34):
        d = pts[min(i + 1, 33)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        up = np.cross(d, [1, 0, 0])
        M = np.stack([V(1, 0, 0), up, d], 1)
        near = lambda n: np.linalg.norm(A(n) - pts[i])  # noqa: E731, B023
        bone = min(('neck2', 'neck1', 'neck', 'chest', 'spine', 'hips', 'tail0', 'tail1', 'tail2', 'tail3'), key=near)
        belly.add(ell(pts[i], (half[i], .13 + half[i] * .22, .19), M @ rot(-16)), BELLY if i % 2 else BELLY2, bone, .015)

    # --- The head, `at` in half-widths of the skull.
    H, C = .40, V(0, 4.20, 2.72)
    at = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731
    head = Shell('head', .017, 7500, soft=.03, edge=.018)
    head.add(ell(at(0, 0, 0), H * V(1.0, .92, 1.15)), SCALE, 'head', 0)
    head.add(cone(at(0, .02, .5), at(0, -.16, 2.9), H * .80, H * .46, flat=((0, 1, 0), .82)), SCALE, 'head', H * .5)
    head.add(ell(at(0, -.05, 3.05), H * V(.52, .38, .48)), SCALE, 'head', H * .3)                       # the nose
    head.add(cone(at(0, .52, .4), at(0, .22, 2.7), H * .26, H * .16), BACK, 'head', H * .3)             # its ridge
    head.add(ell(at(.30, .20, 3.02), H * V(.19, .15, .26)), SCALE, 'head', H * .12, sym=True)           # nostrils
    head.cut(ell(at(.40, .24, 3.22), H * V(.10, .075, .16)), H * .06, SOCKET, sym=True)
    head.add(cone(at(.42, .56, 1.25), at(.86, .62, .05), H * .22, H * .17), BACK, 'head', H * .16, sym=True)    # brows
    head.add(cone(at(.72, -.10, .55), at(.96, -.18, -.35), H * .34, H * .30), SCALE, 'head', H * .3, sym=True)  # cheekbones
    head.cut(ell(at(.70, .30, .92), H * V(.26, .19, .34), rot(0, 18, -14)), H * .08, SOCKET, sym=True)
    head.cut(box(at(0, -1.04, 1.9), H * V(1.6, .52, 1.75), H * .06), H * .06, MAW)
    for i, z in enumerate((.9, 1.35, 1.8, 2.25)):
        head.add(cone(at(.18, .60 - .10 * i, z), at(.20, .86 - .13 * i, z - .22), H * .11, H * .015), SPIKE, 'head', H * .05, sym=True)
    head.paint(ell(at(0, .75, .2), H * V(.75, .55, 2.6)), BACK, H * .5)
    head.paint(ell(at(0, -.62, 1.9), H * V(.9, .22, 1.7)), BELLY, H * .22, .8)
    jaw = Shell('jaw', .016, 2600, soft=.03, edge=.018, ao=.8)
    jaw.add(cone(at(0, -.72, .10), at(0, -.80, 2.85), H * .56, H * .30, flat=((0, 1, 0), .62)), SCALE, 'jaw', 0)
    jaw.add(cone(at(.62, -.40, .0), at(.44, -.74, 1.2), H * .30, H * .20), SCALE, 'jaw', H * .25, sym=True)
    jaw.cut(plane(at(0, -.56, 0), (0, -1, -.02)), H * .05, MAW)
    jaw.cut(ell(at(0, -.55, 1.5), H * V(.34, .16, 1.30)), H * .06, MAW)
    jaw.add(curve([at(0, -.66, .2), at(0, -.52, 1.2), at(0, -.60, 2.2)], (H * .22, H * .20, H * .06), 6, flat=((0, 1, 0), .5)), TONGUE, 'jaw', H * .04)
    for z, l in ((2.3, .42), (1.5, .52), (.7, .46)):
        jaw.add(cone(at(.16, -.95, z), at(.20, -.95 - l, z - .42), H * .11, H * .015), SPIKE, 'jaw', H * .06, sym=True)
    jaw.paint(ell(at(0, -1.0, 1.4), H * V(.5, .30, 1.9)), BELLY, H * .2)
    teeth = Shell('teeth', .010, 2600, 'face', ao=.5)
    for i, z in enumerate(np.linspace(3.28, 1.0, 11)):
        x = np.interp(z, [1.0, 2.6, 3.0, 3.3], [.66, .50, .42, .16])
        l = (.30, .46, .30, .22, .26, .34, .24, .20, .22, .20, .16)[i]
        teeth.add(cone(at(x, -.50, z), at(x * .96, -.50 - l, z - .05), H * .075, H * .010), TOOTH, 'head', 0, sym=True)
    for i, z in enumerate(np.linspace(2.98, 1.0, 9)):
        x = np.interp(z, [1.0, 2.5, 3.0], [.52, .36, .14])
        l = (.30, .44, .28, .22, .24, .28, .20, .18, .16)[i]
        teeth.add(cone(at(x, -.60, z), at(x * 1.04, -.60 + l, z - .04), H * .068, H * .010), TOOTH, 'jaw', 0, sym=True)

    horns = Shell('horns', .022, 5200, soft=.04, edge=.03)
    horns.add(curve([at(.52, .55, -.35), at(.95, 1.25, -1.5), at(1.45, 1.35, -3.1), at(1.35, 2.15, -4.5)], (H * .34, H * .29, H * .19, H * .02), 12), HORN, 'head', 0, sym=True)
    horns.add(curve([at(.86, .10, -.55), at(1.45, .20, -1.4), at(1.90, .05, -2.3), at(1.95, .55, -3.0)], (H * .20, H * .16, H * .10, H * .015), 9), HORN, 'head', 0, sym=True)
    horns.add(curve([at(.92, -.30, -.35), at(1.40, -.45, -1.0), at(1.72, -.70, -1.7)], (H * .15, H * .10, H * .012), 7), HORN, 'head', 0, sym=True)
    horns.add(cone(at(0, .10, 3.10), at(0, .82, 2.86), H * .17, H * .015), HORN, 'head', 0)
    for c0, e in (((1.40, 1.75, -3.8), 1.0), ((1.93, .3, -2.65), .5), ((1.6, -.58, -1.4), .4), ((0, .7, 2.9), .3)):
        horns.paint(ell(at(*c0), H * V(e, e, e)), HORN_TIP, H * .8, sym=True)
    # The crest: blades down the neck, the back and the tail, tall over the shoulders.
    crest = Shell('crest', .022, 5200, 'glow' if burning else 'body', soft=.05, edge=.02)
    spine = spline([at(0, .70, -.5), necks[3] + V(0, .20, -.30), necks[2] + V(0, .20, -.46), necks[1] + V(0, .42, -.42), (0, 2.98, .45), (0, 2.74, -.5), (0, 2.66, -1.3), tail[0] + V(0, .52, 0), tail[1] + V(0, .40, 0), tail[2] + V(0, .31, 0),
                    tail[3] + V(0, .23, 0), tail[4] + V(0, .17, 0), tail[5] + V(0, .12, 0), tail[6] + V(0, .08, 0)], 30)
    tall = np.interp(np.linspace(0, 1, 30), [0, .10, .30, .42, .6, .8, 1], [.26, .34, .44, .58, .44, .30, .16])
    for i in range(29):
        d = spine[min(i + 1, 29)] - spine[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        up = np.cross(d, [1, 0, 0])
        up = up if up[1] > 0 or i < 4 else -up
        if up @ (spine[i] - V(0, 2.0, -.2 if i > 10 else 2.4)) < 0:
            up = -up
        bone = min((n for n in r.names if n.startswith(('neck', 'chest', 'spine', 'hips', 'tail', 'head'))), key=lambda n: np.linalg.norm(A(n) - spine[i]))
        l = tall[i]
        crest.add(cone(spine[i] - up * .08, spine[i] + up * l + d * l * .75, l * .36, .012, flat=((1, 0, 0), .34)), SPIKE, bone, 0)
    for a in (-1, 1):  # the tail's blade
        crest.add(cone(tail[6] + V(0, 0, .1), tail[7] + V(a * .42, .02, .05), .10, .012, flat=((0, 1, 0), .4)), SPIKE, 'tail6', .02)
        crest.add(cone(tail[6] + V(0, 0, -.2), tail[7] + V(a * .16, .02, -.55), .12, .012, flat=((0, 1, 0), .4)), SPIKE, 'tail6', .02)
    if burning:
        for i in range(29):
            crest.paint(ball(spine[i], tall[i] * .55), FIRE, tall[i] * .3)
    claws = Shell('claws', .014, 3200)
    for n, z in (('hand_L', .06), ('foot_L', .08)):
        c = A(n) * [1, 0, 1]
        for x, a, l in ((-.15, -16, .42), (0, 0, .50), (.15, 16, .42)):
            d = rot(0, a, 0) @ V(0, 0, 1)
            e = c + V(x, .10, z + .06) + d * l
            claws.add(curve([e, e + d * .16 + V(0, .05, 0), e + d * .30 + V(0, -.085, 0)], (.075, .055, .008), 5), CLAW, n, 0, sym=True)
        e = c + V(0, .09, z - .40)
        claws.add(curve([e, e + V(0, .03, -.10), e + V(0, -.07, -.20)], (.055, .042, .008), 5), CLAW, n, 0, sym=True)
    claws.add(curve([WR + V(-.02, .03, .05), WR + V(-.10, .16, .30), WR + V(-.16, .02, .52)], (.085, .065, .010), 6), CLAW, 'wfore_L', 0, sym=True)

    # --- The wings' bones.
    arms = Shell('arms', .026, 5200, soft=.07, edge=.03)
    arms.add(cone(SH + V(.05, 0, 0), EL, .21, .125), SCALE, 'wing_L', 0, sym=True)
    arms.add(ell(SH + (EL - SH) * .42 + V(0, .02, 0), (.44, .17, .19), rot(0, 20, 17)), SCALE, 'wing_L', .1, sym=True)
    arms.add(cone(EL, WR, .135, .100), SCALE, 'wfore_L', .06, sym=True)
    arms.add(ball(WR, .135), SPAR, 'wfore_L', .06, sym=True)
    arms.add(cone(EL, SPUR, .055, .012), SPAR, 'wspur_L', .03, sym=True)
    for f, tip in zip(FINGERS, TIPS):
        for i in range(6):
            q, p = bow(WR, tip, i / 6), bow(WR, tip, (i + 1) / 6)
            w = lambda u: .078 * (1 - u) + .014  # noqa: E731
            arms.add(cone(q, p, w(i / 6), w((i + 1) / 6)), SPAR, f'{f}a_L' if i < 3 else f'{f}b_L', .02, sym=True)
    sail = Sail('sail', ao=.3)
    wings(sail)

    # --- What glows: the eyes, the fire in the throat, and the light between the plates.
    glow = Shell('eyes', .010, 1400, 'glow', ao=0)
    glow.add(ell(at(.735, .285, .93), H * V(.17, .115, .25), rot(0, 18, -14)), EYE, 'head', 0, sym=True)
    glow.paint(ell(at(.80, .285, 1.00), H * V(.25, .125, .045), rot(0, 18, -14)), '#2A0838', H * .02, sym=True)
    fire = Shell('fire', .022, 1500, 'glow', ao=0)
    fire.add(ell(at(0, -.45, .55), H * V(.42, .20, .45)), EMBER, 'head', 0)
    fire.paint(ell(at(0, -.45, .65), H * V(.22, .12, .3)), FIRE, .05)
    for i in range(2, 17):
        g = (pts[i] + pts[i + 1]) / 2
        d = pts[i + 1] - pts[i]
        d /= np.linalg.norm(d)
        up = np.cross(d, [1, 0, 0])
        M = np.stack([V(1, 0, 0), up, d], 1)
        bone = min(('neck2', 'neck1', 'neck', 'chest', 'spine'), key=lambda n: np.linalg.norm(A(n) - g))
        h = (half[i] + half[i + 1]) / 2
        fire.add(ell(g, (h * .97, (.13 + h * .22) * .955, .050), M), EMBER, bone, 0)
        fire.paint(ell(g, (h * .5, .5, .06), M), FIRE, .10)
    sh = [s, belly, head, jaw, teeth, horns, crest, claws, arms, sail, glow, fire]
    return Character(name, r, sh, moves(b), scale=scale, lift=lift, size=1.0, extras={'walkMps': WALK_MPS * scale})


def spline(pts, n):
    """n points evenly along a smooth curve through pts."""
    from scipy.interpolate import CubicSpline
    P = np.array([V(p) for p in pts])
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    f = CubicSpline(u, P)
    fine = f(np.linspace(0, u[-1], 400))
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))]
    return np.stack([np.interp(np.linspace(0, d[-1], n), d, fine[:, i]) for i in range(3)], 1)


def moves(b):
    r = b.rig

    def fly(s, pose):
        for j in WING:
            for side in (1, -1):
                b.aim(s, j, ENDS[j], pose[j], side)
        return s

    def neck(s, x=0, y=0, z=0, head=0, hy=0, hz=0):
        """The neck bent evenly by x (down for positive), y (left), and the head by its own."""
        for n in ('neck', 'neck1', 'neck2'):
            b.nod(s, n, x / 3, y / 3, z / 3)
        return b.nod(s, 'head', head, hy, hz)

    def tail(s, x=0, y=0, t=0.0, curl=0.0):
        for i in range(7):
            b.nod(s, f'tail{i}', x=x if i == 0 else curl, y=y * np.sin(2 * np.pi * (t - .085 * i)))
        return s

    def show(s, jaw=0.0):
        p = b.pose(s)
        p.rot('jaw', jaw)
        return p

    def idle(t):
        s = b.rest()
        br = wave(t, 2)
        s.hips = V(.03 * wave(t, 1), .030 * br - .02, 0)
        b.nod(s, 'chest', x=-1.4 * br)
        neck(s, 5 + 2.5 * br, 15 * wave(t, 1, .1), 0, -3, 15 * wave(t, 1, .04), 4 * wave(t, 1, .3))
        tail(s, 0, 8, t)
        f = {j: V(v) for j, v in FOLD.items()}
        f['wing'] = f['wing'] + V(.05, .03, 0) * (1 + br)
        return show(fly(s, f), 4 + 3 * br)

    def tread(s, t):
        b.nod(s, 'hips', z=3 * wave(t, 1, .25), y=3 * wave(t, 1))
        b.nod(s, 'chest', y=-5 * wave(t, 1), z=-3 * wave(t, 1, .25))
        s.hips = s.hips + V(0, -.05 + .05 * wave(t, 2, .1), 0)
        neck(s, 12, 6 * wave(t, 1, .1), 0, -8 + 3 * wave(t, 2, .3))
        tail(s, 0, 9, t)
        fly(s, FOLD)

    walk = b.gait('Walk', WALK_MPS, 1.0, .62, .42, .35, None, (.10, 0), tread)

    def aloft(s, fold=1.0):
        """Legs drawn up: the fore under the chest, the hind trailing."""
        s.feet[0] = V(-.10, .80, -.55) * fold
        s.feet[1] = V(.10, .80, -.55) * fold
        s.feet[2] = V(-.10, .55, -1.15) * fold
        s.feet[3] = V(.10, .55, -1.15) * fold
        s.paws[0] = s.paws[1] = rot(55 * fold)
        s.paws[2] = s.paws[3] = rot(70 * fold)
        return s

    def glide(t):
        s = aloft(b.rest())
        k = wave(t, 1)
        s.hips = V(0, .06 * wave(t, 1, .25), 0)
        b.nod(s, 'hips', z=3 * k)
        neck(s, 38 + 2 * k, 5 * k, 0, -30, 6 * k)
        tail(s, 6, 6, t)
        return show(fly(s, beat(10 + 2.5 * wave(t, 1, .25), 13 + 5 * wave(t, 1, .15), 4)), 5)

    def flapping(t, up, down, beats=1):
        """(arm, hand) of a beat: a quick press down with the hand behind the arm, a slower lift with the wing half shut."""
        q = (t * beats) % 1.0
        arm = keys(q, (0, up), (.42, -down, ease), (1, up, ease))
        hand = keys((q - .10) % 1.0, (0, up * 1.05), (.42, -down * 1.15, ease), (1, up * 1.05, ease))
        close = 26 * np.sin(np.pi * np.clip((q - .42) / .58, 0, 1))
        return arm, hand, close

    def flap(t):
        s = aloft(b.rest())
        arm, hand, close = flapping(t, 44, 34)
        s.hips = V(0, -.16 * np.cos(2 * np.pi * (t - .45)), 0)
        b.nod(s, 'chest', x=-3 * wave(t, 1, .1))
        neck(s, 34 + 4 * wave(t, 1, .1), 0, 0, -27 - 3 * wave(t, 1, .1))
        tail(s, 4 + 4 * wave(t, 1, .4), 3, t)
        return show(fly(s, beat(arm, hand, 6 - close * .15, close)), 6)

    def hover(t):
        s = b.rest()
        arm, hand, close = flapping(t, 52, 30)
        s.hips = V(0, -.20 * np.cos(2 * np.pi * (t - .45)), 0)
        b.nod(s, 'hips', x=-34)
        for i in range(4):
            s.feet[i] = V(-.05 if i % 2 == 0 else .05, (.95 if i < 2 else .10), (-.35 if i < 2 else -.55)) + V(0, .05 * wave(t, 1, .1 * i), 0)
            s.paws[i] = rot(48)
        neck(s, 40 + 3 * wave(t, 1, .1), 0, 0, 2)
        tail(s, -16, 5, t, -3)
        return show(fly(s, beat(arm, hand, 24, close)), 10)

    # --- Held poses, on the joints they mean alone.
    def held(necks=0, head=0, jaw=0, y=0, hy=0, chest=0, wing=None, hz=0):
        p = Pose(r)
        if chest:
            p.rot('chest', chest)
        for n in ('neck', 'neck1', 'neck2'):
            p.rot(n, necks / 3, y / 3)
        p.rot('head', head, hy, hz)
        p.rot('jaw', jaw)
        if wing is not None:
            s = b.rest()
            fly(s, wing)
            world = {}
            for i, n in enumerate(r.names):
                if n[:-2] in WING:
                    par = r.names[r.parent[i]]
                    p.R[i] = world.get(par, np.eye(3)).T @ s.turns[n]
                    world[n] = s.turns[n]
        return p

    def windup_bite(t):
        k = ease_out(t, 1.8)
        return held(-34 * k, 16 * k, 30 * k, y=10 * k, hy=-8 * k)

    def bite(t):
        n = keys(t, (0, -34), (.30, 78, ease_in), (.55, 70), (1, 40))
        h = keys(t, (0, 16), (.30, -34, ease_in), (.55, -30), (1, -20))
        return held(n, h, keys(t, (0, 34), (.20, 46), (.34, 0, ease_in), (1, 5)), y=keys(t, (0, 10), (.3, -4), (1, 0)), hy=keys(t, (0, -8), (.4, 10), (.6, -10), (1, 0)))

    def windup_breath(t):
        k = ease_out(t, 1.6)
        return held(-46 * k, 26 * k, 14 * k + 3 * k * np.sin(40 * t), chest=-9 * k)

    def breath(t):
        k = keys(t, (0, 0), (.25, 1, ease_in), (1, 1))
        return held(-46 + 100 * k, 26 - 52 * k, 14 + 38 * k, chest=-9 + 11 * k, y=9 * np.sin(2 * np.pi * t) * k, hy=6 * np.sin(2 * np.pi * t) * k)

    high = beat(38, 52, 12)

    def roar(t):
        k = keys(t, (0, 0), (8 / 18, 1, ease), (1, .92))
        shake = np.sin(2 * np.pi * 5 * t) * np.clip((t - 8 / 18) * 5, 0, 1)
        return held(-30 * k, -14 * k, 58 * k, y=5 * shake, hy=5 * shake, hz=4 * shake, chest=-8 * k, wing=mix(SPREAD, high, k))

    def hit(t):
        e = np.sin(np.pi * min(1, t ** .6))
        return held(-22 * e, -18 * e, 22 * e, y=16 * e, hy=14 * e, chest=-4 * e, hz=10 * e)

    low = {'wing': (.90, -.10, -.55), 'wfore': (.90, -.55, .35), 'wspur': (.55, -.50, -.90), 'f1a': (.95, -.25, -.45), 'f1b': (.80, -.16, -.75), 'f2a': (.75, -.25, -.80), 'f2b': (.55, -.12, -.95), 'f3a': (.45, -.25, -.95), 'f3b': (.25, -.10, -1)}

    def stagger(t):
        s = b.rest()
        k = wave(t, 1)
        s.hips = V(.10 * k, -.62 + .04 * wave(t, 2), 0)
        b.nod(s, 'hips', z=5 * k)
        neck(s, 74 + 4 * wave(t, 2), 14 * k, 0, -30, 12 * k, 14 * k)
        tail(s, -4, 5, t)
        return show(fly(s, low), 16 + 5 * wave(t, 2))

    def death(t):
        up = keys(t, (0, 0), (.24, 1, ease_out), (.40, .7), (.66, 0, ease_in))
        dn = keys(t, (.30, 0), (.70, 1, ease_in), (1, 1))
        s = b.rest()
        s.hips = V(.25 * dn, .16 * up - 1.18 * dn + .05 * np.sin(np.pi * np.clip((t - .70) / .2, 0, 1)), 0)
        b.nod(s, 'hips', x=-14 * up, z=-17 * dn)
        neck(s, -44 * up + 96 * dn, -34 * dn, 0, 14 * up - 40 * dn, -20 * dn, -32 * dn)
        for i in range(4):
            side = 1 if i % 2 == 0 else -1
            s.feet[i] = V(side * .42 * dn, .02 * dn, (.55 if i < 2 else -.35) * dn)
        tail(s, 3 * dn, 16 * dn, .2)
        return show(fly(s, mix(mix(SPREAD, high, up), low, dn)), 50 * up + 20 * dn)

    return [bake(r, 'idle', 4.0, idle, loop=True), bake(r, 'walk', 1.0, walk, loop=True), bake(r, 'glide', 2.0, glide, loop=True), bake(r, 'flap', 1.0, flap, loop=True),
            bake(r, 'hover', 20 / 24, hover, loop=True), bake(r, 'windup_bite', 12 / 24, windup_bite), bake(r, 'bite', 8 / 24, bite), bake(r, 'windup_breath', 18 / 24, windup_breath),
            bake(r, 'breath', 12 / 24, breath), bake(r, 'roar', 18 / 24, roar), bake(r, 'hit', 6 / 24, hit), bake(r, 'stagger', 1.0, stagger), bake(r, 'death', 36 / 24, death)]


__all__ = ['make', 'State']
