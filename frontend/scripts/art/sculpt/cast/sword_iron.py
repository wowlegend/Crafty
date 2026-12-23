"""The iron sword: a smith's honest blade. A broad fuller, a swept steel guard, oxblood leather over the grip."""
import numpy as np

from _blade import Clay, Facets, ring, weapon, wrap
from sdf import ball, cone, curve, shift

STEEL, EDGE, FULLER, DARK = '#B9C4CF', '#F2F7FA', '#7F8D9C', '#6A7683'
LEATHER, BRASS = '#7E3830', '#D9A54A'


def make():
    b = Facets('blade')
    # y, half width, half thickness, the fuller's half width and how deep it runs (0 to 1)
    rows = [(0.098, 0.0290, 0.0080, 0.0105, 1.0), (0.130, 0.0305, 0.0080, 0.0105, 1.0), (0.330, 0.0275, 0.0072, 0.0092, 1.0), (0.520, 0.0262, 0.0064, 0.0078, 1.0),
            (0.585, 0.0262, 0.0062, 0.0030, 0.1), (0.660, 0.0250, 0.0058, 0.0015, 0.0), (0.725, 0.0180, 0.0046, 0.0010, 0.0), (0.782, 0.0006, 0.0006, 0.0003, 0.0)]
    rings = []
    for y, w, t, f, d in rows:
        front = [(w * 0.60, t), (f, t), (f * 0.55, t * (1 - 0.72 * d)), (-f * 0.55, t * (1 - 0.72 * d)), (-f, t), (-w * 0.60, t)]
        rings.append(ring([(w, 0), *front, (-w, 0), *[(-x, -z) for x, z in front]], y))
    paint = [EDGE, STEEL, DARK, FULLER, '#9AA8B6', '#C9D3DC', '#DDE6EC']
    b.loft([r[::-1] for r in rings], lambda i, j: paint[::-1][(j - 1) % 7] if (j - 1) % 14 < 7 else paint[(j - 1) % 7])

    g = Clay('guard', 0.0034, 270, edge=0.0015, light=1.2)
    f = Clay('finials', 0.0034, 120, light=1.2)
    for s in (1, -1):
        g.add(curve([(0, 0.086, 0), (s * 0.066, 0.094, 0), (s * 0.110, 0.121, 0)], [0.0125, 0.0086, 0.0108], 8), DARK, 'root', 0.004)
        f.add(ball((s * 0.116, 0.126, 0), 0.0150), BRASS, 'root', 0)
    h = Clay('grip', 0.0030, 380, edge=0.002)
    core = cone((0, -0.090, 0), (0, 0.075, 0), 0.0170, 0.0190)
    h.add(wrap(core, 0.0165, 0.0036), LEATHER, 'root', 0)
    h.paint(shift(core, lambda p: np.full(len(p), 0.0004)), '#4A1C1C', 0.0016, 0.8)

    # The block and the pommel are filed, not cast: hard-edged like the blade.
    k = Facets('fittings', light=0.4)
    sq = lambda w, d, c, y: ring([(w, d - c), (w - c, d), (-w + c, d), (-w, d - c), (-w, -d + c), (-w + c, -d), (w - c, -d), (w, -d + c)], y)[::-1]
    k.loft([sq(0.026, 0.0165, 0.004, 0.070), sq(0.031, 0.0205, 0.005, 0.076), sq(0.031, 0.0205, 0.005, 0.098), sq(0.024, 0.0150, 0.004, 0.106)], lambda i, j: ('#5D6874', '#8492A0', '#A9B6C2')[i])
    lozenge = lambda r, z: np.array([[r * np.sin(a), 0.087 + r * 1.0 * np.cos(a), z] for a in np.radians(np.arange(0, 360, 90))])
    k.loft([lozenge(0.0105, 0.018)[::-1], lozenge(0.0105, 0.0222)[::-1], lozenge(0.0050, 0.0245)[::-1]], lambda i, j: (BRASS, '#F2CC78')[i])
    disc = lambda r, z: np.array([[r * np.sin(a), -0.113 + r * np.cos(a), z] for a in np.radians(np.arange(0, 360, 22.5))])[::-1]
    k.turn([disc(1e-4, -0.0155), disc(0.0090, -0.0155), disc(0.0105, -0.0130), disc(0.0190, -0.0130), disc(0.0245, -0.0070), disc(0.0245, 0.0070), disc(0.0190, 0.0130),
            disc(0.0105, 0.0130), disc(0.0090, 0.0155), disc(1e-4, 0.0155)], [BRASS, '#5D6874', '#8492A0', '#B4C0CB', '#8492A0', '#B4C0CB', '#8492A0', '#5D6874', BRASS])
    collar = lambda r, y: np.array([[r * np.cos(a), y, r * np.sin(a)] for a in np.radians(np.arange(0, 360, 30))])[::-1]
    k.turn([collar(0.012, -0.095), collar(0.0215, -0.092), collar(0.0215, -0.084), collar(0.016, -0.081)], ['#A8762E', BRASS, '#F2CC78'])
    return weapon('sword-iron', [b, k, g, f, h])


MATTER = {STEEL: 'metal', EDGE: 'metal', FULLER: 'metal', DARK: 'metal', LEATHER: 'leather', BRASS: 'metal', '*': 'metal'}
APART = True
FINE = {'*': .35}
