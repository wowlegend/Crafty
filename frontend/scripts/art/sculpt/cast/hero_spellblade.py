"""Hero, the Spellblade: a dancer with a sword who learned the old words. A long open coat in the player's own colour whose tails
fly when she turns, a wrapped sash, bare arms in bands, and a great knot of dark curls."""
import os

from _village import creased, worn_in
from _wear import *  # noqa: F403
from build import Character
from hair import LOOSE, Hair, Locs

DYE = os.environ.get('DYE')
SKIN, BLUSH, LIP, SHADE = '#8A5636', '#8C4630', '#7A3B34', '#4A2A1C'
HAIR, HAIR2, HAIR3 = '#3A2620', '#5A3C30', '#82583F'
LINEN, TROUSER, BOOT, BOOT2, SOLE, SASH = '#D8CBB0', '#56546A', '#5C3B2A', '#7A5238', '#241B16', '#C88A3E'
LEATHER, LEATHER2, SILVER = '#6B4129', '#47291C', '#B4BABF'
CLOTH = DYE or '#E4E4E6'
DYED = ('coat',)
PARTS = {'skin': ('head',), 'hair': ('hair', 'scalp', 'down', 'puff', 'wisps'), 'second': ('vest',), 'legs': ('trousers',), 'leather': ('boots', 'gloves')}
THREAD, BORDER = '#E6CD94', '#A6A7AE'


def body():
    return Human({'gender': 0.0, 'age': 0.45, 'muscle': 0.66, 'weight': 0.22, 'proportions': 1.0, 'race': {'caucasian': 0.1, 'asian': 0.2, 'african': 0.7}},
                 {'eyes/*-eye-scale-incr': 0.85, 'eyes/*-eye-height2-incr': 0.1, 'eyes/*-eye-corner2-up': 0.7, 'head/head-oval': 0.6, 'cheek/*-cheek-bones-incr': 1.0, 'cheek/*-cheek-inner-decr': 0.3,
                  'nose/nose-scale-vert-incr': 0.2, 'mouth/mouth-upperlip-volume-incr': 0.4, 'mouth/mouth-lowerlip-volume-incr': 0.4, 'chin/chin-prominent-incr': 0.35, 'chin/chin-width-decr': 0.3,
                  'neck/neck-scale-vert-incr': 0.6, 'expression/units/caucasian/mouth-corner-puller': 0.4, 'eyebrows/eyebrows-angle-up': 0.5}, onto='hero')


