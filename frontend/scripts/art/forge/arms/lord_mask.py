"""More of what the lords of the night carry (src/night/lords/carved.ts). `face`: a player's mask of white porcelain, cracked and mended with gold; as many go round a lord
of many as it will still come apart into. `jar`: the great glass vessel a thirsting one bears on its back; `fill`, its own node from the vessel's foot up, is the fire it
has drunk."""
import numpy as np

from kit import Arm
from lord_gear import bump, inside, lit, soft
from shape import Mesh, lathe, tube
from stuff import gold, ice, leather, srgb, steel

G = np.random.default_rng(3)
OVAL = [(np.sin(t) * (0.150 + 0.018 * np.cos(t)), 0.030 + np.cos(t) * (0.185 if np.cos(t) > 0 else 0.225)) for t in np.linspace(0, -2 * np.pi, 41)[:-1]]


def eye(x, y):
    """Below 1 in the slits it looks out of: two crescents, laughing."""
    a = np.abs(x)
    return np.hypot((a - 0.062) / 0.040, (y - 0.050 - 0.020 * np.cos((a - 0.062) * 38)) / 0.0125)


def grin(x, y):
    return np.hypot(x / 0.078, (y + 0.098 - 3.6 * x * x) / 0.0135)


def look(x, y):
    a = np.abs(x)
    z = -2.6 * x * x - 1.0 * y * y + 0.040
    z = z + 0.036 * soft(0.085, -0.035, y) * soft(-0.068, -0.045, y) * np.exp(-(a / (0.010 + 0.10 * np.clip(0.07 - y, 0, 0.11))) ** 2)
    z = z + 0.016 * bump(a, y, 0.088, -0.030, 0.045, 0.038) + 0.012 * np.exp(-((y - 0.095 - 0.10 * np.sin(np.clip(a, 0, 0.13) * 12) * 0.4) / 0.014) ** 2) * soft(0.135, 0.09, a) * soft(0.004, 0.025, a)
    return z - 0.030 * soft(1.15, 0.80, eye(x, y)) - 0.030 * soft(1.15, 0.80, grin(x, y))


def face():
    from scipy.spatial import Delaunay
    rim, s = np.array(OVAL), 0.0085
    gx, gy = np.meshgrid(np.arange(-0.17, 0.17, s), np.arange(-0.21, 0.23, s * 0.87))
    gx[1::2] += s / 2
    P = np.column_stack([gx.ravel(), gy.ravel()])
    P = P[inside(P, OVAL)]
    P = P[np.min(np.linalg.norm(P[:, None] - rim[None], axis=2), axis=1) > s * 0.6]
    P = np.vstack([rim, P])
    T = Delaunay(P).simplices
    T = T[inside(P[T].mean(1), OVAL)]
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    T = np.where((e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0] < 0)[:, None], T[:, ::-1], T)
    z = look(P[:, 0], P[:, 1])
    n, m = len(P), len(rim)
    order = 1 if (rim[1] - rim[0])[1] * rim[0][0] - (rim[1] - rim[0])[0] * rim[0][1] > 0 else -1
    back = np.column_stack([rim * 0.94, z[:m] - 0.022])
    v = np.vstack([np.column_stack([P, z]), back, [[0, 0.02, -0.020]]])
    side = [(i, n + i, n + (i + 1) % m, (i + 1) % m) for i in range(m)] + [(n + (i + 1) % m, n + i, n + m) for i in range(m)]
    return Mesh(v, [tuple(t) for t in T] + (side if order > 0 else [q[::-1] for q in side]), zone=[0.0] * len(T) + [1.0] * len(side))  # its back is bare wood


def porcelain(g):
    cloud = g.noise(30, 3, seed=2)
    a = g.x.abs()
    c = g.mix('#F7F1E6', '#D9CDBE', (cloud.step(0.4, 0.8) * 0.5 + g.nook() * 0.9).clamp())
    tear = (a - 0.062).abs().step(0.0085, 0.006) * (g.y - 0.005).abs().step(0.052, 0.046)
    brow = ((g.x * g.x + (g.y - 0.150) * (g.y - 0.150)).sqrt() - 0.018).abs().step(0.0045, 0.003)
    cheek = (((a - 0.098) * (a - 0.098) + (g.y + 0.035) * (g.y + 0.035)).sqrt()).step(0.019, 0.016)
    c = g.mix(c, '#8A34C8', (tear + brow).clamp() * 0.95)
    c = g.mix(c, '#D95A8C', cheek * 0.7)
    crack = g.cells(13, 'DISTANCE_TO_EDGE', seed=4).step(0.020, 0.008) * g.noise(9, 2, seed=6).step(0.42, 0.52)
    c = g.mix(c, '#F0B040', crack)
    dark = g.nook().step(0.55, 0.85)
    back = g.attr('zone').step(0.4, 0.6)
    c = g.mix(g.mix(c, '#1A0E22', dark), g.mix('#7A4A2C', '#4A2A18', g.noise(1.0, 3, at=g.vec(g.x * 160, g.y * 12, g.z * 160))), back)
    return dict(colour=c, rough=0.16 + crack * 0.1 + dark * 0.5 + back * 0.4, metal=crack * 0.9 * (1 - back), height=crack * 0.0012)


