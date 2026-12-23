"""The wand: a storm-twisted branch, two limbs grown round each other, that ends in a claw. The claw is empty: the game sets the
spell's own stone in it, at y = 0.42."""
import numpy as np

from kit import Arm
from shape import face, lathe, leaf, spline, tube
from stuff import gold, leather, paint, wood


def make():
    a = Arm('wand', density=1300)
    ys = np.linspace(-0.165, 0.335, 30)
    free = np.clip((np.abs(ys + 0.01) - 0.075) / 0.06, 0, 1)
    for k, (light, dark, r0) in enumerate((('#B77A42', '#56301A', 0.0140), ('#E0B071', '#8A5A2C', 0.0112))):
        t = np.pi * k + (ys + 0.165) * 19
        swell = (0.0082 + 0.0073 * np.clip((ys - 0.07) / 0.12, 0, 1)) * np.clip((0.352 - ys) / 0.07, 0, 1) * np.clip((ys + 0.18) / 0.07, 0, 1)
        bend = 0.010 * np.sin(ys * 9 + 0.6) * free * np.clip((ys + 0.16) / 0.06, 0, 1)
        P = np.stack([np.cos(t) * swell + bend, ys, np.sin(t) * swell], 1)
        a.add(tube(P, (0.8 + 0.2 * free[:len(P)]) * r0 * (1.12 - 0.25 * (P[:, 1] + 0.165) / 0.5) * (1 + 0.07 * np.sin(P[:, 1] * 90 + k)), n=8), wood(light, dark, seed=3 + 5 * k, wear=1.0), sharp=80)
    bark = wood('#B77A42', '#56301A', seed=3, wear=1.0)
    a.add(lathe([(0.0001, 0.312), (0.0190, 0.322), (0.0235, 0.340), (0.0180, 0.356), (0.0001, 0.362)], 10), bark, sharp=80)
    for i in range(3):
        q = np.radians(i * 120 + 68)
        d = np.array([np.cos(q), 0, np.sin(q)])
        h = (0.92, 0.80, 1.12)[i]
        P = spline([d * 0.010 + [0.003, 0.334, 0], d * 0.040 + [0, 0.366, 0], d * 0.0505 + [0, 0.410, 0], d * 0.032 + [0, 0.42 + 0.046 * h, 0], d * 0.021 + [0, 0.42 + 0.066 * h, 0]], 14)
        a.add(tube(P, [0.0140, 0.0118, 0.0094, 0.0062, 0.0012], n=7, up=d), bark, sharp=80)
        a.add(lathe([(0.0001, -0.012), (0.0064, -0.004), (0.0040, 0.008), (0.0001, 0.020)], 7).at(*(P[-2]), R=face(P[-1] - P[-3])), gold('#FFC653', '#93560F', rough=0.22, hammer=0.2, seed=i), sharp=60)
    a.add(tube([(0.014, 0.205, 0.006), (0.032, 0.224, 0.012), (0.046, 0.242, 0.018)], [0.0088, 0.0066, 0.0042], n=7, steps=5), bark, sharp=60)
    for i, (d, c) in enumerate((((0.8, 0.9, 0.3), '#5CC04A'), ((0.9, 0.1, 0.7), '#8AD658'), ((0.2, 0.9, 0.9), '#3FA548'))):
        a.add(leaf(0.034 - 0.005 * i, 0.0105, fold=0.32, curl=-0.008, n=5).at(0.046, 0.242, 0.018, R=face(d, (0, -0.2, 1))), paint(c, seed=i), sharp=50)
    au = gold('#FFC653', '#93560F', rough=0.22, hammer=0.4, seed=8)
    for y in (-0.088, 0.066):
        a.add(lathe([(0.0190, y), (0.0236, y + 0.003), (0.0222, y + 0.007), (0.0236, y + 0.011), (0.0190, y + 0.014)], 16), au, sharp=40)
    a.add(lathe([(0.0198, -0.078), (0.0216, -0.070), (0.0212, 0.0), (0.0216, 0.060), (0.0198, 0.070)], 14), leather('#2E9FA8', '#0B3B47', pitch=0.0150, rise=0.0017, seed=2, wire='#FFD36A'), sharp=60)
    a.add(lathe([(0.0001, -0.196), (0.0130, -0.190), (0.0215, -0.174), (0.0225, -0.160), (0.0250, -0.154), (0.0250, -0.148), (0.0180, -0.144)], 12), au, sharp=40)
    return a
