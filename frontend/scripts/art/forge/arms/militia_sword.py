"""The militia sword (common): what the village smith makes by the dozen. Straight, nicked, hammer-marked, with a red rag tied on."""
import numpy as np

from kit import Arm
from shape import blade, lathe, plate, rot, tube
from stuff import cloth, cord, steel


def make():
    a = Arm('militia-sword')
    y = np.concatenate([[0.086, 0.12], np.linspace(0.16, 0.66, 15), [0.70, 0.735, 0.765, 0.786]])
    bites = {4: 0.0036, 8: 0.0055, 9: 0.0018, 13: 0.0030}
    rows = []
    for i, k in enumerate(y):
        u = (k - 0.086) / 0.70
        w = 0.0315 - 0.0055 * u if k < 0.68 else np.interp(k, [0.68, 0.70, 0.735, 0.765, 0.786], [0.0260, 0.0245, 0.0185, 0.0095, 0.0006])
        t = 0.0052 - 0.0018 * u
        f = 0.0072 * np.interp(k, [0.086, 0.44, 0.52], [1, 0.8, 0.02])
        rows.append(dict(y=k, w=w, t=max(t, 0.0008) if k < 0.78 else 0.0006, e=min(0.0105, w * 0.7), f=f, d=0.0024 * np.interp(k, [0.086, 0.44, 0.52], [1, 0.9, 0]), n=bites.get(i, 0.0), x=0.0012 * np.sin(k * 9)))
    # A nick is narrow: rows close on either side of each bite keep the edge straight up to it.
    full = []
    for q in rows:
        if q['n']:
            full += [{**q, 'y': q['y'] - 0.007, 'n': 0.0}, q, {**q, 'y': q['y'] + 0.005, 'n': 0.0}]
        else:
            full.append(q)
    scale = lambda g: g.y.step(0.30, 0.10) * (g.noise(22, 4, seed=2).step(0.3, 0.6) * 0.8 + 0.2)
    a.add(blade(full), steel('#CBD6E0', '#66727F', rough=0.30, hammer=0.5, scratch=0.9, tint=('#4B5560', lambda g: scale(g) * 0.8)), sharp=9)
    iron = steel('#8C98A4', '#3E4751', rough=0.42, hammer=1.0, scratch=0.3, seed=4)
    # The guard is one bar, beaten flat at its ends and bent down a little by use.
    bar = lambda s: tube([(0, 0.080, 0), (s * 0.045, 0.081, 0), (s * 0.082, 0.077, 0.001), (s * 0.106, 0.069, 0.002)], [0.0118, 0.0100, 0.0108, 0.0125], n=4, steps=7, section=[(0.9, 0.62), (-0.9, 0.62), (-0.9, -0.62), (0.9, -0.62)])
    a.add(bar(1), iron, bevel=0.0018)
    a.add(bar(-1), iron, bevel=0.0018)
    a.add(plate([(-0.022, 0.068), (0.022, 0.068), (0.026, 0.080), (0.020, 0.096), (-0.020, 0.096), (-0.026, 0.080)], 0.0125, 0.003), iron)
    a.add(lathe([(0.0150, -0.098), (0.0172, -0.080), (0.0158, -0.045), (0.0178, 0.0), (0.0164, 0.045), (0.0172, 0.070)], 14, squash=0.9), cord('#D9B06A', '#6A4420', pitch=0.0072), sharp=60)
    a.add(plate([(0.0275 * np.sin(t), -0.121 + 0.0265 * np.cos(t)) for t in np.linspace(0, -2 * np.pi, 11)[:-1]], 0.0105, 0.0042), iron)
    a.add(lathe([(0.0062, -0.153), (0.0078, -0.150), (0.0070, -0.144)], 8), iron)
    # A strip of the militia's red, knotted under the pommel's neck.
    red = cloth('#D8322B', seed=1)
    a.add(tube([(0.021 * np.sin(t), -0.092 + 0.002 * np.sin(2 * t), 0.021 * np.cos(t)) for t in np.linspace(0, 2 * np.pi, 13)], [0.0058], n=6), red, sharp=80)
    a.add(lathe([(0.001, -0.0095), (0.0085, -0.005), (0.0095, 0.003), (0.001, 0.0095)], 8).at(0.012, -0.093, 0.019, rot(80, 0, 30)), red, sharp=80)
    for k, (dx, dz, tw) in enumerate([(0.034, 0.016, 0.9), (0.014, 0.030, -0.7)]):
        p = [(0.012, -0.094, 0.020), (0.012 + dx * 0.45, -0.108, 0.021 + dz * 0.4), (0.012 + dx * 0.85, -0.134, 0.018 + dz * 0.6), (0.012 + dx * 1.15 + 0.004 * k, -0.168 + 0.016 * k, 0.014 + dz * 0.3)]
        rib = tube(p, [0.0055, 0.0100, 0.0120, 0.0105], n=4, steps=7, section=[(1, 0.10), (-1, 0.10), (-1, -0.10), (1, -0.10)], up=(tw, 0.2, 1))
        a.add(rib, red, sharp=80)
    return a


