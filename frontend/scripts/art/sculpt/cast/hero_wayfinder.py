"""Hero, the Wayfinder: a courier of the high roads. Auburn hair in one long braid, linen and leather, a tunic and a cowl in her
player's own colour."""
import os

from _village import creased, worn_in
from _wear import *  # noqa: F403
from build import Character
from hair import COMBED, LOOSE, Hair
from sdf import bezier, without

DYE = os.environ.get('DYE')
SKIN, BLUSH, LIP, SHADE = '#E3AE88', '#CF7355', '#B5604F', '#8A5038'
HAIR, HAIR2, HAIR3 = '#6A3119', '#8E4524', '#B36A3A'
LINEN, TROUSER, BOOT, BOOT2, SOLE = '#E5DED2', '#5D5145', '#6B432B', '#83583A', '#2A1F1A'
LEATHER, LEATHER2, BRASS = '#7A4A2D', '#54331F', '#A9853F'
CLOTH = DYE or '#E4E4E6'
DYED = ('tunic', 'cowl')
PARTS = {'skin': ('head',), 'hair': ('hair', 'scalp', 'down', 'loose', 'braid', 'tuft'), 'second': ('shirt',), 'legs': ('trousers',), 'leather': ('belts', 'boots', 'bracers', 'gloves')}
THREAD, BORDER = '#E6CD94', '#A6A7AE'


def body():
    return Human({'gender': 0.0, 'age': 0.44, 'muscle': 0.58, 'weight': 0.24, 'proportions': 1.0, 'race': {'caucasian': 0.7, 'asian': 0.2, 'african': 0.1}},
                 {'eyes/*-eye-scale-incr': 0.95, 'eyes/*-eye-height2-incr': 0.25, 'eyes/*-eye-corner2-up': 0.5, 'head/head-triangular': 0.5, 'nose/nose-scale-vert-decr': 0.4, 'nose/nose-point-up': 0.55,
                  'nose/nose-scale-horiz-decr': 0.2, 'cheek/*-cheek-bones-incr': 0.6, 'cheek/*-cheek-volume-incr': 0.2, 'chin/chin-width-decr': 0.4, 'chin/chin-prominent-incr': 0.3, 'mouth/mouth-upperlip-volume-incr': 0.5,
                  'mouth/mouth-lowerlip-volume-incr': 0.5, 'mouth/mouth-scale-horiz-incr': 0.4, 'expression/units/caucasian/mouth-corner-puller': 0.65, 'ears/*-ear-scale-incr': 0.3}, onto='hero')


