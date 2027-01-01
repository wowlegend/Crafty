"""The old captain at the pirates' cove (missions/maps): a barrel of a man past seventy, burnt brown and split by salt, a broken nose, a tricorne cocked
over one eye, a sea-blue coat bleached at the shoulders over a striped shirt, a grey beard in two plaits, and a peg of whalebone and oak where his right leg was."""
from scipy.spatial import cKDTree

from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#B07A56', '#B2523C', '#8C4A3C', '#5E3524'
HAIR, HAIR2, HAIR3, BROW = '#8E8A84', '#B4B0A8', '#D6D2C8', '#A8A29A'
COAT, COAT2, LACE, SHIRT, STRIPE, SASH, TROUSER = '#33608C', '#22405F', '#C9A24C', '#D2C7AC', '#7E3A36', '#A8372C', '#4E463C'
HAT, BOOT, BOOT2, SOLE, LEATHER, LEATHER2, WOOD, BONE, BRASS, STEEL = '#33303C', '#4C3426', '#6B4A34', '#241C17', '#6E4A32', '#4A3226', '#7E5A3C', '#D8CBAA', '#B08A42', '#A9B0B5'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-captain', {'gender': 1.0, 'age': 0.88, 'muscle': 0.72, 'weight': 0.86, 'proportions': 0.35, 'race': {'caucasian': 0.85, 'asian': 0.0, 'african': 0.15}},
             {'head/head-square': 0.8, 'head/head-fat-incr': 0.4, 'nose/nose-hump-incr': 0.6, 'nose/nose-volume-incr': 0.9, 'nose/nose-scale-horiz-incr': 0.7, 'nose/nose-point-width-incr': 0.6, 'nose/nose-trans-out': 0.0,
              'cheek/*-cheek-bones-incr': 0.9, 'cheek/*-cheek-volume-incr': 0.4, 'chin/chin-width-incr': 0.6, 'chin/chin-prominent-incr': 0.5, 'eyebrows/eyebrows-trans-forward': 0.9, 'eyebrows/eyebrows-trans-down': 0.7, 'ears/*-ear-scale-incr': 0.5,
              'stomach/stomach-pregnant-incr': 0.9, 'torso/torso-scale-depth-incr': 0.5, 'torso/torso-scale-horiz-incr': 0.6, 'neck/neck-double-incr': 0.4, 'eyes/*-eye-scale-incr': 0.5,
              PUPPET + 'eye-left-opened-up': 0.35, PUPPET + 'mouth-corner-puller': 0.55, PUPPET + 'eyebrows-right-up': 0.6}, 1.78, head=1.08, hands=1.14)
    m, A, k = f.m, f.A, f.k
    mid = k['mid']
    f.head(SKIN, BLUSH, LIP, SHADE, '#7FA0B4', BROW, 2.6, arms=1.80, years=2.2)
    legs = trousers(m, hem=1.40, ease=0.030, belt=True, key='captain')
    linen = shirt(m, sleeve=1.90, ease=0.016, open_=0.13, wide=0.30, cuff=0.10, wear=[legs], key='captain')

    # The coat: to the knee, open all down the front, slit behind for the saddle he never had, its collar up.
    hem = A['shin_L'][1] + 0.05
    form = cone((0, f.waist, 0.0), (0, hem - 0.05, -0.02), 0.20, 0.38, flat=((0, 0, 1), 0.86))
    trunk = m.short(1.90)

    def cut(p):
        y, x = p[:, 1], np.abs(p[:, 0])
        open_ = (p[:, 2] > 0) & (x < np.where(y < f.waist, 0.085 + 0.22 * (f.waist - y), 0.085 - 0.10 * np.clip(y - f.waist, 0, 0.3)))
        vent = (p[:, 2] < 0) & (x < 0.10 * np.clip((A['hips'][1] - 0.04 - y) / 0.4, 0, 1)) & (y < A['hips'][1])
        neckline = np.hypot(p[:, 0], (p[:, 2] - 0.010)) > 0.076 - 0.5 * np.maximum(0, f.neck - 0.03 - y)
        inner = (y < A['hips'][1] - 0.04) & (form(p) > 0.003)
        return (y > hem) & (m.down(p) < 1.74) & neckline & ~open_ & ~vent & ~(inner & (m.down(p) < 0)) & (y < f.neck + 0.040)
    coat = drape(trunk, cut, ease=0.040, tight=lambda p: 0.10 * gauss(p[:, 1] - f.waist - 0.02, 0.04) * (m.down(p) < 0) - 0.02, pin=lambda p: 0.85 * np.clip((p[:, 1] - f.neck + 0.085) / 0.03, 0, 1), frames=48, stiff=2.2, form=form, neat=14, wear=[linen, legs], key='captain')
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs), tris=1900, follow=6, hide=covered(coat, above=A['hips'][1] - 0.02))
    sh = f.wear('shirt', linen, SHIRT, tris=1500, hide=covered(coat, margin=0.03), folds=1.90)
    sh.paint(Prim(lambda p: np.where(np.sin((p[:, 1] + 0.02 * noise(p, 0.08, 4)) * 2 * np.pi / 0.040) > 0.25, -0.01, 0.01), (0, 1.1, 0), 0.9), STRIPE, 0.003, 0.80)
    c = f.wear('coat', coat, COAT, tris=3400, thick=0.009, follow=30, deep=9.0, folds=1.74, both=0.30)
    c.paint(Prim(lambda p: coat.cloud.near(p, coat.hem)[2] - 0.016, (0, 1.0, 0), 1.2), COAT2, 0.002, 0.9)
    f.trim(c, 0.026, 0.006, LACE, LACE, 'wave', radius=0.30)

    lea = Straps(m, 'belts', [linen, legs], tris=1300, ao=0.8)
    y = f.waist - 0.02
    line, out = lea.round((0, y, 0), (0.03, 1, 0.08), 0.050, 0.010, SASH, off=0.004)                    # the sash, and a belt over it
    lea.round((0, y - 0.006, 0), (0.03, 1, 0.08), 0.024, 0.007, LEATHER2, off=0.013)
    f.add(lea)
    bal = Straps(m, 'baldric', [linen, coat], tris=700, ao=0.8)
    sho, hip = V(-0.13, f.neck - 0.05, 0), V(0.20, f.waist - 0.06, 0)
    line2, out2 = bal.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.026, 0.007, LEATHER, n=72, off=0.004, keep=lambda p: p[:, 1] < f.neck + 0.03)
    f.add(bal)
    gear = Worn(m, 'gear', 0.0034, 1200, follow=20, edge=0.0015)
    q, n = beside(line, out, (0, 0, 1))
    q = q + n * 0.024
    gear.add(without(box(q, (0.040, 0.034, 0.005), 0.005), box(q, (0.027, 0.022, 0.02), 0.004)), BRASS, 'spine', 0)
    gear.add(box(q + V(0.010, 0, 0.003), (0.022, 0.0035, 0.004), 0.002), BRASS, 'spine', 0.001)
    q, n = beside(line, out, (0.62, 0, 0.8))
    for dx, L in ((0.012, 0.26), (-0.022, 0.19)):                          # the ends of the sash
        P = [q + n * 0.018 + V(dx, 0.0, 0), q + n * 0.040 + V(dx * 1.6, -L * 0.5, 0.012), q + n * 0.030 + V(dx * 2.2, -L, 0.010)]
        gear.add(shift(curve(P, (0.016, 0.028, 0.034), 10, flat=(n, 0.20)), lambda p: 0.0024 * np.sin(np.hypot(p[:, 0], p[:, 2]) * 650)), SASH, 'thigh_L', 0.004)
    q, n = beside(line2, out2, (0.1, 0.4, 1))
    gear.add(box(q + n * 0.010, (0.020, 0.024, 0.004), 0.004, rot(0, 0, 38)), BRASS, 'chest', 0.001)
    for sg in (1, -1):                                                      # buttons down either edge of the coat, as many as he has left
        for i, d in enumerate((0.30, 0.22, 0.14, 0.06, -0.10, -0.20)):
            if (sg, i) in ((1, 1), (-1, 4)):
                continue
            yb = f.waist + d
            w = coat.v[(np.abs(coat.v[:, 1] - yb) < 0.012) & (coat.v[:, 0] * sg > 0) & (coat.v[:, 2] > 0.03) & (m.down(coat.v) < 0)]
            if len(w):
                e = w[np.abs(w[:, 0]).argmin()]
                gear.add(ell(e + V(sg * 0.036, 0, 0.012), (0.0125, 0.0125, 0.006)), BRASS, 'skin', 0)
    gear.within((-0.40, f.waist - 0.40, -0.10), (0.40, f.waist + 0.40, 0.46))
    f.add(gear)

    # Cuffs turned back to the middle of the forearm, bound with gold lace.
    over = m.plain(6)
    cf = Worn(m, 'cuffs', 0.0046, 1200, follow=8, edge=0.002)
    for sd in ('_L', '_R'):
        a, b = A['fore' + sd], A['hand' + sd]
        ax = (b - a) / np.linalg.norm(b - a)
        t = lambda p, a=a, ax=ax: (p - a) @ ax  # noqa: E731,B023
        long = np.linalg.norm(b - a)
        flare = lambda p, t=t, long=long: over(p) - 0.030 - 0.020 * np.clip((long * 0.86 - t(p)) / (long * 0.42), 0, 1) - 0.003 * noise(p, 0.05, 6)  # noqa: B023,E731
        ends = lambda p, t=t, long=long, lo=0.46, hi=0.84: np.maximum(long * lo - t(p), t(p) - long * hi)  # noqa: B023,E731
        c0 = a + (b - a) * 0.65
        near = lambda p, c0=c0: np.linalg.norm(p - c0, axis=1) - 0.165  # noqa: B023,E731
        cf.add(Prim(lambda p, flare=flare, ends=ends, near=near: np.maximum.reduce([flare(p), -flare(p) - 0.013, ends(p), near(p)]), c0, 0.20), COAT2, 'fore' + sd, 0)
        cf.add(Prim(lambda p, flare=flare, t=t, long=long, near=near: np.maximum.reduce([np.abs(flare(p)) - 0.0035, np.abs(t(p) - long * 0.505) - 0.0055, near(p)]), c0, 0.20), LACE, 'fore' + sd, 0.001)
        for u in (-0.6, 0.1, 0.8):
            d = np.cross(ax, (0, 1, 0)) * u + V(0, 0, 1) * 0.8 + V((1 if sd == '_L' else -1) * 0.7, 0, 0)
            p0 = a + ax * long * 0.62
            d = d - ax * (d @ ax)
            d = d / np.linalg.norm(d)
            for _ in range(40):
                p0 = p0 - d * flare(p0[None])[0] * 0.7
            cf.add(ell(p0 + d * 0.003, (0.0095, 0.0095, 0.0095)), BRASS, 'fore' + sd, 0)
    lo = np.minimum(A['hand_L'], A['hand_R']) - 0.10
    cf.within((lo[0] - 0.04, lo[1], -0.24), (-lo[0] + 0.04, A['fore_L'][1] + 0.10, A['hand_L'][2] + 0.24))
    f.add(cf)

    # One sea boot, its top turned down; and the peg.
    bt = boots(m, BOOT, SOLE, BOOT2, top=1.30, strap=LEATHER2, metal=BRASS)
    bt.keep(plane((0.004, 0, 0), (-1, 0, 0)), 0.002)
    high = A['shin_L'][1] + (A['foot_L'][1] - A['shin_L'][1]) * 0.30
    leg = m.plain(9)
    bt.add(Prim(lambda p: np.maximum.reduce([leg(p) - 0.040 - 0.018 * np.clip((high - p[:, 1]) / 0.10, 0, 1) - 0.004 * noise(p, 0.05, 6), 0.014 - leg(p), np.abs(p[:, 1] - high + 0.045) - 0.050, -p[:, 0]]), (A['shin_L'][0], high, 0), 0.22), BOOT2, 'shin_L', 0.004)
    peg = Worn(m, 'peg', 0.0038, 900, follow=4, edge=0.002)
    kn, an = A['shin_R'], A['foot_R']
    top = kn + (an - kn) * 0.30
    foot = V(an[0], 0.0, an[2] + 0.02)
    turned = lambda p: 0.0030 * np.sin(p[:, 1] * 160) * smooth(0.30, 0.22, p[:, 1]) * smooth(0.16, 0.20, p[:, 1]) + 0.0012 * noise(p * [1, 0.15, 1], 0.012, 5)  # noqa: E731
    peg.add(shift(cone(top - V(0, 0.02, 0), foot + V(0, 0.030, 0), 0.040, 0.021), turned), WOOD, 'shin_R', 0)
    peg.add(shift(cone(top + V(0, 0.035, 0), top - V(0, 0.085, 0), 0.074, 0.050), lambda p: 0.0025 * noise(p, 0.03, 6)), LEATHER, 'shin_R', 0.004)
    peg.add(cone(foot + V(0, 0.040, 0), foot, 0.0245, 0.0275), BRASS, 'shin_R', 0.001)
    for h, r in ((-0.010, 0.068), (-0.060, 0.057)):
        peg.add(torus(top + V(0, h, 0), r, 0.0060), LEATHER2, 'shin_R', 0.001)
    for h in (0.105, 0.125, 0.145):
        peg.add(torus(foot + V(0, h + 0.03, 0), 0.0285, 0.0045), BONE, 'shin_R', 0.001)
    peg.within(np.minimum(top, foot) - V(0.14, 0.05, 0.14), np.maximum(top, foot) + V(0.14, 0.14, 0.14))
    f.add(bt, peg)

    # --- His head: hair to the collar, a beard in two plaits, and the hat ------------------------------------------------
    scalp = f.scalp(line=0.066, back=-0.080)
    f.cap(scalp, HAIR)
    under = lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.055)  # noqa: E731  what the hat leaves out
    f.add(Hair('hair', m, under, 260, lambda p: 0.13 + 0.05 * (p[:, 2] < 0), lambda p, t, root: np.stack([root[:, 0] * 3 * (1 - 0.7 * t), -1.0 + 0 * t, -0.55 + 0.35 * t], 1), (HAIR, HAIR2, HAIR3),
               width=0.018, steps=6, lift=0.4, stiff=0.5, weight=0.35, off=0.005, layers=2, wave=0.005, seed=3, over=f.clear(0.012)))
    f.beard((HAIR, HAIR2, HAIR3), lambda p: 0.075 + 0.045 * np.exp(-(p[:, 0] / 0.040) ** 2), count=420, width=0.019, wave=0.005,
            flow=lambda p, t, root: np.stack([root[:, 0] * 3.2 * (1 - 0.8 * t), -1.0 - 0.4 * t, 0.75 - 0.85 * t], 1))
    f.moustache((HAIR, HAIR2, HAIR3), 0.090, droop=0.75, curl=0.25, count=130, width=0.014)
    pl = Worn(m, 'plaits', 0.0030, 1100, edge=0.0015)
    chin = k['mouth'] + V(0, -0.075, 0.006)
    for sg in (1, -1):
        P = [chin + V(sg * 0.016, 0, 0.004), chin + V(sg * 0.030, -0.075, 0.052), chin + V(sg * 0.036, -0.165, 0.074)]
        u = np.linspace(0, 1, 34)[:, None]
        way, wid = (1 - u) ** 2 * P[0] + 2 * u * (1 - u) * P[1] + u * u * P[2], 0.0105 - 0.0035 * u
        for j in range(3):                                                  # three locks, each over and under the others
            a = u * 2 * np.pi * 2.6 + j * 2 * np.pi / 3
            Q = way + np.concatenate([np.sin(a) * wid, 0 * a, 0.62 * np.sin(2 * a) * wid], 1)
            for i in range(len(Q) - 1):
                pl.add(cone(Q[i], Q[i + 1], wid[i, 0] * 0.78, wid[i + 1, 0] * 0.78), (HAIR, HAIR2, HAIR2)[j], 'head', 0.0012)
        pl.add(torus(P[2] + V(0, 0.002, 0), 0.0085, 0.0036), BRASS, 'head', 0.001)
        pl.add(cone(P[2] - V(0, 0.002, 0), P[2] + V(0, -0.034, -0.002), 0.0085, 0.0030), HAIR3, 'head', 0.002)
    pl.within(chin - V(0.09, 0.23, 0.06), chin + V(0.09, 0.04, 0.12))
    f.add(pl)
    hat = Worn(m, 'hat', 0.0042, 6400, edge=0.0025)
    R, at = rot(-7, 0, 9), mid + V(0.004, 0.072, -0.020)
    felt = lambda p: 0.0022 * noise(p, 0.028, 8) + 0.0008 * noise(p, 0.008, 9)  # noqa: E731

    def local(p):
        q = (p - at) @ R
        return q, np.hypot(q[:, 0] / 0.106, q[:, 2] / 0.136)

    # Felt turned up on three sides, near upright against the crown: its points look ahead and back over either shoulder.
    th, u = np.meshgrid(np.linspace(0, 2 * np.pi, 720, endpoint=False), np.linspace(-0.25, 1, 64), indexing='ij')
    up_ = (0.5 - 0.5 * np.cos(3 * th)) ** 0.75
    rad = 1.0 + (0.86 - 0.44 * up_) * (u - 0.35 * up_ * np.clip(u, 0, 1) ** 2)
    sheet = np.stack([0.106 * rad * np.sin(th), up_ * 0.098 * np.clip(u, 0, 1) ** 1.25 + (1 - up_) * 0.016 * np.clip(u, 0, 1) ** 2, 0.136 * rad * np.cos(th)], -1)
    nrm = np.cross(np.roll(sheet, -1, 0) - np.roll(sheet, 1, 0), np.gradient(sheet, axis=1))
    nrm = (nrm / np.linalg.norm(nrm, axis=-1, keepdims=True)).reshape(-1, 3)
    sheet, out_ = sheet.reshape(-1, 3), u.reshape(-1)
    near_ = cKDTree(sheet)

    def brim_(p, more=0.0, rim_=None):
        q = local(p)[0]
        far, i = near_.query(q, distance_upper_bound=0.05)
        away, i = ~np.isfinite(far), np.minimum(i, len(sheet) - 1)
        d = np.abs(((q - sheet[i]) * nrm[i]).sum(1))
        side = np.sqrt(np.maximum(np.where(away, 1, far) ** 2 - d ** 2, 0)) - 0.0026
        d = np.maximum(d - 0.0052 - more - felt(p), side)
        d = d if rim_ is None else np.maximum(d, (rim_ - out_[i]) * 0.09)
        return np.where(away, 0.04, d)
    hat.add(Prim(brim_, at + V(0, 0.05, 0), 0.34), HAT, 'head', 0)
    crown = lambda p: np.maximum.reduce([(local(p)[1] - np.sqrt(np.maximum(1 - (np.clip(local(p)[0][:, 1], 0, 1) / 0.118) ** 2.6, 0.01))) * 0.10, -local(p)[0][:, 1] - 0.012, local(p)[0][:, 1] - 0.114]) * 0.8 - felt(p)  # noqa: E731
    hat.add(Prim(crown, at + V(0, 0.05, 0), 0.20), HAT, 'head', 0.008)
    hat.add(Prim(lambda p: brim_(p, 0.0020, 0.89), at + V(0, 0.05, 0), 0.34), LACE, 'head', 0.001)
    hat.add(Prim(lambda p: np.maximum(crown(p) - 0.0035, np.abs(local(p)[0][:, 1] - 0.018) - 0.012), at, 0.20), LEATHER2, 'head', 0.001)
    cock = at + R @ V(0.128, 0.058, 0.080)                                  # a gull's feather and a pin, over the left eye
    fe = [cock, cock + R @ V(0.022, 0.060, -0.060), cock + R @ V(0.030, 0.100, -0.170)]
    hat.add(shift(curve(fe, (0.010, 0.026, 0.006), 12, flat=(R @ V(0.8, 0, 0.6), 0.30)), lambda p: 0.0009 * noise(p, 0.016, 12)), BONE, 'head', 0.002)
    hat.add(ell(cock, (0.016, 0.016, 0.012)), BRASS, 'head', 0.001)
    hat.within(at - V(0.30, 0.10, 0.34), at + V(0.30, 0.26, 0.34))
    f.add(hat)
    ring_ = Worn(m, 'ring', 0.0022, 200, edge=0.0008, ao=0.3)
    ear = m.v[(m.v[:, 0] > 0.06) & (np.abs(m.v[:, 2]) < 0.03) & (m.v[:, 1] > k['nose'][1] - 0.02) & (m.v[:, 1] < mid[1])]
    lobe = ear[ear[:, 1].argmin()]
    ring_.add(torus(lobe + V(0.002, -0.013, 0.002), 0.0145, 0.0024, axis=(0.55, 0, 1)), BRASS, 'head', 0)
    f.add(ring_)

    stick, g, up, edge = f.tool('stick')
    lo, hi = g - up * 0.90, g + up * 0.055
    stick.add(shift(cone(lo, hi, 0.0135, 0.0180), lambda p: 0.0022 * noise(p * [1, 0.4, 1], 0.03, 5)), WOOD, 'hand_R', 0)
    stick.add(shift(ell(hi + up * 0.016, (0.032, 0.030, 0.032)), lambda p: 0.0015 * noise(p, 0.012, 4)), BONE, 'hand_R', 0.002)
    stick.add(cone(lo, lo + up * 0.05, 0.0165, 0.0165), BRASS, 'hand_R', 0.001)
    stick.within(np.minimum(lo, hi) - 0.10, np.maximum(lo, hi) + 0.10)
    f.add(stick)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#7FA0B4',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(SHIRT, STRIPE, SASH, TROUSER, LACE), wool=(COAT, COAT2, HAT), leather=(BOOT, BOOT2, SOLE, LEATHER, LEATHER2), metal=(BRASS,), steel=(STEEL,), wood=(WOOD,), smooth=(BONE,))
