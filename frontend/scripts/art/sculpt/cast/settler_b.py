"""A Settler (mob type villager), the homesteader: short, broad and unhurried, all skirts below and forearms above. A
teal kerchief knotted at the nape with a braid let out of it, a russet bodice, an ochre overskirt hitched up on one side
over a blue one, and a satchel of seed on her hip."""
from _settler import *  # noqa: F403
from build import Character

SKIN, BLUSH, BLOUSE, BLOUSE_D, BODICE, BODICE_D = '#B9764F', '#B4503F', '#F1E6CF', '#CDBB9A', '#AE4A38', '#6E2A24'
OVER, OVER_D, UNDER, UNDER_D, KERCHIEF, TRIM, HAIR = '#E3AC4A', '#B97A2A', '#44638F', '#2C4163', '#3E9C98', '#F3E3B8', '#4A2A22'
LEATHER, FLAP, BOOT = '#94623C', '#7A4A2E', '#7C5540'
WAIST, HEM, LAP = 0.80, 0.165, 0.345      # the skirts' top, the lower hem, the overskirt's


def pleats(sh, top, hem, r0, r1, n, colour, dark, share=0.8, thick=0.05, k=0.035, turn=0.0, squash=0.86):
    """A skirt as a ring of folds, each hung from the quarter of the skirt it is in, so a knee pushes its own side out."""
    sh.add(cone((0, top, 0.004), (0, (top + hem) / 2, 0.004), r0 * 0.9, r1 * 0.72, flat=((0, 0, 1), squash)), colour, 'hips', k)
    for i in range(n):
        a = 2 * np.pi * (i + 0.5) / n + turn
        d = V(np.sin(a), 0, np.cos(a) * squash)
        w = {b: max(0.0, 0.5 + 0.5 * sx * np.sin(a)) * max(0.0, 0.5 + 0.75 * sz * np.cos(a)) for b, sx, sz in (('lapF_L', 1, 1), ('lapF_R', -1, 1), ('lapB_L', 1, -1), ('lapB_R', -1, -1))}
        q = share / sum(w.values())
        w = {b: v * q for b, v in w.items() if v * q > 0.03}
        w['hips'] = 1 - sum(w.values())
        up = {b: v * 0.35 for b, v in w.items() if b != 'hips'}
        up['hips'] = 1 - sum(up.values())
        fat = thick * (1.0 + 0.22 * np.sin(i * 2.4))
        mid = V(0, (top + hem) / 2, 0.004) + d * (r0 * 0.42 + r1 * 0.58 - fat * 0.8)
        sh.add(cone(V(0, top, 0.004) + d * (r0 - fat * 0.5), mid, fat * 0.55, fat * 0.95), colour, up, k)
        sh.add(cone(mid, V(0, hem + fat, 0.004) + d * (r1 - fat), fat * 0.95, fat * 1.15), colour, w, k)
        b = a + np.pi / n
        sh.paint(cone(V(0, top - 0.1, 0) + V(np.sin(b), 0, np.cos(b) * squash) * r0, V(0, hem, 0) + V(np.sin(b), 0, np.cos(b) * squash) * r1, 0.008, 0.024), dark, 0.03, 0.6)


