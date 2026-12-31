"""The Ember Husk (mob type emberhusk): a man burnt to charcoal with the fire still in him. His skin has split into plates over it, wide open
down the breastbone, and what stands on his head and shoulders is what the fire left of a burning roof."""
import numpy as np

from _made import V
from _people import Human, Worn, reshape
from _village import LOOK, Folk, gauss, matter
from husk import FACE, mouth, skull
from human import Skin
from matter import cells, smooth
from sdf import Prim, ball, bezier, cone, ell, noise, rot, shift, srgb

CHAR, ASH, SOOT, SPLINT, RAG = '#54463F', '#A89A8C', '#2B221F', '#3C302B', '#4A3630'
EMBER, FLAME, WHITE = '#FF4A12', '#FF9A2A', '#FFE7A0'
SCALE = 1.24
globals().update(LOOK | {'COAT_SHARE': 0.0})
GLOW_FINE, FAR_TRIS = 2, 2200
HOT = [srgb(c) for c in ('#A81E04', EMBER, FLAME, WHITE)]


def unit(a):
    return V(a) / max(np.linalg.norm(a), 1e-9)


def make():
    m = Human({'gender': 1, 'age': 0.62, 'muscle': 0.88, 'weight': 0.06, 'proportions': 0.6},
              FACE | {'expression/units/caucasian/mouth-open': 1.0, 'expression/units/caucasian/mouth-retraction': 0.6, 'hands/*-hand-fingers-length-incr': 1.0, 'hands/*-hand-scale-incr': 0.6, 'neck/neck-scale-horiz-decr': 0.3, 'arms/*-lowerarm-scale-vert-incr': 0.7, 'torso/torso-vshape-incr': 0.5}, fingers=15, tall=1.86)
    m = reshape(m, lambda p: skull(p, m.eyes['_L'][1], mouth(m)))
    A, e, mo = m.at, m.eyes['_L'][1], mouth(m)
    neck, waist, hips, top = A['neck'][1], A['spine'][1], A['hips'][1], m.v[:, 1].max()
    f = Folk.of('mob-emberhusk', m)
    f.r.joint('eyes', 'head', e * [0, 1, 1])
    f.skirt('rag', RAG, A['shin_L'][1] + 0.02, wide=0.23, ease=0.014, deep=0.82, gather=0.12, tris=1700,
            hide=lambda p: p[:, 1] - A['shin_L'][1] - 0.10 - 0.30 * (0.5 + noise(p * [1, 0.12, 1], 0.075, 7)) - 0.10 * np.maximum(0, noise(p * [1, 0.25, 1], 0.02, 9)) < 0)
    rag = f.sh[-1]
    edge = lambda p: p[:, 1] - A['shin_L'][1] - 0.10 - 0.30 * (0.5 + noise(p * [1, 0.12, 1], 0.075, 7))  # noqa: E731

    def smoulder(p):
        """The rag is still catching: a line of sparks along the torn edge."""
        x = smooth(0.030, 0.0, edge(p)) * smooth(0.05, 0.5, noise(p, 0.016, 4))
        return (x[:, None] ** 1.5) * HOT[1] * 0.9
    rag.burn = smoulder
    rag.paint(Prim(lambda p: edge(p) - 0.05, (0, 0.6, 0), 1), SOOT, 0.05, 0.85)

    # --- Where the fire is --------------------------------------------------------------------------------------------------
    joints = [(A[k + s], w, r_) for s in ('_L', '_R') for k, w, r_ in (('fore', 0.75, 0.075), ('arm', 0.55, 0.09), ('hand', 0.65, 0.07), ('shin', 0.6, 0.085), ('thigh', 0.35, 0.10), ('fing0', 0.7, 0.05))]
    heart = V(0, A['chest'][1] - 0.03, 0.12)

    def heat(p):
        """0 where it has gone out, 1 where it is worst."""
        h = 1.05 * np.exp(-(np.linalg.norm((p - heart) / V(0.15, 0.20, 0.16), axis=1)) ** 2) + 0.55 * np.exp(-((p[:, 1] - neck) / 0.06) ** 2)
        for c, w, r_ in joints:
            h = np.maximum(h, w * np.exp(-(np.linalg.norm(p - c, axis=1) / r_) ** 2))
        h = h + 0.30 * noise(p, 0.12, 5) + 0.16
        for c, r_ in ((e, 0.042), (e * [-1, 1, 1], 0.042), (mo, 0.045)):      # round the eyes and the mouth he is burnt black: they are what is read of him
            h = h - 0.9 * np.exp(-(np.linalg.norm(p - c, axis=1) / r_) ** 2)
        return np.clip(h, 0, 1.15)

    def cracks(p):
        """(how open the skin is here: 0 a plate, 1 the bottom of a crack)."""
        q = p + 0.010 * np.stack([noise(p, 0.05, s) for s in (21, 22, 23)], 1)
        big = cells(q * [1, 0.72, 1], 0.062, 3)[1]
        small = cells(q, 0.024, 8)[1]
        h = heat(p)
        wide = 0.05 + 0.13 * h
        rift = np.abs(p[:, 0] + 0.014 * noise(p * [0, 1, 0], 0.045, 6)) / np.maximum(1e-3, 0.024 * gauss(p[:, 1] - heart[1], 0.105)) + 9 * (p[:, 2] < 0.02)
        ribs = np.abs(np.sin((p[:, 1] + 0.35 * np.abs(p[:, 0])) * 2 * np.pi / 0.046)) / 0.36 + 3.0 * np.maximum(0, np.abs(p[:, 0]) - 0.085) / 0.03 + 9 * (p[:, 2] < 0.03) + 9 * (np.abs(p[:, 1] - heart[1] + 0.02) > 0.085)
        return np.maximum.reduce([1 - smooth(0.0, wide, big), 0.62 * (1 - smooth(0.0, 0.10, small)) * smooth(0.25, 0.8, h), 1 - smooth(0.55, 1.15, rift), 0.9 * (1 - smooth(0.4, 1.1, ribs))])

    def relief(p):
        k = cracks(p)
        return (1 - 0.68 * smooth(neck + 0.02, neck + 0.07, p[:, 1])) * (-0.0085 * k + 0.0022 * noise(p, 0.020, 14) + 0.0030 * (1 - k) * smooth(0.0, 0.6, noise(p, 0.055, 15)))

    def maw(p):
        """The fire in his throat, brighter the further in, and where it has eaten through at the corners of the mouth."""
        x, y, z = (p - mo).T
        inside = smooth(1.35, 0.75, np.hypot(x / 0.036, (y + 0.006) / 0.026)) * smooth(-0.004, -0.030, z) * (z > -0.10)
        torn = smooth(1.0, 0.3, np.abs(y - 0.010 - 0.42 * (np.abs(x) - 0.03) + 0.004 * noise(p, 0.012, 61)) / 0.0042) * smooth(0.024, 0.032, np.abs(x)) * smooth(0.072, 0.050, np.abs(x)) * (z > -0.09)
        return np.maximum(0.30 * inside + 0.75 * inside * smooth(-0.012, -0.055, z), 0.62 * torn)

    def burn(p):
        k = cracks(p)
        t = np.clip((k - 0.42) / 0.58, 0, 1) * heat(p)
        t = np.maximum(t, maw(p))
        c = np.stack([np.interp(t, (0.0, 0.18, 0.45, 0.75, 1.0), (0.0, HOT[0][i] * 0.5, HOT[1][i], HOT[2][i], HOT[3][i])) for i in range(3)], 1)
        return c * (0.75 + 0.35 * noise(p, 0.03, 31))[:, None].clip(0.4, 1.1)

    bare = lambda p: (p[:, 1] > hips - 0.07) | (m.down(p) > 0) | (m.down(p, 'leg') > 0.10)  # noqa: E731
    skin = Skin(m, 'head', bare, CHAR, relief=relief, tris=11000, edge=0.004, ao=0.8)
    skin.burn = burn
    dust = Prim(lambda p: 0.02 * (cracks(p) * 1.6 - 0.45 - 0.7 * noise(p, 0.05, 41) - 0.35 * noise(p, 0.015, 42)), (0, 1, 0), 1.6)
    skin.paint(dust, ASH, 0.018, 0.75)
    skin.paint(Prim(lambda p: 0.02 * (0.55 - cracks(p)), (0, 1, 0), 1.6), SOOT, 0.010, 0.9)
    skin.paint(shift(ell((0, 0.10, 0), (0.5, 0.24, 0.4)), lambda p: 0.05 * noise(p, 0.05, 3)), SOOT, 0.12, 0.6)
    skin.paint(ell(e + V(0, 0.001, 0.004), (0.022, 0.0165, 0.022)), SOOT, 0.010, 0.97, sym=True)
    skin.paint(ell(mo + V(0, -0.006, -0.010), (0.032, 0.020, 0.030)), SOOT, 0.010, 0.97)
    f.add(skin)

    # --- Eyes, throat and teeth ---------------------------------------------------------------------------------------------
    eyes = Worn(m, 'eyes', 0.0016, 1000, kind='glow')
    for sg, sd in ((1, '_L'), (-1, '_R')):
        c = m.eyes[sd][1]
        eyes.add(ell(c + V(0, -0.0005, -0.001), (0.0150, 0.0105, 0.0125), rot(0, 0, 20 * sg)), FLAME, 'eyes', 0)
        eyes.paint(ball(c + V(-0.002 * sg, 0, 0.011), 0.0062), WHITE, 0.003)
    eyes.add(ell(mo + V(0, -0.008, -0.052), (0.028, 0.021, 0.012)), FLAME, 'jaw', 0)
    eyes.paint(ell(mo + V(0, -0.008, -0.045), (0.014, 0.011, 0.02)), WHITE, 0.008)
    f.add(eyes)
    # What is left of his teeth: splinters, black before the fire. And brows of slag, run down towards the nose.
    teeth = Worn(m, 'teeth', 0.0016, 1100, edge=0.0006, follow=0)
    tooth = np.random.default_rng(12)
    for up, n_ in ((1, 9), (-1, 8)):
        for x in np.linspace(-1, 1, n_):
            if tooth.random() < 0.12:
                continue
            x_ = x * 0.030 + tooth.normal(0, 0.0012)
            root = mo + V(x_, (0.0155 - 0.006 * x * x) if up > 0 else (-0.0290 + 0.009 * x * x), (-0.009 if up > 0 else -0.014) - 0.012 * x * x)
            L = tooth.uniform(0.007, 0.021) * (1.15 if abs(abs(x) - 0.55) < 0.15 else 1)
            teeth.add(cone(root + V(0, 0.004 * up, -0.002), root + V(tooth.normal(0, 0.0015), -L * up, 0.002), 0.0043, 0.0007), SOOT, 'head' if up > 0 else 'jaw', 0.0005)
    f.add(teeth)
    slag = Worn(m, 'slag', 0.0026, 700, edge=0.0008, follow=8)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        c = m.eyes[sd][1]
        P = bezier([c + V(-0.021 * sg, 0.001, 0.016), c + V(-0.003 * sg, 0.0145, 0.021), c + V(0.027 * sg, 0.025, 0.003)], 6)
        for i in range(len(P) - 1):
            slag.add(shift(cone(P[i], P[i + 1], (0.0085, 0.0095, 0.0095, 0.0085, 0.0065, 0.004)[i], (0.0095, 0.0095, 0.0085, 0.0065, 0.004, 0.003)[i]), lambda p: 0.0020 * noise(p, 0.009, 71)), CHAR, 'head', 0.003)
    slag.paint(Prim(lambda p: 0.02 * noise(p, 0.012, 72), (0, 1.5, 0), 1), SOOT, 0.012, 0.6)
    f.add(slag)

    # --- Charred splinters: a crown, and what fell across his shoulders -----------------------------------------------------
    s = Worn(m, 'splinters', 0.0048, 2300, edge=0.0015, follow=20)
    rng = np.random.default_rng(6)
    tips = []

    def splinter(root, way, L, r, bone):
        d = unit(way)
        x = unit(np.cross(d, V(0.3, 0.2, 1)))
        P = bezier([V(root) - d * 0.03, V(root) + d * L * 0.45 + x * L * 0.05 * rng.normal(), V(root) + d * L + x * L * 0.10 * rng.normal()], 7)
        rr = np.linspace(1, 0.16, len(P)) ** 0.7 * r
        for i in range(len(P) - 1):
            grain = lambda p, d=d: 0.0022 * noise(p - 0.82 * ((p @ d)[:, None] * d), 0.010, 5) + 0.0016 * noise(p, 0.018, 7)  # noqa: E731
            s.add(shift(cone(P[i], P[i + 1], rr[i], rr[i + 1], flat=(np.cross(d, x), 0.62)), grain), SPLINT, bone, 0.002)
        tips.append((P[-1], P[-2]))
    q = lambda p: m.cloud.near(np.atleast_2d(V(p)))  # noqa: E731

    def on(p):
        p = np.atleast_2d(V(p))
        for _ in range(3):
            d, n = q(p[0])
            p = p - n * d[:, None]
        return p[0], n[0]
    for a, z, L, r_, w in ((-58, 0.02, 0.15, 0.019, (-0.9, 0.8, -0.55)), (-30, 0.035, 0.25, 0.026, (-0.48, 1, -0.62)), (-3, 0.030, 0.17, 0.021, (0.05, 1, -0.45)), (27, 0.035, 0.29, 0.027, (0.42, 1, -0.70)), (56, 0.02, 0.13, 0.019, (0.95, 0.75, -0.5)),
                           (-40, -0.055, 0.17, 0.021, (-0.6, 0.7, -1.0)), (8, -0.065, 0.22, 0.024, (0.1, 0.75, -1.0)), (44, -0.055, 0.14, 0.020, (0.7, 0.65, -0.95))):
        t = np.radians(a)
        p, n = on((0.085 * np.sin(t), top - 0.045 + 0.03 * np.cos(t), z))
        splinter(p, w, L, r_, 'head')
    for sg in (1, -1):
        for x, z, L, r_, w in ((0.140, -0.060, 0.22, 0.026, (0.45, 1, -0.75)), (0.200, -0.035, 0.30, 0.031, (0.95, 0.95, -0.50)), (0.215, 0.015, 0.14, 0.022, (1.0, 0.6, 0.05))):
            p, n = on((sg * x, A['arm_L'][1] + 0.05, z))
            splinter(p, V(w) * [sg, 1, 1] + rng.normal(0, 0.08, 3), L * rng.uniform(0.85, 1.2), r_, {'clav_L' if sg > 0 else 'clav_R': 0.6, 'chest': 0.4})
        el = A['fore_L'] * [sg, 1, 1]
        p, n = on(el + V(sg * 0.03, 0, -0.06))
        splinter(p, n + V(0, 0.5, 0), 0.10, 0.013, 'fore_L' if sg > 0 else 'fore_R')
    ends = np.array([t[0] for t in tips])

    def lit(p):
        d = np.linalg.norm(p[:, None] - ends[None], axis=2).min(1)
        t = np.clip(1 - d / 0.055, 0, 1) * (0.65 + 0.5 * noise(p, 0.012, 9))
        return np.stack([np.interp(t, (0, 0.25, 0.6, 1.0), (0, HOT[0][i] * 0.6, HOT[1][i], HOT[2][i])) for i in range(3)], 1)
    s.burn = lit
    s.paint(Prim(lambda p: 0.02 * noise(p, 0.02, 12) + 0.004, (0, 1.5, 0), 1), ASH, 0.02, 0.45)
    f.add(s)

    # Claws: the ends of the fingers have burnt to points.
    c = Worn(m, 'claws', 0.0030, 700, edge=0.001, follow=4)
    for sd in ('_L', '_R'):
        a, b = A['fing0' + sd], A['fing1' + sd]
        d, across = unit(b - a), A['index' + sd] - A['pinky' + sd]
        for i, x in enumerate((0.5, 0.17, -0.17, -0.5)):
            t_ = b + across * x + d * (0.036, 0.045, 0.040, 0.026)[i]
            p, n = on(t_)
            c.add(cone(p - d * 0.012, p + d * 0.050 - n * 0.004, 0.0085, 0.0015), SPLINT, 'fing1' + sd, 0.002)
    f.add(c)
    return f.done(scale=SCALE)


MATTER = matter(stone=(CHAR, ASH, SOOT), wood=(SPLINT,), cloth=(RAG,))
