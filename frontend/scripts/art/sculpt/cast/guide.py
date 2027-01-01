"""Old Pike the Warden (hub NPC, role guide): the tallest in the square and thinnest, eighty, a long hollow face with a beak of a nose and pale
eyes that look past you to the hills, a white beard to his belt, a hooded pine-green cloak gone soft with weather, and the pike he is named for."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter, worn_in

SKIN, BLUSH, LIP, SHADE = '#CFA083', '#B8664F', '#985848', '#744634'
HAIR, HAIR2, HAIR3, BROW = '#CFCBC2', '#E4E1D8', '#F3F1EA', '#D8D4CA'
CLOAK, TUNIC, TROUSER, SHIRT = '#3F6E50', '#7C6A4C', '#5A5144', '#C6B998'
BOOT, BOOT2, SOLE, LEATHER, LEATHER2, STEEL, WOOD, RED = '#5E4230', '#7B5A40', '#2A211B', '#7A5238', '#54382A', '#A9B0B5', '#8D6B48', '#A63C30'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-guide', {'gender': 1.0, 'age': 1.0, 'muscle': 0.35, 'weight': 0.14, 'race': {'caucasian': 1.0, 'asian': 0.0, 'african': 0.0}},
             {'head/head-rectangular': 0.8, 'head/head-scale-vert-incr': 0.6, 'nose/nose-hump-incr': 1.0, 'nose/nose-scale-depth-incr': 0.8, 'nose/nose-scale-vert-incr': 0.5, 'nose/nose-point-down': 0.5, 'cheek/*-cheek-bones-incr': 1.0,
              'cheek/*-cheek-volume-decr': 1.0, 'cheek/*-cheek-inner-decr': 0.6, 'eyebrows/eyebrows-trans-forward': 0.6, 'eyebrows/eyebrows-trans-down': 0.4, 'chin/chin-prominent-incr': 0.4, 'ears/*-ear-scale-incr': 0.6, 'eyes/*-eye-height2-incr': 0.8,
              'eyes/*-eye-scale-incr': 0.6, PUPPET + 'eye-left-opened-up': 0.5, PUPPET + 'eye-right-opened-up': 0.5, PUPPET + 'mouth-corner-puller': 0.45}, 1.90, head=1.05, hands=1.10, stoop=10)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#8FB4C8', BROW, 1.5, arms=1.80, years=2.4)
    legs = trousers(m, hem=1.34, ease=0.018, key='guide')
    linen = shirt(m, sleeve=1.88, ease=0.016, open_=0.05, wear=[legs], key='guide')
    hem = A['shin_L'][1] + 0.16
    form = f.bell(hem, 0.31)

    trunk = m.short(0.5)

    def cut(p):
        slit = (np.abs(p[:, 0]) < 0.10 * np.clip((A['hips'][1] - 0.03 - p[:, 1]) / 0.3, 0, 1)) & (p[:, 1] < A['hips'][1])
        neckline = np.hypot(p[:, 0], (p[:, 2] - 0.010)) > 0.078 - 0.5 * np.maximum(0, f.neck - 0.03 - p[:, 1])
        out = (p[:, 1] < A['hips'][1] - 0.04) & (form(p) > 0.003)
        return (p[:, 1] > hem) & (trunk.down(p) < 0.30) & neckline & ~slit & ~out & (p[:, 1] < f.neck + 0.03)
    # Drawn in softly, or the weave folds through itself over the belt. His cloak hangs as it always did, over one that is drawn in hard: cloth falls another way for a centimetre.
    tunic, hard = (drape(trunk, cut, ease=0.022, tight=lambda p: tight * gauss(p[:, 1] - f.waist, wide) - 0.01, frames=42, stiff=1.8, form=form, neat=14, wear=[linen, legs], key='guide')
                   for tight, wide in ((0.18, 0.036), (0.26, 0.026)))
    cl = cape(m, length=1.18, half=112, flare=0.24, wear=[legs, linen, hard], key='guide', stiff=2.0)
    f.wear('trousers', legs, TROUSER, relief=worn_in(m, legs, patch=0.0026), tris=1900, follow=6, hide=covered(tunic, above=A['hips'][1] - 0.03))
    f.wear('shirt', linen, SHIRT, tris=1900, hide=covered(tunic, margin=0.03), folds=1.88)
    tu = f.wear('tunic', tunic, TUNIC, tris=2600, thick=0.007, follow=40, both=0.17, hide=covered(cl, margin=0.07))
    lea = Straps(m, 'belts', f.falls, tris=1200, ao=0.8)
    line, out = lea.round((0, f.waist - 0.004, 0), (0.02, 1, 0.05), 0.022, 0.006, LEATHER)
    f.add(lea)
    gear = Worn(m, 'gear', 0.0030, 900, follow=20, edge=0.001)
    q, n = beside(line, out, (0, 0, 1))
    q = q + n * 0.009
    gear.add(without(box(q, (0.026, 0.026, 0.004), 0.004), box(q, (0.018, 0.017, 0.02), 0.003)), STEEL, 'spine', 0)
    q, n = beside(line, out, (0.9, 0, 0.5))                                 # a spyglass and a pouch
    gear.add(cone(q + n * 0.028 + V(0, 0.03, 0), q + n * 0.030 + V(0, -0.13, 0), 0.018, 0.022), LEATHER2, 'hips', 0)
    gear.add(torus(q + n * 0.030 + V(0, -0.12, 0), 0.020, 0.005), STEEL, 'hips', 0.001)
    q, n = beside(line, out, (-0.9, 0, 0.4))
    gear.add(box(q + n * 0.026 - V(0, 0.052, 0), (0.042, 0.048, 0.022), 0.014, rot(0, np.degrees(np.arctan2(n[0], n[2])), 0)), LEATHER, 'hips', 0)
    gear.within((-0.34, f.waist - 0.24, -0.34), (0.34, f.waist + 0.12, 0.36))
    f.add(gear, boots(m, BOOT, SOLE, BOOT2, top=1.26, strap=LEATHER2))

    # The cloak from his shoulders, and its hood, up: he has stood in every weather there is.
    ck = f.wear('cloak', cl, CLOAK, tris=2600, thick=0.008, follow=60, deep=9.0, bone={'chest': 0.75, 'spine': 0.25})
    mid = k['mid']
    f.hood(CLOAK, apart=0.072)
    clasp = Worn(m, 'clasp', 0.0026, 260, edge=0.001)
    c = V(0.0, f.neck - 0.065, 0.0)
    c[2] = max((v[:, 2].max() for v in [m.v[(np.abs(m.v[:, 0]) < 0.02) & (np.abs(m.v[:, 1] - c[1]) < 0.04)]]), default=0.1) + 0.030
    clasp.add(shift(ell(c, (0.021, 0.021, 0.007)), lambda p: 0.0015 * np.sin(np.arctan2(p[:, 0], p[:, 1] - c[1]) * 8)), STEEL, 'chest', 0)
    f.add(clasp)

    f.beard((HAIR, HAIR2, HAIR3), lambda p: 0.10 + 0.17 * np.exp(-(p[:, 0] / 0.050) ** 2) * smooth(mid[1], k['mouth'][1] - 0.02, p[:, 1]), count=460, width=0.021, wave=0.004,
            flow=lambda p, t, root: np.stack([root[:, 0] * 2.6 * (1 - 1.15 * t), -1.0 - 0.4 * t, 0.50 - 0.75 * t], 1))
    f.eaves((HAIR, HAIR2, HAIR3), 0.025, count=120)
    f.moustache((HAIR, HAIR2, HAIR3), 0.105, droop=1.1, count=110, width=0.013)

    pike, g, up, edge = f.tool('pike')
    R = np.stack([np.cross(up, edge), up, edge], 1)
    lo, hi = g - up * 1.02, g + up * 1.05
    pike.add(shift(cone(lo, hi, 0.0165, 0.0145), lambda p: 0.0016 * noise(p * [1, 0.2, 1], 0.03, 5)), WOOD, 'hand_R', 0)
    blade = lambda p: _leaf((p - hi) @ R)  # noqa: E731
    pike.add(Prim(blade, hi + up * 0.16, 0.24), STEEL, 'hand_R', 0.001)
    pike.add(cone(hi - up * 0.09, hi + up * 0.03, 0.0185, 0.0165), STEEL, 'hand_R', 0.001)
    pike.add(cone(lo, lo + up * 0.05, 0.019, 0.018), STEEL, 'hand_R', 0.001)
    for i in range(7):
        pike.add(torus(g + up * (0.045 - 0.014 * i), 0.0170, 0.0052, axis=up), LEATHER2, 'hand_R', 0.001)
    for sg, L in ((1, 0.17), (-1, 0.13)):                                   # the Hearth's red under the blade
        a = hi - up * 0.10
        pike.add(shift(box(a - up * L * 0.5 + (R[:, 0] * sg) * 0.020, (0.012, L * 0.5, 0.0022), 0.002, R), lambda p: 0.004 * np.sin(p[:, 1] * 60)), RED, 'hand_R', 0.001)
    pike.within(np.minimum(lo, hi + up * 0.36) - 0.09, np.maximum(lo, hi + up * 0.36) + 0.09)
    f.add(pike)
    f.trim(tu, 0.022, 0.014, LEATHER2, SHIRT, 'wave', where=lambda p: p[:, 1] < f.waist, radius=0.2)
    f.trim(ck, 0.020, 0.015, TROUSER, HAIR, 'diamond', where=lambda p: p[:, 1] < f.neck - 0.3, radius=0.4)
    return f.lived_in().done()


def _leaf(q):
    """A spear's blade along +y: a leaf with a rib."""
    u = np.clip(q[:, 1] / 0.32, 0, 1)
    w = 0.030 * np.sin(np.pi * np.minimum(u * 1.35 + 0.12, 1.0)) ** 0.8 * (1 - u) ** 0.55 + 0.001
    t = 0.0065 * (1 - np.abs(q[:, 0]) / np.maximum(w, 1e-3)).clip(0, 1) + 0.0012
    return np.maximum.reduce([(np.abs(q[:, 0]) - w), (np.abs(q[:, 2]) - t), -q[:, 1] - 0.01, q[:, 1] - 0.32]) * 0.7


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE), wet=('#8FB4C8',), hair=(HAIR, HAIR2, HAIR3, BROW), cloth=(TUNIC, TROUSER, SHIRT, RED), wool=(CLOAK,), leather=(BOOT, BOOT2, SOLE, LEATHER, LEATHER2), steel=(STEEL,), wood=(WOOD,))
