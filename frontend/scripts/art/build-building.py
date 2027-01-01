"""Build the Hearth's village as painted glTF models: its houses, its fire, its paving and everything that stands about.

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed):
    python3 -I frontend/scripts/art/build-building.py <kind> frontend/src/render/models/building-<kind>.glb [preview.png [ex,ey,ez lx,ly,lz]]
where <kind> is a key of KINDS below; world/hubLayout.ts says where each one stands. `props` is one file of many small
meshes, each named, which render/villageGeometry.ts sets out again and again.

WHO BUILT THEM. The Hearth-keepers: the people who kept one fire lit when the others went out. They build with what the
valley gives (round river stone to the knee, chunky warm timber, cream plaster, thatch and clay shingle), round and a
little crooked, and every roof sags at the ridge and lifts at its ends like hands round a flame, which is the only thing
they kept from the Kindlers. Ember cloth, teal paint and a lantern by every door.

Blender is Z-up and the front faces -Y (+Z in the file). The origin is the terrace's top, at the building's anchor.
"""
import importlib.util
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

_spec = importlib.util.spec_from_file_location('placekit', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'placekit.py'))
pk = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pk)
Kit, Mat, rot, rnd, n3, smooth = pk.Kit, pk.Mat, pk.rot, pk.rnd, pk.n3, pk.smooth

TIMBER = Mat('#9C6E46', '#61422B', '#B5834F', drift=0.55, patch=(0.5, 0.7), skin='wood')
DARK = Mat('#6E4A31', '#3F2A1E', '#835A38', drift=0.45, patch=(0.5, 0.7), skin='dark')
PLANK = Mat('#BE9059', '#7C5735', '#CDA36A', drift=0.7, patch=(0.4, 0.7), skin='wood')
PLASTER = Mat('#F0E6CF', '#CDBFA4', '#F2DDB4', drift=0.2, patch=(1.1, 0.7), skin='plaster')
STONE = Mat('#B4AB9C', '#6F6A66', '#C4AE8C', drift=0.95, patch=(0.5, 0.6), stone=0.55, skin='rock')
FLAG = Mat('#D9CDB6', '#A69A88', '#E0C9A0', drift=0.9, patch=(0.7, 0.6), stone=0.16, skin='rock')
BED = Mat('#B5A585', '#8A7D62', '#9FA268', drift=0.0, patch=(0.8, 0.9), stone=0.6, skin='gravel')
THATCH = Mat('#CDB07A', '#856940', '#DDC792', drift=0.75, patch=(0.3, 0.9), skin='bark')
CLAY = Mat('#CB6B47', '#873B30', '#DD8A58', drift=0.95, patch=(0.6, 0.5), skin='dark')
SHINGLE = Mat('#B5553F', '#6E3127', '#CE7A54', drift=1.0, patch=(0.5, 0.6), skin='dark')
TEAL = Mat('#4F8A8C', '#2B5360', '#6FA59B', drift=0.95, patch=(0.6, 0.5), skin='dark')
SLATE = Mat('#6F7F8E', '#3F4C5E', '#8C9AA0', drift=0.95, patch=(0.6, 0.5), skin='rock')
PAINT = Mat('#3F8A86', '#27595E', '#5BA397', drift=0.3, patch=(0.4, 0.5), skin='wood')
GOLD = Mat('#D8A33E', '#8C6424', skin='iron')
IRON = Mat('#5A5A64', '#2C2D36', '#6E6258', drift=0.4, patch=(0.4, 0.6), skin='iron')
CLOTH = Mat('#E46A2F', '#B5432A', '#F28C48', drift=0.25, patch=(0.6, 0.4), wind=0.0001, skin='cloth')
CREAM = Mat('#F6EAD0', '#D3C09B', drift=0.2, patch=(0.6, 0.4), wind=0.0001, skin='cloth')
BLUE = Mat('#3F8F9A', '#2A6170', '#6CB3B2', drift=0.2, patch=(0.6, 0.4), wind=0.0001, skin='cloth')
PANE = Mat('#FFC46A', '#FFA64A', drift=0.15, patch=(0.5, 0.5), glow=0.85, when=pk.NIGHT)
COALS = Mat('#FF7A2A', '#E8401C', '#FFC04A', drift=0.6, patch=(0.16, 1.0), glow=0.9, when=pk.ALWAYS)
BRANDS = Mat('#FF7A2A', '#E8401C', '#FFC04A', drift=0.6, patch=(0.16, 1.0), glow=0.9, when=pk.HEARTH)
MORTAR = Mat('#A3937E', '#766A5C', drift=0.3, skin='rock')
SOOT = Mat('#3A322E', '#1C1816', drift=0.4, skin='rock')
LEAF = Mat('#7FA648', '#48743B', '#A5C158', drift=0.7, patch=(0.3, 0.9), wind=0.12)
CANVAS = Mat('#D9C49A', '#A58B62', drift=0.4, patch=(0.4, 0.6), skin='cloth')
WATER = Mat('#5FA3A8', '#3A7480', drift=0.1)
PETALS = [Mat(c, d, drift=0.4, patch=(0.2, 0.4), wind=0.16) for c, d in (('#F2A23C', '#D9742C'), ('#E8556D', '#B93A5C'), ('#F6EED8', '#D9CBA8'), ('#9C7BD6', '#6D52AE'))]
MARK = Mat('#FFB65C', '#FF9A3C', glow=0.8, when=pk.NIGHT)


# Parts every house is put together from ----------------------------------------------------------------------------------
def stones(k, pts, h, d=0.42, size=0.62, z=0.0, closed=False, mat=STONE):
    """A course wall of round river stones along `pts` [(x, y)...], h high: laid in rows, no two alike."""
    P = [Vector((*p, 0)) for p in pts]
    if closed:
        P.append(P[0])
    rows = max(1, round(h / (size * 0.72)))
    rh = h / rows
    for a, b in zip(P, P[1:]):
        L = (b - a).length
        t = (b - a).normalized()
        ang = math.degrees(math.atan2(t.y, t.x))
        for r in range(rows):
            x = -0.12 - (0.3 * size if r % 2 else 0)
            i = 0
            while x < L + 0.05:
                w = size * (0.75 + 0.6 * rnd(k.seed, len(k.parts), i, r))
                i += 1
                c = a + t * min(max(x + w / 2, 0.02), L - 0.02)
                k.box((c.x, c.y, z + rh * (r + 0.5)), (w * 0.99, d * (0.88 + 0.26 * rnd(i, r, L)), rh * 1.06), mat, r=rot(z=ang, y=(rnd(i, r, 3) - 0.5) * 7), bevel=rh * 0.27, wonk=0.025)
                x += w


def roof(k, L, half, z0, z1, mat, rows=9, tile=0.42, over=0.55, sag=0.16, lift=0.5, thick=0.09, at=(0, 0), hollow=0.75, thatch=False):
    """A roof whose ridge runs along x, L long, falling from z1 to z0 at `half` either side, and `over` beyond both walls
    and gables. It sags at the ridge, hollows down the slope and lifts at the corners."""
    X = L / 2 + over
    W = half + over
    fall = z1 - z0
    drop_at = lambda v: v ** hollow * 0.62 + v * 0.38
    wall = drop_at(half / W)  # the slope meets z0 over the wall, and the eave hangs below it

    def surf(u, v, up=0.0):  # u -1..1 along the ridge, v 0 the ridge to 1 the eave
        e = abs(u) ** 2.6
        z = z1 - fall * drop_at(v) / wall
        z += e * lift * (0.35 + 0.65 * v) - sag * (1 - u * u) * (1 - 0.4 * v)
        return (u * (X + 0.22 * e * (1 - v)), v * W, z + up)
    for s in (-1, 1):
        with k.frame((at[0], at[1], 0), rot(z=0) if s < 0 else rot(z=180)):
            flip = -1  # each side drawn on -y in its own frame
            # The boards under it, thick at the eave.
            k.sheet(lambda a, b: (lambda p: (p[0], flip * p[1], p[2] - 0.03))(surf(2 * a - 1, 1 - b)), 14, 7, DARK, thick=0.10, crease=30)
            if thatch:
                for r in range(rows):
                    v0, v1 = r / rows, min(1.0, (r + 1.45) / rows)
                    n = max(8, int(2 * X / 0.36))
                    V, F = [], []
                    for i in range(n + 1):
                        u = 2 * i / n - 1
                        jag = (rnd(k.seed, r, i, s) - 0.5) * 0.055
                        a = surf(u * 1.012, v0, 0.10)
                        m = surf(u * 1.015, (v0 + v1) / 2, 0.20)
                        b = surf(u * 1.018, min(1.03, v1 + jag), 0.17 + 0.05 * rnd(r, i))
                        c = (b[0], b[1] - 0.03, b[2] - 0.22)
                        for q in (a, m, b, c):
                            V.append((q[0], flip * q[1], q[2]))
                    for i in range(n):
                        for j in range(3):
                            F.append((i * 4 + j, i * 4 + j + 1, (i + 1) * 4 + j + 1, (i + 1) * 4 + j))
                    m0 = len(k.parts)
                    k.add(V, F, mat, 0.32 + 0.4 * (r % 2) + 0.2 * rnd(r, s), crease=42, loc=[(j * 0.4, i * 0.8, 0) for i in range(n + 1) for j in range(4)])
                continue
            for r in range(rows):
                v0, v1 = r / rows, (r + 1.35) / rows
                x = -1.0 - (0.5 * tile / X if r % 2 else 0)
                i = 0
                while x < 1.0:
                    w = tile / X * (0.82 + 0.4 * rnd(k.seed, r, i, s))
                    a, b = max(-1.0, x), min(1.0, x + w * 0.97)
                    x += w
                    i += 1
                    if b - a < 0.25 * tile / X:
                        continue
                    drop = (rnd(r, i, s, 2) - 0.5) * 0.035
                    e = min(1.02, v1 + drop)
                    up = thick * (0.9 + 0.7 * rnd(r, i, 6))
                    p = [surf(a, v0, 0.02), surf(b, v0, 0.02), surf(b, e, up), surf((a + b) / 2, min(1.035, e + 0.018), up), surf(a, e, up)]
                    q = [(p[2][0], p[2][1] - 0.01, p[2][2] - thick), (p[3][0], p[3][1] - 0.01, p[3][2] - thick), (p[4][0], p[4][1] - 0.01, p[4][2] - thick)]
                    V = [(c[0], flip * c[1], c[2]) for c in p + q]
                    k.add(V, [(0, 4, 3, 2, 1), (2, 3, 6, 5), (3, 4, 7, 6)], mat, crease=20, grain=np.subtract(V[4], V[0]))
    # The ridge: a sagging log, its ends lifting past the gables.
    path = []
    for i in range(11):
        u = (2 * i / 10 - 1)
        p = surf(u, 0, 0.12)
        g = 0.45 * abs(u) ** 6
        path.append((at[0] + p[0] + math.copysign(g, u), at[1], p[2] + g * 1.1))
    k.tube(path, [0.09] + [0.16] * 9 + [0.09], THATCH if thatch else DARK, seg=7)
    if thatch:
        for i in range(-4, 5):
            k.tube([(at[0] + i * X / 5, at[1] - 0.42, z1 - 0.06 - sag * (1 - (i / 5) ** 2)), (at[0] + i * X / 5 + 0.05, at[1], z1 + 0.32 - sag * (1 - (i / 5) ** 2)), (at[0] + i * X / 5, at[1] + 0.42, z1 - 0.06 - sag * (1 - (i / 5) ** 2))], 0.05, TIMBER, seg=5)
    # Bargeboards on the gables.
    for sx in (-1, 1):
        for s in (-1, 1):
            pts = [(lambda p: (at[0] + p[0] + sx * 0.05, at[1] + s * p[1], p[2] - 0.05))(surf(sx, v)) for v in (0, 0.2, 0.42, 0.68, 1.02)]
            k.tube(pts, 0.1, DARK, seg=4, profile=[(1.35, 0.5), (1.35, -0.5), (-1.35, -0.5), (-1.35, 0.5)])
    return surf


def gable(k, x, half, z0, z1, mat, t=0.16):
    """The wall under a roof's end."""
    V = []
    for dx in (-t / 2, t / 2):
        V += [(x + dx, -half, z0), (x + dx, half, z0), (x + dx, half * 0.42, z0 + (z1 - z0) * 0.5), (x + dx, 0, z1), (x + dx, -half * 0.42, z0 + (z1 - z0) * 0.5)]
    k.add(V, [(0, 4, 3, 2, 1), (5, 6, 7, 8, 9)], mat)


