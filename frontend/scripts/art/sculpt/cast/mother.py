"""Fern of the family's house, Tansy's mother: the village carpenter, five and thirty, lean and quick, the same red hair as her girl's in one thick plait
over her shoulder. Green shirt rolled past the elbow, a short leather apron full of pockets, sawdust to the knees, a pencil behind her ear, and a
beechwood mallet she knocks everything true with."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in
from sdf import bezier

SKIN, BLUSH, LIP, SHADE = '#DFAE8A', '#D0705A', '#B4625A', '#A86A48'
HAIR, HAIR2, HAIR3, BROW, PLAIT = '#7E3416', '#B2542A', '#DE8444', '#7A3C22', '#B85A2A'
SHIRT, TROUSER, APRON, APRON2, RIBBON = '#6E9150', '#6A5440', '#A0683C', '#6E4428', '#D8B25A'
BOOT, BOOT2, SOLE, STEEL, WOOD, WOOD2, LEAD = '#5E4230', '#80593C', '#2A201A', '#A9B0B5', '#CDA268', '#96683E', '#B8402E'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-mother', {'gender': 0.0, 'age': 0.52, 'muscle': 0.72, 'weight': 0.36, 'race': {'caucasian': 1.0, 'asian': 0.0, 'african': 0.0}},
             {'head/head-oval': 0.7, 'head/head-diamond': 0.4, 'nose/nose-point-up': 0.5, 'nose/nose-hump-incr': 0.25, 'chin/chin-triangle': 0.4, 'cheek/*-cheek-bones-incr': 0.8, 'mouth/mouth-scale-horiz-incr': 0.6,
              'mouth/mouth-lowerlip-volume-incr': 0.4, PUPPET + 'mouth-corner-puller': 0.62, 'eyes/*-eye-scale-incr': 1.0, 'eyes/*-eye-height2-incr': 0.6, 'eyes/*-eye-corner2-up': 0.4, PUPPET + 'eyebrows-left-up': 0.5}, 1.72, head=1.07, hands=1.10)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#4F8A5A', BROW, 1.1, arms=0.74, freckles=1.0, years=0.35)
    legs = trousers(m, hem=1.36, ease=0.022, key='mother')
    top = shirt(m, sleeve=0.80, ease=0.018, open_=0.11, cuff=0.08, wear=[legs], key='mother', high=0.012)
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs, tucked=1.30), tris=1900, follow=6)
    f.wear('shirt', top, SHIRT, tris=2400, folds=0.80, follow=12)
    f.cuffs(SHIRT, at=0.77, thick=0.013)
    low = A['shin_L'][1] + 0.16
    a = f.apron(APRON, low, bib=0.095, chest=0.19, half=0.17, stiff=1.9, key='mother', form=f.bell(low, 0.26))
    a.paint(Prim(lambda p: 0.03 - 0.10 * np.maximum(0, noise(p, 0.10, 5)), (0, 0.8, 0.1), 0.9), APRON2, 0.05, 0.5)
    lea = Straps(m, 'belts', f.falls, tris=1500, ao=0.8)
    line, out = lea.round((0, f.waist - 0.004, 0), (0, 1, 0.05), 0.014, 0.006, APRON2)
    for sg in (1, -1):
        a_, b_ = V(sg * 0.070, f.neck - 0.03, 0), V(-sg * 0.08, f.waist + 0.02, 0)
        lea.round((a_ + b_) / 2, np.cross(b_ - a_, (0, 0, 1)), 0.010, 0.005, APRON2, n=64, keep=lambda p, sg=sg: (p[:, 2] < 0.02) | (p[:, 1] > f.neck - 0.20))
    f.add(lea)
    gear = Worn(m, 'gear', 0.0030, 1100, follow=20, edge=0.001)
    q, n = beside(line, out, (0, 0, 1))
    q = q + n * 0.008
    gear.add(without(box(q, (0.022, 0.020, 0.004), 0.004), box(q, (0.015, 0.013, 0.02), 0.003)), STEEL, 'spine', 0)
    q, n = beside(line, out, (0.9, 0, 0.6))                                 # a pocket of chisels at her side
    P = rot(0, float(np.degrees(np.arctan2(n[0], n[2]))), 0)
    gear.add(box(q + n * 0.022 + V(0, -0.075, 0), (0.050, 0.060, 0.013), 0.008, P), APRON2, 'hips', 0)
    for i, x in enumerate((-0.028, 0.0, 0.028)):
        c = q + n * 0.024 + P @ V(x, -0.020, 0)
        gear.add(cone(c, c + V(0, 0.062 + 0.012 * (i % 2), 0), 0.0085, 0.0105), (WOOD, WOOD2, WOOD)[i], 'hips', 0.001)
        gear.add(torus(c + V(0, 0.010, 0), 0.0090, 0.0022), STEEL, 'hips', 0)
    gear.within((-0.34, f.waist - 0.30, -0.3), (0.36, f.waist + 0.14, 0.34))
    f.add(gear, boots(m, BOOT, SOLE, BOOT2, top=1.34, strap=APRON2, metal=STEEL))

    # --- Her hair: drawn back off the brow, and one plait as thick as a wrist forward over her shoulder.
    mid = k['mid']
    scalp = f.scalp(line=0.062, back=-0.066)
    f.cap(scalp, HAIR)
    tie = V(0.034, mid[1] - 0.012, m.ahead - 0.112)                         # where it is all drawn to
    to = lambda p: np.linalg.norm(tie - p, axis=1)  # noqa: E731

    def drawn(p, t, root):
        d = tie - p
        d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
        return d + np.stack([0 * t, 0.42 * (1 - t) ** 2, -0.25 * (1 - t)], 1)
    f.add(Hair('hair', m, scalp, 520, lambda p: np.clip(to(p) * 1.04, 0.035, 0.24), drawn, (HAIR, HAIR2, HAIR3), width=0.017, steps=9, lift=0.03, stiff=0.95, weight=0.0, off=0.005, layers=3, wave=0.0016))
    plait = Worn(m, 'plait', 0.0040, 1900, edge=0.0015, ao=0.6)
    front = lambda y: max(top.v[(np.abs(top.v[:, 0] - 0.080) < 0.03) & (np.abs(top.v[:, 1] - y) < 0.02)][:, 2].max(), m.v[(np.abs(m.v[:, 0] - 0.080) < 0.03) & (np.abs(m.v[:, 1] - y) < 0.02)][:, 2].max())  # noqa: E731
    line_ = bezier([tie + V(0, 0, 0.006), tie + V(0.030, -0.048, 0.010), V(0.096, f.neck + 0.066, m.ahead - 0.066), V(0.110, f.neck + 0.030, 0.034), V(0.092, f.neck - 0.08, front(f.neck - 0.08) + 0.034),
                    V(0.080, f.neck - 0.17, front(f.neck - 0.17) + 0.032), V(0.074, f.neck - 0.25, front(f.neck - 0.25) + 0.026)], 200)
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line_, axis=0), axis=1))]
    N = int(far[-1] / 0.0290)
    way = np.stack([np.interp(np.linspace(0, far[-1], N + 1), far, line_[:, j]) for j in range(3)], 1)
    for i in range(N):
        q, d = way[i], unit_(way[i + 1] - way[i])
        out_ = unit_(q - V(0.02, q[1], -0.02))
        side = unit_(np.cross(d, out_))
        r_ = 0.0225 - 0.0070 * i / N
        u = i / N
        bone = 'head' if u < 0.18 else {'head': 0.5, 'chest': 0.5} if u < 0.42 else 'chest'
        for sg in (1, -1):
            c = q + side * sg * r_ * 0.62
            T = np.stack([side, d, np.cross(side, d)], 1) @ rot(0, 0, sg * 38)
            plait.add(ell(c, (r_ * 0.72, r_ * 1.35, r_ * 0.80), T), PLAIT if (i + (sg > 0)) % 2 else HAIR, bone, 0.003)
    e, d = way[-1], unit_(way[-1] - way[-2])
    plait.add(torus(e, 0.0135, 0.0048, axis=d), RIBBON, 'chest', 0.001)
    plait.add(ell(e + d * 0.034, (0.0145, 0.034, 0.0135)), PLAIT, 'chest', 0.003)
    f.add(plait)
    pencil = Worn(m, 'pencil', 0.0022, 220, edge=0.0006, ao=0.3)
    ear = m.v[(m.v[:, 0] < -0.06) & (np.abs(m.v[:, 2]) < 0.03) & (m.v[:, 1] > k['nose'][1] - 0.01) & (m.v[:, 1] < mid[1] + 0.02)]
    p0 = ear[ear[:, 1].argmax()] + V(-0.005, -0.001, 0.004)
    a_, b_ = p0 + V(0.004, 0.006, -0.060), p0 + V(-0.012, -0.010, 0.095)
    pencil.add(cone(a_, b_, 0.0042, 0.0042), LEAD, 'head', 0)
    pencil.add(cone(b_, b_ + (b_ - a_) * 0.12, 0.0042, 0.0008), WOOD, 'head', 0)
    f.add(pencil)
    mal, g, up_, edge = f.tool('hammer')
    side = np.cross(up_, edge)
    R = np.stack([side, up_, edge], 1)
    grain = lambda p: 0.0010 * noise(p * [1, 0.3, 1], 0.02, 5)  # noqa: E731
    mal.add(shift(cone(g - up_ * 0.10, g + up_ * 0.21, 0.0140, 0.0125), grain), WOOD2, 'hand_R', 0)
    h = g + up_ * 0.225
    mal.add(shift(box(h, (0.036, 0.046, 0.074), 0.010, R), grain), WOOD, 'hand_R', 0)
    for s_ in (1, -1):
        mal.add(box(h + edge * 0.046 * s_, (0.0375, 0.0475, 0.0045), 0.004, R), STEEL, 'hand_R', 0.001)
    mal.within(h - 0.36, h + 0.36)
    f.add(mal)
    return f.lived_in('#B99A68').done()


unit_ = lambda v: v / max(np.linalg.norm(v), 1e-9)  # noqa: E731
MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#4F8A5A',), hair=(HAIR, HAIR2, HAIR3, BROW, PLAIT), cloth=(SHIRT, TROUSER, RIBBON), leather=(APRON, APRON2, BOOT, BOOT2, SOLE), steel=(STEEL,), wood=(WOOD, WOOD2, LEAD))
