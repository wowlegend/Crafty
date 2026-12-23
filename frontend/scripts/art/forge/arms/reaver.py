"""The reaver (uncommon): a raider's bearded axe. Blue enamel runs in the waves cut into its cheek; the beard hooks a shield."""
import numpy as np

from kit import Arm
from shape import axe, dome, lathe, rot, spline, tube
from stuff import gold, honed, leather, painted, steel, wood
from wood_axe import haft


def make():
    a = Arm('reaver', sizes=((1024, 512),), density=1150)
    a.add(haft([(0.006, -0.200), (0.0, -0.10), (0.0, 0.05), (0.006, 0.25), (0.004, 0.45), (0.0, 0.600), (-0.001, 0.655)], [(0.0165, 0.0135), (0.0158, 0.0130), (0.0160, 0.0130), (0.0160, 0.0128), (0.0165, 0.0130)]), wood('#8E5330', '#3A1C0E', seed=9, wear=1.1), sharp=60)

    def waves(k):
        # Three rolling lines that follow the edge, and a ring of beads at the eye.
        r = ((k.x - 0.045).pow(2) + (k.y - 0.545).pow(2)).sqrt()
        a_ = k.atan2(k.y - 0.545, k.x * -1 + 0.045)
        w = r + (a_ * 9).sin() * 0.0042
        line = (((w - 0.112) / 0.0165).fract() - 0.5).abs().step(0.17, 0.09) * w.step(0.111, 0.113) * w.step(0.163, 0.161)
        rim = (r - 0.098).abs().step(0.0026, 0.0014) + (r - 0.173).abs().step(0.0026, 0.0014)
        return line.max(rim.min(1.0)) * k.x.step(-0.030, -0.034)
    iron = steel('#A7B3C0', '#454F5B', rough=0.34, hammer=0.7, scratch=0.9, seed=5, height=lambda k: waves(k) * -0.0011)
    blue = painted(iron, '#1E9BE8', lambda k: waves(k).step(0.45, 0.7), chip=0.62, seed=3)
    head = axe([dict(x=0.030, lo=0.523, hi=0.573, t=0.0170), dict(x=0.012, lo=0.519, hi=0.578, t=0.0205), dict(x=-0.016, lo=0.521, hi=0.580, t=0.0185), dict(x=-0.036, lo=0.520, hi=0.590, t=0.0105, bow=0.001),
                dict(x=-0.066, lo=0.492, hi=0.612, t=0.0078, bow=0.003), dict(x=-0.092, lo=0.440, hi=0.632, t=0.0064, bow=0.008), dict(x=-0.116, lo=0.392, hi=0.646, t=0.0046, bow=0.015), dict(x=-0.136, lo=0.376, hi=0.655, t=0.0005, bow=0.023)], n=13)
    # The beard: the lower part of the blade is cut back to a hook.
    def hook(v):
        low = np.clip((0.505 - v[:, 1]) / 0.12, 0, 1)
        near = np.clip((v[:, 0] + 0.118) / 0.05, 0, 1)
        v[:, 1] += 0.058 * low * near ** 1.2
        return v
    a.add(head.warp(hook), honed(blue, '#F1F6FA', rough=0.18), sharp=20)
    spike = tube([(0.026, 0.548, 0), (0.052, 0.552, 0), (0.078, 0.546, 0), (0.104, 0.528, 0)], [0.0170, 0.0125, 0.0078, 0.0004], section=[(1, 0), (0.5, 0.6), (-0.5, 0.6), (-1, 0), (-0.5, -0.6), (0.5, -0.6)], steps=9)
    a.add(spike, steel('#A7B3C0', '#454F5B', rough=0.34, hammer=0.7, scratch=0.6, seed=8), sharp=25)
    brass = gold('#EFB044', '#84500F', rough=0.25, hammer=0.5, seed=5)
    for y in (0.500, 0.586, 0.300, -0.186):
        a.add(lathe([(0.0160, y), (0.0205, y + 0.003), (0.0190, y + 0.007), (0.0205, y + 0.011), (0.0160, y + 0.014)], 12, squash=0.84).at(0.002 if y > 0.2 else 0.004), brass, sharp=40)
    a.add(lathe([(0.0001, 0.675), (0.0100, 0.670), (0.0175, 0.657), (0.0165, 0.646)], 10, squash=0.84), brass, sharp=40)
    for s in (1, -1):
        a.add(dome(0.0085, 0.0060, 10).at(0.0, 0.549, s * 0.0195, rot(90 * s)), brass, sharp=60)
    a.add(lathe([(0.0172, -0.100), (0.0186, -0.093), (0.0184, 0.082), (0.0172, 0.090)], 12, squash=0.84), leather('#C2382C', '#4A0F0A', pitch=0.0170, rise=0.0020, seed=8, wire='#EFB044'), sharp=60)
    # A braid of red horsehair, bound in brass, hangs from the heel.
    P = spline([(0.006, -0.200, 0), (0.014, -0.225, 0.004), (0.010, -0.262, 0.002), (0.018, -0.300, -0.002)], 22)
    u = np.linspace(0, 1, 23)
    a.add(tube(P, 0.0072 * (1 + 0.24 * np.sin(u * 40)) * (1 - 0.35 * u) + 0.0004, n=7), leather('#D8452F', '#5A120A', pitch=0.0100, rise=0.0012, seed=3), sharp=80)
    a.add(tube([(0.0165, -0.296, -0.002), (0.0190, -0.307, -0.002)], [0.0070, 0.0066], n=8), brass, sharp=50)
    a.add(lathe([(0.0001, -0.345), (0.0035, -0.330), (0.0068, -0.308), (0.0050, -0.302)], 7).at(0.0190, 0, -0.002), leather('#D8452F', '#5A120A', seed=4), sharp=80)
    return a