def frame_wall(k, a, b, z0, z1, posts=2, brace=True, mat=PLASTER):
    """A plastered wall from a to b with its timbers standing proud of it, no two quite straight."""
    a, b = Vector((*a, 0)), Vector((*b, 0))
    d = b - a
    L = d.length
    t = d / L
    n = Vector((t.y, -t.x, 0))
    ang = math.degrees(math.atan2(t.y, t.x))
    c = (a + b) / 2
    k.box((c.x, c.y, (z0 + z1) / 2), (L, 0.22, z1 - z0), mat, r=rot(z=ang), cuts=2, bevel=0)
    f = n * 0.10
    for i in range(posts + 2):
        p = a + t * (L * i / (posts + 1)) + f
        k.beam((p.x, p.y, z0), (p.x + (rnd(i, L) - 0.5) * 0.05, p.y, z1 + 0.02), 0.24 if i in (0, posts + 1) else 0.19, TIMBER, bevel=0.035, wonk=0.012)
    for z in (z0 + 0.06, z1 - 0.05):
        p, q = a + f * 1.15 - t * 0.12, b + f * 1.15 + t * 0.12
        k.beam((p.x, p.y, z), (q.x, q.y, z), 0.2, TIMBER, bevel=0.035)
    if brace:
        for i in (0, posts):
            p = a + t * (L * i / (posts + 1)) + f * 0.95
            q = a + t * (L * (i + 1) / (posts + 1)) + f * 0.95
            if i:
                p, q = q, p
            k.beam((p.x, p.y, z0 + 0.15), (q.x, q.y, z1 - 0.2), 0.15, TIMBER, bevel=0.03)


def at_wall(k, x, y, facing):
    """The frame of a thing hung on a wall: x along it, -y out of it."""
    return k.frame((x, y, 0), rot(z=facing))


def window(k, x, y, z, facing=0, w=0.95, h=1.0, box=True, round_top=True, shutters=True):
    with at_wall(k, x, y, facing):
        k.box((0, -0.12, z), (w, 0.08, h), PANE, bevel=0.01)
        if round_top:
            k.lathe([(w / 2, -0.04), (w / 2, 0.04)], PANE, at=(0, -0.12, z + h / 2), r=rot(x=90), seg=14)
        for s in (-1, 1):
            k.box((s * w / 2, -0.17, z), (0.12, 0.14, h + 0.05), DARK, bevel=0.025)
        k.box((0, -0.2, z - h / 2), (w + 0.34, 0.24, 0.11), DARK, bevel=0.03)
        if round_top:
            k.tube([(math.cos(a) * w / 2, -0.17, z + h / 2 + math.sin(a) * w / 2) for a in [math.pi * i / 8 for i in range(9)]], 0.075, DARK, seg=5)
        else:
            k.box((0, -0.19, z + h / 2 + 0.03), (w + 0.3, 0.2, 0.13), DARK, bevel=0.03)
        k.box((0, -0.17, z + (0.12 if round_top else 0)), (0.06, 0.08, h + (w * 0.9 if round_top else 0)), DARK, bevel=0.01)
        k.box((0, -0.17, z + 0.12), (w, 0.08, 0.06), DARK, bevel=0.01)
        if shutters:
            for s in (-1, 1):
                with k.frame((s * (w / 2 + 0.07), -0.16, z), rot(z=s * 14)):
                    k.box((s * 0.24, 0, 0.02), (0.46, 0.06, h + 0.08), PAINT, bevel=0.02)
                    for dz in (-0.28, 0.3):
                        k.box((s * 0.24, -0.045, dz * h), (0.42, 0.04, 0.09), PAINT, bevel=0.012, tint=0.1)
        if box:
            k.box((0, -0.4, z - h / 2 - 0.16), (w + 0.2, 0.32, 0.24), PLANK, bevel=0.03, taper=(1.05, 1.15))
            flowers(k, 0, -0.42, z - h / 2 + 0.03, w * 0.52, 0.12, 9)


def flowers(k, x, y, z, rx, ry, n, tall=0.12, seed=0):
    """A bed of leaf with bright heads in it."""
    m = max(3, n // 2)
    for i in range(m):
        t = (i + 0.5) / m * 2 - 1
        k.foliage((x + t * rx, y + (rnd(i, n, seed) - 0.5) * ry, z), 0.13 + 0.05 * rnd(i, 4), LEAF, 0.13, squash=(1.3, 1.1, 0.95), thick=1.6, seed=i)
    for i in range(n):
        t = rnd(i, n, seed, 5) * 2 - 1
        p = PETALS[int(rnd(i, seed, 8) * 3.99)]
        k.ball((x + t * rx * 1.05, y + (rnd(i, seed, 9) - 0.5) * ry * 2.2, z + tall + 0.08 * rnd(i, seed, 11)), 0.062, p, sub=1, squash=(1, 1, 0.7))


def door(k, x, y, z, facing=0, w=1.15, h=2.05, mat=PAINT, lantern=True):
    """A round-headed plank door in a chunky frame, its ember mark over it."""
    with at_wall(k, x, y, facing):
        n = 5
        for i in range(n):
            u = (i + 0.5) / n * 2 - 1
            top = h - w / 2 + math.sqrt(max(0.0, 1 - (u * 0.94) ** 2)) * w / 2
            k.box((u * w / 2, -0.12, z + top / 2), (w / n * 0.96, 0.09, top), mat, bevel=0.015)
        for dz in (0.45, 1.45):
            k.box((0, -0.18, z + dz), (w * 0.86, 0.04, 0.1), IRON, bevel=0.012)
        k.ball((w * 0.3, -0.22, z + 1.0), 0.06, GOLD, sub=1)
        for s in (-1, 1):
            k.box((s * (w / 2 + 0.1), -0.16, z + (h - w / 2) / 2), (0.24, 0.26, h - w / 2 + 0.05), DARK, bevel=0.04, wonk=0.012)
        r = w / 2 + 0.1
        k.tube([(math.cos(a) * r, -0.16, z + h - w / 2 + math.sin(a) * r) for a in [math.pi * i / 9 for i in range(10)]], 0.15, DARK, seg=6)
        k.box((0, -0.5, z - 0.08), (w + 0.7, 0.8, 0.18), FLAG, bevel=0.05, wonk=0.03)
        if lantern:
            wall_lantern(k, w / 2 + 0.5, -0.1, z + 1.62)


def wall_lantern(k, x, y, z):
    k.tube([(x, y, z + 0.15), (x, y - 0.3, z + 0.32), (x, y - 0.42, z + 0.22)], 0.035, IRON, seg=5)
    lantern(k, x, y - 0.42, z - 0.18)


def lantern(k, x, y, z, s=1.0):
    """A globe of oiled paper in a cage of iron: five bars that bow with it and a hoop round its middle, under a hat with a ring. (Of six flat panes it was a lump of orange to whoever stood by it.)"""
    count = k.count
    heart = (k.at[0] @ Vector((x, y, z + 0.16 * s)) + k.at[1]).z  # the paper is palest where the flame stands, and deep amber where it is tied
    tied, lit = np.array([0.6, 0.165, 0.03]), np.array([1.0, 0.64, 0.25])
    belly = [(0.075, 0.05), (0.108, 0.09), (0.124, 0.145), (0.124, 0.2), (0.108, 0.255), (0.078, 0.3)]
    k.lathe([(0.10 * s, 0), (0.13 * s, 0.03 * s), (0.13 * s, 0.05 * s)], IRON, at=(x, y, z), seg=10)
    k.lathe([(q * s, h * s) for q, h in belly], PANE, at=(x, y, z), seg=12, colour=lambda p, _n: tied + (lit - tied) * smooth(0.0, 1.0, 1 - abs(p[2] - heart) / (0.17 * s)))
    for i in range(5):
        a = 2 * math.pi * (i + 0.5) / 5
        k.tube([(x + math.cos(a) * (q + 0.008) * s, y + math.sin(a) * (q + 0.008) * s, z + h * s) for q, h in belly], 0.0075 * s, IRON, seg=3, caps=False, fine=True)
    k.lathe([(0.129 * s, 0.163 * s), (0.136 * s, 0.1725 * s), (0.129 * s, 0.182 * s)], IRON, at=(x, y, z), seg=12, caps=False, fine=True)
    k.lathe([(0.19 * s, 0.285 * s), (0.185 * s, 0.3 * s), (0.11 * s, 0.37 * s), (0.045 * s, 0.43 * s), (0.03 * s, 0.47 * s), (0.036 * s, 0.485 * s), (0.02 * s, 0.52 * s)], IRON, at=(x, y, z), seg=10)
    k.count = count + 3  # what is built after a lantern keeps its own dice, however many parts one is made of


def chimney(k, x, y, z0, z1, r=0.42):
    """A round stack of river stone, wider at its foot, with a cap."""
    rows = round((z1 - z0) / 0.3)
    rh = (z1 - z0) / rows
    for i in range(rows):
        t = i / rows
        q = r * (1.18 - 0.28 * t)
        m = 6
        for j in range(m):
            a = 2 * math.pi * (j + 0.5 * (i % 2)) / m + 0.2 * i
            k.box((x + math.cos(a) * q * 0.68, y + math.sin(a) * q * 0.68, z0 + (i + 0.5) * rh), (q * 0.75, q * 1.08, rh * 1.05), STONE, r=rot(z=math.degrees(a)), bevel=0.055, wonk=0.018)
    k.lathe([(r * 1.12, z1 - 0.02), (r * 1.18, z1 + 0.1), (r * 0.86, z1 + 0.15), (r * 0.5, z1 + 0.12)], STONE, at=(x, y, 0), seg=9, wonk=0.04)
    k.lathe([(r * 0.5, z1 + 0.13), (0.02, z1 + 0.125)], SOOT, at=(x, y, 0), seg=8)


def mark(k, at, r, facing=(0, -1, 0), mat=MARK, w=None):
    """The ember spiral, as the Hearth-keepers paint it."""
    f = Vector(facing).normalized()
    x = Vector((0, 0, 1)).cross(f).normalized() if abs(f.z) < 0.9 else Vector((1, 0, 0))
    y = f.cross(x)
    n = 26
    pts = []
    for i in range(n + 1):
        t = i / n
        a = 2.1 * 2 * math.pi * t
        pts.append(tuple(Vector(at) + (x * math.cos(a) + y * math.sin(a)) * r * (0.12 + 0.88 * t)))
    k.tube(pts, [(w or r * 0.11) * (0.6 + 0.5 * i / n) for i in range(n + 1)], mat, seg=4)


# The houses ---------------------------------------------------------------------------------------------------------------
def lodge(k):
    """The Hearth's lodge: the long house everyone eats in. A great roof over a wide porch, faced to the fire."""
    hx, hy = 4.3, 2.7
    stones(k, [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)], 0.85, size=0.7, z=-0.35, closed=True)
    k.box((0, 0, 0.18), (2 * hx, 2 * hy, 0.62), STONE, bevel=0.05)
    k.box((0, -hy - 0.85, 0.30), (2 * hx + 0.2, 1.8, 0.16), PLANK, bevel=0.03)
    for i in range(18):
        k.box((-hx + 0.13 + i * (2 * hx) / 17.5, -hy - 0.85, 0.40), (0.46, 1.86, 0.07), PLANK, bevel=0.015)
    stones(k, [(-hx - 0.05, -hy - 1.7), (-1.5, -hy - 1.7)], 0.62, size=0.55, z=-0.32)
    stones(k, [(1.5, -hy - 1.7), (hx + 0.05, -hy - 1.7)], 0.62, size=0.55, z=-0.32)
    for i in range(2):
        k.box((0, -hy - 1.95 - 0.42 * i, 0.27 - 0.17 * i - 0.2), (2.8 + 0.3 * i, 0.55, 0.42), FLAG, bevel=0.06, wonk=0.03)
    z0, z1 = 0.48, 3.0
    frame_wall(k, (-hx, -hy), (hx, -hy), z0, z1, posts=5, brace=False)
    frame_wall(k, (hx, -hy), (hx, hy), z0, z1, posts=2)
    frame_wall(k, (hx, hy), (-hx, hy), z0, z1, posts=4)
    frame_wall(k, (-hx, hy), (-hx, -hy), z0, z1, posts=2)
    eave, ridge = 3.35, 7.1
    for s in (-1, 1):
        gable(k, s * hx, hy, z1 - 0.05, ridge - 0.42, PLASTER)
        k.beam((s * (hx + 0.1), -hy * 0.95, z1 + 0.05), (s * (hx + 0.1), hy * 0.95, z1 + 0.05), 0.24, TIMBER)
        k.beam((s * (hx + 0.1), 0, z1), (s * (hx + 0.1), 0, ridge - 0.5), 0.22, TIMBER)
        for t in (-1, 1):
            k.beam((s * (hx + 0.1), t * hy * 0.62, z1), (s * (hx + 0.1), t * 0.06, z1 + 1.9), 0.17, TIMBER)
        window(k, s * hx, 0, 1.75, facing=90 * s, w=1.0, h=0.95)
    roof(k, 2 * hx, hy, eave, ridge, CLAY, rows=10, tile=0.56, over=0.85, sag=0.24, lift=0.75)
    # The porch roof, a shallow skirt carried on carved posts.
    for i, x in enumerate((-hx + 0.1, -1.75, 1.75, hx - 0.1)):
        k.tube([(x, -hy - 1.55, 0.4), (x, -hy - 1.55, 0.75), (x + 0.02, -hy - 1.55, 1.6), (x, -hy - 1.55, 2.45)], [0.19, 0.17, 0.13, 0.16], TIMBER, seg=8)
        k.box((x, -hy - 1.55, 0.5), (0.44, 0.44, 0.22), DARK, bevel=0.05)
        for s in (-1, 1):
            k.beam((x + s * 0.06, -hy - 1.55, 1.95), (x + s * 0.55, -hy - 1.55, 2.42), 0.12, TIMBER)
    k.beam((-hx - 0.5, -hy - 1.55, 2.52), (hx + 0.5, -hy - 1.55, 2.52), 0.22, DARK, h=0.24)
    for r in range(4):
        i = 0
        x = -hx - 0.7
        while x < hx + 0.7:
            w = 0.46 * (0.82 + 0.4 * rnd(r, i, 77))
            y0, y1 = -hy - 0.1 - r * 0.5, -hy - 0.1 - (r + 1.3) * 0.5
            zz = lambda y: 3.22 + (y + hy) * 0.34 + 0.35 * (abs(x) / (hx + 0.7)) ** 4
            up = 0.07 + 0.05 * rnd(r, i, 5)
            k.add([(x, y0, zz(y0)), (x + w * 0.97, y0, zz(y0)), (x + w * 0.97, y1, zz(y1) + up), (x, y1, zz(y1) + up), (x + w * 0.97, y1, zz(y1) - 0.04), (x, y1, zz(y1) - 0.04)], [(0, 3, 2, 1), (3, 5, 4, 2)], CLAY, crease=20, grain=(0, y1 - y0, zz(y1) - zz(y0)))
            x += w
            i += 1
    k.sheet(lambda u, v: ((u - 0.5) * 2 * (hx + 0.7), -hy - 0.05 - (1 - v) * 2.15, 3.17 - (1 - v) * 0.73 + 0.35 * abs(2 * u - 1) ** 4), 8, 1, DARK, thick=0.07)
    # A gabled dormer over the door, with the mark that says whose house it is.
    with k.frame((0, -hy - 0.55, 0), rot(z=90)):
        roof(k, 2.5, 1.25, 3.85, 5.35, CLAY, rows=5, tile=0.36, over=0.34, sag=0.04, lift=0.28)
    k.add([(-1.25, -hy - 1.72, 3.1), (1.25, -hy - 1.72, 3.1), (1.25, -hy - 1.72, 3.85), (0.5, -hy - 1.72, 4.6), (0, -hy - 1.72, 5.05), (-0.5, -hy - 1.72, 4.6), (-1.25, -hy - 1.72, 3.85)], [(0, 1, 2, 3, 4, 5, 6)], PLASTER)
    for s in (-1, 1):
        k.beam((s * 1.2, -hy - 1.8, 3.05), (s * 1.2, -hy - 1.8, 3.85), 0.18, TIMBER)
    k.beam((-1.3, -hy - 1.8, 3.08), (1.3, -hy - 1.8, 3.08), 0.2, TIMBER)
    mark(k, (0, -hy - 1.82, 3.98), 0.52, w=0.075)
    # Double doors, and light either side of them.
    for s in (-1, 1):
        for i in range(3):
            u = (i + 0.5) / 3
            top = 1.75 + math.sqrt(max(0, 1 - (u * 0.95) ** 2)) * 0.62
            k.box((s * u * 0.98, -hy - 0.13, z0 + top / 2), (0.315, 0.1, top), PAINT, bevel=0.018)
        for dz in (0.5, 1.5):
            k.box((s * 0.5, -hy - 0.2, z0 + dz), (0.8, 0.04, 0.12), IRON, bevel=0.012)
        k.box((s * 1.13, -hy - 0.18, z0 + 0.9), (0.27, 0.28, 1.85), DARK, bevel=0.05)
        k.ball((s * 0.14, -hy - 0.24, z0 + 1.05), 0.07, GOLD, sub=1)
        window(k, s * 2.75, -hy, 1.72, w=1.15, h=0.85)
        wall_lantern(k, s * 1.62, -hy - 0.1, 2.1)
    k.tube([(math.cos(a) * 1.13, -hy - 0.18, z0 + 1.75 + math.sin(a) * 0.76) for a in [math.pi * i / 10 for i in range(11)]], 0.17, DARK, seg=6)
    chimney(k, 2.7, 1.2, 2.9, 8.0, 0.55)
    # Under the porch: a bench, barrels, firewood.
    k.box((-3.05, -hy - 0.55, 0.92), (1.7, 0.5, 0.1), PLANK, bevel=0.03)
    for s in (-1, 1):
        k.box((-3.05 + s * 0.65, -hy - 0.55, 0.66), (0.14, 0.4, 0.46), DARK, bevel=0.03)
    barrel(k, 3.65, -hy - 0.6, 0.44, 0.33)
    barrel(k, 2.95, -hy - 0.75, 0.44, 0.26)
    # Bunting along the porch beam.
    pennants(k, (-hx - 0.2, -hy - 1.72, 2.42), (-0.1, -hy - 1.86, 2.75), 9)
    pennants(k, (0.1, -hy - 1.86, 2.75), (hx + 0.2, -hy - 1.72, 2.42), 9)


