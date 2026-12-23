"""A Settler (mob type villager), the farmer: a long, stooped, good-natured man under a straw hat as wide as his
shoulders. A soup-strainer moustache, a small round belly behind his braces, trousers rolled for the wet field, and a
hoe he leans on, shoulders, runs with and never quite lets go of."""
from _settler import *  # noqa: F403
from build import Character

SKIN, BLUSH, SHIRT, SHIRT_D, TROUSER, CUFF = '#E8AE84', '#D67458', '#EEE0BE', '#CDB98F', '#4C6A9C', '#8FA9CC'
STRAW, STRAW_D, BAND, SCARF, HAIR, LEATHER, WOOD, IRON = '#E9C468', '#B98A3C', '#8C4A34', '#C9502F', '#7A5236', '#7A4C32', '#A97B4C', '#8C949C'


def brim(c, R, r0, r1, droop, thick):
    """A hat's brim, its edge uneven and dipping over the ears."""
    c = V(c)

    def f(p):
        q = (p - c) @ R
        rad, th = np.hypot(q[:, 0], q[:, 2] * 0.96), np.arctan2(q[:, 0], q[:, 2])
        u = np.clip((rad - r0) / (r1 - r0), 0, 1.2)
        h = -droop * u ** 1.6 * (1 - 0.60 * np.cos(2 * th + 0.4)) + 0.012 * u * np.sin(3 * th + 1)
        edge = r1 * (1 + 0.022 * np.sin(5 * th) + 0.012 * np.sin(9 * th + 1))
        a, b = np.abs(q[:, 1] - h) - thick, rad - edge
        return (np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - 0.005) * 0.8
    return Prim(f, c, r1 * 1.15)


