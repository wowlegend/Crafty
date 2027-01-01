"""Odo of the family's house, Tansy's father: who bakes the village's bread and feeds whatever comes to the door. A big soft man of forty with a brown
beard he keeps short because of the flour, a kerchief round his head, a blue shirt rolled to the elbow, an apron that was white this morning, and a
pouch of grain on his hip that every hen in the village knows."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#CF9A70', '#C86E50', '#A85E4C', '#8A583A'
HAIR, HAIR2, HAIR3, BROW = '#54341F', '#7A5030', '#A87C4E', '#4A2E1A'
SHIRT, TROUSER, APRON, FLOUR, STRIPE, KERCHIEF = '#4C79A8', '#5A5148', '#DDD2B8', '#F4EEDF', '#3F6E96', '#C9553C'
BOOT, BOOT2, SOLE, LEATHER, SACK, GRAIN, ROPE = '#5A4232', '#7C5C42', '#2A201A', '#7A5238', '#B79C70', '#E2B658', '#B79A66'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-father', {'gender': 1.0, 'age': 0.58, 'muscle': 0.50, 'weight': 0.86, 'race': {'caucasian': 0.75, 'asian': 0.0, 'african': 0.25}},
             {'head/head-round': 0.5, 'head/head-fat-incr': 0.5, 'nose/nose-scale-horiz-incr': 0.5, 'nose/nose-volume-incr': 0.6, 'nose/nose-hump-incr': 0.4, 'stomach/stomach-pregnant-incr': 1.1, 'torso/torso-scale-depth-incr': 0.4,
              'cheek/*-cheek-volume-incr': 0.6, PUPPET + 'mouth-corner-puller': 0.70, 'eyes/*-eye-scale-incr': 1.1, 'eyes/*-eye-corner2-down': 0.6, PUPPET + 'eyebrows-left-up': 0.6, PUPPET + 'eyebrows-right-up': 0.6}, 1.82, head=1.05, hands=1.10)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#5A3A1E', BROW, 1.35, low=0.08, arms=0.80, thin=0.7, years=0.7)
    legs = trousers(m, hem=1.44, ease=0.030, belt=True, key='father')
    top = shirt(m, sleeve=0.84, ease=0.020, open_=0.055, cuff=0.08, wear=[legs], key='father')
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs, tucked=1.38, patch=0.0026), tris=1900, follow=6)
    f.wear('shirt', top, SHIRT, tris=2600, folds=0.84, follow=12)
    f.cuffs(SHIRT, at=0.81, thick=0.014)
    low = A['shin_L'][1] - 0.02
    a = f.apron(APRON, low, bib=0.130, chest=0.16, half=0.23, stiff=1.3, key='father', form=f.bell(low, 0.35))
    a.paint(Prim(lambda p: 0.03 - 0.12 * np.maximum(0, noise(p, 0.085, 5)) + 0.35 * np.maximum(0, np.abs(p[:, 1] - f.waist) - 0.12), (0, f.waist, 0.1), 0.7), FLOUR, 0.05, 0.9)
    f.trim(a, 0.050, 0.010, APRON, STRIPE, 'wave', where=lambda p: p[:, 1] < f.waist - 0.15, radius=0.34)
    lea = Straps(m, 'belts', f.falls, tris=1500, ao=0.8)
    line, out = lea.round((0, f.waist - 0.004, 0), (0, 1, 0.05), 0.012, 0.006, APRON)
    for sg in (1, -1):
        a_, b_ = V(sg * 0.095, f.neck - 0.03, 0), V(-sg * 0.10, f.waist + 0.02, 0)
        lea.round((a_ + b_) / 2, np.cross(b_ - a_, (0, 0, 1)), 0.012, 0.005, APRON, n=64, keep=lambda p, sg=sg: (p[:, 2] < 0.02) | (p[:, 1] > f.neck - 0.19))
    f.add(lea)
    gear = Worn(m, 'pouch', 0.0036, 1000, follow=24, edge=0.0015)           # the grain, its mouth rolled back, on his left hip
    q, n = beside(line, out, (0.95, 0, 0.45))
    c = q + n * 0.060 + V(0, -0.080, 0)
    slack = lambda p: 0.005 * noise(p * [1, 0.7, 1], 0.045, 5)  # noqa: E731
    gear.add(without(shift(ell(c, (0.070, 0.082, 0.066)), slack), ell(c + V(0, 0.082, 0), (0.050, 0.042, 0.046))), SACK, 'hips', 0)
    gear.add(shift(torus(c + V(0, 0.052, 0), 0.053, 0.0105), slack), SACK, 'hips', 0.003)
    gear.add(shift(ell(c + V(0, 0.040, 0), (0.048, 0.016, 0.044)), lambda p: 0.003 * noise(p, 0.007, 6)), GRAIN, 'hips', 0)
    gear.add(cone(c + V(0, 0.050, 0) - n * 0.048, q + n * 0.004, 0.010, 0.010), LEATHER, 'hips', 0.003)
    b_ = V(-0.004, f.waist - 0.010, 0)
    knot = beside(line, out, (0, 0, -1))
    for sg in (1, -1):                                                      # the apron's bow behind
        gear.add(shift(ell(knot[0] + knot[1] * 0.016 + V(sg * 0.034, 0.004, 0), (0.034, 0.017, 0.007), rot(0, 0, sg * 14)), slack), APRON, 'hips', 0.003)
        gear.add(shift(ell(knot[0] + knot[1] * 0.012 + V(sg * 0.020, -0.075, 0), (0.012, 0.070, 0.005), rot(0, 0, sg * 9)), slack), APRON, 'hips', 0.003)
    gear.within((-0.42, f.waist - 0.30, -0.42), (0.46, f.waist + 0.12, 0.40))
    f.add(gear, boots(m, BOOT, SOLE, BOOT2, top=1.42, strap=LEATHER))

    # --- His head: hair that curls out from under the kerchief, a beard, and flour on the end of his nose.
    f.sh[0].paint(shift(ell(k['nose'] + V(0.006, 0.004, 0.004), (0.010, 0.008, 0.012)), lambda p: 0.003 * noise(p, 0.006, 3)), FLOUR, 0.005, 0.6)
    mid = k['mid']
    scalp = f.scalp(line=0.068, back=-0.062)
    f.cap(scalp, HAIR)
    edge_ = lambda p: scalp(p) * (p[:, 1] > mid[1] - 0.036) * (p[:, 1] < mid[1] + 0.034 - 0.45 * np.maximum(0, 0.040 - p[:, 2]))  # noqa: E731
    f.add(Hair('hair', m, edge_, 230, 0.036, lambda p, t, root: np.stack([root[:, 0] * 7 + np.sin(root[:, 1] * 300 + 4 * t), 0.25 - 1.2 * t, np.where(root[:, 2] > 0.03, 0.2, -0.8) + 0 * t], 1), (HAIR, HAIR2, HAIR3), width=0.015, steps=5, lift=0.28, stiff=0.6, weight=0.2, off=0.005, layers=3, wave=0.004, curl=0.0015, seed=3))
    f.beard((HAIR, HAIR2, HAIR3), lambda p: 0.020 + 0.022 * np.exp(-(p[:, 0] / 0.034) ** 2), count=760, width=0.0092, wave=0.0010, low=0.046)
    f.moustache((HAIR, HAIR2, HAIR3), 0.046, droop=0.75, count=190, width=0.0070)
    ker = Worn(m, 'kerchief', 0.0048, 1700, edge=0.002)
    skull = m.plain(30)
    fold = lambda p: 0.0040 * noise(p * [1, 1, 2.0], 0.040, 3)  # noqa: E731
    line_ = lambda p: mid[1] + 0.050 - 0.45 * np.maximum(0, 0.040 - p[:, 2]) - p[:, 1]  # noqa: E731
    ker.add(Prim(lambda p: np.maximum(skull(p) - 0.017 - fold(p), line_(p)), mid + V(0, 0.03, -0.02), 0.22), KERCHIEF, 'head', 0)
    ker.add(band(lambda p: skull(p) - 0.016, mid + V(0, 0.056, 0.0), (0, 1, -0.45), 0.013, 0.006, reach=0.17, sink=0.004), KERCHIEF, 'head', 0.002)
    kn = V(0.006, mid[1] - 0.004, m.ahead - 0.165)
    ker.add(shift(ell(kn, (0.022, 0.017, 0.017)), fold), KERCHIEF, 'head', 0.005)
    for sg, L in ((1, 0.080), (-1, 0.064)):
        T = rot(24, 0, sg * 26)
        ker.add(shift(ell(kn + T @ V(0, -L * 0.60, -0.006), (0.021, L * 0.60, 0.006), T), fold), KERCHIEF, 'head', 0.006)
    ker.within(mid + V(-0.17, -0.16, -0.26), mid + V(0.17, 0.26, 0.18))
    f.add(ker)
    return f.lived_in('#D9CDB2').done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#5A3A1E',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(SHIRT, TROUSER, APRON, FLOUR, STRIPE, KERCHIEF, SACK, ROPE), leather=(BOOT, BOOT2, SOLE, LEATHER), straw=(GRAIN,))
