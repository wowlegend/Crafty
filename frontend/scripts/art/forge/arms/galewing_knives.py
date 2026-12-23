"""Galewing knives (rare): five pale steel feathers laid over each other, as if a wing had closed. Wind-light runs up each quill."""
import numpy as np

from kit import Arm
from shape import dome, lathe, plate, rot, spline, sweep_blade, tube
from stuff import gold, leather, srgb, steel

MINT, PALE = srgb('#38E6C0'), srgb('#E9FFF8')


def _feather(long, wide, tilt, curve, z):
    """One blade shaped as a flight feather: a quill off its middle, the leading side narrow, two splits in the trailing one."""
    P = spline([(0, 0), (curve * 0.10, long * 0.35), (curve * 0.45, long * 0.70), (curve, long)], 20)
    rows = []
    for u, k in ((0.0, 0.45), (0.10, 0.80), (0.25, 1.0), (0.38, 1.04), (0.405, 0.62), (0.43, 1.03), (0.60, 0.95), (0.625, 0.55), (0.65, 0.92), (0.82, 0.62), (0.93, 0.32), (1.0, 0.02)):
        rows.append(dict(y=u, l=max(wide * 0.52 * min(1, k * 1.0 + (0.2 if k < 0.7 and 0.2 < u < 0.8 else 0)), 0.0004), r=max(wide * k, 0.0004), t=0.0026 * (1 - 0.6 * u) + 0.0002, e=min(0.0048, wide * k * 0.4), f=0.0012, d=-0.0009 * (1 - u)))
    m = sweep_blade(P, rows)
    return m.at(0, 0, 0, rot(0, 0, tilt)).at(0, 0, z), P


def make():
    a = Arm('galewing-knives', sizes=((1024, 512),), density=1400, extras={'light': 'breathe'})
    barbs = lambda s: (lambda k: ((((k.y + (k.x - s).abs() * 0.9) / 0.0085).fract() - 0.5).abs().step(0.14, 0.04)) * k.y.step(0.09, 0.12) * -0.00055)
    tones = ('#F2FBFF', '#DDF5F6', '#C4ECEC', '#A9E0E2', '#8FD3DA')
    base = np.array([0.0, 0.066, 0])
    for i, (long, wide, tilt, curve, z) in enumerate(((0.320, 0.0260, 5, -0.052, 0.0000), (0.272, 0.0245, -5, -0.040, 0.0042), (0.225, 0.0225, -14, -0.030, -0.0042), (0.176, 0.0200, -24, -0.020, 0.0076), (0.130, 0.0170, -35, -0.012, -0.0076))):
        m, P = _feather(long, wide, tilt, curve, z)
        a.add(m.at(*base), steel(tones[i], '#4FA0AC', rough=0.24, brushed=0.6, scratch=0.15, dirt=0.35, seed=i, ground='#FFFFFF', groove='#EFFFFB', height=barbs(0.0)), sharp=9)
        R = rot(0, 0, tilt)
        q = np.column_stack([P, np.zeros(len(P))]) @ R.T + base + [0, 0, z]
        u = np.linspace(0, 1, len(P))
        for s in (1, -1):
            line = q[2:-3] + [0, 0, s * 0.0030] * (1 - 0.55 * u[2:-3])[:, None]
            a.add(tube(line, np.linspace(0.0013, 0.0005, len(line)), n=4), lambda p, y0=q[2, 1], y1=q[-4, 1]: MINT * 0.5 + (PALE * 0.7 - MINT * 0.5) * np.clip((p[:, 1:2] - y0) / (y1 - y0), 0, 1) ** 1.5, kind='glow', sharp=60)
    au = gold('#FFD98A', '#A8702A', rough=0.22, hammer=0.25, seed=7)
    # The guard is the wing's own shoulder: one gold curl.
    P = spline([(-0.020, 0.054, 0), (0.0, 0.058, 0), (0.026, 0.060, 0), (0.046, 0.072, 0), (0.050, 0.092, 0), (0.038, 0.101, 0), (0.029, 0.092, 0), (0.034, 0.083, 0)], 26)
    a.add(tube(P, [0.0070, 0.0095, 0.0092, 0.0078, 0.0064, 0.0050, 0.0036, 0.0016], n=8), au, sharp=60)
    a.add(plate([(-0.0165, 0.044), (0.0165, 0.044), (0.0205, 0.056), (0.0135, 0.074), (0.0, 0.082), (-0.0135, 0.074), (-0.0205, 0.056)], 0.0125, 0.0035), au, sharp=20)
    for s in (1, -1):
        a.add(dome(0.0072, 0.0052, 10).at(0, 0.060, s * 0.0118, rot(90 * s)), lambda p: MINT * 0.45 + PALE * 0.55 * np.clip(1.1 - np.hypot(p[:, 0], p[:, 1] - 0.060) / 0.0062, 0, 1)[:, None], kind='glow', sharp=180)
    bend = lambda v: v + np.stack([0.008 * np.sin((v[:, 1] + 0.10) / 0.15 * np.pi) - 0.002, 0 * v[:, 0], 0 * v[:, 0]], 1)
    a.add(lathe([(0.0118, -0.092), (0.0155, -0.078), (0.0160, -0.048), (0.0140, -0.015), (0.0158, 0.018), (0.0146, 0.046)], 12, squash=0.80).warp(bend), leather('#F4FBFA', '#5FA9A8', pitch=0.0150, rise=0.0018, seed=3, wire='#FFD98A'), sharp=60)
    # A short tail feather for a pommel.
    a.add(lathe([(0.0122, -0.096), (0.0165, -0.093), (0.0165, -0.086), (0.0122, -0.083)], 12, squash=0.86), au, sharp=40)
    for i, tilt in enumerate((180, 158, 202)):
        m, _ = _feather(0.050 - 0.010 * (i > 0), 0.0105, tilt, 0.0, 0.0024 * (i - 1))
        a.add(m.at(0, -0.092, 0), steel(tones[i + 1], '#4FA0AC', rough=0.24, brushed=0.6, scratch=0.1, dirt=0.35, seed=i + 9), sharp=9)
    return a
