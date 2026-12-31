"""The Bonepicker (mob type skeleton): a thief made of what it stole. A dead man's whole skeleton in the hood and rags he was buried in, a miner's
pick in its right fist, a sack of other people's bones on its back, a beast's skull on its shoulder, and in its ribs, wired in like a bird in a
cage, a coal out of somebody's hearth: the one thing that keeps it warm (render/Burning.tsx lights it)."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter
from _bones import Skeleton, curved, unit
from _wear import cape
from matter import smooth
from sdf import srgb

BONE, OLD, PIT, TOOTH = '#E6DABB', '#B89E74', '#2A1C16', '#EBDFBE'
CLOTH, RAG, SACK, SACK2, ROPE = '#46536A', '#6B5545', '#A08457', '#7A6340', '#BFA473'
TRIM, TRIM2, PATCH, SOOT, CHAR = '#B9803A', '#2C3547', '#7E4A3A', '#30241E', '#4A342C'
RUST, IRON, WOOD, EYE, EYE2 = '#8E5236', '#6E6A68', '#74543A', '#FF5A24', '#FFD48A'
globals().update(LOOK | {'COAT_SHARE': 0.0})
SCALE = 1.12
SHINE = 3.5


HOT = [srgb(c) for c in ('#A81E04', '#FF4A12', '#FF9A2A', '#FFE7A0')]


def fire(t):
    """The colour of something that hot: 0 black, 1 white."""
    return np.stack([np.interp(t, (0, 0.25, 0.5, 0.8, 1.0), (0, HOT[0][i] * 0.7, HOT[1][i], HOT[2][i], HOT[3][i])) for i in range(3)], 1)


def beast(s, at, R, k, bone):
    """A long-jawed animal's skull without its lower jaw, k times life size, looking along R's +z."""
    o = lambda *q: V(at) + R @ (V(q) * k)  # noqa: E731
    r = lambda *q: tuple(k * x for x in q)  # noqa: E731
    for sg in (1, -1):
        s.add(cone(o(sg * 0.012, 0.004, 0.030), o(sg * 0.010, -0.012, 0.128), 0.024 * k, 0.0125 * k), BONE, bone, 0.012 * k)
        s.add(cone(o(sg * 0.030, -0.004, 0.036), o(sg * 0.043, -0.008, -0.030), 0.0085 * k, 0.0070 * k), OLD, bone, 0.008 * k)
        curved(s, [o(sg * 0.022, 0.034, -0.012), o(sg * 0.052, 0.074, -0.034), o(sg * 0.066, 0.122, -0.022)], [0.0125 * k, 0.0090 * k, 0.0022 * k], OLD, bone, 0.006 * k, 7)
        s.add(cone(o(sg * 0.013, -0.018, 0.120), o(sg * 0.014, -0.052, 0.126), 0.0056 * k, 0.0012 * k), TOOTH, bone, 0.003 * k)
        for i in range(4):
            s.add(cone(o(sg * 0.016, -0.014, 0.100 - 0.019 * i), o(sg * 0.018, -0.032, 0.099 - 0.019 * i), 0.0055 * k, 0.0018 * k), TOOTH, bone, 0.002 * k)
    s.add(ell(o(0, 0.006, -0.012), r(0.038, 0.034, 0.048), R), BONE, bone, 0.016 * k)
    for sg in (1, -1):
        s.cut(ell(o(sg * 0.030, 0.012, 0.030), r(0.0145, 0.0135, 0.0165), R), 0.004 * k, PIT)
        s.cut(ell(o(sg * 0.0055, -0.002, 0.134), r(0.0048, 0.0070, 0.0130), R), 0.002 * k, PIT)
    s.paint(shift(ball(o(0, -0.01, 0.0), 0.075 * k), lambda p: 0.03 * k * noise(p, 0.03 * k, 3)), OLD, 0.03 * k, 0.6)


def coal(m, heart, ribs):
    """What it stole last: a coal as big as a fist, hung in the ribs in a net of wire. It warms the bones about it red."""
    c = Worn(m, 'coal', 0.0050, 620, edge=0.0015)
    c.add(shift(ell(heart, (0.056, 0.064, 0.052)), lambda p: 0.012 * noise(p, 0.045, 3) + 0.005 * noise(p, 0.018, 4)), SOOT, 'chest', 0)

    def lit(p):
        crack = 1 - np.abs(noise(p, 0.034, 6)) / 0.30
        return fire(np.clip(0.30 + 0.75 * crack + 0.25 * noise(p, 0.05, 8), 0.05, 1.0))
    c.burn = lit
    c.within(heart - 0.10, heart + 0.10)
    w = Worn(m, 'cage', 0.0040, 620, edge=0.001)
    for tilt in ((0, 0, 1), (1, 0, 0.35), (0.30, 1, 0.1)):
        w.add(torus(heart, 0.0675, 0.0042, axis=unit(tilt)), IRON, 'chest', 0.002)
    for to in ((0.085, 0.075, 0.035), (-0.080, 0.080, 0.040), (0.010, 0.105, -0.070), (0.055, -0.085, 0.070), (-0.060, -0.080, 0.065)):
        w.add(cone(heart + unit(to) * 0.066, heart + V(to) * 1.05, 0.0030, 0.0030), IRON, 'chest', 0.002)
    w.within(heart - 0.16, heart + 0.16)
    w.paint(shift(ball(heart, 0.16), lambda p: 0.10 + 0.08 * noise(p, 0.02, 4)), RUST, 0.03, 0.7)

    def warm(p):
        d = np.linalg.norm((p - heart) * [1, 0.85, 1], axis=1)
        return fire(np.clip(0.62 * smooth(0.165, 0.060, d) * (0.75 + 0.35 * noise(p, 0.03, 5)), 0, 0.55))
    w.burn = warm
    ribs.burn = warm
    ribs.paint(shift(ball(heart, 0.125), lambda p: 0.045 * noise(p, 0.03, 9)), CHAR, 0.035, 0.6)
    return [c, w]


def make():
    f = Folk('mob-bonepicker', {'gender': 1.0, 'age': 0.70, 'muscle': 0.30, 'weight': 0.0, 'proportions': 0.5}, {'hands/*-hand-fingers-length-incr': 0.5}, 1.72)
    m, A, r = f.m, f.A, f.r
    b = Skeleton(m, r, BONE, OLD, PIT, TOOTH)
    e = b.eye
    r.joint('eyes', 'head', V(0, e[1], e[2] - 0.02))
    skull = b.skull()
    ribs, pelvis = b.trunk()
    f.add(*skull, ribs, pelvis, b.limbs(), b.hands(), b.feet())
    f.add(*coal(m, V(0, A['chest'][1] + 0.005, 0.018), ribs))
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
    f.trim(f.sh[-1], 0.030, 0.017, TRIM, TRIM2, 'wave', radius=0.45)
    f.hood(CLOTH, tris=1700, wide=0.80, deep=0.030)
    f.lived_in('#5A4A38')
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
    for at_, tilt, w_, h_, col in ((V(-0.045, -0.035, -0.10), 14, 0.044, 0.038, PATCH), (V(0.062, 0.050, -0.085), -20, 0.034, 0.040, CLOTH)):   # mended with what was to hand
        q_ = c + at_
        M = rot(0, 0, tilt)
        sack.paint(Prim(lambda p, q_=q_, M=M, w_=w_, h_=h_: np.maximum(np.abs((p - q_) @ M)[:, :2] - [w_, h_], 0).max(1) - 0.003 * (1 + noise(p, 0.012, 5)), q_, 0.09), col, 0.0015, 0.95)
        for i in range(16):
            a_ = i / 16 * 2 * np.pi
            u_ = V(np.cos(a_), np.sin(a_), 0)
            u_ = u_ / max(abs(u_[0]), abs(u_[1])) * [w_, h_, 0]
            z_ = q_ + M @ u_
            sack.paint(Prim(lambda p, z_=z_, d_=M @ (u_ / np.linalg.norm(u_)): np.linalg.norm((p - z_)[:, :2] - np.clip((p - z_)[:, :2] @ d_[:2], -0.007, 0.007)[:, None] * d_[:2], axis=1) - 0.0022, z_, 0.03), ROPE, 0.0012, 0.95)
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

    # A beast's skull for a shoulder plate, and two small ones for the belt.
    a_ = A['arm_L']
    plate = Worn(m, 'trophy', 0.0042, 1500, edge=0.0015, ao=1.0)
    beast(plate, a_ + V(0.030, 0.062, 0.004), rot(-6, 58, -10), 1.12, {'clav_L': 0.7, 'chest': 0.3})
    plate.within(a_ - 0.20, a_ + 0.24)
    f.add(plate)
    small = Worn(m, 'trophies', 0.0036, 1000, edge=0.001, ao=1.0)
    for x_, k_, turn in ((0.092, 0.80, 24), (-0.082, 0.66, -16)):
        q_ = V(x_, f.waist - 0.128, 0.118 - 0.25 * abs(x_))
        small.add(cone(q_ + V(0, 0.095, -0.030), q_ + V(0, 0.012, -0.006), 0.0036, 0.0036), ROPE, 'hips', 0)
        beast(small, q_, rot(62, turn, 0), k_, 'hips')
    small.within(V(-0.20, f.waist - 0.28, -0.02), V(0.22, f.waist + 0.02, 0.24))
    f.add(small)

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


MATTER = matter(skin=(), smooth=(TOOTH,), bone=(BONE, OLD, PIT, CHAR), stone=(SOOT,), cloth=(RAG, SACK, SACK2, ROPE, PATCH), wool=(CLOTH, TRIM, TRIM2), wood=(WOOD,), steel=(IRON, RUST))
