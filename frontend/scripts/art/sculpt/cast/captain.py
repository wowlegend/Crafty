"""The old captain at the cove (missions/maps): broad as a barrel, a tricorne cocked over one eye, a sea-blue coat gone pale at the
seams, a grey beard down to his sash and a peg where his right leg was. He stands on a stick, breathes, and talks with his
free hand. He goes nowhere: idle, joy (his talk, played for as long as he speaks) and wave are all the clips he has."""
from _settler import *  # noqa: F403
from build import Character

SKIN, BLUSH, COAT, COAT_D, TRIM, SHIRT, SASH = '#E2A27C', '#CF6A4E', '#2F6A98', '#214D74', '#E6B347', '#F2E6CA', '#C83F2E'
HAT, HAT_D, BEARD, BEARD_D, TROUSER, BOOT, BOOT_D, WOOD, BRASS, PLUME = '#3E3A56', '#2E2A42', '#DAD7D0', '#B4B0AC', '#8C7558', '#6B4530', '#4A2E22', '#A97B4C', '#E3AC3E', '#E0503A'


def tricorne(c, R, r0, r1, up, thick):
    """A brim of felt turned up on three sides; its points look forward and back over each shoulder."""
    c = V(c)

    def f(p):
        q = (p - c) @ R
        th = np.arctan2(q[:, 0], q[:, 2])
        fold = 0.5 - 0.5 * np.cos(3 * th)                                   # 0 on a point, 1 in the middle of a turned-up side
        edge = r1 * (1 - 0.27 * fold ** 0.8)
        rad = np.hypot(q[:, 0], q[:, 2])
        u = np.clip((rad - r0) / (edge - r0), 0, 1.25)
        h = up * fold ** 0.75 * u ** 1.25 - 0.018 * (1 - fold) * u ** 2
        a, b = np.abs(q[:, 1] - h) * (0.62 + 0.38 * (1 - fold)) - thick, rad - edge
        return (np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - 0.005) * 0.62
    return Prim(f, c + V(0, up / 2, 0), r1 * 1.25)


def rim(c, R, r0, r1, up, out=0.0):
    """The line of that brim's edge, for its gold."""
    pts = []
    for a in np.linspace(0, 2 * np.pi, 73):
        fold = 0.5 - 0.5 * np.cos(3 * a)
        e = r1 * (1 - 0.27 * fold ** 0.8) + out
        pts.append(V(c) + R @ V(np.sin(a) * e, up * fold ** 0.75 - 0.018 * (1 - fold), np.cos(a) * e))
    return pts


