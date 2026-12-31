"""The Shadow Dragon: a lean beast of prey in plate, a long neck under a crown of horns, torn wings over long fingers, and a fire inside
that shows between the plates of its throat and chest and in the cracks of its hide. It faces +Z; the game's origin is 0.8 m over its feet, as the fight has
always had it (dragon/Body.tsx). What glows is a mesh of its own (`APART`), which the fight brightens to tell a blow.

The clips are of two kinds. Loops: idle, walk (at DRAGON_WALK_MPS), glide, flap, hover. Held poses, which the game scrubs from the
fight's own timers and lays over a loop on the bones they move: windup_bite, bite, windup_breath, breath, roar, hit, stagger,
death. So those turn joints from rest, and leave alone what they do not mean to hold."""
import numpy as np

from _beast import Beast
from build import Character
from _made import Made
from _scutes import Scutes
from rig import Pose, bake, ease, ease_in, ease_out, keys, wave
from sdf import Shell, V, ball, box, cone, curve, ell, noise, plane, rot, shift, srgb

# Every colour of it, here.
SCALE, BACK, DEEP, BELLY, BELLY2 = '#4B3F78', '#2B2350', '#1D1838', '#A77C62', '#8A6150'
PLATE, PLATE_TIP = '#382C74', '#8068DC'
SAIL, SAIL_EDGE, SPAR = '#6E1F63', '#FF6A4A', '#3A3064'
HORN, HORN_ROOT, HORN_TIP, CLAW, SPIKE, SPIKE_TIP = '#CBB591', '#4A3B4E', '#F3E6C8', '#1E1830', '#5A3FA0', '#D9C2FF'
SOCKET, MAW, TONGUE, TOOTH = '#120C22', '#5E1730', '#C2415E', '#F2E6C6'
EYE, EMBER, FIRE = '#FFB45A', '#FF7A2A', '#FFD27A'
CRACK = ((.30, .035, .010), (.95, .22, .030), (1.0, .62, .20))

APART = True
FINE = {'*': 2.3, 'head': 1.25, 'jaw': 1.25, 'horns': 1.6, 'teeth': .8, 'sail': 2.6, 'claws': 1.0, 'mail': 1.3}
GLOW_FINE = 2


