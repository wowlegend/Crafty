"""What a rank of the night wears (src/render/RankWear.tsx), each thing a node that the game sets on a skull or a back, as tall as it needs it.
`coal`: a horn of live coal. `shard-*`: blood of the moon turned to crystal, breaking out of the bone.
`banner`: a captain's: a charred spear with a stolen coal caged at its head, and hanging from it `cloth`, burnt off at the foot, with a fire struck through."""
import numpy as np

from goods import facets, jewel, shell
from kit import Arm
from shape import Mesh, boulder, crystal, face, lathe, tube
from stuff import bone, coal, cord, steel, wood

G = np.random.default_rng(23)
WIDE, LONG, TONGUE = 0.300, 0.300, 0.085


def foot(x, m=np):
    """How far down the cloth hangs at x: burnt into tongues."""
    t = ((x / 0.100 + 0.5) % 1 - 0.5) if m is np else (x / 0.100 + 0.5).fract() - 0.5
    return LONG + (np.abs(t) if m is np else t.abs()) * 2 * TONGUE + x * 0.12


def banner_cloth(g):
    fine, big = g.noise(260, 3, seed=2), g.noise(26, 4, 0.6, seed=4)
    weave = ((g.y * 420).fract() - 0.5).abs() + ((g.x * 420).fract() - 0.5).abs()
    left = foot(g.x, g) + g.y + (big - 0.5) * 0.10 + (fine - 0.5) * 0.02 - 0.012  # what is left of it, from the burnt edge up

    def drop(k, y0):
        s = ((g.y - y0) / (0.150 * k)).clamp()
        r = 1 - s
        x = g.x + s * r * 0.030
        return (s * r * r * r * 0.0290 * k * k - x * x).step(0.0, 0.00022)
    flame = drop(1.0, -0.232) * (1 - drop(0.52, -0.224))
    strike = ((g.x * 0.80 - (g.y + 0.172) * 0.60).abs()).step(0.0085, 0.0062) * (g.x.abs()).step(0.090, 0.082)
    band = (g.y + 0.036).abs().step(0.0065, 0.0050).max((g.y + 0.050).abs().step(0.0028, 0.0018))
    mark = (flame.max(strike)).max(band) * (big * 0.6 + fine * 0.6).step(0.36, 0.52)
    c = g.mix(g.scale('#C4261C', 0.50), '#C4261C', (big * 0.9 + weave * 0.35).clamp())
    c = g.mix(c, '#F0E0B6', mark * 0.92)
    c = g.mix(c, '#120806', left.step(0.085, 0.022))
    rim = left.step(0.030, 0.016) * left.step(-0.004, 0.006) * fine.step(0.36, 0.56)
    return dict(colour=c, rough=g.const(0.86), metal=g.const(0), height=weave * 0.0003 + big * 0.0006 + mark * 0.0004, glow=g.mix(g.scale('#FF5A10', rim * 0.9 + mark * left.step(0.02, 0.09) * 0.16), '#FFC04A', rim * left.step(0.018, 0.008)))


def sheet(nu=25, nv=15, thick=0.0034):
    def at(u, v):
        x = (u - 0.5) * WIDE * (1 - 0.06 * v)
        y = -v * foot((u - 0.5) * WIDE)
        return x, y, 0.017 * np.sin(u * 9.4 + v * 2.2) * (0.25 + v) + 0.030 * v * v
    return shell(at, nu, nv, thick)