def make():
    r = settler_rig(hips=0.76, chest=1.05, neck=1.235, head=1.30, shoulder=0.222, elbow=(0.360, 0.985), wrist=(0.455, 0.775), hip=0.098, knee=0.42)
    r.joint('hat', 'head', r.at('head') + V(0, 0.27, -0.03))
    r.joint('stick', 'hand_R', (-0.50, 0.88, 0.26))
    r.chain('beard', 'head', [(0, 1.315, 0.130), (0, 1.200, 0.170), (0, 1.085, 0.190)], spring=(0.30, 0.25, 5))
    r.chain('tail', 'head', [(0, 1.36, -0.15), (0.02, 1.24, -0.185)], spring=(0.3, 0.25, 5))
    hd = Head(r, SKIN, BLUSH, 820, nose=1.62, jaw=1.06, wide=1.05, shade=0.35)
    a = hd.at
    sh = [hd.shell, *hd.face(BEARD, smile=((-0.036, 0.046), (0.002, 0.034), (0.044, 0.050)), eye=1.06, brow_r=0.002, brow_y=0.214, gasp=0.040)]
    w_ = Shell('brows', 0.0062, 200, 'face', soft=0.006, ao=0.3, edge=0.003)
    for s in (1, -1):      # kind ones: high in the middle, down at the ends, and past them
        for y1, y2, y3, q in ((0.222, 0.224, 0.196, 0.0165), (0.231, 0.236, 0.214, 0.0115)):
            hd.line(w_, [(s * 0.028, y1), (s * 0.072, y2), (s * 0.122, y3)], (q * 0.75, q, 0.004), BEARD, 'brows', 0.003)
    sh.append(w_)

    b = Shell('beard', 0.0095, 1150, soft=0.045, edge=0.010, ao=0.75)
    b.add(cone(a(0, 0.020, 0.080), a(0, -0.13, 0.135), 0.088, 0.092, flat=((0, 0, 1), 0.66)), BEARD_D, {'head': 0.5, 'beard0': 0.5}, 0.03)
    b.add(cone(a(0, -0.12, 0.140), a(0.01, -0.275, 0.165), 0.092, 0.040, flat=((0, 0, 1), 0.55)), BEARD_D, {'beard0': 0.4, 'beard1': 0.6}, 0.03)
    for x, y0, z0, mid, tip, q, c in ((0.0, 0.012, 0.118, (0.004, -0.15, 0.205), (0.020, -0.36, 0.198), 0.054, BEARD), (0.058, 0.026, 0.108, (0.080, -0.13, 0.186), (0.060, -0.30, 0.190), 0.050, BEARD_D), (-0.058, 0.026, 0.108, (-0.078, -0.13, 0.186), (-0.052, -0.31, 0.190), 0.050, BEARD_D),
                                      (0.104, 0.062, 0.076, (0.138, -0.08, 0.146), (0.116, -0.22, 0.160), 0.048, BEARD), (-0.104, 0.062, 0.076, (-0.136, -0.08, 0.146), (-0.110, -0.23, 0.160), 0.048, BEARD), (0.136, 0.120, 0.035, (0.158, 0.02, 0.080), (0.160, -0.10, 0.100), 0.036, BEARD_D), (-0.136, 0.120, 0.035, (-0.158, 0.02, 0.080), (-0.160, -0.11, 0.100), 0.036, BEARD_D)):
        s_ = np.sign(x) or 1
        P = bezier([a(x, y0, z0), a(*mid), (a(*mid) + a(*tip)) / 2 - V(s_ * 0.022, 0, 0.006), a(*tip)], 9)
        w = np.interp(np.linspace(0, 1, 10), [0, 0.35, 0.7, 1], [q * 0.5, q, q * 0.85, 0.005])
        for i in range(9):
            b.add(cone(P[i], P[i + 1], w[i], w[i + 1]), c, 'head' if i < 3 else 'beard0' if i < 5 else 'beard1' if i < 7 else 'beard2', 0.012)
    sh.append(b)
    t = Shell('moustache', 0.0072, 460, soft=0.03, light=0.7, ao=0.6)
    for s in (1, -1):
        t.add(curve([a(s * 0.002, 0.086, 0.168), a(s * 0.050, 0.074, 0.172), a(s * 0.108, 0.034, 0.142), a(s * 0.158, 0.050 if s > 0 else 0.036, 0.112)], (0.020, 0.030, 0.024, 0.004), 9), BEARD, 'head', 0.012)
        t.add(curve([a(s * 0.150, 0.215, 0.026), a(s * 0.160, 0.165, 0.030), a(s * 0.150, 0.095, 0.040)], (0.024, 0.028, 0.020), 6), BEARD, 'head', 0.012)
    t.add(curve([a(0.120, 0.18, -0.080), a(0, 0.13, -0.142), a(-0.120, 0.18, -0.080)], (0.052, 0.058, 0.052), 6), BEARD_D, 'head', 0.02)
    t.add(curve([a(0, 0.075, -0.150), a(0.012, -0.02, -0.178), a(0.022, -0.155, -0.178)], (0.036, 0.040, 0.008), 7), BEARD_D, {'tail0': 0.5, 'tail1': 0.5}, 0.015)
    t.add(torus(a(0.006, 0.045, -0.165), 0.028, 0.012, axis=(0, 1, 0.2)), SASH, 'tail0', 0)
    sh.append(t)

    tilt = rot(-7, 0, -9)
    c = a(0.0, 0.246, -0.012)
    up = tilt @ V(0, 1, 0)
    h = Shell('hat', 0.0095, 1050, soft=0.03, edge=0.006)
    h.add(tricorne(c, tilt, 0.135, 0.335, 0.150, 0.011), HAT, 'hat', 0.02)
    h.add(cone(c, c + up * 0.10, 0.158, 0.128), HAT, 'hat', 0.03)
    h.add(ell(c + up * 0.095, (0.132, 0.060, 0.132), tilt), HAT, 'hat', 0.03)
    h.cut(ell(c - up * 0.055, (0.148, 0.085, 0.150), tilt), 0.01, HAT_D)
    sh.append(h)
    g = Shell('gold', 0.0066, 760, soft=0.02, edge=0.003)
    g.add(curve(rim(c, tilt, 0.135, 0.335, 0.150, 0.004), [0.0125], 84), TRIM, 'hat', 0)
    ck = c + tilt @ V(-0.150, 0.105, 0.225)
    g.add(ell(ck, (0.034, 0.034, 0.014), tilt @ rot(-34, -36, 0)), BRASS, 'hat', 0)
    sh.append(g)
    pl = Shell('plume', 0.0072, 300, soft=0.02)
    P = bezier([ck + V(0, 0, -0.01), ck + tilt @ V(-0.050, 0.13, -0.06), ck + tilt @ V(-0.120, 0.20, -0.22), ck + tilt @ V(-0.170, 0.11, -0.37)], 9)
    for i in range(9):
        w = 0.052 * np.sin(np.pi * min(1, (i + 0.9) / 9.6)) ** 0.7 + 0.004
        pl.add(cone(P[i], P[i + 1], w, 0.052 * np.sin(np.pi * min(1, (i + 1.9) / 10.2)) ** 0.7 + 0.004, flat=(tilt @ V(0.8, 0.2, 0.5), 0.34)), PLUME, 'hat', 0.008)
    sh.append(pl)

    # A shirt over a barrel of a chest, and the sash that holds it all in.
    s = Shell('shirt', 0.011, 420, soft=0.055)
    s.add(ell((0, 1.09, 0.0), (0.180, 0.150, 0.135)), SHIRT, 'chest', 0.05)
    s.add(ell((0, 0.915, 0.045), (0.182, 0.165, 0.150)), SHIRT, 'spine', 0.06)
    s.add(torus((0, 1.225, 0.02), 0.075, 0.030, axis=(0, 1, 0.3)), SHIRT, 'chest', 0.02)
    sh.append(s)
    under = Shell('body')
    under.ops = list(s.ops)
    sa = Shell('sash', 0.0085, 460, soft=0.05)
    waist = {'hips': 0.5, 'spine': 0.5}
    sa.add(hug([under], 0.022, Prim(lambda p: np.abs(p[:, 1] - 0.840 - 0.012 * np.sin(p[:, 0] * 16)) - 0.044, (0, 0.84, 0), 0.4), 0.02), SASH, waist, 0)
    sa.add(curve([(0.110, 0.835, 0.155), (0.135, 0.745, 0.175), (0.125, 0.640, 0.165)], (0.028, 0.042, 0.050), 6, flat=((0, 0, 1), 0.45)), SASH, {'hips': 0.8, 'thigh_L': 0.2}, 0.01)
    sa.add(curve([(0.085, 0.835, 0.165), (0.080, 0.750, 0.190), (0.055, 0.675, 0.182)], (0.024, 0.036, 0.040), 6, flat=((0, 0, 1), 0.45)), SASH, {'hips': 0.8, 'thigh_L': 0.2}, 0.01)
    sa.add(ball((0.100, 0.840, 0.168), 0.034), SASH, waist, 0.01)
    sh.append(sa)
    bk = Shell('brass', 0.0062, 420, soft=0.02, edge=0.003)
    bk.add(torus((-0.012, 0.842, 0.206), 0.036, 0.0095, axis=(0, 0.1, 1)), BRASS, waist, 0)

    # The coat: open down the front, wide skirts, collar and cuffs turned back.
    form = Shell('coat form')
    form.add(ell((0, 1.095, -0.012), (0.206, 0.158, 0.146)), COAT, 'chest', 0.05)
    form.add(ell((0, 0.93, 0.018), (0.206, 0.160, 0.166)), COAT, 'spine', 0.06)
    form.add(cone((0.05, 1.198, -0.012), (0.214, 1.168, 0.0), 0.070, 0.078), COAT, 'chest', 0.05, sym=True)
    form.add(cone((0, 0.84, -0.004), (0, 0.40, -0.018), 0.176, 0.268, flat=((0, 0, 1), 0.86)), COAT, 'hips', 0.05)
    fold = lambda p: 0.013 * np.cos(np.arctan2(p[:, 0], -p[:, 2]) * 9) * np.clip((0.86 - p[:, 1]) / 0.4, 0, 1)
    wall = hollow(Prim(lambda p: form.field(p) + fold(p), (0, 0.80, 0), 0.62), 0.024)

    def cutaway(p):
        x, y, z = p.T
        open_ = 0.050 + 0.30 * np.clip(0.80 - y, 0, 1) + 0.16 * np.clip(y - 1.02, 0, 1)          # wider at the skirts and the throat
        slot = np.where(z > 0, open_ - np.abs(x), -9)
        vent = np.where((z < 0) & (y < 0.66), 0.012 + 0.10 * (0.66 - y) - np.abs(x), -9)
        return np.maximum(np.maximum(np.maximum(slot, vent), 0.415 + 0.012 * np.cos(x * 30) - y), y - 1.262) * 0.7
    ct = Coat('coat', 0.0105, 2050, edge=0.008)
    ct.add(Prim(lambda p: np.maximum(wall(p), cutaway(p)), wall.centre, wall.radius), COAT, 'chest', 0)
    ct.add(cone((0.222, 1.165, 0.0), (0.352, 0.992, -0.004), 0.080, 0.074), COAT, 'arm_L', 0.03, sym=True)
    ct.add(cone((0.360, 0.985, -0.005), (0.430, 0.832, 0.010), 0.072, 0.074), COAT, 'fore_L', 0.02, sym=True)
    ct.paint(Prim(lambda p: np.abs(form.field(p) + fold(p)) - 0.0 + 0.013 * 0 + np.where(form.field(p) + fold(p) < -0.004, -0.02, 0.02), (0, 0.8, 0), 2), COAT_D, 0.004, 1.0)
    sh.append(ct)
    tr = Coat('trim', 0.0068, 1700, soft=0.03, edge=0.003)
    edge_ = lambda lo, hi: Prim(lambda p: np.maximum(np.maximum(np.abs(form.field(p) + fold(p) - 0.004) - 0.011, np.abs(cutaway(p) / 0.7 + 0.013) - 0.011), np.maximum(lo - p[:, 1], p[:, 1] - hi)) * 0.8, (0, 0.80, 0), 0.62)
    tr.add(edge_(0.40, 1.20), TRIM, 'chest', 0)
    f = (r.at('hand_L') - r.at('fore_L')) / np.linalg.norm(r.at('hand_L') - r.at('fore_L'))
    for u, q, c_, k in ((0.076, 0.080, COAT_D, 0.030), (0.040, 0.092, TRIM, 0.011), (0.112, 0.082, TRIM, 0.009)):
        tr.add(torus(r.at('hand_L') - f * u, q - k * 0.6, k, axis=f), c_, 'fore_L', 0.004, sym=True)
    tr.add(curve([(0.150, 1.222, -0.045), (0.120, 1.300, -0.085), (0, 1.325, -0.118), (-0.120, 1.300, -0.085), (-0.150, 1.222, -0.045)], (0.030, 0.040, 0.040, 0.040, 0.030), 12, flat=((0, 1, 0.2), 1.0)), COAT_D, 'chest', 0.02)
    tr.add(cone((0.225, 1.232, 0.0), (0.270, 1.208, 0.0), 0.050, 0.060, flat=((0.45, 1, 0), 0.42)), TRIM, 'chest', 0.01, sym=True)
    sh.append(tr)
    for y in (1.08, 0.985, 0.885, 0.70, 0.60):
        for sg in (1, -1):
            x = sg * (0.050 + 0.30 * max(0, 0.80 - y) + 0.16 * max(0, y - 1.02) + 0.045)
            z = np.linspace(0.40, 0.0, 400)
            p = np.stack([np.full(400, x), np.full(400, y), z], 1)
            i = int(np.argmax(form.field(p) < 0.008))
            bk.add(ball((x, y, z[i]), 0.0165), BRASS, 'chest' if y > 1.0 else 'spine' if y > 0.80 else 'hips', 0)
    sh.append(bk)

    limb = Shell('hands', 0.0078, 900, soft=0.024)
    hands(limb, r, SKIN, thick=1.12)
    sh.append(limb)
    leg = Shell('trousers', 0.011, 420, soft=0.045)
    leg.add(ell((0, 0.775, 0.0), (0.160, 0.090, 0.128)), TROUSER, 'hips', 0.03)
    leg.add(cone((0.094, 0.74, 0), (0.110, 0.42, 0.012), 0.094, 0.076), TROUSER, 'thigh_L', 0.03, sym=True)
    leg.add(cone((0.110, 0.42, 0.012), (0.114, 0.33, 0.006), 0.076, 0.078), TROUSER, 'shin_L', 0.02)
    leg.add(cone((-0.110, 0.42, 0.012), (-0.112, 0.35, 0.006), 0.076, 0.070), TROUSER, 'shin_R', 0.02)
    sh.append(leg)
    boot = Shell('boots', 0.0095, 620, soft=0.02)
    boot.add(cone((0.114, 0.36, 0.0), (0.117, 0.11, -0.012), 0.082, 0.062), BOOT, 'shin_L', 0.02)
    boot.add(torus((0.114, 0.350, 0.0), 0.078, 0.026), BOOT_D, 'shin_L', 0.006)
    boot.add(cone((0.117, 0.060, -0.045), (0.128, 0.052, 0.125), 0.060, 0.058), BOOT, 'foot_L', 0.03)
    boot.keep(plane((0, 0.003, 0), (0, -1, 0)), 0.006)
    boot.paint(box((0.12, 0.0, 0.04), (0.2, 0.022, 0.4), 0.005), BOOT_D, 0.006)
    sh.append(boot)
    peg = Shell('peg', 0.0085, 260, soft=0.02, edge=0.004)
    peg.add(cone((-0.112, 0.375, 0.006), (-0.113, 0.300, 0.004), 0.074, 0.058), BOOT_D, 'shin_R', 0)
    peg.add(cone((-0.113, 0.310, 0.004), (-0.117, 0.090, -0.006), 0.044, 0.030), WOOD, 'shin_R', 0.01)
    peg.add(cone((-0.117, 0.110, -0.006), (-0.118, 0.012, -0.010), 0.031, 0.029), WOOD, 'foot_R', 0.01)
    peg.add(torus((-0.1135, 0.272, 0.004), 0.040, 0.011), BRASS, 'shin_R', 0)
    peg.add(torus((-0.118, 0.022, -0.010), 0.026, 0.011), BRASS, 'foot_R', 0)
    sh.append(peg)
    st = Shell('stick', 0.0082, 260, soft=0.02, edge=0.004)
    k = r.at('stick')
    st.add(curve([k + V(0, 0.055, 0), k + V(0.012, -0.28, 0.006), k + V(-0.008, -0.58, 0), k + V(0, -0.865, 0)], (0.026, 0.021, 0.022, 0.017), 8), WOOD, 'stick', 0)
    st.add(ell(k + V(0, 0.080, 0), (0.044, 0.038, 0.044)), WOOD, 'stick', 0.02)
    st.add(torus(k + V(0, 0.030, 0), 0.024, 0.009), BRASS, 'stick', 0)
    st.add(cone(k + V(0, -0.83, 0), k + V(0, -0.872, 0), 0.023, 0.021), BRASS, 'stick', 0)
    sh.append(st)

    # --- How he moves -------------------------------------------------------------------------------------------------
    TOP = 0.875
    LEAN, FOOT = V(0.05, 1, -0.05) / np.linalg.norm(V(0.05, 1, -0.05)), V(-0.47, 0, 0.29)

    def bear(k_=1.0):
        return Pose(r).rot('spine', 2 * k_).rot('chest', 4 * k_).rot('neck', 5 * k_).rot('head', -9 * k_)

    def lean_on(p):
        s_ = LEAN / np.linalg.norm(LEAN)
        grip(p, '_R', FOOT + s_ * TOP, s_, (0.55, 0, 1), pole=(1.0, -0.4, -0.7))
        return place(p, 'stick', FOOT + s_ * TOP, along(s_, (-0.35, 0, 1)))

    HIP_L, AKIMBO = V(0.268, 0.870, 0.105), (1, 0.1, -0.35)
    ON_HIP = aim(r, '_L', (-0.35, -1, 0.45), (-1, 0.2, -0.2))

    def rest(p, t_, amp=1.0):
        b_ = wave(t_, 1)
        p.move('hips', x=-0.020 + 0.012 * wave(t_, 1, 0.2) * amp, y=-0.014 + 0.004 * b_).rot('hips', 0, -3, -2.5 + 1.1 * wave(t_, 1, 0.2) * amp)
        p.rot('spine', -1.2 * b_, 0, 2.4).rot('chest', -2.0 * b_, 3, 1)
        return b_

    def idle(t_):
        p = bear()
        b_ = rest(p, t_)
        look = keys(t_, (0, 0), (0.18, 0), (0.32, 26), (0.54, 26), (0.68, -10), (0.86, -10), (0.96, 0), (1, 0))      # out to sea, and back
        p.rot('head', 2.0 * wave(t_, 2, 0.1) - 0.14 * abs(look), look, 3 + 2.5 * wave(t_, 1, 0.1))
        p.rot('hat', 1.2 * wave(t_, 1, 0.3))
        express(p, shut=blink(t_, 0.10, 0.60, 0.64), brows=keys(t_, (0.30, 0), (0.36, 1), (0.52, 1), (0.60, 0)))
        stand(r, p, 0.03, 12)
        lean_on(p)
        return reach_body(p, '_L', HIP_L + V(0, 0.004 * b_, 0), AKIMBO, ON_HIP)

    def talk(t_):
        # He sets the scene with an open palm, points out to sea, brings it back in a fist to his chest, and laughs at the end.
        p = bear(0.6)
        rest(p, t_, 1.5)
        A = keys(t_, (0, 0), (0.12, 1, ease_out), (0.30, 1), (0.42, 0), (1, 0))
        B = keys(t_, (0.30, 0), (0.44, 1, lambda u: back(u, 1.4)), (0.62, 1), (0.74, 0))
        C = keys(t_, (0.62, 0), (0.76, 1, ease_out), (0.92, 1), (1, 0))
        D = max(0.0, 1 - A - B - C)
        p.rot('chest', -3 * A - 2 * B + 4 * C, 9 * A + 16 * B - 6 * C, 3 * B).rot('head', -4 * B + 3 * np.sin(6 * np.pi * t_), 6 * A + 20 * B - 6 * C, 5 * np.sin(4 * np.pi * t_))
        p.rot('hat', 2 * np.sin(6 * np.pi * t_ + 0.5))
        said = float(np.sin(2 * np.pi * t_ * 9) + 0.6 * np.sin(2 * np.pi * t_ * 14 + 1) > 0.1)
        express(p, shut=float(0.80 < t_ < 0.93) or blink(t_, 0.20, 0.50), gasp=said, brows=float(A > 0.5 or B > 0.5))
        stand(r, p, 0.03, 12)
        lean_on(p)
        CR = np.eye(3)
        spots = ((A, V(0.40, 1.02 + 0.03 * np.sin(8 * np.pi * t_), 0.32), aim(r, '_L', (0.5, 0.15, 1), (0.1, 1, 0.1))), (B, V(0.62, 1.22, 0.20), aim(r, '_L', (1, 0.12, 0.35), (0, -1, 0.1))),
                 (C, V(0.10, 1.02 + 0.02 * np.sin(12 * np.pi * t_), 0.30), aim(r, '_L', (-1, 0.25, 0.15), (0, 0.1, -1))), (D, HIP_L, ON_HIP))
        at = sum(w * q for w, q, _ in spots)
        best = max(spots, key=lambda q: q[0])
        q = sum(w * R_ for w, _, R_ in spots)
        u_, _, v_ = np.linalg.svd(q)
        R_ = u_ @ np.diag([1, 1, np.linalg.det(u_ @ v_)]) @ v_
        reach_body(p, '_L', at + V(0.05, 0, 0.05) * (1 - best[0]) * 2, (1, -0.5, -0.5), CR @ R_)
        return unfold(p, '_L', float(np.clip(A + 0.5 * B, 0, 1)))

    def greet(t_):
        w = keys(t_, (0, 0), (0.22, 1, lambda u: back(u, 1.6)), (0.76, 1), (1, 0))
        p = bear(1 - 0.5 * w)
        rest(p, 0.0)
        p.rot('spine', -2 * w).rot('chest', -3 * w, 6 * w, -4 * w).rot('head', -3 * w, 6 * w, 4 + 5 * w)
        express(p, shut=float(0.34 < t_ < 0.62), brows=w)
        stand(r, p, 0.03, 12)
        lean_on(p)
        a_ = np.sin(2 * np.pi * 3.0 * (t_ - 0.2)) * w
        CR, cp = p.world('chest')
        low, high = cp + CR @ (HIP_L - r.at('chest')), cp + CR @ (V(0.45 + 0.05 * a_, 1.46, 0.12) - r.at('chest'))
        unfold(p, '_L', w)
        return arm(p, '_L', low * (1 - w) + high * w + V(0.18, 0, 0.12) * np.sin(np.pi * np.clip(w, 0, 1)), CR @ V(1, -0.5 * w + 0.1, -0.35), CR @ (ON_HIP if w < 0.5 else aim(r, '_L', (0.15 - 0.42 * a_, 1, 0.05), (0.1, 0, 1))))

    clips = [bake(r, 'idle', 5.0, idle, True), bake(r, 'joy', 4.4, talk, True), bake(r, 'wave', 1.6, greet)]
    return Character('captain', r, sh, clips, scale=1.36, lift=0.0)