def painted(**colours):
    """The same dragon in other colours: names from the lists above. Returns what each is made of."""
    globals().update(colours)
    return {PLATE: 'chitin', PLATE_TIP: 'chitin', HORN_ROOT: 'bone', SPIKE_TIP: 'chitin', SCALE: 'scales', BACK: 'scales', DEEP: 'scales', BELLY: 'chitin', BELLY2: 'chitin', SAIL: 'sail', SAIL_EDGE: 'sail', SPAR: 'scales', HORN: 'bone',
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

    def panel(self, A, B, wa, wb, scallop, sag, nu=8, nv=13, x=1):
        s, t = np.meshgrid(np.linspace(0, 1, nv), np.linspace(0, 1, nu))
        s, t = s.ravel(), t.ravel()
        rag = np.abs(noise(np.stack([s * 7 + 13.1 * scallop, 0 * s, 0 * s + sag * 9], 1), 1.0, 4)) + .6 * np.abs(noise(np.stack([s * 17, 0 * s + scallop, 0 * s], 1), 1.0, 9))
        reach = 1 - scallop * np.sin(np.pi * s) ** .8 - .22 * rag * np.sin(np.pi * s) ** .35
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
        sail.panel(rib[2], spur, on[2], lambda q: {'wspur_L': np.clip(q * 4, 0, 1), 'wfore_L': 1 - np.clip(q * 4, 0, 1)}, .20, .24, nv=15, x=x)
        sail.panel(spur, root, lambda q: {'wspur_L': np.clip(q * 4, 0, 1), 'wing_L': 1 - np.clip(q * 4, 0, 1)}, body, .16, .22, nv=15, x=x)
        # The skin before the arm, from the shoulder to the wrist.
        arm = lambda q: SH + (EL - SH) * min(1, q * 2) + (WR - EL) * max(0, q * 2 - 1)  # noqa: E731
        fore = lambda q: arm(q) * .45 + (SH + V(0, .05, .35) + (WR - SH) * q) * .55  # noqa: E731
        w = lambda q: {'wing_L': np.clip((.62 - q) / .24, 0, 1), 'wfore_L': 1 - np.clip((.62 - q) / .24, 0, 1)}  # noqa: E731
        sail.panel(arm, fore, w, w, 0, .02, nv=4, x=x)


def heat(p):
    """How near the fire lies under the hide, 0 to 1: the breast, the throat's sides, the flanks behind the arm."""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    h = 1.1 * np.exp(-(((y - 1.75) / .75) ** 2 + ((z - .95) / .85) ** 2)) + .75 * np.exp(-(((y - 1.65) / .45) ** 2 + ((z + .1) / .95) ** 2))
    h = np.maximum(h, .85 * np.exp(-(((y - 3.1) / .9) ** 2 + ((z - 1.95) / .50) ** 2)))
    return np.clip(h + .28 * noise(p, .42, 5) - .10, 0, 1) * np.clip(1.4 - x / 1.1, 0, 1)


def burn(p):
    """The fire in the cracks between its scales."""
    from matter import cells, smooth
    q = p + .05 * np.stack([noise(p, .22, s) for s in (21, 22, 23)], 1)
    h = heat(p)
    k = np.maximum(1 - smooth(0, .030 + .055 * h, cells(q * [1, .8, 1], .30, 3)[1]), .75 * (1 - smooth(0, .055, cells(q, .13, 8)[1])) * smooth(.45, 1, h))
    t = np.clip(k * h * 1.25 - .08, 0, 1)
    return np.stack([np.interp(t, (0, .30, .65, 1), (0, *[c[i] for c in CRACK])) for i in range(3)], 1)


def make(name='boss-dragon', scale=1.0, lift=-.8, burning=False):
    """`burning`: its crest is fire."""
    b = Dragon()
    r = b.rig
    A = r.at
    necks = [V(*CHEST) + V(0, .10, .25), *map(V, NECK), V(*HEAD)]
    thick = [.62, .47, .35, .30, .31]

    # --- The trunk: a deep keel of a chest over a waist drawn in like a hound's, haunches; the neck and the tail grow out of it.
    s = Shell('body', .036, 12500, soft=.16, edge=.05)
    k = .26
    s.add(ell((0, 2.12, .55), (.66, .80, .96)), SCALE, 'chest', k)
    s.add(ell((0, 1.62, .72), (.36, .46, .78)), SCALE, 'chest', k)                                              # the keel
    s.add(ell((.33, 1.74, .98), (.32, .50, .40), rot(-14, 10, 8)), SCALE, 'chest', .12, sym=True)               # breast muscle
    s.add(ell((0, 2.72, .18), (.30, .30, .66)), SCALE, 'chest', .24)                                            # withers
    s.add(cone((0, 2.12, .2), (0, 2.16, -.95), .62, .41, flat=((1, 0, 0), .90)), SCALE, 'spine', k)
    for i in range(5):                                                                                          # ribs
        z = .18 - .20 * i
        s.add(curve([(.30, 2.62, z + .10), (.60 - .03 * i, 2.22, z), (.52 - .04 * i, 1.72, z - .10)], (.045, .062, .035), 6), SCALE, 'spine', .07, sym=True)
    s.add(ell((0, 2.02, -1.28), (.50, .56, .74)), SCALE, 'hips', k)
    for i, n in enumerate(('chest', 'neck', 'neck1', 'neck2')):
        s.add(cone(necks[i], necks[i + 1], thick[i], thick[i + 1]), SCALE, n, .20)
    for i, n in enumerate(('neck', 'neck1', 'neck2')):                                                          # the two cords of the neck
        s.add(cone(necks[i + 1] + V(.26 - .05 * i, .04, .04), necks[i + 2] + V(.20 - .03 * i, .02, .02), .17 - .025 * i, .145 - .025 * i), SCALE, n, .07, sym=True)
    tail = [V(p) for p in TAIL] + [V(0, .74, -7.30)]
    tw = [.47, .37, .29, .22, .165, .12, .08, .04]
    for i in range(7):
        s.add(cone(tail[i], tail[i + 1], tw[i], tw[i + 1]), SCALE, f'tail{i}', .14)
    # Shoulders and haunches, legs, the root of each wing.
    a_, f_, h_ = A('arm_L'), A('fore_L'), A('hand_L')
    s.add(ell((.62, 2.02, .60), (.27, .56, .40), rot(-10, 0, 6)), SCALE, 'arm_L', .16, sym=True)
    s.add(cone(a_ + V(.06, -.05, 0), f_, .31, .185), SCALE, 'arm_L', .12, sym=True)
    s.add(ell((a_ + f_) / 2 + V(.05, .10, -.16), (.19, .38, .20), rot(18, 0, -10)), SCALE, 'arm_L', .10, sym=True)
    s.add(cone(f_, h_ + V(0, .06, -.04), .17, .115), SCALE, 'fore_L', .10, sym=True)
    s.add(ell(f_ * .72 + h_ * .28 + V(.03, 0, .04), (.17, .30, .19), rot(-22, 0, 0)), SCALE, 'fore_L', .10, sym=True)
    s.add(cone(f_ + V(.02, .06, -.10), f_ + V(.12, .20, -.56), .11, .012), SPIKE, 'fore_L', .05, sym=True)
    t_, n_, o_ = A('thigh_L'), A('shin_L'), A('hock_L')
    s.add(ell((.58, 1.76, -1.10), (.30, .66, .56), rot(8, 0, 4)), SCALE, 'thigh_L', .20, sym=True)
    s.add(cone(t_ + V(.06, -.2, .10), n_, .36, .20), SCALE, 'thigh_L', .12, sym=True)
    s.add(ell(n_ + V(0, .22, .10), (.20, .30, .17), rot(20, 0, 0)), SCALE, 'thigh_L', .08, sym=True)
    s.add(cone(n_, o_, .20, .115), SCALE, 'shin_L', .10, sym=True)
    s.add(ell(n_ * .66 + o_ * .34 + V(0, .02, -.09), (.15, .28, .17), rot(52, 0, 0)), SCALE, 'shin_L', .10, sym=True)
    s.add(cone(o_, A('foot_L') + V(0, .04, -.04), .125, .12), SCALE, 'hock_L', .08, sym=True)
    s.add(cone(o_ + V(0, .02, -.04), o_ + V(.03, .22, -.46), .09, .012), SPIKE, 'hock_L', .05, sym=True)
    s.add(cone(SH + V(-.10, -.10, 0), SH + V(.35, .10, -.10), .28, .19), SCALE, {'chest': .5, 'wing_L': .5}, .20, sym=True)
    # Feet: a palm and four toes, knuckled.
    toes = ((-.16, -20, .46), (0, 0, .56), (.16, 20, .46))
    for n, z in (('hand_L', .06), ('foot_L', .08)):
        c = A(n) * [1, 0, 1]
        s.add(ell(c + V(0, .16, z), (.20, .14, .25)), SCALE, n, .07, sym=True)
        for x, a, l in toes:
            d = rot(0, a, 0) @ V(0, 0, 1)
            q0 = c + V(x, .15, z + .08)
            s.add(curve([q0, q0 + d * l * .55 + V(0, .055, 0), q0 + d * l + V(0, -.065, 0)], (.095, .082, .062), 5), SCALE, n, .04, sym=True)
            s.add(ball(q0 + d * l * .52 + V(0, .035, 0), .096), SCALE, n, .03, sym=True)
        s.add(cone(c + V(0, .12, z - .12), c + V(0, .08, z - .42), .08, .055), SCALE, n, .05, sym=True)
    s.keep(plane((0, .004, 0), (0, -1, 0)), .02)
    # Paint: a dark saddle, darker still toward the feet.
    s.paint(cone((0, 3.05, .7), (0, 2.75, -1.5), .62, .56), BACK, .40)
    for i in range(3):
        s.paint(cone(necks[i + 1] + V(0, .20, -.30), necks[i + 2] + V(0, .16, -.27), .30, .24), BACK, .22)
    for i in range(7):
        s.paint(cone(tail[i] + V(0, tw[i] * .9, 0), tail[i + 1] + V(0, tw[i + 1] * .9, 0), tw[i] * .8, tw[i + 1] * .9 + .02), BACK, .14)
    s.paint(ell((1.0, .15, .9), (.7, .62, .9)), DEEP, .5, sym=True)
    s.paint(ell((1.0, .15, -1.3), (.7, .68, .9)), DEEP, .5, sym=True)
    s.burn = burn

    # --- Its armour: great plates over the back and the shoulders, smaller ones down the neck, the limbs and the tail.
    def plated(p, n):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        necky, tailed, leg = (y > 2.55) & (z > .95), z < -1.75, (y < 1.45) & (x > .42) & (z > -2.6)
        up = n[:, 1]
        trunk = np.interp(up, (-.35, .1, .9), (0, .25, .36))
        nape = np.interp(n @ (V(0, .5, -.86)), (-.25, .1, .9), (0, .17, .27))
        along = np.interp(-z, (1.75, 4.0, 7.2), (.28, .19, .085)) * (up > -.35)
        outer = np.where(leg, n[:, 0] * np.sign(p[:, 0]), 0)
        limb = np.interp(outer + .35 * n[:, 2] * (z > 0), (.05, .7), (0, .20)) * np.clip((y - .34) / .5, 0, 1)
        if burning:
            # The young one has scales where the old one's hide is bare.
            trunk = np.maximum(trunk, np.interp(up, (-.7, -.45), (0, .21)))
            nape = np.maximum(nape, np.interp(n @ (V(0, .5, -.86)), (-.75, -.5), (0, .19)))
            limb = np.maximum(limb, np.interp(outer, (-.45, -.2), (0, .17)) * np.clip((y - .5) / .3, 0, 1))
        out = np.where(necky, nape, np.where(tailed, along, np.where(leg, limb, trunk))) * (1.3 if burning else 1)
        return np.where(out < .09, 0, out)
    mail = Scutes('mail', s, plated, grain, (PLATE, PLATE_TIP), tris=11000, gap=.62, soft=.05, ao=.9)

    # --- The plates of throat, chest and belly, each over the next.
    belly = Shell('plates', .028, 4200, soft=.16, edge=.02)
    pts = spline([(0, 3.80, 2.56), (0, 3.34, 2.36), (0, 2.80, 2.02), (0, 2.18, 1.74), (0, 1.62, 1.42), (0, 1.27, .80), (0, 1.24, .1), (0, 1.36, -.6), (0, 1.40, -1.3), (0, 1.46, -2.0), (0, 1.32, -2.75), (0, 1.12, -3.5), (0, .95, -4.25), (0, .80, -5.0)], 34)
    half = np.interp(np.linspace(0, 1, 34), [0, .12, .3, .42, .55, .68, .8, 1], [.18, .22, .32, .46, .42, .30, .22, .10])
    for i in range(34):
        d = pts[min(i + 1, 33)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        up = np.cross(d, [1, 0, 0])
        M = np.stack([V(1, 0, 0), up, d], 1)
        near = lambda n: np.linalg.norm(A(n) - pts[i])  # noqa: E731, B023
        bone = min(('neck2', 'neck1', 'neck', 'chest', 'spine', 'hips', 'tail0', 'tail1', 'tail2', 'tail3'), key=near)
        belly.add(ell(pts[i], (half[i], .13 + half[i] * .22, .19), M @ rot(-20)), BELLY if i % 2 else BELLY2, bone, .012)
        belly.add(cone(pts[i] - M @ V(0, .10 + half[i] * .20, .10), pts[i] - M @ V(0, .12 + half[i] * .24, -.12), .05, .02), BELLY, bone, .05)   # a keel on each
        if i < 20:                                                                                               # and a barb at either end
            belly.add(cone(pts[i] + M @ V(half[i] * .86, -.02, 0), pts[i] + M @ V(half[i] * 1.22, .06, -.15), .05, .008), BELLY2, bone, .03, sym=True)

    # --- The head, `at` in half-widths of the skull: a wedge under a heavy brow, hooked at the lip.
    H, C = .40, V(0, 4.20, 2.72)
    at = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731
    head = Shell('head', .016, 9000, soft=.03, edge=.018)
    head.add(ell(at(0, .04, -.10), H * V(.84, .74, 1.05)), SCALE, 'head', 0)
    head.add(cone(at(0, .04, .5), at(0, -.12, 3.0), H * .70, H * .36, flat=((0, 1, 0), .82)), SCALE, 'head', H * .4)
    head.add(ell(at(0, -.10, 3.12), H * V(.42, .31, .42)), SCALE, 'head', H * .2)                        # the nose
    head.add(curve([at(0, -.02, 3.30), at(0, -.22, 3.60), at(0, -.72, 3.66)], (H * .22, H * .16, H * .02), 5), BACK, 'head', H * .10)   # its hook
    head.add(curve([at(0, .74, .0), at(0, .52, 1.3), at(0, .30, 2.8)], (H * .22, H * .17, H * .13), 6), BACK, 'head', H * .16)          # the ridge
    head.add(curve([at(.62, .02, 1.05), at(.50, .10, 2.0), at(.34, .06, 2.95)], (H * .15, H * .12, H * .11), 6), SCALE, 'head', H * .10, sym=True)
    head.add(curve([at(.70, -.42, .7), at(.56, -.40, 1.9), at(.36, -.40, 3.0)], (H * .13, H * .10, H * .08), 6), BACK, 'head', H * .07, sym=True)  # the lip
    head.add(ell(at(.30, .12, 3.08), H * V(.19, .15, .25)), SCALE, 'head', H * .08, sym=True)            # nostrils
    head.cut(ell(at(.41, .15, 3.24), H * V(.11, .07, .17), rot(0, 0, 24)), H * .05, SOCKET, sym=True)
    head.add(curve([at(.30, .56, 1.95), at(.66, .74, 1.15), at(1.02, .74, .15)], (H * .11, H * .22, H * .22), 6), BACK, 'head', H * .10, sym=True)  # brows
    head.add(curve([at(1.00, .76, .25), at(1.26, 1.02, -.35), at(1.34, 1.42, -1.05)], (H * .17, H * .11, H * .012), 5), HORN, 'head', H * .05, sym=True)
    head.add(ell(at(.74, -.24, .10), H * V(.32, .50, .62), rot(0, 0, -8)), SCALE, 'head', H * .16, sym=True)        # the jaw's muscle
    head.add(cone(at(.74, .02, 1.15), at(1.02, -.06, .05), H * .17, H * .19), BACK, 'head', H * .10, sym=True)      # cheekbones
    head.cut(ell(at(.74, .33, .95), H * V(.26, .17, .36), rot(0, 18, -24)), H * .06, SOCKET, sym=True)
    head.cut(box(at(0, -1.02, 1.9), H * V(1.6, .50, 1.75), H * .06), H * .05, MAW)
    for i, z in enumerate((1.0, 1.4, 1.8, 2.2, 2.55)):
        head.add(cone(at(.14, .60 - .08 * i, z), at(.17, .92 - .12 * i, z - .34), H * .11, H * .012), SPIKE, 'head', H * .04, sym=True)
    head.paint(ell(at(0, .75, .2), H * V(.75, .55, 2.6)), BACK, H * .5)
    head.burn = lambda p: burn(p) * np.exp(-(np.linalg.norm((p - at(0, -.35, .2)) / (H * V(1.3, .55, 1.3)), axis=1)) ** 4)[:, None]
    jaw = Shell('jaw', .015, 3200, soft=.03, edge=.018, ao=.8)
    jaw.add(cone(at(0, -.72, .10), at(0, -.78, 2.85), H * .48, H * .25, flat=((0, 1, 0), .56)), SCALE, 'jaw', 0)
    jaw.add(cone(at(.62, -.42, .0), at(.42, -.72, 1.3), H * .26, H * .16), SCALE, 'jaw', H * .16, sym=True)
    jaw.cut(plane(at(0, -.56, 0), (0, -1, -.02)), H * .05, MAW)
    jaw.cut(ell(at(0, -.55, 1.5), H * V(.31, .16, 1.30)), H * .06, MAW)
    jaw.add(curve([at(0, -.66, .2), at(0, -.50, 1.2), at(0, -.60, 2.2)], (H * .20, H * .18, H * .05), 6, flat=((0, 1, 0), .5)), TONGUE, 'jaw', H * .04)
    for i, (z, l) in enumerate(((2.75, .40), (2.1, .24), (1.5, .32), (.9, .24))):
        jaw.add(curve([at(.12 + .05 * i, -.90, z), at(.15 + .06 * i, -.98 - l * .6, z - .10), at(.18 + .07 * i, -.95 - l, z - .42)], (H * .075, H * .055, H * .008), 4), HORN, 'jaw', H * .04, sym=True)
    for y, z, l in ((-.62, .15, .85), (-.80, .45, .60)):                                                # a fan at the hinge
        jaw.add(cone(at(.60, y, z), at(.72 + l * .5, y - .20, z - l), H * .13, H * .012), HORN, 'jaw', H * .05, sym=True)
    teeth = Shell('teeth', .010, 2600, 'face', ao=.5)
    for i, z in enumerate(np.linspace(3.30, 1.0, 12)):
        x = np.interp(z, [1.0, 2.6, 3.0, 3.35], [.62, .46, .36, .16])
        l = (.24, .56, .30, .20, .28, .44, .22, .18, .26, .20, .16, .14)[i]
        teeth.add(curve([at(x, -.44, z), at(x * 1.05, -.48 - l * .6, z + .02), at(x * .96, -.48 - l, z - .10)], (H * .072, H * .055, H * .006), 4), TOOTH, 'head', 0, sym=True)
    for i, z in enumerate(np.linspace(2.95, 1.0, 10)):
        x = np.interp(z, [1.0, 2.5, 3.0], [.48, .32, .13])
        l = (.26, .52, .26, .20, .24, .34, .20, .16, .18, .14)[i]
        teeth.add(curve([at(x, -.62, z), at(x * 1.10, -.60 + l * .6, z + .01), at(x * 1.04, -.60 + l, z - .08)], (H * .066, H * .050, H * .006), 4), TOOTH, 'jaw', 0, sym=True)

    # --- The crown: five pairs, the longest swept back over the neck and turned up at the end, ringed as they grew.
    horns = Shell('horns', .020, 6500, soft=.04, edge=.03)
    crown = (([(.50, .55, -.30), (.98, 1.30, -1.5), (1.34, 1.50, -3.2), (1.10, 2.45, -5.1)], (.36, .31, .20, .012), 14),
             ([(.80, .30, -.45), (1.46, .66, -1.6), (1.98, .74, -2.9), (2.06, 1.42, -4.1)], (.25, .20, .13, .010), 11),
             ([(.90, -.08, -.45), (1.56, -.02, -1.3), (2.06, -.06, -2.3), (2.24, .34, -3.1)], (.19, .15, .09, .008), 9),
             ([(.88, -.46, -.20), (1.46, -.74, -.90), (1.78, -1.10, -1.75)], (.16, .11, .008), 7),
             ([(.20, .78, -.30), (.36, 1.36, -1.2), (.40, 1.86, -2.5)], (.17, .12, .008), 7))
    for path, radii, n in crown:
        P = [at(*q) for q in path]
        long = np.linalg.norm(P[-1] - P[0])
        rings = lambda p, o=P[0], d=(P[-1] - P[0]) / long, w=radii[0] * H: w * .07 * np.cos(((p - o) @ d) / (w * .62) * 2 * np.pi) * np.clip(1 - ((p - o) @ d) / long, 0, 1)  # noqa: E731
        horns.add(shift(curve(P, tuple(H * q for q in radii), n), rings), HORN, 'head', 0, sym=True)
        horns.paint(ball(P[0], long * .30), HORN_ROOT, long * .45, sym=True)
        horns.paint(ball(P[-1], long * .22), HORN_TIP, long * .30, sym=True)
    horns.add(curve([at(0, .32, 2.80), at(0, .84, 2.62), at(0, 1.20, 2.10)], (H * .14, H * .10, H * .008), 5), HORN, 'head', 0)

    # The crest: blades down the neck, the back and the tail, tall over the shoulders, no two alike.
    crest = Shell('crest', .026, 6500, 'glow' if burning else 'body', soft=.05, edge=.02)
    spine = spline([at(0, .70, -.5), necks[3] + V(0, .18, -.28), necks[2] + V(0, .18, -.44), necks[1] + V(0, .40, -.40), (0, 2.98, .45), (0, 2.70, -.5), (0, 2.58, -1.3), tail[0] + V(0, .48, 0), tail[1] + V(0, .37, 0), tail[2] + V(0, .29, 0),
                    tail[3] + V(0, .22, 0), tail[4] + V(0, .165, 0), tail[5] + V(0, .12, 0), tail[6] + V(0, .08, 0)], 34)
    tall = np.interp(np.linspace(0, 1, 34), [0, .10, .30, .42, .6, .8, 1], [.30, .44, .60, .80, .54, .36, .18]) * np.where(np.arange(34) % 2, .62, 1.0)
    for i in range(33):
        d = spine[min(i + 1, 33)] - spine[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        up = np.cross(d, [1, 0, 0])
        up = up if up[1] > 0 or i < 5 else -up
        if up @ (spine[i] - V(0, 2.0, -.2 if i > 11 else 2.4)) < 0:
            up = -up
        bone = min((n for n in r.names if n.startswith(('neck', 'chest', 'spine', 'hips', 'tail', 'head'))), key=lambda n: np.linalg.norm(A(n) - spine[i]))
        l = tall[i]
        crest.add(curve([spine[i] - up * .08, spine[i] + up * l * .62 + d * l * .30, spine[i] + up * l + d * l * 1.05], (l * .30, l * .20, .008), 5, flat=((1, 0, 0), .32)), SPIKE, bone, 0)
        crest.paint(ball(spine[i] + up * l + d * l * 1.05, l * .38), SPIKE_TIP, l * .5, .8)
        if 2 <= i <= 26 and i % 2 == 0:                                                                          # a lesser row to either side
            q, w = spine[i] + V(l * .34 + .05, -.09, 0), l * .52
            crest.add(cone(q - up * .06, q + up * w * .8 + d * w * .9 + V(w * .55, 0, 0), w * .22, .008, flat=((1, 0, 0), .5)), SPIKE, bone, 0, sym=True)
    for z, l in ((.10, .62), (-.16, .46), (-.40, .30)):                                                          # the tail's mace
        crest.add(cone(tail[6] + V(0, 0, z), tail[6] + V(l * .95, .10, z - l * .75), .10, .008, flat=((0, 1, 0), .45)), SPIKE, 'tail6', .02, sym=True)
        crest.paint(ball(tail[6] + V(l * .95, .10, z - l * .75), l * .4), SPIKE_TIP, l * .5, .8, sym=True)
    if burning:
        for i in range(33):
            crest.paint(ball(spine[i], tall[i] * .55), FIRE, tall[i] * .3)
    claws = Shell('claws', .018, 3200)
    for n, z in (('hand_L', .06), ('foot_L', .08)):
        c = A(n) * [1, 0, 1]
        for x, a, l in toes:
            d = rot(0, a, 0) @ V(0, 0, 1)
            e = c + V(x, .10, z + .05) + d * l
            claws.add(curve([e, e + d * .20 + V(0, .075, 0), e + d * .40 + V(0, -.090, 0)], (.072, .056, .005), 6), CLAW, n, 0, sym=True)
        e = c + V(0, .09, z - .40)
        claws.add(curve([e, e + V(0, .04, -.12), e + V(0, -.075, -.25)], (.055, .042, .005), 5), CLAW, n, 0, sym=True)
    claws.add(curve([WR + V(-.02, .03, .05), WR + V(-.10, .22, .36), WR + V(-.18, .02, .68)], (.090, .070, .008), 6), CLAW, 'wfore_L', 0, sym=True)

    # --- The wings' bones.
    arms = Shell('arms', .026, 5200, soft=.07, edge=.03)
    arms.add(cone(SH + V(.05, 0, 0), EL, .20, .115), SCALE, 'wing_L', 0, sym=True)
    arms.add(ell(SH + (EL - SH) * .42 + V(0, .02, 0), (.44, .17, .19), rot(0, 20, 17)), SCALE, 'wing_L', .1, sym=True)
    arms.add(cone(EL, WR, .125, .090), SCALE, 'wfore_L', .06, sym=True)
    arms.add(ell(EL * .68 + WR * .32, (.30, .125, .135), rot(0, -28, 12)), SCALE, 'wfore_L', .08, sym=True)
    arms.add(ball(EL, .14), SPAR, {'wing_L': .5, 'wfore_L': .5}, .05, sym=True)
    arms.add(ball(WR, .13), SPAR, 'wfore_L', .06, sym=True)
    arms.add(cone(EL + V(0, .04, -.02), EL + V(.06, .34, -.34), .085, .008), SPIKE, 'wing_L', .03, sym=True)
    arms.add(cone(EL, SPUR, .055, .012), SPAR, 'wspur_L', .03, sym=True)
    for f, tip in zip(FINGERS, TIPS):
        for i in range(6):
            q, p = bow(WR, tip, i / 6), bow(WR, tip, (i + 1) / 6)
            w = lambda u: .074 * (1 - u) + .014  # noqa: E731
            arms.add(cone(q, p, w(i / 6), w((i + 1) / 6)), SPAR, f'{f}a_L' if i < 3 else f'{f}b_L', .02, sym=True)
            if i in (2, 4):
                arms.add(ball(q, w(i / 6) * 1.35), SPAR, f'{f}a_L' if i < 3 else f'{f}b_L', .02, sym=True)
        d = tip - bow(WR, tip, .9)
        arms.add(cone(tip - d * .2, tip + d * .55, .030, .006), CLAW, f'{f}b_L', 0, sym=True)
    sail = Sail('sail', ao=.3)
    wings(sail)

    # --- What glows: the eyes, the fire in the throat, and the light between the plates.
    glow = Shell('eyes', .010, 1400, 'glow', ao=0)
    glow.add(ell(at(.765, .31, .97), H * V(.15, .095, .26), rot(0, 18, -24)), EYE, 'head', 0, sym=True)
    glow.paint(ell(at(.84, .31, 1.03), H * V(.25, .125, .038), rot(0, 18, -14)), '#2A0838', H * .02, sym=True)
    fire = Shell('fire', .022, 1500, 'glow', ao=0)
    fire.add(ell(at(0, -.45, .55), H * V(.40, .20, .45)), EMBER, 'head', 0)
    fire.paint(ell(at(0, -.45, .65), H * V(.22, .12, .3)), FIRE, .05)
    for i in range(2, 17):
        g = (pts[i] + pts[i + 1]) / 2
        d = pts[i + 1] - pts[i]
        d /= np.linalg.norm(d)
        up = np.cross(d, [1, 0, 0])
        M = np.stack([V(1, 0, 0), up, d], 1)
        bone = min(('neck2', 'neck1', 'neck', 'chest', 'spine'), key=lambda n: np.linalg.norm(A(n) - g))
        h = (half[i] + half[i + 1]) / 2
        fire.add(ell(g, (h * .97, (.13 + h * .22) * .94, .050), M), EMBER, bone, 0)
        fire.paint(ell(g, (h * .5, .5, .06), M), FIRE, .10)
    sh = [s, mail, belly, head, jaw, teeth, horns, crest, claws, arms, sail, glow, fire]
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
        n = keys(t, (0, -34), (.30, 118, ease_in), (.55, 108), (1, 40))
        h = keys(t, (0, 16), (.30, -62, ease_in), (.55, -54), (1, -20))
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


__all__ = ['make']
