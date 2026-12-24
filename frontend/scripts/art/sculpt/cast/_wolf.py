"""A wolf in real fur, the body every hound of the game is made from: the Duskhound, the storm hounds, the Gloam. make_wolf
takes a Look (its colours, coat and build) and gives the rig, the skin, the coat and the moves of a hunter: idle, walk, run,
windup, strike, hit, death. It stands 0.95 m at the shoulder; Character.scale makes it a pup or a mount."""
from types import SimpleNamespace as NS

import numpy as np

from _beast import Beast
from build import Character
from fur import Fur
from rig import back, bake, ease, ease_in, ease_out, keys, wave
from sdf import Shell, V, ball, both, box, cone, curve, ell, plane, rot, srgb

EYE, NAVY, MAW, TONGUE, IVORY = '#15131F', '#1D1A26', '#5E2432', '#D9707C', '#F6EFDC'

HIPS, SPINE, CHEST, NECK, HEAD = (0, .800, -.400), (0, .800, -.120), (0, .790, .200), (0, .900, .400), (0, 1.080, .560)
TAIL = [(0, .850, -.590), (0, .790, -.730), (0, .670, -.850), (0, .530, -.950), (0, .390, -1.040)]


FINE = {'head': .42, 'ears': .5, 'paws': .5, 'nose': .5}  # short hair on the face


def look(back, side, belly, face, sock, eye, mane=None, coat=1.0, bulk=1.0, count=3300, tint=1.18, head=1.0, leg=1.0, long=1.0, paw=1.0, ear=1.0, muzzle=1.0, slim=1.0, sweet=0.0, neck=1.0, flop=0.0, curl=0.0, fine=1.0, **more):
    """head, leg, long, paw, ear, muzzle: the build, 1 for a grown wolf (a pup has a big head and paws on short legs). slim: how
    thick the legs are. sweet: a friend's face: round wet eyes in place of lit ones, no glower, no fangs. neck: how high the head is carried. flop: how far the ears fold. curl: how far the tail
    curls over the back. fine: how wide a lock is, of the usual: a giant's hair is no coarser than another's."""
    return NS(fine=fine, sweet=sweet, neck=neck, flop=flop, curl=curl, head=head, leg=leg, long=long, paw=paw, ear=ear, muzzle=muzzle, slim=slim, back=back, side=side, belly=belly, face=face, sock=sock, eye=eye, mane=mane or back, coat=coat, bulk=bulk, count=count, tint=tint, **more)


def grain(p):
    """Which way a wolf's coat lies: back along the trunk, down the legs, back from the nose, along the tail."""
    x, y, z = p.T
    d = np.tile([0.0, -0.38, -1.0], (len(p), 1))
    leg = np.clip((.66 - y) / .16, 0, 1) * (z > -.75)
    d = d * (1 - leg[:, None]) + leg[:, None] * [0, -1, -.12]
    tail = np.clip((-.62 - z) / .06, 0, 1)[:, None]
    d = d * (1 - tail) + tail * [0, -.78, -.62]
    head = np.clip((z - .50) / .10, 0, 1)[:, None] * np.clip((y - .86) / .08, 0, 1)[:, None]
    out = np.stack([np.sign(x) * np.clip(np.abs(x) / .08, 0, 1) * .7, -.10 + 0 * x, -1.0 + 0 * x], 1)
    d = d * (1 - head) + head * out
    chest = np.clip((z - .28) / .12, 0, 1)[:, None] * np.clip((.98 - y) / .10, 0, 1)[:, None] * (1 - leg[:, None])
    d = d * (1 - chest) + chest * np.stack([.35 * np.sign(x), -1.0 + 0 * x, -.12 + 0 * x], 1)
    return d


