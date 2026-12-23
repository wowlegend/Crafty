"""Hero B, in ember red: ash-white hair drawn up into a long braid, under a gold circlet with two small swept horns."""
from _hero import *  # noqa: F403

HAIR, HAIR2, HAIR3 = '#E6DCD0', '#B7A9A6', '#F6EFE4'
PALETTE = dict(cloth='#BF4632', light='#E07A55', deep='#8A2C2C', cape='#A83530', trim='#F0D193', scarf='#EFE3C8', scarf2='#D5C3A0')
FACE = dict(skin='#8E5A3C', skin2='#6E4230', blush='#B25A42', lip='#5A2226', iris='#D98A32', lash='#22161A', brow='#CFC2B8', jaw=0.92, wide=0.98, nose=0.95, wing=1.0, eye=1.04, smile=0.046, smirk=-0.08)
KNOT = V(0, 1.735, -0.110)


def hair(r, h, C):
    o = Shell('hair', 0.0085, 470, soft=0.03, edge=0.010)
    o.add(ell((0, 1.582, -0.030), (0.162, 0.150, 0.162)), HAIR2, 'head', 0.02)
    for sg in (1, -1):
        for a, b, w, c in (((0.030, 1.672, 0.128), (0.026, 1.756, 0.020), 0.042, HAIR), ((0.090, 1.640, 0.110), (0.088, 1.738, 0.005), 0.042, HAIR3), ((0.136, 1.590, 0.070), (0.136, 1.690, -0.030), 0.040, HAIR),
                           ((0.156, 1.510, 0.000), (0.156, 1.625, -0.075), 0.039, HAIR3), ((0.120, 1.440, -0.085), (0.130, 1.580, -0.135), 0.042, HAIR), ((0.044, 1.415, -0.120), (0.050, 1.575, -0.180), 0.042, HAIR3)):
            m = V(sg, 1, 1)
            o.add(curve([V(a) * m, V(b) * m, KNOT], [w * 0.25, w * 0.85, w, w * 0.9, w * 0.7], 7), c, 'head', 0.010)
    # One loose lock before each ear, the left the longer, and a short one over the brow.
    for P, w in (([(0.120, 1.640, 0.095), (0.166, 1.560, 0.092), (0.160, 1.460, 0.092), (0.132, 1.375, 0.112)], (0.012, 0.022, 0.019, 0.003)), ([(-0.120, 1.640, 0.095), (-0.166, 1.560, 0.090), (-0.158, 1.480, 0.088), (-0.140, 1.420, 0.100)], (0.012, 0.022, 0.017, 0.003)),
                 ([(0.030, 1.690, 0.120), (-0.030, 1.668, 0.150), (-0.082, 1.612, 0.148)], (0.016, 0.026, 0.003))):
        lock(o, P, w, HAIR3, ((0.62, 'head'), (1.0, 'lock0_L' if P[0][0] > 0.1 else 'lock0_R')) if abs(P[0][0]) > 0.1 else 'head', 0.008, 6)
    braid = Shell('braid', 0.0090, 330, soft=0.03, edge=0.008)
    path = bezier([KNOT + V(0, 0.020, -0.010), KNOT + V(0, 0.050, -0.095), KNOT + V(0.004, -0.060, -0.185), KNOT + V(0.012, -0.220, -0.190), KNOT + V(0.016, -0.400, -0.165), KNOT + V(0.016, -0.540, -0.150)], 60)
    hang = lambda y: 'head' if y > 1.70 else 'tail0' if y > 1.50 else 'tail1' if y > 1.36 else 'tail2'
    for i, u in enumerate(np.linspace(0.02, 0.88, 13)):   # plaited: each knuckle leans across the last
        q, d = path[int(u * 60)], path[int(u * 60) + 4] - path[int(u * 60)]
        d, sg = d / np.linalg.norm(d), 1 if i % 2 else -1
        w = np.interp(u, (0, 0.25, 0.88), (0.046, 0.060, 0.040))
        lean = V(sg * 0.62, 0, 0) + d
        braid.add(cone(q + V(sg * w * 0.55, 0, 0) - lean * w * 0.35, q - V(sg * w * 0.10, 0, 0) + lean * w * 0.10, w * 0.62, w * 0.72), HAIR3 if i % 2 else HAIR, hang(q[1]), 0.012)
    e = path[54]
    braid.add(curve([e, e + V(0.004, -0.060, 0.004), e + V(-0.004, -0.125, 0.012)], (0.024, 0.036, 0.003), 5), HAIR2, 'tail2', 0.004)
    gold = Shell('circlet', 0.0060, 280, edge=0.0025, light=1.2)
    cap = Prim(lambda p: smin(np.linalg.norm((p - V(0, 1.582, -0.030)) / V(0.172, 0.160, 0.172), axis=1) * 0.166 - 0.166, o.field(p), 0.03), (0, 1.62, -0.02), 0.22)
    tilt = V(0, 1, -0.10) / np.linalg.norm(V(0, 1, -0.10))
    gold.add(Prim(lambda p: np.maximum(np.maximum(cap(p) - 0.008, -cap(p) - 0.010), np.maximum(np.abs((p - V(0, 1.640, 0)) @ tilt) - 0.0125 - 0.022 * np.clip(1 - np.abs(p[:, 0]) / 0.05, 0, 1) * (p[:, 2] > 0), -p[:, 2] - 0.10)), cap.centre, 0.22), GOLD, 'head', 0)
    for sg, k in ((1, 1.0), (-1, 0.92)):
        base = V(sg * 0.158, 1.645, 0.035)
        gold.add(curve([base, base + V(sg * 0.062, 0.030, 0.002) * k, base + V(sg * 0.092, 0.092, -0.012) * k, base + V(sg * 0.078, 0.165, -0.040) * k], [0.029, 0.024, 0.017, 0.003], 8), '#F4E3BC', 'head', 0.004)
        gold.add(torus(base + V(sg * 0.012, 0.005, 0), 0.027, 0.0085, axis=(sg, 0.45, 0)), RIM, 'head', 0.002)
    gold.add(torus(KNOT + V(0, 0.034, -0.030), 0.044, 0.0135, axis=(0, 0.75, -0.66)), RIM, 'head', 0)
    return [o, braid, gold, stone('brow ember', drop(gold, (0, 1.652, 0.20), 0.002), rot(84, 0, 0), 0.0150, 'head')]


def make():
    return make_hero(PALETTE, dict(name='hero-b', face=FACE, hair=hair))
