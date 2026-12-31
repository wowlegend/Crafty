"""The Duskpelt suit, off the lords that hunt (Duskhound, Moss Brute, spider): the wolf worn whole. Its head is the hood, fangs over the brow and eyes that
have not gone out, its mane lies on the shoulders, its claws close the coat, and a ring of claws round a hide shield with the moon on it."""
from _armour import *  # noqa: F403
from fur import Fur

HIDE, HIDE2, DARK, CLAW, TIPC, SILVER, THREAD, FELT, MOON, NIGHT = '#6A4C39', '#4A362B', '#261C1C', '#E2D5B8', '#6B5648', '#9AA0AC', '#A99BB8', '#6F5E72', '#E4DDF2', '#332C4C'
BACK, SIDE, PALE, NOSE, GUM, EYE, CORE = '#3E3852', '#5F5874', '#B4ABBE', '#1D1A26', '#5E2432', '#FF9A1E', '#FFE08A'


def claw(s, pts, radii, bone, n=14, k=0.002):
    P = [V(*q) for q in pts]
    s.add(curve(P, radii, n), CLAW, bone, k)
    s.paint(ball(P[-1], np.linalg.norm(P[-1] - P[-2]) * 0.8), TIPC, 0.020, 0.75)


def make():
    S = Suit()
    A, sh = S.A, S.sh
    neck, waist = A['neck'][1], A['spine'][1]

    # --- The coat: dark hide, crossed and clasped with claws --------------------------------------------------------------------
    c = S.shell('coat', 0.0036, 3300, follow=60)
    hole, arms, mid = neckhole(neck, 0.108), armhole(A, r=0.094), (0, 1.25, 0)

    def lap(p):  # one side over the other, the edge running from the neck to the hip
        return (p[:, 0] - 0.030 + 0.30 * (p[:, 1] - 1.20)) * smooth(0.0, 0.03, p[:, 2]) - 0.5 * (p[:, 2] < 0.0)

    def off(p):
        front = smooth(-0.04, 0.03, p[:, 2])
        seams = 0.0022 * bead(((p[:, 1] - 0.18 * np.abs(p[:, 0])) / 0.058) % 1 - 0.5, 0.42) * front
        return 0.021 + 0.003 * front + 0.0060 * step(-lap(p), 0.002) * front + seams

    def trunk(p):
        return np.maximum.reduce([hole(p), arms(p), np.abs(p[:, 0]) - 0.225, waist + 0.004 - p[:, 1], p[:, 1] - neck - 0.03 + 0.07 * smooth(0.0, 0.06, p[:, 2])])
    c.add(plate(S.trunk, off, 0.0036, trunk, mid, 0.42, edge=0.0040, roll=0.0018), HIDE, 'skin', 0)
    c.paint(Prim(lambda p: np.maximum(np.abs(lap(p) + 0.008) - 0.007, 0.02 - p[:, 2]), mid, 0.42), DARK, 0.0015)
    c.paint(Prim(lambda p: np.maximum.reduce([np.abs(lap(p) + 0.019) - 0.0011, 0.02 - p[:, 2], 0.0030 - np.abs((p[:, 1] / 0.011) % 1 - 0.5) * 0.011]), mid, 0.42), THREAD, 0.0008)
    c.paint(border(trunk, 0.0080, mid, 0.42), DARK, 0.0015)
    sheet = lambda p: S.trunk(p) - off(p)  # noqa: E731
    for i, y in enumerate((neck - 0.135, neck - 0.195, neck - 0.255)):
        x = 0.030 - 0.30 * (y - 1.20)
        a, m_, b = [onto(sheet, o, (x + dx, y + dy, 0.26), (0, 0, 1)) for dx, dy, o in ((-0.046, 0.010, 0.0085), (0, 0.004, 0.0150), (0.044, -0.012, 0.0080))]
        claw(c, (a, m_, b), [0.0098, 0.0082, 0.0018], 'skin')
        c.add(torus(onto(sheet, 0.008, (x - 0.040, y + 0.009, 0.26), (0, 0, 1)), 0.0115, 0.0028, axis=(1, 0.2, 0)), DARK, 'skin', 0.001)
    # Fangs on a cord about the neck.
    for i, a in enumerate(np.radians((-50, -33, -16, 0, 16, 33, 50))):
        l = 0.040 + 0.014 * np.cos(a * 1.6)
        q = onto(sheet, 0.010, (np.sin(a) * 0.135, neck - 0.062 - 0.040 * np.cos(a * 1.5), 0.26), (0, 0, 1))
        claw(c, (q, q + V(0, -l * 0.55, 0.004), q + V(0.004 * np.sign(a), -l, 0.001)), [0.0070, 0.0056, 0.0014], 'skin', 8)
        c.add(ball(q + V(0, 0.004, -0.002), 0.0062), SILVER, 'skin', 0.001)
    c.within((-0.27, waist - 0.03, -0.24), (0.27, neck + 0.05, 0.27))

    f = S.shell('skirt', 0.0036, 2300, follow=40)
    y = waist + 0.020
    form = hoop(0.170, y, flare=0.42)
    belt = lambda p: (np.hypot(p[:, 0], (p[:, 2] - 0.010) / 0.74) - 0.174) * 0.86  # noqa: E731
    f.add(Prim(lambda p: np.maximum(np.abs(belt(p) - 0.006) - 0.0050, np.abs(p[:, 1] - y + 0.004) - 0.021), (0, y, 0), 0.3), DARK, {'spine': 0.6, 'hips': 0.4}, 0.001)
    q = V(0, y - 0.004, 0.010 + 0.74 * 0.190)
    f.add(Prim(lambda p, o=torus(q, 0.024, 0.0050, axis=(0, 0, 1)): o(p), q, 0.05), SILVER, {'spine': 0.6, 'hips': 0.4}, 0.0008)
    claw(f, (q + V(-0.032, 0.014, 0.004), q + V(0, 0.002, 0.011), q + V(0.034, -0.018, 0.003)), [0.0085, 0.0070, 0.0016], {'spine': 0.6, 'hips': 0.4}, 10)
    turn = lambda p: np.degrees(np.arctan2(p[:, 0], (p[:, 2] - 0.010) / 0.74))  # noqa: E731
    for k, (at_, wide, lo) in enumerate(((0, 13, y - 0.24), (44, 25, y - 0.20), (-44, 25, y - 0.20), (100, 27, y - 0.17), (-100, 27, y - 0.17), (158, 25, y - 0.22), (-158, 25, y - 0.22))):
        def flap(p, at_=at_, wide=wide, lo=lo):   # hide cut as it came off, ragged below
            t = (np.abs((turn(p) - at_ + 180) % 360 - 180) - wide) * 0.0034
            return np.maximum.reduce([t + 0.10 * np.maximum(0, y - 0.10 - p[:, 1]), lo + 0.016 * noise(p * [1, 0.2, 1], 0.030, 3) - p[:, 1], p[:, 1] - y + 0.010])
        f.add(plate(form, 0.002 + 0.005 * (k % 2), 0.0034, flap, (0, y - 0.11, 0), 0.40, edge=0.0040, roll=0.0014), HIDE if k % 2 else HIDE2, {'hips': 0.75, ('thigh_L' if at_ > 0 else 'thigh_R'): 0.25} if 0 < abs(at_) < 110 else 'hips', 0)
    f.within((-0.40, y - 0.28, -0.34), (0.40, y + 0.03, 0.36))

    # --- The mane, over the shoulders and down between them ------------------------------------------------------------------------
    g = S.shell('mane', 0.0060, 1100, follow=8)
    both_ = lambda p: np.minimum(S.trunk(p), S.arm(p))  # noqa: E731

    def mantle(p):
        x, y_, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        low = np.where(z > 0, neck - 0.085 - 0.10 * np.maximum(0, x - 0.10), neck - 0.160 + 0.55 * np.maximum(0, x - 0.05))
        return np.maximum.reduce([0.088 - np.hypot(x / 1.2, z + 0.010) + 0.7 * np.maximum(0, neck - 0.05 - y_), y_ - neck - 0.030, low - y_ + 0.012 * noise(p, 0.05, 3), x - 0.285, 0.050 - x + 1.2 * (z - 0.0)])
    g.add(plate(both_, 0.040, 0.0100, mantle, (0, neck - 0.03, 0), 0.38, edge=0), BACK, 'skin', 0)
    g.paint(Prim(lambda p: np.abs(p[:, 0]) * 0.5 + p[:, 2] * -1 + 0.02, (0, neck, 0), 0.4), SIDE, 0.05, 0.8)
    g.within((-0.33, neck - 0.24, -0.24), (0.33, neck + 0.10, 0.26))

    def falls(p, w):
        x, z = p[:, 0], p[:, 2] + 0.010
        r = np.maximum(np.hypot(x, z), 1e-3)
        return np.stack([x / r, -0.75 + 0 * x, z / r], 1)
    sh.append(Fur('pelt', g, 620, lambda p, w: 0.056 + 0.016 * noise(p, 0.05, 3), falls, width=0.50, lift=26, droop=26, seed=2, tip=lambda c_: np.clip(c_ * 2.0 + 0.02, 0, 0.5)))
    sh.append(Fur('guard', g, 260, lambda p, w: 0.088 + 0.022 * noise(p, 0.04, 8), falls, width=0.30, lift=40, droop=44, seed=5, tip=lambda c_: np.clip(c_ * 3.4 + 0.03, 0, 0.6)))

    # --- The hood: its head ----------------------------------------------------------------------------------------------------------
    h = S.shell('hood', 0.0040, 3300, follow=0)
    skull, centre = ell((0, 1.625, -0.004), (0.104, 0.132, 0.128)), (0, 1.63, 0)

    def open_(p):
        x, y_, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        front = np.minimum(1.668 - y_, 0.074 + 0.05 * np.maximum(0, y_ - 1.60) - x)
        low = 1.500 - 0.30 * np.clip(z, -0.12, 0.03) - y_
        return np.maximum(np.where(z > 0.015, front, -1.0), low)
    h.add(plate(skull, 0.004, 0.0060, open_, centre, 0.22, edge=0), SIDE, 'head', 0)
    H, C, R = 0.0720, V(0, 1.768, 0.020), rot(9)
    at = lambda x, y_, z: C + R @ (H * V(x, y_, z))  # noqa: E731
    h.add(ell(C, H * V(1.36, 0.86, 1.42), R), BACK, 'head', 0.030)
    h.add(cone(at(0, -0.10, 0.80), at(0, -0.24, 2.25), H * 0.72, H * 0.40, flat=((0, 1, 0), 0.82)), SIDE, 'head', 0.016)
    h.add(cone(at(0, 0.22, 0.90), at(0, 0.03, 2.28), H * 0.28, H * 0.20), BACK, 'head', 0.012)
    h.add(cone(at(0.26, 0.42, 1.14), at(1.02, 0.60, 0.55), H * 0.20, H * 0.20), BACK, 'head', 0.008, sym=True)
    h.add(ell(at(0.27, -0.36, 1.72), H * V(0.24, 0.24, 0.66), R), PALE, 'head', 0.008, sym=True)
    h.cut(ell(at(0.60, 0.21, 1.14), H * V(0.28, 0.150, 0.26), R @ rot(0, 0, 18)), 0.003, NOSE, sym=True)
    h.cut(both_of(plane(at(0, -0.48, 1.2), R @ V(0, 1, 0)), Prim(lambda p: 0.086 - p[:, 2], at(0, 0, 1.6), 0.16), at(0, -0.6, 1.6), 0.12), 0.003, GUM)
    h.add(ell(at(0, -0.06, 2.50), H * V(0.26, 0.20, 0.20), R), NOSE, 'head', 0.003)
    for sg in (1, -1):
        for x, z, l, w in ((0.29, 2.24, 0.60, 0.088), (0.10, 2.44, 0.24, 0.055), (0.36, 1.88, 0.27, 0.066), (0.42, 1.55, 0.32, 0.072), (0.47, 1.22, 0.28, 0.072)):
            claw(h, (at(sg * x, -0.42, z), at(sg * x, -0.42 - l * 0.6, z + 0.03), at(sg * x * 0.96, -0.42 - l, z - 0.06 * (l > 0.4))), [H * w * 1.15, H * w * 0.9, H * 0.014], 'head', 6)
        e0, e1 = at(sg * 0.98, 0.45, -0.10), at(sg * 1.52, 1.92, -0.62)
        h.add(cone(e0, e1, H * 0.50, H * 0.05, flat=((sg * 0.25, 0, 1), 0.40)), BACK, 'head', 0.006)
        h.cut(cone(e0 + V(sg * 0.002, 0.016, 0.026), e1 + V(0, -0.018, 0.012), H * 0.34, H * 0.02, flat=((sg * 0.25, 0, 1), 0.40)), 0.003, FELT)
    h.paint(ell(at(0, -0.30, 1.7), H * V(0.9, 0.36, 1.2), R), PALE, 0.016, 0.9)
    h.paint(ell(at(0, 0.10, 1.75), H * V(0.24, 0.24, 1.0), R), BACK, 0.012, 0.9)
    h.paint(Prim(lambda p: np.maximum(skull(p) - 0.0015, p[:, 2] - 0.085), centre, 0.22), DARK, 0.0015)
    h.within((-0.17, 1.46, -0.17), (0.17, 1.95, 0.25))
    eyes = S.shell('eyes', 0.0032, 260, follow=0, kind='glow', ao=0)
    for sg in (1, -1):
        eyes.add(ell(at(sg * 0.575, 0.205, 1.055), H * V(0.20, 0.120, 0.15), R @ rot(0, 0, sg * 18)), EYE, 'head', 0)
        eyes.paint(ell(at(sg * 0.600, 0.200, 1.16), H * V(0.10, 0.10, 0.12)), CORE, 0.003)

    def brushed(p, w):
        q = (p - C) @ R
        back = smooth(1.4, -0.2, q[:, 2] / H)
        return np.stack([np.sign(p[:, 0]) * np.clip(np.abs(p[:, 0]) / 0.05, 0, 1) * 0.7, 0.10 - 1.2 * smooth(1.74, 1.66, p[:, 1]), -1.0 + 0.6 * smooth(1.70, 1.62, p[:, 1]) * back], 1)

    def furry(p, w):
        q = (p - C) @ R / H
        bare = (q[:, 2] > 1.75) | ((np.abs(np.abs(q[:, 0]) - 0.6) < 0.34) & (np.abs(q[:, 1] - 0.20) < 0.26) & (q[:, 2] > 0.75)) | ((q[:, 1] < -0.30) & (q[:, 2] > 0.95)) | ((np.abs(q[:, 0]) > 0.8) & (q[:, 1] > 0.75))
        inside = skull(p) < 0.004
        return np.where(bare | inside, 0, np.where(q[:, 2] > 0.7, 0.016, 0.040 + 0.012 * noise(p, 0.04, 4)))
    sh.append(Fur('scruff', h, 460, furry, brushed, width=0.56, lift=20, droop=20, seed=7, tip=lambda c_: np.clip(c_ * 1.9 + 0.02, 0, 0.5)))

    # --- The boots: hide, laced, with a cuff of the mane and claws at the toe ----------------------------------------------------------
    b = S.shell('boots', 0.0038, 3000, follow=4, boot=True)
    ank, knee = A['foot_L'][1], A['shin_L'][1]
    straps_ = (ank + 0.060, ank + 0.135, ank + 0.210)

    def thick(p, y_, z):
        t = 0.0075 + 0.006 * smooth(0.0, -0.05, z) * smooth(ank + 0.12, ank + 0.26, y_) + 0.0024 * noise(p * [0.6, 2.2, 0.6], 0.036, 21) * gauss(y_ - ank - 0.045, 0.05)
        for i, s_ in enumerate(straps_):
            t = t + 0.0036 * step(0.009 - np.abs(y_ - s_ - (0.30 if i % 2 else -0.30) * np.abs(p[:, 0] - np.sign(p[:, 0]) * A['shin_L'][0])))
        t = t + 0.0130 * bead(np.clip(y_ - knee + 0.080, -0.036, 0.036), 0.040)
        return t + 0.0034 * step(0.014 - y_)
    boots_of(S, b, thick, HIDE2, knee - 0.044, DARK)
    b.paint(plane((0, knee - 0.118, 0), (0, -1, 0)), BACK, 0.004)
    for i, s_ in enumerate(straps_):
        b.paint(Prim(lambda p, i=i, s_=s_: np.abs(p[:, 1] - s_ - (0.30 if i % 2 else -0.30) * np.abs(p[:, 0] - np.sign(p[:, 0]) * A['shin_L'][0])) - 0.009, (0, s_, 0), 0.42), HIDE, 0.0015)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        t = V(A['foot' + sd][0] + sg * 0.012, 0.034, 0.160)
        for x, z in ((-0.030, -0.004), (0, 0.006), (0.030, -0.006)):
            claw(b, (t + V(x, 0.004, z), t + V(x * 1.12, 0.010, z + 0.030), t + V(x * 1.15, -0.022, z + 0.056)), [0.0120, 0.0095, 0.0020], 'skin', 10, 0.004)
    b.within((-0.34, -0.02, -0.16), (0.34, knee + 0.02, 0.29))
    sh.append(Fur('cuffs', b, 260, lambda p, w: np.where(p[:, 1] > knee - 0.112, 0.046 + 0.012 * noise(p, 0.04, 6), 0), lambda p, w: np.stack([0 * p[:, 0], -1 + 0 * p[:, 0], 0 * p[:, 0]], 1), width=0.50, lift=24, droop=24, seed=9, tip=lambda c_: np.clip(c_ * 2.0 + 0.02, 0, 0.5)))

    # --- The shield: hide on a hoop, the moon on it, and everything the pack had to scratch with ----------------------------------------
    s = S.shell('shield', 0.0042, 3000, follow=0, edge=0.0018)
    R_, bow = 0.225, 0.034
    dish = bow * (0.35 / 0.25) ** 2
    disc = lambda u: np.hypot(u[:, 0], u[:, 1]) - R_  # noqa: E731
    u = lambda p: np.stack([-(p[:, 2] - SHIELD[2]), p[:, 1] - SHIELD[1]], 1)  # noqa: E731
    out = lambda p: np.linalg.norm(u(p), axis=1)  # noqa: E731
    s.add(shift(board(disc, bow, 0.0080, bend=dish), lambda p: 0.0016 * noise(p, 0.05, 3)), NIGHT, 'shield', 0)
    full, bite = lambda q: np.hypot(q[:, 0], q[:, 1]) - 0.128, lambda q: np.hypot(q[:, 0] - 0.052, q[:, 1] - 0.020) - 0.106  # noqa: E731
    crescent = lambda p: np.maximum(full(u(p)), -bite(u(p)))  # noqa: E731
    s.add(Prim(lambda p: np.maximum(board(disc, bow, 0.0125, bend=dish)(p), crescent(p)), SHIELD, 0.3), MOON, 'shield', 0.002)
    for a, r, k in ((0.35, 0.050, 0.012), (-0.45, 0.075, 0.008), (0.95, 0.092, 0.009)):   # three stars in its arms
        q0 = V(np.cos(a) * r, np.sin(a) * r)
        s.paint(Prim(lambda p, q0=q0, k=k: np.sqrt(np.abs(u(p)[:, 0] - q0[0]) * k) + np.sqrt(np.abs(u(p)[:, 1] - q0[1]) * k) - k * 1.15, SHIELD, 0.3), MOON, 0.0012)
    rim = Prim(lambda p: np.maximum(board(disc, bow, 0.0150, bend=dish)(p), R_ - 0.026 - out(p)), SHIELD, 0.4)
    s.add(shift(rim, lambda p: -0.0030 * (np.abs((np.degrees(np.arctan2(u(p)[:, 1], u(p)[:, 0])) / 9) % 1 - 0.5) > 0.42)), HIDE, 'shield', 0.001)
    for a in np.radians(np.arange(9, 360, 36)):
        d, q0 = V(np.cos(a), np.sin(a)), (np.cos(a) * (R_ - 0.034), np.sin(a) * (R_ - 0.034))
        q = on_board(q0, bow, dish, out=0.014)
        claw(s, (q, q + V(0.013, d[1] * 0.040, -d[0] * 0.040), q + V(-0.004, d[1] * 0.092, -d[0] * 0.092)), [0.0125, 0.0115, 0.0020], 'shield', 10)
    lining(s, disc, bow, FELT, bend=dish)
    straps(S, s, DARK, bow)
    s.within(SHIELD - V(0.16, 0.30, 0.30), SHIELD + V(0.08, 0.30, 0.30))
    return Character('armour-dusk', S.rig, sh, [], scale=1.0, lift=0.0)


def both_of(a, b, centre, radius):
    return Prim(lambda p: np.maximum(a(p), b(p)), centre, radius)


FINE = {'*': 0.7}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 2200
MATTER = {HIDE: 'leather', HIDE2: 'leather', DARK: 'leather', CLAW: 'bone', TIPC: 'bone', SILVER: 'plate', THREAD: 'cloth', FELT: 'leather', MOON: 'bone', NIGHT: 'leather', BACK: 'fur', SIDE: 'fur', PALE: 'fur', NOSE: 'wet', GUM: 'flesh', EYE: 'smooth', CORE: 'smooth', '*': 'leather'}