def hunter(L, H, C, at):
    """The head of a wolf that hunts you, `at` in half-widths H of the skull about its middle C."""
    # A broad skull, a stop, a long square muzzle.
    head = Shell('head', .0065, 3600, soft=.012, edge=.006)
    head.add(ell(C, H * V(1.0, .90, 1.02)), L.side, 'head', 0)
    head.add(ell(at(.60, -.30, .05), H * V(.52, .62, .72)), L.belly, 'head', H * .3, sym=True)          # cheeks
    head.add(cone(at(0, -.12, .55), at(0, -.26, 2.30), H * .66, H * .37, flat=((0, 1, 0), .90)), L.face, 'head', H * .34)
    head.add(cone(at(0, .16, .72), at(0, .02, 2.32), H * .28, H * .20), L.back, 'head', H * .20)        # the bridge of the nose
    head.add(cone(at(.24, .33, .95), at(.80, .43, .44), H * .19, H * .17), L.back, 'head', H * .14, sym=True)   # brows that glower
    head.add(ell(at(0, .60, .10), H * V(.55, .36, .80)), L.back, 'head', H * .3)
    head.add(ell(at(.26, -.44, 1.75), H * V(.24, .26, .72)), L.belly, 'head', H * .14, sym=True)        # flews
    head.cut(ell(at(.51, .12, .99), H * V(.250, .135, .26), rot(0, 0, 16)), H * .08, EYE, sym=True)
    head.add(cone(at(.27, .185, 1.10), at(.76, .300, .80), H * .095, H * .085), L.back, 'head', H * .05, sym=True)   # a heavy lid: it glowers
    head.cut(both(box(at(0, -1.10, 1.70), H * V(2.0, .50, 1.04), H * .05), plane(at(0, -.565, 0), (0, 1, .05))), H * .05, MAW)
    head.paint(ell(at(0, .75, .1), H * V(.70, .62, 1.3)), L.back, H * .5)
    head.paint(ell(at(0, .06, 1.7), H * V(.26, .22, 1.1)), L.back, H * .25, .85)
    head.paint(ell(at(.46, .44, .95), H * V(.20, .12, .24)), L.belly, H * .16, .8, sym=True)
    jaw = Shell('jaw', .006, 900, soft=.010, edge=.006, ao=.8)
    jaw.add(cone(at(0, -.62, .55), at(0, -.72, 2.05), H * .40, H * .24, flat=((0, 1, 0), .70)), L.belly, 'jaw', 0)
    jaw.cut(plane(at(0, -.575, 0), (0, -1, -.05)), H * .04, MAW)
    jaw.cut(ell(at(0, -.55, 1.30), H * V(.22, .10, .90)), H * .05, MAW)
    jaw.add(ell(at(0, -.60, 1.35), H * V(.17, .07, .80)), TONGUE, 'jaw', H * .02)
    nose = Shell('nose', .0045, 420, ao=.4)
    nose.add(ell(at(0, -.08, 2.60), H * V(.27, .21, .20)), NAVY, 'head', 0)
    nose.cut(ell(at(.13, -.10, 2.80), H * V(.070, .055, .09)), H * .03, '#07060A', sym=True)
    teeth = Shell('teeth', .0035, 700, 'face', ao=.6)
    for x, z, l, bone, w in ((.27, 2.36, .32, 'head', .070), (.22, 2.18, -.28, 'jaw', .062), (.10, 2.52, .13, 'head', .05), (.33, 1.90, .16, 'head', .06), (.37, 1.55, .17, 'head', .07), (.40, 1.2, .15, 'head', .07), (.28, 1.7, -.14, 'jaw', .06), (.31, 1.35, -.14, 'jaw', .06)):
        y = -.52 if bone == 'head' else -.60
        teeth.add(cone(at(x, y, z), at(x * .98, y - l, z + (.05 if abs(l) > .2 else 0)), H * w, H * .012), IVORY, bone, 0, sym=True)
    eyes = Shell('eyes', .0032, 420, 'glow', ao=0)
    eyes.add(ell(at(.490, .115, .90), H * V(.175, .118, .13), rot(0, 0, 16)), srgb(L.eye) * .22, 'eyes', 0, sym=True)   # dark at the rim, alight round the slit
    eyes.paint(ell(at(.535, .118, 1.00), H * V(.098, .098, .12)), L.eye, H * .05, sym=True)
    eyes.paint(ell(at(.545, .118, 1.02), H * V(.032, .100, .12)), '#120608', H * .025, sym=True)

    ear = Shell('ears', .0055, 1500, soft=.02, edge=.006)
    e0 = at(.58, .62, -.22)
    e1 = e0 + H * L.ear * V(.28, 1.16, -.14)
    ear.add(cone(e0, e1, H * .40, H * .05, flat=((.25, 0, 1), .42)), L.back, 'ear_L', 0, sym=True)
    ear.cut(cone(e0 + V(.006, .012, .034), e1 + V(-.004, -.022, .020), H * .26, H * .02, flat=((.25, 0, 1), .5)), H * .04, L.belly, sym=True)
    return head, jaw, nose, teeth, eyes, ear


