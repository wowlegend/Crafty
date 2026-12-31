"""The Cinderhorn suit, off the burning lords (Ember Husk, Calderox, Pyrehorn): slabs of cooled lava with the fire still going under them. A shut helm
with a bull's horns and a furnace behind its eyes, a breast that is a barred grate, shoulders with horns of their own, and a slab torn from a crater for a shield."""
from _armour import *  # noqa: F403
from matter import cells

ROCK, SCRAPED, HORN, TIP, STRAP, LINING, HIDE = '#3D373B', '#6E6260', '#2C2427', '#A07A62', '#5A3526', '#231B1D', '#6B4636'
FIRE, HOT = '#FF7A00', '#FFB52E'


def crack(p, size=0.080, seed=4):
    """How far from the nearest seam between two slabs, about in metres."""
    q = p + 0.010 * np.stack([noise(p, 0.05, s) for s in (31, 32, 33)], 1)
    return cells(q, size, seed)[1] * size * 0.5


def slabs(p, size=0.080, seed=4, high=0.0050):
    """Slabs standing out of their seams, each broken along its rim."""
    c = crack(p, size, seed)
    return high * smooth(0.002, 0.012, c) + 0.0018 * noise(p, 0.022, 9) * smooth(0.004, 0.014, c)


def horn(s, pts, radii, bone, n=26, ring=0.017, k=0.004):
    """A horn with the rings of its years, lighter where it comes to a point."""
    P = np.array([V(*q) for q in pts])
    s.add(shift(curve(list(P), radii, n), lambda p: 0.0016 * np.sin(np.linalg.norm(p - P[0], axis=1) / ring * 2 * np.pi) + 0.0008 * noise(p, 0.012, 3)), HORN, bone, k)
    s.paint(ball(P[-1], np.linalg.norm(P[-1] - P[-2]) * 0.95), TIP, 0.030, 0.9)


