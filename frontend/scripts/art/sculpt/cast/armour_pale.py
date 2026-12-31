"""The Palebone suit, off the lords that were dead or never warm (Bonepicker, Geodolith, Glacimane): the bones of something great, and the winter that grew
in them. A skull for a helm with a crown of ice, a cage of ribs over a heart of ice, shards standing on the shoulders, and a sheet of the lake held in a hand's bones."""
from _armour import *  # noqa: F403
from _bones import curved
from form_golem import crystal

BONE, OLD, PIT, CLOTH, CLOTH2, ICE, DEEP, FROST, STRAP, HIDE = '#DCD3BE', '#A08C6C', '#1B1A22', '#3A4356', '#262C3B', '#A9DCF2', '#5CA6D6', '#EAF7FF', '#4A3B38', '#56607A'
CORE, HEART = '#6FD6FF', '#D8F6FF'


def spike(a, d, l, w, turn=0.0):
    """Ice as it stands on a cold rock: five sides that run to one point, no two alike."""
    x = np.cross(d, V(0.31, 0.2, 1))
    x /= np.linalg.norm(x)
    y = np.cross(d, x)
    q = np.radians(np.array([0, 66, 145, 212, 290]) + turn)
    side = np.outer(np.cos(q), x) + np.outer(np.sin(q), y)
    wide = w * np.array([1.0, 0.82, 0.96, 0.78, 0.9])

    def f(p):
        v = p - a
        t = v @ d
        return np.maximum(((v @ side.T) + t[:, None] * (wide / l) - wide).max(1) * 0.96, -t)
    return Prim(f, a + d * l * 0.5, l * 0.5 + w)


def shard(s, at, d, l, w, bone, colour=ICE, turn=0, sink=0.012):
    d = V(*d) / np.linalg.norm(V(*d))
    s.add(spike(at - d * sink, d, (l + sink) * 1.18, w * 1.12, turn), colour, bone, 0.0008)
    s.paint(ball(at + d * l, l * 0.42), FROST, l * 0.30, 0.85)


