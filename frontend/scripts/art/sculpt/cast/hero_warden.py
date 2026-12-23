"""Hero, the Warden: a keeper of the watchtowers. A long cloak in the player's own colour under a wolf-grey fur collar, one steel
shoulder, a quilted coat, dark hair that has not seen a comb."""
import os

from _wear import *  # noqa: F403
from build import Character
from hair import Hair
from fur import Fur

DYE = os.environ.get('DYE')
SKIN, BLUSH, LIP, SHADE = '#C99570', '#B86A4C', '#A2614F', '#744630'
HAIR, HAIR2, HAIR3 = '#1E1715', '#33251F', '#4C382C'
COAT, COAT2, TROUSER, BOOT, BOOT2, SOLE = '#3C4256', '#2C3142', '#4A4238', '#4A3226', '#5E412F', '#221A16'
LEATHER, LEATHER2, STEEL, IRON = '#5A3A28', '#3E2A1E', '#A9B0B5', '#5B5A5C'
PELT = '#8E8A86'
CLOTH = DYE or '#E4E4E6'
DYED = ('cape', 'sash')


def body():
    return Human({'gender': 1.0, 'age': 0.46, 'muscle': 0.72, 'weight': 0.34, 'proportions': 1.0, 'race': {'caucasian': 0.35, 'asian': 0.5, 'african': 0.15}},
                 {'eyes/*-eye-scale-incr': 0.2, 'eyes/*-eye-height2-decr': 0.35, 'chin/chin-bones-incr': 0.35, 'chin/chin-jaw-drop-decr': 0.2, 'nose/nose-hump-incr': 0.25, 'expression/units/caucasian/mouth-corner-puller': 0.18}, tall=1.74)


