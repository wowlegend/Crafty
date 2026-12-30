"""The Lynx line: an ice kitten, the hunter it grows into, and the lord of the high snow. White plush under a glacier-blue
saddle with darker rosettes, honey eyes, and ice where a lynx has black hair: the tufts of the ears first, then the cheeks, at last
a mane of shards like a frozen sun. One cat at three ages (`STAGES`), each laid out in its own metres."""
from types import SimpleNamespace as NS

import numpy as np
from scipy.spatial.transform import Rotation

from _beast import Beast
from _ice import DEEP_ICE, FROST, ICE, PALE_ICE, Ice, eyes, shut, spots
from build import Character
from fur import Fur
from rig import bake, ease, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, both, cone, curve, ell, noise, plane, rot

SNOW, MIST, SKY, MARK = '#FCFEFF', '#D3E8FC', '#86BDF4', '#3F74CC'   # under, side, back, markings
FACE, CROWN = '#FDFEFF', '#8CC0F5'                                    # the face's short hair
PINK, NOSE, MAW, TONGUE = '#F7A3BC', '#EE7F9F', '#7A2F4A', '#F08CA0'
IRIS, BRIGHT, DEEP = '#FFC53A', '#FFF19A', '#F08A1C'
MATTER = {SNOW: 'down', MIST: 'down', SKY: 'down', MARK: 'down', FACE: 'down', CROWN: 'down', PINK: 'skin', NOSE: 'leather', MAW: 'flesh', TONGUE: 'flesh',
          IRIS: 'wet', BRIGHT: 'wet', DEEP: 'wet', '#20294A': 'wet', '#0B0D18': 'wet', DEEP_ICE: 'ice', ICE: 'ice', PALE_ICE: 'ice', FROST: 'ice', '*': 'down'}  # the coat is the hair; the skin beneath it stays light
FINE = {'head': .6, 'ears': .6, 'paws': .6, 'nose': .5, 'jaw': .5}
DEPTH = .14
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}

# J: joints of the left side and the middle. q: trunk radii at hips, waist, chest. leg: thigh, hock, arm, wrist. H: half the skull's width, C its middle.
STAGES = {
    1: NS(name='creature-frostkit', H=.178, C=(0, .575, .235), q=(.128, .124, .132), leg=(.070, .040, .058, .042), paw=.062, sweet=1.0, ear=1.0, tuft=.17, tail=(.040, .062, .078, .080, .058),
          J=dict(hips=(0, .300, -.165), spine=(0, .310, -.045), chest=(0, .315, .080), neck=(0, .390, .150), head=(0, .465, .185), shoulder=(.072, .265, .105), elbow=(.080, .165, .070),
                 wrist=(.084, .048, .100), hip=(.076, .280, -.165), knee=(.098, .185, -.105), hock=(.094, .115, -.205), paw=(.092, .046, -.160)),
          TAIL=[(0, .350, -.255), (0, .395, -.360), (0, .495, -.425), (0, .615, -.435), (0, .720, -.395)], tip=(0, .795, -.340), coat=1.0, cheek=1.0, count=960, mz=1.0, tilt=-5, size=.42, look=.30,
          walk=(1.10, .56), run=(3.4, .40), lids=.06, bloom=0),
    2: NS(name='creature-rimelynx', H=.180, C=(0, .985, .500), q=(.150, .140, .168), leg=(.112, .054, .076, .053), paw=.082, sweet=.45, ear=1.18, tuft=.27, tail=(.044, .066, .080, .080, .056),
          J=dict(hips=(0, .665, -.360), spine=(0, .665, -.090), chest=(0, .665, .190), neck=(0, .775, .330), head=(0, .880, .425), shoulder=(.088, .600, .240), elbow=(.096, .385, .165),
                 wrist=(.098, .064, .235), hip=(.090, .630, -.360), knee=(.122, .400, -.230), hock=(.112, .225, -.445), paw=(.110, .058, -.375)),
          TAIL=[(0, .705, -.500), (0, .710, -.640), (0, .790, -.750), (0, .920, -.800), (0, 1.050, -.780)], tip=(0, 1.140, -.715), coat=1.0, cheek=1.12, mz=1.18, tilt=6, count=980, size=.75, look=.55,
          walk=(1.30, .74), run=(4.0, .46), lids=.25, bloom=1),
    3: NS(name='creature-glacimane', H=.262, C=(0, 1.400, .745), q=(.255, .240, .315), leg=(.180, .078, .128, .084), paw=.140, sweet=.10, ear=1.02, tuft=.24, tail=(.070, .096, .110, .108, .074),
          J=dict(hips=(0, 1.000, -.500), spine=(0, 1.020, -.110), chest=(0, 1.040, .300), neck=(0, 1.170, .500), head=(0, 1.280, .640), shoulder=(.165, .930, .370), elbow=(.180, .580, .255),
                 wrist=(.180, .108, .365), hip=(.150, .950, -.500), knee=(.200, .610, -.310), hock=(.185, .350, -.640), paw=(.180, .098, -.530)),
          TAIL=[(0, 1.070, -.720), (0, 1.060, -.900), (0, 1.160, -1.050), (0, 1.330, -1.110), (0, 1.500, -1.080)], tip=(0, 1.620, -.990), coat=1.05, cheek=1.05, mz=1.42, tilt=12, count=1400, size=1.15, look=.85,
          walk=(1.40, 1.0), run=(4.5, .56), lids=.27, bloom=2),
}