def make():
    S = Suit()
    A, sh = S.A, S.sh
    neck, waist = A['neck'][1], A['spine'][1]

    # --- What the bones are worn on ----------------------------------------------------------------------------------------------
    c = S.shell('jack', 0.0038, 1700, follow=60)
    hole, arms, mid = neckhole(neck, 0.106), armhole(A, r=0.092), (0, 1.25, 0)

    def trunk(p):
        return np.maximum.reduce([hole(p), arms(p), np.abs(p[:, 0]) - 0.225, waist + 0.002 - p[:, 1], p[:, 1] - neck - 0.03 + 0.07 * smooth(0.0, 0.06, p[:, 2])])
    c.add(plate(S.trunk, lambda p: 0.018 + 0.0022 * bead(((np.arctan2(p[:, 0], p[:, 2]) * 5.0) % 1) - 0.5, 0.40), 0.0036, trunk, mid, 0.42, edge=0.0040, roll=0.0018), CLOTH, 'skin', 0)
    c.paint(border(trunk, 0.0085, mid, 0.42), STRAP, 0.0015)
    c.within((-0.27, waist - 0.03, -0.24), (0.27, neck + 0.05, 0.26))

    # --- The cage ----------------------------------------------------------------------------------------------------------------
    r = S.shell('ribs', 0.0034, 4300, follow=60)
    on = lambda a, y, o: onto(S.trunk, o, (np.sin(a) * 0.34, y, np.cos(a) * 0.30), (np.sin(a), 0, np.cos(a)))  # noqa: E731
    for sg in (1, -1):
        for i in range(6):                                           # down from under the arm, round, and up again to the breastbone
            y0, ends = neck - 0.082 - 0.043 * i, (12, 13, 15, 19, 30, 46)[i]
            arc = lambda p0, p1, dip, rise: [on(sg * np.radians(p0 + (p1 - p0) * t), y0 - 0.012 * i * t - dip * np.sin(np.pi * t) + rise * t ** 2, 0.0320 + 0.005 * np.sin(np.pi * t)) for t in np.linspace(0, 1, 8)]  # noqa: E731, B023
            curved(r, arc((60, 64, 78, 96, 98, 98)[i], ends, 0.020, 0.012 if i < 4 else -0.004), [0.0085, 0.0122, 0.0132, 0.0125, 0.0098 if i < 4 else 0.0035], BONE if i % 2 else OLD, 'skin', 0.003, 16)
            if i > 1:                                                # and the back, for whoever wears no cloak
                curved(r, arc(171, (112, 104, 98, 98)[i - 2], 0.016, -0.014), [0.0090, 0.0120, 0.0118, 0.0085], BONE if i % 2 else OLD, 'skin', 0.003, 12)
    for i in range(5):
        q = on(0, neck - 0.082 - 0.043 * i, 0.0330)
        r.add(ell(q, (0.0190 - 0.0016 * i, 0.0205, 0.0085)), BONE if i % 2 else OLD, 'skin', 0.004)
    tip = on(0, neck - 0.300, 0.036)
    r.add(cone(on(0, neck - 0.262, 0.034), tip, 0.0105, 0.0030), BONE, 'skin', 0.004)
    for sg in (1, -1):                                               # collarbones
        curved(r, [on(sg * np.radians(8), neck - 0.068, 0.036), on(sg * np.radians(34), neck - 0.058, 0.040), on(sg * np.radians(62), neck - 0.050, 0.036)], [0.0115, 0.0085, 0.0110], BONE, 'skin', 0.003, 10)
    for i in range(9):                                               # the spine, each bone with its thorn
        y = neck - 0.020 - 0.040 * i
        q = on(np.pi, y, 0.028)
        r.add(ell(q, (0.0175, 0.0155, 0.0120)), OLD if i % 2 else BONE, 'skin', 0.003)
        r.add(cone(q, q + V(0, -0.012, -0.020), 0.0085, 0.0030), BONE, 'skin', 0.003)
    r.paint(shift(ell((0, 1.12, 0.05), (0.26, 0.09, 0.26)), lambda p: 0.05 * noise(p, 0.05, 3)), OLD, 0.06, 0.7)
    r.within((-0.28, waist - 0.02, -0.26), (0.28, neck + 0.04, 0.28))
    core = S.shell('heart', 0.0052, 130, follow=60, kind='glow', ao=0)
    for x, dx, l in ((0.034, 0.10, 0.052), (0.046, 0.34, 0.040), (0.026, -0.30, 0.036), (0.040, 0.05, 0.030)):
        q = onto(S.trunk, 0.0245, (x, neck - 0.170, 0.26), (0, 0, 1))
        core.add(crystal(q - V(dx * l, l, 0) * 0.9, (dx, 1, 0.02), l * 1.9, 0.0125, 20 + 200 * x), CORE, 'skin', 0.003)
    core.paint(ball(onto(S.trunk, 0.024, (0.036, neck - 0.170, 0.26), (0, 0, 1)), 0.030), HEART, 0.024)
    ice = S.shell('rime', 0.0036, 1900, follow=60)
    for x, y, d, l, w in ((0.060, neck - 0.150, (0.5, 1.0, 0.45), 0.060, 0.0140), (0.078, neck - 0.176, (0.9, 0.5, 0.60), 0.052, 0.0125), (0.070, neck - 0.215, (0.7, -0.7, 0.55), 0.044, 0.0115), (0.012, neck - 0.130, (-0.3, 1.0, 0.50), 0.040, 0.0110)):
        shard(ice, onto(S.trunk, 0.024, (x, y, 0.26), (0, 0, 1)), d, l, w, 'skin', turn=300 * x)

    # --- Below: a belt of backbone, a hip's two blades, and what the grave left of a cloak ------------------------------------------------
    f = S.shell('skirt', 0.0038, 3000, follow=40)
    y = waist + 0.018
    form = hoop(0.170, y, flare=0.40)
    n, turn = 26, lambda p: np.arctan2(p[:, 0], (p[:, 2] - 0.010) / 0.74)  # noqa: E731
    for i in range(n):
        a = 2 * np.pi * i / n
        q = V(np.sin(a) * 0.182, y - 0.004 + 0.003 * (-1) ** i, 0.010 + np.cos(a) * 0.182 * 0.74)
        f.add(ell(q, (0.0190, 0.0165, 0.0125), rot(0, np.degrees(a), 0)), BONE if i % 2 else OLD, {'spine': 0.6, 'hips': 0.4}, 0.002)
    for sg in (1, -1):
        tasset(f, form, sg, 50, 0.072, y - 0.020, y - 0.150, 0.009, BONE, OLD, ridge=0.004, point=0.070, rolled=0.0070)
        f.cut(ell(onto(form, 0.010, V(sg * 0.26, y - 0.070, 0.21), (sg * 0.77, 0, 0.6)), (0.020, 0.015, 0.020)), 0.004, PIT)
    for k, (at_, wide, lo) in enumerate(((0, 17, y - 0.31), (64, 30, y - 0.26), (-64, 30, y - 0.24), (128, 30, y - 0.32), (-128, 30, y - 0.29), (180, 24, y - 0.35))):
        def rag(p, at_=at_, wide=wide, lo=lo, k=k):
            t = (np.abs((np.degrees(turn(p)) - at_ + 180) % 360 - 180) - wide) * 0.0034
            low = lo + 0.045 * np.abs(noise(p * [1, 0.05, 1], 0.034, 3 + k)) + 0.012 * noise(p * [1, 0.2, 1], 0.012, 8)
            return np.maximum.reduce([t + 0.06 * np.maximum(0, y - 0.16 - p[:, 1]), low - p[:, 1], p[:, 1] - y + 0.004])
        f.add(plate(form, lambda p, k=k: -0.004 + 0.005 * (k % 2) + 0.0040 * np.sin(np.degrees(turn(p)) * 0.20), 0.0032, rag, (0, y - 0.15, 0), 0.44, edge=0), CLOTH2 if k % 2 else CLOTH, {'hips': 0.70, ('thigh_L' if at_ > 0 else 'thigh_R'): 0.30} if 0 < abs(at_) < 110 else 'hips', 0)
    f.within((-0.42, y - 0.38, -0.36), (0.42, y + 0.03, 0.38))

    # --- The shoulders: a cap of bone, and the winter on it ---------------------------------------------------------------------------------
    g = S.shell('shoulders', 0.0036, 4600, follow=0)
    shoulder(S, g, 0.034, ((0.44, 0.72, 0.002), (0.20, 0.50, 0.010)), BONE, OLD, ridge=0.004, rolled=0.0060)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        a0, e0 = A['arm' + sd], A['fore' + sd]
        ln = np.linalg.norm(e0 - a0)
        cap = {'clav' + sd: 0.55, 'arm' + sd: 0.45}
        lame(g, S.arm, a0, (e0 - a0) / ln, sg, -0.36 * ln, 0.27 * ln, 0.056, 0.0050, 0.0, 0.065, 0.128, 0.0070, BONE, OLD, cap, relief=lambda p: 0.0022 * noise(p, 0.040, 6) - 0.003 * np.exp(-np.abs(noise(p, 0.07, 12)) * 26))
        for x, z, l, w, lean, back in ((0.062, -0.020, 0.200, 0.0270, 0.85, -0.20), (0.030, 0.026, 0.135, 0.0215, 0.45, 0.22), (0.020, -0.062, 0.150, 0.0210, 0.42, -0.55), (0.092, 0.024, 0.100, 0.0180, 1.60, 0.20), (0.088, -0.060, 0.085, 0.0160, 1.50, -0.60)):
            q = onto(S.arm, 0.052, a0 + V(sg * x, 0.16, z), (sg * lean * 0.6, 1, z * 4))
            shard(g, q, (sg * lean, 1, back), l, w, cap, ICE if w > 0.02 else DEEP, 20 + 700 * x)
    g.within((-0.50, A['fore_L'][1] - 0.02, -0.26), (0.50, neck + 0.32, 0.23))

    # --- The helm: a skull, too large for anybody's ---------------------------------------------------------------------------------------------
    h = S.shell('skull', 0.0034, 4300, follow=0, edge=0.0015)
    K = 1.24
    o = lambda x, y_, z: V(x * K, 1.628 + (y_ + 0.004) * K, (z - 0.022) * K + 0.016)  # noqa: E731  between the eyes, z from the skull's middle
    e = lambda at, r_, R=None: ell(o(*at), V(*r_) * K, R)  # noqa: E731
    h.add(e((0, 0.036, 0.004), (0.080, 0.074, 0.100)), BONE, 'head', 0)
    h.add(e((0, 0.046, 0.060), (0.062, 0.050, 0.046)), BONE, 'head', 0.03)
    h.add(e((0, -0.030, -0.020), (0.072, 0.060, 0.072)), OLD, 'head', 0.03)
    h.add(e((0, -0.050, 0.088), (0.036, 0.034, 0.032)), BONE, 'head', 0.022)
    h.add(cone(o(0.006, 0.021, 0.115), o(0.060, 0.030, 0.090), 0.0120 * K, 0.0105 * K), BONE, 'head', 0.008, sym=True)
    h.add(cone(o(0.056, 0.024, 0.088), o(0.060, -0.018, 0.080), 0.0085 * K, 0.0090 * K), BONE, 'head', 0.007, sym=True)
    h.add(cone(o(0.024, -0.028, 0.104), o(0.060, -0.022, 0.080), 0.0110 * K, 0.0105 * K), BONE, 'head', 0.008, sym=True)
    h.add(cone(o(0, 0.010, 0.115), o(0, -0.010, 0.125), 0.0090 * K, 0.0065 * K), BONE, 'head', 0.007)
    h.cut(ell(o(0.032, -0.001, 0.112), V(0.0205, 0.0165, 0.030) * K, rot(0, 14, 16)), 0.004, PIT, sym=True)
    h.cut(ell(o(0.0066, -0.030, 0.124), V(0.0088, 0.0190, 0.030) * K, rot(0, 0, 12)), 0.0025, PIT, sym=True)
    h.cut(ell(o(0.090, 0.004, 0.050), V(0.014, 0.030, 0.030) * K), 0.012, OLD, sym=True)
    h.paint(ell(o(0.032, -0.001, 0.106), V(0.0205, 0.0165, 0.034) * K, rot(0, 14, 16)), PIT, 0.004, sym=True)
    h.paint(shift(ell(o(0, -0.05, 0.05), V(0.10, 0.05, 0.10) * K), lambda p: 0.03 * noise(p, 0.03, 3)), OLD, 0.03, 0.6)
    for pts in ([(0.020, 0.112, 0.055), (0.036, 0.092, 0.080), (0.026, 0.068, 0.100), (0.046, 0.044, 0.100)], [(-0.060, 0.090, 0.030), (-0.052, 0.070, 0.066), (-0.066, 0.052, 0.060)]):
        for a, b in zip(pts, pts[1:]):
            h.cut(cone(o(*a), o(*b), 0.0028), 0.001, PIT)
    for i in range(8):                                               # the teeth, long from the gums' going
        a = np.radians((i - 3.5) * 21)
        q = o(np.sin(a) * 0.034, -0.076, 0.079 + np.cos(a) * 0.036)
        h.add(cone(q, q - V(-0.002 * np.sin(a), 0.0230 + 0.004 * (i in (1, 6)), 0), 0.0074, 0.0042, flat=((np.sin(a), 0, np.cos(a)), 0.70)), BONE if i % 3 else OLD, 'head', 0.0012)
    low = 1.512
    h.keep(plane((0, low, 0), (0, -1, 0)), 0.003)
    inner = ell((0, 1.612, -0.006), (0.090, 0.150, 0.110))
    h.cut(Prim(lambda p: np.maximum.reduce([inner(p), p[:, 1] - 1.660, p[:, 2] - 0.066]), (0, 1.60, 0), 0.2), 0.004, PIT)
    for i, a in enumerate(np.radians((0, 24, -24, 50, -50, 80, -80, 112, -112))):
        k = (1, 0.72, 0.72, 0.92, 0.92, 0.66, 0.66, 0.80, 0.80)[i]
        q = V(np.sin(a) * 0.096, 1.700 + 0.012 * np.cos(a), 0.004 + np.cos(a) * 0.112)
        shard(h, q, (np.sin(a) * 0.42, 1, np.cos(a) * 0.34 - 0.18), 0.150 * k, 0.0185 * (0.6 + 0.4 * k), 'head', ICE if i % 2 else DEEP, 31 * i, 0.016)
    h.within((-0.19, 1.50, -0.20), (0.19, 1.90, 0.20))
    eyes = S.shell('eyes', 0.0034, 80, follow=0, kind='glow', ao=0)
    for sg in (1, -1):
        q = o(sg * 0.0315, -0.002, 0.094)
        eyes.add(ell(q, (0.0125, 0.0105, 0.0080)), CORE, 'head', 0)
        eyes.paint(ball(q + V(0, 0, 0.008), 0.0070), HEART, 0.004)

    # --- The boots: shins outside the shins ------------------------------------------------------------------------------------------------------
    b = S.shell('boots', 0.0038, 3700, follow=4, boot=True)
    ank, knee = A['foot_L'][1], A['shin_L'][1]

    aside = lambda p: np.abs(p[:, 0]) - np.interp(p[:, 1], [ank, knee], [A['foot_L'][0], A['shin_L'][0]])  # noqa: E731

    def blade(p):  # under 0 on the plate over each shin: a shoulder blade, wide above
        v = np.clip((p[:, 1] - ank - 0.030) / (knee - ank - 0.080), 0, 1)
        return np.maximum.reduce([np.abs(aside(p)) - 0.022 - 0.026 * v ** 0.8, ank + 0.030 - p[:, 1], p[:, 1] - knee + 0.052, 0.004 - p[:, 2]])

    def thick(p, y_, z):
        t = 0.0068 + 0.006 * smooth(0.0, -0.05, z) * smooth(ank + 0.12, ank + 0.26, y_) + 0.0024 * bead(((y_ - 0.35 * np.abs(z)) / 0.034) % 1 - 0.5, 0.42) * smooth(ank + 0.02, ank + 0.05, y_)
        h_ = blade(p)
        t = np.where(h_ < 0, np.maximum(t, 0.0125 + 0.0095 * np.exp(-np.abs(aside(p)) / 0.016) + 0.0016 * noise(p, 0.03, 5)), t) + 0.0040 * bead(h_, 0.0065)
        return t + 0.0034 * step(0.014 - y_)
    boots_of(S, b, thick, CLOTH2, knee - 0.050, STRAP)
    b.paint(Prim(lambda p: blade(p) - 0.005, (0, 0.3, 0.05), 0.45), BONE, 0.0015)
    b.paint(Prim(lambda p: np.abs(blade(p)) - 0.005, (0, 0.3, 0.05), 0.45), OLD, 0.002, 0.8)
    for sg, sd in ((1, '_L'), (-1, '_R')):
        hold = {'shin' + sd: 0.6, 'thigh' + sd: 0.4}
        k, a = A['shin' + sd] + V(0, 0.006, 0.044), A['foot' + sd]
        for y_, half_ in ((ank + 0.075, 0.010), (knee - 0.105, 0.010)):
            b.add(band(lambda p: S.m.plain(9)(p) - 0.029 - 0.010 * (p[:, 2] > 0.02), V(np.interp(y_, [ank, knee], [a[0], k[0]]), y_, 0.0), (0, 1, 0.12), half_, 0.0060, reach=0.13), STRAP, 'shin' + sd, 0.001)
        b.add(ell(k + V(0, 0, 0.014), (0.058, 0.062, 0.044), rot(8)), BONE, hold, 0.004)
        b.add(cone(k + V(0, 0.030, 0.040), k + V(0, -0.036, 0.052), 0.013, 0.017), OLD, hold, 0.012)
        for x, d, l, w in ((0.020, (0.5, 1.1, 0.35), 0.075, 0.0150), (0.044, (1.2, 0.8, 0.10), 0.062, 0.0130), (-0.012, (-0.3, 1.1, 0.50), 0.050, 0.0115)):
            shard(b, k + V(sg * x, 0.040 - 0.3 * abs(x), 0.030), (sg * d[0], d[1], d[2]), l, w, hold, ICE if w > 0.012 else DEEP, 400 * x)
        toe = V(a[0] + sg * 0.012, 0.040, 0.105)
        for x in (-0.030, -0.010, 0.010, 0.030):                     # and a foot's on the foot
            curved(b, [toe + V(x * 0.7, 0.038, -0.050), toe + V(x, 0.016, 0.0), toe + V(x * 1.25, -0.002, 0.042), toe + V(x * 1.3, -0.026, 0.064)], [0.0070, 0.0080, 0.0085, 0.0035], BONE if x > 0 else OLD, 'skin', 0.003, 9)
    b.within((-0.36, -0.02, -0.16), (0.36, knee + 0.15, 0.29))

    # --- The shield: the lake's own ice, in a hand's bones -------------------------------------------------------------------------------------------
    s = S.shell('shield', 0.0040, 4100, follow=0, edge=0.0018)
    shape = face([(0, 0.355), (0.060, 0.262), (0.118, 0.300), (0.150, 0.206), (0.212, 0.212), (0.196, 0.060), (0.226, -0.030), (0.130, -0.205), (0.072, -0.285), (0.010, -0.410), (-0.062, -0.270), (-0.140, -0.190), (-0.222, -0.010), (-0.190, 0.085), (-0.206, 0.236), (-0.142, 0.212), (-0.096, 0.312), (-0.048, 0.258)])
    bow = 0.056
    u = lambda p: np.stack([-(p[:, 2] - SHIELD[2]), p[:, 1] - SHIELD[1]], 1)  # noqa: E731
    slab = board(shape, bow, 0.0085)
    deep = lambda p: p[:, 0] - SHIELD[0] + bow * (u(p)[:, 0] / 0.25) ** 2  # noqa: E731
    s.add(Prim(lambda p: slab(p) - (0.004 + facets(p, 0.105, 0.30, 3)) * step(deep(p), 0.004), SHIELD, 0.62), DEEP, 'shield', 0)
    s.paint(Prim(lambda p: 0.0045 - facets(p, 0.105, 0.30, 3), SHIELD, 0.5), ICE, 0.006)
    s.paint(Prim(lambda p: -shape(u(p)) - 0.012, SHIELD, 0.5), FROST, 0.020, 0.85)
    palm = [(-0.052, -0.200), (-0.026, -0.215), (0.002, -0.218), (0.030, -0.210)]
    for i, (root, bend_, end) in enumerate(zip(palm, ((-0.128, 0.000), (-0.054, 0.045), (0.026, 0.055), (0.104, 0.020)), ((-0.148, 0.150), (-0.050, 0.225), (0.042, 0.232), (0.140, 0.165)))):
        for (a, b_), w in (((root, V(*root) * 0.45 + V(*bend_) * 0.55), 0.0125), ((V(*root) * 0.45 + V(*bend_) * 0.55, V(*bend_) * 0.45 + V(*end) * 0.55), 0.0110), ((V(*bend_) * 0.45 + V(*end) * 0.55, end), 0.0095)):
            p0, p1 = [on_board(q, bow, out=0.0165) for q in (a, b_)]
            curved(s, [p0, (p0 + p1) / 2 + V(0.006, 0, 0), p1], [w * 1.35, w * 0.80, w * 1.30], BONE if i % 2 else OLD, 'shield', 0.003, 8)
        q = on_board(end, bow, out=0.0165)
        s.add(cone(q, q + V(-0.010, 0.036 * (1 if i in (1, 2) else 0.8), -0.004 * (i - 1.5)), 0.0110, 0.0022), OLD, 'shield', 0.003)
    p0, p1, p2 = [on_board(q, bow, out=0.0165) for q in ((0.046, -0.205), (0.128, -0.150), (0.168, -0.070))]   # the thumb
    curved(s, [p0, p1], [0.0150, 0.0095, 0.0140], BONE, 'shield', 0.003, 7)
    curved(s, [p1, p2], [0.0125, 0.0080, 0.0030], BONE, 'shield', 0.003, 7)
    for x, y_ in ((-0.030, -0.245), (0.000, -0.252), (0.028, -0.246), (-0.014, -0.268), (0.014, -0.270)):
        s.add(ell(on_board((x, y_), bow, out=0.0150), (0.0120, 0.0140, 0.0155)), OLD, 'shield', 0.003)
    lining(s, shape, bow, HIDE)
    straps(S, s, STRAP, bow)
    s.within(SHIELD - V(0.16, 0.44, 0.26), SHIELD + V(0.09, 0.38, 0.26))
    return Character('armour-pale', S.rig, sh, [], scale=1.0, lift=0.0)


FINE = {'*': 0.7}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 2050
MATTER = {BONE: 'bone', OLD: 'bone', PIT: 'leather', CLOTH: 'cloth', CLOTH2: 'cloth', ICE: 'gem', DEEP: 'gem', FROST: 'gem', STRAP: 'leather', HIDE: 'leather', CORE: 'smooth', HEART: 'smooth', '*': 'bone'}