def barrel(k, x, y, z, r, h=None):
    h = h or r * 2.5
    k.lathe([(r * 0.82, 0), (r * 0.98, h * 0.28), (r, h * 0.5), (r * 0.98, h * 0.72), (r * 0.82, h), (r * 0.7, h), (r * 0.7, h * 0.95), (0.02, h * 0.95)], PLANK, at=(x, y, z), seg=11)
    for t in (0.14, 0.86):
        q = r * (0.82 + 0.16 * math.sin(math.pi * t)) + 0.02
        k.lathe([(q, h * t - 0.035), (q + 0.012, h * t + 0.035)], IRON, at=(x, y, z), seg=11, caps=False)


def crate(k, x, y, z, s, turn=0):
    with k.frame((x, y, z + s / 2), rot(z=turn)):
        k.box((0, 0, 0), (s * 0.9, s * 0.9, s * 0.92), PLANK, bevel=0.01)
        for a in (-1, 1):
            for b in (-1, 1):
                k.box((a * s * 0.45, b * s * 0.45, 0), (0.09, 0.09, s), DARK, bevel=0.015)
                k.box((0, a * s * 0.46, b * s * 0.45), (s * 0.98, 0.07, 0.1), DARK, bevel=0.015)
                k.box((a * s * 0.46, 0, b * s * 0.45), (0.07, s * 0.98, 0.1), DARK, bevel=0.015)


def pennants(k, a, b, n, size=0.3, sag=0.35, mats=(CLOTH, CREAM, BLUE)):
    """A string of little flags from a to b that the wind shakes."""
    a, b = Vector(a), Vector(b)
    pts = [a.lerp(b, i / 12) - Vector((0, 0, sag * math.sin(math.pi * i / 12))) for i in range(13)]
    k.tube([tuple(p) for p in pts], 0.014, DARK, seg=3)
    d = (b - a).normalized()
    for i in range(n):
        t = (i + 0.5) / n
        p = a.lerp(b, t) - Vector((0, 0, sag * math.sin(math.pi * t)))
        s = size * (0.9 + 0.25 * rnd(i, n))
        w = d * s * 0.42
        q = p - Vector((0, 0, s * 1.15))
        m = mats[i % len(mats)]
        V = [tuple(p - w), tuple(p + w), tuple(q)]
        z = p.z
        for tri in ((0, 2, 1), (0, 1, 2)):
            k.add(V, [tri], m, 0.6, wind=lambda c, z=z, s=s: 0.5 * min(1, max(0, (z - c[2]) / s)), solid=False)


def heat(t):
    """The colour of iron or coal at a heat: 0 black, then dull red, orange, and yellow near white at 1."""
    stops = ((0.0, (0.012, 0.010, 0.010)), (0.30, (0.22, 0.012, 0.004)), (0.55, (0.90, 0.10, 0.010)), (0.80, (1.0, 0.36, 0.05)), (1.0, (1.0, 0.80, 0.36)))
    t = min(1.0, max(0.0, t))
    for (a, c), (b, d) in zip(stops, stops[1:]):
        if t <= b:
            u = (t - a) / (b - a)
            return np.array(c) * (1 - u) + np.array(d) * u
    return np.array(stops[-1][1])


def hot(at):
    """A part's colour and glow from how hot each of its points is: at(p, n) -> 0 to 1."""
    return {'colour': lambda p, n: heat(at(p, n)), 'glow': lambda p: 0.95 if at(p, None) > 0.16 else 0.0}


def fire_bed(k, at, half, z):
    """Coals raked into a heap: embers at its heart, each lump crusted black on top and glowing where it lies on the next, ash round the rim."""
    (cx, cy), (a, b) = at, half
    height = lambda x, y: 0.17 * max(0.0, 1 - (x / a) ** 2 - (y / b) ** 2) ** 0.7
    core = lambda x, y: max(0.0, 1 - 0.85 * math.hypot(x / a, y / b))
    k.sheet(lambda u, v: (cx + (u * 2 - 1) * a, cy + (v * 2 - 1) * b, z + height((u * 2 - 1) * a, (v * 2 - 1) * b) - 0.03), 12, 8, COALS,
            **hot(lambda p, n: 0.35 + 0.75 * core(p[0] - cx, p[1] - cy) + 0.25 * n3(p, 7.0, 3)))
    for i in range(62):
        d, w = math.sqrt((i + 0.5) / 62), i * 2.39996
        x, y = d * a * 0.97 * math.cos(w), d * b * 0.95 * math.sin(w)
        r_ = 0.052 + 0.050 * rnd(i, 3) * (1 if d < 0.8 else 0.6)
        c = (cx + x, cy + y, z + height(x, y) + r_ * 0.35)
        lump = 0.42 * core(x, y) + 0.22 * rnd(i, 5)
        k.ball(c, r_, COALS, sub=1, squash=(1.15, 1.0, 0.8), lump=0.55, R=rot(x=360 * rnd(i, 7), y=360 * rnd(i, 8)),
               **hot(lambda p, n, c=c, r_=r_, lump=lump: lump + 0.62 * smooth(0.55, -0.9, (p[2] - c[2]) / r_) + 0.22 * n3(p, 16.0, 5) - 0.12))