def make():
    r = settler_rig(hips=0.74, chest=0.985, neck=1.155, head=1.235, shoulder=0.172, elbow=(0.290, 0.915), wrist=(0.375, 0.715), hip=0.085, knee=0.415)
    for q, x, z in (('lapF_L', 0.07, 0.06), ('lapB_L', 0.07, -0.06)):
        r.joint(q, 'hips', (x, 0.76, z), sym=True)
    r.chain('braid', 'head', [(-0.115, 1.29, 0.02), (-0.150, 1.17, 0.085), (-0.150, 1.06, 0.125)], spring=(0.35, 0.22, 6))
    r.chain('knot', 'head', [(0.0, 1.335, -0.165), (0.0, 1.27, -0.225)], spring=(0.3, 0.2, 5))
    r.joint('bag', 'hips', (0.20, 0.78, 0.03))
    r.springs.append(('bag', 0.6, 0.25, 4))
    hd = Head(r, SKIN, BLUSH, 860, nose=0.92, jaw=1.04, wide=1.03, shade=0.7)
    a = hd.at
    sh = [hd.shell, *hd.face(HAIR, smile=((-0.044, 0.056), (0.002, 0.036), (0.046, 0.058)), brow_y=0.222, brow_r=0.0105, eye=1.2, gasp=0.046)]

    hair = Shell('hair', 0.0085, 500, soft=0.04, light=0.7, ao=0.7)
    hair.add(curve([a(0.045, 0.268, 0.118), a(-0.040, 0.250, 0.134), a(-0.122, 0.190, 0.090), a(-0.146, 0.110, 0.035)], (0.020, 0.032, 0.032, 0.018), 8), HAIR, 'head', 0.02)
    hair.add(curve([a(0.035, 0.270, 0.118), a(0.092, 0.238, 0.112), a(0.145, 0.170, 0.050), a(0.146, 0.100, 0.028)], (0.018, 0.028, 0.026, 0.010), 7), HAIR, 'head', 0.02)
    P = bezier([a(-0.120, 0.090, 0.000), a(-0.150, -0.030, 0.060), a(-0.152, -0.140, 0.125), a(-0.140, -0.235, 0.140)], 6)
    for i, q in enumerate(P):
        w = (0.038, 0.043, 0.045, 0.043, 0.040, 0.034, 0.024)[i]
        b = {'head': 1.0} if i == 0 else {'braid0': 0.6, 'head': 0.4} if i == 1 else {'braid1': 0.7, 'braid0': 0.3} if i < 4 else {'braid2': 0.8, 'braid1': 0.2}
        hair.add(ell(q, (w, w * 0.92, w * 0.9), rot(0, 0, 24 if i % 2 else -24)), HAIR, b, 0.008)
    hair.add(cone(P[-1] - V(0, 0.030, 0), P[-1] - V(0, 0.085, -0.004), 0.020, 0.006), HAIR, 'braid2', 0.01)
    sh.append(hair)

    ker = Shell('kerchief', 0.0095, 520, soft=0.03)
    at, N = a(0, 0.262, 0.128), (0, -0.80, 0.60)
    ker.add(both(ell(a(0, 0.192, -0.022), (0.180, 0.164, 0.180)), plane(at, N)), KERCHIEF, 'head', 0.02)
    lip = both(ell(a(0, 0.192, -0.022), (0.188, 0.172, 0.188)), both(plane(at, N), plane(at - V(N) * 0.024, -V(N))))
    ker.add(lip, TRIM, 'head', 0.006)
    ker.add(ball(a(0, 0.115, -0.182), 0.036), KERCHIEF, 'head', 0.015)
    for s, dz in ((1, 0), (-1, -0.015)):
        ker.add(curve([a(s * 0.008, 0.112, -0.188), a(s * 0.045, 0.055, -0.225 + dz), a(s * 0.075, -0.035, -0.235 + dz)], (0.016, 0.038, 0.008), 5, flat=((0, 0.3, 1), 0.5)), KERCHIEF,
                {'head': 0.2, 'knot0': 0.4, 'knot1': 0.4}, 0.01)
    sh.append(ker)

    s = Shell('blouse', 0.011, 840, soft=0.02)
    s.add(ell((0, 1.025, -0.008), (0.158, 0.130, 0.112)), BLOUSE, 'chest', 0.05)
    s.add(ell((0, 0.985, 0.050), (0.140, 0.078, 0.092)), BLOUSE, 'chest', 0.05)
    s.add(cone((0, 0.96, 0.0), (0, 0.78, 0.0), 0.130, 0.138, flat=((0, 0, 1), 0.86)), BLOUSE, 'spine', 0.05)
    s.add(cone((0.05, 1.112, -0.01), (0.150, 1.092, 0.0), 0.060, 0.064), BLOUSE, 'chest', 0.04, sym=True)
    s.add(ell((0.205, 1.045, 0.0), (0.078, 0.092, 0.080), rot(0, 0, 34)), BLOUSE, 'arm_L', 0.03, sym=True)
    s.add(cone((0.225, 1.02, -0.002), (0.285, 0.922, -0.004), 0.072, 0.066), BLOUSE, 'arm_L', 0.03, sym=True)
    s.add(ring((0.172, 1.11, 0.0), (0.290, 0.915, -0.005), 1.02, 0.047, 0.019), BLOUSE_D, 'arm_L', 0.008, sym=True)
    s.cut(ell((0, 1.165, 0.085), (0.075, 0.060, 0.070)), 0.015, BLOUSE_D)
    sh.append(s)

    bod = Shell('bodice', 0.009, 560, soft=0.05)
    body = Shell('body')
    body.ops = [o for o in s.ops if o[0] == 'add' and o[4] in ('chest', 'spine')]
    top = Prim(lambda p: p[:, 1] - (0.975 + 0.055 * np.cos(np.arctan2(p[:, 0], -p[:, 2])) + 0.030 * np.cos(2 * np.arctan2(p[:, 0], p[:, 2])) + 0.012 * np.cos(3 * np.arctan2(p[:, 0], p[:, 2]))), (0, 0.9, 0), 0.25)
    for b_, cutp in (('chest', plane((0, 0.92, 0), (0, -1, 0))), ('spine', plane((0, 0.92, 0), (0, 1, 0)))):
        bod.add(both(both(hug([body], 0.022, top, 0.006), cutp), plane((0, 0.785, 0), (0, -1, 0))), BODICE, b_, 0)
    bod.cut(cone((0.004, 0.99, 0.172), (0, 0.80, 0.142), 0.012), 0.006, BODICE_D)
    for x in (1, -1):
        bod.add(hug([body], 0.022, strap([(x * 0.088, 0.98, 0), (x * 0.105, 1.20, 0)], 0.021, 1), 0.004), BODICE, 'chest', 0.01)
        bod.add(hug([body], 0.022, strap([(x * 0.080, 0.98, 0), (x * 0.105, 1.20, 0)], 0.021, -1), 0.004), BODICE, 'chest', 0.01)
    sh.append(bod)
    limb = Shell('arms', 0.009, 1140, soft=0.026)
    limb.add(cone((0.255, 0.975, 0.0), (0.290, 0.915, -0.005), 0.036, 0.040), SKIN, 'arm_L', 0.02, sym=True)
    limb.add(cone((0.290, 0.915, -0.005), (0.325, 0.830, 0.008), 0.042, 0.050), SKIN, 'fore_L', 0.02, sym=True)
    limb.add(cone((0.325, 0.830, 0.008), (0.375, 0.715, 0.02), 0.050, 0.036), SKIN, 'fore_L', 0.02, sym=True)
    hands(limb, r, SKIN)
    sh.append(limb)

    un = Shell('skirt', 0.012, 620, soft=0.07, edge=0.02)
    pleats(un, 0.70, HEM - 0.10, 0.150, 0.300, 11, UNDER, UNDER_D, k=0.05)
    un.keep(Prim(lambda p: HEM + 0.010 * np.cos(4 * np.arctan2(p[:, 0], p[:, 2]) + 1) - p[:, 1], (0, 0.5, 0), 1), 0.014)
    un.cut(ell((0, HEM - 0.02, 0), (0.225, 0.09, 0.19)), 0.012, UNDER_D)
    sh.append(un)
    ov = Shell('overskirt', 0.012, 810, soft=0.07, edge=0.02)
    pleats(ov, WAIST, LAP - 0.12, 0.144, 0.322, 10, OVER, OVER_D, share=0.8, turn=0.2, k=0.06, thick=0.056)
    hem = Prim(lambda p: LAP + 0.17 * np.exp(-((np.arctan2(p[:, 0], p[:, 2]) + 0.75) / 0.75) ** 2) + 0.014 * np.cos(5 * np.arctan2(p[:, 0], p[:, 2])) - p[:, 1], (0, 0.6, 0), 1)
    ov.keep(hem, 0.012)
    ov.paint(Prim(lambda p: -(hem(p) + 0.034), (0, 0.5, 0), 1), OVER_D, 0.01, 0.9)
    sh.append(ov)
    belt = Shell('waistband', 0.009, 180, soft=0.06)
    belt.add(torus((0, 0.800, 0.002), 0.150, 0.024, squash=0.88), LEATHER, {'hips': 0.5, 'spine': 0.5}, 0)
    sh.append(belt)

    bag = Shell('satchel', 0.010, 330, soft=0.03)
    R = rot(0, 72, 0) @ rot(-9)
    bag.add(box((0.262, 0.655, 0.045), (0.100, 0.082, 0.042), 0.030, R), LEATHER, 'bag', 0)
    bag.add(box((0.281, 0.685, 0.050), (0.106, 0.058, 0.038), 0.022, R), FLAP, 'bag', 0.004)
    bag.add(ball((0.324, 0.640, 0.062), 0.015), '#E8C45C', 'bag', 0)
    sh.append(bag)
    st = Shell('strap', 0.0085, 280, soft=0.04)
    for side in (1, -1):
        P = [onto([body, ov], x, y, side, 0.027) for x, y in ((-0.112, 1.125), (-0.075, 1.05), (-0.015, 0.96), (0.055, 0.87), (0.125, 0.79))]
        P = [V(-0.118, 1.180, -0.004), *P, V(0.215, 0.725, 0.03)]
        for i, (u, v) in enumerate(zip(P, P[1:])):
            st.add(cone(u, v, 0.017, flat=((0, 0.35, side), 0.45)), FLAP, 'chest' if i < 3 else 'spine' if i < 5 else 'hips', 0.004)
    sh.append(st)

    boot = Shell('boots', 0.010, 380, soft=0.02)
    boot.add(cone((0.095, 0.34, 0.004), (0.103, 0.10, -0.010), 0.052, 0.048), BOOT, 'shin_L', 0.02, sym=True)
    clog(boot, r, BOOT, '#33201A', tall=0.05, size=1.08)
    sh.append(boot)

    # --- How it moves -------------------------------------------------------------------------------------------------
    def skirts(p, push=0.85, lift=0.0, under=0.0):
        """The skirt's quarters follow the knee in front and the heel behind, `under` tucking the back ones beneath her thighs
        (degrees). Call it once the legs are set."""
        HR, _ = p.world('hips')
        for s in ('_L', '_R'):
            hip, knee, heel = (p.world(j + s)[1] for j in ('thigh', 'shin', 'foot'))
            k, h = HR.T @ (knee - hip), HR.T @ (heel - hip)
            fwd = np.degrees(np.arctan2(k[2], max(-k[1], 0.05)))
            aft = np.degrees(np.arctan2(h[2], max(-h[1], 0.05)))
            p.rot('lapF' + s, -max(0.0, fwd - 6) * push - lift)
            p.rot('lapB' + s, max(0.0, -aft) * push - under)
        return p

    STRAP, STRAP_POLE = V(-0.135, 0.915, 0.185), (0.9, -0.7, -0.5)
    HIP_L, AKIMBO = V(0.215, 0.835, 0.045), (1, 0.05, -0.35)
    ON_HIP = aim(r, '_L', (-0.35, -1, 0.45), (-1, 0.2, -0.2))
    ON_STRAP = aim(r, '_R', (0.70, 0.75, 0.15), (0.1, 0.1, -1))

    def poise(amt=1.0):
        return Pose(r).rot('spine', 1 * amt).rot('chest', 2 * amt).rot('head', -2 * amt)

    def weight(p, b=0.0):
        """Her weight on the left foot, the hip pushed out over it."""
        return p.move('hips', x=0.032, y=-0.020 + b).rot('hips', 0, 6, 4).rot('spine', 0, -3, -4).rot('chest', 0, -4, -3)

    def idle(t):
        p = weight(poise(), 0.003 * wave(t, 1))
        b = wave(t, 2)
        p.move('hips', x=0.010 * wave(t, 1, 0.1)).rot('spine', -0.8 * b).rot('chest', -1.4 * b)
        look = keys(t, (0, 0), (0.12, 0), (0.24, -20), (0.46, -20), (0.60, 14), (0.84, 14), (0.96, 0), (1, 0))
        nod = 6 * (keys(t, (0.62, 0), (0.67, 1), (0.71, 0.1), (0.76, 0.9), (0.82, 0)))
        p.rot('head', 1.5 * b + nod, look, -5 + 2 * wave(t, 1, 0.2))
        express(p, shut=blink(t, 0.17, 0.53, 0.68), brows=keys(t, (0.22, 0), (0.28, 1), (0.42, 1), (0.48, 0)))
        stand(r, p, 0.015, 14)
        reach_body(p, '_L', HIP_L + V(0, 0.002 * b, 0), AKIMBO, ON_HIP)
        reach_body(p, '_R', STRAP + V(0, 0.004 * b, 0.002 * b), STRAP_POLE, ON_STRAP)
        return skirts(p)

    def walk(t):
        p = poise()
        pace(r, p, t, stride(WALK_MPS, WALK_S), lift=0.055, bob=0.015, sway=0.026, roll=6, twist=9, toe_out=9)
        p.move('hips', y=-0.006).rot('chest', 1.5 * wave(t, 2, 0.1)).rot('head', 2 * wave(t, 2, 0.3), 4 * wave(t, 1), -4 * wave(t, 1, 0.12))
        express(p, shut=blink(t, 0.7))
        sw = wave(t, 1, 0.25)
        reach_body(p, '_L', V(0.375, 0.735 + 0.025 * abs(sw), 0.06 - 0.13 * sw), turn=rot(-6 - 20 * sw, 0, 6))
        reach_body(p, '_R', STRAP, STRAP_POLE, ON_STRAP)
        return skirts(p)

    def run(t):
        # Skirts in one fist, the other arm in the air.
        p = poise(0.3).rot('hips', 9)
        pace(r, p, t, stride(RUN_MPS, RUN_S, RUN_STANCE), lift=0.24, bob=0.030, sway=0.014, roll=5, twist=12, stance=RUN_STANCE, toe_out=8)
        p.rot('spine', 7).rot('chest', 6, 0, 4 * wave(t, 1, 0.1)).rot('head', -18 + 4 * wave(t, 2, 0.2), -7 * wave(t, 1), 6 * wave(t, 1, 0.3))
        express(p, gasp=1, brows=1)
        w = wave(t, 1, 0.1)
        reach_body(p, '_R', V(-0.36 - 0.04 * w, 1.40 + 0.04 * wave(t, 2), 0.06 + 0.07 * w), (1, -0.6, -0.3), aim(r, '_R', (-0.25 - 0.35 * w, 1, 0.1), (0.1, 0, 1)))
        reach_body(p, '_L', V(0.235, 0.700 + 0.02 * wave(t, 2), 0.235), (0.9, -0.1, -0.8), aim(r, '_L', (-0.5, -0.8, 0.35), (-0.5, 0.1, -0.9)))
        unfold(p, '_R', 0.9)
        return skirts(p, 0.9, lift=8)

    def greet(t):
        w = keys(t, (0, 0), (0.20, 1, lambda u: back(u, 1.7)), (0.78, 1), (1, 0))
        p = weight(poise())
        p.rot('spine', -2 * w, 0, 3 * w).rot('chest', -3 * w, -5 * w, 4 * w).rot('head', -4 * w, -4 * w, -5 - 7 * w + 3 * np.sin(np.pi * 6 * t) * w)
        express(p, shut=float(0.36 < t < 0.66), brows=w)
        stand(r, p, 0.015, 14)
        reach_body(p, '_L', HIP_L, AKIMBO, ON_HIP)
        a_ = np.sin(2 * np.pi * 3.0 * (t - 0.2)) * w
        at = STRAP * (1 - w) + V(-0.36 - 0.055 * a_, 1.40, 0.09) * w + V(-0.10, 0, 0.14) * np.sin(np.pi * np.clip(w, 0, 1))
        reach_body(p, '_R', at, tuple(V(STRAP_POLE) * (1 - w) + V(1, -0.6, -0.3) * w), ON_STRAP if w < 0.4 else aim(r, '_R', (-0.12 - 0.42 * a_, 1, 0.05), (-0.1, 0, 1)))
        unfold(p, '_R', w)
        return skirts(p)

    def hit(t):
        e = keys(t, (0, 0), (0.175, 1, ease_out), (0.42, 0.7), (1, 0))
        p = weight(poise(1 - e))
        p.move('hips', y=-0.05 * e, z=-0.08 * e).rot('hips', -6 * e, -10 * e).rot('spine', -6 * e).rot('chest', -8 * e, -12 * e).rot('head', -10 * e, -14 * e, -5 - 10 * e)
        express(p, shut=float(0.05 < t < 0.8), gasp=float(0.05 < t < 0.8))
        stand(r, p, 0.015, 14)
        reach_body(p, '_L', HIP_L + V(0.16, 0.16, 0.12) * e, AKIMBO, rot(0, 0, 50 * e) @ ON_HIP)
        reach_body(p, '_R', STRAP + V(-0.10, 0.12, 0.12) * e, STRAP_POLE, rot(0, 0, 20 * e) @ ON_STRAP)
        return skirts(p)

    def death(t):
        up = keys(t, (0, 0), (0.10, 1, ease_out), (0.24, 0.8), (0.46, 0))
        q = 1 - ease(t * 4)
        p = poise(q)
        sit, down = lie(p, t, knee=(0.22, 0.10), hip_y=0.172, away=0.40)
        p.rot('spine', -5 * up + 14 * sit * (1 - down)).rot('chest', -7 * up + 12 * sit * (1 - down), -8 * up).rot('head', -10 * up + 16 * sit * (1 - down) + 4 * down, -10 * up + 26 * down, -10 * up - 5 * q)
        express(p, shut=float(t > 0.05), gasp=float(0.05 < t < 0.5))
        CR, cp = p.world('chest')
        for s, sg, start, turn in (('_L', 1, HIP_L, ON_HIP), ('_R', -1, STRAP, ON_STRAP)):
            here = start + V(sg * 0.14, 0.15, 0.10) * up
            l = cp + CR @ ((here * (1 - sit) + V(sg * 0.34, 0.80, 0.08) * sit) - r.at('chest'))
            l = l * (1 - down) + V(sg * (0.44 if sg > 0 else 0.38), 0.080, r.at('chest')[2] + (-0.08 if sg > 0 else 0.10) - 0.10) * down
            arm(p, s, l, CR @ V(sg, -0.5, -0.7 * (1 - down)), CR @ turn if down < 0.5 else aim(r, s, (sg * 0.8, -0.1, 0.5 * sg), (0, -1, 0)))
        unfold(unfold(p, '_L', 0.7 * down), '_R', 0.7 * down)
        return skirts(p.rot('lapF_L', 14 * down).rot('lapF_R', 14 * down), 0.86, under=(92 - 74 * down) * ease(sit))

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'run', RUN_S, run, True), bake(r, 'wave', 1.6, greet),
             bake(r, 'hit', 0.42, hit), bake(r, 'death', 1.2, death)]
    return Character('mob-settler-b', r, sh, clips, scale=SCALE, lift=-0.6, extras={'walkMps': WALK_MPS, 'runMps': RUN_MPS})


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', BLUSH: 'skin', BLOUSE: 'cloth', BLOUSE_D: 'cloth', BODICE: 'cloth', BODICE_D: 'cloth', OVER: 'cloth', OVER_D: 'cloth', UNDER: 'cloth', UNDER_D: 'cloth', KERCHIEF: 'cloth', TRIM: 'cloth', HAIR: 'hair', LEATHER: 'leather', FLAP: 'leather', BOOT: 'leather', '*': 'smooth'}
