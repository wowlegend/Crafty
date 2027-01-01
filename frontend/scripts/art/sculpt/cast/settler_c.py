"""A settler met on the road (a villager by its rules): a tea pedlar of seventy-five, thin as his own walking pole and never in a hurry, with a white
beard to his chest under a wide pointed hat of straw, an indigo robe crossed over and tied with a plum sash, and a shop of small drawers on his back."""
from _village import *  # noqa: F401,F403
from _village import COMBED, LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#D3A27A', '#C2785C', '#A8685A', '#8E5E40'
HAIR, HAIR2, HAIR3, BROW = '#CFC9BC', '#E9E4D8', '#FBF8F0', '#D8D2C6'
ROBE, ROBE2, LINEN, SASH, SASH2, TROUSER, THREAD = '#3A5688', '#263A60', '#DDD0B0', '#8A3E5E', '#5E2A42', '#7C7058', '#D8C79A'
STRAW, STRAW2, CORD = '#D8BC78', '#A98A4A', '#8A3E5E'
BOOT, SOLE, LEATHER, WOOD, WOOD2, BRASS, COPPER, TEA = '#5C4634', '#2A201A', '#7A5238', '#9A5A34', '#6E3E26', '#B08A42', '#B5683C', '#7E9A5A'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('mob-settler-c', {'gender': 1.0, 'age': 0.92, 'muscle': 0.30, 'weight': 0.22, 'race': {'caucasian': 0.0, 'asian': 1.0, 'african': 0.0}},
             {'head/head-oval': 0.5, 'cheek/*-cheek-bones-incr': 0.8, 'cheek/*-cheek-volume-incr': 0.3, 'ears/*-ear-scale-incr': 0.8, 'ears/*-ear-lobe-incr': 0.8, 'nose/nose-scale-horiz-incr': 0.3,
              PUPPET + 'mouth-corner-puller': 0.9, PUPPET + 'eye-left-closure': 0.30, PUPPET + 'eye-right-closure': 0.30, PUPPET + 'eyebrows-left-up': 0.6, PUPPET + 'eyebrows-right-up': 0.6}, 1.66, grips=True, head=1.09, hands=1.08)
    m, A, k = f.m, f.A, f.k
    mid = k['mid']
    f.head(SKIN, BLUSH, LIP, SHADE, '#3A2A1E', BROW, 1.2, low=0.21, arms=1.62, years=2.4)
    legs = trousers(m, hem=1.74, ease=0.015, key='settc3')
    # The robe: crossed over on the breast, wide in the sleeve, to the shin, and open where it walks.
    shin = A['shin_L'][1]
    hem = shin - 0.10
    form = f.bell(hem, 0.27)
    trunk = m.short(1.70)

    def cut(p):
        y, x = p[:, 1], p[:, 0]
        vee = (p[:, 2] > 0) & (np.abs(x + 0.004) < 0.40 * np.maximum(0, y - (f.neck - 0.135)))
        neckline = np.hypot(x, p[:, 2] - 0.010) > 0.070 - 0.4 * np.maximum(0, f.neck - 0.03 - y)
        slit = (p[:, 2] > 0) & (np.abs(x - 0.075) < 0.30 * np.clip((A['hips'][1] - 0.29 - y) / 0.5, 0, 1)) & (y < A['hips'][1] - 0.29)  # from the knee: his thigh came through a longer one
        inner = (y < A['hips'][1] - 0.02) & (form(p) > 0.018)  # his body fills the bell at the hips
        return (y > hem) & (trunk.down(p) < 1.62) & neckline & ~vee & ~slit & ~(inner & (m.down(p) < 0)) & (y < f.neck + 0.020)
    robe = drape(trunk, cut, ease=0.036, tight=lambda p: 0.26 * gauss(p[:, 1] - f.waist - 0.005, 0.060) * (m.down(p) < 0) - 0.03, pin=lambda p: 0.85 * np.clip((p[:, 1] - f.neck + 0.060) / 0.03, 0, 1), frames=46, stiff=1.5, form=form, neat=14, wear=[legs], slit=0.016, key='settc2')
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs, tucked=1.60), tris=1300, follow=8, hide=covered(robe, above=A['shin_L'][1] + 0.02))
    r = f.wear('robe', robe, ROBE, tris=3900, thick=0.008, follow=40, deep=9.0, folds=1.60, both=0.30)
    f.trim(r, 0.026, 0.013, ROBE2, THREAD, 'wave', radius=0.27, where=lambda p: p[:, 1] < f.waist)
    r.paint(Prim(lambda p: np.maximum(robe.cloud.near(p, robe.hem)[2] - 0.020, f.waist - p[:, 1]), (0, f.neck, 0), 0.7), LINEN, 0.002, 0.95)          # the lining, turned out at neck and sleeve

    lea = Straps(m, 'sash', f.falls, tris=1500, ao=0.8)
    y = f.waist + 0.022
    close = lambda p: m.cloud.near(p)[0] < 0.024  # noqa: E731  a fold of the robe that stands off him does not hold it out
    line, out = lea.round((0, y, 0), (0.02, 1, 0.05), 0.032, 0.009, SASH, off=0.002, keep=close)
    lea.round((0, y + 0.004, 0), (-0.05, 1, 0.08), 0.010, 0.007, SASH2, off=0.011, keep=close)
    for sg in (1, -1):                                                      # what the drawers hang from
        a_, b_ = V(sg * 0.105, f.neck - 0.035, 0), V(sg * 0.120, f.waist + 0.055, 0)
        lea.round((a_ + b_) / 2, np.cross(b_ - a_, (0, 0, 1)), 0.015, 0.006, LEATHER, n=64, off=0.004, keep=lambda p: (p[:, 1] > f.waist + 0.05) & (p[:, 1] < f.neck + 0.04))
    f.add(lea)
    ends = Worn(m, 'ends', 0.0040, 500, follow=20, edge=0.0015)
    q, n = beside(line, out, (0.45, 0, 0.9))
    ends.add(shift(ell(q + n * 0.018, (0.024, 0.020, 0.016)), lambda p: 0.004 * noise(p, 0.02, 3)), SASH, 'spine', 0.003)
    for dx, L in ((0.012, 0.24), (-0.018, 0.17)):
        P = [q + n * 0.016 + V(dx, 0, 0), q + n * 0.036 + V(dx * 1.6, -L * 0.5, 0.010), q + n * 0.030 + V(dx * 2.2, -L, 0.010)]
        ends.add(shift(curve(P, (0.013, 0.022, 0.027), 10, flat=(n, 0.22)), lambda p: 0.0022 * np.sin(np.hypot(p[:, 0], p[:, 2]) * 650)), SASH, 'thigh_L', 0.004)
    ends.within(q - 0.32, q + 0.12)
    f.add(ends)
    f.add(boots(m, BOOT, SOLE, LEATHER, top=1.66))

    # The shop: a chest of nine drawers, a kettle on one side, a roll of matting on top and a little banner that says tea.
    back = robe.v[(np.abs(robe.v[:, 0]) < 0.10) & (np.abs(robe.v[:, 1] - f.neck + 0.20) < 0.10)][:, 2].min()
    c, s = V(0, f.neck - 0.175, back - 0.098), V(0.150, 0.190, 0.080)
    shop = Worn(m, 'shop', 0.0050, 2600, follow=60, edge=0.002)
    grain = lambda p: 0.0014 * noise(p * [1, 5, 1], 0.03, 4)  # noqa: E731
    shop.add(shift(box(c, s, 0.008), grain), WOOD, 'chest', 0)
    for sy in (1, -1):
        shop.add(box(c + V(0, sy * s[1], 0), (s[0] + 0.012, 0.012, s[2] + 0.010), 0.005), WOOD2, 'chest', 0.002)
    for sx in (1, -1):
        shop.add(box(c + V(sx * s[0], 0, -s[2]), (0.010, s[1] + 0.004, 0.010), 0.004), WOOD2, 'chest', 0.002)
    for i in range(3):
        for j in range(3):
            d = c + V((i - 1) * 0.094, (j - 1) * 0.118, -s[2] - 0.002)
            shop.add(box(d, (0.040, 0.051, 0.006), 0.004), WOOD2 if (i + j) % 2 else WOOD, 'chest', 0.004)
            shop.add(ell(d + V(0, 0, -0.010), (0.008, 0.008, 0.007)), BRASS, 'chest', 0)
    roll = c + V(0, s[1] + 0.046, 0.004)
    shop.add(shift(cone(roll - V(0.185, 0, 0), roll + V(0.185, 0, 0), 0.036), lambda p: 0.0016 * np.sin(p[:, 0] * 420)), STRAW, 'chest', 0.003)
    for sx in (1, -1):
        shop.add(torus(roll + V(sx * 0.115, 0, 0), 0.037, 0.005, axis=(1, 0, 0)), CORD, 'chest', 0.001)
    ket = c + V(s[0] + 0.062, -0.085, 0.004)
    shop.add(shift(ell(ket, (0.050, 0.046, 0.050)), lambda p: 0.001 * noise(p, 0.012, 2)), COPPER, 'chest', 0.002)
    shop.add(ell(ket + V(0, 0.044, 0), (0.026, 0.009, 0.026)), COPPER, 'chest', 0.002)
    shop.add(ell(ket + V(0, 0.056, 0), (0.007, 0.007, 0.007)), BRASS, 'chest', 0.001)
    shop.add(cone(ket + V(0.012, -0.004, 0.036), ket + V(0.030, 0.032, 0.082), 0.013, 0.007), COPPER, 'chest', 0.003)
    shop.add(torus(ket + V(0, 0.062, 0), 0.040, 0.0045, axis=(0, 0, 1)), BRASS, 'chest', 0.001)
    pole = c + V(-s[0] - 0.012, 0.0, -0.030)
    shop.add(cone(pole + V(0, -0.10, 0), pole + V(0.0, 0.52, 0), 0.0085, 0.0070), WOOD2, 'chest', 0.001)
    flag = pole + V(-0.004, 0.415, -0.056)
    shop.add(shift(box(flag, (0.0045, 0.088, 0.050), 0.002), lambda p: 0.0), TEA, 'chest', 0)
    shop.add(box(flag, (0.0056, 0.070, 0.034), 0.001), LINEN, 'chest', 0)
    leaf = flag + V(0, -0.004, 0)
    shop.add(both(ell(leaf, (0.0068, 0.040, 0.017), rot(24, 0, 0)), box(leaf, (0.02, 0.1, 0.1), 0.001)), TEA, 'chest', 0)
    shop.within(c - V(0.26, 0.26, 0.20), c + V(0.26, 0.60, 0.14))
    f.add(shop)

    scalp = f.scalp(line=0.082)
    f.cap(scalp, HAIR2)
    f.add(Hair('hair', m, lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.066), 230, 0.080, lambda p, t, root: np.stack([root[:, 0] * 5, -0.9 * t - 0.1, np.where(root[:, 2] > 0.03, -0.1, -0.7) + 0 * t], 1), (HAIR, HAIR2, HAIR3), width=0.0135, steps=6, lift=0.35, stiff=0.5, weight=0.4, off=0.005, layers=3, wave=0.003, seed=5))
    f.beard((HAIR, HAIR2, HAIR3), lambda p: 0.05 + 0.20 * np.exp(-(p[:, 0] / 0.030) ** 2), full=0.55, count=420, width=0.0115, wave=0.004, wide=0.060, **COMBED)
    f.moustache((HAIR2, HAIR3, HAIR3), length=0.095, droop=1.5, count=90, width=0.0085, **COMBED)
    f.eaves((HAIR2, HAIR3, HAIR3), length=0.036)
    # Straw, plaited round and round to a point.
    hat = Worn(m, 'hat', 0.0045, 2300, edge=0.0025)
    R, at, rim, high = rot(-15, 0, 3), mid + V(0, 0.078, -0.030), 0.255, 0.190

    def local(p):
        return (p - at) @ R
    slope = lambda q: high * np.maximum(0, 1 - np.hypot(q[:, 0], q[:, 2]) / rim) ** 1.12  # noqa: E731

    def straw(p):
        q = local(p)
        far = np.hypot(q[:, 0], q[:, 2])
        a = np.arctan2(q[:, 0], q[:, 2])
        return np.maximum(np.abs(q[:, 1] - slope(q)) * 0.78 - 0.0065 - 0.0016 * np.sin(far * 520 + 0.6 * np.sin(a * 24)), far - rim)
    hat.add(Prim(straw, at + R @ V(0, high / 2, 0), rim + 0.03), STRAW, 'head', 0)
    ring = at + R @ V(0, 0.002, 0)
    hat.add(torus(ring, rim - 0.003, 0.0075, axis=tuple(R @ V(0, 1, 0))), STRAW2, 'head', 0.003)
    hat.add(ell(at + R @ V(0, high + 0.004, 0), (0.022, 0.020, 0.022), R), STRAW2, 'head', 0.004)
    for sg in (1, -1):
        ear = mid + V(sg * 0.088, 0.045, 0.004)
        hat.add(curve([ear, mid + V(sg * 0.083, -0.050, 0.020), V(sg * 0.030, k['mouth'][1] - 0.055, k['mouth'][2] - 0.030)], (0.0035, 0.0035, 0.0035), 12), CORD, 'head', 0)
    hat.within(mid + V(-0.33, -0.18, -0.36), mid + V(0.33, 0.34, 0.33))
    f.add(hat)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#3A2A1E',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(ROBE, ROBE2, LINEN, SASH, SASH2, TROUSER, THREAD, CORD, TEA), leather=(BOOT, SOLE, LEATHER), metal=(BRASS, COPPER), straw=(STRAW, STRAW2), wood=(WOOD, WOOD2))