def forge(k):
    """The smith's forge: a stone hearth with a great hood under a deep open roof, and iron everywhere."""
    hx, hy = 2.9, 2.3
    stones(k, [(-hx, hy), (hx, hy)], 2.5, size=0.68, z=-0.3, d=0.5)
    stones(k, [(-hx, -0.1), (-hx, hy)], 1.7, size=0.66, z=-0.3, d=0.46)
    stones(k, [(hx, 0.7), (hx, hy)], 1.2, size=0.66, z=-0.3, d=0.46)
    for (x, y, w, d, h) in ((0, hy, 2 * hx, 0.22, 2.4), (-hx, 1.1, 0.2, 2.4, 1.6), (hx, 1.5, 0.2, 1.6, 1.1)):  # what the stones are bedded in
        k.box((x, y, h / 2 - 0.2), (w, d, h), MORTAR, bevel=0.02, cuts=0)
    k.box((-hx, 1.1, 1.95), (0.16, 2.3, 1.1), PLANK, cuts=1, bevel=0)
    # The hearth: a deep bed of coals, its hood drawing up into the stack.
    stones(k, [(-1.35, 0.35), (1.35, 0.35), (1.35, 1.9), (-1.35, 1.9)], 0.95, size=0.52, z=0, closed=True)
    k.box((0, 1.1, 0.4), (2.5, 1.5, 0.85), STONE, bevel=0.03)
    fire_bed(k, (0, 1.08), (1.04, 0.62), 0.90)
    k.sheet(lambda u, v: ((u - 0.5) * (2.7 - 1.7 * v ** 0.7), 0.42 + 0.9 * v ** 0.8, 1.95 + 1.35 * v), 6, 5, SOOT, thick=0.08)
    for s in (-1, 1):
        k.add([(s * 1.35, 0.42, 1.95), (s * 1.35, 2.0, 1.95), (s * 0.5, 2.0, 3.3), (s * 0.5, 1.32, 3.3)], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], SOOT)
        k.box((s * 1.3, 0.5, 1.45), (0.26, 0.3, 1.0), STONE, bevel=0.06, wonk=0.03)
    k.box((0, 0.42, 1.93), (3.0, 0.24, 0.2), DARK, bevel=0.04)
    mark(k, (0, 0.58, 2.42), 0.3, facing=(0, -1, 0.6), w=0.05)
    chimney(k, 0, 1.75, 2.9, 6.9, 0.62)
    # Posts and the roof.
    for x in (-hx, hx):
        k.tube([(x, -hy, -0.2), (x, -hy, 0.4), (x * 0.99, -hy, 1.6), (x, -hy, 2.7)], [0.2, 0.17, 0.15, 0.17], TIMBER, seg=8)
        k.box((x, -hy, 0.12), (0.55, 0.55, 0.45), STONE, bevel=0.09, wonk=0.04)
        k.beam((x, -hy, 1.95), (x - math.copysign(0.75, x), -hy, 2.68), 0.15, TIMBER)
        k.beam((x, hy, 1.5), (x, hy, 2.9), 0.22, TIMBER)
        k.beam((x, -hy - 0.3, 2.76), (x, hy + 0.3, 2.76), 0.2, DARK)
    for y in (-hy, hy):
        k.beam((-hx - 0.4, y, 2.78), (hx + 0.4, y, 2.78), 0.22, DARK)
    for s in (-1, 1):
        k.beam((s * hx, 0, 2.8), (s * hx, 0, 4.4), 0.18, TIMBER)
        k.beam((s * hx, -hy * 0.6, 2.8), (s * hx, 0, 3.9), 0.14, TIMBER)
        k.beam((s * hx, hy * 0.6, 2.8), (s * hx, 0, 3.9), 0.14, TIMBER)
    roof(k, 2 * hx, hy, 3.12, 5.1, SLATE, rows=8, tile=0.5, over=0.7, sag=0.2, lift=0.55)
    # Anvil on its stump, trough, grindstone, tools.
    k.lathe([(0.34, 0), (0.30, 0.2), (0.29, 0.52)], TIMBER, at=(0.9, -1.15, 0), seg=9, wonk=0.04)
    k.box((0.9, -1.15, 0.57), (0.36, 0.26, 0.12), IRON, bevel=0.03)
    k.box((0.9, -1.15, 0.68), (0.2, 0.18, 0.14), IRON, bevel=0.02)
    k.box((0.92, -1.15, 0.81), (0.62, 0.24, 0.15), IRON, bevel=0.03)
    k.lathe([(0.11, 0), (0.02, 0.36)], IRON, at=(0.62, -1.15, 0.82), seg=7, r=rot(y=-90))
    # A blade half drawn out on it: white at the tip where it is being struck, black where the tongs will take it.
    with k.frame((1.02, -1.12, 0.905), rot(z=16)):
        L = 0.62
        row = lambda u: (0.030 * (1 - 0.75 * smooth(0.72, 1.0, u)) * (0.62 + 0.38 * smooth(0.18, 0.30, u)), 0.016)  # noqa: E731  half its width, its thickness
        V, F, n = [], [], 13
        for i in range(n):
            u = i / (n - 1)
            w, t = row(u)
            V += [(L * (u - 0.62), y, q) for y, q in ((-w, 0.0), (w, 0.0), (w * 0.8, t * 0.6), (0, t), (-w * 0.8, t * 0.6))]
        for i in range(n - 1):
            F += [(5 * i + j, 5 * i + (j + 1) % 5, 5 * i + 5 + (j + 1) % 5, 5 * i + 5 + j) for j in range(5)]
        F += [(4, 3, 2, 1, 0), tuple(5 * (n - 1) + j for j in range(5))]
        x0 = 1.02
        k.add(V, F, COALS, crease=30, **hot(lambda p, n: 1.12 * smooth(-0.24, 0.10, (p[0] - x0) * math.cos(math.radians(16)) + (p[1] + 1.12) * math.sin(math.radians(16))) + 0.05 * n3(p, 20.0, 2)))
    for i in range(7):                                                      # scale struck off it, still warm
        w = i * 2.4
        k.ball((0.95 + 0.17 * math.cos(w) * rnd(i, 1), -1.15 + 0.09 * math.sin(w), 0.893), 0.008 + 0.006 * rnd(i, 2), COALS, sub=1, lump=0.4, **hot(lambda p, n, i=i: 0.35 + 0.5 * rnd(i, 4)))
    # The quenching trough: staves held by two iron bands, dark water well under the rim.
    with k.frame((-2.05, -0.9, 0)):
        for i in range(7):
            y = -0.75 + (i + 0.5) * 1.5 / 7
            for s in (-1, 1):
                k.box((s * 0.36, y, 0.33 + 0.012 * rnd(i, s, 2)), (0.075, 1.5 / 7 * 0.97, 0.66), PLANK, bevel=0.016, r=rot(y=s * 4), wonk=0.006)
        for i in range(4):
            x = -0.36 + (i + 0.5) * 0.72 / 4
            for s in (-1, 1):
                k.box((x, s * 0.73, 0.32 + 0.012 * rnd(i, s, 3)), (0.72 / 4 * 0.97, 0.07, 0.64), PLANK, bevel=0.016, wonk=0.006)
        for z in (0.17, 0.52):
            for s in (-1, 1):
                k.box((s * 0.405 - s * 0.02 * (z > 0.3) * -1, 0, z), (0.014, 1.58, 0.055), IRON, bevel=0.004)
                k.box((0, s * 0.775, z), (0.80, 0.014, 0.055), IRON, bevel=0.004)
        k.box((0, 0, 0.27), (0.68, 1.42, 0.46), WATER, bevel=0)
    with k.frame((2.15, -0.35, 0.72), rot(z=20)):
        k.lathe([(0.46, -0.08), (0.48, 0), (0.46, 0.08)], STONE, r=rot(x=90), seg=14)
        for s in (-1, 1):
            k.beam((-0.3, s * 0.2, -0.72), (0.3, s * 0.2, 0.05), 0.08, DARK)
            k.beam((0.3, s * 0.2, -0.72), (-0.3, s * 0.2, 0.05), 0.08, DARK)
    for i in range(5):  # tongs and hammers on the side wall
        k.tube([(-hx + 0.16, 0.35 + i * 0.36, 2.1), (-hx + 0.16, 0.36 + i * 0.36, 1.5 - 0.1 * (i % 2))], 0.028, IRON, seg=4)
        k.box((-hx + 0.18, 0.35 + i * 0.36, 1.5 - 0.1 * (i % 2)), (0.1, 0.18, 0.1), IRON, bevel=0.015)
    barrel(k, 2.35, -1.55, 0, 0.32)
    for i in range(4):
        k.tube([(2.3 + 0.09 * i, -1.5 - 0.06 * i, 0.4), (2.22 + 0.13 * i, -1.62 + 0.03 * i, 1.35 + 0.12 * (i % 2))], 0.022, IRON, seg=4)
    with at_wall(k, -hx + 0.05, -hy, 0):  # the hanging sign
        k.beam((0.1, -0.1, 2.35), (0.1, -1.0, 2.35), 0.09, DARK)
        k.box((0.1, -0.62, 1.95), (0.07, 0.66, 0.5), PLANK, bevel=0.03)
        k.box((0.05, -0.62, 1.98), (0.04, 0.34, 0.12), IRON, bevel=0.01)
    lantern(k, 0, -hy, 2.18, 1.3)
    k.tube([(0, -hy, 2.85), (0, -hy, 2.68)], 0.02, IRON, seg=4)


