"""Bram the Trader (hub NPC, role merchant): from a long way south, as round as he is tall, cheeks and nose like three apples over a moustache he
waxes every morning, light on his feet in a teal waistcoat and a very wide hat, under a pack that holds a little of everything he has ever bought."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#B47A50', '#B2533A', '#98493A', '#6A3C26'
HAIR, HAIR2, HAIR3, BROW = '#241A16', '#3C2E28', '#8C8078', '#221814'
SHIRT, VEST, VEST2, TROUSER, SASH = '#D9A44A', '#2F7F7C', '#22605F', '#5B4A5E', '#A8382E'
HAT, HATBAND, BOOT, BOOT2, SOLE, LEATHER, LEATHER2 = '#8A5F3C', '#5A3424', '#5A3D2B', '#7C573C', '#2A201A', '#8A5E3E', '#5C3E2C'
BRASS, CANVAS, ROLL1, ROLL2, ROLL3, ROPE, GLASS, STEEL = '#A9853F', '#B59A6C', '#3F6EA6', '#B04436', '#D8B25A', '#C9B083', '#F1E2B4', '#A9B0B5'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-merchant', {'gender': 1.0, 'age': 0.7, 'muscle': 0.3, 'weight': 1.0, 'proportions': 0.2, 'race': {'caucasian': 0.55, 'asian': 0.15, 'african': 0.3}},
             {'head/head-round': 1.0, 'head/head-fat-incr': 1.2, 'head/head-scale-horiz-incr': 0.8, 'neck/neck-double-incr': 0.8, 'stomach/stomach-pregnant-incr': 1.7, 'stomach/stomach-tone-decr': 1.0,
              'torso/torso-scale-depth-incr': 1.0, 'torso/torso-scale-horiz-incr': 0.6, 'hip/hip-scale-horiz-incr': 0.6, 'nose/nose-volume-incr': 1.3, 'nose/nose-point-width-incr': 1.3, 'nose/nose-scale-horiz-incr': 0.6,
              'cheek/*-cheek-volume-incr': 1.25, PUPPET + 'mouth-corner-puller': 1.0, 'eyes/*-eye-scale-incr': 1.0, 'eyes/*-eye-height2-incr': 0.9, 'eyes/*-eye-height1-incr': 0.5, PUPPET + 'eye-left-opened-up': 0.5,
              PUPPET + 'eye-right-opened-up': 0.5, PUPPET + 'eyebrows-left-up': 0.6, PUPPET + 'eyebrows-right-up': 0.6, 'ears/*-ear-lobe-incr': 0.6}, 1.62, head=1.08, hands=1.08)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#8A5A22', BROW, 1.6, low=0.07, arms=1.42, thin=0.7, years=0.9)
    legs = trousers(m, hem=1.29, ease=0.040, belt=True, key='merchant')
    linen = shirt(m, sleeve=1.48, ease=0.022, open_=0.06, cuff=0.14, wear=[legs], key='merchant')

    trunk = m.short(0.1)

    opening = lambda p: 0.030 + 0.30 * np.maximum(0, p[:, 1] - f.neck + 0.17) + 0.45 * np.maximum(0, f.waist - 0.06 - p[:, 1])  # noqa: E731

    def cut(p):
        neckline = np.hypot(p[:, 0], (p[:, 2] - 0.012)) > 0.090 - 0.5 * np.maximum(0, f.neck - 0.05 - p[:, 1])
        part = (np.abs(p[:, 0]) < opening(p)) & (p[:, 2] > 0.02)
        return (p[:, 1] > A['hips'][1] - 0.05 + 0.06 * (p[:, 2] < 0)) & (trunk.down(p) < 0.02) & neckline & ~part & (p[:, 1] < f.neck + 0.01)
    vest = drape(trunk, cut, ease=0.040, tight=lambda p: 0.0 * p[:, 0] - 0.01, pin=lambda p: np.maximum(0.8 * (p[:, 1] > f.neck - 0.055), 0.75 * np.clip(1 - (np.abs(p[:, 0]) - opening(p)) / 0.07, 0, 1) * (p[:, 2] > 0.02)), frames=40, stiff=1.8, wear=[linen.only(lambda p: m.down(p) < 0.12), legs], neat=12, key='merchant2')
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs), tris=1900, follow=6)
    f.wear('shirt', linen, SHIRT, tris=2400, hide=covered(vest, margin=0.03), folds=1.48)
    v = f.wear('vest', vest, VEST, tris=2400, thick=0.007)
    v.paint(Prim(lambda p: vest.cloud.near(p, vest.hem)[2] - 0.013, (0, 1.1, 0), 1.0), VEST2, 0.002, 0.95)
    f.cuffs(SHIRT, at=1.44, thick=0.013)
    lea = Straps(m, 'sash', f.falls, tris=2000, ao=0.8)
    y = f.waist - 0.050
    line, out = lea.round((0, y, 0), (0.04, 1, 0.10), 0.042, 0.009, SASH, off=0.011)
    lea.round((0, y - 0.012, 0), (-0.07, 1, 0.06), 0.024, 0.012, SASH, off=0.014)
    for sg in (1, -1):                                                      # the pack's own straps
        a_ = V(sg * 0.135, f.neck - 0.06, 0)
        lea.round(a_ + V(sg * 0.012, -0.15, 0), (1, sg * 0.10, 0), 0.019, 0.007, LEATHER2, n=64, off=0.002, keep=lambda p: (p[:, 1] > f.waist + 0.02) & (p[:, 1] < f.neck + 0.03))
    f.add(lea)
    gear = Worn(m, 'gear', 0.0032, 1300, follow=20, edge=0.0015)
    q, n = beside(line, out, (0.75, 0, 0.7))
    gear.add(shift(ell(q + n * 0.040 + V(0, -0.055, 0), (0.040, 0.050, 0.034)), lambda p: 0.004 * noise(p * [2, 0.6, 2], 0.03, 5)), LEATHER, 'hips', 0)   # his purse
    gear.add(torus(q + n * 0.034 + V(0, -0.010, 0), 0.019, 0.006), ROPE, 'hips', 0.002)
    q, n = beside(line, out, (0.12, 0, 1))
    for d, L in ((0.010, 0.17), (-0.022, 0.13)):                            # the ends of the sash
        a = q + n * 0.012 + V(d, 0, 0)
        gear.add(shift(box(a + V(d * 1.2, -L / 2, 0.006), (0.020, L / 2, 0.0035), 0.003, rot(0, 0, d * 260)), lambda p: 0.0028 * noise(p * [2.4, 0.5, 1], 0.03, 8)), SASH, 'hips', 0.002)
    front = [v_ for v_ in (0.10, 0.17, 0.24)]
    for i, d in enumerate(front):                                           # brass buttons down one edge
        yb = f.waist + 0.16 - d
        w = vest.v[(np.abs(vest.v[:, 1] - yb) < 0.012) & (vest.v[:, 0] > 0) & (vest.v[:, 2] > 0.02)]
        if len(w):
            e = w[w[:, 0].argmin()]
            gear.add(ell(e + V(0.016, 0, 0.007), (0.0085, 0.0085, 0.004)), BRASS, 'skin', 0)
    f.add(gear, boots(m, BOOT, SOLE, BOOT2, top=1.28, strap=LEATHER2, metal=BRASS))

    # --- The pack ---------------------------------------------------------------------------------------------------------
    back = min(x.v[(np.abs(x.v[:, 1] - f.neck + 0.22) < 0.05) & (np.abs(x.v[:, 0]) < 0.08)][:, 2].min() for x in (vest, linen))
    c = V(0, f.neck - 0.23, back - 0.115)
    worn = lambda p: 0.007 * noise(p, 0.09, 6) + 0.0025 * noise(p, 0.03, 7)  # noqa: E731
    pk = Worn(m, 'pack', 0.0058, 2300, edge=0.003)
    pk.add(shift(box(c, (0.165, 0.215, 0.098), 0.055), worn), CANVAS, 'chest', 0)
    pk.add(shift(box(c + V(0, 0.150, -0.008), (0.176, 0.080, 0.108), 0.05), worn), LEATHER, 'chest', 0.004)
    for sg in (1, -1):
        pk.add(shift(box(c + V(sg * 0.178, -0.075, 0), (0.040, 0.095, 0.068), 0.030), worn), LEATHER, 'chest', 0.006)
        pk.add(box(c + V(sg * 0.082, 0.02, -0.100), (0.0125, 0.215, 0.011), 0.004), LEATHER2, 'chest', 0.002)
        pk.add(without(box(c + V(sg * 0.082, 0.055, -0.115), (0.021, 0.018, 0.005), 0.003), box(c + V(sg * 0.082, 0.055, -0.115), (0.012, 0.010, 0.02), 0.002)), BRASS, 'chest', 0.001)
    pk.within(c - V(0.30, 0.27, 0.17), c + V(0.30, 0.28, 0.17))
    f.add(pk)
    rolls = Worn(m, 'rolls', 0.0052, 2100, edge=0.002)
    for (dy, dz, r, L, col, turn) in ((0.285, -0.020, 0.058, 0.235, ROLL1, 4), (0.375, -0.045, 0.046, 0.205, ROLL2, -7), (-0.262, -0.005, 0.054, 0.225, ROLL3, 3)):
        o = c + V(0, dy, dz)
        T = rot(0, 0, turn)
        wind = lambda p, o=o, T=T, r=r: 0.0025 * np.sin(np.hypot(*((p - o) @ T)[:, 1:].T) * 330) * (np.abs(((p - o) @ T)[:, 0]) > L - 0.012) + 0.004 * noise(p * [0.4, 1, 1], 0.03, 5)  # noqa: B023,E731
        rolls.add(shift(both(cone(o - T @ V(L + 0.05, 0, 0), o + T @ V(L + 0.05, 0, 0), r, r), box(o, (L, 0.2, 0.2), 0.006, T)), wind), col, 'chest', 0)
        for u in (-0.55, 0.55):
            rolls.add(torus(o + T @ V(L * u, 0, 0), r + 0.0015, 0.0055, axis=T @ V(1, 0, 0)), ROPE, 'chest', 0.001)
    rolls.within(c - V(0.32, 0.36, 0.16), c + V(0.32, 0.47, 0.14))
    f.add(rolls)
    odds = Worn(m, 'odds', 0.0034, 1500, edge=0.0015)
    p0 = c + V(-0.235, 0.10, -0.01)                                         # a pan and a lantern, each side
    odds.add(cone(p0 + V(0, 0.10, 0), p0, 0.006, 0.0075), STEEL, 'chest', 0)
    odds.add(without(shift(ell(p0 + V(-0.006, -0.085, 0), (0.022, 0.088, 0.088)), lambda p: 0 * p[:, 0]), ell(p0 + V(-0.026, -0.085, 0), (0.028, 0.080, 0.080))), STEEL, 'chest', 0.002)
    l0 = c + V(0.245, 0.02, -0.01)
    odds.add(cone(l0 + V(0, 0.05, 0), l0 + V(0, -0.05, 0), 0.027, 0.032), GLASS, 'chest', 0)
    odds.add(cone(l0 + V(0, 0.054, 0), l0 + V(0, 0.092, 0), 0.036, 0.010), BRASS, 'chest', 0.001)
    odds.add(cone(l0 + V(0, -0.060, 0), l0 + V(0, -0.052, 0), 0.036, 0.036), BRASS, 'chest', 0.001)
    odds.add(torus(l0 + V(0, 0.112, 0), 0.016, 0.003, axis=(0, 0, 1)), BRASS, 'chest', 0)
    for a in range(4):
        d = V(np.cos(a * np.pi / 2 + 0.6), 0, np.sin(a * np.pi / 2 + 0.6)) * 0.034
        odds.add(cone(l0 + d + V(0, 0.055, 0), l0 + d + V(0, -0.055, 0), 0.0032, 0.0032), BRASS, 'chest', 0.001)
    odds.within(c - V(0.33, 0.18, 0.13), c + V(0.33, 0.24, 0.13))
    f.add(odds)

    # --- His head ---------------------------------------------------------------------------------------------------------
    mid = k['mid']
    scalp = f.scalp(line=0.070, back=-0.070)
    f.cap(scalp, HAIR)
    under = lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.062)  # noqa: E731  what the hat leaves out
    f.add(Hair('hair', m, under, 190, 0.075, lambda p, t, root: np.stack([root[:, 0] * 3, -1.0 + 0 * t, -0.5 + 0.3 * t], 1), (HAIR, HAIR2, HAIR3), width=0.018, steps=4, lift=0.35, stiff=0.6, weight=0.3, off=0.004, layers=2, wave=0.003, seed=3))
    f.beard((HAIR, HAIR2, HAIR3), lambda p: 0.018 + 0.040 * np.exp(-(p[:, 0] / 0.014) ** 2), count=330, width=0.0085, wave=0.001, wide=0.024)   # a tuft on the chin: his cheeks are his own
    f.moustache((HAIR, HAIR2, HAIR3), 0.112, droop=0.42, curl=2.3, count=430, width=0.0062)
    f.brim('hat', HAT, mid + V(0, 0.080, -0.028), (0.104, 0.142), 0.168, 0.120, tilt=(-9, 0, -8), droop=0.10, curl=0.36, pinch=0.030, band_=HATBAND)
    f.trim(v, 0.018, 0.013, VEST2, SHIRT, 'diamond', radius=0.24)
    return f.lived_in().done(stout=0.06)


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#8A5A22',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(SHIRT, VEST, VEST2, TROUSER, SASH, CANVAS, ROPE), wool=(ROLL1, ROLL2, ROLL3), leather=(HAT, HATBAND, BOOT, BOOT2, SOLE, LEATHER, LEATHER2), metal=(BRASS,), steel=(STEEL,), smooth=(GLASS,))
