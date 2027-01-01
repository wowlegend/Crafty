"""A settler met on the road (a villager by its rules): a wandering singer of twenty-two, quick on her feet and always a tune ahead of you, with a crop of
dark curls under a plum cap with a pheasant's feather, a mustard tunic over wine red leggings, a short teal cape, and her lute on her back."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#A66A44', '#B8513E', '#A0484A', '#6A3C24'
HAIR, HAIR2, HAIR3, BROW = '#241814', '#3E2A22', '#5E4030', '#20140F'
TUNIC, TUNIC2, LINEN, HOSE, CAPE, CAPE2, CAP, THREAD = '#D59A34', '#8E3A34', '#DDD2B4', '#74303A', '#2F7F80', '#1F5658', '#6E3A66', '#EBD9A8'
BOOT, BOOT2, SOLE, LEATHER, LEATHER2, BRASS = '#6E4A32', '#8A6040', '#2A201A', '#7A5238', '#54382A', '#B08A42'
SPRUCE, RIB, RIB2, EBONY, QUILL, QUILL2 = '#D9A860', '#A0592E', '#5E321E', '#3A2820', '#C8763A', '#5E3426'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('mob-settler-d', {'gender': 0.0, 'age': 0.42, 'muscle': 0.55, 'weight': 0.30, 'race': {'caucasian': 0.45, 'asian': 0.25, 'african': 0.30}},
             {'head/head-oval': 0.6, 'cheek/*-cheek-bones-incr': 0.5, 'cheek/*-cheek-volume-incr': 0.3, 'nose/nose-scale-vert-decr': 0.3, 'chin/chin-triangle': 0.4, 'mouth/mouth-scale-horiz-incr': 0.5,
              PUPPET + 'mouth-corner-puller': 0.95, 'eyes/*-eye-scale-incr': 0.9, 'eyes/*-eye-corner2-up': 0.6, PUPPET + 'eyebrows-right-up': 0.7}, 1.67, grips=True, head=1.09, hands=1.06)
    m, A, k = f.m, f.A, f.k
    mid = k['mid']
    f.head(SKIN, BLUSH, LIP, SHADE, '#4E6A3A', BROW, 1.2, arms=1.60, freckles=0.5)
    linen = shirt(m, sleeve=1.72, ease=0.016, open_=0.07, wide=0.24, cuff=0.08, tail=f.waist - 0.06, slit=0.016, key='settd')
    legs = trousers(m, hem=1.50, ease=0.012, key='settd')
    # The tunic: no sleeves to speak of, belted, and to the middle of the thigh in points.
    hem = A['shin_L'][1] + 0.20
    form = f.bell(hem - 0.04, 0.235)
    trunk = m.short(0.45)

    def cut(p):
        y, x = p[:, 1], p[:, 0]
        a = np.arctan2(x, p[:, 2])
        low = hem + 0.050 * np.abs(np.sin(a * 4))
        neckline = np.hypot(x, p[:, 2] - 0.030) > 0.088
        keyhole = (p[:, 2] > 0) & (np.abs(x) < 0.030 * np.clip((y - (f.neck - 0.17)) / 0.05, 0, 1))
        inner = (y < A['hips'][1] - 0.02) & (form(p) > 0.003)
        return (y > low) & (m.down(p) < 0.36) & neckline & ~keyhole & ~(inner & (m.down(p) < 0)) & (y < f.neck - 0.005)
    tunic = drape(trunk, cut, ease=0.030, tight=lambda p: 0.30 * gauss(p[:, 1] - f.waist - 0.005, 0.035) * (m.down(p) < 0) - 0.02, pin=lambda p: 0.85 * np.clip((p[:, 1] - f.neck + 0.075) / 0.03, 0, 1), frames=44, stiff=1.6, form=form, neat=14, wear=[linen, legs], key='settd1')
    f.wear('hose', legs, HOSE, relief=worn_in(m, legs, tucked=1.30, deep=0.0040), tris=1700, follow=8, hide=covered(tunic, above=A['hips'][1] - 0.02))
    f.wear('linen', linen, LINEN, tris=1700, hide=covered(tunic, margin=0.03), folds=1.70)
    t = f.wear('tunic', tunic, TUNIC, tris=2900, thick=0.007, follow=40, deep=9.0, both=0.30)
    f.trim(t, 0.022, 0.012, TUNIC2, THREAD, 'leaf', radius=0.22, where=lambda p: p[:, 1] < f.waist)
    t.paint(Prim(lambda p: np.maximum(tunic.cloud.near(p, tunic.hem)[2] - 0.009, f.waist - p[:, 1]), (0, f.neck - 0.05, 0), 0.35), TUNIC2, 0.002, 0.95)

    lea = Straps(m, 'belts', f.falls, tris=1400, ao=0.8)
    line, out = lea.round((0, f.waist - 0.004, 0), (0.05, 1, 0.05), 0.017, 0.006, LEATHER2, off=0.003)
    sho, hip = V(0.105, f.neck - 0.030, 0), V(-0.165, f.waist - 0.06, 0)
    line2, out2 = lea.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.014, 0.006, LEATHER, n=72, off=0.004)   # the lute's
    f.add(lea)
    gear = Worn(m, 'gear', 0.0034, 900, follow=20, edge=0.0015)
    q, n = beside(line, out, (0, 0, 1))
    gear.add(without(box(q + n * 0.012, (0.022, 0.021, 0.004), 0.004), box(q + n * 0.012, (0.014, 0.013, 0.02), 0.003)), BRASS, 'spine', 0)
    q, n = beside(line, out, (-0.95, 0, 0.35))
    gear.add(shift(box(q + n * 0.026 + V(0, -0.050, 0), (0.030, 0.042, 0.022), 0.014, rot(0, 70, 0)), lambda p: 0.002 * noise(p, 0.02, 4)), LEATHER, 'hips', 0)
    gear.add(box(q + n * 0.030 + V(0, -0.028, 0), (0.033, 0.024, 0.024), 0.012, rot(0, 70, 0)), LEATHER2, 'hips', 0.002)
    q, n = beside(line, out, (0.90, 0, 0.42))                                 # a pipe through the belt
    gear.add(cone(q + n * 0.018 + V(0, 0.070, 0), q + n * 0.026 + V(0.012, -0.150, 0.010), 0.0085, 0.0100), RIB, 'hips', 0)
    gear.within(V(-0.30, f.waist - 0.26, -0.20), V(0.30, f.waist + 0.12, 0.28))
    f.add(gear, boots(m, BOOT, SOLE, BOOT2, top=1.30, strap=LEATHER2))

    # A short cape over the shoulders, off the left of them, and its collar.
    low = f.neck - 0.24
    ring = cone((0, f.neck + 0.02, -0.005), (0, low - 0.05, -0.020), 0.10, 0.285, flat=((0, 0, 1), 0.80))
    shor = m.short(0.60)

    def over(p):
        y = p[:, 1]
        front = (p[:, 2] > 0) & (np.abs(p[:, 0]) < 0.045 + 0.55 * np.maximum(0, f.neck - 0.045 - y))
        return (y > low + 0.05 * (p[:, 2] > 0)) & (y < f.neck + 0.012) & ~front & (np.hypot(p[:, 0], p[:, 2] - 0.010) > 0.074) & (m.down(p) < 0.60)
    cape = drape(shor, over, ease=0.052, tight=lambda p: 0 * p[:, 0] - 0.05, pin=lambda p: 0.85 * np.clip((p[:, 1] - f.neck + 0.050) / 0.03, 0, 1), frames=40, stiff=1.6, form=ring, neat=12, wear=f.falls[:], key='settd2')
    c = f.wear('cape', cape, CAPE, tris=1700, thick=0.008, follow=60, deep=9.0, both=0.30)
    f.trim(c, 0.018, 0.010, CAPE2, THREAD, 'wave', radius=0.24)
    clasp = Worn(m, 'clasp', 0.0028, 420, follow=40, edge=0.001)
    w = cape.v[(np.abs(cape.v[:, 1] - (f.neck - 0.040)) < 0.014) & (cape.v[:, 2] > 0.02)]
    L_, R_ = w[w[:, 0].argmin()], w[w[:, 0].argmax()]
    e = [x_[np.abs(x_[:, 0]).argmin()] for x_ in (w[w[:, 0] > 0], w[w[:, 0] < 0])] if (w[:, 0] > 0).any() and (w[:, 0] < 0).any() else [R_, L_]
    for x_ in e:
        clasp.add(ell(x_ + V(0, 0, 0.012), (0.013, 0.013, 0.006)), BRASS, 'chest', 0)
    clasp.add(curve([e[0] + V(0, 0, 0.012), (e[0] + e[1]) / 2 + V(0, -0.012, 0.018), e[1] + V(0, 0, 0.012)], (0.0035, 0.0035, 0.0035), 10), BRASS, 'chest', 0)
    f.add(clasp)

    # The lute, belly to her back, its neck over the right shoulder and the peg box bent away.
    back = min(cape.v[np.abs(cape.v[:, 0]) < 0.10][:, 2].min(), tunic.v[(np.abs(tunic.v[:, 0]) < 0.10) & (tunic.v[:, 1] > f.waist - 0.1) & (tunic.v[:, 1] < f.waist + 0.15)][:, 2].min())
    T, S = rot(-7, 0, 34), 1.16                                             # x across it, y up its neck, z from its back to its strings
    o = V(0.035, f.waist + 0.050, back - 0.022)
    P = lambda x, y, z: o + T @ (V(x, y, z) * S)  # noqa: E731
    z_of = lambda p: ((p - o) @ T)[:, 2]  # noqa: E731
    lute = Worn(m, 'lute', 0.0042, 4000, follow=60, edge=0.0015)

    def pear(w, d):
        a, b = ell(o, V(w, 0.140, d) * S, T), cone(P(0, 0.010, 0), P(0, 0.215, 0), w * 0.97 * S, 0.030 * S, flat=(T[:, 2], d / w))
        return lambda p: np.minimum(a(p), b(p))
    bowl, flat_ = pear(0.120, 0.100), pear(0.124, 0.124)
    ribs = lambda p: 0.0022 * np.abs(np.sin(np.arctan2(((p - o) @ T)[:, 0], -z_of(p)) * 6))  # noqa: E731
    lute.add(Prim(lambda p: np.maximum(bowl(p) + ribs(p), z_of(p) - 0.002), P(0, 0.03, -0.03), 0.28), RIB, 'chest', 0)
    lute.add(Prim(lambda p: np.maximum(flat_(p), np.abs(z_of(p) - 0.004) - 0.0055), P(0, 0.03, 0.004), 0.28), SPRUCE, 'chest', 0.002)
    lute.add(box(P(0, 0.292, 0.002), V(0.0175, 0.108, 0.0105) * S, 0.005, T), EBONY, 'chest', 0.002)
    B = T @ rot(-62, 0, 0)
    head_ = P(0, 0.400, -0.002)
    lute.add(box(head_ + B @ V(0, 0.056, 0), (0.0215, 0.064, 0.0100), 0.004, B), RIB2, 'chest', 0.002)
    for i in range(3):
        for sg in (1, -1):
            lute.add(ell(head_ + B @ V(sg * 0.036, 0.020 + 0.036 * i, 0), (0.0160, 0.0085, 0.0070), B), EBONY, 'chest', 0)
    lute.within(o - 0.36, o + V(0.42, 0.62, 0.20))
    f.add(lute)

    scalp = f.scalp(line=0.070, back=-0.075)
    f.cap(scalp, HAIR)
    puff = lambda p: scalp(p) * (p[:, 1] < mid[1] + 0.085)  # noqa: E731
    f.add(Hair('hair', m, puff, 560, 0.125, lambda p, t, root: np.stack([root[:, 0] * 11 + 0.5 * np.sin(root[:, 1] * 300 + t * 9), 0.3 - 1.5 * t + 0.4 * np.cos(root[:, 0] * 260 + t * 9), np.where(root[:, 2] > 0.03, 0.75, -0.8) - 0.1 * t], 1), (HAIR, HAIR2, HAIR3), width=0.0125, steps=11, lift=0.75, stiff=0.35, weight=0.35, off=0.010, layers=4, wave=0.004, curl=0.012, seed=6))
    # The cap: a soft crown that falls to one side, a band, and the feather swept back over it.
    cap = Worn(m, 'cap', 0.0046, 1500, edge=0.0025)
    R, at = rot(-16, 0, -9), mid + V(0.004, 0.088, -0.028)
    fold = lambda p: 0.006 * noise(p * [1, 1.8, 1], 0.045, 3)  # noqa: E731
    cap.add(shift(ell(at + R @ V(0.012, 0.034, -0.012), (0.132, 0.052, 0.140), R), fold), CAP, 'head', 0.006)
    cap.add(shift(torus(at + R @ V(0, 0.000, 0), 0.104, 0.017, axis=tuple(R @ V(0, 1, 0))), lambda p: 0.002 * noise(p, 0.02, 5)), CAPE2, 'head', 0.004)
    foot = at + R @ V(0.100, 0.012, 0.040)
    spine_ = [foot, foot + V(0.030, 0.070, -0.050), foot + V(0.036, 0.120, -0.150), foot + V(0.022, 0.128, -0.255)]
    cap.add(curve(spine_, (0.0045, 0.019, 0.022, 0.005), 14, flat=((0.8, 0.5, 0.1), 0.16)), QUILL, 'head', 0.001)
    cap.add(curve(spine_, (0.0034, 0.0030, 0.0026, 0.002), 14), QUILL2, 'head', 0)
    for u in (0.45, 0.68):
        z_ = spine_[1] + (spine_[2] - spine_[1]) * u * 1.4
        cap.add(ell(z_, (0.005, 0.020, 0.008), rot(38, 0, 0)), QUILL2, 'head', 0.001)
    cap.add(ell(foot + V(0.004, 0.004, 0.004), (0.011, 0.011, 0.009)), BRASS, 'head', 0)
    cap.within(mid + V(-0.20, 0.02, -0.40), mid + V(0.24, 0.30, 0.18))
    f.add(cap)
    return f.lived_in().done()


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW), wet=('#4E6A3A',), hair=(HAIR, HAIR2, HAIR3), cloth=(TUNIC, TUNIC2, LINEN, HOSE, CAPE, CAPE2, CAP, THREAD), leather=(BOOT, BOOT2, SOLE, LEATHER, LEATHER2), metal=(BRASS,), wood=(SPRUCE, RIB, RIB2, EBONY), fur=(QUILL, QUILL2))