def make():
    m = body()
    A, k = m.at, marks(m)
    r = m.rig(grips=True, gaze=True)
    neck, top, waist = A['neck'][1], k['top'], A['spine'][1]
    tails = [V(0.10, waist - 0.12, -0.13), V(0.12, waist - 0.36, -0.17), V(0.13, waist - 0.60, -0.20)]
    r.chain('tail', 'hips', tails, spring=(0.34, 0.20, 7), sym=True)
    knot = V(0, top - 0.015, -0.115)
    r.chain('hair', 'head', [knot, knot + V(0, -0.10, -0.09)], spring=(0.30, 0.24, 4))
    sh = []
    bare = lambda p: (p[:, 1] > neck - 0.16) & (m.down(p) < 0) | (m.down(p) > 0.05)  # noqa: E731
    sh.append(face(m, SKIN, BLUSH, LIP, SHADE, bare, tris=8000))
    browed(sh[-1], m, HAIR, 0.95, arch=0.006, thin=0.5)
    sh.append(eyes(m, '#7A5226', white='#CFC4B6', gaze=True)[0])
    sh += [given(m, 'teeth', ['helper-upper-teeth'], '#E8E0CF', 'head', tris=200)]

    legs = trousers(m, hem=1.62, ease=0.034, key='call2')
    vest = shirt(m, sleeve=0.10, ease=0.010, tail=waist - 0.06, open_=0.12, wide=0.42, cuff=0.0, wear=[legs], extra=0.0, key='call2')
    # The coat: sleeveless, collar up, open from the breastbone down, its tails cut deep behind.
    hem = A['shin_L'][1] - 0.13
    skirt = cone((0, waist, -0.005), (0, hem - 0.05, -0.02), 0.13, 0.37, flat=((0, 0, 1), 0.80))

    def cut(p):
        y = p[:, 1]
        behind = (np.abs(p[:, 0]) < 0.16 * np.clip((A['hips'][1] - 0.05 - y) / 0.5, 0, 1)) & (y < A['hips'][1]) & (p[:, 2] < 0)
        front = (p[:, 2] > 0) & (np.abs(p[:, 0]) < np.where(y < waist, 0.05 + 0.36 * (waist - y), 0.045 + 0.30 * np.maximum(0, y - waist - 0.10)))
        neckline = np.hypot(p[:, 0], (p[:, 2] - 0.010) * 1.0) > 0.070 - 0.5 * np.maximum(0, neck - 0.02 - y)
        low = hem + 0.10 * np.clip(p[:, 2] / 0.2 + 0.5, 0, 1)
        return (y > low) & (m.down(p) < 0.20) & neckline & ~behind & ~front & (y < neck + 0.040)
    coat = drape(m, cut, ease=0.020, tight=lambda p: 0.24 * gauss(p[:, 1] - waist, 0.03) - 0.01, pin=lambda p: 0.6 * (gauss(p[:, 1] - waist, 0.02) > 0.5), frames=50, stiff=1.3, form=skirt, neat=14, wear=[vest, legs], key='call2')

    sh.append(Cloth(m, 'trousers', legs, TROUSER, relief=worn_in(m, legs, tucked=1.42, deep=0.007), tris=2400, follow=6))
    sh.append(Cloth(m, 'vest', vest, LINEN, relief=creased(m, vest, 0.10), tris=1500, follow=30, hide=covered(coat)))

    class Coat(Cloth):
        """Down to the waist the body's; below it each tail hangs on its own chain."""

        def attributes(self, p, bones):
            c_, W = super().attributes(p, bones)
            t = np.clip((tails[0][1] + 0.02 - p[:, 1]) / (tails[0][1] - tails[1][1]), -1, 2)
            own = smooth(-0.40, 0.35, t)[:, None] * smooth(0.16, -0.02, p[:, 2])[:, None]
            left = smooth(-0.03, 0.03, p[:, 0])
            K = np.zeros_like(W)
            i = np.clip(np.floor(t).astype(int), 0, 2)
            f = np.clip(t - i, 0, 1)
            for n_ in range(3):
                w = (i == n_) * (1 - f) + (i + 1 == n_) * f + ((i == 2) & (n_ == 2)) * f
                K[:, bones.index(f'tail{n_}_L')], K[:, bones.index(f'tail{n_}_R')] = w * left, w * (1 - left)
            return c_, W * (1 - own) + K * own
    cz = Coat(m, 'coat', coat, CLOTH, relief=creased(m, coat), tris=5200, thick=0.008, follow=30, deep=9.0)
    cz.paint(Prim(lambda p: coat.cloud.near(p, coat.hem)[2] - 0.030, (0, 1, 0), 1.3), BORDER, 0.002, 0.95)
    sh += [cz, Cord(cz, 'cord', THREAD).spiral((0, neck - 0.20), 0.072, half=0.0055, step=0.010).hemmed(0.030, where=lambda p: p[:, 1] < neck - 0.02)]
    # The sash, twice round and knotted at the hip.
    lea = Straps(m, 'sash', [coat, vest, legs], tris=2400, ao=0.8)
    lea.round((0, waist + 0.018, 0), (0.05, 1, 0.03), 0.030, 0.007, SASH, off=0.002)
    lea.round((0, waist - 0.016, 0), (-0.07, 1, 0.05), 0.028, 0.009, SASH, off=0.004)
    line, out = lea.round((0, waist - 0.062, 0), (0.20, 1, 0.08), 0.014, 0.006, LEATHER)
    sh.append(lea)
    gear = Worn(m, 'gear', 0.0032, 2000, follow=20, edge=0.001)
    q, n = beside(line, out, (0.75, 0, 0.6))
    q = q + n * 0.018 + V(0, 0.050, 0)
    gear.add(shift(ell(q, (0.030, 0.026, 0.022)), lambda p: 0.003 * np.sin(p[:, 1] * 300 + p[:, 0] * 200)), SASH, 'hips', 0)
    for dx, ln in ((0.012, 0.34), (-0.020, 0.26)):
        P = [q + V(dx, -0.01, 0.004), q + V(dx * 1.8, -ln * 0.5, 0.030), q + V(dx * 2.2, -ln, 0.012)]
        gear.add(shift(curve(P, (0.012, 0.024, 0.032), 10, flat=(n, 0.22)), lambda p: 0.0022 * np.sin(np.hypot(p[:, 0], p[:, 2]) * 700)), SASH, 'thigh_L', 0.004)
    for way, w, h in (((-1, 0, 0.35), 0.038, 0.034),):
        q, n = beside(line, out, way)
        q = q + n * 0.022 - V(0, h, 0)
        R = rot(0, np.degrees(np.arctan2(n[0], n[2])), 0)
        gear.add(box(q, (w, h, 0.018), 0.008, R), LEATHER, 'hips', 0.0)                                  # a book of the old words
        gear.add(box(q + R @ V(0, 0, 0.0), (w * 0.94, h * 0.90, 0.0205), 0.004, R), '#D9CDB2', 'hips', 0.0)
        gear.add(box(q + R @ V(0, 0, 0.0195), (w, h, 0.003), 0.003, R), LEATHER, 'hips', 0.0)
        gear.add(box(q, (0.007, h * 1.04, 0.0235), 0.002, R), LEATHER2, 'hips', 0.0)
    gear.within((-0.36, waist - 0.46, -0.36), (0.36, waist + 0.10, 0.40))
    sh.append(gear)
    sh.append(boots(m, BOOT, SOLE, BOOT2, top=1.42, strap=LEATHER2, metal=SILVER))
    # Bands and wraps on bare arms.
    br = Worn(m, 'wraps', 0.0034, 2600, follow=6, edge=0.001)
    for sd in ('_L', '_R'):
        so, el, wr = A['arm' + sd], A['fore' + sd], A['hand' + sd]
        ax = (wr - el) / np.linalg.norm(wr - el)
        for i in range(6):  # linen wound up the forearm
            c = el + (wr - el) * (0.40 + 0.105 * i)
            br.add(band(lambda p: m.cloud(p) - 0.0022, c, ax + V(0.10 * (-1) ** i, 0.05, 0), 0.0175, 0.0034, reach=0.08), LINEN, 'fore' + sd, 0.001)
        br.add(band(lambda p: m.cloud(p) - 0.0055, el + (wr - el) * 0.86, ax, 0.019, 0.005, reach=0.08), LEATHER, 'fore' + sd, 0.0)
        ux = (el - so) / np.linalg.norm(el - so)
        br.add(band(lambda p: m.cloud(p) - 0.002, so + (el - so) * 0.56, ux, 0.011, 0.005, reach=0.09), SILVER, 'arm' + sd, 0.0)
        br.add(band(lambda p: m.cloud(p) - 0.002, so + (el - so) * 0.64, ux, 0.004, 0.0045, reach=0.09), SILVER, 'arm' + sd, 0.0)
    lo = np.minimum(A['hand_L'], A['hand_R']) - 0.12
    br.within((lo[0], lo[1], -0.16), (-lo[0], A['arm_L'][1] + 0.08, A['hand_L'][2] + 0.16))
    sh.append(br)

    # --- Locs, drawn up and tied high on the crown, and let go down her back --------------------------------------------
    mid = k['mid']

    def scalp(p):
        y, z, x = p[:, 1] - mid[1], p[:, 2], np.abs(p[:, 0])
        line = 0.066 + 0.010 * x / 0.06 - 2.6 * np.maximum(0, x - 0.047)
        front = (y > line) & (z > 0.0) & (x < 0.10)                         # not the shoulders
        ear = (x > 0.052) & (y < 0.008) & (z > -0.012)
        behind = (z <= 0.0) & (y > -0.058 - 0.3 * np.maximum(0, z + 0.05))
        return ((front | behind) & ~ear & (m.down(p) < 0)).astype(float)

    def up(p, t, root):
        d = knot + V(0, 0.004, 0.012) - p
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    sh += [rooted(sh[0], m, scalp, HAIR), edged(m, scalp, up, (HAIR, HAIR2, HAIR2), tiles=LOOSE)]
    sh.append(Locs('hair', m, scalp, 150, lambda p: np.linalg.norm(p - knot, axis=1) * 1.02 + 0.004, up, (HAIR, HAIR2, HAIR2), width=0.0105, steps=5, lift=0.10, stiff=0.9, weight=0.0, off=0.0026,
                   layers=1, sides=4, far=8, tiles=TWIST, uneven=(0.86, 1.10)))

    def loosed(p, t, names):
        W = np.zeros((len(p), len(names)))
        f = np.clip(np.linalg.norm(p - knot, axis=1) / 0.22, 0, 1)
        W[:, names.index('hair0')], W[:, names.index('hair1')] = 1 - f, f
        return W
    locs = Locs('puff', m, None, 0, 0, None, (HAIR, HAIR2, HAIR3), width=0.0155, layers=3, steps=10, seed=9, far=2, bones=loosed, tiles=TWIST, uneven=(0.84, 1.12))

    def fall():
        """Out of the tie every way but ahead, over in an arc, and down her back, the lower ones first."""
        rng = np.random.default_rng(5)
        n_, steps = 60, 10
        a = np.linspace(-1, 1, n_) * 1.9 + rng.normal(0, 0.10, n_)              # round the tie, 0 straight up
        rise, L = np.clip(np.cos(a), -0.2, 1), rng.uniform(0.20, 0.37, n_)
        d = np.stack([np.sin(a) * 0.55, 0.25 + 0.75 * rise, -0.75 + 0.25 * rng.random(n_)], 1)
        p = knot + np.stack([np.sin(a), np.cos(a), 0 * a], 1) * (0.018 * np.sqrt(rng.random(n_)))[:, None]
        rows, sub = [p], 4
        lean = np.stack([rng.normal(0, 0.16, n_), 0 * a, rng.normal(-0.10, 0.16, n_)], 1)
        for s in range(steps * sub):
            t = s / (steps * sub)
            d = d + (V(0, -1, 0) + lean * (1 - t)) * (0.34 - 0.16 * rise[:, None]) * (0.35 + 1.3 * t)
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            p = p + d * (L / (steps * sub))[:, None]
            gap, o = m.cloud.near(p)
            free = 0.014 + 0.012 * rise
            p = p + o * (np.maximum(0, free - gap) * (gap > -0.05))[:, None]
            if (s + 1) % sub == 0:
                rows.append(p.copy())
        P = np.stack(rows, 1)
        mid_ = P.mean(0, keepdims=True)
        O = P - mid_ + V(0, 0, -0.03)
        return P, O / np.linalg.norm(O, axis=2, keepdims=True), np.clip((rise * 2).astype(int), 0, 2)
    path = fall()
    locs.walk = lambda: path
    sh.append(locs)
    rings = Worn(m, 'rings', 0.0022, 700)
    for i in range(4, 60, 6):  # wound with silver near the end
        a_, b_ = path[0][i, 7], path[0][i, 7] * 0.55 + path[0][i, 8] * 0.45
        rings.add(cone(a_, b_, 0.0085, 0.0082), SILVER, 'hair1', 0)
    ends = path[0][4::6, 7:9].reshape(-1, 3)
    rings.within(ends.min(0) - 0.03, ends.max(0) + 0.03)
    sh.append(rings)
    tie = Worn(m, 'tie', 0.003, 260)
    tie.add(shift(torus(knot + V(0, -0.012, 0.016), 0.030, 0.011, axis=(0, 0.5, -1)), lambda p: 0.002 * np.sin(p[:, 0] * 500 + p[:, 1] * 300)), SASH, 'head', 0)
    tie.within(knot - 0.07, knot + 0.07)
    sh.append(tie)
    wisps = lambda p: ((np.abs(np.abs(p[:, 0]) - 0.055) < 0.010) & (p[:, 2] > 0.030) & (p[:, 1] > mid[1] + 0.02) & (scalp(p) > 0)).astype(float)  # noqa: E731
    sh.append(Hair('wisps', m, wisps, 16, 0.062, lambda p, t, root: np.stack([np.sign(root[:, 0]) * (0.35 - 0.7 * t), -1.0 - t, 0.1 - 0.4 * t], 1), (HAIR2, HAIR2, HAIR3), width=0.010, steps=6, lift=0.25, stiff=0.7, weight=0.4, off=0.005, layers=2, seed=5, wave=0.004, tiles=LOOSE))
    return Character('hero-spellblade', r, sh, [], scale=1.0, lift=0.0, extras={'fists': r.fists})


