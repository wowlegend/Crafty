"""A settler met on the road (a villager by its rules): a long, weathered, good-natured farmer in a straw hat, sleeves rolled, a red
neckerchief, his trousers held up by leather braces and his dinner in a sack at his hip."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter

SKIN, BLUSH, LIP, SHADE = '#D3A080', '#C06A52', '#A65F4E', '#8A5640'
HAIR, HAIR2, HAIR3, BROW = '#7E5F42', '#A07E58', '#C4A477', '#6B4F38'
SHIRT, TROUSER, SCARF, STRAW, BAND = '#CFC3A4', '#56719A', '#B53F30', '#D9B868', '#7A4630'
BOOT, BOOT2, SOLE, LEATHER, LEATHER2, BRASS, SACK = '#614330', '#7E5A3F', '#2A201A', '#7A5238', '#54382A', '#A9853F', '#B79C70'
globals().update(LOOK)


def make():
    f = Folk('mob-settler-a', {'gender': 1.0, 'age': 0.70, 'muscle': 0.58, 'weight': 0.34, 'race': {'caucasian': 0.8, 'asian': 0.1, 'african': 0.1}},
             {'nose/nose-hump-incr': 0.3, 'nose/nose-scale-vert-incr': 0.3, 'cheek/*-cheek-bones-incr': 0.3, 'expression/units/caucasian/mouth-corner-puller': 0.35, 'chin/chin-height-incr': 0.3}, 1.82, grips=True)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#5C7FA0', BROW, 1.5, arms=0.92, years=0.7, stubble=0.5)
    top = shirt(m, sleeve=0.98, ease=0.030, open_=0.09, cuff=0.08, wear=[], tail=f.waist - 0.15, key='setta')
    held = f.waist - 0.005                                                  # the braces hold them: his waist does not
    legs = drape(m, lambda p: (p[:, 1] < held) & (m.down(p) < 0) & (m.down(p, 'leg') < 1.48), ease=0.030, tight=lambda p: 0.30 * gauss(p[:, 1] - held + 0.02, 0.02),
                 pin=lambda p: (p[:, 1] > held - 0.03) * 0.9, frames=40, wear=[top], key='setta4')
    f.wear('shirt', top, SHIRT, tris=2500, hide=covered(legs, margin=0.03))
    f.wear('trousers', legs, TROUSER, tris=2000, follow=8)
    f.cuffs(SHIRT, at=0.95)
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
    f.add(bag, boots(m, BOOT, SOLE, BOOT2, top=1.28, strap=LEATHER2))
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
    f.add(Hair('hair', m, under, 170, 0.060, lambda p, t, root: np.stack([root[:, 0] * 2, -1.0 + 0 * t, -0.6 + 0.3 * t], 1), (HAIR, HAIR2, HAIR3), width=0.017, steps=4, lift=0.30, stiff=0.6, weight=0.3, off=0.004, layers=2, wave=0.002, seed=3))
    f.moustache((HAIR, HAIR2, HAIR3), 0.062, droop=1.2, count=110, width=0.011)
    f.brim('hat', STRAW, mid + V(0, 0.080, -0.030), (0.098, 0.139), 0.150, 0.110, tilt=(-5, 0, 4), droop=0.20, curl=0.10, pinch=0.012, band_=BAND, tris=2300)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#5C7FA0',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(SHIRT, TROUSER, SCARF, SACK), leather=(BAND, BOOT, BOOT2, SOLE, LEATHER, LEATHER2), metal=(BRASS,), straw=(STRAW,))