TABBY = 4   # a village cat: the same bones at a cat's own size, with no ice on it anywhere
STAGES[TABBY] = NS(
    name='pet-cat', H=.0840, C=(0, .4060, .2420), q=(.0740, .0730, .0730), leg=(.0500, .0225, .0340, .0215), paw=.0290, sweet=.40, ear=.92, tuft=0, tail=(.0210, .0225, .0215, .0200, .0160),
    J=dict(hips=(0, .290, -.190), spine=(0, .288, -.050), chest=(0, .280, .095), neck=(0, .338, .165), head=(0, .378, .208), shoulder=(.0430, .250, .115), elbow=(.0470, .152, .078),
           wrist=(.0470, .0260, .104), hip=(.0430, .268, -.188), knee=(.0530, .168, -.124), hock=(.0500, .094, -.232), paw=(.0490, .0240, -.196)),
    TAIL=[(0, .318, -.255), (0, .338, -.345), (0, .398, -.410), (0, .486, -.436), (0, .572, -.420)], tip=(0, .640, -.380), coat=.80, cheek=.80, mz=.94, tilt=4, count=1000, size=.34, look=.30,
    walk=(.62, .52), run=(2.6, .36), lids=.22, bloom=0, paint=('#FFF4E2', '#EDA35C', '#D5782F', '#9A4A1C', '#FFF1DC', '#DB8238'))

MANE = {'mane0': 15, 'mane1': 90, 'mane2': 165, 'mane3': 235, 'mane4': 305}   # which way each part of the lord's mane stands


def grain_of(P):
    J = {k: V(v) for k, v in P.J.items()}

    def grain(p):
        """Back along the trunk, down the legs, out from the nose over the face, along the tail."""
        x, y, z = p.T
        w = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1)[:, None]  # noqa: E731
        H, C = P.H, V(P.C)
        side = np.clip(np.abs(x) / (P.q[0] * .8), 0, 1)
        d = np.stack([0 * x, -.30 - .55 * side, -1 + .25 * side], 1)
        leg = w(J['shoulder'][1] * .95, J['elbow'][1] * 1.0, y) * w(P.TAIL[0][2], P.TAIL[0][2] + .02, z)
        d = d * (1 - leg) + leg * [0, -1, -.12]
        chest = w(J['chest'][2] + P.q[2] * .4, J['chest'][2] + P.q[2] * .9, z) * (1 - w(C[1] - H * .5, C[1] - H * .2, y)) * (1 - leg)
        d = d * (1 - chest) + chest * np.stack([.35 * np.sign(x), -1 + 0 * x, .10 + 0 * x], 1)
        # The tail: along its own curve.
        T = np.array([*P.TAIL, P.tip])
        near = np.argmin(((p[:, None] - (T[:-1] + T[1:]) / 2) ** 2).sum(2), 1)
        t = w(P.TAIL[0][2] - .01, P.TAIL[0][2] - .05 * P.H / .178, z)
        d = d * (1 - t) + t * (T[1:] - T[:-1])[near] / np.linalg.norm(T[1:] - T[:-1], axis=1)[near][:, None]
        q = (p - C) / H
        face = np.clip(1.6 - np.linalg.norm(q, axis=1), 0, .3)[:, None] / .3 * w(-.9, -.5, q[:, 2]) * w(-1.05, -.85, q[:, 1])
        out = np.stack([q[:, 0] * 1.3, (q[:, 1] + .30) * .9, -.55 + 0 * x], 1)
        return d * (1 - face) + face * out
    return grain