def make():
    a = Arm('lord-mask', sizes=((1024, 512),), density=1100, wear=(0.004, 0.018, 0.06), hide=0.004, fold=70)
    K = dict(node='face', pivot=(0, 0, 0))
    a.add(face(), porcelain, sharp=60, **K)
    glow = lambda p: np.tile(srgb('#C46BFF'), (len(p), 1))
    for s in (1, -1):
        pts = [(s * 0.062 + t * 0.040, 0.050 + 0.020 * np.cos(t * 0.040 * 38), 0.010 - 2.0 * (s * 0.062 + t * 0.040) ** 2) for t in np.linspace(-0.92, 0.92, 9)]
        a.add(tube(pts, [0.002, 0.0085, 0.0100, 0.0085, 0.002], n=7), glow, kind='glow', sharp=80, **K)
    a.add(tube([(x, -0.098 + 3.6 * x * x, 0.014 - 2.4 * x * x) for x in np.linspace(-0.070, 0.070, 13)], [0.002, 0.0085, 0.0100, 0.0085, 0.002], n=7), glow, kind='glow', sharp=80, **K)
    red = leather('#8E2748', '#3A0C1C', seed=2)
    for s in (1, -1):  # its ribbons
        a.add(tube([(s * 0.150, 0.045, -0.038), (s * 0.190, 0.020, -0.060), (s * 0.205, -0.080, -0.050), (s * 0.235, -0.170, -0.070), (s * 0.225, -0.270, -0.050)], [0.012, 0.015, 0.016, 0.014, 0.004], n=6, steps=18, flat=0.22), red, sharp=60, grain=0.7, **K)

    J = dict(node='jar', pivot=(0, 0, 0))
    body = [(0.0001, 0.018), (0.085, 0.020), (0.128, 0.060), (0.158, 0.130), (0.165, 0.200), (0.150, 0.270), (0.108, 0.325), (0.072, 0.350), (0.062, 0.385), (0.066, 0.410)]
    a.add(lathe(body, 28), ice('#CFF0FF', '#5FB6E8', seed=2, body=0.26, rough=0.05), kind='ice', sharp=80, **J)
    brass, iron = gold('#FFBE55', '#7A3E10', rough=0.26, hammer=0.6, seed=2), steel('#5C6478', '#1B1F2A', rough=0.42, hammer=1.0, seed=3)
    a.add(lathe([(0.0001, -0.028), (0.070, -0.026), (0.098, -0.008), (0.104, 0.018), (0.092, 0.032), (0.088, 0.024)], 24), brass, sharp=40, **J)
    a.add(lathe([(0.066, 0.392), (0.082, 0.400), (0.092, 0.420), (0.088, 0.440), (0.070, 0.444), (0.056, 0.430), (0.058, 0.396)], 24), brass, sharp=40, **J)
    a.add(lathe([(0.163, 0.186), (0.176, 0.192), (0.176, 0.212), (0.163, 0.218)], 28), iron, sharp=40, **J)
    for i in range(6):
        t = i * np.pi / 3
        c, s = np.sin(t), np.cos(t)
        a.add(tube([(0.098 * c, 0.010, 0.098 * s), (0.140 * c, 0.058, 0.140 * s), (0.172 * c, 0.140, 0.172 * s), (0.176 * c, 0.215, 0.176 * s), (0.156 * c, 0.285, 0.156 * s), (0.108 * c, 0.342, 0.108 * s), (0.078 * c, 0.402, 0.078 * s)], [0.0075, 0.0070, 0.0066, 0.0070, 0.0066, 0.0066, 0.0075], n=6, steps=18), iron, sharp=50, grain=0.7, **J)
        a.add(lathe([(0.0001, -0.012), (0.0125, -0.006), (0.0125, 0.006), (0.0001, 0.012)], 10).at(0.180 * c, 0.202, 0.180 * s), brass, sharp=50, grain=0.7, **J)
    for s in (1, -1):  # handles, two beasts' horns
        a.add(tube([(s * 0.080, 0.415, 0), (s * 0.150, 0.445, 0), (s * 0.205, 0.390, 0), (s * 0.200, 0.300, 0), (s * 0.172, 0.215, 0)], [0.011, 0.014, 0.014, 0.012, 0.010], n=8, steps=16), brass, sharp=60, **J)
    white = lambda p: np.ones((len(p), 3)) * (0.55 + 0.45 * np.clip((p[:, 1:2]) / 0.30, 0, 1))
    a.add(lathe([(max(r - 0.012, 0.0001), y - 0.024 + (0.008 if i == 0 else 0)) for i, (r, y) in enumerate(body[:8])] + [(0.0001, 0.330)], 24), white, kind='glow', sharp=80, node='fill', pivot=(0, 0.028, 0))
    a.parts[-1]['mesh'] = a.parts[-1]['mesh'].at(0, 0.028, 0)
    return a
