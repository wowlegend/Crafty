"""The Husk (mob type zombie): a drowned farmhand the marsh gave back. A slack jaw, sunken lit eyes, one shoulder hitched
to its ear, forearms too long and too heavy for it, a torn work shirt, one boot."""
import numpy as np

from _folk import *  # noqa: F403
from build import Character
from rig import back, bake
from sdf import Shell, both, hollow, noise, plane, shift, torus, without

SKIN, SKIN2, SHIRT, TROUSER, BOOT, ROPE = '#A9BC86', '#7F9A78', '#8A4B40', '#4C5270', '#4A3428', '#C2A56E'
WALK_MPS, WALK_S, SCALE = 0.95, 1.16, 1.18


def make():
    r = folk_rig(hips=0.80, chest=1.10, neck=1.27, head=1.33, shoulder=0.205, elbow=(0.36, 0.99), wrist=(0.49, 0.71), hip=0.10, lean=0.03)
    r.joint('jaw', 'head', (0, 1.375, 0.05))
    r.chain('hair', 'head', [(0.02, 1.66, -0.05), (0.03, 1.72, -0.15)], spring=(0.25, 0.25, 4))
    sh = []

    # Head: a gourd of a skull, heavy brow, hollow cheeks.
    h = Shell('head', 0.009, 1100, soft=0.03)
    h.add(ell((0, 1.545, 0.0), (0.150, 0.150, 0.160)), SKIN, 'head', 0.05)
    h.add(ell((0, 1.45, 0.055), (0.105, 0.085, 0.105)), SKIN, 'head', 0.06)
    h.add(cone((0.03, 1.575, 0.135), (0.105, 1.592, 0.085), 0.026, 0.022), SKIN, 'head', 0.03, sym=True)     # brow
    h.add(cone((0.055, 1.47, 0.115), (0.115, 1.49, 0.045), 0.024, 0.02), SKIN, 'head', 0.03, sym=True)       # cheekbone
    h.add(cone((0, 1.545, 0.155), (0.004, 1.488, 0.185), 0.014, 0.022), SKIN2, 'head', 0.02)                 # nose
    h.add(ell((0.158, 1.525, -0.01), (0.018, 0.045, 0.032), rot(0, 20, -14)), SKIN2, 'head', 0.012, sym=True)  # ear
    h.cut(ell((0.060, 1.533, 0.150), (0.036, 0.031, 0.034)), 0.016, '#2A3524', sym=True)
    h.cut(ell((0.100, 1.43, 0.09), (0.028, 0.040, 0.05)), 0.03, sym=True)
    h.cut(ell((0, 1.408, 0.12), (0.066, 0.026, 0.075)), 0.012, '#3A1E22')
    h.add(cone((0, 1.27, 0.03), (0, 1.40, 0.02), 0.062, 0.055), SKIN2, 'neck', 0.03)
    h.paint(ell((0, 1.67, -0.02), (0.16, 0.06, 0.17)), SKIN2, 0.06, 0.8)
    h.paint(ell((0.09, 1.60, 0.10), (0.03, 0.035, 0.05)), '#6E8A72', 0.03, 0.7)
    sh.append(h)

    j = Shell('jaw', 0.008, 360)
    j.add(curve([(0.092, 1.415, 0.035), (0.080, 1.345, 0.090), (0, 1.318, 0.150), (-0.080, 1.345, 0.090), (-0.092, 1.415, 0.035)],
                [0.024, 0.027, 0.034, 0.027, 0.024], 10), SKIN, 'jaw', 0.02)
    j.add(ell((0, 1.342, 0.085), (0.07, 0.018, 0.06)), '#5A2A30', 'jaw', 0.02)
    sh.append(j)
    teeth = Shell('teeth', 0.004, 220, soft=0.01, light=0.3, ao=0.5)
    for x, y, s in ((0.050, 1.374, 1), (0.022, 1.366, 0.8), (-0.030, 1.367, 1.15), (-0.056, 1.374, 0.7)):
        teeth.add(box((x, y, 0.150 - abs(x) * 0.75), (0.010, 0.016 * s, 0.007), 0.005, rot(0, x * 300, x * 120)), '#E9E0BE', 'jaw', 0.002)
    for x, s in ((0.036, 1.0), (-0.012, 0.8)):
        teeth.add(box((x, 1.428, 0.158 - abs(x) * 0.6), (0.011, 0.014 * s, 0.007), 0.005), '#E9E0BE', 'head', 0.002)
    sh.append(teeth)

    hair = Shell('hair', 0.007, 420, soft=0.05)
    for a, b, c, ra in (((0.02, 1.68, 0.05), (0.03, 1.735, -0.03), (0.05, 1.74, -0.16), 0.030), ((-0.05, 1.67, 0.03), (-0.07, 1.72, -0.06), (-0.10, 1.69, -0.17), 0.026),
                        ((0.09, 1.65, -0.02), (0.12, 1.68, -0.09), (0.15, 1.64, -0.16), 0.024), ((0.0, 1.66, -0.10), (0.0, 1.66, -0.18), (0.02, 1.57, -0.22), 0.030),
                        ((-0.09, 1.62, -0.10), (-0.12, 1.58, -0.15), (-0.12, 1.48, -0.17), 0.024)):
        hair.add(curve([a, b, c], [ra, ra * 0.9, 0.004], 7), '#4E5A38', {'head': 0.55, 'hair0': 0.45}, 0.02)
    sh.append(hair)

    eyes = Shell('eyes', 0.004, 160, kind='glow')
    eyes.add(ball((0.058, 1.532, 0.128), 0.0175), '#E6FF7A', 'head', 0, sym=False)
    eyes.add(ball((-0.060, 1.529, 0.130), 0.0145), '#E6FF7A', 'head', 0, sym=False)
    sh.append(eyes)

    # Shirt: sloped shoulders, a hump on the left, a torn tail and one torn sleeve.
    s = Shell('shirt', 0.012, 1500, soft=0.06)
    s.add(cone((0, 1.17, -0.005), (0, 0.84, 0.01), 0.165, 0.135, flat=((0, 0, 1), 0.82)), SHIRT, {'chest': 1}, 0.05)
    s.add(cone((0, 0.92, 0.01), (0, 0.78, 0.01), 0.140, 0.155, flat=((0, 0, 1), 0.85)), SHIRT, 'spine', 0.05)
    s.add(cone((0, 0.80, 0.01), (0, 0.66, 0.01), 0.155, 0.185, flat=((0, 0, 1), 0.85)), SHIRT, 'hips', 0.03)
    s.add(cone((0.05, 1.255, -0.03), (0.20, 1.225, 0.01), 0.075, 0.078), SHIRT, 'chest', 0.05, sym=True)
    s.add(ell((0.06, 1.25, -0.10), (0.13, 0.085, 0.085)), SHIRT, 'chest', 0.05)
    s.add(cone((0.205, 1.225, 0.03), (0.325, 1.045, 0.025), 0.074, 0.070), SHIRT, 'arm_L', 0.03, sym=True)
    s.add(cone((0.325, 1.045, 0.025), (0.375, 0.965, 0.028), 0.070, 0.082), SHIRT, {'arm_L': 0.5, 'fore_L': 0.5}, 0.02)
    s.cut(cone((0.33, 1.04, 0.025), (0.42, 0.88, 0.03), 0.050, 0.075), 0.01, '#4E2822')
    s.cut(cone((-0.30, 1.085, 0.025), (-0.40, 0.90, 0.03), 0.054, 0.085), 0.01, '#4E2822')
    s.cut(cone((0, 0.74, 0.01), (0, 0.56, 0.01), 0.128, 0.175, flat=((0, 0, 1), 0.85)), 0.008, '#4E2822')
    s.keep(ragged(0.75, 0.13, 9, 3), 0.004)
    s.cut(cone((0, 1.32, 0.10), (0, 1.22, 0.15), 0.055, 0.02), 0.015, '#4E2822')                                # open collar
    s.cut(ell((-0.075, 1.02, 0.145), (0.035, 0.055, 0.03), rot(0, 0, 24)), 0.006, '#4E2822')                     # a rent over the ribs
    s.paint(shift(ell((0.05, 0.70, 0.0), (0.22, 0.07, 0.22)), lambda p: 0.03 * noise(p, 0.06, 5)), '#5E4A38', 0.05, 0.85)
    s.paint(ell((0.02, 1.13, 0.16), (0.012, 0.10, 0.05)), '#6E372F', 0.01, 0.9)
    sh.append(s)
    patch = Shell('patch', 0.006, 120, ao=0.6)
    patch.add(shift(both(box((0.085, 0.985, 0.13), (0.040, 0.045, 0.04), 0.01, rot(0, 0, 11)), plane((0, 0, 0), (0, 0, -1))), lambda p: 0 * p[:, 0]), '#B8894E', 'chest', 0)
    sh.append(patch)
    rope = Shell('rope', 0.007, 300, soft=0.08)
    rope.add(torus((0, 0.835, 0.012), 0.150, 0.017, squash=0.86), ROPE, 'hips', 0)
    rope.add(curve([(-0.05, 0.835, 0.150), (-0.065, 0.76, 0.168), (-0.055, 0.69, 0.176)], [0.015, 0.014, 0.017], 6), ROPE, 'hips', 0.01)
    rope.add(ball((-0.05, 0.835, 0.148), 0.026), ROPE, 'hips', 0.01)
    sh.append(rope)

    # Arms: thin above the elbow, swollen below it.
    a = Shell('arms', 0.009, 1500, soft=0.028)
    a.add(cone((0.25, 1.15, 0.025), (0.36, 0.99, 0.025), 0.046, 0.043), SKIN, 'arm_L', 0.02, sym=True)
    a.add(cone((0.36, 0.99, 0.025), (0.44, 0.82, 0.040), 0.046, 0.062), SKIN, 'fore_L', 0.02, sym=True)
    a.add(cone((0.44, 0.82, 0.040), (0.49, 0.71, 0.05), 0.062, 0.044), SKIN, 'fore_L', 0.02, sym=True)
    hand(a, r, SKIN2, 1.42, claw='#3E4632', curl=0.55, thick=1.08)
    a.paint(ell((0.42, 0.88, 0.07), (0.05, 0.03, 0.05)), '#7E9468', 0.03, 0.8, sym=True)
    sh.append(a)

    leg = Shell('trousers', 0.011, 900, soft=0.045)
    leg.add(ell((0, 0.78, 0.0), (0.140, 0.085, 0.115)), TROUSER, 'hips', 0.03)
    leg.add(cone((0.095, 0.75, 0), (0.112, 0.44, 0.012), 0.092, 0.068), TROUSER, 'thigh_L', 0.03, sym=True)
    leg.add(cone((0.112, 0.44, 0.012), (0.118, 0.20, 0.0), 0.068, 0.074), TROUSER, 'shin_L', 0.02, sym=True)
    leg.cut(cone((0.118, 0.26, 0.0), (0.12, 0.12, 0.0), 0.05, 0.085), 0.006, '#2E3246', sym=True)
    leg.keep(ragged(0.255, 0.09, 13, 8), 0.004)
    leg.add(box((-0.125, 0.46, 0.065), (0.040, 0.045, 0.02), 0.012, rot(0, 0, -8)), '#B8894E', 'shin_R', 0.006)
    sh.append(leg)
    foot = Shell('bare foot', 0.008, 420, soft=0.02)
    foot.add(cone((-0.112, 0.34, 0.01), (-0.12, 0.085, -0.01), 0.046, 0.038), SKIN, 'shin_R', 0.02)
    foot.add(cone((-0.12, 0.052, -0.035), (-0.125, 0.034, 0.10), 0.044, 0.034, flat=((0, 1, 0), 0.85)), SKIN2, 'foot_R', 0.03)
    for i, (x, z, q) in enumerate(((-0.100, 0.155, 0.021), (-0.122, 0.160, 0.016), (-0.140, 0.150, 0.0145), (-0.156, 0.136, 0.0135))):
        foot.add(cone((x, 0.028, z - 0.04), (x, 0.021, z), q, q * 0.95), SKIN2, 'foot_R', 0.006)
    sh.append(foot)
    boot = Shell('boot', 0.009, 420, soft=0.02)
    boot.add(cone((0.112, 0.29, 0.0), (0.12, 0.10, -0.01), 0.074, 0.060), BOOT, 'shin_L', 0.02)
    boot.add(torus((0.113, 0.285, 0.0), 0.066, 0.020), '#6A4C36', 'shin_L', 0.008)
    boot.add(cone((0.12, 0.062, -0.035), (0.127, 0.055, 0.115), 0.056, 0.058), BOOT, 'foot_L', 0.03)
    boot.keep(plane((0, 0.004, 0), (0, -1, 0)), 0.006)
    boot.paint(box((0.12, 0.0, 0.04), (0.2, 0.026, 0.3), 0.005), '#2A1C16', 0.006)
    sh.append(boot)

    # --- How it moves -------------------------------------------------------------------------------------------------
    def slump(t=0.0, amt=1.0):
        p = Pose(r)
        p.rot('spine', 10 * amt, 0, 3).rot('chest', 14 * amt, 0, 4).rot('neck', 10 * amt).rot('head', -14 * amt, 0, -12)
        p.rot('jaw', 9)
        return p

    def hang(p, l=(0, 0, 0), rr=(0, 0, 0)):
        return arms(r, p, L=(V(0.335, 0.70, 0.17) + V(l), (0, 0, 0)), R=(V(-0.30, 0.71, 0.13) + V(rr), (0, 0, 0)))

    def idle(t):
        p = slump()
        b = wave(t, 2)
        p.move('hips', x=0.02 * wave(t, 1), y=-0.045 + 0.004 * b).rot('hips', 0, 3 * wave(t, 1), 2)
        p.rot('chest', -1.8 * b).rot('head', 2.5 * wave(t, 2, -0.1), 9 * wave(t, 1, 0.1), 4 * wave(t, 1, 0.3)).rot('jaw', 3 * wave(t, 2, 0.1))
        hang(p, (0.01 * wave(t, 1), 0.006 * b, 0.02 * wave(t, 1, 0.2)), (0.01 * wave(t, 1), 0.006 * b, -0.02 * wave(t, 1, 0.1)))
        return stand(r, p, 0.02, 12)

    def walk(t):
        p = slump()
        gait(r, p, t, stride_for(WALK_MPS / SCALE, WALK_S), lift=0.075, bob=0.02, sway=0.045, roll=6, twist=10, limp=1.0, toe_out=12)
        p.move('hips', y=-0.045)
        p.rot('chest', 3 * wave(t, 2, 0.1), 0, 5 * wave(t, 1, 0.1)).rot('head', 4 * wave(t, 2, 0.3), 5 * wave(t, 1), -5 * wave(t, 1, 0.2)).rot('jaw', 6 * abs(wave(t, 1)))
        # It reaches as it walks: the arms lag the shoulders like wet rope.
        return arms(r, p, L=(V(0.27, 0.98, 0.42) + V(0.02 * wave(t, 1), 0.03 * wave(t, 2, 0.2), 0.05 * wave(t, 1, 0.1)), (-20 + 8 * wave(t, 1, 0.4), 0, 0)),
                    R=(V(-0.23, 0.90, 0.36) + V(0.02 * wave(t, 1), 0.03 * wave(t, 2, 0.35), -0.05 * wave(t, 1, 0.1)), (-24 + 8 * wave(t, 1, 0.1), 0, 0)))

    def windup(t):
        e = keys(t, (0, 0), (0.7, 1), (1, 1.08))
        p = slump(amt=1 - 1.5 * e)
        p.move('hips', y=-0.045 - 0.05 * e, z=-0.09 * e).rot('hips', -6 * e, -16 * e)
        p.rot('chest', -10 * e, -14 * e).rot('head', 6 * e, 22 * e, 6 * e).rot('jaw', 20 * e)
        shake = 0.008 * np.sin(t * 60) * max(0, e - 0.6)
        arms(r, p, L=(V(0.335, 0.70, 0.17) * (1 - e) + V(0.30, 1.52 + shake, 0.02) * e, (-40 * e, 0, 0)),
             R=(V(-0.30, 0.71, 0.13) * (1 - e) + V(-0.34, 1.46 - shake, -0.10) * e, (-50 * e, 0, 0)), pole=(1, 0.1, -0.5))
        return stand(r, p, 0.03, 14)

    def strike(t):
        e = keys(t, (0, 0), (0.28, 1, ease_in), (0.45, 1.05), (1, 0.0))
        w = keys(t, (0, 1), (0.28, 0, ease_in), (1, 0))
        p = slump(amt=1 - 1.5 * w)
        p.move('hips', y=-0.095 - 0.03 * e, z=-0.09 * w + 0.16 * e).rot('hips', -6 * w + 14 * e, -16 * w + 14 * e)
        p.rot('spine', 12 * e).rot('chest', -10 * w + 16 * e, -14 * w + 12 * e).rot('head', 6 * w - 18 * e, 22 * w, 0).rot('jaw', 20 * w + 24 * e)
        rest_l, rest_r = V(0.335, 0.70, 0.17), V(-0.30, 0.71, 0.13)
        arms(r, p, L=(V(0.30, 1.52, 0.02) * w + (V(0.06, 0.86, 0.60) * e + rest_l * (1 - e)) * (1 - w), (-40 * w + 30 * e, 0, 0)),
             R=(V(-0.34, 1.46, -0.10) * w + (V(-0.10, 0.80, 0.56) * e + rest_r * (1 - e)) * (1 - w), (-50 * w + 30 * e, 0, 0)), pole=(1, 0.1, -0.5))
        return stand(r, p, 0.03, 14)

    def hit(t):
        e = keys(t, (0, 0), (0.18, 1, ease_out), (0.4, 0.7), (1, 0, ease))
        p = slump(amt=1 - 1.6 * e)
        p.move('hips', y=-0.045 - 0.05 * e, z=-0.10 * e).rot('hips', -10 * e, 12 * e).rot('chest', -14 * e, 20 * e, -6 * e).rot('head', -26 * e, 24 * e, 12 * e).rot('jaw', 26 * e)
        hang(p, V(0.14, 0.34, 0.10) * e, V(-0.12, 0.26, 0.24) * e)
        return stand(r, p, 0.02, 12)

    def death(t):
        # Struck upright, a beat on its heels, then it goes at the knees and folds onto its face.
        up = keys(t, (0, 0), (0.12, 1, ease_out), (0.34, 1), (0.55, 0))
        kn = keys(t, (0.22, 0), (0.52, 1, ease_in), (1, 1))
        fl = keys(t, (0.46, 0), (0.80, 1, ease_in), (0.88, 0.95), (1, 1))
        p = slump(amt=1 - 1.4 * up)
        p.rot('root', 84 * fl).move('root', y=0.10 * fl, z=0.18 * kn - 0.30 * fl)
        p.move('hips', y=-0.045 - 0.36 * kn * (1 - fl * 0.75), z=-0.06 * up)
        p.rot('hips', -8 * up + 6 * kn, 10 * up).rot('chest', -12 * up + 8 * kn * (1 - fl), 8 * up).rot('head', -20 * up + 14 * kn - 34 * fl, 0, 10 * up + 34 * fl).rot('jaw', 22 * up + 6 * fl)
        for s_, sg in (('_L', 1), ('_R', -1)):
            p.rot('thigh' + s_, -52 * kn * (1 - fl * 0.9), 0, sg * 6 * fl).rot('shin' + s_, 100 * kn * (1 - fl * 0.8)).rot('foot' + s_, 40 * fl)
        hang(p, V(0.12, 0.30, 0.06) * up + V(0.0, 0.62, -0.10) * fl, V(-0.10, 0.22, 0.18) * up + V(0.02, 0.08, -0.20) * fl)
        return p

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'windup', 0.5, windup), bake(r, 'strike', 0.55, strike),
             bake(r, 'hit', 0.42, hit), bake(r, 'death', 1.1, death)]
    return Character('mob-husk', r, sh, clips, scale=SCALE, lift=-0.6, extras={'walkMps': WALK_MPS})


# What each colour is made of (matter.py).
MATTER = {SKIN: 'flesh', SKIN2: 'flesh', SHIRT: 'cloth', TROUSER: 'cloth', BOOT: 'leather', ROPE: 'straw', '*': 'bone'}
