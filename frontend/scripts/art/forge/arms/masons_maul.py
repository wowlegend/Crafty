"""The mason's maul (uncommon): a dressed keystone banded in iron on a two-handed ash haft. It built the wall; it can unbuild it."""
import numpy as np

from kit import Arm
from shape import box, dome, lathe, loft, rot
from stuff import cloth, gold, leather, steel, stone, wood
from wood_axe import haft


def make():
    a = Arm('masons-maul', sizes=((1024, 512), (1024, 1024)), density=1000, wear=(0.004, 0.012, 0.04))
    a.add(haft([(0.0, -0.340), (0.002, -0.20), (0.0, 0.0), (-0.002, 0.25), (0.0, 0.50), (0.0, 0.640)], [(0.0165, 0.0150), (0.0170, 0.0150), (0.0165, 0.0148), (0.0170, 0.0150), (0.0185, 0.0160)]), wood('#D9A45C', '#86501F', seed=11, wear=0.9), sharp=60)
    # The head: a wedge-shaped block, wider at its striking face, its corners knocked off by work.
    g = np.random.default_rng(14)
    rings = []
    for x, h, d in ((-0.128, 0.060, 0.054), (-0.120, 0.069, 0.063), (-0.070, 0.067, 0.061), (0.0, 0.061, 0.056), (0.070, 0.056, 0.052), (0.106, 0.053, 0.049), (0.114, 0.044, 0.041)):
        c = 0.012
        o = [(h - c, d), (h, d - c), (h, -d + c), (h - c, -d), (-h + c, -d), (-h, -d + c), (-h, d - c), (-h + c, d)]
        rings.append([(x + g.uniform(-0.0016, 0.0016), 0.545 + y + g.uniform(-0.0018, 0.0018), z + g.uniform(-0.0018, 0.0018)) for y, z in o])

    def chisel(k):
        # The mason's own dressing: slanted strokes of the point across each face, inside a smooth drafted margin.
        u = (((k.y + k.z) * 0.8 + k.x * 0.55) * 78 + (k.noise(30, 2, seed=2) - 0.5) * 1.6).fract()
        face_ = k.x.abs().step(0.108, 0.098)
        return (u - 0.5).abs().step(0.16, 0.05) * face_ * k.noise(24, 3, seed=5).step(0.42, 0.62) * -0.0009
    a.add(loft(rings), stone('#C3CCD2', '#75828D', seed=5, grain=0.75, height=chisel, moss='#6E9440'), sharp=22)
    iron = steel('#7B8794', '#343D47', rough=0.42, hammer=1.0, scratch=0.5, seed=6)
    for x, h, d in ((-0.092, 0.0705, 0.0645), (0.086, 0.0572, 0.0532)):
        c = 0.012
        o = lambda q: [(h + q - c, d + q), (h + q, d + q - c), (h + q, -d - q + c), (h + q - c, -d - q), (-h - q + c, -d - q), (-h - q, -d - q + c), (-h - q, d + q - c), (-h - q + c, d + q)]
        band = loft([[(x + dx, 0.545 + y, z) for y, z in o(q)] for dx, q in ((-0.0125, -0.003), (-0.0125, 0.0025), (-0.0100, 0.0048), (0.0100, 0.0048), (0.0125, 0.0025), (0.0125, -0.003))])
        a.add(band, iron, sharp=25)
        for s in (1, -1):
            for y in (0.030, -0.030):
                a.add(dome(0.0058, 0.0042).at(x, 0.545 + y, s * (d + 0.0046), rot(90 * s)), iron, sharp=60)
    for y in (0.470, 0.612):
        a.add(lathe([(0.0200, y), (0.0290, y + 0.003), (0.0290, y + 0.012), (0.0200, y + 0.015)], 12, squash=0.9), iron, sharp=30)
    a.add(box(0.0042, 0.014, 0.0125).at(0.0, 0.640, 0, rot(0, 0, 3)), iron, sharp=30, bevel=0.0012)
    grip = leather('#C9862F', '#53300E', pitch=0.0175, rise=0.0020, seed=6)
    for lo, hi in ((-0.115, 0.095), (0.185, 0.300)):
        a.add(lathe([(0.0176, lo), (0.0188, lo + 0.007), (0.0188, hi - 0.007), (0.0176, hi)], 12, squash=0.9), grip, sharp=60)
        for y in (lo, hi):
            a.add(lathe([(0.0180, y - 0.004), (0.0208, y - 0.002), (0.0208, y + 0.002), (0.0180, y + 0.004)], 12, squash=0.9), cloth('#2E6FD0', seed=1), sharp=70)
    a.add(lathe([(0.0001, -0.366), (0.0150, -0.362), (0.0215, -0.350), (0.0205, -0.330), (0.0170, -0.322)], 12, squash=0.92), gold('#E0A848', '#7A4A12', rough=0.32, hammer=0.8, seed=2), sharp=35)
    return a