def friend(L, H, C, at):
    """The head of a hound you take home: a round skull over a short soft muzzle, big wet eyes set wide and low, ears too big
    for it. The younger, the rounder (`sweet`, 1 for a pup)."""
    k = L.sweet
    m = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731
    tip = 1.30 + 1.15 * (1 - k)                                       # how far the muzzle reaches
    head = Shell('head', .0060, 4200, soft=.016, edge=.004, ao=.7)
    head.add(ell(C + H * V(0, .10, 0), H * V(1.06, 1.0, 1.02)), L.crown, 'head', 0)
    head.add(ell(m(0, .42, .30), H * V(.80, .62, .70)), L.crown, 'head', H * .30)                     # the brow's dome
    head.add(ell(m(.62, -.36, .16), H * V(.54, .56, .66)), L.white, 'head', H * .30, sym=True)        # cheeks
    head.add(cone(m(0, -.30, .70), m(0, -.36, tip), H * (.56 - .02 * k), H * (.37 - .03 * k), flat=((0, 1, 0), .86)), L.white, 'head', H * .24)
    head.add(ell(m(.17, -.44, tip - .02), H * V(.26, .24, .30)), L.white, 'head', H * .10, sym=True)  # the lips' two pads
    head.add(cone(m(0, .02, .86), m(0, -.12, tip + .04), H * .22, H * .17), L.white, 'head', H * .18)
    if k < .5:                                                         # a grown one's brows, over the eye
        head.add(cone(m(.26, .28, .98), m(.80, .22, .60), H * .15, H * .11), L.crown, 'head', H * .10, sym=True)
    head.cut(ell(m(.47, -.02, .98), H * V(.27, .29, .22)), H * .07, EYE, sym=True)                    # lined, as if with kohl
    # The mask: the coat's own colour over the crown, down to a point between the eyes; white brows, white face.
    face = both(ell(m(0, -.30, 1.0), H * V(1.25, .98, 1.15)), plane(m(0, 0, .15), (0, 0, -1)))
    head.paint(face, L.white, H * .10)
    head.paint(cone(m(0, .95, .75), m(0, .10, 1.05), H * .46, H * .05), L.crown, H * .10)
    head.paint(ell(m(.44, .44, .92), H * V(.17, .11, .22)), L.white, H * .07, sym=True)
    if k < .8:
        head.paint(cone(m(0, .10, .80), m(0, .02, tip - .10), H * .30, H * .16), L.crown, H * .10)
    slit = both(box(m(0, -1.0, tip), H * V(1.4, .42, tip - .72), H * .05), plane(m(0, -.61, 0), (0, 1, .04)))
    head.cut(slit, H * .05, MAW)
    head.cut(curve([m(.46, -.60, .84), m(.56, -.56, .66), m(.62, -.46, .54)], (H * .045, H * .03, H * .012), 4), H * .03, MAW, sym=True)  # its corners turn up
    jaw = Shell('jaw', .0055, 900, soft=.010, edge=.006, ao=.6)
    jaw.add(cone(m(0, -.66, .50), m(0, -.71, tip - .14), H * .36, H * .20, flat=((0, 1, 0), .62)), L.white, 'jaw', 0)
    jaw.cut(plane(m(0, -.61, 0), (0, -1, -.04)), H * .03, MAW)
    jaw.add(ell(m(0, -.62, tip * .62), H * V(.19, .06, tip * .42)), TONGUE, 'jaw', H * .02)
    nose = Shell('nose', .0040, 420, ao=.4)
    nose.add(ell(m(0, -.14, tip + .20), H * V(.215, .150, .14)), NAVY, 'head', 0)
    nose.add(ell(m(0, -.24, tip + .19), H * V(.10, .12, .11)), NAVY, 'head', H * .06)
    nose.cut(ell(m(.10, -.16, tip + .335), H * V(.050, .038, .06)), H * .02, '#07060A', sym=True)
    teeth = Shell('teeth', .0035, 300, 'face', ao=.6)
    for x, z in ((.20, tip - .06), (.27, tip - .30)) if k < 1 else ((.05, tip + .06),):
        teeth.add(cone(m(x, -.56, z), m(x, -.70 - .06 * (1 - k), z), H * .050, H * .012), IVORY, 'head', 0, sym=True)
    e, r_ = m(.455, -.02, .84), H * V(.270 - .05 * (1 - k), .300 - .06 * (1 - k), .215)
    eyes = Shell('eyes', .0030, 1100, 'face', ao=0, edge=.0015)
    eyes.add(ell(e, r_), '#1A1E33', 'eyes', 0, sym=True)
    out = V(.05, -.01, 1.0)
    eyes.paint(ell(e + r_ * out, r_ * V(.80, .80, .55)), L.eye, H * .03, sym=True)
    eyes.paint(ell(e + r_ * (out + V(0, .30, 0)), r_ * V(.72, .55, .55)), L.deep, H * .10, .75, sym=True)   # darker under the lid
    eyes.paint(ell(e + r_ * out, r_ * V(.44, .48, .60)), '#0C0E16', H * .02, sym=True)
    for s_ in (1, -1):                                                 # both eyes catch the same light
        c = e * V(s_, 1, 1)
        eyes.paint(ball(c + r_ * V(s_ * .05 + .30, .34, .84), H * .082), '#FFFFFF', H * .010)
        eyes.paint(ball(c + r_ * V(s_ * .05 - .28, -.36, .84), H * .042), '#FFFFFF', H * .010)
    ear = Shell('ears', .0055, 1700, soft=.02, edge=.006)
    e0 = m(.66, .66, -.12)
    out = V(.34 + .30 * L.flop, 1.0 - .22 * L.flop, .02)
    e1 = e0 + H * L.ear * .78 * out
    e2 = e1 + H * L.ear * .50 * (out * (1 - L.flop) + V(.55, -.62, .62) * L.flop)
    fl = ((.30, 0, 1), .40)
    ear.add(cone(e0, e1, H * .46, H * .30, flat=fl), L.crown, 'ear_L', 0, sym=True)
    ear.add(cone(e1, e2, H * .30, H * .12, flat=fl), L.crown, 'ear_L', H * .07, sym=True)
    ear.cut(cone(e0 + H * V(.05, .10, .29), e1 + H * V(.02, 0, .20), H * .32, H * .15, flat=fl), H * .05, L.inner, sym=True)
    return head, jaw, nose, teeth, eyes, ear


