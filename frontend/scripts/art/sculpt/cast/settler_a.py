"""A settler met on the road (a villager by its rules): a farm boy of nineteen who grew a hand last summer, all wrists, ears
and freckles, a stalk of grass in his grin and straw hair under a straw hat, his trousers too short for him already."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#E2B08E', '#D4735A', '#B8685A', '#A0623E'
HAIR, HAIR2, HAIR3, BROW = '#9A6E34', '#C99A50', '#EAC77E', '#8E6632'
SHIRT, TROUSER, SCARF, STRAW, BAND = '#CFC3A4', '#56719A', '#B53F30', '#D9B868', '#7A4630'
BOOT, BOOT2, SOLE, LEATHER, LEATHER2, BRASS, SACK = '#614330', '#7E5A3F', '#2A201A', '#7A5238', '#54382A', '#A9853F', '#B79C70'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('mob-settler-a', {'gender': 0.85, 'age': 0.4, 'muscle': 0.35, 'weight': 0.12, 'race': {'caucasian': 1.0, 'asian': 0.0, 'african': 0.0}},
             {'head/head-oval': 0.6, 'nose/nose-point-up': 0.8, 'nose/nose-scale-vert-decr': 0.4, 'nose/nose-width1-decr': 0.4, 'ears/*-ear-wing-incr': 1.0, 'ears/*-ear-scale-incr': 0.6, 'mouth/mouth-scale-horiz-incr': 0.8,
              PUPPET + 'mouth-corner-puller': 1.0, PUPPET + 'mouth-open': 0.12, 'eyes/*-eye-scale-incr': 0.9, 'eyes/*-eye-height2-incr': 0.4, PUPPET + 'eyebrows-left-up': 0.8, PUPPET + 'eyebrows-right-up': 0.8, 'chin/chin-triangle': 0.6,
              'neck/neck-scale-vert-incr': 0.5, 'neck/neck-scale-horiz-decr': 0.3}, 1.84, grips=True, head=1.09, hands=1.14)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#5F8A4C', BROW, 1.2, arms=0.86, freckles=1.0)
    top = shirt(m, sleeve=0.92, ease=0.022, open_=0.09, cuff=0.08, wear=[], tail=f.waist - 0.15, key='setta')
    held = f.waist - 0.005                                                  # the braces hold them: his waist does not
    trunk = m.short(0.1)
    legs = drape(trunk, lambda p: (p[:, 1] < held) & (trunk.down(p) < 0) & (trunk.down(p, 'leg') < 1.62), ease=0.022, tight=lambda p: 0.30 * gauss(p[:, 1] - held + 0.02, 0.02),
                 pin=lambda p: (p[:, 1] > held - 0.03) * 0.9, frames=40, wear=[top], key='setta4')
    f.wear('shirt', top, SHIRT, tris=2500, hide=covered(legs, margin=0.03), folds=0.92)
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs, tucked=1.42, patch=0.0024), tris=2000, follow=8)
    f.cuffs(SHIRT, at=0.89)
    lea = Straps(m, 'braces', f.falls, tris=1700, ao=0.8)
    lea.round((0, held - 0.020, 0), (0, 1, 0.06), 0.015, 0.005, LEATHER2, off=0.002)
    for sg in (1, -1):
        a_, b_ = V(sg * 0.090, f.neck - 0.03, 0), V(sg * 0.080, held - 0.02, 0)
        lea.round((a_ + b_) / 2, np.cross(b_ - a_, (0, 0, 1)), 0.014, 0.0045, LEATHER, n=64, keep=lambda p: (p[:, 1] > held - 0.02) & (p[:, 1] < f.neck + 0.03))
    sho, hip = V(-0.100, f.neck - 0.035, 0), V(0.165, f.waist - 0.09, 0)
    line, out = lea.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.011, 0.005, LEATHER2, n=72, off=0.004)
    f.add(lea)
    bag = Worn(m, 'sack', 0.0046, 900, follow=30, edge=0.002)
    i = (line @ V(1, -1, -0.1)).argmax()
    q = line[i] + V(0.045, -0.085, 0.0)
    bag.add(shift(ell(q, (0.055, 0.092, 0.080)), lambda p: 0.007 * noise(p * [1, 0.6, 1], 0.05, 5)), SACK, 'hips', 0)
    bag.add(torus(q + V(-0.010, 0.080, 0), 0.026, 0.008), LEATHER2, 'hips', 0.003)
    bag.within(q - 0.13, q + 0.13)
    f.add(bag, boots(m, BOOT, SOLE, BOOT2, top=1.42, strap=LEATHER2))
    sc = Worn(m, 'scarf', 0.0044, 1000, follow=40, edge=0.002)
    fold = lambda p: 0.006 * noise(p * [1, 2.4, 1], 0.035, 5)  # noqa: E731
    ring_ = V(0, f.neck + 0.012, A['neck'][2] + 0.012)
    sc.add(shift(torus(ring_, 0.072, 0.018, axis=(0, 1, 0.30)), fold), SCARF, {'neck': 0.4, 'chest': 0.6}, 0)
    kn = ring_ + V(0.006, -0.030, 0.082)
    sc.add(shift(ell(kn, (0.019, 0.016, 0.014)), fold), SCARF, 'chest', 0.004)
    for sg, L in ((1, 0.085), (-1, 0.065)):
        sc.add(shift(ell(kn + V(sg * 0.022, -L * 0.5, 0.010), (0.020, L * 0.60, 0.005), rot(-8, 0, sg * 22)), fold), SCARF, 'chest', 0.004)
    f.add(sc)

    mid = k['mid']
    scalp = f.scalp(line=0.072, back=-0.066)
    f.cap(scalp, HAIR)
    under = lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.064)  # noqa: E731
    f.add(Hair('hair', m, under, 400, 0.095, lambda p, t, root: np.stack([root[:, 0] * 9, 0.1 - 1.1 * t, np.where(root[:, 2] > 0.03, 0.9, -0.5) - 0.2 * t], 1), (HAIR, HAIR2, HAIR3), width=0.0140, steps=6, lift=0.6, stiff=0.5, weight=0.35, off=0.007, layers=3, wave=0.005, seed=3))
    front = lambda p: (scalp(p) > 0) & (p[:, 2] > 0.045) & (p[:, 1] < mid[1] + 0.090)  # noqa: E731
    f.add(Hair('fringe', m, lambda p: front(p).astype(float), 84, 0.085, lambda p, t, root: np.stack([root[:, 0] * 6 + 0.45, 0.25 - 1.5 * t, 0.9 - 0.5 * t], 1), (HAIR, HAIR2, HAIR3), width=0.0130, steps=7, lift=0.8, stiff=0.55, weight=0.2, off=0.010, layers=3, wave=0.004, seed=8))
    stalk = Worn(m, 'stalk', 0.0018, 260, edge=0.0005, ao=0.2)
    q = k['mouth'] + V(-0.016, 0.001, -0.004)
    tip = q + V(-0.050, -0.012, 0.085)
    stalk.add(cone(q, tip, 0.0019, 0.0013), STRAW, 'head', 0)
    for i in range(5):
        c = q + (tip - q) * (0.76 + 0.07 * i)
        stalk.add(ell(c + V(0.0035 * (-1) ** i, 0.003, 0), (0.0034, 0.0030, 0.0075)), STRAW, 'head', 0.0005)
    f.add(stalk)
    f.brim('hat', STRAW, mid + V(0, 0.104, -0.045), (0.104, 0.142), 0.150, 0.110, tilt=(-19, 0, 6), droop=0.16, curl=0.14, pinch=0.012, band_=BAND, tris=2300)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#5F8A4C',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(SHIRT, TROUSER, SCARF, SACK), leather=(BAND, BOOT, BOOT2, SOLE, LEATHER, LEATHER2), metal=(BRASS,), straw=(STRAW,))