def make():
    m = body()
    A, k = m.at, marks(m)
    r = m.rig(grips=True, gaze=True)
    neck, top, waist = A['neck'][1], k['top'], A['spine'][1]
    nape = V(0, neck + 0.055, -0.075)
    path = [nape, V(0.01, neck - 0.02, -0.120), V(0.015, neck - 0.13, -0.150), V(0.01, neck - 0.25, -0.150), V(0.0, neck - 0.36, -0.140)]
    r.chain('tail', 'head', path[1:], spring=(0.30, 0.22, 6))
    sh = []
    bare = lambda p: (p[:, 1] > neck - 0.12) & (m.down(p) < 0) | (m.down(p) > 1.84)  # noqa: E731
    sh.append(face(m, SKIN, BLUSH, LIP, SHADE, bare, freckles=0.45, tris=7000))
    browed(sh[-1], m, '#6B3820', 0.8, arch=0.005, thin=0.5)
    sh.append(eyes(m, '#3E7A5C', gaze=True)[0])
    sh += [given(m, 'teeth', ['helper-upper-teeth'], '#E4DCCB', 'head', tris=200)]

    legs = trousers(m, hem=1.30, ease=0.014, key='way2')
    linen = shirt(m, sleeve=1.46, ease=0.018, open_=0.11, wear=[legs], key='way2')
    # The tunic: sleeveless, belted, its skirts split at the sides.
    hem = A['shin_L'][1] + 0.19
    skirt = cone((0, waist, 0.0), (0, hem - 0.05, 0.01), 0.13, 0.27, flat=((0, 0, 1), 0.74))

    def cut(p):
        dn = m.down(p)
        slit = (np.abs(p[:, 2] - 0.0) < 0.10 * np.clip((A['hips'][1] - p[:, 1]) / 0.3, 0, 1)) & (p[:, 1] < A['hips'][1])
        neckline = np.hypot(p[:, 0], (p[:, 2] - 0.012) * 0.95) > 0.105 - 0.5 * np.maximum(0, neck - 0.05 - p[:, 1])
        vee = (np.abs(p[:, 0]) < 0.42 * np.maximum(0, p[:, 1] - neck + 0.20)) & (p[:, 2] > 0.02)
        legs_ = (p[:, 1] < A['hips'][1] - 0.05) & (skirt(p) > 0.003)      # below the hips it is the skirt alone, no seat between the thighs
        return (p[:, 1] > hem) & (dn < 0.16) & neckline & ~slit & ~vee & ~legs_
    tunic = drape(m, cut, ease=0.022, tight=lambda p: 0.34 * gauss(p[:, 1] - waist, 0.026) - 0.01, frames=46, stiff=1.6, wear=[linen, legs], form=skirt, neat=14, key='way2')
    # The cowl: a tube of cloth let fall round the neck.
    def tube(u, v):
        a = 2 * np.pi * u
        w = 0.100 + 0.062 * v + 0.008 * np.sin(3 * a + 5 * v)
        return np.stack([w * np.sin(a) * 1.12, neck + 0.070 - 0.035 * np.cos(a) - 0.200 * v * (1 - 0.15 * np.cos(a)), 0.004 + w * np.cos(a) + 0.018 * np.cos(a)], 1)
    cowl = drape(m, None, cut=ring(26, 74, tube), tight=lambda p: 0 * p[:, 0] - 0.05, frames=46, wear=[tunic], stiff=0.6, key='way')
    sh.append(Cloth(m, 'trousers', legs, TROUSER, relief=worn_in(m, legs, patch=0.0026), tris=2200, follow=4, hide=covered(tunic, above=A['hips'][1] - 0.03)))
    sh.append(Cloth(m, 'shirt', linen, LINEN, relief=creased(m, linen, 1.46), tris=2400, hide=lambda p: covered(tunic, margin=0.022)(p) | (covered(cowl, margin=0.006)(p) & (p[:, 1] > neck - 0.035)), follow=30))
    t = Cloth(m, 'tunic', tunic, CLOTH, relief=creased(m, tunic), tris=3600, thick=0.007, follow=30, both=0.10)
    t.paint(Prim(lambda p: tunic.cloud.near(p, tunic.hem)[2] - 0.026, (0, 1, 0), 1.2), BORDER, 0.002, 0.95)
    sh += [t, Cord(t, 'cord', THREAD).hemmed(0.026, where=lambda p: p[:, 1] < neck - 0.12)]

    sh.append(Cloth(m, 'cowl', cowl, CLOTH, relief=stitches, tris=2600, thick=0.007, follow=60, bone={'chest': 0.75, 'neck': 0.25}, deep=0.09))

    # Leather and metal. The baldric runs from the right shoulder to the left hip: a weapon rides on it behind.
    lea = Straps(m, 'belts', [linen, tunic, cowl], tris=2000, ao=0.8)
    sho, hip = V(-0.110, neck - 0.045, 0), V(0.150, waist - 0.02, 0)
    lea.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.018, 0.005, LEATHER, n=72)
    line, out = lea.round((0, waist - 0.004, 0), (0.03, 1, 0.05), 0.021, 0.006, LEATHER)
    lea.round((0, waist - 0.060, 0), (0.24, 1, 0.10), 0.012, 0.005, LEATHER2)
    sh.append(lea)
    gear = Worn(m, 'gear', 0.0030, 1700, follow=20, edge=0.001)
    q, n = beside(line, out, (0, 0, 1))
    q = q + n * 0.009
    gear.add(without(box(q, (0.028, 0.026, 0.004), 0.004), box(q, (0.019, 0.017, 0.02), 0.003)), BRASS, 'spine', 0)
    gear.add(box(q + V(0.007, 0, 0.004), (0.022, 0.0028, 0.0028), 0.002), BRASS, 'spine', 0.001)
    for way, w, h in (((-1, 0, 0.45), 0.040, 0.046), ((-1, 0, -0.65), 0.034, 0.040)):
        q, n = beside(line, out, way)
        q = q + n * 0.024 - V(0, h + 0.004, 0)
        R = rot(0, np.degrees(np.arctan2(n[0], n[2])), 0)
        gear.add(box(q, (w, h, 0.020), 0.012, R), LEATHER, 'hips', 0.0)
        gear.add(box(q + R @ V(0, h * 0.50, 0.003), (w * 1.05, h * 0.55, 0.0215), 0.009, R), LEATHER2, 'hips', 0.0015)
        gear.add(ball(q + R @ V(0, h * 0.10, 0.025), 0.0055), BRASS, 'hips', 0.001)
    gear.within((-0.34, waist - 0.24, -0.34), (0.34, neck + 0.05, 0.36))
    sh.append(gear)
    sh.append(boots(m, BOOT, SOLE, BOOT2, top=1.22, strap=LEATHER2, metal=BRASS))
    # Bracers over the sleeves, laced.
    br = Worn(m, 'bracers', 0.0036, 1700, follow=6, edge=0.001)
    for sd in ('_L', '_R'):
        el, wr = A['fore' + sd], A['hand' + sd]
        ax = (wr - el) / np.linalg.norm(wr - el)
        c, half = el + (wr - el) * 0.70, 0.066
        br.add(band(lambda p: m.plain(4)(p) - 0.010 - 0.004 * smooth(0.9, 0.5, m.down(p) - 1), c, ax, half, 0.006, reach=0.13, sink=0.010), LEATHER, 'fore' + sd, 0)
        for u in (-0.052, 0.052):
            br.add(band(lambda p: m.plain(4)(p) - 0.015, c + ax * u, ax, 0.007, 0.005, reach=0.10), LEATHER2, 'fore' + sd, 0.001)
    lo = np.minimum(A['hand_L'], A['hand_R']) - 0.15
    br.within((lo[0], lo[1], -0.16), (-lo[0], A['fore_L'][1] + 0.15, A['hand_L'][2] + 0.18))
    sh.append(br)
    sh.append(gloves(m, LEATHER2))

    # --- Hair ---------------------------------------------------------------------------------------------------------
    part = 0.018

    def scalp(p):
        y, z = p[:, 1] - k['mid'][1], p[:, 2]
        x = np.abs(p[:, 0])
        line = 0.059 + 0.004 * gauss(x - 0.030, 0.012) - 0.075 * (x / 0.066) ** 5 + 0.0030 * noise(p, 0.009, 77)   # the hairline over the brow: a low peak, then round and down before the ears
        line = np.maximum(line, -0.010)
        front = (y > line) & (z > 0.0) & (np.abs(p[:, 0]) < 0.10)          # not the shoulders
        ear = (np.abs(p[:, 0]) > 0.052) & (y < 0.006 + 0.25 * np.maximum(0, z - 0.02)) & (z > -0.012)
        back = (z <= 0.0) & (y > -0.055 - 0.3 * np.maximum(0, z + 0.05))
        return ((front | back) & ~ear & (m.down(p) < 0)).astype(float)

    def back_(p, t, root):
        """Off the parting, over the ears and into the tie."""
        to = nape + V(0, 0.012, -0.012) - p
        to = to / np.maximum(np.linalg.norm(to, axis=1, keepdims=True), 1e-6)
        side = np.clip((root[:, 0] - part) / 0.008, -1, 1) * smooth(-0.06, 0.03, root[:, 2])
        w = np.clip(t * 2.4, 0, 1)[:, None]
        out = np.stack([side * 0.7, 0 * side - 0.05, -0.9 + 0 * side], 1)
        return out * (1 - w) + to * w
    sh += [rooted(sh[0], m, scalp, HAIR), edged(m, scalp, back_, (HAIR, HAIR2, HAIR3), tiles=LOOSE)]
    reach = lambda p: np.linalg.norm(p - nape, axis=1) * 1.08 + 0.015  # noqa: E731
    sh.append(Hair('hair', m, scalp, 620, reach, back_, (HAIR, HAIR2, HAIR3), width=0.017, steps=7, lift=0.22, stiff=0.85, weight=0.05, off=0.0032, layers=3, wave=0.0012, **COMBED))
    # A fringe grown out: from the parting over the temples, along the cheekbones and back.
    def loose(p):
        x = p[:, 0] - part
        return ((scalp(p) > 0) & (p[:, 2] > 0.030) & (np.abs(x) < 0.040) & (p[:, 1] < k['mid'][1] + 0.088)).astype(float)

    def fall(p, t, root):
        sd = np.where(root[:, 0] > part, 1.0, -1.0)
        return np.stack([sd * (0.9 - 1.35 * t), -0.25 - 1.5 * t, 0.30 - 0.55 * t], 1)
    sh.append(Hair('loose', m, loose, 84, lambda p: 0.150 - 0.9 * np.abs(p[:, 0] - part), fall, (HAIR, HAIR2, HAIR3), width=0.014, steps=8, lift=0.45, stiff=0.62, weight=0.22, off=0.0085, layers=3, seed=5, wave=0.0030, **COMBED))
    plait = Worn(m, 'braid', 0.0042, 1700, edge=0.002)
    P = bezier(path, 60)
    for j in range(3):
        a = np.linspace(0, 1, len(P)) * 2 * np.pi * 4.2 + j * 2 * np.pi / 3
        wid = np.interp(np.linspace(0, 1, len(P)), (0, 0.12, 0.8, 1), (0.016, 0.022, 0.017, 0.010))
        Q = P + np.stack([np.sin(a) * wid, 0 * a, 0.62 * np.sin(2 * a) * wid], 1)
        for i in range(len(Q) - 1):
            s_ = i / (len(Q) - 1)
            b = min(int(s_ * 4), 3)
            f = min(max(s_ * 4 - b, 0), 1)
            bone = {'head': 1.0} if s_ < 0.10 else {f'tail{max(b - 1, 0)}': 1 - f, f'tail{b}': f} if b else {'head': 1 - f, 'tail0': f}
            plait.add(cone(Q[i], Q[i + 1], wid[i] * 0.72, wid[i + 1] * 0.72), HAIR if j else HAIR2, bone, 0.002)
    for at, w in ((P[3], 0.021), (P[-4], 0.014)):
        plait.add(torus(at, w * 0.8, 0.0045, axis=(0, 1, 0.2)), LEATHER2, 'head' if w > 0.02 else 'tail3', 0.001)
    plait.within(P.min(0) - 0.05, P.max(0) + 0.05)
    sh.append(plait)
    end = P[-1]
    tuft = Hair('tuft', m, lambda p: (np.linalg.norm(p - nape, axis=1) < 0.05).astype(float), 40, 0.10, lambda p, t, root: np.stack([(root[:, 0]) * 5, -1 + 0 * t, 0 * t], 1), (HAIR2, HAIR3, HAIR3), width=0.013, steps=4,
                lift=0.0, stiff=0.6, weight=0.3, off=-1, layers=2, seed=9, **COMBED, bones=lambda p, t, names: np.eye(len(names))[np.full(len(p), names.index('tail3'))])
    walk = tuft.walk

    def moved():
        Pp, O, lay_ = walk()
        root = Pp[:, :1]
        c = np.random.default_rng(3).normal(0, 0.006, (len(Pp), 1, 3)) * [1, 0.6, 1]
        return Pp - root + end + V(0, 0.012, 0) + c, np.broadcast_to((c / 0.006 * [1, 0, 1] + V(0, 0, -0.6)), O.shape) / 1.5, lay_
    tuft.walk = moved
    sh.append(tuft)
    return Character('hero-wayfinder', r, sh, [], scale=1.0, lift=0.0, extras={'fists': r.fists})