def make():
    m = body()
    A, k = m.at, marks(m)
    r = m.rig()
    neck, top, waist = A['neck'][1], k['top'], A['spine'][1]
    back = [V(0, neck - 0.10, -0.15), V(0, neck - 0.36, -0.19), V(0, neck - 0.62, -0.22), V(0, neck - 0.86, -0.24)]
    r.chain('cape', 'chest', back, spring=(0.34, 0.20, 7))
    sh = []
    bare = lambda p: (p[:, 1] > neck - 0.10) & (m.down(p) < 0) | (m.down(p) > 1.84)  # noqa: E731
    sh.append(face(m, SKIN, BLUSH, LIP, SHADE, bare, tris=6500))
    sh += eyes(m, '#6B4A2A')
    sh += [given(m, 'teeth', ['helper-upper-teeth'], '#E4DCCB', 'head', tris=200)]

    legs = trousers(m, hem=1.30, ease=0.016, key='ward')
    sh.append(Cloth(m, 'trousers', legs, TROUSER, relief=stitches, tris=1500, follow=4))
    # A quilted coat to mid-thigh, split before and behind, high at the neck.
    hem = A['shin_L'][1] + 0.20
    skirt = cone((0, waist, 0.0), (0, hem - 0.05, 0.01), 0.14, 0.255, flat=((0, 0, 1), 0.78))

    def cut(p):
        slit = (np.abs(p[:, 0]) < 0.10 * np.clip((A['hips'][1] - 0.03 - p[:, 1]) / 0.3, 0, 1)) & (p[:, 1] < A['hips'][1])
        neckline = np.hypot(p[:, 0], (p[:, 2] - 0.010) * 0.98) > 0.064 - 0.5 * np.maximum(0, neck - 0.02 - p[:, 1])
        return (p[:, 1] > hem) & (m.down(p) < 1.42) & neckline & ~slit & (p[:, 1] < neck + 0.045)
    coat = drape(m, cut, ease=0.020, tight=lambda p: 0.20 * gauss(p[:, 1] - waist, 0.022) - 0.01, frames=44, stiff=2.2, form=skirt, key='ward')

    def quilt(p, hem_):
        a = np.arctan2(p[:, 0], p[:, 2] - 0.01) * 0.16
        arm = m.down(p) > 0.05
        u = np.where(arm, np.arctan2(p[:, 1] - 1.3, p[:, 2]) * 0.05, a)
        s_, w = 0.040, 0.0030
        g1, g2 = (u + p[:, 1] * 0.55) / s_, (u - p[:, 1] * 0.55) / s_
        d = np.minimum(np.abs(g1 - np.round(g1)), np.abs(g2 - np.round(g2))) * s_
        return 0.0030 * (1 - np.exp(-d / w)) + stitches(p, hem_)
    c = Cloth(m, 'coat', coat, COAT, relief=quilt, tris=4200, thick=0.008, follow=30)
    c.paint(Prim(lambda p: coat.cloud.near(p, coat.hem)[2] - 0.014, (0, 1, 0), 1.2), LEATHER, 0.002, 0.95)
    sh.append(c)
    lea = Straps(m, 'belts', [coat], tris=2000, ao=0.8)
    line, out = lea.round((0, waist - 0.004, 0), (0.02, 1, 0.04), 0.026, 0.007, LEATHER)
    lea.round((0, waist - 0.060, 0), (-0.22, 1, 0.10), 0.013, 0.005, LEATHER2)
    sho, hip = V(0.115, neck - 0.045, 0), V(-0.155, waist - 0.01, 0)
    lea.round((sho + hip) / 2, np.cross(hip - sho, (0, 0, 1)), 0.021, 0.006, LEATHER2, n=72)
    sh.append(lea)
    gear = Worn(m, 'gear', 0.0030, 1700, follow=20, edge=0.001)
    q, n = beside(line, out, (0, 0, 1))
    q = q + n * 0.010
    gear.add(Prim(lambda p, o=torus(q, 0.024, 0.0042, axis=(0, 0, 1)): o(p), q, 0.04), STEEL, 'spine', 0)
    gear.add(box(q + V(0.004, 0, 0.004), (0.024, 0.003, 0.003), 0.002), STEEL, 'spine', 0.001)
    for way, w, h in (((-1, 0, 0.35), 0.036, 0.044), ((1, 0, -0.55), 0.042, 0.050)):
        q, n = beside(line, out, way)
        q = q + n * 0.025 - V(0, h + 0.006, 0)
        R = rot(0, np.degrees(np.arctan2(n[0], n[2])), 0)
        gear.add(box(q, (w, h, 0.021), 0.012, R), LEATHER, 'hips', 0.0)
        gear.add(box(q + R @ V(0, h * 0.50, 0.003), (w * 1.05, h * 0.55, 0.0225), 0.009, R), LEATHER2, 'hips', 0.0015)
        gear.add(ball(q + R @ V(0, h * 0.10, 0.026), 0.0055), STEEL, 'hips', 0.001)
    gear.within((-0.36, waist - 0.26, -0.36), (0.36, waist + 0.10, 0.36))
    sh.append(gear)

    # One steel shoulder, three plates, each over the next, on the sword side.
    pl = Worn(m, 'pauldron', 0.0034, 2000, follow=0, edge=0.0015)
    a0, e0 = A['arm_R'], A['fore_R']
    ax = (e0 - a0) / np.linalg.norm(e0 - a0)
    form = m.plain(14)
    for i, (t0, t1, off) in enumerate(((0.40, 0.66, 0.030), (0.18, 0.46, 0.037), (-0.32, 0.26, 0.045))):
        ln = np.linalg.norm(e0 - a0)

        def plate(p, t0=t0 * ln, t1=t1 * ln, off=off):
            s_ = (p - a0) @ ax
            d = form(p) - off + 0.022 * np.clip((s_ - t0) / (t1 - t0), 0, 1) * -0.35
            low = -(p[:, 1] - a0[1] + 0.065) * 0.8 + 0.5 * np.minimum(0, 0.10 - np.abs(p[:, 2] - a0[2]))
            in_ = np.maximum(p[:, 0] + 0.105, np.abs(p[:, 2] - a0[2]) - 0.125)
            return np.maximum.reduce([np.abs(d) - 0.0042, t0 - s_, s_ - t1, low, in_])
        pl.add(Prim(plate, a0, 0.30), STEEL, 'arm_R' if i < 2 else {'clav_R': 0.55, 'arm_R': 0.45}, 0.0)
        rim_ = lambda p, t1=t1 * ln, pf=plate: np.maximum(pf(p) - 0.0022, np.abs((p - a0) @ ax - t1 + 0.004) - 0.004)  # noqa: E731
        pl.add(Prim(rim_, a0, 0.30), IRON, 'arm_R' if i < 2 else {'clav_R': 0.55, 'arm_R': 0.45}, 0.001)
    pl.within(np.minimum(a0, e0) - 0.20, np.maximum(a0, e0) + 0.20)
    sh.append(pl)
    sh.append(boots(m, BOOT, SOLE, BOOT2, top=1.22, strap=LEATHER2, metal=STEEL))
    br = Worn(m, 'bracers', 0.0034, 2000, follow=6, edge=0.001)
    for sd in ('_L', '_R'):
        el, wr = A['fore' + sd], A['hand' + sd]
        ax2 = (wr - el) / np.linalg.norm(wr - el)
        c0 = el + (wr - el) * 0.66
        br.add(band(lambda p: m.plain(4)(p) - 0.011 - 0.006 * smooth(0.95, 0.45, m.down(p) - 1), c0, ax2, 0.074, 0.006, reach=0.14, sink=0.010), LEATHER, 'fore' + sd, 0)
        for u in (-0.060, 0.0, 0.060):
            br.add(band(lambda p: m.plain(4)(p) - 0.016 - 0.006 * smooth(0.95, 0.45, m.down(p) - 1), c0 + ax2 * u, ax2, 0.008, 0.0045, reach=0.11), STEEL if u else LEATHER2, 'fore' + sd, 0.001)
    lo = np.minimum(A['hand_L'], A['hand_R']) - 0.15
    br.within((lo[0], lo[1], -0.16), (-lo[0], A['fore_L'][1] + 0.15, A['hand_L'][2] + 0.18))
    sh.append(br)
    sh.append(gloves(m, LEATHER2))

    # The cloak, and the fur that keeps the rain out of it.
    cl = cape(m, length=1.06, half=98, flare=0.16, wear=[coat], key='ward')

    class Cape(Cloth):
        """Held by the shoulders, then by a chain down the middle of the back."""

        def attributes(self, p, bones):
            c_, W = super().attributes(p, bones)
            t = np.clip((back[0][1] + 0.02 - p[:, 1]) / (back[-1][1] - back[-2][1]) * -1, -1, 3)
            K = np.zeros_like(W)
            i = np.clip(np.floor(t).astype(int), 0, 3)
            f = np.clip(t - i, 0, 1)
            for n_ in range(4):
                K[:, bones.index(f'cape{n_}')] = (i == n_) * (1 - f) + (i + 1 == n_) * f + ((i == 3) & (n_ == 3)) * f
            own = smooth(-0.35, 0.25, t)[:, None]
            S = np.zeros_like(W)
            S[:, bones.index('chest')] = 1
            W = 0.5 * W + 0.5 * S
            return c_, W * (1 - own) + K / np.maximum(K.sum(1, keepdims=True), 1e-9) * own
    cp = Cape(m, 'cape', cl, CLOTH, relief=stitches, tris=3600, thick=0.008, follow=40, deep=9.0, bone='skin')
    cp.paint(shift(ell((0, neck - 1.06, -0.2), (0.7, 0.16, 0.5)), lambda p: 0.05 * noise(p, 0.05, 5)), '#8A7F72' if not DYE else '#4A4438', 0.10, 0.45)
    sh.append(cp)
    ruff = Worn(m, 'ruff', 0.0065, 700, follow=60)

    def roll(p):
        a = np.arctan2(p[:, 0], p[:, 2] - A['neck'][2] + 0.01)
        w = 0.5 - 0.5 * np.cos(a)                               # thick behind, thin where it meets in front
        ring_ = np.hypot(p[:, 0] / 1.30, p[:, 2] - A['neck'][2] + 0.012) - (0.098 + 0.012 * w)
        y = p[:, 1] - (neck + 0.000 + 0.018 * w - 0.35 * np.maximum(0, np.abs(p[:, 0]) - 0.09) - 0.030 * (1 - w))
        return np.hypot(ring_ / 1.35, y) - (0.022 + 0.016 * w)
    ruff.add(Prim(roll, (0, neck, 0), 0.24), PELT, {'chest': 0.8, 'neck': 0.2}, 0)
    ruff.within((-0.24, neck - 0.14, -0.22), (0.24, neck + 0.10, 0.20))
    sh.append(ruff)

    def comb(p, w):
        a = np.arctan2(p[:, 0], p[:, 2] - A['neck'][2])
        return np.stack([np.sin(a) * 0.8, -0.75 + 0 * a, np.cos(a) * 0.8], 1)
    sh.append(Fur('pelt', ruff, 620, lambda p, w: np.full(len(p), 0.052), comb, width=0.36, lift=38, droop=34, seed=2, tip=lambda c_: np.clip(c_ * 1.9, 0, 0.9)))

    # --- Hair: thick, short, every way at once ------------------------------------------------------------------------
    mid = k['mid']

    def scalp(p):
        y, z, x = p[:, 1] - mid[1], p[:, 2], np.abs(p[:, 0])
        front = (y > 0.070 - 1.1 * np.maximum(0, x - 0.046)) & (z > 0.0)
        side = (x > 0.052) & (z > -0.004) & (y > -0.012) & (z < 0.040) & (y > 0.02 - 0.9 * (0.04 - z) * (z < 0.03))
        ear = (x > 0.056) & (y < 0.012) & (z > -0.020) & (z < 0.03)
        behind = (z <= 0.0) & (y > -0.078 - 0.25 * np.maximum(0, z + 0.05))
        return ((front | behind | side) & ~ear & (m.down(p) < 0)).astype(float)
    crown = V(0.012, top, -0.045)

    def flow(p, t, root):
        d = root - crown
        d[:, 1] *= 0.35
        d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
        swirl = np.stack([-d[:, 2], 0 * d[:, 0], d[:, 0]], 1)
        mess = np.stack([noise(root, 0.030, 70 + i) for i in range(3)], 1)
        up = np.stack([0 * t, 0.65 * smooth(-0.02, 0.09, root[:, 2]) * (1 - t) + 0.12 - 0.75 * t, 0 * t], 1)
        return d + 0.45 * swirl + 0.85 * mess + up
    cap = Skin(m, 'scalp', lambda p: scalp(p) > 0, HAIR, relief=lambda p: 0.0015 + 0 * p[:, 0], tris=700, ao=0.35)
    sh.append(cap)
    long = lambda p: 0.040 + 0.055 * smooth(mid[1] + 0.02, mid[1] + 0.09, p[:, 1]) + 0.020 * smooth(0.02, 0.07, p[:, 2])  # noqa: E731
    sh.append(Hair('hair', m, scalp, 760, long, flow, (HAIR, HAIR2, HAIR3), width=0.016, steps=4, lift=0.55, stiff=0.6, weight=0.35, off=0.0045, layers=3, wave=0.0015, seed=2))
    sh.append(brows(m, HAIR, 1.25, arch=0.002))
    return Character('hero-warden', r, sh, [], scale=1.0, lift=0.0)


FAR_KEEPS = ()
FINE = {'*': 0.6, 'cape': 0.5, 'coat': 0.5, 'head': 0.8}
MATTER = {SKIN: 'skin', BLUSH: 'skin', LIP: 'skin', SHADE: 'skin', '#C9BFB4': 'wet', '#1E1A18': 'wet', '#6B4A2A': 'wet', '#0A0808': 'wet', '#FFFFFF': 'wet', HAIR: 'hair', HAIR2: 'hair', HAIR3: 'hair', COAT: 'cloth', COAT2: 'cloth',
          TROUSER: 'cloth', CLOTH: 'wool', '#8A7F72': 'wool', '#4A4438': 'wool', BOOT: 'leather', BOOT2: 'leather', SOLE: 'leather', LEATHER: 'leather', LEATHER2: 'leather', STEEL: 'metal', IRON: 'metal', PELT: 'hair', '#E4DCCB': 'smooth', '*': 'wet'}
