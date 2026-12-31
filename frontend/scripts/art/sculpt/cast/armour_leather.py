"""The leather suit, a hunter's: boiled hide in lapping rows over a tooled chest, strips to swing at the thigh, a cap with a brass brow and flaps for
the ears, high boots strapped three times and lined with fleece, and a round shield of planks with the ember's spiral on it."""
from _armour import *  # noqa: F403

HIDE, HIDE2, DARK, THREAD, BRASS, IRON, FLEECE, PLANK, PAINT, CREAM = '#7D5030', '#5F3B23', '#3B261A', '#D9B27A', '#B6904F', '#8B9094', '#D8C7A4', '#8C6A45', '#2F6F73', '#E9DCBE'


def make():
    S = Suit()
    A, sh = S.A, S.sh
    neck, waist = A['neck'][1], A['spine'][1]

    c = S.shell('cuirass', 0.0036, 3600, follow=60)
    hole, arms, rows = neckhole(neck, 0.112), armhole(A, r=0.096), waist + 0.185

    def off(p):
        front = smooth(-0.04, 0.03, p[:, 2])
        return 0.022 + 0.002 * front + 0.006 * front * gauss(p[:, 0], 0.012) * (p[:, 1] < rows)

    def laps(p):  # each row under the one above
        return np.where(p[:, 1] < rows, 0.0062 * (((rows - p[:, 1]) / 0.037) % 1.0) ** 0.7, 0.0072)

    def sheet(p):
        return S.trunk(p) - off(p) - laps(p)

    def trunk(p):
        return np.maximum.reduce([hole(p), arms(p), np.abs(p[:, 0]) - 0.225, waist + 0.004 - p[:, 1], p[:, 1] - neck - 0.03 + 0.07 * smooth(0.0, 0.06, p[:, 2])])
    c.add(plate(S.trunk, off, 0.0034, trunk, (0, 1.25, 0), 0.42, edge=0.0040, roll=0.0018, relief=laps), HIDE, 'skin', 0)
    c.paint(Prim(lambda p: np.maximum(p[:, 1] - rows, -0.012 + 0.024 * np.abs((((rows - p[:, 1]) / 0.037) % 1.0) - 0.5)), (0, 1.15, 0), 0.4), HIDE2, 0.004, 0.75)
    c.paint(border(trunk, 0.0080, (0, 1.25, 0), 0.42), DARK, 0.0015)
    c.paint(Prim(lambda p: np.maximum(np.abs(-trunk(p) - 0.0125) - 0.0010, 0.0035 - np.abs(((p[:, 0] + p[:, 1] * 1.3 + p[:, 2]) / 0.010) % 1 - 0.5) * 0.010), (0, 1.25, 0), 0.42), THREAD, 0.0008)
    for y in np.arange(rows - 0.018, waist + 0.01, -0.037):                   # what the rows are laced with
        for a in np.radians((-52, -26, 26, 52, 128, 154, -128, -154)):
            q = onto(sheet, 0.0034, V(np.sin(a) * 0.3, y, np.cos(a) * 0.3), (np.sin(a), 0, np.cos(a)))
            rivet(c, q, 0.0042, BRASS, 'skin')
    # A strap from the shoulder to the ribs, with a buckle.
    sho, rib = V(0.105, neck - 0.045, 0), V(-0.150, waist + 0.045, 0)
    strap = band(lambda p: S.trunk(p) - off(p) - 0.007, (sho + rib) / 2, np.cross(rib - sho, (0, 0, 1)), 0.017, 0.0055, reach=0.34)
    c.add(strap, HIDE2, 'skin', 0.0008)
    q = onto(sheet, 0.009, (sho + rib) / 2 + V(0.02, 0.02, 0.3), (0, 0, 1))
    c.add(Prim(lambda p, o=torus(q, 0.020, 0.0038, axis=(0, 0, 1)): o(p), q, 0.04), BRASS, 'skin', 0.0008)
    c.within((-0.27, waist - 0.03, -0.24), (0.27, neck + 0.05, 0.26))

    f = S.shell('strips', 0.0036, 2600, follow=40)
    y = waist + 0.018
    form = hoop(0.168, y, flare=0.40)
    n = 18
    turn = lambda p: np.arctan2(p[:, 0], (p[:, 2] - 0.010) / 0.74) / (2 * np.pi) * n  # noqa: E731
    f.add(Prim(lambda p: np.maximum(np.abs(form(p) - 0.006) - 0.0045, np.abs(p[:, 1] - y + 0.002) - 0.018), (0, y, 0), 0.3), HIDE2, {'spine': 0.6, 'hips': 0.4}, 0.001)
    for k, (lo, hi, out, colour) in enumerate(((y - 0.165, y - 0.010, -0.005, HIDE2), (y - 0.115, y - 0.010, 0.008, HIDE))):
        def strip(p, k=k, lo=lo):
            t = np.abs(((turn(p) + 0.5 * k) % 1.0) - 0.5)
            wide = (t - 0.40) * 2 * np.pi * 0.19 / n
            round_ = lo + 0.020 * (t / 0.40) ** 2.5
            return np.maximum.reduce([wide, round_ - p[:, 1], p[:, 1] - hi])
        f.add(plate(form, lambda p, out=out: out + 0.0025 * np.cos(turn(p) * np.pi), 0.0034, strip, (0, y - 0.08, 0), 0.36, edge=0), colour, 'hips', 0)
    for i in range(n):
        a = 2 * np.pi * i / n
        r = 0.168 + 0.40 * 0.107 + 0.018
        rivet(f, V(np.sin(a) * (r - 0.004), y - 0.101, 0.010 + np.cos(a) * 0.74 * (r - 0.004)), 0.0042, BRASS, 'hips')
    q = V(0, y - 0.002, 0.010 + 0.74 * 0.184)
    f.add(box(q, (0.022, 0.019, 0.004), 0.004), BRASS, {'spine': 0.6, 'hips': 0.4}, 0.0008)
    f.within((-0.36, y - 0.19, -0.30), (0.36, y + 0.03, 0.32))

    g = S.shell('pads', 0.0036, 1800, follow=0)
    shoulder(S, g, 0.024, ((0.16, 0.46, 0.002), (-0.34, 0.25, 0.010)), HIDE, DARK, half=0.0036, wide=0.110, rolled=0.0038)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        a0, e0 = A['arm' + sd], A['fore' + sd]
        for z in (-0.045, 0, 0.045):
            q = onto(S.arm, 0.0375, a0 + (e0 - a0) * 0.16 + V(sg * 0.12, 0.09, z), (sg, 0.8, z * 6))
            rivet(g, q, 0.0045, BRASS, {'clav' + sd: 0.55, 'arm' + sd: 0.45})
    g.within((-0.46, A['fore_L'][1] - 0.02, -0.22), (0.46, neck + 0.12, 0.22))

    # --- The cap -----------------------------------------------------------------------------------------------------
    h = S.shell('cap', 0.0036, 2400, follow=0)
    skull, centre = ell((0, 1.622, 0), (0.0985, 0.122, 0.121)), (0, 1.62, 0)
    seam = lambda p: 0.0040 * bead(p[:, 0], 0.011) + 0.0035 * bead(p[:, 2] + 0.005, 0.010) * smooth(1.66, 1.68, p[:, 1])  # noqa: E731
    dome = lambda p: skull(p) - seam(p)  # noqa: E731

    def open_(p):
        x, y_, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        flap = 1.530 + 5.5 * np.maximum(0, np.abs(z + 0.012) - 0.018) ** 1.5 - y_  # an ear-flap hangs to a round point
        side = np.minimum(1.642 - y_, flap)
        nape = 1.560 - y_
        return np.where(z > 0.05, 1.652 - y_, np.where(z < -0.055, np.minimum(nape, 1.0), side))
    h.add(plate(dome, 0.0, 0.0038, open_, centre, 0.2, edge=0.0045, roll=0.0022), HIDE, 'head', 0)
    h.paint(Prim(lambda p: np.minimum(np.abs(p[:, 0]) - 0.011, np.maximum(np.abs(p[:, 2] + 0.005) - 0.010, 1.665 - p[:, 1])), centre, 0.2), HIDE2, 0.002)
    h.paint(Prim(lambda p: np.maximum(np.minimum(np.abs(np.abs(p[:, 0]) - 0.0145), np.maximum(np.abs(np.abs(p[:, 2] + 0.005) - 0.0135), 1.665 - p[:, 1])) - 0.0009, 0.003 - np.abs(((p[:, 0] + p[:, 1] + p[:, 2]) / 0.009) % 1 - 0.5) * 0.009), centre, 0.2), THREAD, 0.0008)
    h.paint(border(open_, 0.0080, centre, 0.2), FLEECE, 0.0015)
    h.add(Prim(lambda p: np.maximum.reduce([np.abs(skull(p) - 0.004) - 0.0040, np.abs(p[:, 1] - 1.672 - 0.010 * gauss(p[:, 0], 0.020) * (p[:, 2] > 0)) - 0.011]), centre, 0.2), BRASS, 'head', 0.001)
    for a in np.radians(np.arange(-160, 180, 40)):
        rivet(h, onto(skull, 0.0085, V(np.sin(a) * 0.12, 1.672, np.cos(a) * 0.14), (np.sin(a), 0, np.cos(a))), 0.0048, IRON, 'head')
    h.within((-0.13, 1.46, -0.16), (0.13, 1.79, 0.16))

    # --- The boots ---------------------------------------------------------------------------------------------------
    b = S.shell('boots', 0.0038, 3000, follow=4)
    ank, knee = A['foot_L'][1], A['shin_L'][1]
    straps_ = (ank + 0.055, ank + 0.150, ank + 0.245)

    def thick(p, y_, z):
        t = 0.0070 + 0.006 * smooth(0.0, -0.05, z) * smooth(ank + 0.12, ank + 0.26, y_)
        t = t + 0.0022 * noise(p * [0.6, 2.2, 0.6], 0.036, 21) * gauss(y_ - ank - 0.045, 0.05)
        for s_ in straps_:
            t = t + 0.0040 * step(0.011 - np.abs(y_ - s_ - 0.18 * z))
        t = t + 0.0110 * bead(np.clip(y_ - knee + 0.085, -0.030, 0.030), 0.034) + 0.0025 * noise(p, 0.012, 5) * step(y_ - knee + 0.115)
        t = t + 0.0030 * step(0.013 - y_) + 0.0022 * step(z - 0.105 + 0.6 * y_) * step(0.07 - y_)
        return t
    boots_of(S, b, thick, HIDE2, knee - 0.052, DARK)
    leg = S.m.plain(9)
    b.paint(plane((0, knee - 0.115, 0), (0, -1, 0)), FLEECE, 0.004)
    b.paint(Prim(lambda p: np.maximum(0.105 - 0.6 * p[:, 1] - p[:, 2], p[:, 1] - 0.07), (0.18, 0.04, 0.14), 0.45), DARK, 0.002)
    for s_ in straps_:
        b.paint(Prim(lambda p, s_=s_: np.abs(p[:, 1] - s_ - 0.18 * p[:, 2]) - 0.011, (0, s_, 0), 0.42), HIDE, 0.0015)
        for sg, sd in ((1, '_L'), (-1, '_R')):
            x = np.interp(s_, [ank, knee], [A['foot_L'][0], A['shin_L'][0]])
            q = V(sg * (x + 0.16), s_ + 0.004, 0.022)
            for _ in range(40):
                q = q - V(sg, 0, 0) * (leg(q[None])[0] - 0.009 - 0.014 * smooth(ank + 0.02, ank + 0.20, s_) - 0.013) * 0.7
            b.add(box(q, (0.004, 0.014, 0.011), 0.003), BRASS, 'shin' + sd, 0.001)

    # --- The shield --------------------------------------------------------------------------------------------------
    s = S.shell('shield', 0.0046, 1500, follow=0, edge=0.0018)
    R_, bow = 0.245, 0.034
    disc = lambda u: np.hypot(u[:, 0], u[:, 1]) - R_  # noqa: E731
    dish = 0.034 * (0.35 / 0.25) ** 2
    s.add(shift(board(disc, bow, 0.0075, bend=dish), lambda p: -0.0022 * (np.abs(((p[:, 2] - SHIELD[2]) / 0.070 + 0.5) % 1 - 0.5) > 0.475)), PLANK, 'shield', 0)

    def spiral(p):
        q = p - SHIELD
        x, y_ = -q[:, 2], q[:, 1]
        r, a = np.hypot(x, y_), np.arctan2(y_, x)
        d = np.full(len(p), 1e3)
        for w in range(3):
            t = a + np.pi + 2 * np.pi * w
            d = np.minimum(d, np.where((t > 1.2) & (t < 15.5), np.abs(r - 0.058 - 0.0098 * t), 1e3))
        return d - 0.0095
    s.paint(Prim(lambda p: np.abs(np.hypot(p[:, 1] - SHIELD[1], p[:, 2] - SHIELD[2]) - 0.150) - 0.080, SHIELD, 0.4), PAINT, 0.004, 0.88)
    s.paint(Prim(spiral, SHIELD, 0.4), CREAM, 0.003, 0.92)
    s.add(Prim(lambda p: np.maximum(board(disc, bow, 0.0115, bend=dish)(p), R_ - 0.018 - np.hypot(p[:, 1] - SHIELD[1], p[:, 2] - SHIELD[2])), SHIELD, 0.4), IRON, 'shield', 0.001)
    o = SHIELD + V(0.004, 0, 0)
    s.add(Prim(lambda p: np.maximum(np.abs(p[:, 0] - o[0] - 0.004) - 0.0040, np.hypot(p[:, 1] - o[1], p[:, 2] - o[2]) - 0.066), o, 0.08), IRON, 'shield', 0.002)
    s.add(ell(o, (0.044, 0.050, 0.050)), IRON, 'shield', 0.004)
    for a in np.radians(np.arange(0, 360, 60)):
        rivet(s, o + V(0.009, np.sin(a) * 0.058, np.cos(a) * 0.058), 0.0050, BRASS, 'shield')
    for a in np.radians(np.arange(0, 360, 30)):
        y_, x = np.sin(a) * 0.236, np.cos(a) * 0.236
        rivet(s, on_board((x, y_), bow, dish, out=0.0125), 0.0062, BRASS, 'shield')
    straps(S, s, DARK, bow)
    s.within(SHIELD - V(0.16, 0.27, 0.27), SHIELD + V(0.08, 0.27, 0.27))
    return Character('armour-leather', S.rig, sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.7}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 1800
MATTER = {HIDE: 'leather', HIDE2: 'leather', DARK: 'leather', THREAD: 'cloth', BRASS: 'plate', IRON: 'plate', FLEECE: 'wool', PLANK: 'wood', PAINT: 'wood', CREAM: 'wood', '*': 'leather'}
