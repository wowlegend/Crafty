"""Sunsplitter (legendary): a great sword of pale gold steel, its edges and its groove alight, rising out of a sun."""
import numpy as np

from kit import Arm
from shape import blade, lathe, plate, tube
from stuff import gold, leather, srgb, steel

HOT, SUN, AMBER = srgb('#FFF6D8'), srgb('#FFC93A'), srgb('#FF8A14')


def _rays(n, long, short, base, squash):
    """A sunburst's outline, counter-clockwise: straight rays and short ones by turns."""
    o = []
    for i in range(n):
        a = 2 * np.pi * i / n
        r = (long if i % 2 == 0 else short) * (1 + squash * np.cos(2 * a))
        w = np.pi / n
        o += [(base * np.cos(a - w), base * np.sin(a - w)), (base * 1.18 * np.cos(a - w * 0.55), base * 1.18 * np.sin(a - w * 0.55)), (r * np.cos(a), r * np.sin(a)), (base * 1.18 * np.cos(a + w * 0.55), base * 1.18 * np.sin(a + w * 0.55))]
    return np.array(o)


def make():
    a = Arm('sunsplitter', sizes=((1024, 512), (1024, 1024)), density=1150, extras={'light': 'breathe'})
    ys = np.concatenate([[0.110, 0.150, 0.190, 0.215, 0.235], np.linspace(0.30, 0.88, 9), [0.920, 0.955, 0.990, 1.020]])
    wide = lambda y: np.interp(y, [0.11, 0.150, 0.190, 0.215, 0.235, 0.30, 0.60, 0.88, 0.92, 0.955, 0.99, 1.02], [0.030, 0.032, 0.037, 0.055, 0.0475, 0.0460, 0.0430, 0.0400, 0.0365, 0.0275, 0.0140, 0.0006])
    rows = [dict(y=y, w=wide(y), t=np.interp(y, [0.11, 0.88, 1.02], [0.0088, 0.0062, 0.0008]), e=min(0.0125, wide(y) * 0.6), f=0.0068 * np.interp(y, [0.11, 0.18, 0.62, 0.74], [0.4, 1, 0.8, 0.04]), d=0.0036 * np.interp(y, [0.11, 0.18, 0.62, 0.74], [0.3, 1, 1, 0])) for y in ys]

    def script(k):
        # Three broad rays cut into each side of the flat, fanning up from the sun, inside a line that follows the edge.
        half = k.y.step(0.235, 0.88) * -0.006 + 0.0305
        fan = k.atan2(k.x.abs() - 0.0085, k.y + 0.02)
        ray = ((fan * 34).fract() - 0.5).abs().step(0.16, 0.10) * k.y.step(0.235, 0.245) * k.y.step(0.60, 0.44) * k.x.abs().step(half - 0.0010, half - 0.0022)
        line = (k.x.abs() - half).abs().step(0.0011, 0.0006) * k.y.step(0.235, 0.24) * k.y.step(0.90, 0.88)
        return ray.max(line) * -0.0010

    def light(k):
        zone = k.attr('zone')
        edge, groove = (zone - 1).abs().step(0.5, 0.4), (zone - 2).abs().step(0.5, 0.4)
        w = k.noise(30, 3, seed=3)
        rim = k.edge().step(0.1, 0.8)
        g_ = groove * k.y.step(0.76, 0.40) * (0.35 + w * 0.5)
        return k.mix(k.scale('#FF9A0E', edge * (0.06 + rim * 0.55 + (w - 0.5) * 0.12)), k.mix('#FF8A0C', '#FFD978', k.x.abs().step(0.0042, 0.0004)), g_)
    pale = steel('#F6E9CC', '#B08A52', rough=0.22, brushed=0.8, scratch=0.25, dirt=0.4, ground='#FFE9A8', groove='#FFCF60', seed=5, height=script, glow=light, shine='#FFFDF0')
    a.add(blade(rows), pale, sharp=9)

    au = gold('#FFC23C', '#A35C12', rough=0.20, hammer=0.25, seed=2)
    c = np.array([0, 0.104])
    a.add(plate(_rays(16, 0.090, 0.066, 0.045, 0.32) + c, 0.0050, 0.0022), au, sharp=20)
    a.add(plate(_rays(16, 0.062, 0.056, 0.042, 0.06) @ np.array([[np.cos(0.196), np.sin(0.196)], [-np.sin(0.196), np.cos(0.196)]]) + c, 0.0085, 0.0022), gold('#FFDB7C', '#B06A18', rough=0.2, hammer=0.1, seed=4), sharp=20)
    circ = lambda r, n=28: [(r * np.cos(t), r * np.sin(t)) for t in np.arange(n) / n * 2 * np.pi]
    a.add(plate(np.array(circ(0.0400)) + c, 0.0125, 0.0040), au, sharp=30)
    for s in (1, -1):
        rim = tube([(0.0275 * np.cos(t), 0.104 + 0.0275 * np.sin(t), s * 0.0128) for t in np.linspace(0, 2 * np.pi, 25)], [0.0030], n=6)
        a.add(rim, gold('#FFE08C', '#B06A18', rough=0.18, hammer=0, seed=6), sharp=80)
        dome = lathe([(0.0230, 0.0), (0.0215, 0.0045), (0.0160, 0.0085), (0.0080, 0.0108), (0.0004, 0.0115)], 18)
        v = dome.v
        dome.v = np.stack([v[:, 0], 0.104 + v[:, 2] * -s, s * (0.0110 + v[:, 1])], 1)
        a.add(dome, lambda p: AMBER * 0.36 + (HOT * 0.85 - AMBER * 0.36) * np.clip(1.15 - np.hypot(p[:, 0], p[:, 1] - 0.104) / 0.0185, 0, 1)[:, None] ** 1.5, kind='glow', sharp=180)
    a.add(lathe([(0.0140, -0.200), (0.0178, -0.176), (0.0162, -0.120), (0.0172, -0.066), (0.0162, -0.020), (0.0180, 0.020), (0.0166, 0.052), (0.0170, 0.072)], 14, squash=0.88), leather('#FBF1DE', '#A07A4A', pitch=0.0170, rise=0.0019, wire='#FFC94A', seed=3), sharp=60)
    for y in (0.052, -0.070, -0.205):
        a.add(lathe([(0.0170, y), (0.0212, y + 0.003), (0.0196, y + 0.006), (0.0212, y + 0.009), (0.0170, y + 0.012)], 16, squash=0.9), au, sharp=40)
    p = np.array([0, -0.226])
    a.add(plate(_rays(12, 0.0330, 0.0270, 0.0200, 0.0) + p, 0.0050, 0.0018), au, sharp=20)
    a.add(plate(np.array(circ(0.0175, 20)) + p, 0.0090, 0.0032), au, sharp=30)
    for s in (1, -1):
        a.add(plate(np.array(circ(0.0088, 12)) + p, 0.0020, 0.0018, z=s * 0.0095), lambda q: np.tile(SUN * 0.42, (len(q), 1)), kind='glow', sharp=30)
    return a
