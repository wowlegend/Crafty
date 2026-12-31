"""What one with an answer of its own bears (src/render/TraitLook.tsx), each thing a node that the game holds before it, sets on its back or hangs over it.
`ward`: a door of black iron with a spiral of cold light, on which spells break. `sword`: the great pale blade of one in plate, runes burning down it while it is closed.
`quill`: one quill of a mane that burns at its tips. `seed`: a mender's, a green light in a cage of roots."""
import numpy as np

from goods import _bow, _field, _heater, closed, facets, jewel
from kit import Arm
from lord_gear import lit, spiral
from shape import blade, boulder, dome, face, lathe, leaf, rot, spline, tube
from stuff import bone, cord, gold, leather, paint, steel, wood

COLD = '#5FD8FF'


def ward(a):
    K = dict(node='ward', pivot=(0, 0, 0))
    w, h = 0.150, 0.205
    o, bend = _heater(w, h), _bow(0.046, w)

    def lines(g):
        line = spiral(g, 0, 0.048, 0.078, 0.0205, 0.15)
        a_ = g.x.abs()
        ladder = (g.y * 40).fract().step(0.42, 0.34) * (a_ - 0.012).abs().step(0.0055, 0.0042) * g.y.step(-0.040, -0.044) * g.y.step(-0.150, -0.144)
        r = (g.x * g.x + (g.y - 0.048) * (g.y - 0.048)).sqrt()
        rays = ((g.atan2(g.x, g.y - 0.048) * 14 / (2 * np.pi)).fract() - 0.5).abs().step(0.10, 0.06) * (r - 0.100).abs().step(0.011, 0.009) * g.y.step(-0.034, -0.026)
        return line.max(ladder).max(rays) * g.z.step(0.004, 0.010)
    slab = lit(steel('#33506C', '#0B141F', rough=0.38, hammer=1.5, scratch=0.9, seed=4, shine='#9CC8E8'), lines, COLD, deep=0.0030)
    a.add(_field(o * 0.985, 0.006, 0.0, rows=11).warp(bend), slab, sharp=50, **K)
    iron = steel('#4B4F5C', '#12121A', rough=0.42, hammer=1.1, scratch=0.5, seed=8, shine='#AEBBD0')
    P = np.column_stack([o, np.zeros(len(o))])
    a.add(closed(bend(P), 0.0120, 7), iron, sharp=60, **K)
    for k in range(1, len(o), 4):
        p = bend(P[k:k + 1])[0]
        a.add(dome(0.0070, 0.0066, 7).at(p[0], p[1], p[2] + 0.0100, rot(90)), iron, sharp=60, **K)
    for x, L in ((-0.128, 0.062), (0, 0.090), (0.128, 0.062)):  # it was a gate: its spikes still stand
        p = bend(np.array([[x, h * (0.90 if x else 0.985), 0]]))[0]
        a.add(tube([p, p + [x * 0.10, L * 0.5, 0.004], p + [x * 0.30, L, 0]], [0.0125, 0.0100, 0.0008], n=6, steps=5), iron, sharp=40, **K)


def sword(a):
    K = dict(node='sword', pivot=(0, 0, 0))
    ys = np.concatenate([[0.060, 0.085], np.linspace(0.12, 0.66, 12), [0.70, 0.745, 0.790]])
    wide = np.interp(ys, [0.06, 0.085, 0.12, 0.45, 0.66, 0.70, 0.79], [0.034, 0.044, 0.041, 0.047, 0.056, 0.050, 0.0008])
    rows = []
    for i, y in enumerate(ys):
        q = dict(y=y, w=wide[i], t=float(np.interp(y, [0.06, 0.6, 0.79], [0.0125, 0.0090, 0.0010])), e=min(0.013, wide[i] * 0.5), f=min(0.013, wide[i] * 0.3), d=0.0030 if y < 0.66 else 0.0)
        bite = {5: ('n', 0.012), 8: ('m', 0.015), 11: ('n', 0.009)}.get(i)
        rows += [{**q, 'y': y - 0.008}, {**q, bite[0]: bite[1]}, {**q, 'y': y + 0.007}] if bite else [q]

    def runes(g):
        n, v = ((g.y - 0.095) / 0.060).floor(), ((g.y - 0.095) / 0.060).fract() - 0.5
        u = g.x / 0.0125
        r = lambda s: ((n * 12.9898 + s).sin() * 43758.5453).fract()  # noqa: E731
        stroke = lambda d: d.abs().step(0.16, 0.10)  # noqa: E731
        return stroke(u + (r(1.0) - 0.5) * 0.6).max(stroke(u - (v - 0.1) * (2.0 + r(2.0)))).max(stroke((v - (r(4.0) - 0.5) * 0.5) * 3 + u * 0.6)) * u.abs().step(0.82, 0.74) * v.abs().step(0.40, 0.34) * g.y.step(0.092, 0.098) * g.y.step(0.640, 0.632)
    pale = steel('#EEF3F8', '#7C8A99', rough=0.38, hammer=0.8, scratch=1.0, dirt=0.5, seed=5, shine='#FFFFFF', groove='#8D9AAB', height=lambda g: runes(g) * -0.0010, glow=lambda g: g.scale('#CFEFFF', runes(g)))
    a.add(blade(rows), pale, sharp=9, **K)
    horn = bone('#D8CDB4', '#5A4630', seed=4)
    for s in (1, -1):
        a.add(tube(spline([(s * 0.008, 0.052, 0), (s * 0.055, 0.050, 0.002), (s * 0.098, 0.030, 0.004), (s * 0.124, -0.012, 0.002)], 9), [0.0185, 0.0150, 0.0105, 0.0010], n=7, flat=0.8), horn, sharp=70, **K)
    a.add(lathe([(0.018, 0.030), (0.030, 0.040), (0.032, 0.056), (0.024, 0.070)], 10, squash=0.7), gold('#E8C27A', '#6A4218', rough=0.32, hammer=0.6), sharp=50, **K)
    a.add(lathe([(0.0125, -0.175), (0.0138, -0.10), (0.0135, 0.034)], 9), leather('#4A3A3A', '#171012', pitch=0.019, rise=0.0020, seed=3), sharp=60, **K)
    a.add(lathe([(0.0001, -0.212), (0.018, -0.205), (0.024, -0.190), (0.016, -0.174), (0.0001, -0.170)], 10), steel('#8C96A4', '#2A303A', rough=0.34, hammer=1.0), sharp=50, **K)


