"""Mara the Smith (hub NPC, role smith): a powerful, warm woman with thick copper hair tied high in a teal rag, sleeves rolled over
arms that swing iron all day, and a scorched leather apron. The hammer is in her hand because she never puts it down."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter

SKIN, BLUSH, LIP, SHADE = '#D9A585', '#C96F58', '#A8554A', '#7E4632'
HAIR, HAIR2, HAIR3, BROW = '#7E3517', '#A84E22', '#CF7A3E', '#6B3018'
SHIRT, TROUSER, APRON, APRON2 = '#CDC0A2', '#4C5A72', '#7D5236', '#4E3223'
RAG, BOOT, BOOT2, SOLE, STEEL, IRON, WOOD, GLOVE = '#2F8C8A', '#5A3C2A', '#77523A', '#251C17', '#A9B0B5', '#5B5A5C', '#8A6440', '#5E3F2C'
globals().update(LOOK)


def make():
    f = Folk('hub-smith', {'gender': 0.0, 'age': 0.52, 'muscle': 0.80, 'weight': 0.52, 'race': {'caucasian': 0.8, 'asian': 0.1, 'african': 0.1}},
             {'eyes/*-eye-scale-incr': 0.25, 'expression/units/caucasian/mouth-corner-puller': 0.5, 'cheek/*-cheek-volume-incr': 0.3, 'torso/measure-shoulder-dist-incr': 0.4, 'nose/nose-scale-vert-decr': 0.2}, 1.75)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#4E7A4A', BROW, 1.1, arms=0.86, freckles=0.4, years=0.15)
    # Soot, where she wiped her face with the back of a glove.
    f.sh[0].paint(shift(ell(k['eye'] + V(0.022, -0.034, 0.0), (0.019, 0.007, 0.03), rot(0, 0, 24)), lambda p: 0.005 * noise(p, 0.008, 3)), '#3A2A24', 0.006, 0.45)
    legs = trousers(m, hem=1.34, ease=0.020, key='smith')
    top = shirt(m, sleeve=0.92, ease=0.026, open_=0.12, cuff=0.10, wear=[legs], key='smith')
    f.wear('trousers', legs, TROUSER, tris=1500, follow=6)
    f.wear('shirt', top, SHIRT, tris=3000)
    f.cuffs(SHIRT, at=0.90)
    a = f.apron(APRON, A['shin_L'][1] + 0.02, bib=0.120, chest=0.15, half=0.21)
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
    f.add(boots(m, BOOT, SOLE, BOOT2, top=1.26, strap=None), gloves(m, GLOVE, start=1.80))

    # --- Hair, up and out of the fire ---------------------------------------------------------------------------------
    knot = V(0, f.top - 0.010, -0.082)
    scalp = f.scalp()
    f.cap(scalp, HAIR)

    def up(p, t, root):
        d = knot + V(0, 0.006, 0.012) - p
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    f.add(Hair('hair', m, scalp, 460, lambda p: np.linalg.norm(p - knot, axis=1) * 1.05 + 0.01, up, (HAIR, HAIR2, HAIR3), width=0.018, steps=6, lift=0.22, stiff=0.85, weight=0.02, off=0.0036, layers=3, wave=0.0012))
    f.r.chain('tail', 'head', [knot + V(0, 0.02, -0.03), knot + V(0, -0.02, -0.12), knot + V(0, -0.13, -0.155), knot + V(0, -0.24, -0.150)], spring=(0.26, 0.20, 6))
    tail = Hair('tail', m, lambda p: (np.linalg.norm(p - knot, axis=1) < 0.05).astype(float), 170, lambda p: np.full(len(p), 0.32), lambda p, t, root: np.stack([(root[:, 0]) * 7 * (1 - t), 1.1 - 3.6 * t, -1.0 + 0.8 * t], 1),
                (HAIR, HAIR2, HAIR3), width=0.022, steps=8, lift=0.2, stiff=0.6, weight=0.15, off=-1, layers=3, seed=9, wave=0.004,
                bones=lambda p, t, names: _along(p, t, names))
    f.add(tail)
    wisp = lambda p: ((np.abs(np.abs(p[:, 0]) - 0.055) < 0.010) & (p[:, 2] > 0.030) & (p[:, 1] > k['mid'][1] + 0.02) & (scalp(p) > 0)).astype(float)  # noqa: E731
    f.add(Hair('wisps', m, wisp, 20, 0.12, lambda p, t, root: np.stack([np.sign(root[:, 0]) * (0.5 - 0.7 * t), -0.8 - t, 0.4 - 0.7 * t], 1), (HAIR2, HAIR2, HAIR3), width=0.010, steps=6, lift=0.5, stiff=0.6, weight=0.4, off=0.008, layers=2, seed=5, wave=0.004))
    rag = Worn(m, 'rag', 0.0040, 900, edge=0.002)
    crease = lambda p: 0.004 * noise(p * [1, 3, 1], 0.03, 7)  # noqa: E731
    rag.add(shift(torus(knot + V(0, 0.004, -0.006), 0.034, 0.015, axis=(0, 0.6, -0.8)), crease), RAG, 'head', 0)
    for sg, L in ((1, 0.085), (-1, 0.065)):
        q = knot + V(sg * 0.026, 0.024, 0.008)                               # its ends stand off the knot and fall over
        for a, u in ((28, 0.0), (-30, 0.55)):
            rag.add(shift(ell(q + V(sg * L * (0.25 + u * 0.8), L * (0.12 + 0.10 * (u > 0)), 0.0), (L * 0.36, 0.006, 0.019), rot(0, 0, sg * a)), crease), RAG, 'head', 0.008)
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


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW, '#3A2A24'), wet=('#4E7A4A',), hair=(HAIR, HAIR2, HAIR3), cloth=(SHIRT, TROUSER, RAG), leather=(APRON, APRON2, BOOT, BOOT2, SOLE, GLOVE), steel=(STEEL,), metal=(IRON,), wood=(WOOD,))