def make():
    S = Suit()
    A, sh = S.A, S.sh
    neck, waist = A['neck'][1], A['spine'][1]

    # --- The cuirass: slabs over a bed of fire, and a grate in the breast ------------------------------------------------------
    c, bed = S.shell('cuirass', 0.0036, 3700, follow=60), S.shell('bed', 0.0060, 200, follow=60, kind='glow', ao=0)
    hole, arms, mid = neckhole(neck, 0.104), armhole(A), (0, 1.25, 0)

    def grate(p):
        """Under 0 in the furnace's door: a heart come to a point below."""
        x, y = np.abs(p[:, 0]), p[:, 1] - (neck - 0.165)
        return np.where(p[:, 2] > 0.02, np.maximum(np.hypot(x * 0.92, np.maximum(y, 0) * 1.35) - 0.050, x - 0.054 - 0.56 * np.minimum(y, 0)), 1.0)

    def off(p):
        front = smooth(-0.04, 0.03, p[:, 2])
        return 0.027 + 0.008 * front + 0.010 * front * smooth(0.030, 0.0, np.abs(grate(p) - 0.010))

    def trunk(p):
        return np.maximum.reduce([hole(p), arms(p), np.abs(p[:, 0]) - 0.225, waist + 0.020 - p[:, 1] - 0.03 * gauss(p[:, 0], 0.05) * (p[:, 2] > 0), p[:, 1] - neck - 0.03 + 0.07 * smooth(0.0, 0.06, p[:, 2])])
    c.add(plate(S.trunk, off, 0.0046, trunk, mid, 0.42, relief=slabs), ROCK, 'skin', 0)
    c.paint(Prim(lambda p: 0.0034 - slabs(p), mid, 0.42), SCRAPED, 0.003, 0.55)

    def split(p):
        wide = 0.0034 * smooth(waist + 0.02, neck - 0.10, p[:, 1]) * smooth(0.19, 0.10, np.abs(p[:, 0]))
        return np.maximum(crack(p) - np.where(wide > 0.0022, wide, -0.003), 0.016 + trunk(p))  # finer than the clay's own grain it comes out as a row of pinholes
    c.cut(Prim(split, mid, 0.42), 0.002, LINING)
    c.cut(Prim(grate, (0, neck - 0.16, 0.12), 0.16), 0.004, LINING)
    c.paint(border(trunk, 0.0085, mid, 0.42), SCRAPED, 0.0020, 0.8)
    for x, lean in ((0, 0), (0.030, 0.006), (-0.030, -0.006)):       # the bars, like teeth that meet
        for way, y0, y1 in ((1, neck - 0.108, neck - 0.168), (-1, neck - 0.250 + abs(x) * 1.5, neck - 0.174)):
            a, b = [onto(S.trunk, 0.040, (x + (lean if y == y1 else 0), y, 0.24), (0, 0, 1)) for y in (y0, y1)]
            c.add(cone(a, b, 0.0115, 0.0030), HORN, 'skin', 0.002)
    c.within((-0.28, waist - 0.03, -0.24), (0.28, neck + 0.05, 0.27))
    bed.add(plate(S.trunk, lambda p: 0.0195 + 0.005 * smooth(-0.04, 0.03, p[:, 2]), 0.0028, lambda p: trunk(p) + 0.022, mid, 0.42, edge=0), FIRE, 'skin', 0)
    bed.paint(Prim(lambda p: np.minimum(grate(p) + 0.012, crack(p) - 0.0010), mid, 0.42), HOT, 0.010, 0.8)
    bed.within((-0.26, waist, -0.22), (0.26, neck + 0.03, 0.25))

    f = S.shell('fauld', 0.0036, 3000, follow=40)
    y = waist + 0.030
    form = hoop(0.170, y)
    belt = lambda p: (np.hypot(p[:, 0], (p[:, 2] - 0.010) / 0.74) - 0.172) * 0.86  # noqa: E731
    skirts(f, form, ((y - 0.060, y, 0.0), (y - 0.110, y - 0.048, -0.004)), ROCK, SCRAPED, bones=lambda i: {'spine': 0.5, 'hips': 0.5} if i == 0 else 'hips')
    f.add(Prim(lambda p: np.maximum(np.abs(belt(p) - 0.007) - 0.0045, np.abs(p[:, 1] - y + 0.008) - 0.016), (0, y, 0), 0.3), STRAP, {'spine': 0.6, 'hips': 0.4}, 0.001)
    for sg in (1, -1):                                               # two horns make its clasp
        a = onto(belt, 0.014, V(sg * 0.010, y - 0.008, 0.3), (0, 0, 1))
        horn(f, [a, a + V(sg * 0.030, 0.002, 0.008), a + V(sg * 0.052, 0.022, -0.004)], [0.0115, 0.0085, 0.002], {'spine': 0.6, 'hips': 0.4}, 10, 0.008, 0.002)
        for middle, lo in ((38, y - 0.265), (94, y - 0.215)):
            tasset(f, form, sg, middle, 0.066, y - 0.095, lo, 0.004, ROCK, SCRAPED, ridge=0.010, point=0.055, relief=lambda p: slabs(p, 0.070, 11, 0.0050))
    f.within((-0.37, y - 0.29, -0.30), (0.37, y + 0.04, 0.33))

    g, coal = S.shell('pauldrons', 0.0036, 4300, follow=0), S.shell('coal', 0.0060, 100, follow=0, kind='glow', ao=0)
    shoulder(S, g, 0.036, ((0.42, 0.72, 0.003), (0.18, 0.49, 0.011)), ROCK, SCRAPED, ridge=0.006)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        a0, e0 = A['arm' + sd], A['fore' + sd]
        ln = np.linalg.norm(e0 - a0)
        ax, cap = (e0 - a0) / ln, {'clav' + sd: 0.55, 'arm' + sd: 0.45}
        lame(g, S.arm, a0, ax, sg, -0.38 * ln, 0.27 * ln, 0.062, 0.0050, 0.004, 0.065, 0.132, 0.0050, ROCK, SCRAPED, cap, relief=lambda p: slabs(p, 0.062, 7, 0.0055))
        g.cut(Prim(lambda p, a0=a0: np.maximum(crack(p, 0.062, 7) - 0.0029, a0[1] - 0.02 - p[:, 1]), a0 + V(sg * 0.02, 0.06, 0), 0.16), 0.002, LINING)
        lame(coal, S.arm, a0, ax, sg, -0.30 * ln, 0.20 * ln, 0.0530, 0.0028, 0.004, 0.035, 0.105, 0, FIRE, None, cap)
        for x, z, l, w, out in ((0.050, -0.012, 0.150, 0.0230, 0.95), (0.012, 0.040, 0.085, 0.0165, 0.55), (0.020, -0.066, 0.095, 0.0170, 0.60)):
            q = onto(S.arm, 0.052, a0 + V(sg * x, 0.16, z), (sg * out, 1, z * 4))
            horn(g, [q, q + V(sg * out * 0.42, 0.42, z * 2) * l, q + V(sg * out * 0.62, 0.95, z * 2.2 + 0.05) * l], [w, w * 0.70, 0.002], cap, 16, 0.013)
    lo = A['fore_L'][1] - 0.02
    g.within((-0.50, lo, -0.23), (0.50, neck + 0.27, 0.23))

    # --- The helm: shut, and somebody is burning in there ------------------------------------------------------------------------
    h, eyes = S.shell('helm', 0.0034, 5200, follow=0), S.shell('eyes', 0.0044, 80, follow=0, kind='glow', ao=0)
    skull, centre = ell((0, 1.622, 0.002), (0.103, 0.130, 0.128)), (0, 1.62, 0)

    def dome(p):
        x, y_, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        beak = 0.030 * smooth(0.05, 0.12, z) * np.exp(-x / 0.045) * smooth(1.70, 1.60, y_)
        brow = 0.016 * smooth(0.04, 0.09, z) * bead(y_ - 1.668 - 0.30 * x + 0.004, 0.018)
        comb = 0.014 * np.exp(-x / 0.013) * smooth(1.66, 1.70, y_)
        return skull(p) - beak - brow - comb - 0.6 * slabs(p, 0.060, 23, 0.0065) * (1 - smooth(0.05, 0.09, z) * smooth(1.69, 1.66, y_))

    def open_(p):
        z = p[:, 2]
        return 1.515 - 0.30 * np.clip(z, -0.1, 0.02) + 0.10 * np.maximum(0, z - 0.03) - 0.4 * np.maximum(0, 0.03 - np.abs(p[:, 0])) * (z > 0) - p[:, 1]
    h.add(plate(dome, 0.0, 0.0044, open_, centre, 0.21, edge=0.0050, roll=0.0028), ROCK, 'head', 0)
    h.paint(Prim(lambda p: np.maximum(np.abs(p[:, 1] - 1.668 - 0.30 * np.abs(p[:, 0]) + 0.004) - 0.013, 0.05 - p[:, 2]), centre, 0.2), SCRAPED, 0.004, 0.8)
    h.paint(Prim(lambda p: np.maximum(np.abs(p[:, 0]) - 0.007, 1.68 - p[:, 1]), centre, 0.2), SCRAPED, 0.004, 0.8)
    for sg in (1, -1):
        h.cut(ell((sg * 0.040, 1.640, 0.130), (0.0275, 0.0095, 0.050), rot(0, 0, sg * 16)), 0.002, LINING)
        for k, x in enumerate((0.014, 0.034, 0.052)):               # what it breathes through
            h.cut(box((sg * x, 1.577 + 0.002 * k, 0.13), (0.0036, 0.024 - 0.004 * k, 0.06), 0.003, rot(0, 0, sg * -6)), 0.0015, LINING)
        horn(h, [(sg * 0.082, 1.690, 0.000), (sg * 0.150, 1.700, -0.034), (sg * 0.222, 1.738, -0.022), (sg * 0.252, 1.818, 0.034), (sg * 0.224, 1.892, 0.092)], [0.0345, 0.0315, 0.0265, 0.0175, 0.0025], 'head', 34, 0.021)
        h.add(Prim(lambda p, o=torus((sg * 0.098, 1.690, -0.006), 0.034, 0.0075, axis=(sg * 1, 0.12, -0.40)): o(p), (sg * 0.098, 1.690, -0.006), 0.05), SCRAPED, 'head', 0.003)
        horn(h, [(sg * 0.078, 1.545, 0.062), (sg * 0.094, 1.520, 0.098), (sg * 0.080, 1.512, 0.140)], [0.0135, 0.0100, 0.0020], 'head', 12, 0.010)
    h.within((-0.30, 1.46, -0.17), (0.30, 1.93, 0.20))
    eyes.add(Prim(lambda p: np.maximum.reduce([np.abs(dome(p) + 0.0075) - 0.0026, 0.055 - p[:, 2], np.abs(p[:, 0]) - 0.072, np.abs(p[:, 1] - 1.605) - 0.058]), centre, 0.2), FIRE, 'head', 0)
    for sg in (1, -1):
        eyes.paint(ell((sg * 0.038, 1.640, 0.125), (0.026, 0.012, 0.05)), HOT, 0.004)
    eyes.within((-0.09, 1.53, 0.03), (0.09, 1.68, 0.19))

    # --- The boots ---------------------------------------------------------------------------------------------------
    b, sole = S.shell('greaves', 0.0038, 3100, follow=4, boot=True), S.shell('soles', 0.0060, 90, follow=4, boot=True, kind='glow', ao=0)
    ank, knee = A['foot_L'][1], A['shin_L'][1]
    aside = lambda p: np.abs(np.abs(p[:, 0]) - np.interp(p[:, 1], [ank, knee], [A['foot_L'][0], A['shin_L'][0]]))  # noqa: E731

    def thick(p, y_, z):
        t = 0.0095 + 0.006 * smooth(0.0, -0.05, z) * smooth(ank + 0.12, ank + 0.26, y_) + 0.010 * np.exp(-aside(p) / 0.014) * smooth(0.0, 0.05, z) * smooth(ank + 0.02, ank + 0.10, y_)
        t = t + slabs(p, 0.066, 17, 0.0065) * smooth(ank - 0.02, ank + 0.04, y_)
        for f_ in (0.062, 0.104):
            t = t + 0.0040 * step(f_ - z - 0.25 * y_) * smooth(ank + 0.05, ank + 0.03, y_)
        return t + 0.0045 * bead(y_ - knee + 0.042, 0.0080) + 0.0045 * step(0.016 - y_)
    boots_of(S, b, thick, ROCK, knee - 0.034, LINING)
    b.cut(Prim(lambda p: np.maximum.reduce([crack(p, 0.066, 17) - 0.0026, ank + 0.055 - p[:, 1], p[:, 1] - knee + 0.062, 0.012 - p[:, 2]]), (0, 0.3, 0.05), 0.45), 0.0015, LINING)
    b.paint(Prim(lambda p: np.abs(p[:, 1] - knee + 0.042) - 0.008, (0, knee, 0), 0.4), SCRAPED, 0.002)
    boots_of(S, sole, lambda p, y_, z: 0.0035 + 0.010 * np.exp(-aside(p) / 0.014) * smooth(0.0, 0.05, z) * smooth(ank + 0.02, ank + 0.10, y_), FIRE, knee - 0.060, FIRE)
    sole.keep(plane((0, ank + 0.050, 0), (0, -1, 0)), 0.002)
    sole.keep(plane((0, 0, 0.006), (0, 0, -1)), 0.002)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        k, hold = A['shin' + sd] + V(0, 0.010, 0.040), {'shin' + sd: 0.6, 'thigh' + sd: 0.4}
        cop = ell(k, (0.067, 0.074, 0.058), rot(8))
        b.add(Prim(lambda p, cop=cop, k=k: np.maximum(np.abs(cop(p) - slabs(p, 0.050, 29, 0.0050)) - 0.0046, k[2] - 0.022 - p[:, 2]), k, 0.11), ROCK, hold, 0)
        horn(b, [k + V(0, 0.010, 0.050), k + V(sg * 0.004, 0.034, 0.082), k + V(sg * 0.008, 0.078, 0.092)], [0.0190, 0.0125, 0.0020], hold, 12, 0.011)
        t = V(A['foot' + sd][0] + sg * 0.012, 0.030, 0.150)
        for x in (-0.026, 0.026):                                    # a cloven toe
            horn(b, [t + V(x, 0.006, 0), t + V(x * 1.1, 0.006, 0.040), t + V(x * 0.8, -0.014, 0.068)], [0.0225, 0.0175, 0.0040], 'skin', 10, 0.012, 0.006)
    b.within((-0.36, -0.02, -0.16), (0.36, knee + 0.13, 0.30))
    sole.within((-0.36, -0.02, -0.16), (0.36, knee + 0.02, 0.27))

    # --- The shield: a slab of the crater's floor --------------------------------------------------------------------------------
    s, vein = S.shell('shield', 0.0040, 3800, follow=0, edge=0.0018), S.shell('vein', 0.0060, 170, follow=0, kind='glow', ao=0)
    shape = face([(0.020, 0.300), (0.130, 0.262), (0.205, 0.180), (0.232, 0.040), (0.200, -0.110), (0.118, -0.235), (0.010, -0.325), (-0.105, -0.250), (-0.208, -0.095), (-0.226, 0.055), (-0.196, 0.190), (-0.110, 0.250)])
    bow, eye = 0.052, V(0, 0.030)
    u = lambda p: np.stack([-(p[:, 2] - SHIELD[2]), p[:, 1] - SHIELD[1]], 1)  # noqa: E731
    slab = board(shape, bow, 0.0090)
    s.add(Prim(lambda p: slab(p) - slabs(p, 0.105, 41, 0.0035) * (p[:, 0] > SHIELD[0] - 0.05), SHIELD, 0.62), ROCK, 'shield', 0)
    from_eye = lambda p: np.linalg.norm(u(p) - eye, axis=1)  # noqa: E731

    def split(p):
        wide = 0.0062 * smooth(0.27, 0.05, from_eye(p))
        return np.maximum(np.minimum(crack(p, 0.105, 41) - np.where(wide > 0.0024, wide, -0.003), from_eye(p) - 0.034), 0.024 + shape(u(p)))
    s.cut(Prim(lambda p: np.maximum(split(p), -(p[:, 0] - SHIELD[0] + bow * (u(p)[:, 0] / 0.25) ** 2) + 0.003), SHIELD, 0.4), 0.002, LINING)
    s.add(Prim(lambda p, o=torus(on_board(eye, bow, out=0.016), 0.040, 0.0095, axis=(1, 0, 0)): o(p), on_board(eye, bow, out=0.016), 0.06), SCRAPED, 'shield', 0.004)
    s.paint(Prim(lambda p: -shape(u(p)) - 0.014, SHIELD, 0.45), SCRAPED, 0.006, 0.8)
    for x, y_, dx, dy, l in ((0.165, 0.225, 0.6, 0.8, 0.110), (-0.155, 0.222, -0.6, 0.8, 0.110), (0.212, -0.070, 0.95, -0.2, 0.075), (-0.214, -0.060, -0.95, -0.2, 0.075), (0.005, -0.290, 0, -1, 0.090)):
        q = on_board((x, y_), bow, out=0.004)
        horn(s, [q, q + V(0.026, dy * 0.45 * l, -dx * 0.45 * l), q + V(0.060, dy * l, -dx * l)], [0.0200, 0.0150, 0.0022], 'shield', 14, 0.013)
    lining(s, shape, bow, HIDE)
    straps(S, s, STRAP, bow)
    s.within(SHIELD - V(0.16, 0.42, 0.33), SHIELD + V(0.12, 0.37, 0.33))
    vein.add(board(shape, bow, 0.0040, grow=-0.030), FIRE, 'shield', 0)
    vein.paint(Prim(lambda p: from_eye(p) - 0.060, SHIELD, 0.4), HOT, 0.050)
    vein.add(ell(on_board(eye, bow, out=0.006), (0.012, 0.034, 0.034)), HOT, 'shield', 0.004)
    vein.within(SHIELD - V(0.10, 0.35, 0.26), SHIELD + V(0.05, 0.33, 0.26))
    return Character('armour-cinder', S.rig, sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.7}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 1650
MATTER = {ROCK: 'stone', SCRAPED: 'stone', HORN: 'bone', TIP: 'bone', STRAP: 'leather', LINING: 'leather', HIDE: 'leather', FIRE: 'smooth', HOT: 'smooth', '*': 'stone'}