def make():
    a = Arm('rank-gear', sizes=((1024, 512), (1024, 1024)), density=820, wear=(0.004, 0.014, 0.05), hide=0.003, fold=70)

    B = dict(node='banner')
    a.pivots['banner'] = np.zeros(3)
    pole = [(0.004, -0.54, 0), (-0.004, -0.36, 0.003), (0.003, -0.16, -0.002), (0, 0.075, 0)]
    char = wood('#6A4630', '#1D120C', seed=2, rough=0.7)
    iron, rope = steel('#5A545C', '#17121A', rough=0.42, hammer=1.0, scratch=0.4, seed=6), cord('#C9A468', '#5C3E1E')
    a.add(tube(pole, [0.0105, 0.0125, 0.0120, 0.0110], n=9, steps=14, up=(0, 0, 1)), char, sharp=60, grain=0.7, **B)
    a.add(tube([(-0.188, -0.006, 0.013), (-0.06, 0.002, 0.014), (0.07, 0.0, 0.014), (0.186, 0.010, 0.013)], [0.0060, 0.0085, 0.0085, 0.0055], n=8, steps=10, up=(0, 0, 1)), char, sharp=60, grain=0.7, **B)
    for s in (1, -1):
        a.add(tube([(s * -0.020, -0.017, 0.012), (0, 0, 0.029), (s * 0.020, 0.018, 0.012), (0, 0.003, -0.016), (s * -0.020, -0.017, 0.012)], [0.0052], n=6, steps=20), rope, sharp=70, **B)
    for x in (-0.128, -0.064, 0.064, 0.128):
        a.add(tube([(x + 0.012 * np.sin(t) * 0.35, 0.002 + 0.0150 * np.cos(t), 0.013 + 0.0150 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 11)], [0.0036], n=5, up=(1, 0, 0)), rope, sharp=70, **B)
    s = sheet()
    a.add(Mesh(s.v + np.array([0, -0.008, 0.016]), s.f), banner_cloth, sharp=80, node='cloth', pivot=(0, 0, 0))
    for x, k in ((-0.176, 1.0), (0.174, 0.8)):  # teeth on strings
        a.add(tube([(x, -0.004, 0.013), (x, -0.040 * k, 0.014)], [0.0016], n=4), rope, sharp=70, **B)
        a.add(tube([(x, -0.036 * k, 0.014), (x + 0.004, -0.066 * k, 0.017), (x - 0.002, -0.100 * k, 0.030)], [0.0088, 0.0074, 0.0008], n=7, steps=8), bone(), sharp=60, **B)
    # The cage at its head: four iron tongues round a coal.
    a.add(lathe([(0.0125, 0.052), (0.0185, 0.060), (0.0175, 0.078), (0.0230, 0.088), (0.0001, 0.092)], 12), iron, sharp=40, **B)
    a.add(boulder(np.random.default_rng(5), (0.026, 0.032, 0.026), n=34, flat=0.35).at(0, 0.122, 0), coal(gap=0.15, scale=44, seed=3), sharp=26, **B)
    for t in np.arange(4) / 4 * 2 * np.pi + 0.4:
        c, z = np.sin(t), np.cos(t)
        a.add(tube([(0.018 * c, 0.082, 0.018 * z), (0.040 * c, 0.108, 0.040 * z), (0.036 * c, 0.146, 0.036 * z), (0.010 * c, 0.182, 0.010 * z), (0.006 * c, 0.226 if t < 1 else 0.200, 0.006 * z)], [0.0070, 0.0072, 0.0060, 0.0046, 0.0008], n=6, steps=12, up=(0, 1, 0)), iron, sharp=50, **B)

    # A horn of coal: a crooked spike, split at its foot.
    fire = lambda k: coal(crust='#1C1210', gap=0.10, scale=33, seed=k)
    C = dict(node='coal', pivot=(0, 0, 0))

    def horn(way, r, seed):
        g = np.random.default_rng(seed)
        m = tube(way, r, n=7, steps=9, up=(0, 0, 1))
        m.v = m.v + g.uniform(-1, 1, m.v.shape) * 0.0055 * np.clip(1 - m.v[:, 1:2] / 0.34, 0.1, 1)
        return m
    a.add(horn([(0, -0.02, 0), (0.012, 0.10, 0.006), (0.004, 0.21, -0.002), (-0.018, 0.34, -0.016)], [0.052, 0.046, 0.030, 0.0015], 1), fire(1), sharp=30, **C)
    a.add(horn([(0.026, -0.02, 0.012), (0.056, 0.055, 0.022), (0.060, 0.125, 0.014)], [0.030, 0.022, 0.0015], 2), fire(2), sharp=30, **C)
    a.add(horn([(-0.024, -0.02, -0.010), (-0.058, 0.040, -0.016), (-0.074, 0.098, -0.010)], [0.028, 0.019, 0.0015], 3), fire(3), sharp=30, **C)

    wine = lambda k: jewel('#C4102E', '#3A0010', '#FF8A86', seed=k, metal=0.3, light=0.34, inner=22)
    for i, sides in enumerate((((0.055, 0.17, 22, 24), (-0.050, 0.13, -25, -14), (0.006, 0.10, -8, -40)), ((0.050, 0.12, 30, -18), (-0.056, 0.19, -20, 12)))):
        K = dict(node=f'shard-{i}', pivot=(0, 0, 0))
        a.add(facets(crystal(0.36, 0.050, sides=6, tip=0.42, seed=3 + i, base=0.62, slant=0.5, foot=-0.02), i), wine(i), sharp=8, bevel=0.0012, **K)
        for j, (x, h, lean, fore) in enumerate(sides):
            d = (np.sin(np.radians(lean)), 1, np.sin(np.radians(fore)))
            a.add(facets(crystal(h + 0.03, 0.026 + 0.05 * h, sides=5, tip=0.5, seed=11 + j + 7 * i, base=0.7, slant=0.6, foot=-0.03), j).at(x * 0.55, 0, fore * 0.0006, face(d)), wine(j + 2), sharp=8, bevel=0.0010, **K)
    return a
