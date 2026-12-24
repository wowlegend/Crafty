"""Sister Wren (hub NPC, role healer): the oldest and smallest in the square, bent, round and quick, with a white bun full of whatever she was
picking, steel spectacles over eyes that have seen everybody's knees, a mustard shawl and half a hedgerow in her satchel."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, lifted, matter

SKIN, BLUSH, LIP, SHADE = '#D9AC88', '#CF7F68', '#AE6458', '#956A4E'
HAIR, HAIR2, HAIR3, BROW = '#B9B4AC', '#DEDAD2', '#F4F1EA', '#A8A29A'
DRESS, DRESS2, APRON, SHAWL, SHAWL2, TRIM = '#3F6FA6', '#28476F', '#D8CBB0', '#D09A3A', '#A8382E', '#E2D4B4'
SHOE, SOLE, LEATHER, LEATHER2, STEEL, STEM, LEAF, PETAL, STAR = '#6B4932', '#2A211B', '#8A5E3E', '#5E3F2C', '#A9B0B5', '#4F7A3C', '#6FA14C', '#F4F1E8', '#D9B23E'
globals().update(LOOK)
PUPPET = 'expression/units/caucasian/'


def make():
    f = Folk('hub-healer', {'gender': 0.0, 'age': 0.97, 'muscle': 0.30, 'weight': 0.62, 'race': {'caucasian': 0.25, 'asian': 0.75, 'african': 0.0}},
             {'head/head-round': 0.9, 'cheek/*-cheek-volume-incr': 0.9, 'nose/nose-scale-vert-decr': 0.6, 'nose/nose-scale-depth-decr': 0.3, 'nose/nose-volume-incr': 0.3,
              PUPPET + 'mouth-corner-puller': 0.9, PUPPET + 'eye-left-opened-up': 0.45, PUPPET + 'eye-right-opened-up': 0.45, 'eyes/*-eye-height2-incr': 0.6, 'eyes/*-eye-height1-incr': 0.3,
              PUPPET + 'eyebrows-left-inner-up': 0.6, PUPPET + 'eyebrows-right-inner-up': 0.6, 'chin/chin-height-decr': 0.4, 'eyes/*-eye-scale-incr': 0.9, 'mouth/mouth-laugh-lines-in': 0.6}, 1.50, head=1.14, hands=1.08, stoop=14)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#4A3322', BROW, 0.9, arms=1.40, years=2.2)
    blouse = shirt(m, sleeve=1.50, ease=0.020, open_=0.02, cuff=0.20, key='healer')
    bl = f.wear('blouse', blouse, DRESS, tris=2200, folds=1.50)
    bl.paint(Prim(lambda p: np.where(m.down(p) > 1.2, blouse.cloud.near(p, blouse.hem)[2] - 0.030, 1.0), (0, 0.95, 0), 0.8), APRON, 0.0016, 0.96)
    skirt = f.skirt('skirt', DRESS, 0.13, wide=0.32, tris=2600)
    f.trim(skirt, 0.055, 0.021, DRESS2, TRIM, 'leaf', where=lambda p: p[:, 1] < 0.4, radius=0.33)
    ap = f.apron(APRON, 0.27, bib=0.090, chest=0.13, half=0.17, form=f.bell(0.27, 0.315))
    f.trim(ap, 0.030, 0.012, APRON, DRESS, 'wave', where=lambda p: p[:, 1] < 0.34, radius=0.30, repeat=0.040)
    lea = Straps(m, 'belts', f.falls, tris=1500, ao=0.8)
    lea.round((0, f.waist + 0.002, 0), (0, 1, 0.05), 0.016, 0.005, APRON, off=0.002)
    for sg in (1, -1):
        a_, b_ = V(sg * 0.070, f.neck - 0.03, 0), V(-sg * 0.085, f.waist + 0.02, 0)
        lea.round((a_ + b_) / 2, np.cross(b_ - a_, (0, 0, 1)), 0.012, 0.003, APRON, n=64, off=0.004, keep=lambda p: (p[:, 2] < 0.02) | (p[:, 1] > f.neck - 0.15))
    sho, hip = V(-0.090, f.neck - 0.035, 0), V(0.150, f.waist - 0.10, 0)
    line, out = lea.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.012, 0.004, LEATHER, n=72, off=0.008)
    f.add(lea)
    bag = Worn(m, 'satchel', 0.0034, 1100, follow=30, edge=0.0015)
    i = (line @ V(1, -1, 0.1)).argmax()
    q = line[i] + V(0.040, -0.075, 0.020)
    R = rot(0, 72, 0)
    worn = lambda p: 0.0025 * noise(p, 0.03, 6)  # noqa: E731
    bag.add(shift(box(q, (0.085, 0.066, 0.032), 0.018, R), worn), LEATHER, 'hips', 0)
    bag.add(shift(box(q + R @ V(0, 0.026, 0.004), (0.089, 0.046, 0.035), 0.016, R), worn), LEATHER2, 'hips', 0.002)
    bag.add(box(q + R @ V(0, -0.020, 0.040), (0.009, 0.022, 0.003), 0.002, R), STEEL, 'hips', 0.001)
    bag.within(q - 0.14, q + 0.14)
    f.add(bag)
    herbs = Worn(m, 'herbs', 0.0026, 1500, follow=30, edge=0.001, ao=0.6)
    rng = np.random.default_rng(4)
    for j in range(13):
        a = q + R @ V(rng.uniform(-0.065, 0.065), 0.055, rng.uniform(-0.014, 0.014))
        d = V(rng.normal(0, 0.35), 1, rng.normal(0, 0.35))
        L = rng.uniform(0.045, 0.095)
        b = a + d / np.linalg.norm(d) * L
        herbs.add(cone(a, b, 0.0022, 0.0016), STEM, 'hips', 0.001)
        if j % 3:
            for u in (0.45, 0.7, 0.95):
                for sg in (1, -1):
                    c = a + (b - a) * u
                    herbs.add(ell(c + V(sg * 0.010, 0.004, 0), (0.012, 0.0024, 0.006), rot(0, 40 * j, sg * 28)), LEAF, 'hips', 0.0005)
        else:
            _flower(herbs, b, 0.011, 'hips')
    herbs.within(q + V(-0.13, 0, -0.13), q + V(0.13, 0.20, 0.13))
    f.add(herbs, boots(m, SHOE, SOLE, LEATHER2, top=1.62))

    # --- A shawl, crossed and pinned --------------------------------------------------------------------------------------
    fall = cape(m, length=0.40, half=150, flare=0.16, wear=f.falls[:], key='healer', stiff=1.3, frames=46)
    sh = f.wear('shawl', fall, SHAWL, tris=1900, thick=0.008, follow=50)
    f.trim(sh, 0.030, 0.016, SHAWL2, TRIM, 'diamond', where=lambda p: p[:, 1] < f.neck - 0.10, radius=0.24)
    f.trim(sh, 0.062, 0.006, DRESS2, DRESS2, 'wave', where=lambda p: p[:, 1] < f.neck - 0.10, radius=0.24)

    # --- White hair, swept up soft into a bun with a sprig or two forgotten in it ------------------------------------------
    mid = k['mid']
    scalp = f.scalp(line=0.070, back=-0.062)
    by = lambda p: 0.022 * smooth(0.070, 0.115, p[:, 1] - mid[1]) + 0.026 * smooth(0.02, -0.06, p[:, 2] - m.ahead) * smooth(-0.08, 0.02, p[:, 1] - mid[1]) + 0.012 * smooth(0.045, 0.075, np.abs(p[:, 0]))  # noqa: E731
    f.cap(scalp, HAIR, by)
    top_ = V(0, m.v[:, 1].max() + 0.044, m.ahead - 0.045)

    def up(p, t, root):
        d = top_ - p
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    f.add(Hair('hair', m, scalp, 520, lambda p: np.linalg.norm(p - top_, axis=1) * 1.0, up, (HAIR, HAIR2, HAIR3), width=0.021, steps=7, lift=0.45, stiff=0.75, weight=0.02, off=0.005, layers=2, wave=0.0020, over=lifted(m, by)))
    wisp = lambda p: ((np.abs(np.abs(p[:, 0]) - 0.066) < 0.012) & (p[:, 2] > m.ahead + 0.004) & (scalp(p) > 0)).astype(float)  # noqa: E731
    f.add(Hair('wisps', m, wisp, 26, 0.085, lambda p, t, root: np.stack([np.sign(root[:, 0]) * (0.9 - 1.0 * t), -0.5 - t, 0.3 - 0.5 * t], 1), (HAIR2, HAIR3, HAIR3), width=0.010, steps=6, lift=0.6, stiff=0.6, weight=0.3, off=0.010, layers=2, seed=5, wave=0.005))
    bun = Worn(m, 'bun', 0.0040, 1500, edge=0.002, ao=0.7)
    coil = lambda p: _coil(p - top_)  # noqa: E731
    bun.add(Prim(coil, top_, 0.10), HAIR2, 'head', 0)
    bun.within(top_ - 0.11, top_ + 0.11)
    f.add(bun)
    pick = Worn(m, 'sprigs', 0.0026, 1100, edge=0.001, ao=0.5)
    for a_, b_ in ((V(-0.075, 0.018, 0.030), V(0.090, 0.050, -0.010)), (V(0.050, -0.030, 0.050), V(-0.062, 0.078, 0.004))):   # two stems hold it
        pick.add(cone(top_ + a_, top_ + b_, 0.0026, 0.0020), STEM, 'head', 0.001)
        for u in (0.80, 0.90):
            for sg in (1, -1):
                pick.add(ell(top_ + a_ + (b_ - a_) * u + V(0, sg * 0.012, 0.004), (0.006, 0.013, 0.0024), rot(0, 0, 40 * sg)), LEAF, 'head', 0.0005)
        _flower(pick, top_ + b_, 0.020, 'head', b_ + V(0, 0, 0.05))
    pick.within(top_ - 0.12, top_ + 0.13)
    f.add(pick)

    # --- Her spectacles, low on her nose -----------------------------------------------------------------------------------
    e, no = k['eye'], k['nose']
    g = Worn(m, 'spectacles', 0.0015, 900, edge=0.0004, ao=0.2)
    z = max(m.v[(np.abs(m.v[:, 0] - e[0]) < 0.024) & (np.abs(m.v[:, 1] - e[1]) < 0.024)][:, 2].max(), e[2] + 0.016) + 0.004
    for sg in (1, -1):
        c = V(sg * (e[0] + 0.001), e[1] - 0.005, z)
        g.add(torus(c, 0.0225, 0.0019, axis=(sg * 0.10, 0.10, 1)), STEEL, 'head', 0)
        ear = m.v[(m.v[:, 0] * sg > 0.03) & (np.abs(m.v[:, 1] - e[1]) < 0.01) & (np.abs(m.v[:, 2] - m.ahead) < 0.012)]
        side = V(sg * (np.abs(ear[:, 0]).max() + 0.003), e[1] + 0.002, m.ahead)
        hinge = c + V(sg * 0.0225, 0.004, -0.001)
        out_ = V(side[0], hinge[1], hinge[2] - 0.022)
        g.add(cone(hinge, out_, 0.0016, 0.0016), STEEL, 'head', 0.0005)
        g.add(cone(out_, side, 0.0016, 0.0016), STEEL, 'head', 0.0005)
    a_, b_ = V(e[0] - 0.021, e[1] - 0.001, z), V(-e[0] + 0.021, e[1] - 0.001, z)
    top2 = (a_ + b_) / 2 + V(0, 0.005, 0.002)
    g.add(cone(a_, top2, 0.0019, 0.0019), STEEL, 'head', 0.0008)
    g.add(cone(top2, b_, 0.0019, 0.0019), STEEL, 'head', 0.0008)
    g.within(V(-0.11, e[1] - 0.035, m.ahead - 0.02), V(0.11, e[1] + 0.03, z + 0.012))
    f.add(g)
    return f.lived_in().done()


def _coil(q):
    """Hair wound round itself: a soft ball with its strands going about it in one long turn."""
    r = np.sqrt((q[:, 0] / 1.08) ** 2 + (q[:, 1] / 0.88) ** 2 + q[:, 2] ** 2)
    a = np.arctan2(q[:, 0], q[:, 2])
    turn = q[:, 1] / 0.026 + a / (2 * np.pi)
    return (r - 0.061 - 0.0052 * np.abs(np.sin(np.pi * turn)) ** 0.7 - 0.0012 * np.sin(turn * 26 + a * 3)) * 0.7


def _flower(s, at, r, bone, way=(0, 1, 0.2)):
    w = V(way) / np.linalg.norm(way)
    x = np.cross(w, (0.3, 0.1, 1))
    x /= np.linalg.norm(x)
    y = np.cross(w, x)
    for i in range(5):
        a = i * 2 * np.pi / 5
        d = x * np.cos(a) + y * np.sin(a)
        s.add(ell(at + d * r * 0.62, (r * 0.50, r * 0.16, r * 0.34), np.stack([d, w, np.cross(d, w)], 1)), PETAL, bone, 0.0006)
    s.add(ball(at + w * r * 0.14, r * 0.27), STAR, bone, 0.0004)


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW, STEM, LEAF), wet=('#4A3322',), hair=(HAIR, HAIR2, HAIR3), cloth=(DRESS, DRESS2, APRON, SHAWL, SHAWL2, TRIM), leather=(SHOE, SOLE, LEATHER, LEATHER2), steel=(STEEL,), smooth=(PETAL, STAR))