def lynx(stage):
    P = STAGES[stage]
    SNOW, MIST, SKY, MARK, FACE, CROWN = P.paint if stage == TABBY else (globals()[k] for k in ('SNOW', 'MIST', 'SKY', 'MARK', 'FACE', 'CROWN'))
    J, H, C, S = P.J, P.H, V(P.C), stage
    k_, u = P.sweet, P.q[2] / .124                 # how childlike it is; its size over the kitten's
    m = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731
    fore = lambda x, y, z: m(x * (1 + .35 * (P.mz - 1)), y, z if z < .7 else .7 + (z - .7) * P.mz)  # noqa: E731    on the muzzle
    e_at, e_r, e_R = m(.450, -.045, .705), H * V(.298, .305, .303) * (.80 + .20 * k_), rot(-4, 15, P.tilt)
    ear0 = m(.63, .60, -.10)
    ear_d = V(.40, 1.0, -.02) / np.linalg.norm([.40, 1, -.02])
    ear1 = ear0 + ear_d * H * 1.02 * P.ear

    mane = C + H * V(0, -.06, -.56)

    def extra(r):
        r.joint('lid_L', 'head', e_at, sym=True)
        if S == 3:                                                     # the mane rattles, a quarter at a time
            for n, a in MANE.items():
                r.joint(n, 'neck', mane + H * .9 * V(np.cos(np.radians(a)), np.sin(np.radians(a)), 0))
                r.springs.append((n, .80, .12, 0))
    b = Beast('wolf', J['hips'], J['spine'], J['chest'], J['neck'], J['head'], J['shoulder'], J['elbow'], J['wrist'], J['hip'], J['knee'], J['hock'], J['paw'],
              jaw=m(0, -.42, .30), ear=m(.60, .55, -.10), tail=P.TAIL, extra=extra)
    r = b.rig
    A = r.at
    r.springs += [(f'tail{i}', .50 - .05 * i, .30, 1) for i in range(2, 5)]

    # --- The head.
    head = Shell('head', H * .040, 2300, soft=H * .10, edge=H * .04, ao=.7)
    head.add(ell(m(0, .08, 0), H * V(1.06, .92, .94)), CROWN, 'head', 0)
    head.add(ell(m(0, .30, .24), H * V(.80, .60, .68)), CROWN, 'head', H * .3)
    head.add(ell(m(.60, -.34, .16), H * V(.50, .46, .56)), FACE, 'head', H * .3, sym=True)
    head.add(ell(fore(.165, -.385, .94), H * V(.235, .185, .22) * V(1 + .35 * (P.mz - 1), 1, P.mz)), FACE, 'head', H * .10, sym=True)
    head.add(cone(m(0, .02, .78), fore(0, -.22, 1.06), H * .21, H * .13), FACE, 'head', H * .22)
    if S in (2, 3):                                                                                    # a grown one's brow, over the eye
        head.add(cone(m(.20, .20, .90), m(.74, .32, .62), H * .11 * P.mz, H * .10), CROWN, 'head', H * .12, sym=True)
    for (x0, y0, z0), (x1, y1, z1), w, c in (((.80, -.10, .16), (1.30, -.16, -.16), .20, CROWN), ((.76, -.34, .22), (1.34, -.56, -.06), .24, FACE), ((.62, -.60, .26), (1.02, -1.00, .06), .22, FACE), ((.36, -.72, .30), (.52, -1.12, .16), .18, FACE)):
        a, d = m(x0, y0, z0), m(x1 * P.cheek, y1 * P.cheek, z1)                                     # the lynx's beard of cheeks
        head.add(curve([a, (a + d) / 2 + H * V(.02, .10, .02), d], (H * w, H * w * .86, H * w * .10), 5, ((.25, 0, 1), .55)), c, 'head', H * .10, sym=True)
        head.paint(ball(d, H * .17), MARK if S in (2, 3) else CROWN if S == TABBY else SKY, H * .16, sym=True)
    head.cut(ell(e_at + V(0, 0, H * .06), e_r * V(1.06, 1.05, 1.0), e_R), H * .05, FACE if S == TABBY else '#C4D6F4', sym=True)
    # The mask: white below, blue over the crown to a point between the eyes, white over each eye.
    head.paint(both(ell(m(0, -.42, .9), H * V(1.30, .92, 1.25)), plane(m(0, 0, -.05), (0, 0, -1))), FACE, H * .12)
    head.paint(cone(m(0, .85, .75), m(0, .06, 1.0), H * .36, H * .06), CROWN, H * .10)
    head.paint(ell(m(.45, .43, .74), H * V(.19, .10, .30), rot(0, 0, 14)), FACE, H * .06, sym=True)
    for x, y0, y1, w in ((0, 1.02, .46, .065), (.23, .98, .56, .055), (.44, .90, .62, .045)):       # stripes up the brow
        head.paint(cone(m(x, y0, .35), m(x * .80, y1, .86), H * w, H * w * .4), MARK, H * .035, sym=x > 0)
    for y, z, q in ((-.20, .62, .055), (-.44, .56, .050)):                                             # and back across the cheeks
        head.paint(cone(m(.74, y, z), m(1.12, y - .16, z - .42), H * q * .5, H * q * 1.2), MARK, H * .035, sym=True)
    head.cut(ell(fore(0, -.535, .74), H * V(.235, .060, .30) * V(1 + .35 * (P.mz - 1), 1, P.mz)), H * .02, MAW)
    head.cut(curve([fore(.02, -.500, 1.17), fore(.13, -.555, 1.10), fore(.28, -.540, .96), fore(.39, -.455, .84)], (H * .024, H * .026, H * .022, H * .010), 6), H * .02, MAW, sym=True)
    head.cut(cone(fore(0, -.30, 1.20), fore(0, -.50, 1.17), H * .020, H * .026), H * .02, NOSE)
    jaw = Shell('jaw', H * .034, 420, soft=H * .06, edge=H * .03, ao=.6)
    jaw.add(ell(fore(0, -.560, .73), H * V(.225, .120, .33) * V(1 + .35 * (P.mz - 1), 1, P.mz)), FACE, 'jaw', 0)
    jaw.cut(plane(m(0, -.535, 0), (0, -1, 0)), H * .02, MAW)
    jaw.add(ell(fore(0, -.540, .78), H * V(.130, .035, .20) * V(1 + .35 * (P.mz - 1), 1, P.mz)), TONGUE, 'jaw', H * .02)
    nose = Shell('nose', H * .024, 260, ao=.3, edge=H * .02)
    nose.add(ell(fore(0, -.225, 1.165), H * V(.135, .078, .075) * (.4 + .6 * P.mz)), NOSE, 'head', 0)
    nose.add(ell(fore(0, -.285, 1.170), H * V(.060, .070, .060)), NOSE, 'head', H * .05)
    face = eyes(A, e_at, e_r, e_R, *(('#A8C84A', '#E4F0A0', '#5E8A2C') if S == TABBY else (IRIS, BRIGHT, DEEP)), '#F6E2C8' if S == TABBY else CROWN, H, lids=P.lids, slit=.92 if stage == 1 else .72,
                **(dict(lid_ao=0, lash=.24) if S == TABBY else {}))        # it sleeps: a lid the shade of its brow was an eye wide open

    ears = Shell('ears', H * .036, 900, soft=H * .1, edge=H * .03)
    fl = ((.36, 0, 1), .36)
    mid = ear0 + (ear1 - ear0) * .52 + V(H * .05, 0, 0)
    ears.add(cone(ear0, mid, H * .44, H * .30, flat=fl), CROWN, 'ear_L', 0, sym=True)
    ears.add(cone(mid, ear1, H * .30, H * .075, flat=fl), CROWN, 'ear_L', H * .06, sym=True)
    ears.cut(cone(ear0 + H * V(.05, .10, .27), ear1 + H * V(-.03, -.22, .13), H * .31, H * .06, flat=fl), H * .04, PINK, sym=True)
    ears.paint(ball(ear1, H * (.30 if S < 3 else .62)), MARK, H * .16, sym=True)

    # --- Trunk and legs.
    q0, q1, q2 = P.q
    k = .07 * u
    LOW = MIST if S == TABBY else SNOW
    s = Shell('body', .0105 * u, 2700, soft=.035 * u, edge=.016 * u)
    s.add(ell(A('hips') + V(0, 0, -.015) * u, q0 * V(1.0, 1.04, 1.08)), MIST, 'hips', 0)
    s.add(cone(A('hips'), A('spine'), q0 * .96, q1, flat=((1, 0, 0), .95)), MIST, 'spine', k)
    s.add(cone(A('spine'), A('chest'), q1, q2 * .98, flat=((1, 0, 0), .94)), MIST, 'chest', k)
    s.add(ell(A('chest') + V(0, .005, .030) * u, q2 * V(.98, 1.06, 1.0)), MIST, 'chest', k)
    s.add(cone(A('chest') + V(0, .03, .04) * u, A('head'), q2 * .84, q2 * .74), MIST, 'neck', k)
    l0, l1, l2, l3 = P.leg
    s.add(ell((A('thigh_L') + A('shin_L')) / 2 + V(-.006, .012, -.012) * u, l0 * V(.86, 1.30, 1.18)), MIST, 'thigh_L', k * .7, sym=True)
    s.add(cone(A('shin_L'), A('hock_L'), l0 * .70, l1), MIST, 'shin_L', k * .5, sym=True)
    s.add(cone(A('hock_L'), A('foot_L'), l1, l1 * .98), LOW, 'hock_L', k * .4, sym=True)
    s.add(cone(A('arm_L') + V(-.004, 0, 0) * u, A('fore_L'), l2 * 1.12, l2 * .92), MIST, 'arm_L', k * .7, sym=True)
    s.add(cone(A('fore_L'), A('hand_L'), l2 * .88, l3), LOW, 'fore_L', k * .5, sym=True)
    top = lambda p: V(A('spine')[0], A('spine')[1], 0)[1]  # noqa: E731
    y0 = top(None)
    s.paint(Prim(lambda p: (y0 + .30 * q1 - p[:, 1]) + .25 * q1 * noise(p, .8 * q1, 4), (0, 0, 0), 99), SKY, q1 * .9)
    s.paint(Prim(lambda p: p[:, 1] - (y0 - .50 * q1), (0, 0, 0), 99), SNOW, q1 * .7) if S != TABBY else s.paint(both(Prim(lambda p: p[:, 1] - (y0 - .78 * q1), (0, 0, 0), 99), cone(A('hips') - V(0, q1, 0), A('chest') - V(0, q2 * .9, 0), q1 * .75, q1 * .8)), SNOW, q1 * .3)
    s.paint(ell(A('chest') + V(0, -.01, .13) * u, q2 * V(.72, 1.2, .62)), SNOW, q2 * .4)
    if S == TABBY:                                                     # a tabby's bars, from the spine down either flank
        bars = lambda p: np.maximum(.30 - np.sin((p[:, 2] + .35 * np.abs(p[:, 1] - y0) + .010 * noise(p, .05, 5)) * 2 * np.pi / .052), (y0 - .75 * q1 - p[:, 1]) * 30) * .009  # noqa: E731
        s.paint(both(Prim(bars, (0, 0, 0), 99), plane(A('chest') + V(0, 0, .3 * q2), (0, 0, 1))), MARK, .010, .85)
        for n, a, b_ in (('arm', 'fore_L', 'hand_L'), ('leg', 'shin_L', 'hock_L')):
            s.paint(both(Prim(lambda p: .25 - np.sin(p[:, 1] * 2 * np.pi / .034), (0, 0, 0), 99), cone(A(a), A(b_), l2 * 1.6, l2 * 1.3)), MARK, .006, .55, sym=True)
        s.paint(Prim(lambda p: p[:, 1] - .062 - .010 * noise(p, .03, 7), (0, 0, 0), 99), SNOW, .006)
    else:
        s.paint(spots(q1 * .62, 7, .30, lambda p: np.maximum(y0 - .05 * q1 - p[:, 1], p[:, 2] - A('chest')[2] - .4 * q2)), MARK, q1 * .10, .92)
    for t in ((.35, .70) if S < 3 else ()):                                                                                 # bands round the arms
        a = A('fore_L') * (1 - t) + A('hand_L') * t
        s.paint(both(Prim(lambda p, a=a: np.abs(p[:, 1] - a[1]) - .010 * u, a, 99), ball(a, l2 * 2)), SKY, .012 * u, .9, sym=True)

    paws = Shell('paws', P.paw * .095, 1300, soft=.008 * u, edge=.004 * u)
    for n in ('hand_L', 'foot_L'):
        c, w = A(n) * [1, 0, 1], P.paw * (1.0 if n == 'hand_L' else .94)
        paws.add(ell(c + w * V(0, .62, .12), w * V(.92, .66, 1.02)), SNOW, n, 0, sym=True)
        for x, z in ((-.62, .72), (-.22, 1.02), (.24, 1.02), (.64, .70)):
            paws.add(ell(c + w * V(x, .42, z), w * V(.27, .38, .36)), SNOW, n, w * .16, sym=True)
    paws.keep(plane((0, .002, 0), (0, -1, 0)), .004)

    tail = Shell('tail', P.tail[0] * .20, 620, soft=.03 * u, edge=.018 * u)
    T = [*P.TAIL, P.tip]
    for i in range(5):
        a = V(T[i]) + (V(0, -.02, .05) * u if i == 0 else 0)
        tail.add(cone(a, T[i + 1], P.tail[i], P.tail[i + 1] if i < 4 else P.tail[4] * .45), SKY if i < 3 or S == TABBY else SNOW, f'tail{i}', .03 * u)
    for i, w in ((1, .5), (2, .45), (3, .3)):
        c = V(T[i]) * (1 - w) + V(T[i + 1]) * w
        d = V(T[i + 1]) - V(T[i])
        d /= np.linalg.norm(d)
        tail.paint(Prim(lambda p, c=c, d=d: np.abs((p - c) @ d) - .013 * u, c, 99), MARK, .012 * u, .9)

    # --- Ice: the tufts of the ears, the end of the tail.
    ice = None if S == TABBY else Ice('ice', H * .036, (1000, 1700, 1700)[S - 1], edge=H * .02)
    if ice:
        ice.grow('ear_L', ear1, ear_d + V(.05, 0, -.10), P.tuft, H * .085, 10, tip=.72, sym=True)
        ice.grow('ear_L', ear1 - ear_d * H * .10 + V(H * .07, 0, 0), ear_d + V(.55, 0, -.05), P.tuft * .52, H * .055, 40, tip=.7, sym=True)
        d = V(P.tip) - V(T[4])
        d /= np.linalg.norm(d)
        for (x, z), ln, w in (((0, 0), .15, .026), ((.55, -.25), .105, .020), ((-.50, .15), .11, .020), ((.10, .60), .085, .017)):
            ice.grow('tail4', V(P.tip) - d * .012 * u, d + V(x, 0, z), ln * u, w * u, 60 * x, tip=.55)

    if S in (2, 3):                                                    # claws, and a ridge of shards down the back
        for n in ('hand_L', 'foot_L'):
            c, w = A(n) * [1, 0, 1], P.paw
            for x, z in ((-.62, 1.02), (-.22, 1.32), (.24, 1.32), (.64, 1.00)):
                ice.add(cone(c + w * V(x, .30, z - .04), c + w * V(x * 1.05, .07, z + .26), w * .10, w * .018), ICE, n, 0, sym=True)
        spine = [V(0, A('hips')[1] + q0 * 1.0, A('hips')[2]), V(0, A('spine')[1] + q1 * .98, A('spine')[2]), V(0, A('chest')[1] + q2 * 1.02, A('chest')[2] - .3 * q2)]
        n = 6 if S == 3 else 3
        for i in range(n):
            t = i / (n - 1) * 2
            j = min(int(t), 1)
            p = spine[j] * (1 - t + j) + spine[j + 1] * (t - j)
            g = (.30 + .70 * i / (n - 1)) * (1 if S == 3 else .50)
            for x, l in ((0, 1.0), (.055 * (-1) ** i, .60)):
                ice.grow(('hips', 'spine', 'chest')[round(t)], p + V(x, -.012, .03 * (x != 0)), (x * 7 * g, 1, -.85), .27 * g * l, .042 * g * (1 if x == 0 else .8), 40 * i, tip=.5, sink=.35)
    if S == 2:                                                         # the first shards of a mane, behind the cheeks
        for a, l in ((8, 1.05), (-14, 1.45), (-36, 1.25), (-60, .90), (30, .70)):
            u_ = V(np.cos(np.radians(a)), np.sin(np.radians(a)), -.55)
            ice.grow('head', m(0, -.14, -.12) + H * .86 * u_ * V(1, 1, .4), u_, .15 * l, .019 + .006 * l, a, tip=.6, flat=.6, sym=True)
    sh = [head, jaw, nose, *face, ears, s, paws, tail, *([ice] if ice else [])]

    if S == 3:
        # The mane: three rows, each shard broad as a blade, the longest behind.
        rng = np.random.default_rng(5)
        halo = Ice('mane', H * .040, 3000, edge=H * .02, soft=.02)
        for row, (count, r0, ln, back, z, w, base, mid_) in enumerate(((15, .95, .62, -.46, -.08, .062, DEEP_ICE, ICE), (14, .98, .43, -.22, .06, .052, DEEP_ICE, ICE), (13, 1.0, .25, .02, .17, .040, ICE, PALE_ICE))):
            for i in range(count):
                a = 90 + (i + .5 * (row % 2) + rng.uniform(-.16, .16)) * 360 / count
                c_, s_ = np.cos(np.radians(a)), np.sin(np.radians(a))
                l = ln * (1 + .16 * s_ - .20 * max(0, -s_)) * rng.uniform(.84, 1.14)  # noqa: E741
                bone = min(MANE, key=lambda n: abs((a - MANE[n] + 180) % 360 - 180))
                halo.grow(bone, mane + V(0, 0, z) + H * r0 * V(c_, s_, 0), (c_, s_, back), l, w * rng.uniform(.85, 1.15), rng.uniform(0, 60), tip=.55, flat=.62, base=base, mid=mid_)
        sh.append(halo)

    # --- The coat.
    def long(p, w):
        g = lambda *n: sum(w[x] for x in n if x in w)  # noqa: E731
        out = .046 * g('hips', 'spine') + .058 * g('chest') + .066 * g('neck', 'head') + .040 * g('thigh_L', 'thigh_R') + .034 * g('arm_L', 'arm_R') + .022 * g('shin_L', 'shin_R', 'fore_L', 'fore_R')
        out = out + .016 * np.clip((A('chest')[2] + .02 - p[:, 2]) / .02, 0, 1) * 0 + .018 * np.clip((p[:, 2] - A('chest')[2]) / (q2 * .7), 0, 1) * g('chest', 'neck')
        return out * P.coat * 1.12 * u * np.clip((p[:, 1] - P.paw * .9) / (P.paw * .9), 0, 1)

    def ruff(p, w):
        x, y, z = ((p - C) / H).T
        cheek = np.clip((np.abs(x) - .55) / .35, 0, 1) * np.clip((.42 - z) / .35, 0, 1) * np.clip((.45 - y) / .3, 0, 1)
        crown = np.clip((.15 - z) / .4, 0, 1)
        return H * (.44 * cheek + .20 * crown * (1 - cheek)) * P.coat * (np.linalg.norm((p - C) / H, axis=1) < 1.16)
    lay = grain_of(P)
    comb = lambda p, w: lay(p)  # noqa: E731
    pale = lambda c: np.clip(c * 1.10 + .03, 0, 1)  # noqa: E731
    n = P.count
    sh += [Fur('coat', s, n, long, comb, width=.66, lift=24, droop=22, seed=1, tip=pale),
           Fur('ruff', head, int(n * .20), ruff, comb, width=.56, lift=28, droop=24, seed=2, tip=pale),
           Fur('brush', tail, int(n * .26), lambda p, w: .060 * u * P.coat + 0 * p[:, 0], comb, width=.62, lift=20, droop=16, seed=3, tip=pale),
           Fur('down', ears, int(n * .05), lambda p, w: H * .30 * (p[:, 2] > ear0[2] + H * .02) * (p[:, 1] < ear0[1] + H * .55), lambda p, w: np.stack([.5 * np.sign(p[:, 0]), 1 + 0 * p[:, 0], .3 + 0 * p[:, 0]], 1), width=.34, lift=34, droop=6, seed=4, tip=lambda c: 0 * c + .95)]
    big = 1.15 if S == TABBY else 1.0          # a little over life, to be seen from behind a hero
    ex = {'walkMps': round(P.walk[0] * big, 3), 'runMps': round(P.run[0] * big, 3)}
    return Character(P.name, r, sh, moves(b, P), scale=big, lift=0 if S == TABBY else -.6, size=P.size, extras=ex)


