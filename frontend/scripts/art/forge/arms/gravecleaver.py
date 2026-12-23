"""Gravecleaver (rare): a slab of grave iron, as wide as a spade and bitten all down one side, on a hilt of old bone. Pale fire
sits in the runes."""
import numpy as np

from kit import Arm
from shape import blade, lathe, plate, rot, spline, tube
from stuff import bone, leather, steel


def make():
    a = Arm('gravecleaver', sizes=((1024, 512), (1024, 1024)), density=1050, extras={'light': 'breathe'}, wear=(0.0035, 0.010, 0.035))
    ys = np.concatenate([[0.115, 0.140, 0.165], np.linspace(0.20, 0.80, 19), [0.840, 0.885, 0.930, 0.975]])
    left = np.interp(ys, [0.115, 0.140, 0.165, 0.30, 0.65, 0.80, 0.84, 0.885, 0.93, 0.975], [0.030, 0.034, 0.058, 0.064, 0.072, 0.075, 0.075, 0.0745, 0.0735, 0.0720])
    right = np.interp(ys, [0.115, 0.140, 0.165, 0.30, 0.65, 0.80, 0.84, 0.885, 0.93, 0.975], [0.030, 0.034, 0.050, 0.052, 0.058, 0.060, 0.044, 0.006, -0.034, -0.0710])
    bites = {5: 0.013, 8: 0.022, 11: 0.012, 14: 0.026, 17: 0.015, 20: 0.010}
    rows = []
    for i, y in enumerate(ys):
        x, w = (right[i] - left[i]) / 2, (right[i] + left[i]) / 2
        q = dict(y=y, x=x, w=w, t=np.interp(y, [0.11, 0.8, 0.975], [0.0105, 0.0080, 0.0010]), e=min(0.0150, w * 0.55), f=min(0.0195, w * 0.3), d=0.0022 if y < 0.82 else 0.0)
        if i in bites:
            rows += [{**q, 'y': y - 0.011}, {**q, 'y': y - 0.002, 'n': bites[i] * 0.85}, {**q, 'y': y + 0.004, 'n': bites[i]}, {**q, 'y': y + 0.009}]
        else:
            rows.append(q)

    def runes(k):
        # A made-up script: each cell of a column has a stem and two or three strokes, picked by its number.
        cell = (k.y - 0.215) / 0.078
        n, v = cell.floor(), cell.fract() - 0.5
        u = (k.x + 0.004) / 0.0245
        h = lambda s: ((n * 12.9898 + s).sin() * 43758.5453).fract()
        stroke = lambda d: d.abs().step(0.105, 0.065)
        stem = stroke(u + (h(1.0) - 0.5) * 0.5)
        up = stroke(u - (v - 0.12) * (1.4 + h(2.0))) * v.step(-0.12, -0.08)
        down = stroke(u + (v + 0.14) * (1.4 + h(3.0))) * v.step(0.12, 0.08) * h(5.0).step(0.25, 0.3)
        bar = stroke((v - (h(4.0) - 0.5) * 0.5) * 3.2 + u * 0.7) * h(6.0).step(0.35, 0.4)
        return stem.max(up).max(down).max(bar) * u.abs().step(0.58, 0.54) * v.abs().step(0.42, 0.38) * k.y.step(0.212, 0.216) * k.y.step(0.840, 0.835)
    grave = steel('#6F7F7C', '#262E30', rough=0.46, hammer=1.3, scratch=1.0, dirt=0.9, blued='#4E6A62', groove='#2B3534', ground='#CFDAD8', seed=9, shine='#DDE8E4', height=lambda k: runes(k) * -0.0016,
                  glow=lambda k: k.scale('#4DFF9A', runes(k) * (k.noise(26, 3, seed=2).step(0.2, 0.7) * 0.6 + 0.4)))
    a.add(blade(rows), grave, sharp=9)

    old = bone('#F3E6C4', '#8A6636', seed=2)
    # The guard: two ribs that curl up round the slab, and the knuckle they grow from.
    for s in (1, -1):
        P = spline([(s * 0.010, 0.088, 0), (s * 0.052, 0.080, 0.002), (s * 0.092, 0.092, 0.004), (s * 0.112, 0.126, 0.002), (s * 0.108, 0.168, 0), (s * 0.092, 0.196, 0)], 14)
        a.add(tube(P, [0.0160, 0.0125, 0.0115, 0.0100, 0.0078, 0.0050, 0.0012], n=8, flat=0.85), old, sharp=70)
        P = spline([(s * 0.012, 0.076, 0.004), (s * 0.044, 0.058, 0.006), (s * 0.070, 0.056, 0.004), (s * 0.088, 0.072, 0.0)], 10)
        a.add(tube(P, [0.0110, 0.0085, 0.0062, 0.0012], n=7, flat=0.85), old, sharp=70)
    a.add(lathe([(0.0165, 0.056), (0.0260, 0.066), (0.0300, 0.084), (0.0285, 0.104), (0.0330, 0.120), (0.0240, 0.128)], 12, squash=0.66), old, sharp=60)
    for s in (1, -1):
        a.add(plate([(-0.0075, 0.082), (0.0, 0.072), (0.0075, 0.082), (0.0055, 0.100), (-0.0055, 0.100)], 0.0030, 0.0022, z=s * 0.0190), lambda p: np.tile(np.array([0.10, 1.0, 0.36]) * 0.42 + 0.10, (len(p), 1)), kind='glow', sharp=20)
    # A long bone for a grip, bound where the hands go.
    a.add(lathe([(0.0180, -0.225), (0.0150, -0.205), (0.0138, -0.170), (0.0142, -0.08), (0.0150, 0.0), (0.0146, 0.04), (0.0175, 0.064)], 12, squash=0.92), old, sharp=70)
    wrap = leather('#5E4B6E', '#1E1426', pitch=0.0170, rise=0.0020, seed=9)
    for lo, hi in ((-0.082, 0.050), (-0.196, -0.128)):
        a.add(lathe([(0.0158, lo), (0.0172, lo + 0.006), (0.0172, hi - 0.006), (0.0158, hi)], 12, squash=0.92), wrap, sharp=60)
    for s in (1, -1):  # the joint's two knobs
        a.add(lathe([(0.0001, -0.0190), (0.0110, -0.0150), (0.0168, -0.0040), (0.0160, 0.0070), (0.0090, 0.0160), (0.0001, 0.0190)], 11).at(s * 0.0125, -0.238, 0, rot(0, 0, s * 24)), old, sharp=80)
    return a