COAT_SHARE, COAT_OPEN, COAT_ROUGH, STRANDS = 0.50, 0.42, 0.80, {'hairs': 70, 'wide': (0.008, 0.017), 'spread': 0.86, 'blunt': 0.55, 'tiles': 'ffll'}
FACE_SHARE, SHARES, CHARTS = 2.8, {'tunic': 0.85, 'cowl': 0.8}, (9.0, 0.6, 0.5)
FAR_KEEPS = ('-',)
FINE = {'*': 0.6, 'tunic': 0.5, 'cowl': 0.5, 'shirt': 0.5, 'head': 0.8}
MATTER = {SKIN: 'skin', BLUSH: 'skin', LIP: 'skin', SHADE: 'skin', '#C9BFB4': 'wet', '#1E1A18': 'wet', '#3E7A5C': 'wet', '#0A0808': 'wet', '#4A3530': 'wet', '#BFD4E6': 'wet', '#6B3820': 'skin', '#FFFFFF': 'cloth', HAIR: 'hair', HAIR2: 'hair', HAIR3: 'hair', LINEN: 'cloth', BORDER: 'cloth', THREAD: 'cloth',
          TROUSER: 'cloth', CLOTH: 'wool', BOOT: 'leather', BOOT2: 'leather', SOLE: 'leather', LEATHER: 'leather', LEATHER2: 'leather', BRASS: 'metal', '#1C1412': 'skin', '#E4DCCB': 'smooth', '*': 'wet'}