class Coat(Shell):
    """The coat hangs from the shoulders, turns with the hips, and its skirts go a little with each leg."""

    def attributes(self, p, bones):
        c, W0 = super().attributes(p, bones)
        ix, y, x = bones.index, p[:, 1], p[:, 0]
        arms_ = W0[:, [ix(b) for b in ('arm_L', 'arm_R', 'fore_L', 'fore_R')]].sum(1)
        W = np.zeros_like(W0)
        up = ease(np.clip((y - 0.90) / 0.16, 0, 1))
        low = ease(np.clip((0.86 - y) / 0.10, 0, 1))
        leg = 0.42 * np.clip((0.74 - y) / 0.3, 0, 1)
        side = np.clip(x / 0.16 * 0.5 + 0.5, 0, 1)
        W[:, ix('chest')], W[:, ix('spine')], W[:, ix('hips')] = up, (1 - up) * (1 - low), low * (1 - leg)
        W[:, ix('thigh_L')], W[:, ix('thigh_R')] = low * leg * side, low * leg * (1 - side)
        W = W * (1 - arms_)[:, None]
        for b_ in ('arm_L', 'arm_R', 'fore_L', 'fore_R'):
            W[:, ix(b_)] += W0[:, ix(b_)]
        return c, W / W.sum(1, keepdims=True)


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', BLUSH: 'skin', COAT: 'cloth', COAT_D: 'cloth', TRIM: 'metal', SHIRT: 'cloth', SASH: 'cloth', HAT: 'leather', HAT_D: 'leather', BEARD: 'hair', BEARD_D: 'hair', TROUSER: 'cloth', BOOT: 'leather', BOOT_D: 'leather', WOOD: 'bark', BRASS: 'metal', PLUME: 'hair', '*': 'smooth'}
