"""The Bonepicker (mob type skeleton): a bone thief made of what it stole. A dead man's whole skeleton in the hood and rags he was buried in,
a miner's pick in its right fist and a sack of other people's bones on its back."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter
from _bones import Skeleton, curved, unit
from _wear import cape

BONE, OLD, PIT, TOOTH = '#E6DABB', '#B89E74', '#2A1C16', '#EBDFBE'
CLOTH, RAG, SACK, SACK2, ROPE = '#46536A', '#6B5545', '#A08457', '#7A6340', '#BFA473'
RUST, IRON, WOOD, EYE, EYE2 = '#8E5236', '#6E6A68', '#74543A', '#FF5A24', '#FFD48A'
globals().update(LOOK | {'COAT_SHARE': 0.0})
SCALE = 1.12


def make():
    f = Folk('mob-bonepicker', {'gender': 1.0, 'age': 0.70, 'muscle': 0.30, 'weight': 0.0, 'proportions': 0.5}, {'hands/*-hand-fingers-length-incr': 0.5}, 1.72)
    m, A, r = f.m, f.A, f.r
    b = Skeleton(m, r, BONE, OLD, PIT, TOOTH)
    e = b.eye
    r.joint('eyes', 'head', V(0, e[1], e[2] - 0.02))
    f.add(*b.skull(), *b.trunk(), b.limbs(), b.hands(), b.feet())
    glow = Worn(m, 'eyes', 0.0022, 220, kind='glow', edge=0.001)
    for sg in (1, -1):
        c = b.o(sg * 0.030, 0.0, 0.086)
        glow.add(ball(c, 0.0092), EYE, 'eyes', 0)
        glow.paint(ball(c + V(0, 0, 0.008), 0.0055), EYE2, 0.002)
    f.add(glow)
    # What it was buried in, and what the years left of that.
    hips, knee = A['hips'][1], A['shin_L'][1]
    torn = lambda p, low, deep, k_=0.07: p[:, 1] - low - deep * (0.5 + noise(p * [1, 0.12, 1], k_, 7)) - 0.4 * deep * np.maximum(0, noise(p * [1, 0.25, 1], 0.02, 9))  # noqa: E731  below 0: gone
    f.skirt('rag', RAG, knee - 0.02, wide=0.19, ease=0.012, deep=0.80, gather=0.20, tris=1700, hide=lambda p: torn(p, knee + 0.05, 0.26) < 0)
    lea = Straps(m, 'ropes', f.falls, tris=900, ao=0.8)
    lea.round((0, f.waist - 0.030, 0), (0.05, 1, 0.08), 0.011, 0.010, ROPE)
    f.add(lea)
    cl = cape(m, length=1.12, half=112, flare=0.20, wear=f.falls[:], key='bonepicker', stiff=1.4)
    holes = lambda p: noise(p * [1, 0.6, 1], 0.055, 12) - 0.62 - 0.5 * np.clip(p[:, 1] - A['chest'][1], 0, 1)  # noqa: E731
    f.wear('cloak', cl, CLOTH, tris=2300, thick=0.006, follow=60, deep=9.0, bone={'chest': 0.75, 'spine': 0.25}, hide=lambda p: (torn(p, knee - 0.02, 0.34, 0.09) < 0) | (holes(p) > 0))
    f.hood(CLOTH, tris=1700, wide=0.80, deep=0.030)
    # The sack: other people's bones, tied at the neck.
    back = min(v[:, 2].min() for v in (cl.v[(np.abs(cl.v[:, 0]) < 0.08) & (np.abs(cl.v[:, 1] - f.neck + 0.24) < 0.06)],))
    c = V(0.02, f.neck - 0.27, back - 0.105)
    sack = Worn(m, 'sack', 0.0060, 1100, edge=0.003)
    lumps = lambda p: 0.014 * noise(p, 0.075, 6) + 0.004 * noise(p, 0.025, 7)  # noqa: E731
    sack.add(shift(ell(c, (0.135, 0.165, 0.110), rot(-6, 0, 8)), lumps), SACK, 'chest', 0)
    neck_ = c + V(-0.026, 0.175, 0.010)
    sack.add(shift(cone(c + V(-0.015, 0.10, 0.004), neck_, 0.070, 0.034), lumps), SACK, 'chest', 0.04)
    sack.add(shift(cone(neck_, neck_ + V(-0.012, 0.070, 0.0), 0.034, 0.066), lumps), SACK, 'chest', 0.012)
    sack.cut(cone(neck_ + V(-0.010, 0.040, 0), neck_ + V(-0.020, 0.13, 0.0), 0.030, 0.085), 0.006, SACK2)
    sack.add(torus(neck_, 0.036, 0.008), ROPE, 'chest', 0.002)
    sack.within(c - V(0.22, 0.22, 0.16), c + V(0.22, 0.34, 0.16))
    f.add(sack)
    loot = Worn(m, 'loot', 0.0046, 900, edge=0.0015)
    for tip, way, L, rr in ((V(0.035, 0.05, -0.01), (0.42, 1, -0.18), 0.26, 0.0135), (V(-0.045, 0.04, 0.0), (-0.55, 1, -0.10), 0.21, 0.0115), (V(-0.005, 0.05, 0.02), (-0.06, 1, -0.35), 0.17, 0.0100)):
        a_ = neck_ + tip * [0.5, 1, 1] - V(0, 0.06, 0)
        t_ = a_ + unit(way) * L
        loot.add(cone(a_, t_, rr, rr * 0.9), OLD, 'chest', 0)
        for sg in (1, -1):
            loot.add(ball(t_ + V(sg * rr * 0.95, 0, 0), rr * 1.45), BONE, 'chest', 0.005)
    loot.within(neck_ - V(0.26, 0.12, 0.16), neck_ + V(0.26, 0.40, 0.14))
    f.add(loot)

    # The pick.
    pick, g, up, edge = f.tool('pick')
    R = np.stack([np.cross(up, edge), up, edge], 1)
    lo, hi = g - up * 0.20, g + up * 0.66
    pick.add(shift(cone(lo, hi, 0.0170, 0.0155), lambda p: 0.0018 * noise(p * [1, 0.2, 1], 0.03, 5)), WOOD, 'hand_R', 0)
    at = hi - up * 0.035
    pick.add(shift(box(at, (0.0200, 0.030, 0.034), 0.006, R), lambda p: 0.0012 * noise(p, 0.012, 3)), IRON, 'hand_R', 0.002)
    for sg, L, drop in ((1, 0.285, 0.085), (-1, 0.150, 0.030)):
        curved(pick, [at + edge * sg * 0.02, at + edge * sg * L * 0.5 - up * drop * 0.22, at + edge * sg * L - up * drop], [0.0200, 0.0155, 0.0030 if sg > 0 else 0.0100], IRON, 'hand_R', 0.004, 9)
    pick.paint(shift(ball(at, 0.36), lambda p: 0.30 + 0.12 * noise(p, 0.02, 4)), RUST, 0.05, 0.75)
    for i in range(6):
        pick.add(torus(g + up * (0.040 - 0.016 * i), 0.0175, 0.0055, axis=up), ROPE, 'hand_R', 0.001)
    P = np.array([lo, hi, at + edge * 0.30 - up * 0.10, at - edge * 0.18])
    pick.within(P.min(0) - 0.06, P.max(0) + 0.06)
    f.add(pick)
    return f.done(scale=SCALE)


MATTER = matter(skin=(), smooth=(TOOTH,), bone=(BONE, OLD, PIT), cloth=(RAG, SACK, SACK2, ROPE), wool=(CLOTH,), wood=(WOOD,), steel=(IRON, RUST))