def make():
    r = settler_rig(hips=0.78, chest=1.06, neck=1.25, head=1.33, shoulder=0.178, elbow=(0.300, 0.985), wrist=(0.385, 0.77), hip=0.085, knee=0.435)
    r.joint('hat', 'head', r.at('head') + V(0, 0.27, -0.03))
    r.joint('hoe', 'hand_R', (-0.42, 0.985, 0.27))
    r.chain('scarf', 'chest', [(0.03, 1.21, 0.115), (0.04, 1.14, 0.145)], spring=(0.3, 0.25, 6))
    hd = Head(r, SKIN, BLUSH, 860, nose=1.45, jaw=0.92, wide=0.95, shade=0.25)
    a = hd.at
    sh = [hd.shell, *hd.face(HAIR, smile=((-0.034, 0.036), (0.004, 0.026), (0.040, 0.038)), brow_r=0.014, brow_y=0.222, gasp=0.026)]

    tash = Shell('moustache', 0.007, 360, soft=0.03, light=0.7, ao=0.7)
    for s in (1, -1):
        tash.add(curve([a(0.0, 0.082, 0.156), a(s * 0.042, 0.072, 0.158), a(s * 0.082, 0.042, 0.128), a(s * 0.100, 0.046, 0.108)], (0.021, 0.026, 0.018, 0.004), 8), HAIR, 'head', 0.012)
        tash.add(curve([a(s * 0.138, 0.215, 0.030), a(s * 0.150, 0.165, 0.032), a(s * 0.140, 0.105, 0.040)], (0.020, 0.022, 0.006), 5), HAIR, 'head', 0.01)
    tash.add(curve([a(0.10, 0.17, -0.085), a(0, 0.13, -0.135), a(-0.10, 0.17, -0.085)], (0.045, 0.050, 0.045), 6), HAIR, 'head', 0.02)
    tash.add(curve([a(-0.03, 0.060, 0.155), a(-0.075, 0.050, 0.215), a(-0.125, 0.062, 0.26)], (0.0065, 0.006, 0.006), 5), STRAW, 'head', 0)     # a stalk to chew
    tash.add(ell(a(-0.142, 0.067, 0.276), (0.012, 0.011, 0.024), rot(0, -48, 0)), STRAW, 'head', 0.004)
    sh.append(tash)

    tilt = rot(-19, 0, -6)
    c = a(0.0, 0.232, -0.02)
    hat = Shell('hat', 0.0095, 780, soft=0.03, edge=0.006)
    up = tilt @ V(0, 1, 0)
    hat.add(brim(c, tilt, 0.13, 0.325, 0.055, 0.0105), STRAW, 'hat', 0.02)
    hat.add(cone(c + up * 0.0, c + up * 0.105, 0.152, 0.118), STRAW, 'hat', 0.03)
    hat.cut(ell(c + up * 0.235 + tilt @ V(0, 0, 0.02), (0.045, 0.040, 0.12), tilt), 0.05)
    hat.cut(ell(c - up * 0.055, (0.140, 0.085, 0.142), tilt), 0.01, STRAW_D)
    hat.paint(torus(c - up * 0.05, 0.335, 0.045, axis=up), STRAW_D, 0.03, 0.55)
    sh.append(hat)
    band = Shell('hat band', 0.007, 150, soft=0.03)
    band.add(both(cone(c - up * 0.01, c + up * 0.105, 0.163, 0.127), both(plane(c + up * 0.066, up), plane(c + up * 0.022, -up))), BAND, 'hat', 0)
    sh.append(band)

    s = Shell('shirt', 0.011, 900, soft=0.055)
    s.add(ell((0, 1.11, -0.012), (0.158, 0.145, 0.112)), SHIRT, 'chest', 0.05)
    s.add(cone((0, 1.04, 0.0), (0, 0.84, 0.01), 0.128, 0.122, flat=((0, 0, 1), 0.86)), SHIRT, 'spine', 0.06)
    s.add(ell((0, 0.915, 0.060), (0.132, 0.112, 0.102)), SHIRT, 'spine', 0.05)
    s.add(cone((0.05, 1.205, -0.015), (0.170, 1.18, -0.002), 0.062, 0.060), SHIRT, 'chest', 0.04, sym=True)
    s.add(cone((0.182, 1.175, 0.0), (0.285, 1.012, -0.004), 0.066, 0.063), SHIRT, 'arm_L', 0.03, sym=True)
    s.cut(cone((0.262, 1.05, -0.002), (0.34, 0.91, 0.0), 0.038, 0.062), 0.006, SHIRT_D, sym=True)
    s.add(ring((0.182, 1.175, 0.0), (0.300, 0.985, -0.005), 0.90, 0.055, 0.019), SHIRT_D, 'arm_L', 0.006, sym=True)
    s.cut(cone((0, 1.3, 0.03), (0, 1.18, 0.13), 0.07, 0.025), 0.012, SHIRT_D)
    s.paint(ell((0, 1.07, 0.13), (0.008, 0.10, 0.06)), SHIRT_D, 0.012, 0.9)
    sh.append(s)

    brace = Shell('braces', 0.0075, 480, soft=0.06)
    body = Shell('body')
    body.ops = [o for o in s.ops if o[0] == 'add' and o[4] in ('chest', 'spine')]
    for x in (1, -1):
        for w in (strap([(x * 0.082, 0.78, 0), (x * 0.096, 0.96, 0), (x * 0.092, 1.28, 0)], 0.0175, 1), strap([(x * 0.092, 1.28, 0), (x * 0.070, 1.10, 0), (x * -0.045, 0.79, 0)], 0.0175, -1)):
            brace.add(both(hug([body], 0.014, w, 0.003), plane((0, 1.02, 0), (0, 1, 0))), LEATHER, 'spine', 0)
            brace.add(both(hug([body], 0.014, w, 0.003), plane((0, 1.02, 0), (0, -1, 0))), LEATHER, 'chest', 0)
        brace.add(ball((x * 0.084, 0.835, 0.152), 0.017), '#E8C45C', 'spine', 0)
    brace.add(both(ell((-0.092, 0.555, 0.050), (0.056, 0.062, 0.057), rot(6, 0, -7)), box((-0.092, 0.555, 0.08), (0.040, 0.042, 0.05), 0.008, rot(0, 0, -7))), '#C98B4A', 'thigh_R', 0)
    sh.append(brace)

    sc = Shell('neckerchief', 0.009, 380, soft=0.04)
    sc.add(torus((0, 1.24, 0.008), 0.072, 0.030, axis=(0, 1, 0.30)), SCARF, {'chest': 0.7, 'neck': 0.3}, 0.02)
    sc.add(ball((0.012, 1.212, 0.098), 0.028), SCARF, 'chest', 0.012)
    sc.add(curve([(0.015, 1.215, 0.105), (0.055, 1.155, 0.135), (0.060, 1.09, 0.140)], (0.018, 0.034, 0.006), 5, flat=((0, 0, 1), 0.6)), SCARF, {'scarf0': 0.4, 'scarf1': 0.6}, 0.01)
    sc.add(curve([(0.005, 1.215, 0.105), (-0.030, 1.165, 0.135), (-0.048, 1.115, 0.138)], (0.016, 0.030, 0.006), 5, flat=((0, 0, 1), 0.6)), SCARF, {'scarf0': 0.5, 'scarf1': 0.5}, 0.01)
    sh.append(sc)

    limb = Shell('arms', 0.009, 1220, soft=0.026)
    limb.add(cone((0.250, 1.07, 0.0), (0.300, 0.985, -0.005), 0.034, 0.036), SKIN, 'arm_L', 0.02, sym=True)
    limb.add(cone((0.300, 0.985, -0.005), (0.340, 0.885, 0.006), 0.041, 0.046), SKIN, 'fore_L', 0.02, sym=True)
    limb.add(cone((0.340, 0.885, 0.006), (0.385, 0.77, 0.02), 0.046, 0.035), SKIN, 'fore_L', 0.02, sym=True)
    hands(limb, r, SKIN)
    sh.append(limb)

    leg = Shell('trousers', 0.011, 760, soft=0.045)
    leg.add(ell((0, 0.795, 0.006), (0.143, 0.085, 0.118)), TROUSER, 'hips', 0.03)
    leg.add(cone((0.082, 0.76, 0), (0.097, 0.435, 0.012), 0.087, 0.071), TROUSER, 'thigh_L', 0.03, sym=True)
    leg.add(cone((0.097, 0.435, 0.012), (0.102, 0.335, 0.004), 0.071, 0.077), TROUSER, 'shin_L', 0.02, sym=True)
    leg.add(torus((0.102, 0.320, 0.004), 0.066, 0.026, axis=(0.02, 1, 0.05)), CUFF, 'shin_L', 0.006, sym=True)
    sh.append(leg)
    sn = Shell('shins', 0.010, 190, soft=0.02)
    sn.add(cone((0.100, 0.37, 0.006), (0.103, 0.22, -0.004), 0.047, 0.046), SKIN, 'shin_L', 0.02, sym=True)
    sn.add(cone((0.103, 0.22, -0.004), (0.105, 0.10, -0.012), 0.046, 0.035), SKIN, 'shin_L', 0.02, sym=True)
    sh.append(sn)
    shoe = Shell('clogs', 0.010, 400, soft=0.02)
    clog(shoe, r, LEATHER, '#4A2E22', tall=0.045, size=1.14)
    sh.append(shoe)

    hoe = Shell('hoe', 0.0085, 380, soft=0.02, edge=0.004)
    g = r.at('hoe')     # where he holds it; the butt is up, the blade on the ground TOP metres below
    hoe.add(curve([g + V(0, 0.16, 0), g + V(0.005, -0.4, 0.004), g + V(0, -0.85, 0)], (0.019, 0.017, 0.018), 5), WOOD, 'hoe', 0)
    hoe.add(cone(g + V(0, -0.80, 0), g + V(0, -0.87, 0), 0.025, 0.024), IRON, 'hoe', 0.004)
    hoe.add(curve([g + V(0, -0.86, 0), g + V(0, -0.945, 0.02), g + V(0, -0.935, 0.10)], (0.018, 0.016, 0.015), 5), IRON, 'hoe', 0.01)
    hoe.add(box(g + V(0, -0.945, 0.150), (0.082, 0.013, 0.085), 0.008, rot(7)), IRON, 'hoe', 0.01)
    hoe.paint(box(g + V(0, -0.95, 0.235), (0.2, 0.05, 0.035), 0.004), '#D5DCE0', 0.02)
    sh.append(hoe)

    # --- How it moves -------------------------------------------------------------------------------------------------
    TOP = 0.965

    def stoop(amt=1.0):
        return Pose(r).rot('spine', 4 * amt).rot('chest', 7 * amt).rot('neck', 6 * amt).rot('head', -14 * amt)

    def hoe_at(p, at, butt, fingers, slide=0.0, face=(0, 0, 1), **kw):
        """Fist and hoe together: the butt points along `butt`, the fist `slide` metres nearer the blade than its usual hold."""
        s_ = V(butt) / np.linalg.norm(butt)
        grip(p, '_R', at, s_, fingers, **kw)
        return place(p, 'hoe', V(at) + s_ * slide, along(s_, face))

    def body(v):
        """A place given from the chest's rest frame, on the chest wherever it now is."""
        return lambda p: (lambda R, c: c + R @ (V(v) - r.at('chest')))(*p.world('chest'))

    HIP_L, AKIMBO = V(0.200, 0.875, 0.075), (1, 0.1, -0.35)
    ON_HIP = aim(r, '_L', (-0.35, -1, 0.45), (-1, 0.2, -0.2))

    LEAN, FOOT = V(0.13, 1, -0.10) / np.linalg.norm(V(0.13, 1, -0.10)), V(-0.42, 0, 0.27)

    def leaning(p):
        return hoe_at(p, FOOT + LEAN * TOP, LEAN, (0.55, 0, 1), face=(-0.35, 0, 1), pole=(1.0, -0.4, -0.6))

    def idle(t):
        p = stoop()
        b = wave(t, 1)
        p.move('hips', x=-0.045 + 0.012 * wave(t, 1, 0.2), y=-0.018 + 0.004 * b).rot('hips', 0, -4, -3 + wave(t, 1, 0.2)).rot('spine', -0.8 * b, 0, 3).rot('chest', -1.6 * b, 3, 1)
        look = keys(t, (0, 0), (0.16, 0), (0.28, 24), (0.50, 24), (0.62, -14), (0.80, -14), (0.94, 0), (1, 0))
        p.rot('head', 2.0 * wave(t, 2, 0.1) - 0.18 * abs(look), look, 4 + 3 * wave(t, 1, 0.1))
        express(p, shut=blink(t, 0.22, 0.56, 0.60), brows=keys(t, (0.26, 0), (0.32, 1), (0.48, 1), (0.54, 0)))
        stand(r, p, 0.02, 14)
        leaning(p)
        return reach_body(p, '_L', HIP_L + V(0, 0.003 * b, 0), AKIMBO, ON_HIP)

    def walk(t):
        p = stoop()
        pace(r, p, t, stride(WALK_MPS, WALK_S), lift=0.07, bob=0.016, sway=0.022, roll=4, twist=8, toe_out=12)
        p.rot('chest', 2 * wave(t, 2, 0.1), 0, 2 * wave(t, 1, 0.1)).rot('head', 2.5 * wave(t, 2, 0.3), 3 * wave(t, 1), -3 * wave(t, 1, 0.15))
        express(p, shut=blink(t, 0.4))
        CR = p.world('chest')[0]
        at = body((-0.215, 1.015, 0.255))(p)
        hoe_at(p, at, CR @ V(-0.02, -0.60, 0.80), CR @ V(0.45, 0.7, 0.5), slide=0.16, face=CR @ V(0.1, -0.8, -0.6), thumb_up=False, pole=(0.7, -1, -0.2))
        sw = wave(t, 1, 0.25)
        return reach_body(p, '_L', V(0.315, 0.80 + 0.03 * abs(sw), 0.05 - 0.16 * sw), turn=rot(-8 - 22 * sw, 0, 8))

    def run(t):
        # One hand for the hat, one for the hoe: neither has time for the braces.
        p = stoop(0.2).rot('hips', 8)
        pace(r, p, t, stride(RUN_MPS, RUN_S, RUN_STANCE), lift=0.30, bob=0.034, sway=0.012, roll=4, twist=12, stance=RUN_STANCE, toe_out=8)
        p.rot('spine', 9).rot('chest', 8, 0, 4 * wave(t, 1, 0.1)).rot('head', -20 + 3 * wave(t, 2, 0.2), 6 * wave(t, 1), 5 * wave(t, 1, 0.3))
        p.rot('hat', -9 - 4 * wave(t, 2, 0.4)).move('hat', y=0.012 + 0.010 * wave(t, 2, 0.4))
        express(p, gasp=1, brows=1)
        HR, hp = p.world('head')
        arm(p, '_L', hp + HR @ V(0.235, 0.375, 0.02), p.world('chest')[0] @ V(1, 0.2, -0.15), HR @ aim(r, '_L', (-1, -0.12, 0.05), (-0.3, -1, 0)))
        unfold(p, '_L', 0.7)
        CR = p.world('chest')[0]
        sw = wave(t, 1, 0.25)
        at = body((-0.345, 0.90 + 0.05 * abs(sw), 0.06 + 0.15 * sw))(p)
        return hoe_at(p, at, CR @ V(0.12, -0.12 + 0.14 * sw, 1), CR @ V(0.4, -1, 0), slide=0.36, face=CR @ V(0, -1, 0), pole=(0.8, -0.2, -1))

    def greet(t):
        w = keys(t, (0, 0), (0.22, 1, lambda u: back(u, 1.6)), (0.76, 1), (1, 0))
        p = stoop(1 - 0.5 * w)
        p.move('hips', x=-0.045 - 0.01 * w, y=-0.018).rot('hips', 0, -4 + 6 * w, -3).rot('spine', -2 * w, 0, 3 - 3 * w).rot('chest', -3 * w, 3 + 6 * w, 1 - 4 * w)
        p.rot('head', -3 * w + 3 * np.sin(np.pi * 6 * t) * w, 6 * w, 4 + 6 * w)
        express(p, shut=float(0.34 < t < 0.62), brows=w)
        stand(r, p, 0.02, 14)
        leaning(p)
        a_ = np.sin(2 * np.pi * 3.0 * (t - 0.2)) * w
        CR, cp = p.world('chest')
        rest = cp + CR @ (HIP_L - r.at('chest'))
        high = cp + CR @ (V(0.375 + 0.05 * a_, 1.46, 0.10) - r.at('chest'))
        mid = V(0.16, 0.0, 0.10) * np.sin(np.pi * np.clip(w, 0, 1))
        unfold(p, '_L', w)
        return arm(p, '_L', rest * (1 - w) + high * w + mid, CR @ V(1, -0.5 * w + 0.1, -0.35), CR @ (ON_HIP if w < 0.5 else aim(r, '_L', (0.15 - 0.42 * a_, 1, 0.05), (0.1, 0, 1))))

    def hit(t):
        e = keys(t, (0, 0), (0.175, 1, ease_out), (0.42, 0.7), (1, 0))
        p = stoop(1 - e)
        p.move('hips', x=-0.045 * (1 - e), y=-0.018 - 0.05 * e, z=-0.08 * e).rot('hips', -7 * e, -4 + 12 * e, -3).rot('spine', -6 * e, 0, 3).rot('chest', -8 * e, 3 + 12 * e, 1)
        p.rot('head', -12 * e, 14 * e, 4 + 10 * e).rot('hat', -10 * e).move('hat', y=0.03 * e)
        express(p, shut=float(0.05 < t < 0.8), gasp=float(0.05 < t < 0.8), brows=0)
        stand(r, p, 0.02, 14)
        leaning(p)
        return reach_body(p, '_L', HIP_L + V(0.16, 0.16, 0.12) * e, AKIMBO, rot(0, 0, 50 * e) @ ON_HIP)

    def death(t):
        up = keys(t, (0, 0), (0.10, 1, ease_out), (0.24, 0.8), (0.46, 0))
        p = stoop(1 - ease(t * 4))
        sit, down = lie(p, t, hip_y=0.125, away=0.42)
        p.rot('spine', -5 * up + 14 * sit * (1 - down) + 2 * down).rot('chest', -7 * up + 12 * sit * (1 - down), 8 * up).rot('head', -10 * up + 16 * sit * (1 - down) - 6 * down, 10 * up, 10 * up + 12 * down)
        # The hat tips over his face on the way down, as if for a nap.
        p.rot('hat', 88 * down).move('hat', y=0.03 * up - 0.12 * down, z=0.20 * down)
        express(p, shut=float(t > 0.05), gasp=float(0.05 < t < 0.5))
        CR, cp = p.world('chest')
        side = cp + CR @ (V(0.34, 0.92, 0.10) - r.at('chest'))
        l = (cp + CR @ (HIP_L + V(0.16, 0.2, 0.1) * up - r.at('chest'))) * (1 - sit) + side * sit
        l = l * (1 - down) + V(0.47, 0.075, r.at('chest')[2] - 0.06) * down
        arm(p, '_L', l, CR @ V(1, -0.5, -0.7 * (1 - down)), CR @ rot(0, 0, 40 * sit) @ ON_HIP if down < 0.5 else aim(r, '_L', (0.8, -0.1, 0.5), (0, -1, 0)))
        fall = keys(t, (0.20, 0), (0.62, 1, lambda u: ease_in(u, 2)), (0.70, 0.97), (0.76, 1))
        s_ = V(LEAN[0] - 1.05 * np.sin(1.5 * fall), np.cos(1.5 * fall), LEAN[2])
        s_ = s_ / np.linalg.norm(s_)
        rr = cp + CR @ (V(-0.32, 0.86, 0.14) - r.at('chest'))
        hold = FOOT + V(0, 0.03 * fall, 0) + s_ * TOP
        k = ease(np.clip((t - 0.18) / 0.2, 0, 1))
        rr = hold * (1 - k) + (rr * (1 - down) + V(-0.38, 0.055, r.at('chest')[2] + 0.02) * down) * k
        grip(p, '_R', rr, s_ * (1 - k) + CR @ V(0, 0, 1) * k + V(0.001, 0, 0), V(0.55, 0, 1) * (1 - k) + CR @ V(-0.3, -1, 0) * k, pole=(1.0, -0.4, -0.6))
        return place(p, 'hoe', hold, along(s_, V(-0.35, 0.5 * fall, 1)))

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'run', RUN_S, run, True), bake(r, 'wave', 1.6, greet),
             bake(r, 'hit', 0.42, hit), bake(r, 'death', 1.2, death)]
    return Character('mob-settler-a', r, sh, clips, scale=SCALE, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', BLUSH: 'skin', SHIRT: 'cloth', SHIRT_D: 'cloth', TROUSER: 'cloth', CUFF: 'cloth', STRAW: 'straw', STRAW_D: 'straw', BAND: 'cloth', SCARF: 'cloth', HAIR: 'hair', LEATHER: 'leather', WOOD: 'bark', IRON: 'metal', '*': 'smooth'}
