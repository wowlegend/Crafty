"""The watchman's pike (uncommon): the wall guard's long spear, with his lantern built into its neck and still burning."""
import numpy as np

from kit import Arm
from shape import blade, lathe, loft, ring, tube
from stuff import cloth, gold, leather, painted, srgb, steel, wood


# How far the head comes down the shaft: at its full height it stood above the player's view.
DROP = 0.17


def make():
    a = Arm('watchmans-pike', sizes=((1024, 512),), density=1000, extras={'light': 'ember'})
    y = np.linspace(-0.80, 0.600, 13)
    turn = lambda k: ((k.y / 0.150 - k.atan2(k.x, k.z) / (2 * np.pi)).fract() - 0.5).abs().step(0.27, 0.24) * k.y.step(0.10, 0.12)
    shaft = painted(painted(wood('#C98B4E', '#6A3A18', seed=7), '#2E6FD0', lambda k: k.y.step(0.09, 0.11), chip=0.60, seed=1), '#FFD257', turn, chip=0.56, seed=4)
    a.add(lathe([(0.0138, k) for k in y], 9), shaft, sharp=60)
    iron = steel('#6F7B8A', '#2A313B', rough=0.38, hammer=0.9, scratch=0.4, seed=2, shine='#D5E0EA')
    brass = gold('#F2B548', '#8A5412', rough=0.25, hammer=0.4, seed=3)
    sq = lambda r, k: ring(r, k, 4, turn=np.pi / 4)
    # The lantern: a square cage, roofed, with a flame behind four panes.
    a.add(loft([sq(0.0200, 0.590), sq(0.0400, 0.600), sq(0.0400, 0.609), sq(0.0330, 0.614)]), iron, sharp=20, bevel=0.0010)
    a.add(loft([sq(0.0330, 0.706), sq(0.0420, 0.711), sq(0.0420, 0.719), sq(0.0240, 0.744), sq(0.0165, 0.760)]), iron, sharp=20, bevel=0.0010)
    for k in range(4):
        t = np.pi / 4 + k * np.pi / 2
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(tube([d * 0.0345 + [0, 0.606, 0], d * 0.0345 + [0, 0.715, 0]], [0.0040], n=5), iron, sharp=50)
        a.add(lathe([(0.0044, 0), (0.0044, 0.003), (0.0001, 0.010)], 6).at(*(d * 0.0395 + [0, 0.718, 0])), brass, sharp=40)
        f = k * np.pi / 2
        n = np.array([np.sin(f), 0, np.cos(f)])
        s = np.cross([0, 1, 0], n)
        a.add(tube([n * 0.0255 + s * -0.024 + [0, 0.660, 0], n * 0.0255 + s * 0.024 + [0, 0.660, 0]], [0.0022], n=4), iron, sharp=50)
    hot, amber, deep = srgb('#FFF3C4'), srgb('#FFB02E'), srgb('#FF6A12')
    flame = lambda p: deep * 0.4 + (hot * 0.85 - deep * 0.4) * np.clip(1.15 - np.abs(p[:, 1:2] + DROP - 0.644) / 0.030, 0, 1) ** 1.3
    a.add(lathe([(0.0010, 0.617), (0.0105, 0.628), (0.0125, 0.642), (0.0075, 0.664), (0.0004, 0.690)], 8).warp(lambda v: v + np.stack([0.004 * np.sin((v[:, 1] - 0.62) * 60), 0 * v[:, 0], 0 * v[:, 0]], 1)), flame, kind='glow', sharp=180)
    for r, light in ((0.0190, 0.10), (0.0225, 0.06)):
        a.add(loft([ring(r * 1.3, 0.616, 4, turn=np.pi / 4), ring(r * 1.3, 0.705, 4, turn=np.pi / 4)]), lambda p, q=light: (amber * 0.7 + deep * 0.3) * q * np.ones((len(p), 1)), kind='veil', sharp=180)
    # The head above it: a long four-edged spike with two short hooks.
    ys = [0.752, 0.775, 0.795, 0.820, 0.900, 0.985, 1.040]
    w = [0.0130, 0.0150, 0.0235, 0.0185, 0.0150, 0.0090, 0.0005]
    a.add(blade([dict(y=k, w=q, t=min(0.0120, q * 0.62), e=q * 0.55, f=0.0012, d=0.0) for k, q in zip(ys, w)]), steel('#CBD6E2', '#5B6A7B', rough=0.26, hammer=0.3, scratch=0.5, seed=6), sharp=9)
    for s in (1, -1):
        a.add(tube([(s * 0.010, 0.766, 0), (s * 0.034, 0.774, 0), (s * 0.052, 0.764, 0), (s * 0.060, 0.744, 0)], [0.0074, 0.0066, 0.0050, 0.0006], n=6, steps=8, section=[(1, 0), (0, 0.6), (-1, 0), (0, -0.6)]), iron, sharp=25)
    for k in (0.560, 0.112, -0.105):
        a.add(lathe([(0.0140, k), (0.0178, k + 0.003), (0.0178, k + 0.011), (0.0140, k + 0.014)], 12), brass, sharp=40)
    a.add(lathe([(0.0146, -0.094), (0.0160, -0.086), (0.0160, 0.100), (0.0146, 0.112)], 12), leather('#7A3B2C', '#2E120C', pitch=0.0175, rise=0.0019, wire='#F2B548', seed=4), sharp=60)
    a.add(lathe([(0.0001, -0.850), (0.0060, -0.842), (0.0150, -0.808), (0.0152, -0.780), (0.0138, -0.774)], 9), iron, sharp=40)
    # The watch's pennant, short enough to stay out of the eye.
    p = [(0.013, 0.545, 0), (0.030, 0.536, 0.004), (0.050, 0.520, -0.003), (0.064, 0.497, 0.005)]
    a.add(tube(p, [0.0165, 0.0150, 0.0105, 0.0008], n=4, steps=8, section=[(1, 0.07), (-1, 0.07), (-1, -0.07), (1, -0.07)]), cloth('#E03A2E', seed=3), sharp=80)
    for part in a.parts:
        part['mesh'] = part['mesh'].warp(lambda v: v - np.outer(np.interp(v[:, 1], [0.14, 0.48], [0, DROP]), [0, 1, 0]))
    return a
