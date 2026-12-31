"""The stone that stands by the last fire for each lord that fell there (src/night/lords/StonesView.tsx): a grey menhir, its crown broken, a border of knots about the
place where the game lights the lord's signs. It stands on the origin, its face to +Z, and is a metre high."""
import numpy as np

from kit import Arm
from lord_gear import aged, inside, soft
from shape import Mesh
from stuff import stone

G = np.random.default_rng(5)
SIDE = [(-0.285, -0.10), (0.285, -0.10), (0.300, 0.18), (0.278, 0.50), (0.262, 0.70), (0.205, 0.845), (0.120, 0.815), (0.055, 0.870), (-0.030, 0.985), (-0.130, 0.945), (-0.215, 0.800), (-0.272, 0.60), (-0.296, 0.22)]
FACE = 0.098  # where the signs lie, a hair before it


def edge(P):
    """How far in from the outline each point is."""
    far = np.full(len(P), 9.0)
    for a, b in zip(np.array(SIDE), np.roll(np.array(SIDE), -1, 0)):
        t = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        far = np.minimum(far, np.linalg.norm(P - (a + t[:, None] * (b - a)), axis=1))
    return far


def knots(g):
    """Two cords that cross and cross again between the rim and the field, the way old stones have them."""
    x, y = g.x, g.y
    side = (x.abs() - 0.228).abs()
    a, b = ((y * 24).sin() * 0.014), ((y * 24 + np.pi).sin() * 0.014)
    up = ((x.abs() - 0.228 - a).abs()).step(0.0062, 0.0040).max((x.abs() - 0.228 - b).abs().step(0.0062, 0.0040)) * y.step(0.035, 0.05) * y.step(0.665, 0.64)
    c, d = ((x * 24).sin() * 0.014), ((x * 24 + np.pi).sin() * 0.014)
    foot = ((y - 0.052 - c).abs()).step(0.0062, 0.0040).max((y - 0.052 - d).abs().step(0.0062, 0.0040)) * x.abs().step(0.222, 0.210)
    return up.max(foot) * g.z.step(0.05, 0.08) + side * 0


def chalked(make_):
    """Old white in the cut lines, worn off in places."""
    def cut(g):
        o = make_(g)
        return {**o, 'colour': g.mix(o['colour'], '#F2EAD2', knots(g) * g.noise(26, 3, seed=9).step(0.32, 0.5) * 0.85)}
    return cut


def make():
    from scipy.spatial import Delaunay
    step, rim = 0.030, []
    for a, b in zip(np.array(SIDE), np.roll(np.array(SIDE), -1, 0)):
        n = max(1, int(round(np.linalg.norm(b - a) / step)))
        rim += [a + (b - a) * i / n + (G.normal(size=2) * 0.004 if i else 0) for i in range(n)]
    rim = np.array(rim)
    gx, gy = np.meshgrid(np.arange(-0.30, 0.31, step), np.arange(-0.10, 1.0, step * 0.87))
    gx[1::2] += step / 2
    grid = np.column_stack([gx.ravel(), gy.ravel()])
    grid = grid[inside(grid, rim)]
    grid = grid[np.min(np.linalg.norm(grid[:, None] - rim[None], axis=2), axis=1) > step * 0.55]
    P = np.vstack([rim, grid])
    T = Delaunay(P).simplices
    T = T[inside(P[T].mean(1), rim)]
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    T = np.where((e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0] < 0)[:, None], T[:, ::-1], T)
    d, m, n = edge(P), len(rim), len(P)
    thick = 1 + 0.35 * soft(0.5, -0.1, P[:, 1])
    field = soft(0.082, 0.100, d) * soft(0.09, 0.11, P[:, 1])
    front = np.column_stack([P, FACE + 0.012 - 0.050 * soft(0.030, 0.0, d) - 0.012 * field + G.uniform(-0.0015, 0.0015, n) * (1 - field) - 0.10 * soft(0.72, 1.0, P[:, 1]) ** 2])
    back = np.column_stack([P, -(0.030 + 0.075 * soft(0.0, 0.10, d)) * thick + G.uniform(-0.007, 0.007, n)])
    v = np.vstack([front, back])
    f = [tuple(t) for t in T] + [tuple(t[::-1] + n) for t in T] + [(i, n + i, n + (i + 1) % m, (i + 1) % m) for i in range(m)]
    a = Arm('lord-stone', sizes=((1024, 512),), density=620, wear=(0.010, 0.03, 0.12), fold=70)
    a.add(Mesh(v, f), aged(chalked(stone('#C6C6C8', '#80838C', seed=7, grain=1.5, height=lambda g: knots(g) * -0.0075)), '#7C8B40', 0.36), sharp=44)
    return a
