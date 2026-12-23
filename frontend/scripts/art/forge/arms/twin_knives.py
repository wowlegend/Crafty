"""Twin knives (common): one curved knife, and the game draws it in each hand. Honey wood, brass pins, a ring to spin it by."""
import numpy as np

from kit import Arm
from shape import lathe, plate, rot, spline, sweep_blade, tube
from stuff import cloth, gold, steel, wood


def make():
    a = Arm('twin-knives', sizes=((512, 512),), density=1500)
    path = spline([(0.004, 0.052), (0.002, 0.11), (-0.004, 0.18), (-0.018, 0.25), (-0.042, 0.315), (-0.072, 0.358)], 26)
    rows = []
    for u, l, r, t in ((0.0, 0.0150, 0.0145, 0.0044), (0.08, 0.0170, 0.0145, 0.0044), (0.14, 0.0215, 0.0145, 0.0042), (0.32, 0.0235, 0.0145, 0.0038), (0.55, 0.0250, 0.0140, 0.0034), (0.74, 0.0215, 0.0120, 0.0028), (0.90, 0.0115, 0.0075, 0.0018), (1.0, 0.0006, 0.0006, 0.0005)):
        rows.append(dict(y=u, l=l, r=r, t=t, e=min(0.0105, l * 0.62), f=0.0010, d=0.0))
    m = sweep_blade(path, rows)
    # Only the inner curve is ground; the back is a blunt spine.
    m.zone = [0.0 if z == 1.0 and m.v[list(f)][:, 0].mean() > np.interp(m.v[list(f)][:, 1].mean(), path[:, 1], path[:, 0]) else z for f, z in zip(m.f, m.zone)]
    wave = lambda k: k.noise(1.0, 3, 0.6, at=k.vec(k.x * 240 + k.noise(20, 2) * 5, k.y * 30, k.z * 240)).step(0.42, 0.55) * k.noise(12, 2, seed=2).step(0.3, 0.5)
    a.add(m, steel('#C9D5E2', '#5C6B7C', rough=0.26, scratch=0.4, tint=('#7E8EA2', lambda k: wave(k) * 0.55), seed=3), sharp=9)
    brass = gold('#F0B044', '#8A5412', rough=0.26, hammer=0.4)
    a.add(plate([(-0.0190, 0.044), (0.0170, 0.044), (0.0215, 0.052), (0.0165, 0.060), (-0.0205, 0.060), (-0.0265, 0.050)], 0.0100, 0.0030), brass, sharp=20)
    bend = lambda v: v + np.stack([0.010 * np.sin((v[:, 1] + 0.10) / 0.14 * np.pi) - 0.004, 0 * v[:, 0], 0 * v[:, 0]], 1)
    grip = wood('#D9964A', '#7E421A', seed=4, wear=0.9)
    a.add(lathe([(0.0120, -0.094), (0.0165, -0.084), (0.0172, -0.055), (0.0142, -0.024), (0.0168, 0.010), (0.0150, 0.036), (0.0160, 0.046)], 12, squash=0.72).warp(bend), grip, sharp=60)
    for y in (-0.066, -0.010, 0.030):
        for s in (1, -1):
            c = bend(np.array([[0, y, 0]]))[0]
            a.add(lathe([(0.0042, 0.0), (0.0042, 0.0016), (0.0024, 0.0028), (0.0001, 0.0030)], 8).at(c[0], y, s * 0.0112, rot(90 * s)), brass, sharp=60)
    a.add(tube([(0.0168 * np.sin(t) - 0.002, -0.112 + 0.0168 * np.cos(t), 0) for t in np.linspace(0, 2 * np.pi, 19)], [0.0050], n=7), brass, sharp=70)
    band = cloth('#19A7A0', seed=2)
    for y in (-0.036, -0.0425):
        c = bend(np.array([[0, y, 0]]))[0]
        a.add(tube([(c[0] + 0.0168 * np.sin(t), y + 0.0010 * np.sin(2 * t), 0.0124 * np.cos(t)) for t in np.linspace(0, 2 * np.pi, 15)], [0.0034], n=5), band, sharp=80)
    return a
