"""The iron suit: a knight's plate, grey and honest, ridged so that a blade slides off it. An open helm with a nasal, a breastplate with a keel,
three hoops and two tassets, sabatons, and a heater shield with a boss."""
from _armour import *  # noqa: F403

IRON, DARK, EDGE, LEATHER, BRASS, LINING, FIELD, HIDE = '#9FA6AC', '#5E6266', '#C4CACD', '#5A3E2C', '#B08A4E', '#3A2E28', '#7A2F2A', '#85644A'


def make():
    S = Suit()
    m, A, sh = S.m, S.A, S.sh
    neck, waist = A['neck'][1], A['spine'][1]

    # --- The cuirass -------------------------------------------------------------------------------------------------
    c = S.shell('cuirass', 0.0036, 3800, follow=60)
    hole, arms = neckhole(neck, 0.104), armhole(A)

    def off(p):
        front = smooth(0.02, 0.08, p[:, 2])
        keel = 0.016 * np.exp(-np.abs(p[:, 0]) / 0.022) * front * smooth(neck - 0.02, neck - 0.12, p[:, 1])
        belly = 0.010 * gauss(p[:, 1] - 1.20, 0.07) * front
        flute = 0.0022 * front * np.cos(np.clip(np.abs(p[:, 0]) / (0.030 + 0.10 * np.maximum(0, p[:, 1] - 1.14)), 0, 3.5) * 2 * np.pi) * smooth(1.40, 1.30, p[:, 1])
        return 0.027 + 0.006 * smooth(-0.04, 0.03, p[:, 2]) + keel + belly + flute  # thin behind: a cloak lies on it

    def trunk(p):
        return np.maximum.reduce([hole(p), arms(p), np.abs(p[:, 0]) - 0.225, waist + 0.020 - p[:, 1] - 0.02 * gauss(p[:, 0], 0.05) * (p[:, 2] > 0), p[:, 1] - neck - 0.03 + 0.07 * smooth(0.0, 0.06, p[:, 2])])
    c.add(plate(S.trunk, off, 0.0040, trunk, (0, 1.25, 0), 0.42), IRON, 'skin', 0)
    c.paint(border(trunk, 0.0095, (0, 1.25, 0), 0.42), EDGE, 0.0015)
    # The two halves meet at the sides, and straps hold them.
    c.cut(Prim(lambda p: np.maximum(np.abs(p[:, 2] - 0.012) - 0.0016, 0.10 - np.abs(p[:, 0])), (0, 1.2, 0), 0.4), 0.002, DARK)
    for y in (1.13, 1.20):
        for sg in (1, -1):
            q = onto(S.trunk, 0.042, (sg * 0.24, y, 0.012), (sg, 0, 0))
            c.add(box(q, (0.004, 0.010, 0.032), 0.002), LEATHER, 'skin', 0.001)
            c.add(box(q + V(sg * 0.003, 0, 0.010), (0.004, 0.013, 0.008), 0.002), BRASS, 'skin', 0.0008)
    for x, y in ((0.055, neck - 0.075), (0.105, neck - 0.062), (0.040, waist + 0.045), (0.105, waist + 0.040)):
        for sg in (1, -1):
            for way in (1, -1):
                q = onto(S.trunk, 0.0375 if way > 0 else 0.0315, (sg * x, y, way * 0.2), (0, 0, way))
                rivet(c, q, 0.0052, EDGE, 'skin')
    c.within((-0.26, waist - 0.03, -0.22), (0.26, neck + 0.05, 0.24))

    f = S.shell('fauld', 0.0036, 1700, follow=40)
    y = waist + 0.030
    form = hoop(0.166, y)
    skirts(f, form, ((y - 0.045, y, 0.0), (y - 0.083, y - 0.036, -0.004), (y - 0.122, y - 0.074, -0.008)), IRON, EDGE, bones=lambda i: {'spine': 0.5, 'hips': 0.5} if i == 0 else 'hips')
    belt = lambda p: (np.hypot(p[:, 0], (p[:, 2] - 0.010) / 0.74) - 0.170) * 0.86  # noqa: E731
    f.add(Prim(lambda p: np.maximum(np.abs(belt(p) - 0.006) - 0.004, np.abs(p[:, 1] - y + 0.006) - 0.014), (0, y, 0), 0.3), LEATHER, {'spine': 0.6, 'hips': 0.4}, 0.001)
    q = V(0, y - 0.006, 0.010 + 0.74 * 0.184)
    f.add(Prim(lambda p, o=torus(q, 0.020, 0.0042, axis=(0, 0, 1)): o(p), q, 0.04), BRASS, {'spine': 0.6, 'hips': 0.4}, 0.0008)
    f.within((-0.34, y - 0.16, -0.30), (0.34, y + 0.03, 0.32))
    t = S.shell('tassets', 0.0036, 1200)
    for sg in (1, -1):
        tasset(t, form, sg, 36, 0.072, y - 0.112, y - 0.255, 0.004, IRON, EDGE)
        for u in (-12, 12):
            a = np.radians(36 + u)
            rivet(t, onto(form, 0.0115, V(sg * np.sin(a) * 0.4, y - 0.128, 0.01 + np.cos(a) * 0.3), (sg * np.sin(a), 0, np.cos(a) * 0.74)), 0.0052, BRASS, 'hips')
    t.within((-0.34, y - 0.28, -0.05), (0.34, y - 0.09, 0.32))

    g = S.shell('pauldrons', 0.0036, 3400, follow=0)
    shoulder(S, g, 0.036, ((0.44, 0.72, 0.004), (0.20, 0.50, 0.011), (-0.36, 0.27, 0.020)), IRON, EDGE, ridge=0.006)
    lo = np.minimum(A['arm_L'], A['fore_L']) - 0.2
    g.within((-0.46, lo[1], -0.22), (0.46, neck + 0.12, 0.22))

    # --- The helm ----------------------------------------------------------------------------------------------------
    h = S.shell('helm', 0.0036, 2600, follow=0)
    o = V(0, 1.622, 0.000)
    skull = ell(o, (0.101, 0.130, 0.124))
    comb = lambda p: 0.010 * np.exp(-np.abs(p[:, 0]) / 0.014) * smooth(1.60, 1.68, p[:, 1])  # noqa: E731
    dome = lambda p: skull(p) - comb(p)  # noqa: E731

    def open_(p):  # under 0 where there is iron: open at the face, long at the cheeks and the nape
        x, y_, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        front = np.minimum(1.655 - y_, 0.055 + 0.16 * np.maximum(0, y_ - 1.60) - x)
        low = 1.535 - 0.35 * np.clip(z, -0.1, 0.02) - 0.02 * gauss(z - 0.08, 0.04) - y_
        return np.maximum(np.where(z > 0.02, front, -1.0), low)
    centre = (0, 1.62, 0)
    h.add(plate(lambda p: dome(p) - 0.0035 * bead(p[:, 1] - 1.672, 0.012), 0.0, 0.0042, open_, centre, 0.2), IRON, 'head', 0)
    h.paint(border(open_, 0.0095, centre, 0.2), EDGE, 0.0015)
    h.paint(Prim(lambda p: np.abs(p[:, 1] - 1.672) - 0.011, centre, 0.2), DARK, 0.002)
    # The nasal.
    h.add(cone((0, 1.690, 0.124), (0, 1.602, 0.137), 0.012, 0.0085, flat=((0, 0, 1), 0.45)), EDGE, 'head', 0.002)
    for a in np.radians(np.arange(-160, 180, 24)):
        rivet(h, onto(dome, 0.006, V(np.sin(a) * 0.12, 1.672, np.cos(a) * 0.14), (np.sin(a), 0, np.cos(a))), 0.0045, BRASS, 'head')
    h.within((-0.14, 1.46, -0.16), (0.14, 1.79, 0.17))

    # --- The boots ---------------------------------------------------------------------------------------------------
    b = S.shell('greaves', 0.0038, 3600, follow=4)
    ank, knee = A['foot_L'][1], A['shin_L'][1]
    lames = (0.052, 0.082, 0.112, 0.142)

    def thick(p, y, z):
        t = 0.0085 + 0.006 * smooth(0.0, -0.05, z) * smooth(ank + 0.12, ank + 0.26, y) + 0.010 * np.exp(-aside(p) / 0.012) * smooth(0.0, 0.05, z) * smooth(ank + 0.02, ank + 0.10, y)
        fore = z + 0.25 * y                                     # the lames over the foot, each lapping the one before it
        for f in lames:
            t = t + 0.0022 * step(f - fore) * smooth(ank + 0.05, ank + 0.03, y)
        t = t + 0.0040 * bead(y - knee + 0.042, 0.0060) + 0.0040 * bead(y - ank - 0.052, 0.0055)
        return t + 0.0030 * step(0.013 - y)
    aside = lambda p: np.abs(np.abs(p[:, 0]) - np.interp(p[:, 1], [ank, knee], [A['foot_L'][0], A['shin_L'][0]]))  # noqa: E731
    boots_of(S, b, thick, IRON, knee - 0.036, LINING)
    for y_ in (knee - 0.042, ank + 0.052):
        b.paint(Prim(lambda p, y_=y_: np.abs(p[:, 1] - y_) - 0.006, (0, y_, 0), 0.4), EDGE, 0.0015)
    for sg, sd in ((1, '_L'), (-1, '_R')):  # the knee cops
        k = A['shin' + sd] + V(0, 0.010, 0.040)
        cop = ell(k, (0.066, 0.070, 0.056), rot(8))
        b.add(Prim(lambda p, cop=cop, k=k: np.maximum(np.abs(cop(p) - 0.006 * np.exp(-np.abs(p[:, 0] - k[0]) / 0.010)) - 0.0042, k[2] - 0.022 - p[:, 2]), k, 0.10), IRON, {'shin' + sd: 0.6, 'thigh' + sd: 0.4}, 0)
        b.add(ell(k + V(sg * 0.066, -0.004, -0.014), (0.010, 0.034, 0.038), rot(0, sg * 12, 0)), EDGE, {'shin' + sd: 0.6, 'thigh' + sd: 0.4}, 0.003)

    # --- The shield: a heater, its field painted in what is left of a red --------------------------------------------------
    s = S.shell('shield', 0.0046, 1500, follow=0, edge=0.0018)
    u = np.linspace(0, 1, 11)[1:]
    side = [(0.205 * np.cos(v * np.pi / 2) ** 0.72, 0.06 - 0.36 * v ** 1.05) for v in u]
    line = [(-0.205, 0.215), (-0.10, 0.235), (0, 0.245), (0.10, 0.235), (0.205, 0.215), (0.207, 0.06), *side, *[(-x, y_) for x, y_ in side[-2::-1]], (-0.207, 0.06)]
    shape, bow = face(line), 0.050
    s.add(board(shape, bow, 0.0065), FIELD, 'shield', 0)
    ringed = lambda p: np.maximum(board(shape, bow, 0.0110)(p), -board(shape, bow, 0.05, grow=-0.024)(p))  # noqa: E731
    s.add(Prim(ringed, SHIELD, 0.4), IRON, 'shield', 0.0008)
    s.add(Prim(lambda p: np.maximum(board(shape, bow, 0.0125, grow=-0.004)(p), np.abs(p[:, 2] - SHIELD[2]) - 0.013), SHIELD, 0.4), IRON, 'shield', 0.0015)
    s.add(Prim(lambda p: np.maximum(board(shape, bow, 0.0120, grow=-0.004)(p), np.abs(p[:, 1] - SHIELD[1] - 0.085) - 0.013), SHIELD, 0.4), IRON, 'shield', 0.0015)
    o = on_board((0, 0.085), bow, out=0.006)
    s.add(ell(o, (0.040, 0.056, 0.056)), EDGE, 'shield', 0.003)
    s.add(cone(o + V(0.030, 0, 0), o + V(0.066, 0, 0), 0.014, 0.003), EDGE, 'shield', 0.004)
    for x, y_ in ((-0.190, 0.200), (0.190, 0.200), (0, 0.228), (-0.193, 0.085), (0.193, 0.085), (0.172, -0.06), (-0.172, -0.06), (0.110, -0.185), (-0.110, -0.185), (0, -0.265), (0, -0.09)):
        rivet(s, on_board((x, y_), bow, out=0.012), 0.0068, BRASS, 'shield')
    lining(s, shape, bow, HIDE)
    straps(S, s, LEATHER, bow)
    s.within(SHIELD - V(0.16, 0.34, 0.25), SHIELD + V(0.09, 0.28, 0.25))
    return Character('armour-iron', S.rig, sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.7}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 1800
MATTER = {IRON: 'plate', DARK: 'metal', EDGE: 'plate', BRASS: 'plate', LEATHER: 'leather', LINING: 'leather', HIDE: 'leather', FIELD: 'wood', '*': 'plate'}
