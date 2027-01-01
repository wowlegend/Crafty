"""Tansy of the family's house, seven, who is going to be a hero: a shirt of her brother's to her knees with the sleeves rolled, a blanket for a
cape, a rope for a sword belt, a sword her mother cut from a fence rail, one plait still in and the other long since out."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, Locks, matter
from hair import COMBED
from _wear import Cloak, cape, stitches

SKIN, BLUSH, LIP, SHADE = '#E3B491', '#DB7D66', '#C27466', '#D39A78'
HAIR, HAIR2, HAIR3, BROW = '#8A3E1E', '#BC5E2C', '#E08A48', '#8A4A28'
SHIRT, BREECH, BLANKET, STRIPE, ROPE, RIBBON = '#D9D0B4', '#6B5A44', '#B8402E', '#E8C878', '#B79A66', '#3F8C8A'
PLAIT = '#9A4822'
BOOT, BOOT2, SOLE, LEATHER, WOOD, WOOD2 = '#6A4A34', '#8A6442', '#2A201A', '#7A5238', '#B98A54', '#8C6238'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


# A child's face is short and round: big eyes low in it, a button of a nose, hardly a chin, and all of it on a thin neck. A grown-up's, made small, was a small grown-up.
FACE = {'head/head-age-decr': 1.0, 'head/head-round': 0.7, 'head/head-scale-vert-decr': 0.35, 'forehead/forehead-scale-vert-decr': 0.5, 'neck/neck-scale-horiz-decr': 1.0, 'neck/neck-scale-depth-decr': 1.0,
        'neck/neck-double-decr': 1.0, 'chin/chin-width-decr': 0.7, 'chin/chin-prominent-incr': 0.3, 'nose/nose-point-up': 0.7, 'nose/nose-scale-vert-decr': 0.8, 'nose/nose-scale-horiz-decr': 0.7, 'nose/nose-volume-decr': 0.5,
        'mouth/mouth-laugh-lines-in': 1.0, 'mouth/mouth-scale-horiz-decr': 0.15, 'eyes/*-eye-scale-incr': 1.8, 'eyes/*-eye-height2-incr': 1.15, 'eyes/*-eye-height1-incr': 0.4, 'eyes/*-eye-bag-decr': 1.0, 'eyes/*-eye-trans-down': 0.25, 'eyes/*-eye-trans-out': 0.4,
        'cheek/*-cheek-volume-incr': 0.7, PUPPET + 'mouth-corner-puller': 0.95, PUPPET + 'eyebrows-left-up': 0.6, PUPPET + 'eyebrows-right-up': 0.45, 'torso/measure-shoulder-dist-decr': 0.7}


def person(play=False):
    return Folk('hero-tansy' if play else 'hub-kid', {'gender': 0.25, 'age': 0.150, 'muscle': 0.45, 'weight': 0.40, 'proportions': 0.5, 'race': {'caucasian': 1.0, 'asian': 0.0, 'african': 0.0}},
             FACE, 1.24, head=1.17 if play else 1.20, hands=1.06, **({'arms': 12} if play else {}))


def make(play=False):
    """play: as a hero one can be (hero_tansy.py): empty hands, her arms as the other heroes' are held, and her blanket white, to be dyed."""
    blanket, key = ('#E4E4E6', 'play') if play else (BLANKET, '')
    f = person(play)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#4F8A5A', BROW, 0.8, low=0.08, arms=0.80, freckles=0.9)
    f.sh[0].ao = 0.30                                                          # a round young face holds few shadows
    legs = trousers(m, hem=1.72, ease=0.018, key='kid2' + key)
    top = shirt(m, sleeve=0.86, ease=0.022, open_=0.085, wide=0.10, cuff=0.06, tail=f.waist - 0.05, key='kid4' + key, high=0.004)
    f.wear('breeches', legs, BREECH, tris=1200, follow=8)
    f.wear('shirt', top, SHIRT, tris=1700, folds=0.86)
    f.skirt('tunic', SHIRT, A['shin_L'][1] + 0.105, wide=0.175, ease=0.016, gather=0.10, tris=1300, key='2' + key)
    f.cuffs(SHIRT, at=0.82, thick=0.013, half=0.018)
    rope = Straps(m, 'rope', f.falls, tris=700, ao=0.8)
    for i, dy in enumerate((0.0, 0.017)):
        rope.round((0, f.waist - 0.035 + dy, 0), (0.05 * (-1) ** i, 1, 0.10), 0.008, 0.007, ROPE, off=0.002)
    f.add(rope, boots(m, BOOT, SOLE, BOOT2, top=1.50, strap=LEATHER))
    kn = V(0.045, f.waist - 0.03, 0)
    kn[2] = top.v[(np.abs(top.v[:, 0] - kn[0]) < 0.02) & (np.abs(top.v[:, 1] - kn[1]) < 0.02)][:, 2].max() + 0.014
    ends = Worn(m, 'knot', 0.0034, 420, follow=20, edge=0.001)
    ends.add(ell(kn, (0.013, 0.012, 0.010)), ROPE, 'hips', 0)
    for sg, L in ((1, 0.11), (-0.4, 0.085)):
        ends.add(cone(kn, kn + V(0.030 * sg, -L, 0.012), 0.0062, 0.0050), ROPE, 'hips', 0.003)
        ends.add(ell(kn + V(0.030 * sg, -L - 0.008, 0.012), (0.009, 0.014, 0.008)), ROPE, 'hips', 0.003)
    f.add(ends)
    # --- The blanket, knotted at the throat.
    cl = cape(m, length=0.72, half=76 if play else 104, flare=0.10 if play else 0.15, wear=f.falls[:], key='kid2' + key, stiff=1.1, lift=0.014)
    if play:
        cp = f.add(Cloak(m, 'cape', cl, blanket, f.r, f.neck, (0.09, 0.27, 0.47, 0.71), relief=stitches, tris=3000, thick=0.008, follow=60, deep=9.0))
        f.cloak = cp.extras
    else:
        cp = f.wear('cape', cl, blanket, tris=2200, thick=0.008, follow=60, deep=9.0)
    f.trim(cp, 0.050, 0.014, blanket, STRIPE, 'wave', where=lambda p: p[:, 1] < f.neck - 0.20, radius=0.26)
    tie = Worn(m, 'tie', 0.0038, 620, follow=30, edge=0.002)
    c = V(0, f.neck - 0.018, 0)
    near = m.v[(np.abs(m.v[:, 0]) < 0.02) & (np.abs(m.v[:, 1] - c[1]) < 0.015)]
    c[2] = near[:, 2].max() + 0.026
    fold = lambda p: 0.004 * noise(p * [1, 2.0, 1], 0.025, 5)  # noqa: E731
    tie.add(shift(ell(c, (0.018, 0.015, 0.014)), fold), blanket, 'chest', 0)
    for sg in (1, -1):
        tie.add(shift(ell(c + V(sg * 0.017, -0.034, 0.003), (0.012, 0.030, 0.006), rot(0, 0, sg * 24)), fold), blanket, 'chest', 0.005)
    f.add(tie)
    # --- Her hair: a fringe she cut herself, a plait, and what was one.
    mid = k['mid']
    scalp = f.scalp(line=0.062, back=-0.064)
    f.cap(scalp, HAIR)

    def flow(p, t, root):
        # Out from the parting and over the round of the head, then straight down; what grows over the brow goes to the side, clear of the eyes.
        high = smooth(mid[1] + 0.055, mid[1] + 0.110, p[:, 1]) * smooth(0.082, 0.040, np.abs(p[:, 0]))
        brow = smooth(m.ahead + 0.015, m.ahead + 0.050, root[:, 2]) * smooth(0.070, 0.045, np.abs(p[:, 0]))
        side = np.sign(root[:, 0] + 0.012)
        down = np.stack([side * (0.10 + 0.95 * high), -0.05 * high - 1.15 * (1 - high), -0.40 * (1 - 0.5 * t) - 0.35 * high], 1)
        return down * (1 - brow)[:, None] + np.stack([side, -0.30 + 0 * t, -0.45 + 0 * t], 1) * brow[:, None]
    Grown = lambda *a, width, **how: Locks(*a, width=width * 0.85, **(COMBED | how))
    f.add(Grown('hair', m, scalp, 460 if play else 300, lambda p: 0.085 + 0.060 * smooth(mid[1] + 0.02, mid[1] + 0.10, p[:, 1]), flow, (HAIR, HAIR2, HAIR3), width=0.018, steps=9, lift=0.06, stiff=0.85, weight=0.25, off=0.0045, layers=3, wave=0.0025))
    front = lambda p: ((scalp(p) > 0) & (p[:, 2] > m.ahead + 0.020) & (np.abs(p[:, 0]) < 0.052)).astype(float)  # noqa: E731
    bangs = lambda p: ((scalp(p) > 0) & (p[:, 2] > m.ahead + 0.004) & (np.abs(p[:, 0]) < 0.066)).astype(float)  # noqa: E731
    f.add(Grown('bangs', m, bangs, 74 if play else 62, lambda p: 0.062 - 0.012 * smooth(0.02, -0.03, p[:, 0]), lambda p, t, root: np.stack([root[:, 0] * 5 + 0.30, -0.25 - 1.1 * t, 0.85 - 1.0 * t], 1), (HAIR, HAIR2, HAIR3), width=0.015, steps=7, lift=0.35, stiff=0.7, weight=0.3, off=0.010, layers=2, seed=5, wave=0.003))
    f.add(Grown('fringe', m, front, 30, lambda p: 0.040 + 0.008 * smooth(-0.03, 0.03, p[:, 0]), lambda p, t, root: np.stack([root[:, 0] * 6 + 1.05, 0.10 - 1.2 * t, 0.7 - 0.6 * t], 1), (HAIR, HAIR2, HAIR3), width=0.015, steps=6, lift=0.5, stiff=0.65, weight=0.15, off=0.009, layers=2, seed=3, wave=0.003))
    plait = Worn(m, 'plait', 0.0034, 1200, edge=0.0015, ao=0.6)
    a = V(0.082, mid[1] - 0.030, m.ahead - 0.055)
    for i in range(6):
        q = a + V(0.020 * np.sin(i * 0.5) + 0.004 * i, -0.030 * i, 0.010 * i)
        for sg in (1, -1):
            plait.add(ell(q + V(sg * 0.007, 0.006 * sg, 0), (0.0125 - 0.0008 * i, 0.021, 0.0125 - 0.0008 * i), rot(0, 0, sg * 34)), PLAIT if i % 2 else HAIR, 'head', 0.002)
    q = a + V(0.028, -0.176, 0.056)
    plait.add(ell(q, (0.012, 0.007, 0.012)), RIBBON, 'head', 0.001)
    for sg in (1, -1):
        plait.add(ell(q + V(sg * 0.016, 0.004, 0.006), (0.016, 0.008, 0.005), rot(0, 0, sg * 24)), RIBBON, 'head', 0.002)
    plait.add(ell(q + V(0.002, -0.024, 0.002), (0.011, 0.020, 0.011)), PLAIT, 'head', 0.003)
    f.add(plait)
    loose = lambda p: ((p[:, 0] < -0.045) & (scalp(p) > 0) & (p[:, 1] < mid[1] + 0.01)).astype(float)  # noqa: E731
    f.add(Grown('loose', m, loose, 60 if play else 36, 0.150, lambda p, t, root: np.stack([-0.10 + 0.1 * t, -1.0 + 0 * t, -0.05 + 0.3 * t], 1), (HAIR, HAIR2, HAIR3), width=0.016, steps=7, lift=0.15, stiff=0.8, weight=0.5, off=0.008, layers=2, seed=8, wave=0.005))
    if play:
        return f.lived_in()
    # --- The sword.
    sw, g, up, edge = f.tool('sword')
    R = np.stack([edge, up, np.cross(edge, up)], 1)
    grain = lambda p: 0.0012 * noise(p * [1, 0.3, 1], 0.02, 5)  # noqa: E731
    sw.add(shift(box(g + up * 0.33, (0.021, 0.250, 0.0070), 0.004, R), grain), WOOD, 'hand_R', 0)
    sw.add(shift(cone(g + up * 0.56, g + up * 0.625, 0.020, 0.005, flat=(R[:, 2], 0.34)), grain), WOOD, 'hand_R', 0.004)
    sw.add(cone(g - up * 0.075, g + up * 0.09, 0.0115, 0.0115), WOOD2, 'hand_R', 0.002)
    sw.add(shift(box(g + up * 0.078, (0.066, 0.0125, 0.0105), 0.004, R), grain), WOOD2, 'hand_R', 0.002)
    for i in range(3):
        sw.add(torus(g + up * (0.070 + 0.010 * i), 0.0170, 0.0042, axis=up + edge * 0.5 * (-1) ** i), ROPE, 'hand_R', 0.001)
    sw.add(ball(g - up * 0.080, 0.0160), WOOD2, 'hand_R', 0.003)
    ends_ = np.stack([g - up * 0.11, g + up * 0.65])
    sw.within(ends_.min(0) - 0.09, ends_.max(0) + 0.09)
    f.add(sw)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#4F8A5A',), hair=(HAIR, HAIR2, HAIR3, BROW, PLAIT), cloth=(SHIRT, BREECH, BLANKET, STRIPE, ROPE, RIBBON), leather=(BOOT, BOOT2, SOLE, LEATHER), wood=(WOOD, WOOD2))
