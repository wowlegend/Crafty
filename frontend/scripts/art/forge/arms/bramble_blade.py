"""The bramble blade (uncommon): a leaf-shaped sword of old bronze that a rose vine has claimed, thorns, bud and all."""
import numpy as np

from kit import Arm
from shape import blade, face, frames, lathe, leaf, spline, tube
from stuff import bronze, honed, leather, paint, wood

WIDE = lambda y: np.interp(y, [0.090, 0.130, 0.175, 0.26, 0.36, 0.46, 0.56, 0.66, 0.735, 0.790], [0.0220, 0.0185, 0.0190, 0.0270, 0.0365, 0.0410, 0.0375, 0.0265, 0.0135, 0.0006])
THICK = lambda y: np.interp(y, [0.09, 0.46, 0.79], [0.0072, 0.0058, 0.0008])


def _rose(r):
    """Petals in three turns, tight in the middle, facing +Y."""
    out = None
    for n, tilt, k, h, turn in ((3, 6, 0.62, 0.35, 0), (5, 28, 0.86, 0.10, 20), (6, 56, 1.0, -0.05, 50)):
        for i in range(n):
            p = leaf(r * k, r * 0.66 * k ** 0.5, fold=-0.42, curl=r * 0.40, thick=r * 0.07, n=5, full=0.62)
            t, b = np.radians(tilt), 2 * np.pi * i / n + np.radians(turn)
            d = np.array([np.sin(t) * np.sin(b), np.cos(t), np.sin(t) * np.cos(b)])
            out = (p.at(*(np.array([np.sin(b), 0, np.cos(b)]) * r * 0.10 + [0, h * r * 0.4, 0]), R=face(d, (np.sin(b), 0.2, np.cos(b))))) if out is None else out + p.at(*(np.array([np.sin(b), 0, np.cos(b)]) * r * 0.10 + [0, h * r * 0.4, 0]), R=face(d, (np.sin(b), 0.2, np.cos(b))))
    return out