def make_wolf(name, L, scale=1.0, lift=-.6, **kw):
    drop = .60 * (1 - L.leg)
    high = lambda y: y - drop if y > .60 else y * L.leg  # noqa: E731
    at_ = lambda x, y, z: V(x, high(y), z * L.long)  # noqa: E731    a grown wolf's place, on this one
    n = 1 - L.neck
    H, C = .118 * L.head, at_(0, 1.125 - .20 * n, .650 - .12 * n) + V(0, .10 * (L.head - 1), .06 * (L.head - 1))
    hips, spine, chest, neck, head_, tail_ = at_(*HIPS), at_(*SPINE), at_(*CHEST), at_(*NECK) - V(0, .06, .05) * n, at_(*HEAD) - V(0, .19, .11) * n, [at_(*t) if L.leg > .8 else at_(*TAIL[0]) + (V(t) - V(TAIL[0])) * V(1, -.25 if i else 1, .62) for i, t in enumerate(TAIL)]
    at = lambda x, y, z: C + H * V(x, y, z if z < .9 else .9 + (z - .9) * L.muzzle)  # noqa: E731    on the head, in half-widths of the skull

    def extra(r):
        r.joint('eyes', 'head', at(0, .1, .6))
        r.chain('ruff', 'neck', [at_(.10, .90, .42)], (.42, .30, 2), sym=True)

    b = Beast('wolf', hips, spine, chest, neck, head_, at_(.105, .700, .315), at_(.120, .455, .215), at_(.125, .078 / L.leg * L.paw, .292), at_(.092, .760, -.415), at_(.128, .500, -.270),
              at_(.120, .285, -.560), at_(.120, .062 / L.leg * L.paw, -.480), jaw=at(0, -.34, .35), ear=at(.60, .72, -.25), tail=tail_, extra=extra)
    r = b.rig
    r.springs += [(f'tail{i}', .46 - .06 * i, .25, 1) for i in range(1, len(TAIL))]
    A = r.at

    head, jaw, nose, teeth, eyes, ear = (friend if L.sweet else hunter)(L, H, C, at)

    # --- Trunk and legs.
    q = L.bulk
    s = Shell('body', .0125, 6200, soft=.045, edge=.020)
    k = .10
    s.add(cone(A('hips') + V(0, 0, -.06), A('spine') + V(0, -.01, 0), .128 * q, .118 * q, flat=((1, 0, 0), .92)), L.side, 'hips', k)
    s.add(cone(A('spine') + V(0, -.01, 0), A('chest') + V(0, -.03, 0), .118 * q, .172 * q, flat=((1, 0, 0), .86)), L.side, 'spine', k)
    s.add(ell(A('chest') + V(0, -.045, .035), q * V(.150, .205, .215)), L.side, 'chest', k)
    s.add(ell(A('chest') + V(0, .115, -.02), q * V(.095, .085, .190)), L.back, 'chest', k)              # withers
    s.add(cone(A('neck') + V(0, -.05, -.06), A('head') + V(0, .005, .02), .168 * q, .118 * q), L.mane, 'neck', k)
    s.add(ell(at_(.112, .625, .285), V(.084 * L.slim, .175 * (.4 + .6 * L.leg), .118)), L.side, 'arm_L', k * .8, sym=True)
    s.add(cone(A('fore_L') + V(-.004, .01, 0), A('hand_L') + V(0, .012, -.012), .066 * L.slim, .043 * L.slim), L.side, 'fore_L', .05, sym=True)
    s.add(ell(at_(.112, .655, -.375), V(.096 * L.slim, .185 * (.4 + .6 * L.leg), .150)), L.side, 'thigh_L', k * .8, sym=True)
    s.add(cone(A('shin_L') + V(-.006, .02, -.01), A('hock_L') + V(0, .012, .012), .080 * L.slim, .043 * L.slim), L.side, 'shin_L', .05, sym=True)
    s.add(cone(A('hock_L') + V(0, .012, -.004), A('foot_L') + V(0, .005, -.005), .042 * L.slim, .038 * L.slim), L.side, 'hock_L', .035, sym=True)
    s.paint(ell(at_(0, 1.02, -.05), V(.17, .22, .80)), L.back, .16)
    s.paint(ell(at_(0, .47, .02), V(.13, .20, .52)), L.belly, .14)
    s.paint(ell(at_(0, .66, .46), V(.10, .24, .16)), L.belly, .12)
    s.paint(cone(at_(.125, .22, .26), A('hand_L'), .09, .09), L.sock, .14, sym=True)
    s.paint(cone(at_(.125, .22, -.54), A('foot_L'), .09, .09), L.sock, .14, sym=True)

    paws = Shell('paws', .0065, 2400, soft=.010, edge=.004)
    claws = Shell('claws', .0042, 900)
    for n, w in (('hand_L', .072 * L.paw), ('foot_L', .066 * L.paw)):
        c = A(n) * [1, 0, 1]
        paws.add(ell(c + w * V(0, .72, .18), w * V(.84, .74, 1.05)), L.sock, n, .02, sym=True)
        for x, z in ((-.60, .92), (-.22, 1.24), (.22, 1.24), (.60, .92)):
            paws.add(ell(c + w * V(x, .46, z), w * V(.235, .40, .46)), L.sock, n, .012, sym=True)
            claws.add(cone(c + w * V(x, .40, z + .34), c + w * V(x * 1.03, .12, z + .78), w * .115, w * .02), NAVY, n, 0, sym=True)
    paws.keep(plane((0, .002, 0), (0, -1, 0)), .004)

    tail = Shell('tail', .010, 1500, soft=.05, edge=.03)
    for i in range(len(TAIL)):
        a = V(tail_[i])
        e = V(tail_[i + 1]) if i + 1 < len(TAIL) else a + V(0, -.10, -.055)
        w0, w1 = (.048, .058, .064, .058, .040)[i], (.058, .064, .058, .040, .012)[i]
        tail.add(cone(a if i else a + V(0, .01, .07), e, w0, w1), L.back if i < 3 else L.sock, f'tail{i}', .04)

    # --- The coat.
    def grown(p):
        """p where a grown wolf would have it, for the coat's own map."""
        y = p[:, 1]
        return np.stack([p[:, 0], np.where(y > .60 * L.leg, y + drop, y / L.leg), p[:, 2] / L.long], 1)

    def long(p, w):
        g = lambda *n: sum(w[x] for x in n)  # noqa: E731
        x, y, z = grown(p).T
        neck = g('neck', 'ruff0_L', 'ruff0_R')
        out = .070 * g('hips', 'spine') + .105 * g('chest') + .150 * neck + .055 * g('thigh_L', 'thigh_R') + .060 * g('arm_L', 'arm_R') + .040 * g('shin_L', 'shin_R', 'fore_L', 'fore_R')
        out = out + .040 * np.clip((y - .90) / .08, 0, 1) * g('chest', 'neck', 'spine')          # hackles
        out = out + .035 * np.clip((.62 - y) / .08, 0, 1) * g('chest', 'spine', 'hips')          # what hangs from the belly
        out = out + .050 * np.clip((-.33 - z) / .06, 0, 1) * g('thigh_L', 'thigh_R')             # breeches
        out = out + .055 * np.clip((.24 - z) / .04, 0, 1) * g('fore_L', 'fore_R') * np.clip((y - .25) / .1, 0, 1)
        return out * L.coat * np.clip((y - .16) / .15, 0, 1)

    def ruff(p, w):
        """The cheeks' fringe and the crown; the face itself is short-haired."""
        z, x, y = (p[:, 2] - C[2]) / H, np.abs(p[:, 0]) / H, (p[:, 1] - C[1]) / H
        return L.coat * (.085 * np.clip((.35 - z) / .5, 0, 1) * np.clip((x - .25) / .4, 0, 1) + .055 * np.clip((.1 - z) / .4, 0, 1))

    lay = lambda p, w: grain(grown(p))  # noqa: E731
    pale = lambda c: np.clip(c * L.tint + .02, 0, 1)  # noqa: E731
    coat = [
        Fur('coat', s, L.count, long, lay, width=.46 * L.fine, lift=24, droop=20, seed=1, tip=pale),
        Fur('ruff', head, int(L.count * .11), ruff, lay, width=.42 * L.fine, lift=34, droop=22, seed=2, tip=pale),
        Fur('brush', tail, int(L.count * .16), lambda p, w: .135 * L.coat + 0 * p[:, 0], lay, width=.40 * L.fine, lift=30, droop=20, seed=3, tip=pale),
        Fur('tufts', ear, int(L.count * .03), lambda p, w: .045 * (p[:, 1] < at(0, 1.1, 0)[1]), lambda p, w: np.tile([0, 1.0, -.2], (len(p), 1)), width=.35, lift=20, droop=8, seed=4, tip=pale),
    ]
    sh = [head, jaw, nose, teeth, eyes, ear, s, paws, claws, tail, *(coat if L.count else ())]
    if hasattr(L, 'more'):
        sh += L.more(r, at, H, s, head, {x.name: x for x in sh})
    ex = {'walkMps': 1.35, 'runMps': 5.2, **kw.pop('extras', {})}
    ex = {k: round(v * scale, 3) if k.endswith('Mps') else v for k, v in ex.items()}
    return Character(name, r, sh, moves(b, ex['walkMps'] / scale, ex['runMps'] / scale, at_, L), scale=scale, lift=lift, size=.9, extras=ex)


