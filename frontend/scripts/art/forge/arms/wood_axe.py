"""The wood axe (common): a woodcutter's one-handed axe, red paint worn off its cheeks, the edge kept like a razor."""
import numpy as np

from kit import Arm
from shape import axe, box, lathe, loft, rot, spline
from stuff import honed, leather, painted, steel, wood


def haft(path, size, n=12):
    """An oval handle along a curve in the XY plane; size gives (across, through) half widths along it."""
    P = spline([(x, y, 0) for x, y in path], 18)
    u = np.linspace(0, 1, len(P))
    s = np.array(size, float)
    w, d = np.interp(u, np.linspace(0, 1, len(s)), s[:, 0]), np.interp(u, np.linspace(0, 1, len(s)), s[:, 1])
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    a = np.arange(n) / n * 2 * np.pi
    return loft([p + np.outer(np.sin(a) * k, [t[1], -t[0], 0]) + np.outer(np.cos(a) * q, [0, 0, 1]) for p, t, k, q in zip(P, T, w, d)])


def make():
    a = Arm('wood-axe', sizes=((512, 512), (1024, 512)), density=1250)
    a.add(haft([(0.018, -0.150), (0.010, -0.120), (-0.002, -0.05), (0.0, 0.05), (0.008, 0.20), (0.007, 0.34), (0.0, 0.46), (-0.001, 0.505)],
               [(0.0205, 0.0145), (0.0165, 0.0125), (0.0160, 0.0122), (0.0165, 0.0120), (0.0160, 0.0115), (0.0165, 0.0115)]), wood('#DDA458', '#8A4E20', seed=5, wear=1.0), sharp=60)
    head = axe([dict(x=0.054, lo=0.424, hi=0.482, t=0.0165), dict(x=0.050, lo=0.420, hi=0.486, t=0.0190), dict(x=0.022, lo=0.418, hi=0.488, t=0.0215), dict(x=-0.022, lo=0.420, hi=0.488, t=0.0195),
                dict(x=-0.052, lo=0.408, hi=0.492, t=0.0120, bow=0.002), dict(x=-0.082, lo=0.388, hi=0.503, t=0.0078, bow=0.006), dict(x=-0.104, lo=0.372, hi=0.512, t=0.0050, bow=0.012), dict(x=-0.122, lo=0.362, hi=0.517, t=0.0005, bow=0.018)])
    iron = steel('#97A3B0', '#424C57', rough=0.38, hammer=0.8, scratch=0.9, seed=3)
    red = lambda k: k.x.step(-0.066, -0.060) * k.x.step(0.046, 0.040)
    a.add(head, honed(painted(iron, '#D93A2B', red, chip=0.36, seed=2), '#EDF3F8', rough=0.2), sharp=22, bevel=0.0012)
    a.add(box(0.0035, 0.011, 0.0100).at(0.0, 0.507, 0, rot(0, 0, 4)), steel('#B9C4CF', '#5E6A76', rough=0.35, hammer=0.3, seed=8), sharp=30, bevel=0.0010)
    a.add(lathe([(0.0178, 0.392), (0.0192, 0.396), (0.0192, 0.412), (0.0180, 0.416)], 12, squash=0.76).at(0.004, 0, 0), leather('#8A5A34', '#3A2012', pitch=0.0082, rise=0.0014, seed=2), sharp=60)
    a.add(lathe([(0.0178, -0.072), (0.0184, -0.066), (0.0180, 0.050), (0.0174, 0.056)], 12, squash=0.80).warp(lambda v: v + np.stack([np.interp(v[:, 1], [-0.12, -0.05, 0.05], [0.010, -0.0015, 0.0]), 0 * v[:, 0], 0 * v[:, 0]], 1)), leather('#A5683A', '#3F2210', pitch=0.0150, rise=0.0018, seed=5), sharp=60)
    return a