def moves(b, P):
    r, h, S = b.rig, b.h, P.sweet
    TAIL = [V(p) for p in (*P.TAIL, P.tip)]

    def tail(s, up=0.0, amp=0.0, t=0.0, curl=0.0):
        for i in range(5):
            b.nod(s, f'tail{i}', x=up if i == 0 else curl, y=amp * .4 * np.sin(2 * np.pi * (t - .12 * i)), z=amp * np.sin(2 * np.pi * (t - .12 * i)), below=i > 0 or True)
        return s

    def ears(s, both_=0.0, l=0.0, r_=0.0):
        """Positive lays them back."""
        b.nod(s, 'ear_L', x=-both_ - l, z=-.5 * (both_ + l))
        b.nod(s, 'ear_R', x=-both_ - r_, z=.5 * (both_ + r_))
        return s

    def show(s, jaw=0.0, lid=0.0, meta=(0, 0, 0, 0)):
        p = b.pose(s, meta)
        p.rot('jaw', jaw)
        shut(p, rot(-4, 15, P.tilt), P.lids, lid * (1.02 if S == TABBY else .88))
        return p

    def blink(t, *at):
        return max(np.sin(np.pi * np.clip((t - a) / .05, 0, 1)) for a in at)

    def idle(t):
        """Watching a snowflake: the head follows it, tilts, an ear turns; the tail writes its own thoughts."""
        s = b.take('Idle_2_HeadLow', t, .20, 0)
        br = wave(t, 2)
        s.hips = V(.006 * h * wave(t, 1), .010 * h * br, 0)
        look = keys(t, (.0, 0), (.16, 1, ease), (.40, 1), (.52, -.7, ease), (.74, -.7), (.90, 0, ease))
        up = keys(t, (0, 0), (.16, .6, ease), (.40, 1), (.52, .2, ease), (.74, -.3), (.90, 0, ease))
        b.nod(s, 'chest', x=-1.5 * br)
        b.nod(s, 'neck', x=-4 - 4 * up, y=9 * look)
        b.nod(s, 'head', x=3 - 9 * up + 1.5 * br, y=11 * look, z=12 * look * S)
        tail(s, 0, 9, 2 * t, 0)
        ears(s, 2, 22 * keys(t, (.30, 0), (.33, 1), (.39, 0)), 22 * keys(t, (.62, 0), (.65, 1), (.71, 0)))
        return show(s, 0, blink(t, .08, .46, .50 if S > .8 else .46, .88))

    def pad(s, t):
        b.nod(s, 'hips', y=5 * wave(t, 1), z=3 * wave(t, 1, .25))
        b.nod(s, 'chest', y=-5 * wave(t, 1), z=-3 * wave(t, 1, .25))
        b.nod(s, 'neck', x=-3)
        b.nod(s, 'head', x=4 + 3 * wave(t, 2, .2), y=2 * wave(t, 1), z=4 * S * wave(t, 1, .1))
        s.hips = s.hips + V(0, (.020 * S + .004) * h * wave(t, 2), 0)
        tail(s, 0, 11, t)
        ears(s, 4 + 5 * wave(t, 2, .1))

    def bound(s, t):
        b.nod(s, 'neck', x=2)
        b.nod(s, 'head', x=2 - 5 * wave(t, 1, .1))
        for i in range(5):
            b.nod(s, f'tail{i}', x=-(20 if i == 0 else 9) + 7 * wave(t, 1, -.1 * i))
        ears(s, 26 + 6 * wave(t, 1))
        s.hips = s.hips + V(0, .03 * h * wave(t, 1, .02), 0)

    walk = b.gait('Walk', P.walk[0], P.walk[1], .60, .16 * h, .7, None, (0, 0), pad)
    run = b.gait('Gallop', P.run[0], P.run[1], .30, .30 * h, .9, None, (.06 * h, -.02 * h), bound)

    # The pounce: chest to the ground, haunches high and wriggling, then over in one bound.
    crouch = b.rest()
    crouch.hips = V(0, -.10 * h, -.16 * h)
    b.nod(crouch, 'hips', x=15)
    b.nod(crouch, 'neck', x=-4)
    b.nod(crouch, 'head', x=-16)
    ears(crouch, 30)

    def windup(t):
        k = ease_out(t)
        s = b.blend(b.rest(), crouch, k)
        w = np.sin(2 * np.pi * 3.0 * t) * k * (1 - .9 * ease(np.clip((t - .85) / .15, 0, 1)))
        s.hips = s.hips + V(.05 * h * w, 0, 0)
        b.nod(s, 'hips', y=8 * w, z=4 * w)
        b.nod(s, 'chest', y=-8 * w, z=-4 * w)
        tail(s, 14 * k, 14 * k, 2 * t)
        return show(s, 6 * k)

    def strike(t):
        """Both forepaws down on it by a tenth of a second, a bat of one paw, and back."""
        out = keys(t, (0, 0), (.17, 1, ease_out), (.40, .95), (1, 0, ease))
        s = b.blend(crouch, b.rest(), keys(t, (0, 0), (.15, 1), (1, 1)))
        hop = np.sin(np.pi * min(1, t / .20))
        s.hips = s.hips + V(0, (.20 * hop - .10 * out) * h, .50 * h * out)
        b.nod(s, 'hips', x=-20 * hop + 12 * keys(t, (.10, 0), (.2, 1), (.5, .6), (1, 0)))
        b.nod(s, 'neck', x=-10 * hop + 10 * out)
        b.nod(s, 'head', x=8 * out, z=10 * keys(t, (.2, 0), (.35, 1), (.55, -1), (.75, 0)))
        bat = np.sin(np.pi * np.clip((t - .30) / .25, 0, 1))
        for i in (0, 1):
            s.feet[i] = V((-.10 if i == 0 else .10) * h * out, .70 * h * hop + (.28 * h * bat if i == 0 else 0), (.72 + .16 * i) * h * out)
            s.paws[i] = rot(-30 * hop + (30 * bat if i == 0 else 0))
        for i in (2, 3):
            s.feet[i] = V(0, .20 * h * np.sin(np.pi * np.clip((t - .04) / .22, 0, 1)), .34 * h * keys(t, (.04, 0), (.26, 1), (.55, 1), (1, 0)))
        tail(s, -24 * out, 10, 2 * t)
        ears(s, 30 * (1 - t))
        return show(s, keys(t, (0, 6), (.10, 26), (.24, 4), (1, 0)))

    def hit(t):
        s = b.take('Idle_HitReact_Left', min(1, t * 1.05), 1.0, .8)
        e = np.sin(np.pi * min(1, t * 1.2))
        b.nod(s, 'neck', y=14 * e, x=-8 * e)
        ears(s, 40 * e)
        tail(s, -20 * e)
        return show(s, 14 * e, .8 * e)

    def joy(t):
        """Leaning into the hand: it presses up on its toes, eyes shut, kneads the ground and rolls its cheek round."""
        s = b.rest()
        kn = wave(t, 2)
        s.hips = V(.03 * h * wave(t, 1), .02 * h * abs(kn), .03 * h * wave(t, 1, .25))
        b.nod(s, 'hips', x=5, y=5 * wave(t, 1), z=3 * wave(t, 1))
        b.nod(s, 'chest', y=-5 * wave(t, 1))
        b.nod(s, 'neck', x=-12 + 5 * wave(t, 1, .25), y=5 * wave(t, 1))
        b.nod(s, 'head', x=-10 + 6 * wave(t, 1, .25), y=8 * wave(t, 1), z=20 * wave(t, 1, .08))
        for i in (0, 1):
            f = max(0, wave(t, 2, .5 * i))
            s.feet[i] = V(0, .16 * h * f, .05 * h * f)
            s.paws[i] = rot(24 * f)
        tail(s, 6, 14, 2 * t, 2)
        ears(s, 12 + 6 * wave(t, 2))
        return show(s, 7 + 4 * wave(t, 2), .97)

    def lay(s, *ways):
        """Each joint of the tail along a way of its own, in the world: a cat puts its tail where it likes."""
        for i, w in enumerate(ways):
            a, w = TAIL[i + 1] - TAIL[i], V(w)
            s.turns[f'tail{i}'] = Rotation.align_vectors([w / np.linalg.norm(w)], [a / np.linalg.norm(a)])[0].as_matrix()
        return s

    def seated(t, lift=0.0):
        """On its haunches, forepaws together, its tail round its feet."""
        s = b.rest()
        br = wave(t, 2)
        s.hips = V(0, -.600 * h + .004 * h * br, .16 * h)
        b.nod(s, 'hips', x=-50)
        b.nod(s, 'spine', x=-4)
        b.nod(s, 'chest', x=10 + 1.2 * br)
        b.nod(s, 'neck', x=8)
        b.nod(s, 'head', x=34)
        for i, sg in ((0, 1), (1, -1)):
            s.feet[i] = V(-.05 * h * sg, 0, -.10 * h)
        for i, sg in ((2, 1), (3, -1)):
            s.feet[i] = V(.10 * h * sg, .075 * h, .56 * h)
        k = wave(t, 1, .1)
        lay(s, (.5, -.34, -.75), (.95, -.02, -.25), (.75, 0, .65), (.10, .03, 1), (-.65, .10 + .25 * max(0, k), .75))
        return s
    FOLD = (0, 0, -62, -62)

    def sit(t):
        s = seated(t)
        look = keys(t, (0, 0), (.10, 1, ease), (.34, 1), (.44, -.8, ease), (.70, -.8), (.84, .1, ease), (1, 0))
        b.nod(s, 'neck', y=12 * look)
        b.nod(s, 'head', y=16 * look, z=5 * look, x=-3 * abs(look))
        ears(s, 0, 24 * keys(t, (.20, 0), (.22, 1), (.27, 0)), 24 * keys(t, (.55, 0), (.57, 1), (.62, 0)))
        return show(s, 0, max(blink(t, .06, .47, .86), .35 * keys(t, (.62, 0), (.72, 1), (.80, 0))), FOLD)

    def groom(t):
        """A paw to its tongue, four licks, and over the ear with it."""
        s = seated(t)
        up = keys(t, (0, 0), (.10, 1, ease), (.88, 1), (1, 0, ease))
        rub = keys(t, (.50, 0), (.58, 1, ease), (.66, .2, ease), (.74, 1, ease), (.84, 0, ease))
        lick = max(0, wave(t, 9)) * up * (t < .52)
        s.feet[0] = s.feet[0] * (1 - up) + up * V(-.10 * h + .05 * h * rub, .84 * h + (.10 * lick + .42 * rub) * h, .10 * h - .06 * h * rub)
        s.paws[0] = rot(64 * up, 0, 30 * up)
        s.hips = s.hips + V(-.03 * h * up, 0, 0)
        b.nod(s, 'neck', x=16 * up, y=6 * up)
        b.nod(s, 'head', x=(20 - 9 * lick) * up - 6 * rub, y=10 * up - 26 * rub, z=-12 * up - 22 * rub)
        ears(s, 8 * up, 30 * rub)
        return show(s, 9 * lick + 3 * up * (1 - rub), .85 * up, FOLD)

    def sleep(t):
        """Curled round in the warm, its nose under its tail; a side that rises and falls, an ear that hears you."""
        s = b.rest()
        br = wave(t, 2)
        s.hips = V(.05 * h, -.660 * h, .28 * h)
        b.nod(s, 'hips', x=2, y=-34, z=14)
        b.nod(s, 'spine', y=38)
        b.nod(s, 'chest', x=4 - 1.6 * br, y=44)
        b.nod(s, 'neck', x=28, y=46)
        b.nod(s, 'head', x=14, y=30, z=26)
        for i, (x, z) in enumerate(((.62, -.10), (.72, -.42), (.55, .95), (.80, .60))):
            s.feet[i] = V(x * h, (.02 if i < 2 else .12) * h, z * h)
        lay(s, (.85, -.42, -.30), (.95, -.12, .30), (.62, -.02, .80), (.12, .02, 1), (-.45, .06 + .05 * br, .90))
        ears(s, 6, 26 * keys(t, (.60, 0), (.62, 1), (.68, 0)))
        return show(s, 0, 1.0, (0, 0, -70, -70))

    if P is STAGES[TABBY]:
        return [bake(r, 'idle', 5.2, idle, loop=True), bake(r, 'walk', P.walk[1], walk, loop=True), bake(r, 'run', P.run[1], run, loop=True), bake(r, 'joy', 1.4, joy, loop=True),
                bake(r, 'sit', 7.0, sit, loop=True), bake(r, 'groom', 4.4, groom, loop=True), bake(r, 'sleep', 6.0, sleep, loop=True)]

    def death(t):
        s = b.take('Death', min(1, t * 1.02), 1.0, 1.0)
        return show(s, 6 * ease(t), ease(t))
    H, C = P.H, V(P.C)
    pts = [r.at(n) * [1, 0, 1] for n in ('hand_L', 'hand_R', 'foot_L', 'foot_R')]
    bones = ['hand_L', 'hand_R', 'foot_L', 'foot_R']
    for x in (1, -1):
        for n, q in (('hips', P.q[0]), ('spine', P.q[1]), ('chest', P.q[2])):
            pts.append(r.at(n) + V(x * q, 0, 0))
            bones.append(n)
        for y in (-.4, 0, .5):
            pts.append(C + H * V(x * 1.02, y, 0))
            bones.append('head')
    return [bake(r, 'idle', 4.2, idle, loop=True), bake(r, 'walk', P.walk[1], walk, loop=True), bake(r, 'run', P.run[1], run, loop=True), bake(r, 'windup', .5, windup),
            bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', 1.0, b.grounded(death, (np.array(pts), bones))), bake(r, 'joy', 1.2, joy, loop=True)]