def make():
    g = np.random.default_rng(8)
    a = Arm('bramble-blade', sizes=((1024, 1024),), density=1000)
    ys = np.concatenate([[0.090, 0.130, 0.175], np.linspace(0.22, 0.70, 13), [0.735, 0.765, 0.790]])
    rows = [dict(y=y, w=WIDE(y), t=THICK(y), e=min(0.0095, WIDE(y) * 0.55), f=0.0030 * np.interp(y, [0.09, 0.6, 0.76], [1, 0.8, 0.1]), d=-0.0016 * np.interp(y, [0.09, 0.6, 0.76], [1, 1, 0])) for y in ys]

    def veins(k):
        u = ((k.y - k.x.abs() * 1.25) / 0.052 + 0.2).fract()
        return ((u - 0.5).abs().step(0.075, 0.02) * k.x.abs().step(0.003, 0.0045) * k.y.step(0.16, 0.24)) * -0.0011
    old = honed(bronze('#D9973C', '#3DB58E', amount=0.64, seed=2, height=veins), '#FFE2A0')
    a.add(blade(rows), old, sharp=9)

    # Two shoots up out of the guard, winding opposite ways and thinning as they climb.
    bark, young = wood('#8DB648', '#3F6428', seed=3, rough=0.6, wear=0.5), paint('#7CC842', rough=0.5, seed=8)
    thorn = paint('#D9603A', rough=0.42, seed=1, light=0.6)
    green, dark = paint('#6CCB3C', rough=0.5, seed=4), paint('#3F9A34', rough=0.5, seed=6)

    def vine(turns, start, top, fat, way, stuff, each, leaves, size, rise):
        t = np.linspace(0, 1, 34)
        y = 0.078 + (top - 0.078) * t ** rise
        th = way * 2 * np.pi * turns * t + start
        gap = fat * 0.7
        P = np.stack([(WIDE(y) + gap) * np.sin(th) * (0.97 + 0.05 * np.sin(9 * t)), y, (THICK(y) + fat * 1.05) * np.cos(th)], 1)
        n = int(20 * turns)
        P = spline(P, n)
        r = np.interp(np.linspace(0, 1, n + 1), [0, 0.5, 0.92, 1], [fat, fat * 0.74, fat * 0.4, 0.0006])
        a.add(tube(P, r, n=5), stuff, sharp=80)
        T, B, _ = frames(P)
        away = lambda i, k: (lambda o: o / np.linalg.norm(o))((lambda o: o - T[i] * (o @ T[i]))(P[i] * [1, 0, k]))
        for i in range(3, n - 4, each):
            o = away(i, 1.8)
            a.add(lathe([(r[i] * 0.95, 0), (r[i] * 0.46, r[i] * 0.9), (0.0002, 0.0125 + r[i])], 5).at(*(P[i] + o * r[i] * 0.55), R=face(o + T[i] * 0.55 + B[i] * g.uniform(-0.25, 0.25))), thorn, sharp=60, grain=0.7)
        for k, i in enumerate(np.linspace(n * 0.1, n - 1, leaves).astype(int)):
            o = away(i, 2.4)
            for side in (1, -1)[: 1 + (k % 2)]:
                s = size * (1 - 0.35 * i / n) * g.uniform(0.85, 1.15)
                d = o * 0.8 + np.array([0, 0.7, 0]) * side + B[i] * g.uniform(-0.6, 0.6)
                a.add(leaf(s, s * 0.38, fold=0.42, curl=-s * 0.25, n=5, notch=0.14).at(*(P[i] + o * r[i] * 0.7), R=face(d, o + [0, -0.4, 0])), (green, dark, young)[(k + (side < 0)) % 3], sharp=50)
    vine(3.2, 0.5, 0.665, 0.0074, 1, bark, 4, 9, 0.052, 0.94)
    vine(2.1, 3.6, 0.500, 0.0046, -1, young, 6, 6, 0.040, 1.0)

    # The guard: two bronze leaves bent down and out, a real bud between them.
    cast = bronze('#D9973C', '#3DB58E', amount=0.62, seed=6, height=lambda k: (((k.x.abs() - (k.y - 0.08) * 1.1) / 0.0135).fract() - 0.5).abs().step(0.12, 0.03) * -0.0010)
    for s in (1, -1):
        for d, long, w, z in (((s * 1.0, 0.18, 0), 0.112, 0.0205, 0.0), ((s * 0.86, -0.62, 0.0), 0.062, 0.0140, 0.0)):
            for f in (1, -1):
                m = leaf(long, w, fold=0.30, curl=-0.016, thick=0.0045, n=8, notch=0.14).at(0, 0.079, f * 0.0035 + z, R=face(d, (0, 0, f)))
                a.add(m, cast, sharp=40)
    a.add(lathe([(0.0135, 0.058), (0.0215, 0.066), (0.0235, 0.080), (0.0205, 0.094), (0.0120, 0.102)], 12, squash=0.80), cast, sharp=40)
    a.add(_rose(0.0265).at(0.012, 0.094, 0.0165, R=face((0.25, 0.35, 1.0))), paint('#FF3D80', rough=0.5, seed=2, dark=0.26), sharp=60)
    for b in (0, 2.1, 4.2):
        a.add(leaf(0.022, 0.0065, fold=0.3, curl=-0.005, n=4).at(0.012 + 0.005 * np.sin(b), 0.092 + 0.005 * np.cos(b), 0.0150, R=face((np.sin(b), np.cos(b), 0.35), (0, 0, 1))), dark, sharp=50)
    a.add(lathe([(0.0140, -0.088), (0.0172, -0.064), (0.0160, -0.028), (0.0178, 0.006), (0.0164, 0.042), (0.0160, 0.062)], 14, squash=0.88), leather('#4F8A44', '#1C3318', pitch=0.0170, rise=0.0020, seed=6, wire='#F2B65A'), sharp=60)
    # The pommel is a seed pod.
    pod = lathe([(0.0140, -0.088), (0.0175, -0.094), (0.0150, -0.099), (0.0205, -0.112), (0.0190, -0.126), (0.0105, -0.140), (0.0006, -0.150)], 16)
    pod = pod.warp(lambda v: v * np.stack([k := np.where(v[:, 1] < -0.1, 1 + 0.10 * np.cos(4 * np.arctan2(v[:, 0], v[:, 2])), 1.0), np.ones(len(v)), k], 1))
    a.add(pod, bronze('#D9973C', '#3DB58E', amount=0.66, seed=9), sharp=50)
    return a
