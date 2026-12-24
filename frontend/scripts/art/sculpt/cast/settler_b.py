"""A settler met on the road (a villager by its rules): a broad, unhurried homesteader with a laugh you can hear in the next field, brass hoops
in her ears under a high teal headwrap, a russet bodice over a cream blouse, an ochre skirt hitched up over a blue one, and a satchel of seed on her hip."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter

SKIN, BLUSH, LIP, SHADE = '#7A4A2E', '#8A3A28', '#7E3832', '#3E2216'
HAIR, HAIR2, HAIR3, BROW = '#1C1412', '#33241E', '#4E3A30', '#1E1512'
BLOUSE, BODICE, BODICE2, OVER, UNDER, KERCHIEF, LACE = '#D3C6A6', '#9E4232', '#742C24', '#D29A42', '#3F6590', '#2F8C8A', '#E3D3A8'
SHOE, SOLE, LEATHER, LEATHER2, STEEL, BRASS = '#5E4230', '#2A201A', '#8A5E3E', '#5C3E2C', '#A9B0B5', '#A9853F'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('mob-settler-b', {'gender': 0.0, 'age': 0.6, 'muscle': 0.65, 'weight': 0.95, 'race': {'caucasian': 0.05, 'asian': 0.05, 'african': 0.9}},
             {'head/head-round': 0.5, 'head/head-scale-horiz-incr': 0.4, 'cheek/*-cheek-volume-incr': 0.9, 'cheek/*-cheek-bones-incr': 0.8, 'nose/nose-scale-horiz-incr': 0.6, 'mouth/mouth-lowerlip-volume-incr': 0.8, 'mouth/mouth-upperlip-volume-incr': 0.8,
              'mouth/mouth-scale-horiz-incr': 0.4, PUPPET + 'mouth-corner-puller': 0.75, 'eyes/*-eye-scale-incr': 0.8, 'eyes/*-eye-corner2-up': 0.5}, 1.70, head=1.08, hands=1.05)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#3A2212', BROW, 1.3, arms=0.92, years=0.6)
    blouse = shirt(m, sleeve=0.97, ease=0.022, open_=0.11, wide=0.22, cuff=0.10, tail=f.waist - 0.05, key='settb')
    f.wear('blouse', blouse, BLOUSE, tris=2400, folds=0.97)
    under = f.skirt('under', UNDER, 0.12, wide=0.34, tris=2400)
    hitch = lambda p: 0.13 + 0.17 * smooth(-0.05, 0.22, p[:, 0])  # noqa: E731
    f.trim(under, 0.040, 0.020, KERCHIEF, LACE, 'diamond', where=lambda p: p[:, 1] < 0.4, radius=0.34)
    over = f.skirt('over', OVER, 0.14, wide=0.355, ease=0.030, lift=hitch, tris=2600)
    f.cuffs(BLOUSE, at=0.94)

    trunk = m.short(0.1)

    def cut(p):
        top = f.neck - 0.215 + 0.030 * np.exp(-((np.abs(p[:, 0]) - 0.075) / 0.04) ** 2) * (p[:, 2] > 0)          # laced under the bust, over the blouse
        return (p[:, 1] > f.waist - 0.035 - 0.05 * np.exp(-(p[:, 0] / 0.05) ** 2) * (p[:, 2] > 0)) & (p[:, 1] < top) & (trunk.down(p) < 0.0)
    bodice = drape(trunk, cut, ease=0.050, tight=lambda p: 0.10 * gauss(p[:, 1] - f.waist - 0.02, 0.05) + 0.03, frames=36, stiff=2.6,
                   pin=lambda p: ((p[:, 1] > f.neck - 0.240) | (p[:, 1] < f.waist + 0.012)) * 0.8, wear=f.falls[:], neat=12, key='settb3')
    b = f.wear('bodice', bodice, BODICE, tris=1900, thick=0.007)
    b.paint(Prim(lambda p: bodice.cloud.near(p, bodice.hem)[2] - 0.012, (0, 1.1, 0), 1.0), BODICE2, 0.002, 0.95)
    lace = Worn(m, 'lace', 0.0026, 700, follow=30, edge=0.001)

    def on(x, y):
        w = bodice.v[(np.abs(bodice.v[:, 1] - y) < 0.014) & (np.abs(bodice.v[:, 0] - x) < 0.014) & (bodice.v[:, 2] > 0)]
        return V(x, y, (w[:, 2].max() if len(w) else 0.12) + 0.0055)
    ys = np.linspace(f.waist + 0.005, f.neck - 0.237, 5)
    for i, y in enumerate(ys):
        for sg in (1, -1):
            lace.add(torus(on(sg * 0.026, y), 0.0042, 0.0014, axis=(0, 0, 1)), STEEL, 'skin', 0)
            if i + 1 < len(ys):
                lace.add(cone(on(sg * 0.026, y), on(-sg * 0.026, ys[i + 1]), 0.0024), LACE, 'skin', 0)
    f.add(lace)
    lea = Straps(m, 'belts', f.falls, tris=700, ao=0.8)
    sho, hip = V(-0.095, f.neck - 0.035, 0), V(0.185, f.waist - 0.12, 0)
    line, out = lea.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.013, 0.005, LEATHER2, n=72, off=0.004)
    f.add(lea)
    bag = Worn(m, 'satchel', 0.0036, 900, follow=30, edge=0.0015)
    i = (line @ V(1, -1, 0.1)).argmax()
    q, R = line[i] + V(0.040, -0.070, 0.015), rot(0, 74, 0)
    worn = lambda p: 0.003 * noise(p, 0.03, 6)  # noqa: E731
    bag.add(shift(box(q, (0.088, 0.070, 0.034), 0.020, R), worn), LEATHER, 'hips', 0)
    bag.add(shift(box(q + R @ V(0, 0.028, 0.004), (0.092, 0.048, 0.037), 0.018, R), worn), LEATHER2, 'hips', 0.002)
    bag.add(box(q + R @ V(0, -0.018, 0.043), (0.010, 0.022, 0.003), 0.002, R), STEEL, 'hips', 0.001)
    bag.within(q - 0.14, q + 0.14)
    f.add(bag, boots(m, SHOE, SOLE, LEATHER2, top=1.62))

    mid = k['mid']
    scalp = f.scalp(line=0.064)
    f.cap(scalp, HAIR)
    edge_ = lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.072 - 0.80 * np.maximum(0, 0.060 - p[:, 2]))  # noqa: E731  what the wrap leaves out
    f.add(Hair('hair', m, edge_, 150, 0.035, lambda p, t, root: np.stack([np.sin(root[:, 1] * 400 + t * 5), 0.6 + 0 * t, np.cos(root[:, 0] * 500 + t * 5) - 0.4], 1), (HAIR, HAIR2, HAIR3), width=0.013, steps=5, lift=0.4, stiff=0.7, weight=0.0, off=0.004, layers=2, wave=0.003, curl=0.002))
    # A headwrap wound up high, folded into a fan over the brow, and brass hoops: she is known by it from the next hill.
    wrap = Worn(m, 'wrap', 0.0050, 2300, edge=0.0025)
    skull = m.plain(30)
    fold = lambda p: 0.0050 * noise(p * [1, 1, 2.0], 0.045, 3)  # noqa: E731
    low = lambda p: mid[1] + 0.060 - 0.80 * np.maximum(0, 0.060 - p[:, 2]) - p[:, 1]  # noqa: E731
    wound = lambda p: 0.0060 * np.abs(np.sin((p[:, 1] - 0.55 * p[:, 2] + 0.10 * p[:, 0]) * 95 + 0.8 * noise(p, 0.08, 9)))  # noqa: E731
    wrap.add(Prim(lambda p: np.maximum.reduce([skull(p) - 0.026 - 0.022 * smooth(0.0, -0.08, p[:, 2]) - wound(p), low(p), mid[1] - 0.060 - p[:, 1]]), mid + V(0, 0.03, -0.02), 0.22), KERCHIEF, 'head', 0)
    crown = mid + V(0, 0.145, -0.085)
    T = rot(-24, 0, 5)
    turns = lambda p: 0.0065 * np.abs(np.sin((((p - crown) @ T)[:, 1] + 0.016 * np.sin(np.arctan2(*((p - crown) @ T)[:, [0, 2]].T))) * 88))  # noqa: E731
    wrap.add(shift(ell(crown, (0.108, 0.098, 0.112), T), turns), KERCHIEF, 'head', 0.012)
    wrap.add(shift(ell(crown + T @ V(0.006, 0.076, 0.012), (0.066, 0.046, 0.066), T), lambda p: 0.7 * turns(p)), KERCHIEF, 'head', 0.010)
    kn = mid + V(0.018, 0.106, 0.046)
    wrap.add(shift(ell(kn, (0.034, 0.026, 0.024), rot(0, 0, 20)), fold), OVER, 'head', 0.006)
    for a_, L in ((26, 0.070), (-38, 0.062), (74, 0.052)):
        R_ = rot(-14, 0, a_)
        wrap.add(shift(ell(kn + R_ @ V(0, L * 0.72, 0), (0.026, L * 0.62, 0.0085), R_), fold), OVER, 'head', 0.006)
    wrap.within(mid + V(-0.17, -0.09, -0.24), mid + V(0.17, 0.34, 0.20))
    f.add(wrap)
    rings = Worn(m, 'hoops', 0.0024, 500, edge=0.0008, ao=0.3)
    for sg in (1, -1):
        ear = m.v[(m.v[:, 0] * sg > 0.06) & (np.abs(m.v[:, 2]) < 0.03) & (m.v[:, 1] > k['nose'][1] - 0.02) & (m.v[:, 1] < mid[1])]
        lobe = ear[ear[:, 1].argmin()]
        rings.add(torus(lobe + V(sg * 0.002, -0.020, 0.002), 0.024, 0.0026, axis=(0.55, 0, 1)), BRASS, 'head', 0)
    f.add(rings)
    f.trim(over, 0.028, 0.013, BODICE, LACE, 'wave', where=lambda p: p[:, 1] < f.waist - 0.15, radius=0.35)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW), wet=('#3A2212',), hair=(HAIR, HAIR2, HAIR3), cloth=(BLOUSE, BODICE, BODICE2, OVER, UNDER, KERCHIEF, LACE), leather=(SHOE, SOLE, LEATHER, LEATHER2), steel=(STEEL,), metal=(BRASS,))