COAT_SHARE, COAT_OPEN, COAT_ROUGH, STRANDS = 0.42, 0.5, 0.70, {'hairs': 60, 'wide': (0.010, 0.020), 'spread': 0.86, 'blunt': 0.8, 'tiles': 'fftt'}
TWIST = (2, 3)
FACE_SHARE, SHARES, CHARTS = 2.8, {'coat': 0.75}, (9.0, 0.6, 0.5)
FAR_KEEPS = ('-',)
FINE = {'*': 0.6, 'coat': 0.5, 'vest': 0.5, 'head': 0.8}
MATTER = {SKIN: 'skin', BLUSH: 'skin', LIP: 'skin', SHADE: 'skin', '#CFC4B6': 'wet', '#1E1A18': 'wet', '#7A5226': 'wet', '#0A0808': 'wet', '#4A3530': 'wet', '#BFD4E6': 'wet', '#1C1412': 'skin', '#FFFFFF': 'cloth', HAIR: 'hair', HAIR2: 'hair', HAIR3: 'hair', LINEN: 'cloth', BORDER: 'cloth', THREAD: 'cloth', TROUSER: 'cloth',
          CLOTH: 'wool', '#9A9AA2': 'wool', SASH: 'cloth', BOOT: 'leather', BOOT2: 'leather', SOLE: 'leather', LEATHER: 'leather', LEATHER2: 'leather', SILVER: 'metal', '#D9CDB2': 'smooth', '#E8E0CF': 'smooth', '*': 'wet'}
