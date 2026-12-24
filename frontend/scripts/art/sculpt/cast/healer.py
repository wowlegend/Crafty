"""Sister Wren (hub NPC, role healer): slight, quick and kind, in the Hearth's blue under a cream apron, a long braid over her shoulder and
half a hedgerow in her satchel."""
from _village import *  # noqa: F401,F403
from _village import LOOK, Folk, matter
from smith import _along

SKIN, BLUSH, LIP, SHADE = '#DDB195', '#D48A74', '#B4675C', '#A87860'
HAIR, HAIR2, HAIR3, BROW = '#6A4128', '#8C5A36', '#B98252', '#5E3B26'
DRESS, DRESS2, APRON, KERCHIEF, TRIM = '#3F6FA6', '#28476F', '#D8CBB0', '#DDD0B6', '#E2D4B4'
SHOE, SOLE, LEATHER, LEATHER2, STEEL, STEM, LEAF, PETAL, STAR = '#6B4932', '#2A211B', '#8A5E3E', '#5E3F2C', '#A9B0B5', '#4F7A3C', '#6FA14C', '#F4F1E8', '#D9B23E'
globals().update(LOOK)


def make():
    f = Folk('hub-healer', {'gender': 0.0, 'age': 0.42, 'muscle': 0.44, 'weight': 0.30, 'race': {'caucasian': 0.85, 'asian': 0.1, 'african': 0.05}},
             {'eyes/*-eye-scale-incr': 0.25, 'eyes/*-eye-height2-decr': 0.35, 'cheek/*-cheek-bones-incr': 0.4, 'expression/units/caucasian/eye-left-slit': 0.18, 'expression/units/caucasian/eye-right-slit': 0.18, 'expression/units/caucasian/mouth-corner-puller': 0.45, 'nose/nose-scale-vert-decr': 0.35, 'nose/nose-point-up': 0.3, 'mouth/mouth-lowerlip-volume-incr': 0.4, 'chin/chin-width-decr': 0.3}, 1.64)
    m, A, k = f.m, f.A, f.k
    f.head(SKIN, BLUSH, LIP, SHADE, '#55745E', BROW, 0.8, arms=1.55, freckles=0.3)
    blouse = shirt(m, sleeve=1.62, ease=0.026, open_=0.02, cuff=0.16, key='healer')
    f.wear('blouse', blouse, DRESS, tris=2400)
    skirt = f.skirt('skirt', DRESS, 0.10, wide=0.33, tris=3000)
    f.trim(skirt, 0.055, 0.021, DRESS2, TRIM, 'leaf', where=lambda p: p[:, 1] < 0.4, radius=0.33)
    f.cuffs(APRON, at=1.60, thick=0.010, half=0.026)
    ap = f.apron(APRON, 0.27, bib=0.090, chest=0.13, half=0.17, form=f.bell(0.27, 0.315))
    f.trim(ap, 0.030, 0.012, APRON, DRESS, 'wave', where=lambda p: p[:, 1] < f.waist - 0.05, radius=0.30, repeat=0.040)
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

    # --- Hair in a band, and the braid --------------------------------------------------------------------------
    mid = k['mid']
    scalp = f.scalp(line=0.062)
    f.cap(scalp, HAIR)
    nape = V(0.030, f.neck + 0.050, -0.062)

    def down(p, t, root):
        to = nape - p
        to = to / np.maximum(np.linalg.norm(to, axis=1, keepdims=True), 1e-6)
        sd = np.where(root[:, 0] > 0.004, 1.0, -1.0) * smooth(-0.06, 0.03, root[:, 2])
        w = np.clip(t * 2.2, 0, 1)[:, None]
        return np.stack([sd * 0.45, -0.22 + 0 * sd, -0.8 + 0 * sd], 1) * (1 - w) + to * w
    f.add(Hair('hair', m, scalp, 640, lambda p: np.linalg.norm(p - nape, axis=1) * 1.08 + 0.015, down, (HAIR, HAIR2, HAIR3), width=0.017, steps=7, lift=0.20, stiff=0.85, weight=0.05, off=0.0032, layers=2, wave=0.0010))
    P = [nape, nape + V(0.045, -0.045, 0.030), V(0.105, f.neck - 0.070, 0.060), V(0.112, f.neck - 0.16, 0.115), V(0.100, f.neck - 0.27, 0.125), V(0.094, f.neck - 0.36, 0.118)]
    f.r.chain('tail', 'chest', [P[2], P[3], P[4], P[5]], spring=(0.40, 0.30, 9))
    f.add(_plait(m, P, HAIR, HAIR2, DRESS))
    ker = Worn(m, 'kerchief', 0.0040, 700, edge=0.002)                       # a band of the apron's own cloth keeps it out of her eyes
    skull = m.plain(30)
    ker.add(band(lambda p: skull(p) - 0.013 - 0.0025 * noise(p, 0.05, 3), mid + V(0, 0.040, 0.0), (0, 1, -0.52), 0.0105, 0.0034, reach=0.14, sink=0.006, bevel=0.003), KERCHIEF, 'head', 0)
    ker.within(mid + V(-0.12, -0.09, -0.15), mid + V(0.12, 0.13, 0.12))
    f.add(ker)
    sprig = Worn(m, 'sprig', 0.0024, 420, edge=0.001, ao=0.4)
    e = V(-0.082, mid[1] + 0.030, 0.022)
    sprig.add(cone(e - V(0, 0.03, 0.02), e + V(-0.006, 0.045, 0.014), 0.0022, 0.0016), STEM, 'head', 0)
    for a, c in ((20, 0.03), (-30, 0.012), (60, -0.004)):
        sprig.add(ell(e + V(-0.012, c, 0.008), (0.015, 0.0025, 0.007), rot(a, 30, a)), LEAF, 'head', 0.0005)
    _flower(sprig, e + V(-0.010, 0.050, 0.016), 0.0135, 'head', way=V(-0.8, 0.3, 0.5))
    f.add(sprig)
    return f.lived_in().done()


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


