"""The hunting spear (common): ash wood with the bark still on its grip, a broad leaf of steel, two feathers from the last hunt."""
import numpy as np

from kit import Arm
from shape import blade, lathe, leaf, face, tube
from stuff import cord, paint, steel, wood


def make():
    a = Arm('hunting-spear', sizes=((1024, 256), (1024, 512)), density=1100)
    y = np.linspace(-0.62, 0.655, 16)
    shaft = lathe([(0.0128 - 0.0022 * (k + 0.62) / 1.28 + 0.0007 * np.sin(k * 23), k) for k in y], 9)
    shaft = shaft.warp(lambda v: v + np.stack([0.0030 * np.sin(v[:, 1] * 6.1), 0 * v[:, 0], 0.0024 * np.cos(v[:, 1] * 4.7)], 1))
    a.add(shaft, wood('#D7A462', '#8A5427', seed=2, wear=0.7), sharp=60)
    ys = [0.640, 0.668, 0.690, 0.715, 0.745, 0.780, 0.820, 0.858, 0.888, 0.905]
    w = [0.0120, 0.0135, 0.0235, 0.0320, 0.0345, 0.0320, 0.0255, 0.0160, 0.0070, 0.0005]
    a.add(blade([dict(y=k, w=q, t=np.interp(k, [0.64, 0.70, 0.905], [0.0105, 0.0062, 0.0008]), e=min(0.0105, q * 0.6), f=0.0022, d=-0.0018 if k < 0.88 else 0.0) for k, q in zip(ys, w)]),
          steel('#CDD8E2', '#5E6B78', rough=0.28, hammer=0.7, scratch=0.6, seed=2), sharp=9)
    iron = steel('#8C98A4', '#3E4751', rough=0.42, hammer=0.9, scratch=0.3, seed=4)
    a.add(lathe([(0.0138, 0.585), (0.0150, 0.592), (0.0145, 0.640), (0.0125, 0.662)], 10), iron, sharp=40)
    for s in (1, -1):  # the bar that keeps a boar off the hunter's hands
        a.add(tube([(s * 0.010, 0.612, 0), (s * 0.034, 0.612, 0), (s * 0.048, 0.619, 0)], [0.0072, 0.0060, 0.0030], n=6, steps=5), iron, sharp=50)
    twine = cord('#E2B968', '#6E4620', pitch=0.0066, seed=1)
    a.add(lathe([(0.0140, 0.520), (0.0152, 0.526), (0.0152, 0.578), (0.0142, 0.586)], 10), twine, sharp=60)
    a.add(lathe([(0.0142, -0.078), (0.0156, -0.070), (0.0156, 0.060), (0.0144, 0.068)], 10), twine, sharp=60)
    for i, (c, side) in enumerate((('#2E8BE6', 1), ('#F0702A', -1))):
        d = np.array([side * 0.55, -1.0, 0.30 * side])
        root = np.array([side * 0.0135, 0.532, 0.004])
        a.add(tube([root, root + d * 0.012], [0.0016, 0.0012], n=5), twine, sharp=80)
        f = leaf(0.090, 0.0125, fold=0.12, curl=0.014, thick=0.0010, n=8, notch=0.06).at(*(root + d * 0.012), R=face(d, (0, 0, 1)))
        quill = paint(c, rough=0.62, seed=i)
        a.add(f, quill, sharp=50)
    a.add(lathe([(0.0001, -0.655), (0.0072, -0.645), (0.0140, -0.622), (0.0142, -0.592), (0.0128, -0.586)], 9), iron, sharp=40)
    return a