def matter(L):
    fur = {c: 'fur' for c in {L.back, L.side, L.belly, L.face, L.sock, L.mane}}
    return {**fur, NAVY: 'leather', '#07060A': 'smooth', EYE: 'leather', MAW: 'flesh', TONGUE: 'flesh', IVORY: 'bone', '#0C0E16': 'smooth', '#FFFFFF': 'smooth', '#1A1E33': 'smooth', **({L.eye: 'smooth', L.deep: 'smooth', L.white: 'down', L.crown: 'down', L.inner: 'skin'} if L.sweet else {}), '*': 'fur'}


def moves(b, walk_mps, run_mps, at_, L):
    h, r = b.h, b.rig

    def show(s, jaw=0.0, meta=(0, 0, 0, 0)):
        p = b.pose(s, meta)
        p.rot('jaw', jaw)
        return p

    def tail(s, up=0.0, amp=0.0, t=0.0, curl=0.0):
        for i in range(len(TAIL)):
            b.nod(s, f'tail{i}', x=up if i == 0 else curl, y=amp * np.sin(2 * np.pi * (t - .1 * i)))
        return s

    def ears(s, flat=0.0, l=0.0, r_=0.0):
        b.nod(s, 'ear_L', x=-flat - l)
        b.nod(s, 'ear_R', x=-flat - r_)
        return s

    def glad_idle(t):
        """A friend at rest: head up, a tilt of it now and then, the tail never quite still."""
        s = b.take('Idle_2_HeadLow', t, .30, 0)
        s.hips = V(.008 * h * wave(t, 1), .010 * h * wave(t, 3), 0)
        tilt = keys(t, (.30, 0), (.36, 1, ease), (.58, 1), (.64, 0, ease))
        b.nod(s, 'chest', x=-1.8 * wave(t, 3, .1))
        b.nod(s, 'neck', x=-6 - 5 * tilt, y=8 * wave(t, 1, .1))
        b.nod(s, 'head', x=2 + 2 * wave(t, 3, .3), y=8 * wave(t, 1, .02), z=17 * tilt)
        tail(s, 36 + 14 * L.curl, 15 + 12 * tilt, 7 * t, 4 + 22 * L.curl)
        ears(s, 2, 18 * keys(t, (.10, 0), (.13, 1), (.19, 0)), -12 * tilt)
        return show(s, (5 + 3 * wave(t, 6)) * max(0, L.sweet - .3))

    def trot(s, t):
        b.nod(s, 'hips', y=5 * wave(t, 1))
        b.nod(s, 'chest', y=-4 * wave(t, 1))
        b.nod(s, 'neck', x=-5)
        b.nod(s, 'head', x=3 + 4 * wave(t, 2, .2), z=5 * wave(t, 1, .1))
        s.hips = s.hips + V(0, .015 * h * wave(t, 2), 0)
        tail(s, 34 + 14 * L.curl, 16, 2 * t, 4 + 22 * L.curl)
        ears(s, 5 + 7 * wave(t, 2, .1))

    def joy(t):
        """Being petted: down on its elbows, up again, the whole back end wagging with the tail."""
        bow = .5 - .5 * np.cos(2 * np.pi * t)
        s = b.rest()
        wag = wave(t, 4)
        s.hips = V(.035 * h * wag, (.02 - .13 * bow) * h, -.05 * h * bow)
        b.nod(s, 'hips', x=15 * bow, y=11 * wag, z=3 * wag)
        b.nod(s, 'chest', y=-9 * wag)
        b.nod(s, 'neck', x=-22 * bow - 4, y=-6 * wag)
        b.nod(s, 'head', x=-8 * bow, y=4 * wag, z=15 * wave(t, 1, .1))
        for k in (0, 1):
            s.feet[k] = V(0, .07 * h * max(0, wave(t, 2, .5 * k)) * (1 - bow), .10 * h * bow)
        tail(s, 46 + 10 * L.curl, 34, 4 * t, 4 + 20 * L.curl)
        ears(s, 20 * bow)
        return show(s, 12 + 5 * wave(t, 4))

    def howl(t):
        k = keys(t, (0, 0), (.22, 1, ease_out), (.80, 1), (1, 0, ease))
        s = b.rest()
        s.hips = V(0, -.03 * h * k, -.05 * h * k)
        b.nod(s, 'hips', x=-5 * k)
        b.nod(s, 'neck', x=-30 * k)
        b.nod(s, 'head', x=-34 * k, y=4 * wave(t, 3) * k)
        tail(s, 26 * (1 - k) + 8, 3 * k, 3 * t)
        ears(s, 42 * k)
        return show(s, 26 * k + 3 * wave(t, 6) * k)

    def idle(t):
        s = b.take('Idle_2_HeadLow', t, .55, 0)
        s.hips = V(.008 * h * wave(t, 1), -.020 * h + .010 * h * wave(t, 2), 0)
        b.nod(s, 'chest', x=-1.6 * wave(t, 2, .1))
        b.nod(s, 'neck', x=10, y=9 * wave(t, 1, .1))
        b.nod(s, 'head', x=-6 + 2 * wave(t, 2, .3), y=7 * wave(t, 1, .02), z=2 * wave(t, 1, .4))
        tail(s, 6, 7, t)
        ears(s, 4, 20 * keys(t, (.40, 0), (.43, 1), (.50, 0)), 24 * keys(t, (.76, 0), (.79, 1), (.86, 0)))
        return show(s, (4 + 3 * wave(t, 2, .2)) * (1 - .8 * L.sweet))

    def prowl(s, t):
        b.nod(s, 'hips', z=2.5 * wave(t, 1, .25), y=3 * wave(t, 1))
        b.nod(s, 'chest', y=-4 * wave(t, 1), z=-3 * wave(t, 1, .25))
        b.nod(s, 'neck', x=16)
        b.nod(s, 'head', x=-12 + 3 * wave(t, 2, .2))
        s.hips = s.hips + V(0, -.035 * h, 0)
        tail(s, 8, 6, t)
        ears(s, 10)

    def chase(s, t):
        b.nod(s, 'neck', x=10)
        b.nod(s, 'head', x=-8 - 5 * wave(t, 1, .1))
        tail(s, *((44, 9, t, 6) if L.sweet else (-34, 5, t, 4)))
        ears(s, 34 + 6 * wave(t, 1))
        s.hips = s.hips + V(0, .02 * h * (wave(t, 1, .02) - .8), 0)

    walk = b.gait('Walk', walk_mps, .84, .60, .13 * h, .85, None, (0, 0), trot if L.sweet else prowl)
    run = b.gait('Gallop', run_mps, .48, .26, .26 * h, 1.0, None, (.06 * h, -.02 * h), chase)

    crouch = b.rest()
    crouch.hips = V(0, -.13 * h, -.17 * h)
    b.nod(crouch, 'hips', x=6)
    b.nod(crouch, 'chest', x=8)
    b.nod(crouch, 'neck', x=16)
    b.nod(crouch, 'head', x=-26)
    ears(crouch, 48)
    tail(crouch, -14)

    def windup(t):
        k = ease_out(t)
        s = b.blend(b.rest(), crouch, k)
        b.nod(s, 'hips', y=5 * np.sin(18 * t) * k * .4)
        return show(s, 20 * k)

    def strike(t):
        """A leap at the throat: out along the ground, jaws wide, shut on the bite a quarter of the way in, and back."""
        out = keys(t, (0, 0), (.24, 1, ease_out), (.42, .92), (1, 0, ease))
        s = b.blend(crouch, b.rest(), keys(t, (0, 0), (.2, 1), (1, 1)))
        s.hips = s.hips + V(0, (.10 * np.sin(np.pi * min(1, t / .42))) * h, .46 * h * out)
        b.nod(s, 'hips', x=-13 * keys(t, (0, 0), (.16, 1), (.42, -.4), (1, 0)))
        b.nod(s, 'neck', x=keys(t, (0, 0), (.16, -20), (.26, 22, ease_in), (.5, 12), (1, 0)))
        b.nod(s, 'head', x=keys(t, (0, 0), (.16, -18), (.26, 16, ease_in), (.5, 4), (1, 0)), z=12 * keys(t, (.24, 0), (.34, 1), (.46, -1), (.58, 0)))
        for k in (0, 1):
            s.feet[k] = V(0, .34 * h * np.sin(np.pi * min(1, t / .30)), (.62 - .10 * k) * h * out)
            s.paws[k] = rot(34 * np.sin(np.pi * min(1, t / .30)))
        for k in (2, 3):
            s.feet[k] = V(0, .12 * h * np.sin(np.pi * np.clip((t - .10) / .35, 0, 1)), .20 * h * keys(t, (.1, 0), (.42, 1), (1, 0)))
        tail(s, -26 * out)
        ears(s, 44 * (1 - .6 * t))
        return show(s, keys(t, (0, 20), (.16, 40), (.25, 2, ease_in), (.6, 6), (1, 3)))

    def hit(t):
        s = b.take('Idle_HitReact_Left', min(1, t * 1.05), 1.2, .9)
        e = np.sin(np.pi * min(1, t * 1.2))
        b.nod(s, 'neck', y=16 * e, x=-8 * e)
        ears(s, 40 * e)
        return show(s, 18 * e)

    def stagger(t):
        """What it wore torn off: thrown back, then swaying on its feet and shaking its head until it has it back."""
        out = keys(t, (0, 0), (.10, 1, ease_out), (.72, .8), (1, 0, ease))
        s = b.blend(b.rest(), crouch, .55 * out)
        jolt = keys(t, (0, 0), (.09, 1, ease_out), (.26, 0, ease))
        s.hips = s.hips + V(.07 * h * wave(t, 2) * out, 0, -.14 * h * jolt)
        b.nod(s, 'hips', y=6 * wave(t, 2) * out, z=7 * wave(t, 2, .1) * out)
        b.nod(s, 'neck', x=-30 * jolt + 16 * out)
        b.nod(s, 'head', x=-20 * jolt, y=26 * wave(t, 6) * keys(t, (.30, 0), (.42, 1), (.70, 1), (.82, 0)), z=9 * wave(t, 2, .2) * out)
        ears(s, 46 * out)
        return show(s, 24 * out)

    def death(t):
        s = b.take('Death', min(1, t * 1.02), 1.0, 1.0)
        return show(s, 14 * ease(t))
    soles = np.array([A for n in ('hand_L', 'hand_R', 'foot_L', 'foot_R') for A in (r.at(n) * [1, 0, 1],)] + [at_(s_ * .15, .80, z) for s_ in (1, -1) for z in (-.4, 0, .25)] + [at_(s_ * .10, 1.1, .62) for s_ in (1, -1)])
    bones = ['hand_L', 'hand_R', 'foot_L', 'foot_R'] + ['hips', 'spine', 'chest'] * 2 + ['head'] * 2
    return [bake(r, 'idle', 4.0, glad_idle if L.sweet else idle, loop=True), bake(r, 'walk', .84, walk, loop=True), bake(r, 'run', .48, run, loop=True), bake(r, 'windup', .5, windup),
            bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', .8, b.grounded(death, (soles, bones))),
            *([bake(r, 'stagger', 1.6, stagger)] if hasattr(L, 'worn') else []),
            *([bake(r, 'joy', 1.1, joy, loop=True), bake(r, 'howl', .9, howl)] if L.sweet else [])]


__all__ = ['FINE', 'make_wolf', 'look', 'matter', 'grain', 'back', 'curve', 'ball']
