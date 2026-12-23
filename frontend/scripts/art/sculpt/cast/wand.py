"""The wand: a storm-twisted branch, two limbs grown round each other, that ends in a claw. The claw is empty: the game
sets the spell's own stone in it, at y = 0.42."""
import numpy as np

from _blade import Clay, weapon, wrap
from sdf import V, ball, cone, curve, noise, shift, torus

WOOD, WOOD2, HEART = '#7A5234', '#B98A54', '#E6C48A'
GOLD, LEATHER = '#F0A23E', '#3F8090'
GEM = V(0, 0.42, 0)


def make():
    s = Clay('branch', 0.0038, 1000, edge=0.004)
    bark = lambda p: 0.0014 * noise(p * V(1, 0.22, 1), 0.010, 5) + 0.0014 * noise(p, 0.032, 2)
    ys = np.linspace(-0.165, 0.335, 15)
    for k, (c, r0) in enumerate(((WOOD, 0.0135), (WOOD2, 0.0110))):                 # the two limbs, wound once and a half
        a = np.pi * k + (ys + 0.165) * 19
        swell = 0.0105 + 0.0040 * np.clip((ys - 0.10) / 0.2, 0, 1)
        bend = 0.010 * np.sin(ys * 9 + 0.6)
        pts = [(np.cos(q) * w + b, y, np.sin(q) * w) for q, w, y, b in zip(a, swell, ys, bend)]
        s.add(shift(curve(pts, [r0 * 1.15, r0, r0 * 1.05, r0 * 0.95, r0 * 0.85], 26), bark), c, 'root', 0.0025)
    s.add(shift(ball((0.004, 0.338, 0), 0.0225), bark), WOOD, 'root', 0.014)
    for i in range(3):                                                              # the claw
        q = np.radians(i * 120 + 68)
        d = V(np.cos(q), 0, np.sin(q))
        h = (0.92, 0.80, 1.12)[i]
        s.add(shift(curve([V(0.003, 0.334, 0) + d * 0.010, V(0, 0.366, 0) + d * 0.040, V(0, 0.410, 0) + d * 0.0500, V(0, 0.42 + 0.046 * h, 0) + d * 0.030, V(0, 0.42 + 0.064 * h, 0) + d * 0.022],
                          [0.0135, 0.0115, 0.0092, 0.0060, 0.0020], 11), bark), WOOD, 'root', 0.008)
        s.paint(ball(V(0, 0.42 + 0.064 * h, 0) + d * 0.022, 0.020), HEART, 0.020, 0.9)
    s.add(cone((0.014, 0.205, 0.006), (0.046, 0.240, 0.018), 0.0085, 0.0045), WOOD2, 'root', 0.008)
    s.paint(ball((0.050, 0.244, 0.020), 0.0085), HEART, 0.003)
    s.paint(ball((0, -0.180, 0), 0.0220), HEART, 0.004)
    g = Clay('binding', 0.0032, 420, edge=0.002, light=1.1)
    g.add(wrap(cone((0.003, -0.070, 0), (0.007, 0.068, 0), 0.0250, 0.0252), 0.0180, 0.0036), LEATHER, 'root', 0)
    g.add(torus((0.008, 0.078, 0), 0.0256, 0.0060), GOLD, 'root', 0.001).add(torus((0.002, -0.080, 0), 0.0252, 0.0060), GOLD, 'root', 0.001)
    return weapon('wand', [s, g])


MATTER = {WOOD: 'bark', WOOD2: 'bark', HEART: 'bark', GOLD: 'metal', LEATHER: 'leather', '*': 'bark'}
APART = True
FINE = {'*': .35}