def stall(k):
    """The trader's stall: striped awnings on crooked poles round a cart that came a long way and stayed."""
    # The counter, three-sided.
    for a, b in (((-2.1, -1.0), (2.1, -1.0)), ((-2.1, -1.0), (-2.1, 0.9)), ((2.1, 0.0), (2.1, 0.9))):
        A, B = Vector((*a, 0)), Vector((*b, 0))
        d = (B - A)
        L = d.length
        ang = math.degrees(math.atan2(d.y, d.x))
        c = (A + B) / 2
        n = int(L / 0.3)
        with k.frame((c.x, c.y, 0), rot(z=ang)):
            for i in range(n):
                k.box((-L / 2 + (i + 0.5) * L / n, 0, 0.47), (L / n * 0.96, 0.62, 0.94), PLANK, bevel=0.02)
            k.box((0, -0.02, 0.99), (L + 0.6, 0.86, 0.1), DARK, bevel=0.03)
    poles = ((-2.45, -1.5, 2.45), (0, -1.55, 2.5), (2.45, -1.5, 2.45), (-2.45, 1.6, 3.1), (2.45, 1.6, 3.1), (0, 1.7, 3.2))
    for i, (x, y, h) in enumerate(poles):
        k.tube([(x, y, -0.3), (x + 0.03, y, h * 0.5), (x - 0.02, y, h)], [0.1, 0.085, 0.08], TIMBER, seg=7)
        k.ball((x, y, h + 0.08), 0.12, TIMBER, sub=1)
    # The awning: scalloped between its poles, striped, its valance stirring.
    n = 26

    def cloth(u, v):
        x = (u - 0.5) * 5.4
        sagx = -0.17 * math.sin(math.pi * ((u * 2) % 1.0)) * (0.4 + 0.6 * math.sin(math.pi * v))
        return (x, -1.78 + 3.55 * v, 2.46 + 0.72 * v + 0.13 * math.sin(math.pi * v) + sagx)
    for i in range(n):
        m = CLOTH if (i // 2) % 2 == 0 else CREAM
        u0, u1 = i / n, (i + 1) / n
        for up in (0, 1):
            k.sheet((lambda a, b, u0=u0, u1=u1: cloth(u0 + (u1 - u0) * a, b)) if up else (lambda a, b, u0=u0, u1=u1: (lambda p: (p[0], p[1], p[2] - 0.02))(cloth(u0 + (u1 - u0) * (1 - a), b))), 1, 5, m, tint=0.55, crease=60, wind=lambda p: 0.10, solid=False)
        if i % 2 == 0:
            a, b = cloth(u0, 0), cloth(min(1, u0 + 2 / n), 0)
            mid = ((a[0] + b[0]) / 2, a[1] - 0.03, a[2] - 0.42)
            V = [a, b, (b[0], b[1] - 0.02, b[2] - 0.26), mid, (a[0], a[1] - 0.02, a[2] - 0.26)]
            for F in ((0, 4, 3, 2, 1), (0, 1, 2, 3, 4)):
                k.add(V, [F], m, 0.5, wind=lambda p, z=a[2]: 0.42 * min(1, max(0, (z - p[2]) / 0.42)), solid=False)
    # Goods: fruit in baskets, cloth in bolts, pots, a hanging row.
    for j, (x, y, c, d) in enumerate(((-1.6, -1.05, '#E0503A', '#9C2D2A'), (-0.95, -1.0, '#F0A838', '#C07424'), (-0.3, -1.05, '#8DB44A', '#55803A'))):
        k.lathe([(0.2, 0), (0.29, 0.16), (0.27, 0.17), (0.1, 0.09)], CANVAS, at=(x, y, 1.04), seg=10)
        m = Mat(c, d, drift=0.6)
        for i in range(8):
            a = i * 2.4
            q = 0.16 * math.sqrt(i / 8)
            k.ball((x + math.cos(a) * q, y + math.sin(a) * q, 1.2 + 0.05 * (i < 3)), 0.085, m, sub=1)
    for i, m in enumerate((CLOTH, BLUE, CREAM, PAINT)):
        k.lathe([(0.1, -0.33), (0.115, 0), (0.1, 0.33)], Mat('#%02x%02x%02x' % tuple(int(255 * min(1, max(0, c)) ** 0.45) for c in m.tone)), at=(0.75 + 0.2 * (i % 2) + 0.1 * (i // 2), -1.0, 1.15 + 0.19 * (i // 2)), r=rot(x=90), seg=9)
    for i, (x, h) in enumerate(((1.5, 0.34), (1.82, 0.46), (2.1, 0.28))):
        k.lathe([(0.08, 0), (0.15, h * 0.35), (0.13, h * 0.7), (0.07, h * 0.85), (0.1, h)], (TEAL, CLAY, CREAM)[i], at=(x, -1.02 + 0.12 * (i % 2), 1.04), seg=9)
    for i in range(7):
        x = -2.0 + i * 0.62
        k.tube([(x, -1.42, 2.36), (x, -1.42, 2.12 - 0.08 * (i % 3))], 0.012, DARK, seg=3)
        k.ball((x, -1.42, 2.0 - 0.08 * (i % 3)), 0.11, (Mat('#D8A24A', '#9C6A2C'), LEAF, Mat('#C4473A', '#8A2C2C'))[i % 3], sub=1, squash=(0.8, 0.8, 1.35))
    # Behind: shelves of crates, sacks, a rolled rug.
    crate(k, -1.35, 1.15, 0, 0.8, 8)
    crate(k, -0.5, 1.25, 0, 0.66, -6)
    crate(k, -1.15, 1.2, 0.8, 0.58, 22)
    for i, (x, y) in enumerate(((0.45, 1.25), (0.95, 1.05), (0.75, 1.5))):
        k.ball((x, y, 0.34), 0.4, CANVAS, sub=2, squash=(0.85, 0.8, 1.0), lump=0.12)
        k.lathe([(0.1, 0), (0.17, 0.1)], CANVAS, at=(x, y, 0.68), seg=7)
    barrel(k, 1.7, 1.2, 0, 0.36)
    k.lathe([(0.17, -0.95), (0.18, 0), (0.17, 0.95)], CLOTH, at=(-2.72, 0.2, 0.18), r=rot(x=90), seg=9)
    crate(k, -2.95, -1.3, 0, 0.62, 14)
    crate(k, 2.95, -0.7, 0, 0.7, -12)
    k.lathe([(0.26, 0), (0.33, 0.22), (0.31, 0.23), (0.12, 0.12)], CANVAS, at=(2.95, -0.7, 0.72), seg=10)
    for i in range(7):
        a = i * 2.4
        k.ball((2.95 + math.cos(a) * 0.15, -0.7 + math.sin(a) * 0.15, 0.93), 0.1, Mat('#E08A3A', '#A8552A', drift=0.5), sub=1, squash=(1, 1, 0.85))
    lantern(k, -1.22, -1.5, 2.02, 1.25)
    lantern(k, 1.22, -1.5, 2.02, 1.25)
    mark(k, (0, -1.36, 0.55), 0.27, w=0.05)


def cottage(k, cover=THATCH, plaster=PLASTER, thatch=True, hx=2.55, hy=2.0, wing=True, garden=True):
    """A small house under a deep roof: one room and a loft, flowers at the sill, smoke most of the day."""
    stones(k, [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)], 0.95, size=0.62, z=-0.4, closed=True)
    k.box((0, 0, 0.1), (2 * hx, 2 * hy, 0.7), STONE, bevel=0.03)
    z0, z1 = 0.5, 2.5
    frame_wall(k, (-hx, -hy), (hx, -hy), z0, z1, posts=3, brace=False, mat=plaster)
    frame_wall(k, (hx, -hy), (hx, hy), z0, z1, posts=1, mat=plaster)
    frame_wall(k, (hx, hy), (-hx, hy), z0, z1, posts=2, mat=plaster)
    frame_wall(k, (-hx, hy), (-hx, -hy), z0, z1, posts=1, mat=plaster)
    ridge = 5.35
    for s in (-1, 1):
        gable(k, s * hx, hy, z1 - 0.05, ridge - 0.35, plaster)
        k.beam((s * (hx + 0.08), -hy * 0.95, z1 + 0.04), (s * (hx + 0.08), hy * 0.95, z1 + 0.04), 0.2, TIMBER)
        k.beam((s * (hx + 0.08), 0, z1), (s * (hx + 0.08), 0, ridge - 0.5), 0.18, TIMBER)
    window(k, -hx, 0.1, 1.55, facing=-90, w=0.85, h=0.75)
    k.lathe([(0.3, -0.05), (0.3, 0.05)], PANE, at=(hx + 0.12, 0, 3.25), r=rot(y=90), seg=12)
    k.tube([(hx + 0.17, 0.33 * math.cos(a), 3.25 + 0.33 * math.sin(a)) for a in [i * math.pi / 6 for i in range(12)]], 0.06, DARK, seg=5, closed=True)
    roof(k, 2 * hx, hy, 2.86, ridge, cover, rows=6 if thatch else 8, tile=0.48, over=0.62, sag=0.18, lift=0.5, thatch=thatch, hollow=0.85 if thatch else 0.72)
    door(k, 0.95, -hy, 0.48, h=1.92)
    window(k, -1.05, -hy, 1.5, w=1.0, h=0.7)
    # A step and a hood over the door.
    k.box((0.95, -hy - 0.62, 0.1), (1.9, 0.75, 0.42), FLAG, bevel=0.06, wonk=0.03)
    k.box((0.95, -hy - 1.15, -0.06), (1.6, 0.55, 0.32), FLAG, bevel=0.06, wonk=0.03)
    chimney(k, -hx * 0.55, 0.85, 2.4, 6.2, 0.4)
    if garden:  # herbs in rows, a little fence, a hive
        for j in range(3):
            k.box((-1.35 - 0.0, -hy - 0.85 - j * 0.5, 0.02), (2.0, 0.34, 0.16), Mat('#6B4A33', '#47301F', drift=0.5), bevel=0.05)
            for i in range(6):
                x = -2.2 + i * 0.34
                if j == 1:
                    k.foliage((x, -hy - 1.35, 0.2), 0.14, LEAF, 0.13, squash=(1, 1, 1.2), thick=1.6, seed=j)
                    k.ball((x, -hy - 1.35, 0.38), 0.06, PETALS[i % 4], sub=1)
                else:
                    k.tube([(x, -hy - 0.85 - j * 0.5, 0.05), (x + 0.03, -hy - 0.86 - j * 0.5, 0.3 + 0.12 * rnd(i, j))], [0.11, 0.02], LEAF, seg=5)


def healer(k):
    """The healer's cottage: thatch, roses up the wall, a drying rack of herbs by the garden."""
    cottage(k)
    for i in range(11):  # roses round the door
        side = -1 if i < 6 else 1
        x, z = 0.95 + side * (0.86 + 0.12 * math.sin(i * 2.1)), 0.62 + 0.3 * (i % 6)
        k.foliage((x, -2.24, z), 0.2, LEAF, 0.15, thick=1.6, seed=i)
        if i % 2:
            k.ball((x + 0.05, -2.45, z + 0.05), 0.08, PETALS[1], sub=1)
    for s in (0, 1):
        k.tube([(1.95 + s * 1.0, -2.75, -0.2), (1.95 + s * 1.0, -2.75, 1.7)], 0.055, TIMBER, seg=6)
    k.beam((1.85, -2.75, 1.62), (3.05, -2.75, 1.62), 0.07, TIMBER)
    for i in range(5):
        k.ball((2.08 + i * 0.22, -2.75, 1.33 - 0.05 * (i % 2)), 0.11, (LEAF, PETALS[3], LEAF, PETALS[0], LEAF)[i], sub=1, squash=(0.8, 0.8, 1.9), lump=0.2)


def house(k):
    """A family's house, clay shingled, its washing out."""
    cottage(k, cover=TEAL, thatch=False, garden=False, plaster=Mat('#EBCFA2', '#C39E70', '#F0D9B0', drift=0.2, patch=(1.1, 0.7), skin='plaster'))
    woodpile(k, -1.35, -2.62, 6, 0.95)
    barrel(k, 2.2, -2.45, -0.05, 0.34)
    k.lathe([(0.3, 0), (0.3, 0.02)], WATER, at=(2.2, -2.45, 0.74), seg=10)


def woodpile(k, x, y, n, h, seed=0):
    r = 0.12
    rows = int(h / (r * 1.75))
    for j in range(rows):
        for i in range(n - (j % 2)):
            q = r * (0.85 + 0.3 * rnd(i, j, seed))
            k.lathe([(q, -0.42), (q, 0.42)], TIMBER if rnd(i, j, 2) < 0.6 else PLANK, at=(x + (i - n / 2 + 0.5 * (j % 2)) * r * 2.05, y + 0.05 * (rnd(i, j, 4) - 0.5), r + j * r * 1.75), r=rot(x=90, z=2), seg=7)


def watchtower(k):
    """The warden's lookout over the frontier: four hewn legs on stone feet, cross-braced, a planked floor under a steep
    shingled roof, a ladder up the side the fire sees (+Y here, -Z in the game) and a board out over the drop (-X).
    Every measure a body meets is `tower_solid`'s, and world/hubLayout.ts WATCHTOWER's: move none here alone."""
    # Its feet: a low course of river stone, and a boulder under each leg.
    stones(k, [(-1.42, -1.42), (1.42, -1.42), (1.42, 1.42), (-1.42, 1.42)], 0.95, size=0.56, z=-0.38, closed=True, d=0.46)
    k.box((0, 0, 0.22), (2.7, 2.7, 0.7), STONE, bevel=0.06)
    for i in range(5):
        for j in range(5):
            k.box((-1.05 + i * 0.525 + 0.05 * rnd(i, j), -1.05 + j * 0.525 + 0.05 * rnd(i, j, 1), 0.55), (0.5, 0.49, 0.16 + 0.03 * rnd(i, j, 2)), FLAG, bevel=0.05, wonk=0.03)
    p = 1.2
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.box((sx * 1.36, sy * 1.36, 0.42), (0.62, 0.62, 0.74), STONE, r=rot(z=20 * sx * sy), bevel=0.13, wonk=0.05)
            k.beam((sx * (p + 0.05), sy * (p + 0.05), 0.5), (sx * p, sy * p, 9.0), 0.3, TIMBER, bevel=0.05, wonk=0.02)
            k.box((sx * p, sy * p, 3.42), (0.38, 0.38, 0.12), IRON, bevel=0.02)  # iron straps where the braces meet
            k.box((sx * p, sy * p, 0.98), (0.4, 0.4, 0.12), IRON, bevel=0.02)
            k.beam((sx * p, sy * (p - 0.75), 5.3), (sx * p, sy * p, 5.95), 0.13, TIMBER)
    for z0, z1 in ((0.85, 3.3), (3.55, 5.9)):
        for s in (-1, 1):
            for a, b in ((-1, 1), (1, -1)):
                o = 0.05 * a
                k.beam((p * s + o, -p, z0 if a < 0 else z1), (p * s + o, p, z1 if a < 0 else z0), 0.15, DARK, bevel=0.025, wonk=0.012)
                k.beam((-p, p * s + o, z0 if a < 0 else z1), (p, p * s + o, z1 if a < 0 else z0), 0.15, DARK, bevel=0.025, wonk=0.012)
    for s in (-1, 1):
        k.beam((-1.42, p * s, 3.42), (1.42, p * s, 3.42), 0.2, TIMBER, bevel=0.03)
        k.beam((p * s, -1.42, 3.42), (p * s, 1.42, 3.42), 0.2, TIMBER, bevel=0.03)
        k.beam((-1.75, p * s, 5.9), (1.75, p * s, 5.9), 0.22, TIMBER, bevel=0.03)
    for i in range(5):
        k.beam((-1.2 + 0.6 * i, -1.7, 5.98), (-1.2 + 0.6 * i, 1.7, 5.98), 0.14, DARK, bevel=0.02)
    # The floor: planks, their ends no two alike, its walked face at 6.2.
    for i in range(12):
        x = -1.65 + 0.1375 + i * 0.275
        e = 1.65 + 0.07 * rnd(i, 3)
        k.box((x, 0.03 * (rnd(i, 4) - 0.5), 6.15), (2 * e, 0.262, 0.1), PLANK, r=rot(z=90), bevel=0.014, wonk=0.004)
    e = 1.55
    rail = lambda a, b, z: k.beam((*a, z), (*b, z), 0.1, TIMBER, bevel=0.025, wonk=0.012)
    for z in (6.65, 7.05):
        rail((-e, -e), (e, -e), z)
        rail((e, -e), (e, e), z)
        for s in (-1, 1):  # open where the ladder comes up, and where the board goes out
            rail((0.6 * s, e), (1.6 * s, e), z)
            rail((-e, 0.6 * s), (-e, 1.6 * s), z)
    for s in (-1, 1):
        k.box((0.62 * s, e, 6.66), (0.13, 0.13, 0.98), TIMBER, bevel=0.025)
        k.box((-e, 0.62 * s, 6.66), (0.13, 0.13, 0.98), TIMBER, bevel=0.025)
        for t in (-0.5, 0.5):
            k.box((e, t, 6.62), (0.08, 0.08, 0.85), TIMBER, bevel=0.015)
            k.box((t, -e, 6.62), (0.08, 0.08, 0.85), TIMBER, bevel=0.015)
    # The board, held from under by two struts, its end bound in ember cloth.
    for i in range(4):
        k.box((-2.62 - 0.03 * rnd(i, 7), -0.345 + i * 0.23, 6.13), (2.55 + 0.05 * rnd(i, 8), 0.215, 0.115), PLANK, bevel=0.016, wonk=0.006)
    k.box((-3.72, 0, 6.135), (0.2, 0.97, 0.15), CLOTH, bevel=0.02, wind=0)
    for x in (-2.0, -3.05):
        k.box((x, 0, 6.03), (0.12, 0.95, 0.1), DARK, bevel=0.015)
    for s in (-1, 1):
        k.beam((-p, 0.36 * s, 4.9), (-3.1, 0.36 * s, 6.02), 0.13, TIMBER, bevel=0.02)
    # The roof: four sides of thick shingle that flare at the eave, on a plate and brackets.
    for s in (-1, 1):
        k.beam((-1.65, p * s, 8.88), (1.65, p * s, 8.88), 0.2, TIMBER, bevel=0.03)
        k.beam((p * s, -1.65, 8.88), (p * s, 1.65, 8.88), 0.2, TIMBER, bevel=0.03)
        for t in (-1, 1):
            k.beam((p * s, p * t, 8.2), (p * s, p * t - 0.55 * t, 8.8), 0.11, TIMBER)
            k.beam((p * s, p * t, 8.2), (p * s - 0.55 * s, p * t, 8.8), 0.11, TIMBER)
    H, W, apex = 2.35, 2.2, 11.1
    prof = lambda v: (W * v, apex - H * (0.72 * v ** 0.8 + 0.28 * v) + 0.2 * max(0, v - 0.7) ** 1.5)
    rows = 11
    for side in range(4):
        with k.frame((0, 0, 0), rot(z=90 * side)):
            for r in range(rows):
                v0, v1 = max(0.02, r / rows), (r + 1.4) / rows
                h0, z0 = prof(v0)
                h1, z1 = prof(min(1.03, v1))
                m = max(1, round(2 * h1 / 0.34))
                x = -1.0
                for j in range(m + 1):
                    w = 2 / (m + 0.5) * (0.8 + 0.4 * rnd(side, r, j, 3))
                    a, b = x, min(1.0, x + w * 0.96)
                    if j == 0 and r % 2:
                        b = a + w * 0.5
                    x = b + w * 0.04
                    if b - a < 0.02:
                        continue
                    up = 0.05 + 0.05 * rnd(side, r, j, 4)
                    dz = (rnd(side, r, j, 5) - 0.5) * 0.06
                    V = [(a * h0, -h0, z0), (b * h0, -h0, z0), (b * h1, -h1, z1 + up + dz), (a * h1, -h1, z1 + up + dz), (b * h1, -h1 + 0.02, z1 - 0.03), (a * h1, -h1 + 0.02, z1 - 0.03)]
                    k.add(V, [(0, 3, 2, 1), (3, 5, 4, 2)], SHINGLE, crease=20, grain=np.subtract(V[3], V[0]))
                    if x > 0.98:
                        break
        h, z = prof(1.0)
        a = math.radians(45 + 90 * side)
        k.tube([(math.cos(a) * q * 1.414, math.sin(a) * q * 1.414, zz + 0.07) for q, zz in (prof(v) for v in (0.02, 0.25, 0.5, 0.75, 1.02))], [0.07, 0.08, 0.085, 0.09, 0.07], DARK, seg=6)
    k.add([(-W, -W, 8.93), (W, -W, 8.93), (W, W, 8.93), (-W, W, 8.93), (0, 0, 10.7)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (0, 3, 2, 1)], DARK)
    k.ball((0, 0, 11.12), 0.14, IRON, sub=1)
    k.tube([(0, 0, 11.1), (0.01, 0, 12.0), (0, 0, 12.75)], [0.045, 0.035, 0.022], TIMBER, seg=6)
    for s in (0, 1):  # the pennon
        k.sheet(lambda u, v, s=s: (lambda q: (0.03 + 1.25 * q, 0.012 * s, 12.68 - 0.1 * q - 0.55 * (1 - 0.25 * q) * v - (0.16 * (0.5 - abs(v - 0.5)) if q > 0.99 else 0)))(1 - u if s else u), 7, 3, CLOTH, tint=0.6, crease=80, wind=lambda q: 0.75 * min(1, max(0, (q[0] - 0.03) / 1.25)), solid=False)
    # Its lamp under the roof, one more at the ladder's foot, and a long banner toward the fire.
    k.tube([(0, 0, 9.0), (0, 0, 8.86)], 0.02, IRON, seg=4)
    lantern(k, 0, 0, 8.2, 1.35)
    k.tube([(1.3, 1.3, 5.7), (1.62, 1.62, 5.85), (1.66, 1.66, 5.6)], 0.025, IRON, seg=5)
    lantern(k, 1.66, 1.66, 4.95, 1.3)
    k.tube([(p, p + 0.15, 2.6), (p + 0.05, p + 0.42, 2.72), (p + 0.05, p + 0.5, 2.6)], 0.022, IRON, seg=5)
    lantern(k, p + 0.05, p + 0.5, 1.98, 1.15)
    banner(k, 1.62, -0.35, 5.75, 0.75, 2.3, facing=90)
    # The ladder: round rungs between split rails that stand over the floor to hold on to.
    for i in range(17):
        k.tube([(-0.57, 1.74, 0.35 + 0.36 * i), (0.57, 1.74 + 0.01 * (i % 2), 0.35 + 0.36 * i + 0.012 * (rnd(i, 1) - 0.5))], 0.036, PLANK, seg=6)
    for x in (-0.56, 0.56):
        k.beam((x, 1.74, -0.1), (x * 1.01, 1.74, 7.3), 0.09, TIMBER, h=0.11, bevel=0.02, wonk=0.006)
        k.box((x, 1.62, 6.1), (0.07, 0.3, 0.07), IRON, bevel=0.01)
    # Hay under the board, bedded into the slope that falls away past the terrace.
    for i in range(46):
        a, q = i * 2.4, math.sqrt((i + 0.5) / 46)
        x, y = -3.0 + math.cos(a) * q * 1.12, 0.08 + math.sin(a) * q * 1.02
        k.ball((x, y, 0.42 - 0.75 * q * q + 0.3 * rnd(i, 2)), 0.36 + 0.12 * rnd(i, 3), THATCH, sub=1, squash=(1.2, 1.1, 0.7), lump=0.35)
    for i in range(22):  # loose stalks
        a = rnd(i, 21) * 6.28
        x, y = -3.0 + math.cos(a) * (0.6 + 0.8 * rnd(i, 22)), 0.05 + math.sin(a) * (0.6 + 0.7 * rnd(i, 23))
        k.tube([(x, y, 0.3), (x + 0.35 * math.cos(a), y + 0.35 * math.sin(a), 0.36 + 0.4 * rnd(i, 24))], [0.018, 0.006], THATCH, seg=3)


def tower_solid():
    """What a body meets on the lookout, as (positions, triangles): plain boxes, the shape its climb, its leap and its
    landing were made on (src/travel/ladder.test.js walks it)."""
    k = Kit(1)
    box = lambda at, size, r=None: k.box(at, size, TIMBER, r=r, bevel=0)
    box((0, 0, 0.3), (3.0, 3.0, 0.6))
    p, e = 1.2, 1.55
    for sx in (-1, 1):
        for sy in (-1, 1):
            box((p * sx, p * sy, 4.8), (0.28, 0.28, 8.4))
    for z0, z1 in ((0.7, 3.4), (3.4, 6.0)):
        for s in (-1, 1):
            for a, b in (((p * s, -p, z0), (p * s, p, z1)), ((p * s, p, z0), (p * s, -p, z1)), ((-p, p * s, z0), (p, p * s, z1)), ((p, p * s, z0), (-p, p * s, z1))):
                k.beam(a, b, 0.14, TIMBER, bevel=0)
    for s in (-1, 1):
        box((0, p * s, 3.4), (2.6, 0.18, 0.18))
        box((p * s, 0, 3.4), (0.18, 2.6, 0.18))
        box((0, p * s, 8.86), (2.7, 0.18, 0.2))
        box((p * s, 0, 8.86), (0.18, 2.7, 0.2))
    box((0, 0, 6.1), (3.3, 3.3, 0.2))
    for z in (6.65, 7.05):
        box((0, -e, z), (3.2, 0.1, 0.1))
        box((e, 0, z), (0.1, 3.2, 0.1))
        for s in (-1, 1):
            box((1.1 * s, e, z), (0.96, 0.1, 0.1))
            box((-e, 1.1 * s, z), (0.1, 0.96, 0.1))
    for s in (-1, 1):
        box((0.62 * s, e, 6.65), (0.12, 0.12, 0.95))
        box((-e, 0.62 * s, 6.65), (0.12, 0.12, 0.95))
        k.beam((-p, 0.36 * s, 4.9), (-3.1, 0.36 * s, 6.04), 0.12, TIMBER, bevel=0)
    box((-2.6, 0, 6.13), (2.3, 0.9, 0.12))
    box((-3.85, 0, 6.13), (0.24, 0.92, 0.13))
    c = 2.9 / math.sqrt(2)
    k.add([(-c, -c, 8.95), (c, -c, 8.95), (c, c, 8.95), (-c, c, 8.95), (0, 0, 10.55)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (0, 3, 2, 1)], TIMBER)
    for i in range(17):
        box((0, 1.74, 0.35 + 0.36 * i), (1.1, 0.07, 0.07))
    for x in (-0.56, 0.56):
        box((x, 1.74, 3.65), (0.09, 0.09, 7.3))
    for at, size, turn in (((-3.0, 0.1, 0.1), (2.2, 2.0, 1.1), 0.1), ((-3.1, 0.0, 0.8), (1.5, 1.4, 0.4), -0.25), ((-2.3, -1.2, 0.17), (0.9, 0.7, 0.54), 0.5)):
        box(at, size, rot(z=math.degrees(turn)))
    V, T, o = [], [], 0
    for q in k.parts:
        V.append(q.V)
        T += [(f[0] + o, f[i] + o, f[i + 1] + o) for f in q.F for i in range(1, len(f) - 1)]
        o += len(q.V)
    return np.concatenate(V), np.array(T)


def banner(k, x, y, z, w, h, facing=0, mats=(CLOTH, CREAM)):
    """A long cloth from a bar, swallow-tailed, the ember mark on it."""
    with k.frame((x, y, 0), rot(z=facing)):
        k.beam((-w / 2 - 0.1, 0, z), (w / 2 + 0.1, 0, z), 0.07, DARK)
        wind = lambda p, z=z, h=h: 0.42 * min(1, max(0, (z - p[2]) / h)) ** 0.7
        for back in (0, 1):
            k.sheet(lambda u, v: ((0.5 - u if back else u - 0.5) * w, -0.06 + 0.012 * back, z - h * (1 - v) - (0 if abs(u - 0.5) > 0.4 else -0.32 * (1 - v) * (1 - abs(u - 0.5) * 2))), 4, 7, mats[0], tint=0.6, crease=80, wind=wind, solid=False)
        for s in (-1, 1):
            k.box((s * (w / 2 - 0.05), -0.075, z - h * 0.48), (0.05, 0.01, h * 0.9), mats[1], bevel=0, tint=0.8, wind=wind, solid=False, cuts=2)
        n = 20
        k.tube([(math.cos(a) * r, -0.085, z - h * 0.42 + math.sin(a) * r) for a, r in [(2 * 2 * math.pi * i / n, w * 0.3 * (0.12 + 0.88 * i / n)) for i in range(n + 1)]], 0.028, mats[1], seg=3, wind=wind, solid=False)


# The fire and the square -------------------------------------------------------------------------------------------------
def hearth(k):
    """The fire at the heart of it: older than the village. A Kindler ring of pale stone, its horns bent over the flame,
    and the Hearth-keepers' own stones and seats laid round it."""
    pale = Mat('#DDD7C9', '#9F988B', '#E2D3B4', drift=0.35, patch=(0.7, 0.7), stone=0.7, skin='rock')
    n = 13
    for i in range(n):
        a = 2 * math.pi * (i + 0.5) / n
        with k.frame((math.cos(a) * 1.36, math.sin(a) * 1.36, 0), rot(z=math.degrees(a))):
            k.box((0, 0, 0.24), (0.6, 2 * math.pi * 1.36 / n * 0.97, 0.66), pale, bevel=0.07, wonk=0.025, taper=(0.86, 0.96))
            if i % 2 == 0:
                mark(k, (0.31, 0, 0.27), 0.13, facing=(1, 0, 0.1), w=0.024)
    k.lathe([(1.12, 0.1), (0.9, 0.34), (0.3, 0.42), (0.02, 0.42)], SOOT, seg=14)
    for i in range(26):
        a = i * 2.4
        r = 0.86 * math.sqrt(i / 26)
        k.ball((math.cos(a) * r, math.sin(a) * r, 0.42), 0.12 + 0.05 * rnd(i, 1), BRANDS if i % 4 else SOOT, sub=1, lump=0.3)
    for i in range(6):  # logs leaned together
        a = i * math.pi / 3 + 0.3
        k.tube([(math.cos(a) * 0.92, math.sin(a) * 0.92, 0.36), (math.cos(a + 0.2) * 0.1, math.sin(a + 0.2) * 0.1, 1.12)], [0.125, 0.09], SOOT if i % 2 else DARK, seg=7)

    def horns():
        for i in range(3):
            a = math.pi / 2 + i * 2 * math.pi / 3
            c, s = math.cos(a), math.sin(a)
            blade = [(1.0, 0.0), (0.72, 0.34), (0.42, 0.72), (0.0, 1.0), (-0.42, 0.72), (-0.72, 0.34), (-1.0, 0.0), (-0.72, -0.34), (-0.42, -0.72), (0.0, -1.0), (0.42, -0.72), (0.72, -0.34)]
            path = [(c * r, s * r, z) for r, z in ((1.62, -0.4), (1.78, 0.5), (1.92, 1.3), (1.82, 2.1), (1.45, 2.9), (0.98, 3.55), (0.62, 3.95))]
            k.tube(path, [(0.30, 0.42), (0.28, 0.40), (0.25, 0.35), (0.22, 0.29), (0.17, 0.22), (0.11, 0.14), (0.05, 0.06)], pale, profile=blade)
    k.sculpt(horns, 0.06, 1500, pale, wear=0.025, wear_size=0.5, soften=1)
    # A player wakes four metres from it: low enough to see the lodge over.
    for p in k.parts:
        p.V = p.V * 0.8


def plaza(k):
    """The square's paving: rings of worn flagstone about the fire (at the origin), mossed joints, a kerb where it meets
    the grass. The square is 15 m across; its middle lies 4.4 m before the fire (-Y here is south)."""
    cx, cy, half = 0.0, -4.4, 7.55

    def inside(x, y, m=0.0):
        dx, dy = abs(x - cx), abs(y - cy)
        return max(dx, dy) < half - m and dx + dy < 2 * half - 1.6 - m
    k.lathe([(1.0, 0.012), (0.1, 0.012)], BED, seg=8, caps=False)
    s = half
    c = 1.6
    pts = [(-s + c, -s), (s - c, -s), (s, -s + c), (s, s - c), (s - c, s), (-s + c, s), (-s, s - c), (-s, -s + c)]
    g = 22

    def bed(u, v):
        x, y = (2 * u - 1) * s, (2 * v - 1) * s
        over = abs(x) + abs(y) - (2 * s - c)
        if over > 0:
            x -= math.copysign(over / 2, x); y -= math.copysign(over / 2, y)
        return (cx + x, cy + y, 0.03)
    k.sheet(bed, g, g, BED, crease=60)
    r = 1.75
    ring = 0
    while r < 14.5:
        w = 0.62 + 0.34 * rnd(ring, 3) + min(0.3, ring * 0.05)
        m = max(9, int(2 * math.pi * (r + w / 2) / (0.95 + 0.25 * rnd(ring, 4) + min(0.35, ring * 0.05))))
        off = rnd(ring, 5)
        cuts = [0.0]
        for j in range(m):
            cuts.append(cuts[-1] + 0.72 + 0.6 * rnd(ring, j, 6))
        tot = cuts[-1]
        for j in range(m):
            a0, a1 = [2 * math.pi * (off + q / tot) for q in (cuts[j], cuts[j + 1])]
            gap = 0.035
            r0, r1 = r + gap, r + w - gap
            da = gap / (r + w / 2)
            P = []
            for a, q in ((a0 + da, r0), (a1 - da, r0), (a1 - da, r1), ((a0 + a1) / 2, r1 + 0.02), (a0 + da, r1)):
                jx, jy = (rnd(ring, j, a, 7) - 0.5) * 0.07, (rnd(ring, j, a, 8) - 0.5) * 0.07
                P.append((math.cos(a) * q + jx, math.sin(a) * q + jy))
            mx, my = sum(p[0] for p in P) / 5, sum(p[1] for p in P) / 5
            if not inside(mx, my, 0.35):
                continue
            P = [p if inside(*p, 0.05) else (mx + (p[0] - mx) * 0.62, my + (p[1] - my) * 0.62) for p in P]
            z = 0.075 + 0.03 * rnd(ring, j, 9)
            tilt = ((rnd(ring, j, 10) - 0.5) * 0.03, (rnd(ring, j, 11) - 0.5) * 0.03)
            top = [(mx + (x - mx) * 0.88, my + (y - my) * 0.88, z + (x - mx) * tilt[0] + (y - my) * tilt[1]) for x, y in P]
            V = [(x, y, 0.015) for x, y in P] + top
            n = len(P)
            F = [tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
            k.add(V, F, FLAG, crease=62)
        r += w
        ring += 1
    P = [(cx + x, cy + y) for x, y in pts]
    for i, (a, b) in enumerate(zip(P, P[1:] + P[:1])):
        A, B = Vector((*a, 0)), Vector((*b, 0))
        L = (B - A).length
        t = (B - A) / L
        x = 0.0
        j = 0
        while x < L - 0.1:
            w = 0.7 + 0.55 * rnd(i, j, 2)
            w = min(w, L - x) if L - x - w > 0.35 else L - x
            c = A + t * (x + w / 2)
            k.box((c.x, c.y, -0.22), (w * 0.97, 0.6 + 0.16 * rnd(i, j, 3), 0.78 + 0.1 * rnd(i, j, 5)), STONE, r=rot(z=math.degrees(math.atan2(t.y, t.x)) + (rnd(i, j, 4) - 0.5) * 5), bevel=0.1, wonk=0.04)
            x += w
            j += 1


def terrace(k):
    """The stone ledge a building stands on, dressed: flags in the open part, a kerb of river stone, grass in the joints."""
    s, c = 3.62, 0.7

    def bed(u, v):
        x, y = (2 * u - 1) * s, (2 * v - 1) * s
        over = abs(x) + abs(y) - (2 * s - c)
        if over > 0:
            x -= math.copysign(over / 2, x); y -= math.copysign(over / 2, y)
        return (x, y, 0.03)
    k.sheet(bed, 9, 9, BED, crease=60)
    n = 8
    for i in range(n):
        for j in range(n):
            x0, y0 = -s + 2 * s * i / n, -s + 2 * s * j / n
            w = 2 * s / n
            g = 0.05
            P = []
            for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                jx = (rnd(i + a, j + b, 1) - 0.5) * 0.36
                jy = (rnd(i + a, j + b, 2) - 0.5) * 0.36
                P.append((x0 + a * w + jx + (g if a == 0 else -g), y0 + b * w + jy + (g if b == 0 else -g)))
            mx, my = sum(p[0] for p in P) / 4, sum(p[1] for p in P) / 4
            if max(abs(mx), abs(my)) > s - 0.3 or rnd(i, j, 5) < 0.12:
                continue
            z = 0.065 + 0.03 * rnd(i, j, 9)
            V = [(max(-s, min(s, x)), max(-s, min(s, y)), 0.015) for x, y in P] + [(mx + (x - mx) * 0.86, my + (y - my) * 0.86, z) for x, y in P]
            k.add(V, [(4, 5, 6, 7)] + [(q, (q + 1) % 4, 4 + (q + 1) % 4, 4 + q) for q in range(4)], FLAG, crease=62)
    pts = [(-s + c, -s), (s - c, -s), (s, -s + c), (s, s - c), (s - c, s), (-s + c, s), (-s, s - c), (-s, -s + c)]
    for i, (a, b) in enumerate(zip(pts, pts[1:] + pts[:1])):
        A, B = Vector((*a, 0)), Vector((*b, 0))
        L = (B - A).length
        t = (B - A) / L
        x, j = 0.0, 0
        while x < L - 0.05:
            w = 0.55 + 0.5 * rnd(i, j, 2)
            w = L - x if L - x - w < 0.3 else w
            c_ = A + t * (x + w / 2)
            k.box((c_.x, c_.y, -0.24), (w * 0.97, 0.5 + 0.16 * rnd(i, j, 3), 0.74 + 0.12 * rnd(i, j, 5)), STONE, r=rot(z=math.degrees(math.atan2(t.y, t.x)) + (rnd(i, j, 4) - 0.5) * 7), bevel=0.1, wonk=0.04)
            x += w
            j += 1


# The small things ---------------------------------------------------------------------------------------------------------
def p_lamp(k):
    k.box((0, 0, 0.05), (0.62, 0.62, 0.5), STONE, bevel=0.1, wonk=0.04)
    k.tube([(0, 0, 0.2), (0.03, 0, 1.4), (-0.02, 0, 2.5), (0.04, 0, 3.05)], [0.12, 0.095, 0.085, 0.06], TIMBER, seg=7)
    k.tube([(0, 0, 2.7), (0.35, 0, 3.05), (0.72, 0, 3.05), (0.8, 0, 2.95)], [0.06, 0.055, 0.045, 0.03], TIMBER, seg=6)
    k.beam((0.02, 0, 2.3), (0.4, 0, 2.95), 0.06, TIMBER)
    k.tube([(0.78, 0, 2.95), (0.78, 0, 2.82)], 0.015, IRON, seg=4)
    lantern(k, 0.78, 0, 2.2, 1.35)
    k.ball((0.04, 0, 3.12), 0.1, TIMBER, sub=1)


def p_fence(k):
    for x in (-0.95, 0.95):
        k.tube([(x, 0, -0.4), (x + 0.02, 0, 0.5), (x, 0.01, 1.0)], [0.085, 0.08, 0.065], TIMBER, seg=6)
    for z in (0.42, 0.78):
        k.tube([(-1.08, -0.05, z + 0.03), (0, -0.07, z - 0.03), (1.08, -0.05, z + 0.02)], 0.05, TIMBER, seg=6)


def p_barrel(k):
    barrel(k, 0, 0, 0, 0.38)


def p_crate(k):
    crate(k, 0, 0, 0, 0.74, 0)


def p_woodpile(k):
    woodpile(k, 0, 0, 8, 1.05)
    for s in (-1, 1):
        k.tube([(s * 1.05, 0, -0.2), (s * 1.08, 0, 1.25)], 0.05, DARK, seg=5)


def p_bench(k):
    k.tube([(-0.95, 0, 0.32), (0, 0.02, 0.34), (0.95, 0, 0.32)], [(0.2, 0.27), (0.2, 0.28), (0.2, 0.26)], TIMBER, seg=9)
    k.box((0, 0, 0.5), (1.8, 0.44, 0.06), PLANK, bevel=0.02, wonk=0.015)
    for s in (-1, 1):
        k.box((s * 0.62, 0, 0.08), (0.24, 0.5, 0.3), STONE, bevel=0.06, wonk=0.03)


def p_banner(k):
    k.box((0, 0, 0.05), (0.66, 0.66, 0.5), STONE, bevel=0.1, wonk=0.04)
    k.tube([(0, 0, 0.2), (0.02, 0, 2.4), (0, 0, 5.2)], [0.1, 0.08, 0.06], TIMBER, seg=7)
    k.lathe([(0.08, 5.15), (0.14, 5.25), (0.03, 5.6)], GOLD, seg=7)
    banner(k, 0, -0.12, 4.95, 0.95, 3.1)


def p_gate(k):
    """The village gate: two stout posts, a lintel that sags and lifts, and the mark over the road home."""
    for s in (-1, 1):
        stones(k, [(s * 2.1 - 0.4, -0.35), (s * 2.1 + 0.4, -0.35), (s * 2.1 + 0.4, 0.35), (s * 2.1 - 0.4, 0.35)], 1.0, size=0.5, z=-0.35, closed=True, d=0.35)
        k.box((s * 2.1, 0, 0.1), (0.8, 0.7, 0.9), STONE, bevel=0.05)
        k.tube([(s * 2.1, 0, 0.4), (s * 2.08, 0, 1.8), (s * 2.12, 0, 3.5)], [0.27, 0.22, 0.24], TIMBER, seg=8)
        k.beam((s * 2.1, 0, 2.5), (s * 1.2, 0, 3.4), 0.16, TIMBER)
    path = [(-3.5, 0, 4.15), (-2.7, 0, 3.72), (-1.4, 0, 3.52), (0, 0, 3.46), (1.4, 0, 3.52), (2.7, 0, 3.72), (3.5, 0, 4.15)]
    k.tube(path, [(0.12, 0.1), (0.2, 0.17), (0.21, 0.19), (0.22, 0.2), (0.21, 0.19), (0.2, 0.17), (0.12, 0.1)], DARK, seg=8)
    k.tube([(p[0] * 0.8, 0, p[2] - 0.62) for p in path], 0.11, TIMBER, seg=7)
    k.lathe([(0.5, -0.07), (0.5, 0.07)], PLANK, at=(0, 0, 3.18), r=rot(x=90), seg=16)
    mark(k, (0, -0.1, 3.18), 0.36, w=0.05)
    mark(k, (0, 0.1, 3.18), 0.36, facing=(0, 1, 0), w=0.05)
    for s in (-1, 1):
        k.tube([(s * 1.55, 0, 3.0), (s * 1.55, 0, 2.72)], 0.018, IRON, seg=4)
        lantern(k, s * 1.55, 0, 2.05, 1.3)
    pennants(k, (-2.0, -0.05, 2.75), (-0.5, -0.05, 3.0), 4, 0.24, 0.12)
    pennants(k, (0.5, -0.05, 3.0), (2.0, -0.05, 2.75), 4, 0.24, 0.12)


def p_well(k):
    stones(k, [(math.cos(a) * 0.85, math.sin(a) * 0.85) for a in [i * math.pi / 4 for i in range(8)]], 0.85, size=0.5, z=-0.1, closed=True, d=0.32)
    k.lathe([(0.75, 0.45), (0.02, 0.45)], WATER, seg=12, caps=False)
    for s in (-1, 1):
        k.tube([(s * 0.95, 0, -0.1), (s * 0.93, 0, 2.2)], 0.1, TIMBER, seg=7)
    k.tube([(-1.1, 0, 1.55), (1.25, 0, 1.55)], 0.07, DARK, seg=7)
    k.lathe([(0.15, -0.3), (0.15, 0.3)], CANVAS, at=(0, 0, 1.55), r=rot(y=90), seg=8)
    k.tube([(0.05, -0.12, 1.5), (0.05, -0.12, 0.95)], 0.018, CANVAS, seg=4)
    k.lathe([(0.12, 0), (0.17, 0.26), (0.13, 0.25), (0.1, 0.05)], PLANK, at=(0.05, -0.12, 0.7), seg=9)
    roof(k, 1.9, 0.62, 2.15, 2.95, CLAY, rows=4, tile=0.32, over=0.25, sag=0.05, lift=0.22, thick=0.06)


def p_cart(k):
    k.box((0, 0, 0.78), (2.2, 1.15, 0.1), PLANK, bevel=0.02)
    for s in (-1, 1):
        k.box((0, s * 0.56, 1.02), (2.25, 0.08, 0.42), PLANK, bevel=0.02)
        with k.frame((0.15, s * 0.76, 0.55)):
            k.tube([(0.55 * math.cos(a), 0, 0.55 * math.sin(a)) for a in [i * math.pi / 8 for i in range(16)]], 0.065, DARK, seg=5, closed=True)
            for i in range(4):
                a = i * math.pi / 4
                k.beam((-0.52 * math.cos(a), 0, -0.52 * math.sin(a)), (0.52 * math.cos(a), 0, 0.52 * math.sin(a)), 0.06, TIMBER)
            k.lathe([(0.11, -0.09), (0.11, 0.09)], IRON, r=rot(x=90), seg=8)
        k.tube([(-1.0, s * 0.42, 0.75), (-2.5, s * 0.36, 0.35)], 0.055, TIMBER, seg=6)
    k.box((-1.08, 0, 1.0), (0.08, 1.1, 0.36), PLANK, bevel=0.02)
    for i in range(16):
        k.ball((-0.75 + 1.7 * rnd(i, 1), -0.38 + 0.76 * rnd(i, 2), 1.02 + 0.24 * rnd(i, 3)), 0.22, THATCH, sub=1, squash=(1.3, 1.1, 0.8), lump=0.35)


def p_flowers(k):
    for i in range(9):
        a = i * 2.4
        k.box((math.cos(i * 0.698) * 0.78, math.sin(i * 0.698) * 0.52, 0.06), (0.34, 0.24, 0.26), STONE, r=rot(z=math.degrees(i * 0.698)), bevel=0.07, wonk=0.03)
    flowers(k, 0, 0, 0.16, 0.52, 0.3, 16, tall=0.16, seed=2)
    flowers(k, 0, 0.12, 0.2, 0.4, 0.2, 8, tall=0.24, seed=7)


def p_step(k):
    k.lathe([(0.52, -0.3), (0.47, 0.0), (0.44, 0.03), (0.34, 0.05)], FLAG, seg=8, squash=(1.2, 0.85), wonk=0.1)


def p_step2(k):
    k.count = 40
    k.lathe([(0.46, -0.3), (0.41, 0.0), (0.38, 0.028), (0.29, 0.046)], FLAG, seg=7, squash=(1.0, 0.95), wonk=0.13)


def p_sign(k):
    k.tube([(0, 0, -0.4), (0.03, 0, 1.2), (0, 0, 2.3)], [0.1, 0.085, 0.07], TIMBER, seg=7)
    for i, (z, a, s) in enumerate(((1.95, 12, 1), (1.6, -24, -1), (1.25, 40, 1))):
        with k.frame((0, 0, z), rot(z=a)):
            k.add([(s * -0.15, -0.09, -0.13), (s * 0.72, -0.09, -0.12), (s * 0.92, -0.09, 0.01), (s * 0.72, -0.09, 0.14), (s * -0.15, -0.09, 0.13),
                   (s * -0.15, -0.14, -0.13), (s * 0.72, -0.14, -0.12), (s * 0.92, -0.14, 0.01), (s * 0.72, -0.14, 0.14), (s * -0.15, -0.14, 0.13)],
                  [f if s > 0 else f[::-1] for f in ((4, 3, 2, 1, 0), (5, 6, 7, 8, 9), (0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 9, 8), (4, 0, 5, 9))], PLANK if i % 2 else PAINT)


def p_bunting(k):
    pennants(k, (-3.5, 0, 0), (3.5, 0, 0), 15, 0.34, 0.75)


def p_washing(k):
    for s in (-1, 1):
        k.tube([(s * 1.8, 0, -0.3), (s * 1.82, 0, 1.95)], 0.055, TIMBER, seg=6)
    k.tube([(-1.8, 0, 1.85), (0, 0, 1.72), (1.8, 0, 1.85)], 0.014, CANVAS, seg=3)
    for i, (x, w, h, m) in enumerate(((-1.25, 0.6, 0.75, CREAM), (-0.45, 0.7, 0.95, BLUE), (0.4, 0.55, 0.6, CREAM), (1.15, 0.6, 0.85, CLOTH))):
        for back in (0, 1):
            k.sheet(lambda u, v: (x + (0.5 - u if back else u - 0.5) * w, 0.012 * back, 1.77 - h * (1 - v)), 3, 4, m, tint=0.6, crease=80, wind=lambda p, h=h: 0.4 * min(1, max(0, (1.77 - p[2]) / h)), solid=False)


def chest(k):
    """A traveller's chest: oak staves bound in iron, a domed lid, a brass lock that catches the light."""
    w, d, h = 1.08, 0.7, 0.46
    k.box((0, 0, 0.06), (w - 0.04, d - 0.04, 0.12), DARK, bevel=0.02)
    for i in range(4):
        z = 0.1 + (i + 0.5) * (h - 0.1) / 4
        for s in (-1, 1):
            k.box((0, s * (d / 2 - 0.03), z), (w - 0.03, 0.07, (h - 0.1) / 4 * 0.97), PLANK, bevel=0.012, wonk=0.004)
            k.box((s * (w / 2 - 0.05), 0, z), (0.07, d - 0.06, (h - 0.1) / 4 * 0.97), PLANK, bevel=0.012, wonk=0.004)
    n = 7
    r = d / 2 + 0.01
    arc = lambda q, a: (q * math.cos(a), h + 0.02 + q * 0.86 * math.sin(a))
    for i in range(n):  # the lid's staves
        a0, a1 = math.pi * (i + 0.03) / n, math.pi * (i + 0.97) / n
        P = [arc(r, a0), arc(r, a1), arc(r - 0.06, a1), arc(r - 0.06, a0)]
        V = [(x, y, z) for x in (-w / 2 + 0.01, w / 2 - 0.01) for y, z in P]
        k.add(V, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (0, 3, 2, 1), (4, 5, 6, 7)], PLANK, crease=20, grain=(1, 0, 0))
    for s in (-1, 1):  # its ends
        V = [(s * (w / 2 - 0.05), *arc(r - 0.02, math.pi * i / 10)) for i in range(11)] + [(s * (w / 2 - 0.1), *arc(r - 0.02, math.pi * i / 10)) for i in range(11)]
        F = [tuple(range(11)), tuple(range(11, 22))[::-1]]
        k.add(V, F if s > 0 else [f[::-1] for f in F], DARK, grain=(0, 1, 0))
    for x in (-0.4, 0, 0.4):  # iron over it all
        b = 0.075 if x else 0.11
        V, F = [], []
        for i in range(13):
            y, z = arc(r + 0.018, math.pi * i / 12)
            V += [(x - b / 2, y, z), (x + b / 2, y, z)]
        for i in range(12):
            F.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        k.add(V, F, IRON, crease=50, grain=(1, 0, 0))
        for s in (-1, 1):
            k.box((x, s * (d / 2 + 0.012), h / 2 + 0.03), (b, 0.022, h - 0.02), IRON, bevel=0.006)
            for z in (0.12, 0.36):
                k.ball((x, s * (d / 2 + 0.026), z), 0.018, IRON, sub=1)
    for s in (-1, 1):
        for t in (-1, 1):
            k.box((s * (w / 2 - 0.02), t * (d / 2 - 0.02), h / 2 + 0.01), (0.12, 0.12, h + 0.02), IRON, bevel=0.012)
        k.tube([(s * (w / 2 + 0.01), 0.12 * math.cos(a), 0.3 - 0.07 * math.sin(a)) for a in [math.pi * i / 8 for i in range(9)]], 0.016, IRON, seg=6)
        k.box((0, s * (d / 2 + 0.012), h + 0.0), (w + 0.02, 0.026, 0.05), IRON, bevel=0.006)
    k.box((0, -d / 2 - 0.035, h + 0.0), (0.2, 0.05, 0.22), GOLD, bevel=0.022)
    k.lathe([(0.032, 0), (0.032, 0.012)], SOOT, at=(0, -d / 2 - 0.058, h + 0.01), r=rot(x=90), seg=8)
    k.box((0, -d / 2 - 0.062, h - 0.03), (0.018, 0.012, 0.06), SOOT, bevel=0)


PROPS = {n[2:]: f for n, f in list(globals().items()) if n.startswith('p_')}
KINDS = {'lodge': lodge, 'forge': forge, 'stall': stall, 'watchtower': watchtower, 'cabin': healer, 'house': house,
         'hearth': hearth, 'plaza': plaza, 'terrace': terrace, 'chest': chest}


# Triangles of the simple version drawn from a way off.
FAR = {'lodge': 1500, 'hearth': 260, 'watchtower': 1100}
FAR_PART = 1.3


def main():
    argv = sys.argv[1:]
    kind, out = argv[0], argv[1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shade = dict(reach=2.2, rays=40, seat=0.9)
    if kind == 'props':
        models = []
        for i, (name, build) in enumerate(PROPS.items()):
            k = Kit(100 + i)
            build(k)
            models.append((name, *k.arrays(ground=name != 'bunting', reach=1.2, rays=32, seat=0.5 if name != 'bunting' else 0.0001)))
            print(f'  {name}: {len(models[-1][6])} triangles')
        pk.write_glb(out, models)
        pk.pack(out)
        pk.report(out, sum(len(m[6]) for m in models), sum(len(m[1]) for m in models))
        if len(argv) > 2:
            P, N, C, ao, FX, I, o = [], [], [], [], [], [], 0
            for i, m in enumerate(models):
                P.append(m[1] + np.array([(i % 5) * 5.5 - 11, (i // 5) * 6.5 - 6, 0 if m[0] != 'bunting' else 2.5])); N.append(m[2]); C.append(m[3]); ao.append(m[4]); FX.append(m[5]); I.append(m[6] + o); o += len(m[1])
            pk.preview(argv[2], tuple(np.concatenate(a) for a in (P, N, C, ao, FX, I)), (4, -19, 9), (0, 0, 0.5), size=(960, 640))
        return
    k = Kit(50 + list(KINDS).index(kind))
    KINDS[kind](k)
    flat = kind in ('plaza', 'terrace')
    near = k.arrays(**{**shade, **({'reach': 0.5, 'seat': 0.0001} if flat else {})})
    models = [('near', *near)]
    if not flat and kind != 'chest':  # from a way off only the big things show: the small ones go, then the rest is thinned
        pk.from_afar(k)
        k.parts = [p for p in k.parts if np.ptp(p.V, axis=0).max() > FAR_PART]
        models.append(('far', *pk.decimated(k.arrays(**shade), FAR.get(kind, 900))))
    pk.write_glb(out, models, tower_solid() if kind == 'watchtower' else None)
    pk.pack(out)
    pk.report(out, len(near[5]), len(near[0]))
    if len(argv) > 2:
        cam = [tuple(float(q) for q in a.split(',')) for a in argv[3:5]]
        pk.preview(argv[2], near, *(cam or [None, None]))


if __name__ == '__main__':
    main()
