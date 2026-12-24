"""A settler met on the road (a villager by its rules): a broad, unhurried homesteader in a teal kerchief, a russet bodice over a cream
blouse, an ochre skirt hitched up over a blue one, and a satchel of seed on her hip."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter
from healer import _plait

SKIN, BLUSH, LIP, SHADE = '#A8683F', '#9C4634', '#8A4238', '#5C3222'
HAIR, HAIR2, HAIR3, BROW = '#33211A', '#4C3224', '#6E4A34', '#33211A'
BLOUSE, BODICE, BODICE2, OVER, UNDER, KERCHIEF, LACE = '#D3C6A6', '#9E4232', '#742C24', '#D29A42', '#3F6590', '#2F8C8A', '#E3D3A8'
SHOE, SOLE, LEATHER, LEATHER2, STEEL = '#5E4230', '#2A201A', '#8A5E3E', '#5C3E2C', '#A9B0B5'
globals().update(LOOK)


def make():
    f = Folk('mob-settler-b', {'gender': 0.0, 'age': 0.56, 'muscle': 0.60, 'weight': 0.66, 'race': {'caucasian': 0.15, 'asian': 0.35, 'african': 0.5}},
             {'eyes/*-eye-scale-incr': 0.25, 'expression/units/caucasian/mouth-corner-puller': 0.45, 'cheek/*-cheek-volume-incr': 0.4, 'mouth/mouth-lowerlip-volume-incr': 0.4}, 1.66)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#4A3018', BROW, 1.0, arms=0.92, years=0.2)
    blouse = shirt(m, sleeve=0.97, ease=0.034, open_=0.11, wide=0.22, cuff=0.10, tail=f.waist - 0.05, key='settb')
    f.wear('blouse', blouse, BLOUSE, tris=2400)
    under = f.skirt('under', UNDER, 0.12, wide=0.34, tris=2400)
    hitch = lambda p: 0.13 + 0.17 * smooth(-0.05, 0.22, p[:, 0])  # noqa: E731
    f.trim(under, 0.040, 0.020, KERCHIEF, LACE, 'diamond', where=lambda p: p[:, 1] < 0.4, radius=0.34)
    over = f.skirt('over', OVER, 0.14, wide=0.355, ease=0.030, lift=hitch, tris=2600)
    f.cuffs(BLOUSE, at=0.94)

    def cut(p):
        top = f.neck - 0.200 + 0.030 * np.exp(-((np.abs(p[:, 0]) - 0.075) / 0.04) ** 2) * (p[:, 2] > 0)          # laced under the bust, over the blouse
        return (p[:, 1] > f.waist - 0.035 - 0.05 * np.exp(-(p[:, 0] / 0.05) ** 2) * (p[:, 2] > 0)) & (p[:, 1] < top) & (m.down(p) < 0.0)
    bodice = drape(m, cut, ease=0.050, tight=lambda p: 0.10 * gauss(p[:, 1] - f.waist - 0.02, 0.05) + 0.03, frames=36, stiff=2.6,
                   pin=lambda p: (p[:, 1] > f.neck - 0.225) * 0.8, wear=f.falls[:], neat=12, key='settb2')
    b = f.wear('bodice', bodice, BODICE, tris=1900, thick=0.007)
    b.paint(Prim(lambda p: bodice.cloud.near(p, bodice.hem)[2] - 0.012, (0, 1.1, 0), 1.0), BODICE2, 0.002, 0.95)
    lace = Worn(m, 'lace', 0.0026, 700, follow=30, edge=0.001)

    def on(x, y):
        w = bodice.v[(np.abs(bodice.v[:, 1] - y) < 0.014) & (np.abs(bodice.v[:, 0] - x) < 0.014) & (bodice.v[:, 2] > 0)]
        return V(x, y, (w[:, 2].max() if len(w) else 0.12) + 0.0055)
    ys = np.linspace(f.waist + 0.005, f.neck - 0.222, 5)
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
    nape = V(-0.020, f.neck + 0.050, -0.070)

    def down(p, t, root):
        to = nape - p
        to = to / np.maximum(np.linalg.norm(to, axis=1, keepdims=True), 1e-6)
        sd = np.where(root[:, 0] > 0, 1.0, -1.0) * smooth(-0.06, 0.03, root[:, 2])
        w = np.clip(t * 2.2, 0, 1)[:, None]
        return np.stack([sd * 0.9, -0.2 + 0 * sd, -0.7 + 0 * sd], 1) * (1 - w) + to * w
    tied = lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.078 - 0.80 * np.maximum(0, 0.060 - p[:, 2]))  # noqa: E731  what the kerchief leaves out
    f.add(Hair('hair', m, tied, 210, lambda p: np.linalg.norm(p - nape, axis=1) * 1.08 + 0.015, down, (HAIR, HAIR2, HAIR3), width=0.018, steps=7, lift=0.20, stiff=0.85, weight=0.05, off=0.0032, layers=2, wave=0.0012))
    P = [nape, nape + V(-0.050, -0.045, 0.028), V(-0.115, f.neck - 0.070, 0.055), V(-0.124, f.neck - 0.16, 0.125), V(-0.112, f.neck - 0.27, 0.150), V(-0.106, f.neck - 0.35, 0.145)]
    f.r.chain('tail', 'chest', [P[2], P[3], P[4], P[5]], spring=(0.40, 0.30, 9))
    f.add(_plait(m, P, HAIR, HAIR2, KERCHIEF, width=0.022))
    ker = Worn(m, 'kerchief', 0.0044, 1300, edge=0.0025)
    skull = m.plain(30)
    fold = lambda p: 0.0050 * noise(p * [1, 1, 2.0], 0.045, 3)  # noqa: E731
    ker.add(Prim(lambda p: np.maximum.reduce([np.abs(skull(p) - 0.021 - 0.012 * smooth(0.0, -0.08, p[:, 2]) - fold(p)) - 0.0042, mid[1] + 0.066 - 0.80 * np.maximum(0, 0.060 - p[:, 2]) - p[:, 1], mid[1] - 0.060 - p[:, 1]]), mid + V(0, 0.03, -0.02), 0.20), KERCHIEF, 'head', 0)
    kn = V(0, mid[1] - 0.030, 0)
    zs = np.linspace(-0.05, -0.16, 220)
    kn[2] = zs[(skull(np.stack([0 * zs, 0 * zs + kn[1], zs], 1)) - 0.034 > 0).argmax()]
    ker.add(shift(ell(kn, (0.020, 0.015, 0.014)), fold), KERCHIEF, 'head', 0.006)
    for sg, L in ((1, 0.085), (-1, 0.070)):
        ker.add(shift(ell(kn + V(sg * 0.026, -L * 0.45, -0.010), (0.022, L * 0.60, 0.005), rot(8, 0, sg * 26)), fold), KERCHIEF, 'head', 0.005)
    f.add(ker)
    f.trim(over, 0.028, 0.013, BODICE, LACE, 'wave', where=lambda p: p[:, 1] < f.waist - 0.15, radius=0.35)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW), wet=('#4A3018',), hair=(HAIR, HAIR2, HAIR3), cloth=(BLOUSE, BODICE, BODICE2, OVER, UNDER, KERCHIEF, LACE), leather=(SHOE, SOLE, LEATHER, LEATHER2), steel=(STEEL,))
