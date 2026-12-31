"""The diamond suit, the last a forge makes: night-blue steel set with cut stones as large as plates. A winged helm, a breastplate that is one great
gem in a silver frame, shoulders with crystals standing on them, and a tall shield round a star."""
from _armour import *  # noqa: F403
from form_golem import crystal

STEEL, NIGHT, SILVER, GEM, GEM2, PALE, LINING, HIDE, STRAP = '#46587C', '#2A3550', '#D9E3EC', '#7CC4EE', '#4E9BD8', '#CDEBFA', '#262B3A', '#7484AE', '#94735A'


def make():
    S = Suit()
    A, sh = S.A, S.sh
    neck, waist = A['neck'][1], A['spine'][1]

    c = S.shell('cuirass', 0.0036, 4400, follow=60)
    hole, arms = neckhole(neck, 0.104), armhole(A)

    def heart(p):
        """Under 0 on the great stone of the breast, which comes to a point below: a kite."""
        x, y = np.abs(p[:, 0]), p[:, 1]
        return np.where(p[:, 2] > 0.02, np.maximum(x * 0.80 + (y - neck + 0.075) * 0.6, x * 0.86 - (y - waist - 0.055) * 0.5), 1.0)

    def off(p):
        front = smooth(-0.04, 0.03, p[:, 2])
        keel = 0.022 * np.exp(-np.abs(p[:, 0]) / 0.045) * front * smooth(neck, neck - 0.10, p[:, 1])
        return 0.027 + 0.006 * front + keel

    def relief(p):
        front, h = smooth(-0.04, 0.03, p[:, 2]), heart(p)
        stone = step(-h, 0.001) * (0.004 + facets(p, 0.062, 0.34, 3))
        frame = 0.0050 * bead(h - 0.0045, 0.0055)
        side = 0.0040 * bead(((np.abs(p[:, 0]) * 0.8 + p[:, 1]) / 0.052) % 1 - 0.5, 0.10) * step(h - 0.016, 0.003) * front
        return stone + frame + side

    def trunk(p):
        return np.maximum.reduce([hole(p), arms(p), np.abs(p[:, 0]) - 0.225, waist + 0.020 - p[:, 1] - 0.03 * np.maximum(0, 1 - np.abs(p[:, 0]) / 0.07) * (p[:, 2] > 0), p[:, 1] - neck - 0.03 + 0.07 * smooth(0.0, 0.06, p[:, 2])])
    c.add(plate(S.trunk, off, 0.0040, trunk, (0, 1.25, 0), 0.42, relief=relief), STEEL, 'skin', 0)
    c.paint(Prim(heart, (0, 1.25, 0), 0.4), GEM, 0.001)
    c.paint(Prim(lambda p: np.maximum(heart(p), 0.002 - facets(p, 0.062, 0.34, 3)), (0, 1.25, 0), 0.4), PALE, 0.004, 0.7)
    c.paint(Prim(lambda p: np.abs(heart(p) - 0.0045) - 0.0050, (0, 1.25, 0), 0.4), SILVER, 0.0012)
    c.paint(border(trunk, 0.0095, (0, 1.25, 0), 0.42), SILVER, 0.0015)
    c.within((-0.27, waist - 0.05, -0.22), (0.27, neck + 0.05, 0.26))

    f = S.shell('fauld', 0.0036, 1500, follow=40)
    y = waist + 0.026
    form = hoop(0.172, y)
    skirts(f, form, ((y - 0.050, y, 0.0), (y - 0.095, y - 0.040, -0.004)), STEEL, SILVER, bones=lambda i: {'spine': 0.5, 'hips': 0.5} if i == 0 else 'hips')
    f.within((-0.34, y - 0.16, -0.30), (0.34, y + 0.03, 0.32))
    t = S.shell('tassets', 0.0036, 2200)
    for middle, hi, lo, wide in ((36, y - 0.082, y - 0.275, 0.066), (92, y - 0.082, y - 0.225, 0.058)):
        for sg in (1, -1):
            tasset(t, form, sg, middle, wide, hi, lo, 0.004, GEM, SILVER, ridge=0.012, point=0.060, relief=lambda p: 0.002 + facets(p, 0.070, 0.26, 9))
    t.within((-0.38, y - 0.30, -0.24), (0.38, y - 0.06, 0.34))

    g = S.shell('pauldrons', 0.0036, 4600, follow=0)
    shoulder(S, g, 0.038, ((0.44, 0.74, 0.002), (0.18, 0.50, 0.010)), STEEL, SILVER, ridge=0.008)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        a0, e0 = A['arm' + sd], A['fore' + sd]
        ln = np.linalg.norm(e0 - a0)
        lame(g, S.arm, a0, (e0 - a0) / ln, sg, -0.36 * ln, 0.27 * ln, 0.060, 0.0045, 0.008, 0.065, 0.128, 0.0050, GEM, SILVER, {'clav' + sd: 0.55, 'arm' + sd: 0.45}, relief=lambda p: 0.002 + facets(p, 0.072, 0.30, 13))
        for x, z, l, w, lean in ((0.030, -0.030, 0.105, 0.019, 0.55), (0.055, 0.022, 0.075, 0.015, 0.95), (-0.004, 0.012, 0.070, 0.013, 0.20)):
            d = V(sg * lean, 1, z * 5)
            q = onto(S.arm, 0.050, a0 + V(sg * x, 0.14, z), d)
            g.add(crystal(q - d / np.linalg.norm(d) * 0.012, d, l, w, 20 + 90 * x), PALE, {'clav' + sd: 0.55, 'arm' + sd: 0.45}, 0.0015)
    g.within((-0.46, A['fore_L'][1] - 0.02, -0.22), (0.46, neck + 0.24, 0.22))

    # --- The helm: open at the face, a wing at each temple, a stone on the brow ----------------------------------------------
    h = S.shell('helm', 0.0034, 4200, follow=0)
    skull, centre = ell((0, 1.622, 0), (0.101, 0.128, 0.124)), (0, 1.62, 0)
    crest = lambda p: 0.018 * np.exp(-np.abs(p[:, 0]) / 0.010) * smooth(1.645, 1.70, p[:, 1])  # noqa: E731
    dome = lambda p: skull(p) - crest(p)  # noqa: E731

    def open_(p):
        x, y_, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        front = np.minimum(1.660 - 0.35 * np.maximum(0, 0.035 - x) - y_, 0.056 + 0.30 * np.abs(y_ - 1.585) - x)
        low = 1.530 - 0.35 * np.clip(z, -0.1, 0.02) + 0.45 * np.maximum(0, z - 0.03) - y_
        return np.maximum(np.where(z > 0.02, front, -1.0), low)
    h.add(plate(dome, 0.0, 0.0042, open_, centre, 0.2, edge=0.0050, roll=0.0032), STEEL, 'head', 0)
    h.paint(Prim(lambda p: np.maximum(np.abs(p[:, 0]) - 0.009, 1.64 - p[:, 1]), centre, 0.2), SILVER, 0.002)
    h.paint(border(open_, 0.0105, centre, 0.2), SILVER, 0.0015)
    h.add(crystal(V(0, 1.655, 0.112), (0, 1, 0.10), 0.052, 0.014, 30), PALE, 'head', 0.001)
    for sg in (1, -1):
        for k, (l, lift, w) in enumerate(((0.165, 1.10, 0.021), (0.140, 0.72, 0.019), (0.110, 0.38, 0.016))):
            root = V(sg * 0.097, 1.640 - 0.018 * k, 0.018 - 0.012 * k)
            d = V(sg * 0.20, lift, -0.62)
            d = d / np.linalg.norm(d)
            tip = root + d * l + V(sg * 0.010, 0.012, 0)
            h.add(cone(root, root + (tip - root) * 0.55, w, w * 0.80, flat=((1, 0, 0), 0.28)), SILVER, 'head', 0.003)
            h.add(cone(root + (tip - root) * 0.55, tip, w * 0.80, 0.003, flat=((1, 0, 0), 0.28)), GEM, 'head', 0.002)
        h.add(ell((sg * 0.104, 1.632, 0.012), (0.010, 0.026, 0.026)), SILVER, 'head', 0.003)
        h.add(ell((sg * 0.112, 1.632, 0.012), (0.008, 0.013, 0.013)), PALE, 'head', 0.001)
    h.within((-0.18, 1.46, -0.20), (0.18, 1.86, 0.17))

    # --- The boots ---------------------------------------------------------------------------------------------------
    b = S.shell('greaves', 0.0038, 4000, follow=4)
    ank, knee = A['foot_L'][1], A['shin_L'][1]
    aside = lambda p: np.abs(p[:, 0]) - np.interp(p[:, 1], [ank, knee], [A['foot_L'][0], A['shin_L'][0]])  # noqa: E731

    def stone(p):  # a long stone set in each shin
        return np.maximum(np.abs(aside(p)) - 0.030 * np.clip(np.minimum((p[:, 1] - ank - 0.075) / 0.10, (knee - 0.060 - p[:, 1]) / 0.05), 0, 1), 0.012 - p[:, 2])

    def thick(p, y_, z):
        h_ = stone(p)
        t = 0.0085 + 0.006 * smooth(0.0, -0.05, z) * smooth(ank + 0.12, ank + 0.26, y_) + 0.010 * np.exp(-np.abs(aside(p)) / 0.014) * smooth(0.0, 0.05, z) * smooth(ank + 0.02, ank + 0.10, y_)
        t = t + step(-h_, 0.001) * (0.003 + facets(p, 0.056, 0.32, 21)) + 0.0036 * bead(h_ - 0.004, 0.0050) * (z > 0) * (np.abs(y_ - (ank + knee) / 2) < 0.18)
        for f_ in (0.060, 0.100, 0.140):
            t = t + 0.0024 * step(f_ - z - 0.25 * y_) * smooth(ank + 0.05, ank + 0.03, y_)
        return t + 0.0045 * bead(y_ - knee + 0.042, 0.0070) + 0.0045 * bead(y_ - ank - 0.052, 0.0060) + 0.0030 * step(0.013 - y_)
    boots_of(S, b, thick, STEEL, knee - 0.036, LINING)
    b.paint(Prim(stone, (0, 0.3, 0.05), 0.45), GEM, 0.001)
    b.paint(Prim(lambda p: np.maximum(np.maximum(np.abs(stone(p) - 0.004) - 0.0046, 0.005 - p[:, 2]), np.abs(p[:, 1] - (ank + knee) / 2) - 0.18), (0, 0.3, 0.05), 0.45), SILVER, 0.0012)
    for y_, w in ((knee - 0.042, 0.007), (ank + 0.052, 0.006)):
        b.paint(Prim(lambda p, y_=y_, w=w: np.abs(p[:, 1] - y_) - w, (0, y_, 0), 0.4), SILVER, 0.0015)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        k = A['shin' + sd] + V(0, 0.010, 0.040)
        cop = ell(k, (0.066, 0.074, 0.058), rot(8))
        b.add(Prim(lambda p, cop=cop, k=k: np.maximum(np.abs(cop(p) - 0.010 * np.exp(-np.abs(p[:, 0] - k[0]) / 0.012) - 0.003 * bead(k[2] - 0.014 - p[:, 2], 0.006)) - 0.0042, k[2] - 0.022 - p[:, 2]), k, 0.11), STEEL, {'shin' + sd: 0.6, 'thigh' + sd: 0.4}, 0)
        b.paint(Prim(lambda p, k=k: np.maximum(np.abs(p[:, 2] - k[2] + 0.015) - 0.007, np.linalg.norm(p - k, axis=1) - 0.10), k, 0.12), SILVER, 0.0015)
        b.add(Prim(lambda p, k=k: np.maximum((np.abs(p[:, 0] - k[0]) / 0.026 + np.abs(p[:, 1] - k[1]) / 0.040 - 1) * 0.020, p[:, 2] - k[2] - 0.086 + 0.55 * np.abs(p[:, 0] - k[0]) + 0.30 * np.abs(p[:, 1] - k[1])), k + V(0, 0, 0.05), 0.07), GEM, {'shin' + sd: 0.6, 'thigh' + sd: 0.4}, 0.0008)
    b.within((-0.36, -0.02, -0.16), (0.36, knee + 0.12, 0.27))

    # --- The shield --------------------------------------------------------------------------------------------------
    s = S.shell('shield', 0.0040, 4400, follow=0, edge=0.0018)
    shape = face([(0, 0.335), (0.075, 0.270), (0.205, 0.255), (0.190, 0.080), (0.215, -0.030), (0.120, -0.235), (0, -0.385), (-0.120, -0.235), (-0.215, -0.030), (-0.190, 0.080), (-0.205, 0.255), (-0.075, 0.270)])
    bow = 0.055
    s.add(board(shape, bow, 0.0070), NIGHT, 'shield', 0)
    s.add(Prim(lambda p: np.maximum(board(shape, bow, 0.0125)(p), -board(shape, bow, 0.06, grow=-0.018)(p)), SHIELD, 0.45), SILVER, 'shield', 0.001)
    u = lambda p: np.stack([-(p[:, 2] - SHIELD[2]), p[:, 1] - SHIELD[1]], 1)  # noqa: E731
    for long, wide, turn, colour, out in ((0.250, 0.052, 0, GEM, 0.030), (0.145, 0.046, 90, GEM, 0.026), (0.120, 0.036, 45, GEM2, 0.018), (0.120, 0.036, -45, GEM2, 0.018)):
        a = np.radians(turn)

        def ray(p, long=long, wide=wide, a=a, out=out):  # a star's ray: two faces to either side of a sharp ridge
            q = u(p)
            v, w = np.abs(q[:, 1] * np.cos(a) - q[:, 0] * np.sin(a)), np.abs(q[:, 0] * np.cos(a) + q[:, 1] * np.sin(a))
            deep = p[:, 0] - SHIELD[0] + bow * (q[:, 0] / 0.25) ** 2
            return np.maximum((deep - out * (1 - w / wide - v / long)) * 0.8, 0.0 - deep - 0.004)
        s.add(Prim(ray, SHIELD, 0.32), colour, 'shield', 0)
    s.add(crystal(SHIELD + V(0.004, 0, 0), (1, 0, 0), 0.055, 0.030, 15), PALE, 'shield', 0.001)
    for x, y_ in ((0, 0.300), (0.180, 0.225), (-0.180, 0.225), (0.186, -0.030), (-0.186, -0.030), (0, -0.340)):
        s.add(ball(on_board((x, y_), bow, out=0.012), 0.0095), PALE, 'shield', 0.0008)
    lining(s, shape, bow, HIDE)
    straps(S, s, STRAP, bow)
    s.within(SHIELD - V(0.16, 0.41, 0.25), SHIELD + V(0.09, 0.36, 0.25))
    return Character('armour-crystal', S.rig, sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.7}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 2200
MATTER = {STEEL: 'plate', NIGHT: 'plate', SILVER: 'plate', GEM: 'gem', GEM2: 'gem', PALE: 'gem', LINING: 'leather', HIDE: 'leather', STRAP: 'leather', '*': 'plate'}