def _plait(m, path, c1, c2, tie, chain='tail', root='chest', width=0.020):
    """Three strands wound along `path`, hung on the chain."""
    from sdf import bezier
    s = Worn(m, 'braid', 0.0042, 1500, edge=0.002)
    P = bezier(path, 60)
    u = np.linspace(0, 1, len(P))
    wid = np.interp(u, (0, 0.12, 0.8, 1), (width * 0.75, width, width * 0.8, width * 0.45))
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    S = np.cross(T, (0, 0, 1.0))
    S /= np.linalg.norm(S, axis=1, keepdims=True)
    F = np.cross(S, T)
    for j in range(3):
        a = u * 2 * np.pi * 4.6 + j * 2 * np.pi / 3
        Q = P + S * (np.sin(a) * wid)[:, None] + F * (0.62 * np.sin(2 * a) * wid)[:, None]
        for i in range(len(Q) - 1):
            x = np.clip(u[i] * 4.4 - 1.2, 0, 3)
            b, fr = min(int(x), 2), x - min(int(x), 2)
            bone = {root: 1.0} if u[i] < 0.22 else {f'{chain}{b}': 1 - fr, f'{chain}{b + 1}': fr} if fr > 0 else {f'{chain}{b}': 1.0}
            s.add(cone(Q[i], Q[i + 1], wid[i] * 0.72, wid[i + 1] * 0.72), c1 if j else c2, bone, 0.002)
    s.add(torus(P[-5], width * 0.62, 0.0045, axis=T[-5]), tie, f'{chain}3', 0.001)
    s.add(cone(P[-3], P[-1] + T[-1] * 0.045, width * 0.50, 0.004), c2, f'{chain}3', 0.002)
    s.within(P.min(0) - 0.05, P.max(0) + 0.05)
    return s


MATTER = matter(skin=(SKIN, BLUSH, LIP, SHADE, BROW, STEM, LEAF), wet=('#55745E',), hair=(HAIR, HAIR2, HAIR3), cloth=(DRESS, DRESS2, APRON, KERCHIEF, TRIM), leather=(SHOE, SOLE, LEATHER, LEATHER2), steel=(STEEL,), smooth=(PETAL, STAR))
