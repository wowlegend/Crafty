"""Mara the Smith (hub NPC, role smith): the biggest person in the square and the warmest, five and forty, a jaw like an anvil and a nose broken
once. Arms bare to the shoulder, gauntlets to the elbow, a scorched leather apron, and a mane of copper curls that a teal rag barely holds. The
hammer is in her hand because she never puts it down."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, lifted, matter, worn_in
from matter import ridge

SKIN, BLUSH, LIP, SHADE = '#C98D6A', '#B95A42', '#A04E42', '#744030'
HAIR, HAIR2, HAIR3, BROW = '#8E3814', '#C25A22', '#EC9848', '#6B2C14'
SHIRT, TROUSER, APRON, APRON2 = '#CDC0A2', '#4C5A72', '#7D5236', '#4E3223'
RAG, BOOT, BOOT2, SOLE, STEEL, IRON, WOOD, GLOVE = '#2F8C8A', '#5A3C2A', '#77523A', '#251C17', '#A9B0B5', '#5B5A5C', '#8A6440', '#6B4630'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-smith', {'gender': 0.12, 'age': 0.62, 'muscle': 1.0, 'weight': 0.70, 'race': {'caucasian': 0.9, 'asian': 0.05, 'african': 0.05}},
             {'head/head-square': 0.8, 'chin/chin-width-incr': 0.7, 'chin/chin-prominent-incr': 0.3, 'nose/nose-scale-horiz-incr': 0.6, 'nose/nose-hump-incr': 0.5, 'nose/nose-scale-vert-decr': 0.2,
              'mouth/mouth-scale-horiz-incr': 0.6, PUPPET + 'mouth-corner-puller': 0.75, 'eyes/*-eye-scale-incr': 0.6, 'eyes/*-eye-height2-incr': 0.4, 'eyes/*-eye-trans-out': 0.3,
              'eyebrows/eyebrows-trans-down': 0.3, 'cheek/*-cheek-bones-incr': 0.6, 'torso/measure-shoulder-dist-incr': 0.8, 'torso/torso-vshape-incr': 0.4}, 1.80, head=1.07, hands=1.18)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#6A4326', BROW, 1.7, arms=0.10, freckles=0.5, years=0.9)
    # Soot, where she wiped her face with the back of a glove.
    f.sh[0].paint(shift(ell(k['eye'] + V(0.022, -0.034, 0.0), (0.019, 0.007, 0.03), rot(0, 0, 24)), lambda p: 0.005 * noise(p, 0.008, 3)), '#3A2A24', 0.006, 0.45)
    legs = trousers(m, hem=1.34, ease=0.018, key='smith')
    top = shirt(m, sleeve=0.17, ease=0.009, open_=0.12, cuff=0.0, wear=[legs], key='smith')
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs), tris=1900, follow=6)
    f.wear('shirt', top, SHIRT, tris=2200, folds=0.17, follow=10)
    low = A['shin_L'][1] + 0.02
    a = f.apron(APRON, low, bib=0.135, chest=0.15, half=0.21, stiff=1.5, form=f.bell(low, 0.33))
    a.paint(Prim(lambda p: 0.03 - 0.10 * np.maximum(0, noise(p, 0.10, 5)) + 0.25 * np.maximum(0, p[:, 1] - f.waist + 0.05), (0, 0.7, 0.1), 0.9), APRON2, 0.05, 0.75)
    lea = Straps(m, 'belts', f.falls, tris=1700, ao=0.8)
    line, out = lea.round((0, f.waist - 0.002, 0), (0, 1, 0.05), 0.017, 0.006, APRON2)
    for sg in (1, -1):
        a_, b_ = V(sg * 0.085, f.neck - 0.03, 0), V(-sg * 0.10, f.waist + 0.02, 0)
        lea.round((a_ + b_) / 2, np.cross(b_ - a_, (0, 0, 1)), 0.013, 0.005, APRON2, n=64, keep=lambda p, sg=sg: (p[:, 2] < 0.02) | (p[:, 1] > f.neck - 0.17))
    f.add(lea)
    gear = Worn(m, 'gear', 0.0030, 900, follow=20, edge=0.001)
    q, n = beside(line, out, (0, 0, 1))
    q = q + n * 0.009
    gear.add(without(box(q, (0.026, 0.024, 0.004), 0.004), box(q, (0.018, 0.016, 0.02), 0.003)), STEEL, 'spine', 0)
    q, n = beside(line, out, (1, 0, 0.5))                                   # tongs through the belt
    for sg in (1, -1):
        gear.add(cone(q + n * 0.014 + V(sg * 0.010, 0.05, 0), q + n * 0.016 + V(-sg * 0.012, -0.20, 0.01), 0.0055, 0.0045), IRON, 'hips', 0.001)
    gear.within((-0.34, f.waist - 0.30, -0.3), (0.36, f.waist + 0.12, 0.34))
    f.add(gear)
    f.add(boots(m, BOOT, SOLE, BOOT2, top=1.26, strap=None), _gauntlets(m))

    # --- A mane, bound at the brow and loose everywhere else ------------------------------------------------------------
    mid = k['mid']
    scalp = f.scalp(line=0.062, back=-0.075)
    by = lambda p: 0.040 * smooth(0.055, 0.105, p[:, 1] - mid[1]) * smooth(0.12, 0.02, p[:, 2]) + 0.034 * smooth(0.04, -0.05, p[:, 2])  # noqa: E731
    f.cap(scalp, HAIR, by)

    def back(p, t, root):
        """Up off the band, over the crown, and down behind the ears to the shoulders."""
        x, y, z = root[:, 0], root[:, 1] - mid[1], root[:, 2]
        crest = smooth(0.045, 0.095, y)
        over = np.stack([np.clip(x / 0.03, -1, 1) * (0.62 - 0.30 * crest) * (1.1 - t), 0.62 * crest * smooth(-0.02, 0.07, z) * (1 - 1.5 * t) - 0.75 * t - 0.40 * (1 - crest), -1.0 + 0.7 * smooth(-0.05, -0.12, p[:, 2])], 1)
        return over + 0.24 * np.stack([noise(root, 0.030, 70 + i) for i in range(3)], 1)
    f.add(Hair('hair', m, scalp, 610, lambda p: 0.150 + 0.070 * smooth(0.03, 0.09, p[:, 1] - mid[1]), back, (HAIR, HAIR2, HAIR3), width=0.029, steps=9, lift=0.42, stiff=0.72, weight=0.22, off=0.005, far=12, layers=3, wave=0.0050, curl=0.0010, over=lifted(m, by)))
    knot = V(0, mid[1] + 0.02, -0.125)
    f.r.chain('tail', 'head', [knot + V(0, 0.02, -0.01), knot + V(0, -0.05, -0.055), knot + V(0, -0.15, -0.075), knot + V(0, -0.25, -0.070)], spring=(0.26, 0.20, 6))
    f.add(Hair('tail', m, lambda p: ((np.abs(p[:, 0]) < 0.060) & (p[:, 2] < -0.03) & (np.abs(p[:, 1] - mid[1]) < 0.055)).astype(float), 160, lambda p: np.full(len(p), 0.30),
               lambda p, t, root: np.stack([root[:, 0] * 11 * (1 - 1.1 * t), 0.1 - 1.5 * t, -1.0 + 0.9 * t], 1), (HAIR, HAIR2, HAIR3), width=0.026, steps=8, lift=0.35, stiff=0.6, weight=0.2, off=-1, layers=3, seed=9, wave=0.0055, curl=0.002,
               bones=lambda p, t, names: _along(p, t, names)))
    rag = Worn(m, 'rag', 0.0044, 1300, edge=0.002)
    skull = m.plain(30)
    crease = lambda p: 0.0030 * noise(p * [1, 3, 1], 0.03, 7)  # noqa: E731
    rag.add(band(lambda p: skull(p) - 0.012 - crease(p), mid + V(0, 0.062, 0.0), (0, 1, -0.42), 0.024, 0.0045, reach=0.16, sink=0.006, bevel=0.004), RAG, 'head', 0)
    kn = V(0.074, mid[1] + 0.076, 0.030)                                     # tied over one ear, its ends up like a hare's
    rag.add(shift(ell(kn + V(0.012, 0, 0), (0.017, 0.019, 0.018)), crease), RAG, 'head', 0.005)
    for a, L in ((-34, 0.080), (-82, 0.066)):
        T = rot(0, 0, a)
        rag.add(shift(ell(kn + V(0.016, 0, 0) + T @ V(0, L * 0.62, 0), (0.021, L * 0.60, 0.006), T), crease), RAG, 'head', 0.007)
    rag.within(mid + V(-0.14, -0.06, -0.18), mid + V(0.22, 0.24, 0.16))
    f.add(rag)

    ham, g, up_, edge = f.tool('hammer')
    side = np.cross(up_, edge)
    R = np.stack([side, up_, edge], 1)
    ham.add(cone(g - up_ * 0.10, g + up_ * 0.27, 0.0145, 0.0125), WOOD, 'hand_R', 0)
    h = g + up_ * 0.27
    ham.add(box(h, (0.030, 0.034, 0.066), 0.006, R), IRON, 'hand_R', 0)
    ham.add(box(h + edge * 0.070, (0.036, 0.040, 0.014), 0.006, R), STEEL, 'hand_R', 0.003)
    ham.add(torus(g - up_ * 0.02, 0.0135, 0.004, axis=up_), GLOVE, 'hand_R', 0.001)
    ham.within(h - 0.42, h + 0.42)
    f.add(ham)
    return f.lived_in('#3A3230').done()


def _gauntlets(m):
    """Thick leather to the elbow, flared, the ends of the fingers bare."""
    A = m.at

    def keep(p):
        d = m.down(p)
        on = d > 1.34
        for sd, sg in (('_L', 1), ('_R', -1)):
            a, b = A['fing0' + sd], A['fing1' + sd]
            on &= ~((p[:, 0] * sg > 0) & (d > 2.0) & (((p - a) @ (b - a)) / ((b - a) @ (b - a)) > 1.30))
        return on

    def leather(p):
        d = m.down(p)
        return 0.0045 + 0.019 * smooth(1.84, 1.40, d) + 0.005 * gauss(d - 1.39, 0.035) + 0.0030 * noise(p, 0.028, 21) * gauss(d - 1.92, 0.12) + 0.0008 * ridge(p, 0.02, 31)
    return Skin(m, 'gauntlets', keep, GLOVE, relief=leather, tris=1900)


def _along(p, t, names):
    """A tail's weights: from the head down its chain."""
    W = np.zeros((len(p), len(names)))
    x = np.clip(t * 4 - 0.4, 0, 3)
    ix = [names.index(b) for b in ('head', 'tail0', 'tail1', 'tail2')]
    i = np.minimum(x.astype(int), 2)
    r = np.arange(len(p))
    W[r, np.array(ix)[i]] = 1 - (x - i)
    W[r, np.array(ix)[i + 1]] += x - i
    return W


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW, '#3A2A24'), wet=('#6A4326',), hair=(HAIR, HAIR2, HAIR3), cloth=(SHIRT, TROUSER, RAG), leather=(APRON, APRON2, BOOT, BOOT2, SOLE, GLOVE), steel=(STEEL,), metal=(IRON,), wood=(WOOD,))