def quill(a):
    K = dict(node='quill', pivot=(0, 0, 0))

    def ash(g):
        o = steel('#3A2A2C', '#0C0708', rough=0.30, hammer=0.4, brushed=1.6, scratch=0.6, seed=2, shine='#C08A70')(g)
        t = (g.y / 0.30 + (g.noise(60, 3, seed=4) - 0.5) * 0.35).clamp()
        seam = g.cells(30, 'DISTANCE_TO_EDGE', at=g.vec(g.x * 2.2, g.y * 0.55, g.z * 2.2)).step(0.10, 0.02)
        hot = (t.step(0.45, 0.95) + seam * t.step(0.05, 0.5) * 0.8).clamp()
        return {**o, 'metal': g.const(0), 'colour': g.mix(o['colour'], '#3A0C02', hot), 'glow': g.scale(g.mix('#FF3C06', '#FFC04A', t.step(0.6, 1.0)), hot * 0.95)}
    a.add(tube([(0, -0.03, 0), (0, 0.08, 0.012), (0, 0.20, 0.006), (0, 0.30, -0.030)], [0.016, 0.021, 0.013, 0.0006], n=6, steps=7, flat=0.5, up=(0, 0, 1)), ash, sharp=50, **K)
    a.add(tube([(0.008, -0.03, 0), (0.030, 0.05, 0.008), (0.050, 0.135, -0.008)], [0.011, 0.012, 0.0006], n=5, steps=5, flat=0.5), ash, sharp=50, grain=0.7, **K)


def seed(a):
    K = dict(node='seed', pivot=(0, 0, 0))
    root = wood('#9C7446', '#3A2412', seed=5, rough=0.7)
    for i in range(5):
        t = i / 5 * 2 * np.pi
        way = [(r * np.sin(t + q), y, r * np.cos(t + q)) for r, y, q in ((0.006, -0.150, 0), (0.040, -0.088, 0.5), (0.078, -0.010, 1.0), (0.060, 0.068, 1.5), (0.014, 0.112, 2.0), (0.030, 0.150, 2.6))]
        a.add(tube(way, [0.0070, 0.0105, 0.0095, 0.0080, 0.0062, 0.0006], n=6, steps=13, up=(0, 1, 0)), root, sharp=70, grain=0.8, **K)
    green = jewel('#6CF25A', '#1E8A2C', '#E8FFC8', seed=2, metal=0.1, light=1.0, inner=26)
    a.add(facets(boulder(np.random.default_rng(3), (0.042, 0.058, 0.042), n=30, flat=0.3), 3), green, sharp=8, **K)
    leafy = paint('#5FBF4E', rough=0.5, dark=0.35, seed=1)
    for i in range(4):
        t = i * 1.9 + 0.4
        d = np.array([np.sin(t), 0.55, np.cos(t)])
        a.add(leaf(0.090, 0.024, fold=0.3, curl=0.022, thick=0.0016, n=5).at(0.012 * np.sin(t), 0.104, 0.012 * np.cos(t), face(d)), leafy, sharp=60, grain=0.8, **K)
    a.add(tube([(0.014 * np.sin(t), -0.120 + 0.003 * np.sin(3 * t), 0.014 * np.cos(t)) for t in np.linspace(0, 4 * np.pi, 17)], [0.0036], n=5), cord(), sharp=70, **K)


def make():
    a = Arm('rank-trait', sizes=((1024, 512), (1024, 1024)), density=900, wear=(0.004, 0.014, 0.05), hide=0.003, fold=70)
    ward(a)
    sword(a)
    quill(a)
    seed(a)
    return a
