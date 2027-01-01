"""Build the landmarks of the wild as painted glTF models, each a near mesh and a simple far one in one file.

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed):
    python3 -I frontend/scripts/art/build-landmark.py <kind> frontend/src/render/models/landmark-<kind>.glb [preview.png [ex,ey,ez lx,ly,lz] [--far]]
where <kind> is a key of KINDS below; world/landmarkDesigns.ts says where each one stands.

WHO BUILT THEM. The First Kindlers, gone so long that nobody at the Hearth can say how they spoke. They built in pale
stone, round and curved and never square, and everything they left cups a light: paired horns, rings, cupped hands, a
hollow in a tree. The spiral of an ember being breathed on is cut into all of it, and still glows after dark. A light of
theirs that sleeps is a cold star; relit by the player it burns ember. The living, the Hearth-keepers, build in timber,
river stone and cloth, and leave a lantern and ribbons where a road passes (`waypost`). The Blight's own is black glass.

RULES every landmark here keeps. The middle (within 2.5 m of the origin, up to 6 m) is open, with at most a low altar:
the game stands a shrine's chest there and the player fights round it. Nothing in the silhouette is thinner than about a
metre and a half on a great landmark, so none of it flickers 2 km away. Walls run FOOT metres into the ground, for a slope.
"""
import importlib.util
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

_spec = importlib.util.spec_from_file_location('placekit', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'placekit.py'))
pk = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pk)
Kit, Mat, rot, rnd, n3, smooth = pk.Kit, pk.Mat, pk.rot, pk.rnd, pk.n3, pk.smooth

FOOT = 9.0
TAU_9 = 2 * math.pi / 9

PALE = Mat('#DDD7C9', '#9F988B', '#E2D3B4', drift=0.45, patch=(2.6, 0.7), stone=1.0, skin='cliff')
PALE_DARK = Mat('#B9B3A7', '#827B72', '#C4B596', drift=0.5, patch=(2.0, 0.7), stone=1.0, skin='cliff')
RUBBLE = Mat('#CBC5B8', '#8C857A', '#CFC0A2', drift=0.7, patch=(1.0, 0.6), stone=1.0, skin='cliff')
EMBER = Mat('#FFB45A', '#FF9A3C', drift=0.1, glow=0.75, when=pk.NIGHT)
VEIN = Mat('#FFB45A', '#FF9A3C', drift=0.1, glow=0.6, when=pk.RELIT)
SOUL = Mat('#FFB347', '#FF9A36', drift=0.0, glow=1.0, when=pk.RELIT)
BARK = Mat('#D3CABB', '#8F867A', '#CDBEA4', drift=0.3, patch=(1.6, 0.9), grain=2, stone=0.8, skin='bark')
LEAF = Mat('#8FB24A', '#4C7A3C', '#B4C95C', drift=0.6, patch=(1.6, 0.9), wind=0.2)
BLOOM = Mat('#F2AFC4', '#B9728C', '#FBD9E2', drift=0.4, patch=(1.6, 0.9), wind=0.2)
IVY = Mat('#6F9A40', '#3E6A35', '#93B452', drift=0.6, patch=(0.8, 0.8), wind=0.12)
TIMBER = Mat('#9A6B42', '#5E3E27', '#B07E4C', drift=0.5, patch=(0.7, 0.7), stone=0.0, skin='wood')
CLOTH = Mat('#E0662E', '#B8452A', '#F08A44', drift=0.3, patch=(0.8, 0.4), skin='cloth')
STATUE = Mat('#DBD6CE', '#A29C94', '#DDD0B8', drift=0.3, patch=(3.4, 0.5), stone=0.65, skin='rock')
ROOT = Mat('#B4875E', '#6E4E38', '#C2935E', drift=0.3, patch=(2.2, 0.8), stone=0.35, skin='bark')
SKULL = Mat('#E9DDC2', '#A08C70', '#F0DFB4', drift=0.3, patch=(2.4, 0.6), stone=0.3, skin='plaster')
CREAM = Mat('#F3E7CC', '#CDBB99', drift=0.2, patch=(0.8, 0.4), skin='cloth')
THATCH = Mat('#D0AC62', '#94733C', '#DDBE7A', drift=0.5, patch=(0.5, 0.8), skin='bark')
OBSIDIAN = Mat('#332A44', '#140F1E', '#4A3560', drift=0.5, patch=(2.4, 0.9), skin='cliff')
BONE = Mat('#CFC0A6', '#7C6C5E', '#D8C49C', drift=0.4, patch=(1.2, 0.8), stone=0.3, skin='plaster')
IRON = Mat('#4A4550', '#221F2A', '#6B4A3E', drift=0.5, patch=(0.8, 0.8), skin='iron')
CRACK = Mat('#FF5A2A', '#FF2F4A', drift=0.2, glow=0.8, when=pk.ALWAYS)
VIOLET = Mat('#B44BFF', '#8A2BE8', drift=0.0, glow=1.0, when=pk.ALWAYS)


def grows(build):
    """What lives on a ruin is the simple model's alone, for a kilometre and more off: nearer the game grows it real
    (render/trees/ruins.ts, by the same numbers)."""
    def far_off(k, *a, **kw):
        n = len(k.parts)
        build(k, *a, **kw)
        for p in k.parts[n:]:
            p.far_only = True
    return far_off


def spiral(k, at, r, turns=2.4, w=0.3, facing=(0, -1, 0), depth=0.18, mat=EMBER):
    """The Kindlers' mark: a spiral of light laid in a face, drawn from its heart out."""
    f = Vector(facing).normalized()
    x = Vector((0, 0, 1)).cross(f)
    x = x.normalized() if x.length > 1e-3 else Vector((1, 0, 0))
    y = f.cross(x)
    n = int(turns * 26)
    path = []
    rad = []
    for i in range(n + 1):
        t = i / n
        a = turns * 2 * math.pi * t
        q = r * (0.12 + 0.88 * t)
        path.append(Vector(at) + x * math.cos(a) * q + y * math.sin(a) * q)
        rad.append((w * (0.7 + 0.5 * t) if t < 0.93 else w * 0.7, ))
    # A flat ribbon standing a little proud of the face.
    V, F = [], []
    for i, p in enumerate(path):
        a = path[max(0, i - 1)]
        b = path[min(n, i + 1)]
        t = (b - a).normalized()
        s = f.cross(t)
        ww = rad[i][0] / 2
        V += [tuple(p + s * ww + f * 0.02), tuple(p + f * depth), tuple(p - s * ww + f * 0.02)]
    for i in range(n):
        a = i * 3
        F += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    e = (Vector(V[3]) - Vector(V[0])).cross(Vector(V[1]) - Vector(V[0]))
    if e.dot(f) < 0:
        F = [q[::-1] for q in F]
    k.add(V, F, mat, 0.5, crease=80)
    k.ball(tuple(Vector(at) + f * 0.05), w * 0.8, mat, sub=1, squash=(1, 1, 1))


def thread(k, path, w, facing, mat=EMBER):
    """A thin line of light laid along `path` in a face that looks to `facing`, `w` its half width, thinning to nothing at both ends."""
    f, V, F, n = Vector(facing), [], [], len(path) - 1
    for i, p in enumerate(path):
        t = (Vector(path[min(n, i + 1)]) - Vector(path[max(0, i - 1)])).normalized()
        q = f.cross(t) * w * min(1, 0.1 + 5 * i / n, 0.1 + 5 * (1 - i / n))
        V += [tuple(Vector(p) + q - f * 0.03), tuple(Vector(p) + f * 0.02), tuple(Vector(p) - q - f * 0.03)]
    for i in range(n):
        for j in (0, 1):
            F.append((i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3))
    e = (Vector(V[1]) - Vector(V[0])).cross(Vector(V[4]) - Vector(V[0]))
    k.add(V, [g[::-1] for g in F] if e.dot(f) < 0 else F, mat, 0.5, crease=80)


def dais(k, r=5.2, steps=3, h=0.26, blocks=22, mark=True):
    """A round stepped floor of fitted stones, its top about 0.8 m up: where a landmark is walked to."""
    top = steps * h
    for s in range(steps):
        rr = r - s * 0.62
        z = (s + 1) * h
        n = max(10, int(blocks * rr / r))
        for i in range(n):
            a = 2 * math.pi * (i + 0.5 * (s % 2)) / n
            if rnd(k.seed, s, i, 91) < 0.07 and s < steps - 1:
                continue
            w = 2 * math.pi * rr / n * 0.95
            with k.frame((math.cos(a) * (rr - 0.55), math.sin(a) * (rr - 0.55), 0), rot(z=math.degrees(a))):
                dz = (rnd(k.seed, s, i, 7) - 0.5) * 0.07
                k.box((0, 0, z - 0.6 + dz), (1.2, w, 1.2), PALE_DARK if s % 2 else PALE, bevel=0.06, wonk=0.03,
                      r=rot(x=(rnd(s, i, 3) - 0.5) * 3, y=(rnd(s, i, 4) - 0.5) * 3))
    q = r - steps * 0.62 - 0.2
    k.lathe([(q, -0.5), (q, top - 0.05), (q * 0.6, top), (0.3, top)], PALE_DARK, seg=20)
    if mark:
        spiral(k, (0, 0, top + 0.0), q * 0.86, turns=2.2, w=0.26, facing=(0, 0, 1), depth=0.05)
    return top


def wound(k, part, way, turns, start, w, mat, lip=PALE, a=0.02, b=0.97, seg=22):
    """A channel cut round a horn from its foot to its tip with light laid in it: `part` the stone, `way(t)` its axis, `start` the angle it sets
    out at, `w` its half width at the foot. It lies on the stone itself, with a worn lip on either side."""
    tree = BVHTree.FromPolygons([tuple(p) for p in part.V], [tuple(f) for f in part.F])
    n = int(abs(turns) * seg)
    on = []
    for i in range(n + 1):
        t = a + (b - a) * i / n
        c, d = Vector(way(t)), (Vector(way(min(1, t + 0.01))) - Vector(way(max(0, t - 0.01)))).normalized()
        u = d.cross(Vector((0, 1, 0))).normalized()
        q = start + turns * 2 * math.pi * i / n
        out = u * math.cos(q) + d.cross(u) * math.sin(q)
        hit, normal, _, _ = tree.ray_cast(c, out)
        on.append((hit or c + out, normal or out, t))
    # Across: the outer foot of a lip, its crown, its inner edge, and the bed of the channel.
    rows = [(-1.9, -0.3), (-1.4, 0.66), (-0.98, 0.62), (-0.85, 0.36), (0.85, 0.36), (0.98, 0.62), (1.4, 0.66), (1.9, -0.3)]
    V = []
    for i, (p, m, t) in enumerate(on):
        m = (on[max(0, i - 1)][1] + m * 2 + on[min(n, i + 1)][1]).normalized()
        along = (on[min(n, i + 1)][0] - on[max(0, i - 1)][0]).normalized()
        across = along.cross(m).normalized()
        q = w * (1 - 0.62 * t) * min(1, 0.25 + 6 * (i / n), 0.25 + 6 * (1 - i / n))
        V += [p + across * (x * q) + m * (z * q) for x, z in rows]
    stone, light, r = [], [], len(rows)
    for i in range(n):
        for j in range(r - 1):
            f = (i * r + j, i * r + j + 1, (i + 1) * r + j + 1, (i + 1) * r + j)
            (light if j == 3 else stone).append(f)
    for F, m in ((stone, lip), (light, mat)):
        used = sorted({v for f in F for v in f})
        new = {v: i for i, v in enumerate(used)}
        k.add([tuple(V[v]) for v in used], [tuple(new[v] for v in f) for f in F], m, 0.5, crease=60, solid=False)


def altar(k, z, mat=PALE):
    """The low stone in the middle: a drum with a rim, 0.45 m over the floor."""
    k.lathe([(1.0, z - 0.2), (0.92, z + 0.1), (1.12, z + 0.26), (1.12, z + 0.42), (0.86, z + 0.44), (0.8, z + 0.36), (0.1, z + 0.36)], mat, seg=14)


def rubble(k, r0, r1, n, size=(0.6, 1.8), mat=RUBBLE, seed=0, keep=None):
    """Fallen stones at the foot, half sunk: what a landmark has shed, so it sits in the land."""
    for i in range(n):
        a = 2 * math.pi * rnd(k.seed, seed, i, 1)
        q = r0 + (r1 - r0) * rnd(k.seed, seed, i, 2) ** 1.3
        x, y = math.cos(a) * q, math.sin(a) * q
        if keep and not keep(x, y):
            continue
        s = size[0] + (size[1] - size[0]) * rnd(k.seed, seed, i, 3) ** 2
        R = rot(x=rnd(i, seed, 4) * 50 - 25, y=rnd(i, seed, 5) * 50 - 25, z=rnd(i, seed, 6) * 360)
        k.box((x, y, s * (0.12 + 0.2 * rnd(i, seed, 8))), (s * 1.25, s, s * 0.8), mat, r=R, bevel=s * 0.14, wonk=s * 0.09)


# A horn's section: a leaf, thick in the middle, with a ridge down its outer and inner face.
BLADE = [(1.0, 0.0), (0.72, 0.34), (0.42, 0.72), (0.0, 1.0), (-0.42, 0.72), (-0.72, 0.34), (-1.0, 0.0), (-0.72, -0.34), (-0.42, -0.72), (0.0, -1.0), (0.42, -0.72), (0.72, -0.34)]


def horn(k, base, tip, bulge, r0, r1, seg=10, n=12, flat=0.62, out=None):
    """A curved horn of stone from base to tip, bowing by `bulge` (a vector) at its middle, as a closed solid."""
    base, tip, bulge = Vector(base), Vector(tip), Vector(bulge)
    path, rad = [], []
    for i in range(n + 1):
        t = i / n
        p = base.lerp(tip, t) + bulge * math.sin(math.pi * t ** 0.9)
        r = r0 + (r1 - r0) * t ** 1.15
        path.append(tuple(p))
        rad.append((r * flat, r))
    k.tube(path, rad, PALE, profile=BLADE)


def bowed(base, tip, bulge):
    """The axis of a horn (`horn`), by its share of the way up."""
    base, tip, bulge = Vector(base), Vector(tip), Vector(bulge)
    return lambda t: base.lerp(tip, t) + bulge * math.sin(math.pi * t ** 0.9)


def shrine(k):
    """A frontier shrine: horns that cup a sleeping light over an open floor, and a carved round door in a mossed mound."""
    top = dais(k, 5.6)
    altar(k, top)

    def horns():
        for s in (-1, 1):
            horn(k, (s * 5.1, 1.6, -2), (s * 1.7, 1.0, 21.5), (s * 3.6, 0.6, 0), 1.75, 0.34)
        horn(k, (0, 7.2, -2), (0, 3.2, 26.5), (0, 3.6, 0), 2.3, 0.4, flat=1.35)
    stone = k.sculpt(horns, 0.2, 2300, PALE, wear=0.13, wear_size=1.8, soften=1)
    def mound():
        k.ball((0, 9.0, -0.6), 6.3, PALE, sub=3, squash=(1.12, 0.95, 1.0))
        k.box((0, 4.3, 2.3), (6.6, 2.4, 8.6), PALE, bevel=0.5)
        k.cyl((0, 3.0, 6.0), 3.3, 2.6, PALE, seg=20, r=rot(x=-90))
    k.sculpt(mound, 0.3, 1500, PALE_DARK, wear=0.2, wear_size=2.2, courses=(1.3, 0.1), soften=1)
    # The door: a round leaf of darker stone in a ring of fitted blocks, the spiral cut into it.
    k.lathe([(0.05, 0.5), (2.35, 0.42), (2.45, 0.2), (2.45, -0.4)], PALE_DARK, at=(0, 2.95, 3.9), r=rot(x=90), seg=22)
    spiral(k, (0, 2.42, 3.9), 1.95, turns=2.6, w=0.34)
    for i in range(15):
        a = math.radians(-24 + 228 * i / 14)
        with k.frame((math.cos(a) * 2.95, 2.75, 3.9 + math.sin(a) * 2.95), rot(y=90 - math.degrees(a))):
            k.box((0, 0, 0), (1.15, 1.2, 0.95 + 0.12 * (i % 2)), PALE, bevel=0.09, wonk=0.03)
    # The way in: two pairs of low posts with an ember in each, and flat stones between.
    for y in (-7.6, -11.4):
        for s in (-1, 1):
            k.lathe([(0.5, -1.5), (0.42, 1.1), (0.62, 1.25), (0.62, 1.5), (0.4, 1.62), (0.12, 2.0)], PALE, at=(s * 2.3, y, 0), seg=9, wonk=0.03)
            k.lathe([(0.46, 1.27), (0.5, 1.38), (0.46, 1.49)], EMBER, at=(s * 2.3, y, 0), seg=9, r=None)
    for i, (x, y) in enumerate(((0.2, -6.4), (-0.3, -7.9), (0.25, -9.4), (-0.15, -10.9), (0.3, -12.4))):
        k.lathe([(0.82, -0.3), (0.8, 0.07), (0.62, 0.12)], RUBBLE, at=(x, y, 0), seg=8, squash=(1.15, 0.8), wonk=0.09, r=rot(z=i * 50))
    rubble(k, 7.5, 12.5, 16, (0.5, 1.5), keep=lambda x, y: abs(x) > 3.2 or y > 0)
    # The light itself, held between the horns.
    k.ball((0, 1.4, 12.6), 1.5, SOUL, sub=1, squash=(0.86, 0.86, 1.35), crease=20)
    for i in range(3):
        a = i * 2.1
        k.ball((math.cos(a) * 2.5, 1.4 + math.sin(a) * 2.5, 12.2 + 0.7 * math.sin(i * 2.4)), 0.32, SOUL, sub=1, crease=20)
    # And light climbs the horns, once the shrine is awake, to the star that they hold. (Last, so that the dice of all before it fall as they did.)
    for s in (-1, 1):
        wound(k, stone, bowed((s * 5.1, 1.6, -2), (s * 1.7, 1.0, 21.5), (s * 3.6, 0.6, 0)), 2.6 * s, 0.4 if s > 0 else math.pi - 0.4, 0.23, VEIN, a=0.1)
    wound(k, stone, bowed((0, 7.2, -2), (0, 3.2, 26.5), (0, 3.6, 0)), 2.4, 2.4, 0.27, VEIN, a=0.36)


def spire(k):
    """A spire that leaned and broke, with a ring that never fell."""
    top = dais(k, 6.2)
    altar(k, top)
    lean = Vector((9.5, 4.0, 58))
    foot = Vector((0, 13.5, -FOOT))

    def body():
        n = 12
        prof = [(math.cos(2 * math.pi * j / 16) * (1.0 if j % 4 else 1.16), math.sin(2 * math.pi * j / 16) * (1.0 if j % 4 else 1.16)) for j in range(16)]
        path = [tuple(foot + Vector((lean.x * t ** 1.25, lean.y * t, (lean.z - foot.z) * t))) for t in [i / n for i in range(n + 1)]]
        rad = [7.4 * (1 - 0.56 * (i / n) ** 0.8) + (1.8 if i == 1 else 0) for i in range(n + 1)]
        k.tube(path, rad, PALE, profile=prof, twist=1.5)
        for i in range(6):  # buttress roots
            a = i * math.pi / 3 + 0.3
            horn(k, (math.cos(a) * 12.2, 13.5 + math.sin(a) * 12.2, -FOOT), (math.cos(a) * 5 + 1.5, 13.5 + math.sin(a) * 5, 17), (math.cos(a) * 1.2, math.sin(a) * 1.2, 5), 2.5, 1.0, flat=0.7)
        with k.frame((lean.x * 0.9, 13.5 + lean.y * 0.9, 50), rot(y=9)):  # jagged crown
            for i in range(5):
                a = i * 1.256
                k.box((math.cos(a) * 2.6, math.sin(a) * 2.6, 5 + 5.5 * rnd(i, 3)), (2.4, 2.4, 9 + 7 * rnd(i, 3)), PALE, r=rot(z=math.degrees(a), y=8 * (rnd(i, 8) - 0.5)), bevel=0.2, taper=(0.35, 0.55))
    k.sculpt(body, 0.45, 3000, PALE, wear=0.2, wear_size=3.5, soften=1)
    for t in (0.2, 0.42, 0.7):  # collars of fitted stone, a few gone
        p = foot + Vector((lean.x * t ** 1.25, lean.y * t, (lean.z - foot.z) * t))
        r = 7.4 * (1 - 0.56 * t ** 0.8) + 0.7
        m = int(2 * math.pi * r / 2.1)
        for i in range(m):
            if rnd(i, t) < 0.16:
                continue
            a = 2 * math.pi * i / m
            k.box((p.x + math.cos(a) * r, p.y + math.sin(a) * r, p.z + 0.04 * r * math.cos(a) * -3), (1.5, 2.0, 1.5), PALE_DARK if i % 3 == 0 else PALE, r=rot(z=math.degrees(a), y=7), bevel=0.16, wonk=0.07)
    # Window slits that still glow, up its face.
    for i in range(7):
        t = 0.24 + i * 0.09
        p = foot + Vector((lean.x * t ** 1.25, lean.y * t, (lean.z - foot.z) * t))
        r = 7.4 * (1 - 0.56 * t ** 0.8)
        a = -1.57 + (i - 3) * 0.24
        k.box((p.x + math.cos(a) * r * 0.99, p.y + math.sin(a) * r * 0.99, p.z), (0.9, 0.8, 2.6), EMBER, r=rot(z=math.degrees(a), y=6), bevel=0.2)
    # The ring: broken once, tilted, holding still in the air round the neck.
    c = Vector((7.2, 16.4, 45))
    R = rot(x=17, y=-13)
    prof = [(1.0, -0.72), (1.0, 0.72), (0.62, 1.0), (-0.62, 1.0), (-1.0, 0.72), (-1.0, -0.72), (-0.62, -1.0), (0.62, -1.0)]

    def ring():
        with k.frame(tuple(c), R):
            m = 40
            k.tube([(13.2 * math.cos(math.radians(20 + 306 * i / m)), 13.2 * math.sin(math.radians(20 + 306 * i / m)), 0) for i in range(m + 1)], [(1.5, 1.7)] * (m + 1), PALE, profile=prof)
    k.sculpt(ring, 0.42, 1300, PALE, wear=0.16, wear_size=2.5, soften=1)
    with k.frame(tuple(c), R):
        for i in range(17):
            a = math.radians(26 + 294 * i / 16)
            with k.frame((math.cos(a) * 14.75, math.sin(a) * 14.75, 0), rot(z=math.degrees(a))):
                k.box((0, 0, 0), (0.5, 3.1, 0.8), EMBER, bevel=0.12)
        for i, a in enumerate((-22, -10, 3)):  # the piece that left it, still in line
            q = math.radians(a)
            k.box((math.cos(q) * (13.4 + i), math.sin(q) * (13.4 + i), -1.4 * i), (2.9 - 0.5 * i, 2.3, 2.4 - 0.4 * i), PALE, r=rot(z=a + 14 * i, x=22 * i), bevel=0.3, wonk=0.2)
    for i in range(4):  # stones that hang over the break
        k.box((lean.x + 1.2 * math.sin(i * 2), 13.5 + lean.y + math.cos(i * 1.7), 66 + i * 2.7), (3.0 - 0.55 * i, 2.7 - 0.5 * i, 2.5 - 0.4 * i), PALE, r=rot(x=20 * i, y=15 * i + 9, z=40 * i), bevel=0.35, wonk=0.25)
    k.ball((lean.x, 13.5 + lean.y, 62.5), 2.3, SOUL, sub=1, squash=(0.9, 0.9, 1.25), crease=20)
    rubble(k, 8, 25, 26, (1.0, 3.6), keep=lambda x, y: math.hypot(x, y) > 7.6 and (abs(x) > 4 or y > 2))
    with k.frame((-14, 1.5, 0.6), rot(x=0, y=82, z=24)):  # the fallen top, lying where it fell
        k.lathe([(3.4, -7), (3.1, 0), (2.3, 6), (0.7, 9.5)], PALE, seg=12, wonk=0.07)


def circle(k):
    """Nine stones that lean to listen, round a light that hangs in the middle."""
    top = dais(k, 7.2, steps=3, blocks=28)
    altar(k, top)
    n = 9
    for i in range(n):
        a = -math.pi / 2 + (i + 0.5) * 2 * math.pi / n
        h = 24 + 11 * math.sin(math.pi * (((i + 0.5) / n))) + 3 * rnd(i, 5)
        fallen = i == 7
        R = 19.0

        def stone():
            with k.frame((math.cos(a) * R, math.sin(a) * R, 0), rot(z=math.degrees(a) + 90)):
                if fallen:
                    with k.frame((1.0, -3.0, 2.0), rot(x=-79, z=24)):
                        k.tube([(0, 0, -6), (0, 0, 2), (0.3, 0.2, 12), (0.1, 0, 22)], [(2.0, 3.4), (2.1, 3.6), (1.7, 3.1), (1.0, 1.7)], PALE, seg=12)
                else:
                    lean = 0.13
                    k.tube([(0, -0.5, -FOOT), (0, 0, 0), (0.3, h * lean * 0.45, h * 0.5), (0.1, h * lean, h * 0.86), (-0.4, h * lean * 1.25, h)],
                           [(2.2, 3.9), (2.15, 3.8), (1.8, 3.3), (1.45, 2.7), (0.8, 1.4)], PALE, seg=12)
        k.sculpt(stone, 0.55, 420, PALE, wear=0.45, wear_size=3.2, soften=2, tint=rnd(i, 2))
        if not fallen:
            with k.frame((math.cos(a) * R, math.sin(a) * R, 0), rot(z=math.degrees(a) + 90)):
                z = h * 0.52
                spiral(k, (0.1, h * 0.13 * 0.5 + 2.0, z), 1.75, turns=2.2, w=0.42, facing=(0, 1, -0.12), depth=0.3)
    # Two lintels left, across the back.
    for i in (3, 4):
        a0 = -math.pi / 2 + (i + 0.5) * 2 * math.pi / n
        a1 = -math.pi / 2 + (i + 1.5) * 2 * math.pi / n
        z = 32.6
        R = 15.4
        p, q = Vector((math.cos(a0) * R, math.sin(a0) * R, z)), Vector((math.cos(a1) * R, math.sin(a1) * R, z + 0.4))
        d = (q - p).normalized()
        k.beam(tuple(p - d * 3), tuple(q + d * 3), 3.6, PALE, h=2.8, bevel=0.45, wonk=0.3)
    k.ball((0, 0, 21), 3.0, SOUL, sub=1, squash=(0.8, 0.8, 1.5), crease=20)
    for i in range(7):
        a = i * 0.9
        q = 6.2 + 1.2 * math.sin(i * 2.2)
        k.box((math.cos(a) * q, math.sin(a) * q, 21 + 2.4 * math.sin(i * 1.7)), (1.5, 1.0, 1.7), PALE, r=rot(x=i * 40, y=i * 25, z=i * 60), bevel=0.25, wonk=0.15)
    rubble(k, 14, 29, 26, (0.8, 2.6))


def eldertree(k):
    """A tree turned to stone in the Kindlers' day, a light still sleeping in its hollow."""
    def wood():
        # The trunk is a cage of roots that close over the hollow, so the middle stays open.
        for i in range(8):
            a = math.pi / 2 + (i - 3.5) * 0.66
            if abs(math.sin((a + math.pi / 2) / 2)) < 0.24:
                continue
            c, s = math.cos(a), math.sin(a)
            j = rnd(i, 1)
            k.tube([(c * 19 + 3 * j, s * 19, -6), (c * 13.5, s * 13.5, -0.5), (c * 9.2, s * 9.2, 3.6 + j), (c * 6.6, s * 6.6, 9), (c * 4.0, s * 4.0, 16), (c * 2.4, s * 2.4, 24)],
                   [1.3, 1.9, 2.4, 2.7, 2.9, 2.6], PALE, seg=9)
        k.tube([(0, 1, 12.5), (0.6, 1, 20), (1.6, 0.6, 29), (1.0, -0.4, 37), (-0.8, 0, 44)], [5.0, 5.2, 4.3, 3.5, 2.5], PALE, seg=12)
        # Boughs: laid out flat and wide, like a cedar's, each with a fork.
        for i, (a, z, l, up) in enumerate(((0.3, 27, 23, 6), (2.4, 30, 25, 7), (4.2, 28, 20, 5), (5.4, 34, 21, 8), (1.3, 37, 19, 8), (3.3, 40, 17, 9), (4.9, 43, 13, 11), (0.2, 43, 12, 12))):
            c, s = math.cos(a), math.sin(a)
            r = 2.3 - 0.13 * i
            k.tube([(c * 1.2, s * 1.2, z - 3), (c * l * 0.3, s * l * 0.3, z + up * 0.1), (c * l * 0.62, s * l * 0.62, z + up * 0.5), (c * l, s * l, z + up)], [r, r * 0.86, r * 0.62, r * 0.36], PALE, seg=8)
            for sg in (-1, 1):
                b = a + sg * 0.62
                k.tube([(c * l * 0.5, s * l * 0.5, z + up * 0.36), (c * l * 0.5 + math.cos(b) * l * 0.24, s * l * 0.5 + math.sin(b) * l * 0.24, z + up * 0.75), (c * l * 0.5 + math.cos(b) * l * 0.44, s * l * 0.5 + math.sin(b) * l * 0.44, z + up * 1.4)],
                       [r * 0.6, r * 0.5, r * 0.32], PALE, seg=7)
    k.sculpt(wood, 0.5, 5200, BARK, wear=0.3, wear_size=1.8, soften=2,
             carve=lambda p, n: 0.2 * math.sin(math.atan2(p[1], p[0]) * 19 + 2 * n3(p, 0.2)) * (1 - abs(n[2])))
    top = dais(k, 4.6, steps=2)
    altar(k, top)
    k.ball((0, 0.6, 8.8), 1.7, SOUL, sub=1, squash=(0.85, 0.85, 1.3), crease=20)
    elder_crown(k)
    # Ember fruit under the boughs.
    for i, (a, z, l) in enumerate(PADS):
        x, y = math.cos(a) * l, math.sin(a) * l
        k.ball((x * 0.9, y * 0.9, z - 2.7), 0.62, EMBER, sub=1)
        k.ball((x * 0.62 + 1.4, y * 0.62 - 1.2, z - 3.4), 0.5, EMBER, sub=1)
    rubble(k, 12, 23, 14, (0.8, 2.4), keep=lambda x, y: abs(x) > 4 or y > 0)


PADS = ((0.3, 34, 21), (2.4, 38, 23), (4.2, 34, 18), (5.4, 43, 19), (1.3, 46, 17), (3.3, 50, 15), (4.9, 55, 11), (0.2, 56, 9), (2.9, 57, 3))


@grows
def elder_crown(k):
    for i, (a, z, l) in enumerate(PADS):
        x, y = math.cos(a) * l, math.sin(a) * l
        k.foliage((x, y, z + 0.8), 5.4 - 0.25 * i, BLOOM, 1.5, squash=(1.2, 1.05, 0.46), seed=i)
        k.foliage((x * 0.72 + 2.6 * math.sin(i), y * 0.72 + 2.6 * math.cos(i), z + 1.4), 3.6, BLOOM, 1.4, squash=(1.15, 1.1, 0.6), seed=i + 20)
        k.foliage((x * 1.1 - 2.0 * math.sin(i), y * 1.1 - 2.0 * math.cos(i), z + 0.2), 2.6, BLOOM, 1.3, squash=(1.1, 1.1, 0.6), seed=i + 40)


def beacon(k):
    """The Kindlers' lighthouse: four legs over an open floor, a stair round the shaft, a great light held in horns."""
    top = dais(k, 5.6)
    altar(k, top)

    def body():
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            c, s = math.cos(a), math.sin(a)
            k.tube([(c * 11.5, s * 11.5, -FOOT), (c * 10.6, s * 10.6, 0), (c * 9.2, s * 9.2, 6), (c * 6.6, s * 6.6, 12), (c * 3.6, s * 3.6, 16.5), (c * 1.5, s * 1.5, 19)], [(2.7, 2.7), (2.6, 2.6), (2.3, 2.4), (2.4, 2.7), (2.8, 3.4), (3.0, 3.6)], PALE, seg=9)
        k.lathe([(4.2, 14.8), (7.0, 17), (6.2, 19), (5.3, 26), (4.8, 36), (4.5, 44), (5.0, 46.5), (6.6, 48), (6.6, 49.4), (3.6, 49.6)], PALE, seg=20)
        for i in range(8):  # ribs
            a = i * math.pi / 4
            c, s = math.cos(a), math.sin(a)
            k.tube([(c * 6.4, s * 6.4, 17), (c * 5.3, s * 5.3, 30), (c * 4.9, s * 4.9, 47)], [0.8, 0.7, 0.7], PALE, seg=6)
    k.sculpt(body, 0.42, 3200, PALE, wear=0.1, wear_size=2.6, soften=1)
    for z, r, n in ((17.0, 7.3, 22), (31.5, 5.6, 17), (47.0, 6.0, 19), (49.7, 6.5, 22)):
        for i in range(n):
            if rnd(i, z) < 0.08:
                continue
            a = 2 * math.pi * i / n
            k.box((math.cos(a) * r, math.sin(a) * r, z), (1.3, 2 * math.pi * r / n * 0.96, 1.25 if z < 49 else 1.5 if i % 2 else 0.8), PALE_DARK if i % 3 == 0 else PALE, r=rot(z=math.degrees(a)), bevel=0.13, wonk=0.05)

    def cage():
        for i in range(4):
            a = i * math.pi / 2
            c, s = math.cos(a), math.sin(a)
            horn(k, (c * 5.2, s * 5.2, 48), (c * 1.5, s * 1.5, 65.5), (c * 3.6, s * 3.6, 0), 1.5, 0.5, flat=0.8)
    k.sculpt(cage, 0.32, 1300, PALE, wear=0.1, wear_size=1.8, soften=1)
    k.ball((0, 0, 55.4), 3.6, SOUL, sub=2, squash=(1, 1, 1.12), crease=20)
    # The stair: slabs that wind up the shaft, a gap where some have gone.
    for i in range(54):
        if 20 < i < 24 or i in (37, 41):
            continue
        a = i * 0.27 + 1.0
        z = 18.6 + i * 0.52
        r = 6.6 - 1.4 * smooth(18, 40, z)
        with k.frame((math.cos(a) * r, math.sin(a) * r, z), rot(z=math.degrees(a))):
            k.box((0.5, 0, 0), (2.4, 1.8, 0.5), PALE_DARK, bevel=0.08, wonk=0.05)
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        for z, h in ((24, 2.8), (33, 2.4), (41, 2.0)):
            r = (5.45 if z < 30 else 4.95 if z < 38 else 4.6)
            if (i + z) % 2:
                k.box((math.cos(a) * r, math.sin(a) * r, z), (0.7, 0.9, h), EMBER, r=rot(z=math.degrees(a)), bevel=0.2)
    for i in range(4):
        a = -math.pi / 2 + i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        spiral(k, (c * 7.1, s * 7.1, 17.2), 1.5, turns=2.2, w=0.4, facing=(c, s, -0.1), depth=0.3)
    rubble(k, 9, 20, 18, (0.8, 2.6), keep=lambda x, y: abs(x) > 4 and abs(y) > 4)


def bridge(k):
    """A bridge for a river that is gone: three great arches, one of them fallen."""
    W = 9.0
    piers = (-39, -13, 13, 39)
    spring = 17.0

    def arches():
        for i, x in enumerate(piers):
            h = spring + 3 if i < 3 else 12
            k.box((x, 0, (h - FOOT) / 2), (8.4, W + 1.0, h + FOOT), PALE, bevel=0.6, taper=(0.86, 0.94))
            k.box((x, 0, 1.0 - FOOT / 2), (11.0, W + 3.4, 2.0 + FOOT), PALE, bevel=0.8, taper=(0.9, 0.9))
        for x0 in (-26, 0):
            m = 14
            for j in range(m + 1):
                a = math.pi * j / m
                k.box((x0 + math.cos(a) * 11.4, 0, spring + math.sin(a) * 11.6), (3.6, W, 3.4), PALE, r=rot(y=90 - math.degrees(a)), bevel=0.2)
        # spandrels and the deck
        for x0 in (-39, -13, 13):
            k.box((x0, 0, 24.5), (9.0, W * 0.94, 13), PALE, bevel=0.3)
        for x0 in (-33.5, -18.5, -7.5, 7.5):
            k.box((x0, 0, 28.2), (8, W * 0.94, 5.6), PALE, bevel=0.3)
        k.box((-15.4, 0, 31.6), (63, W + 1.4, 2.6), PALE, bevel=0.3)
        # the broken arch: its two stumps
        for j in range(5):
            a = math.pi - math.pi * j / 14
            k.box((26 + math.cos(a) * 11.4, 0, spring + math.sin(a) * 11.6), (3.6, W - 0.5 * j, 3.4), PALE, r=rot(y=90 - math.degrees(a)), bevel=0.2)
        k.box((19.5, 0.8, 30.5), (8, W * 0.7, 3.4), PALE, r=rot(y=9), bevel=0.5)
    k.sculpt(arches, 0.55, 5200, PALE, wear=0.32, wear_size=3.2, courses=(2.2, 0.17), soften=1)
    for x0 in (-26, 0):  # voussoirs, a course of lighter stones that draws the arch
        for j in range(17):
            a = math.pi * j / 16
            for s in (-1, 1):
                k.box((x0 + math.cos(a) * 10.7, s * (W / 2 + 0.05), spring + math.sin(a) * 10.9), (2.5, 0.8, 2.0), PALE_DARK if j % 2 else PALE, r=rot(y=90 - math.degrees(a)), bevel=0.16)
        spiral(k, (x0 + 13, -(W / 2 + 0.15), 25), 2.4, turns=2.4, w=0.5, depth=0.35)
    # the parapet: posts, half of them gone
    for i in range(22):
        x = -45 + i * 2.95
        for s in (-1, 1):
            if rnd(i, s, 4) < 0.3:
                continue
            k.box((x, s * (W / 2 + 0.2), 33.9), (1.9, 0.9, 2.2 - 0.9 * rnd(i, s, 6)), PALE, bevel=0.16, wonk=0.1)
    for x in (-39, -13, 13):
        for s in (-1, 1):
            k.lathe([(1.3, 32.5), (1.05, 36), (1.5, 36.4), (1.5, 37.2), (0.5, 38.8)], PALE, at=(x, s * (W / 2 + 0.2), 0), seg=8)
            k.ball((x, s * (W / 2 + 0.2), 36.8), 1.62, EMBER, sub=1, squash=(1, 1, 0.24))
    # ivy over the edge, and a tree that found the deck
    for i in range(15):
        x = -44 + 58 * rnd(i, 1)
        s = -1 if i % 3 else 1
        l = 4 + 8 * rnd(i, 3)
        ivy(k, [(x, s * (W / 2 - 0.4), 33.4), (x + 0.3, s * (W / 2 + 0.6), 32.4), (x, s * (W / 2 + 0.5), 32 - l)], 1.25, i)
    tree(k, (-21, 0.4, 32.6), 12.5)
    tree(k, (-31, -1.5, 32.6), 7.5)
    top = dais(k, 5.2, steps=2)
    altar(k, top)
    rubble(k, 7, 15, 10, (1.0, 2.6))
    for i in range(16):  # the fallen span
        x = 20 + 13 * rnd(i, 21)
        y = (rnd(i, 22) - 0.5) * 17
        s = 1.6 + 3.0 * rnd(i, 23)
        k.box((x, y, s * 0.28), (s * 1.3, s, s * 0.8), PALE, r=rot(x=40 * rnd(i, 24) - 20, y=50 * rnd(i, 25) - 25, z=360 * rnd(i, 26)), bevel=s * 0.1, wonk=s * 0.08)


@grows
def ivy(k, path, w, seed=0, mat=IVY):
    """A drape of ivy down `path`: overlapping clumps of leaf that thin to a tail, each lying on the wall."""
    P = [Vector(p) for p in path]
    L = [0.0]
    for a, b in zip(P, P[1:]):
        L.append(L[-1] + (b - a).length)
    n = max(3, int(L[-1] / (w * 0.62)))
    for i in range(n + 1):
        d = L[-1] * i / n
        j = max(0, min(len(P) - 2, sum(1 for q in L[1:-1] if q <= d)))
        p = P[j].lerp(P[j + 1], (d - L[j]) / max(1e-6, L[j + 1] - L[j]))
        t = i / n
        q = w * (1 - 0.62 * t) * (0.8 + 0.5 * rnd(seed, i, 1))
        off = Vector((rnd(seed, i, 2) - 0.5, rnd(seed, i, 3) - 0.5, 0)) * w * 0.8 * (1 - 0.6 * t)
        k.foliage(tuple(p + off), q, mat, max(0.3, q * 0.8), squash=(1, 1, 1.25), thick=0.4, seed=seed * 50 + i)


@grows
def tree(k, at, h, lean=0.0):
    """A living tree on a ruin: a few big soft masses on a bent trunk."""
    x, y, z = at
    r = h * 0.055
    k.tube([(x, y, z - 1.2), (x + lean * 0.3 + h * 0.03, y, z + h * 0.22), (x + lean * 0.7 - h * 0.02, y, z + h * 0.48), (x + lean, y, z + h * 0.66)], [r * 1.7, r * 1.05, r * 0.9, r * 0.5], TIMBER, seg=7)
    for i in range(7):
        a = i * 2.4
        q = h * (0.0 if i == 0 else 0.24)
        s = h * (0.27 if i == 0 else 0.16 + 0.07 * rnd(i, h))
        k.foliage((x + lean + math.cos(a) * q, y + math.sin(a) * q, z + h * (0.86 if i == 0 else 0.6 + 0.14 * rnd(i, 3, h))), s, LEAF, s * 0.4, squash=(1.08, 1.08, 0.86), thick=2.1, seed=i)


def seat(k, x, y, r, squash=(1, 1), h=0.35, **kw):
    """The ground stone a statue stands on, down into the land."""
    with k.frame((x, y, 0)):
        k.lathe([(r * 1.03, -FOOT), (r, 0), (r * 0.99, h * 0.7), (r * 0.95, h), (0.3, h)], PALE_DARK, seg=22, squash=squash, **kw)


def guardian(k):
    """A knight of the First Kindlers on one knee behind its sword, keeping what lies before it."""
    y = 13.5
    seat(k, 0, y, 9.6, (1, 0.98), 0.9)

    def cloak(p, n):
        """Its cloak falls in great folds, deeper toward the hem: the shape it was carved from has a back as plain as a sack."""
        much = smooth(0.05, 0.45, n[1]) * smooth(1.72, 1.2, p[2]) * smooth(0.0, 0.12, p[2])
        if much <= 0:
            return 0, n
        run, deep = 11 / (0.5 + 0.5 * smooth(1.75, 0.6, p[2])), 0.05 * much * (0.45 + 0.55 * smooth(1.5, 0.2, p[2]))
        u = p[0] * run + 0.7 * math.sin(p[2] * 2.3) + 0.5 * math.sin(p[2] * 5.1 + p[0] * 4)
        ridge, slope = abs(math.sin(u)), math.copysign(math.cos(u), math.sin(u))
        m = np.array(n) - np.array([1, 0, 0]) * deep * slope * run * 1.5
        return deep * (ridge - 0.55), m / np.linalg.norm(m)
    k.carved('kneeling-knight', (0, y, 0.9), 18.0, STATUE, 13000, sink=1.0, drape=cloak)
    top = dais(k, 3.4, steps=2, blocks=14)
    altar(k, top)
    rubble(k, 11, 25, 20, (0.8, 2.6), keep=lambda x, q: abs(x) > 5 or q > 3)


def temple(k):
    """A round temple with its dome broken open by the tree that grew inside it."""
    top = dais(k, 5.6, steps=2)
    altar(k, top)
    C = (0, 25.0, 0)

    def base():
        with k.frame(C):
            k.lathe([(19, -FOOT), (19, 1.0), (17.4, 1.05), (17.4, 2.1), (15.8, 2.15), (15.8, 3.4), (3, 3.5)], PALE, seg=30)
            k.box((0, -17.5, 0.4 - FOOT / 2), (9, 7, 2.6 + FOOT), PALE, bevel=0.3)
    k.sculpt(base, 0.5, 1300, PALE_DARK, wear=0.16, wear_size=2.4, soften=1)

    def drum():
        with k.frame(C):
            k.lathe([(9.6, 3), (9.6, 21), (10.4, 21.2), (10.4, 23), (9.8, 23.2), (9.4, 27), (8.0, 31), (5.6, 34), (3.6, 35.2), (3.0, 34.2), (5.0, 32.6), (7.0, 30), (8.2, 27), (8.6, 22), (8.4, 3)], PALE, seg=28, caps=False)
            # close the tube of the shell
            m = 28
            k.lathe([(8.4, 2.9), (9.6, 2.9)], PALE, seg=m, caps=False)

    # The shell: walls and dome as blocks, left out where it has fallen.
    with k.frame(C):
        # From a way off the blocks are thinned to nothing: a plain shell stands for them there, open at the door.
        far = []
        for z, r in ((3.2, 10.7), (9.5, 10.7), (16, 10.6), (22.5, 10.5), (27, 9.6), (30.5, 7.6), (33.5, 5.0)):
            far += [(math.cos(-math.pi / 2 + a) * r, math.sin(-math.pi / 2 + a) * r, z) for a in [0.36 + i * (2 * math.pi - 0.72) / 20 for i in range(21)]]
        faces = [(j * 21 + i, j * 21 + i + 1, j * 21 + i + 22, j * 21 + i + 21) for j in range(6) for i in range(20) if j < 4 or not 3 < i < 12]
        k.add(far, faces + [(j * 21 + 20, j * 21, j * 21 + 21, j * 21 + 41) for j in (1, 2, 3)], PALE, crease=60, solid=False).far_only = True
        for z in range(16):
            zz = 4.4 + z * 2.0
            r = 9.8 if zz < 23 else 9.8 * math.cos(min(1.45, (zz - 23) / 13.5))
            tilt = 0 if zz < 23 else math.degrees(min(1.45, (zz - 23) / 13.5))
            if r < 2.4:
                continue
            m = max(8, int(2 * math.pi * r / 3.5))
            for i in range(m):
                a = 2 * math.pi * (i + 0.5 * (z % 2)) / m
                da = math.atan2(math.sin(a + math.pi / 2), math.cos(a + math.pi / 2))
                if zz < 14.5 and abs(da) * r < 3.4 + (0 if zz < 10 else -1.4):  # the door
                    continue
                hole = n3((math.cos(a) * 1.3, math.sin(a) * 1.3, zz * 0.1), 1.0, 4)
                if zz > 17 and hole + (zz - 17) * 0.035 + 0.55 * math.cos(a - 0.5) > 0.42:
                    continue
                with k.frame((math.cos(a) * r, math.sin(a) * r, zz), rot(z=math.degrees(a)) @ rot(y=-tilt)):
                    # Cut as an arch's stones are, wider at the wall's face than at its back: square ones left a gap between every two.
                    w, out = 2 * math.tan(math.pi / m) * 0.985, 1.0 + 0.16 * rnd(i, z, 2) ** 3
                    k.box((0, 0, 0), (2.05, w * (r - 1), 1 + out), PALE if (i * 7 + z * 3) % 5 else PALE_DARK, r=rot(y=90), bevel=0.15, wonk=0.06, taper=(1, (r + out) / (r - 1)), fine=True)
        for i in range(13):  # the arch over the door
            q = math.radians(-6 + 192 * i / 12)
            x = math.cos(q) * 4.1
            with k.frame((x, -math.sqrt(10.4 ** 2 - x * x), 9.7 + math.sin(q) * 4.1), rot(z=math.degrees(math.asin(x / 10.4))) @ rot(y=90 - math.degrees(q))):
                k.box((0, 0, 0), (0.9, 2.3 if i % 2 else 2.5, 1.5 + 0.16 * (i % 2)), PALE_DARK if i % 3 == 0 else PALE, bevel=0.11, wonk=0.04, taper=(1.46, 1), fine=True)
        for i in range(26):  # a ledge of fitted stones where the wall ends and the dome begins, some gone
            a = 2 * math.pi * i / 26
            if rnd(i, 77) < 0.2 or math.cos(a - 0.5) > 0.35:
                continue
            with k.frame((math.cos(a) * 10.5, math.sin(a) * 10.5, 22.9), rot(z=math.degrees(a))):
                k.box((0, 0, 0), (1.9, 2.46, 0.95), PALE_DARK, bevel=0.12, wonk=0.05, fine=True)
        for i in range(12):  # the colonnade, some columns short
            a = -math.pi / 2 + (i + 0.5) * 2 * math.pi / 12
            h = 13.5 if rnd(i, 5) > 0.34 else 4 + 6 * rnd(i, 6)
            x, y = math.cos(a) * 14.2, math.sin(a) * 14.2
            k.lathe([(1.5, 3.2), (1.5, 3.9), (1.05, 4.3), (1.15, 8), (0.98, h + 2.6), (1.5, h + 3.4), (1.6, h + 4.2)] if h > 13 else [(1.5, 3.2), (1.5, 3.9), (1.05, 4.3), (1.1, h), (0.7, h + 0.5)], PALE, at=(x, y, 0), seg=10, wonk=0.02)
            b = a + 2 * math.pi / 12
            if h > 13 and rnd(i + 1, 5) > 0.34 and i < 11:
                k.beam((x, y, 18.4), (math.cos(b) * 14.2, math.sin(b) * 14.2, 18.4), 2.2, PALE, h=1.7, bevel=0.2)
        for s in (-1, 1):
            spiral(k, (s * 5.7, -9.05, 10.2), 1.5, turns=2.3, w=0.36, facing=(s * 0.55, -1, 0), depth=0.3)
        temple_tree(k)
    k.ball((0, 16.0, 8.6), 1.2, EMBER, sub=1, squash=(0.9, 0.9, 1.2), crease=20)
    lions(k, 7.6, 3.9, 2.3, 780)
    rubble(k, 8, 27, 24, (0.9, 3.0), keep=lambda x, y: (abs(x) > 11 or y < -9) and math.hypot(x, y - 25) > 18.5)


@grows
def temple_tree(k):
    """Up through the dome, its roots down over the walls."""
    k.tube([(0.5, 0.5, 2), (0.2, 0.8, 12), (1.6, 0.4, 22), (3.0, 0.6, 31), (3.4, 0.2, 37)], [3.4, 2.5, 2.3, 2.0, 1.2], TIMBER, seg=10)
    for i, (x, y, z, s) in enumerate(((3, 0, 42.5, 8.0), (-4.5, 2.5, 38, 6.0), (10.5, -2, 38, 6.4), (4, -7.5, 37.5, 5.6), (5, 7.5, 38, 5.8), (-1, -3, 43, 5.2), (9.5, 4.5, 42, 4.8), (13.5, 1.5, 33, 3.9))):
        k.foliage((x, y, z), s, LEAF, 1.6, squash=(1.1, 1.1, 0.82), seed=i)
    for i in range(7):
        a = 0.2 + i * 0.86
        r = 10.0
        k.tube([(math.cos(a) * 5.5, math.sin(a) * 5.5, 30), (math.cos(a) * r, math.sin(a) * r, 24.5), (math.cos(a) * (r + 0.8), math.sin(a) * (r + 0.8), 17), (math.cos(a) * (r + 1.0), math.sin(a) * (r + 1.0), 9 + 4 * rnd(i, 7))], [0.7, 0.75, 0.6, 0.25], TIMBER, seg=6)
        ivy(k, [(math.cos(a + 0.2) * r, math.sin(a + 0.2) * r, 26), (math.cos(a + 0.2) * (r + 0.5), math.sin(a + 0.2) * (r + 0.5), 11 + 7 * rnd(i, 8))], 1.3, i)


def gate(k):
    """A ring of stone stood on its edge, to walk through."""
    n = 26
    R, c = 6.2, 4.4
    for i in range(n):
        a = -math.pi / 2 + 2 * math.pi * (i + 0.5) / n
        z = c + math.sin(a) * R
        if z < -1.6 or i in (15, 16):
            continue
        with k.frame((math.cos(a) * R, 0, z), rot(y=90 - math.degrees(a)) @ rot(x=(rnd(i, 1) - 0.5) * 4)):
            k.box((0, (rnd(i, 2) - 0.5) * 0.14, 0), (1.56, 2.1, 2.0 + 0.22 * (i % 2)), PALE if i % 3 else PALE_DARK, bevel=0.13, wonk=0.05)
    # A line of light runs up both its sides and round the Kindlers' mark in every fourth stone, as thin as a finger: cut, not painted on.
    for s in (-1, 1):
        for first, last in ((3, 14), (18, 23)):
            path = []
            for q in range((last - first) * 8 + 1):
                i = first + q / 8
                a = -math.pi / 2 + 2 * math.pi * i / n
                wave = 0.34 * math.sin(math.pi * i / 2)
                path.append((math.cos(a) * (R + wave), s * 1.115, c + math.sin(a) * (R + wave)))
            thread(k, path, 0.055, (0, s, 0))
        for i in (5, 9, 13, 19, 23):
            a = -math.pi / 2 + 2 * math.pi * i / n
            wave = -0.42 * math.sin(math.pi * i / 2)
            spiral(k, (math.cos(a) * (R + wave), s * 1.1, c + math.sin(a) * (R + wave)), 0.36, turns=2.1, w=0.085, facing=(0, s, 0), depth=0.04)
    for s in (-1, 1):
        k.box((s * 6.4, 0, -0.2), (3.4, 3.6, 3.2), PALE_DARK, bevel=0.25, wonk=0.1, taper=(0.86, 0.8))
        k.box((s * 6.9, -2.2, 0.0), (1.8, 1.2, 1.7), RUBBLE, bevel=0.2, wonk=0.1, r=rot(z=14 * s, y=6))
        ivy(k, [(s * 6.2, 0.6, 8.6), (s * 7.1, 0.7, 6), (s * 7.2, 0.9, 1.5)], 0.7, s)
    k.box((4.2, -3.8, 0.4), (2.0, 1.6, 1.6), PALE, r=rot(x=22, y=16, z=33), bevel=0.14, wonk=0.06)  # the two that fell
    k.box((2.8, -5.4, 0.25), (1.8, 1.6, 1.5), PALE, r=rot(x=-14, y=30, z=80), bevel=0.14, wonk=0.06)
    for i in range(9):
        k.lathe([(0.7, -0.3), (0.68, 0.06), (0.5, 0.11)], RUBBLE, at=(0.5 * math.sin(i * 2.1), -5.6 + i * 1.4, 0), seg=8, squash=(1.2, 0.8), wonk=0.09, r=rot(z=i * 47))
    lions(k, 4.4, -7.2, 1.55, 2600)
    rubble(k, 5, 10.5, 9, (0.4, 1.2), keep=lambda x, y: abs(x) > 2.6 and y > -4)


def head(k):
    """The great head of a sleeper, a fifth of it in the ground, laid down where its statue fell."""
    y = 10.2
    seat(k, 0, y, 5.0, h=0.2)
    k.carved('sleeping-face', (0, y, 0), 6.0, STATUE, 9000, sink=2.7)
    top = dais(k, 3.4, steps=2, blocks=14)
    altar(k, top)
    ivy(k, [(-4.6, y + 1.5, 8.6), (-6.2, y + 0.6, 5.6), (-6.7, y - 0.6, 2.0)], 1.0, 1)
    rubble(k, 5, 12, 14, (0.5, 1.5), keep=lambda x, q: abs(x) > 3 or q > 0)


def king(k):
    """A crowned head that has come down whole: it leans, and its neck is in the ground."""
    y = 8.4
    seat(k, 0, y, 3.0, h=0.2)
    k.carved('king-head', (0.4, y, 0), 5.6, STATUE, 7500, r=rot(y=-7, z=9), sink=2.0)
    top = dais(k, 3.4, steps=2, blocks=14)
    altar(k, top)
    ivy(k, [(2.4, y + 1.6, 9.2), (3.2, y + 1.4, 6.2), (3.4, y + 0.9, 2.2)], 0.9, 3)
    rubble(k, 5, 11, 14, (0.5, 1.5), keep=lambda x, q: abs(x) > 3 or q > 0)


def spirit(k):
    """What the oldest forests grew to watch over them: an antlered elder of living root, sitting."""
    y = 7.6
    seat(k, 0, y, 3.6, h=0.25)
    k.carved('forest-spirit', (0, y, 0.1), 5.2, ROOT, 9500, sink=0.3)
    altar(k, 0.05)
    for i in range(7):
        a = 0.5 + i * 0.36
        k.tube([(math.cos(a) * 2.8, y + math.sin(a) * 2.6, 0.9), (math.cos(a) * 4.6, y + math.sin(a) * 4.4, 0.35 + 0.3 * rnd(i, 5)), (math.cos(a) * 6.6, y + math.sin(a) * 6.0, -0.7)], [0.5, 0.36, 0.12], ROOT, seg=7)
    ivy(k, [(-2.2, y + 1.8, 7.2), (-2.9, y + 1.9, 4.6), (-3.2, y + 1.7, 1.6)], 0.8, 4)
    rubble(k, 5, 10, 9, (0.4, 1.2), keep=lambda x, q: abs(x) > 3 or q > 0)


def skull(k):
    """A dragon's skull where it fell, picked clean: the way to the living one."""
    y = 9.4
    seat(k, 0, y, 3.4, h=0.12)
    k.carved('dragon-skull', (0, y, 0), 5.4, SKULL, 8000, r=rot(z=-6), sink=0.5)
    for i, (x, q, h, lean) in enumerate(((-6.4, 9.5, 5.6, 1.9), (-7.0, 13.4, 6.4, 2.2), (6.8, 11.6, 6.0, -2.0), (6.6, 15.4, 5.2, -1.8), (-6.2, 17.0, 4.6, 1.6))):
        k.tube([(x, q, -1.6), (x * 1.12, q + 0.3, h * 0.45), (x + lean * 0.5, q + 0.5, h * 0.85), (x + lean * 1.5, q + 0.5, h)], [0.62, 0.5, 0.36, 0.12], SKULL, seg=8)
    rubble(k, 5, 11, 10, (0.4, 1.2), mat=BONE, keep=lambda x, q: abs(x) > 3 or q > 0)


def owl(k):
    """A small roadside shrine: an owl on its post, and a bowl of embers before it."""
    y = 4.4
    seat(k, 0, y, 1.9, h=0.5, fine=True)
    k.carved('owl-pillar', (0, y, 0.45), 3.3, STATUE, 6000, sink=0.1, fine=True)
    k.carved('owl-pillar', (0, y, 0.45), 3.3, STATUE, 420, sink=0.1, fused=True, solid=False).far_only = True
    for s in (-1, 1):
        k.box((s * 2.2, y + 0.4, 0.2), (1.1, 1.3, 1.5), PALE_DARK, bevel=0.1, wonk=0.05, fine=True)
        k.lathe([(0.12, 0.9), (0.46, 1.02), (0.52, 1.3), (0.42, 1.3), (0.34, 1.16), (0.05, 1.12)], PALE, at=(s * 2.2, y + 0.4, 0), seg=12, fine=True)
        k.ball((s * 2.2, y + 0.4, 1.32), 0.26, EMBER, sub=1, squash=(1, 1, 1.1), crease=20)
    rubble(k, 3.4, 7, 8, (0.3, 0.8), keep=lambda x, q: abs(x) > 2.4 or q > 0)


def lions(k, x, y, scale, tris):
    """A pair of keepers, one either side of the way in, each on its block."""
    for s in (-1, 1):
        w = scale * 1.12
        k.box((s * x, y, 0.45 - FOOT / 2), (w, scale * 1.75, 0.9 + FOOT), PALE_DARK, bevel=0.12, wonk=0.04)
        k.carved('guardian-lion', (s * x, y, 0.88), scale, STATUE, tris, r=rot(z=s * 5))


def waypost(k):
    """The Hearth-keepers' own mark on a road: a roofed lantern on a cairn, a bench, ribbons for the ones still out, and two lines of small flags."""
    ROPE = Mat('#C9A56A', '#8C6B3C', drift=0.3, patch=(0.3, 0.8), skin='bark')
    IRON = Mat('#4A4038', '#2E2723', '#5E4E40', drift=0.3, patch=(0.5, 0.6), skin='iron')
    TEAL, SUN = Mat('#3F8F9A', '#2C6673', '#69B0B0', drift=0.2, skin='cloth'), Mat('#EBB23A', '#B97F24', '#F4C95C', drift=0.2, skin='cloth')
    GLOW = Mat('#FFC56B', '#FFA94A', glow=0.9, when=pk.NIGHT)
    # Laid flags to stand on, a ring round one in the middle.
    k.lathe([(1.0, -0.8), (0.98, 0.2), (0.9, 0.26)], RUBBLE, seg=9, wonk=0.06)
    for i in range(9):
        a = i * TAU_9 + 0.1 * rnd(i, 3)
        with k.frame((math.cos(a) * 1.85, math.sin(a) * 1.85, -0.28), rot(z=math.degrees(a))):
            k.box((0, 0, 0), (1.34 + 0.3 * rnd(i, 5), 1.16 + 0.12 * rnd(i, 6), 0.92 + 0.1 * rnd(i, 7)), RUBBLE, bevel=0.07, wonk=0.07, r=rot(x=4 * (rnd(i, 8) - 0.5), y=5 * (rnd(i, 9) - 0.5)))
    with k.frame((0, 3.1, 0)):
        # The cairn: one stone laid on two, each carried here by somebody.
        for row, (n, out, z, size) in enumerate(((8, 1.12, 0.12, 0.62), (7, 0.92, 0.72, 0.52), (6, 0.68, 1.2, 0.44), (4, 0.42, 1.58, 0.36))):
            for i in range(n):
                a = 2 * math.pi * (i + 0.5 * (row % 2)) / n + 0.25 * (rnd(row, i, 2) - 0.5)
                k.ball((math.cos(a) * out, math.sin(a) * out, z), size * (0.9 + 0.25 * rnd(row, i, 4)), RUBBLE, sub=2, squash=(1.05, 1.0, 0.68), lump=0.28, R=rot(z=360 * rnd(row, i, 6), x=16 * (rnd(row, i, 7) - 0.5)))
        k.ball((0, 0, 0.7), 0.9, RUBBLE, sub=1, squash=(1, 1, 1.05))
        # The post: a trunk with its knots left on, bound where the arm meets it.
        path = [(0, 0, 0.6), (0.07, 0.02, 2.4), (0.05, 0, 4), (-0.06, -0.06, 5.6), (-0.12, -0.1, 7.4), (0.0, -0.32, 8.7), (0.05, -0.5, 9.6)]
        k.tube(path, [0.42, 0.37, 0.39, 0.33, 0.34, 0.29, 0.28], TIMBER, seg=9)
        for x, y, z, r in ((0.3, -0.12, 3.2, 0.15), (-0.32, -0.1, 4.9, 0.13), (0.2, 0.18, 6.4, 0.14)):
            k.ball((x, y, z), r, TIMBER, sub=1, squash=(1, 1, 1.5))
        for z, x, y in ((7.0, -0.11, -0.09), (7.12, -0.11, -0.09), (7.24, -0.12, -0.1), (5.42, -0.05, -0.05), (5.54, -0.05, -0.06), (2.5, 0.07, 0.02), (2.62, 0.07, 0.02), (2.74, 0.07, 0.02)):
            k.lathe([(0.35, z - 0.07), (0.41, z), (0.35, z + 0.07)], ROPE, at=(x, y, 0), seg=9)
        k.tube([(-0.1, 0.4, 7.05), (-0.1, -0.7, 7.5), (-0.05, -1.8, 8.02), (0, -2.55, 8.2), (0, -3.0, 8.62)], [0.17, 0.17, 0.14, 0.11, 0.05], TIMBER, seg=7)
        k.tube([(-0.08, -0.15, 5.6), (-0.1, -0.75, 6.3), (-0.06, -1.5, 7.72)], [0.12, 0.13, 0.09], TIMBER, seg=6)
        # The lantern: six posts of iron round paper, under a hat of its own.
        k.tube([(0, -2.5, 8.2), (0, -2.5, 7.55)], 0.035, IRON, seg=5)
        with k.frame((0, -2.5, 0)):
            k.lathe([(0.1, 4.92), (0.4, 5.06), (0.66, 5.16), (0.68, 5.28), (0.52, 5.34)], TIMBER, seg=6)
            k.lathe([(0.4, 5.3), (0.5, 5.75), (0.42, 6.25)], GLOW, seg=6)
            for i in range(6):
                a = i * math.pi / 3
                k.tube([(math.cos(a) * 0.5, math.sin(a) * 0.5, 5.28), (math.cos(a) * 0.58, math.sin(a) * 0.58, 5.75), (math.cos(a) * 0.5, math.sin(a) * 0.5, 6.3)], 0.04, IRON, seg=4)
            k.lathe([(0.55, 5.72), (0.6, 5.76), (0.55, 5.8)], IRON, seg=6)
            k.sheet(lambda u, v: (math.cos(-u * 2 * math.pi) * (1.12 * (1 - v) ** 1.35 + 0.07) * (1 + 0.1 * abs(math.cos(u * 6 * math.pi)) * (1 - v)), math.sin(-u * 2 * math.pi) * (1.12 * (1 - v) ** 1.35 + 0.07) * (1 + 0.1 * abs(math.cos(u * 6 * math.pi)) * (1 - v)), 6.2 + 1.2 * v + 0.16 * (1 - v) ** 4 * abs(math.cos(u * 6 * math.pi))), 24, 6, CLOTH, thick=0.05, crease=35)
            k.ball((0, 0, 7.46), 0.13, IRON, sub=1)
            k.tube([(0, 0, 4.95), (0, 0, 4.72)], 0.03, ROPE, seg=4)
            k.lathe([(0.03, 4.74), (0.09, 4.62), (0.12, 4.2)], CLOTH, seg=6, wind=lambda p: 0.3 * min(1, max(0, (4.74 - p[2]) / 0.5)))
        # A roof over the post: four sides of thatch, thick at the eaves, that sweep up at the corners.
        eave = lambda w, v: 0.42 * abs(w) ** 2.6 * (1 - v) ** 2
        for q in range(4):
            with k.frame((0.02, -0.5, 9.5), rot(z=90 * q)):
                for low, (v0, v1, lift) in enumerate(((0.0, 0.56, 0.0), (0.36, 1.0, 0.13))):  # two courses, the upper over the lower
                    k.sheet(lambda u, t, v0=v0, v1=v1, lift=lift: (lambda v, w: (w * 2.15 * (1 - v) * (1 + 0.1 * abs(w) ** 3), -2.15 * (1 - v) + 0.05 * n3((u * 9, q, low), 1.7) * (t < 0.1), 2.0 * v ** 1.35 + eave(w, v) + lift - 0.07 * rnd(q, low, round(u * 12)) * (t < 0.1)))(v0 + (v1 - v0) * t, 2 * u - 1), 12, 5, THATCH, thick=0.2, crease=30)
            k.tube([(0.02 + sx * 2.3 * (1 - v), -0.5 + sy * 2.3 * (1 - v), 9.72 + 2.0 * v ** 1.35 + 0.42 * (1 - v) ** 2) for sx, sy in [((1, 1), (-1, 1), (-1, -1), (1, -1))[q]] for v in (0, 0.25, 0.5, 0.75, 1)], [0.07, 0.1, 0.1, 0.1, 0.09], ROPE, seg=5)
        k.lathe([(0.24, 11.35), (0.36, 11.55), (0.2, 11.75), (0.12, 12.0), (0.2, 12.2), (0.05, 12.8)], TIMBER, at=(0.02, -0.5, 0), seg=8)
        # Ribbons, tied on by travellers: long, split at the end, each blown its own way.
        for i in range(13):
            a = -1.57 + (i - 6) * 0.36
            z, l, half = 8.95 - 0.16 * (i % 3), 2.2 + 2.0 * rnd(i, 4), 0.13 + 0.05 * rnd(i, 9)
            m = (CLOTH, CREAM, TEAL, SUN)[(i * 3) % 4]
            c, s, w = math.cos(a), math.sin(a), rnd(i, 11) * 6
            def hang(u, v, c=c, s=s, z=z, l=l, w=w, half=half):
                v = v * (1 - 0.12 * (1 - abs(2 * u - 1)) * (v > 0.99))
                out, side = 0.42 + 0.9 * v ** 0.75 + 0.12 * math.sin(v * 7 + w) * v, (2 * u - 1) * half * (1 + 0.3 * v) + 0.13 * math.sin(v * 5 + w * 2) * v
                return (c * out - s * side, s * out + c * side, z - l * v)
            k.sheet(hang, 2, 9, m, thick=0.02, crease=80, wind=lambda p, z=z, l=l: 0.75 * min(1, max(0, (z - p[2]) / l)))
        # Two lines of small flags, from under the eaves to a stake either side.
        for side in (-1, 1):
            top, foot = Vector((side * 0.3, -0.4, 9.2)), Vector((side * 4.7, -0.9, 3.1))
            k.tube([(foot.x + side * 0.1, foot.y, -1.2), (foot.x + side * 0.06, foot.y, 1.2), (foot.x - side * 0.02, foot.y, 3.4)], [0.13, 0.11, 0.08], TIMBER, seg=6)
            k.lathe([(0.1, 3.0), (0.14, 3.08), (0.1, 3.16)], ROPE, at=(foot.x, foot.y, 0), seg=6)
            along = lambda t: top.lerp(foot, t) - Vector((0, 0, 1.15 * 4 * t * (1 - t)))
            k.tube([tuple(along(t / 10)) for t in range(11)], 0.022, ROPE, seg=4)
            for i in range(9):
                t0, m = 0.1 + i * 0.088, (SUN, TEAL, CREAM, CLOTH)[(i + (side > 0)) % 4]
                h = 0.62 + 0.1 * rnd(side, i)
                def flag(u, v, t0=t0, h=h, i=i):
                    p = along(t0 + 0.062 * u)
                    return (p.x, p.y - 0.07 * math.sin(v * 4 + i) * v + 0.04 * math.sin(u * 6 + i) * v, p.z - h * v * (1 - 0.18 * (1 - abs(2 * u - 1)) * (v > 0.99)))
                k.sheet(flag, 2, 3, m, thick=0.015, crease=80, wind=lambda p, t0=t0, h=h: 0.45 * min(1, max(0, (along(t0 + 0.03).z - p[2]) / h)))
    # The bench, and a pack with its blanket that somebody means to come back for.
    with k.frame((2.75, 1.7, 0), rot(z=-28)):
        k.box((0, 0, 0.66), (0.72, 2.6, 0.15), TIMBER, bevel=0.05, wonk=0.03)
        for y in (-0.9, 0.9):
            k.box((0, y, 0.22), (0.52, 0.3, 0.76), RUBBLE, bevel=0.07, wonk=0.04)
    LEATHER = Mat('#8A6A3E', '#5A4228', drift=0.4, patch=(0.4, 0.6), skin='cloth')
    with k.frame((-1.95, 1.9, 0.18), rot(z=24, x=-8)):
        k.ball((0, 0, 0.42), 0.44, LEATHER, sub=2, squash=(1, 0.72, 1.08), lump=0.14)
        k.ball((0, -0.12, 0.72), 0.34, LEATHER, sub=2, squash=(1.05, 0.8, 0.5), lump=0.1)
        k.tube([(-0.52, 0, 0.98), (0, 0.02, 1.02), (0.52, 0, 0.98)], [0.17, 0.19, 0.17], TEAL, seg=10)
        for x in (-0.24, 0.24):
            k.tube([(x, -0.34, 0.1), (x, -0.36, 0.5), (x, -0.22, 0.95), (x, 0.0, 1.22), (x, 0.2, 0.98)], 0.03, IRON, seg=4)
    rubble(k, 3, 5.5, 8, (0.25, 0.7), keep=lambda x, y: abs(x) > 1.6)


def shard(k, at, h, r, lean=(0, 0), z=0, mat=OBSIDIAN, sides=5, sink=3.0):
    """A blade of black glass: faceted, hard edged, broken to a slant at the tip."""
    x, y = at
    V, F = [], []
    rows = ((-sink, 1.12), (0, 1.0), (h * 0.34, 0.86), (h * 0.7, 0.55), (h, 0.1))
    for i, (zz, q) in enumerate(rows):
        t = max(0, zz) / h
        for j in range(sides):
            a = 2 * math.pi * j / sides + z
            w = q * r * (0.8 + 0.4 * rnd(k.count, i, j))
            V.append((x + lean[0] * t ** 1.3 + math.cos(a) * w, y + lean[1] * t ** 1.3 + math.sin(a) * w * 0.8, zz + (rnd(k.count, j, 9) * h * 0.12 if i == 4 else rnd(k.count, i, j, 4) * r * 0.5)))
    for i in range(len(rows) - 1):
        for j in range(sides):
            l = (j + 1) % sides
            F += [(i * sides + j, i * sides + l, (i + 1) * sides + l), (i * sides + j, (i + 1) * sides + l, (i + 1) * sides + j)]
    F.append(tuple((len(rows) - 1) * sides + j for j in range(sides)))
    k.add(V, F, mat, crease=12)


def seam(k, path, w, mat=CRACK):
    """A crack that burns: a jagged ribbon a little proud of what it runs over."""
    k.tube(path, [(w * (0.4 + 0.9 * rnd(k.count, i, 3)) if 0 < i < len(path) - 1 else 0.03) for i in range(len(path))], mat, seg=4, crease=10)


def lair(k):
    """The Blight Heart: a crown of black glass round a bare floor, ribs of something the dragon ate, and chains that held it."""
    # The horizon's mark: five great blades that lean together over the north of the floor.
    for i, (x, y, h, r, lx, ly) in enumerate(((0, 47, 92, 8.5, -3, -13), (-15, 43, 66, 6.6, 7, -10), (16, 44, 72, 7.0, -8, -11), (-29, 36, 44, 5.4, 9, -8), (30, 35, 40, 5.4, -10, -7))):
        shard(k, (x, y), h, r, (lx, ly), z=i * 0.7, sides=6, sink=6)
        a = math.atan2(-y, -x)
        px, py = x + math.cos(a) * r * 0.84, y + math.sin(a) * r * 0.74
        seam(k, [(px + lx * (t ** 1.3) + 1.1 * math.sin(j * 2.3 + i), py + ly * (t ** 1.3) + r * 0.62 * t, h * t) for j, t in enumerate((0.0, 0.08, 0.17, 0.25, 0.36, 0.47, 0.58))], 0.75)
    # The ring: smaller blades all round, open to the south-west where the road from home comes in.
    n = 34
    for i in range(n):
        a = 2 * math.pi * i / n
        gap = math.atan2(math.sin(a + math.pi / 2), math.cos(a + math.pi / 2))
        if abs(gap) < 0.42:
            continue
        r = 33 + 7 * rnd(i, 1)
        h = 7 + 19 * rnd(i, 2) ** 1.6
        x, y = math.cos(a) * r, math.sin(a) * r
        shard(k, (x, y), h, 1.6 + h * 0.09, (-math.cos(a) * h * (0.1 + 0.2 * rnd(i, 3)), -math.sin(a) * h * (0.1 + 0.2 * rnd(i, 3))), z=i)
        if i % 2:
            shard(k, (x + 3.2 * math.sin(i), y + 3.2 * math.cos(i)), h * 0.45, 1.3, (0, 0), z=i * 2)
        if i % 3 == 0:
            q = r - 1.6 - h * 0.08
            seam(k, [(math.cos(a) * (q - j * 0.12 * h * 0.2), math.sin(a) * (q - j * 0.12 * h * 0.2), h * t) for j, t in enumerate((0, 0.12, 0.24, 0.36, 0.5))], 0.34)
    # The way in: two leaning blades for a gate.
    for s in (-1, 1):
        shard(k, (s * 11.5, -36), 27, 3.4, (-s * 6.5, 2), z=s)
        seam(k, [(s * (9.0 - 1.2 * j), -37.6 + 0.3 * j, 27 * t) for j, t in enumerate((0, 0.13, 0.27, 0.4))], 0.45)
    # Ribs, a row of them, half round the west side.
    for i in range(7):
        y = -17 + i * 6.6
        s = 1 - 0.09 * abs(i - 2.5)
        k.tube([(-31, y, -3), (-30.5, y + 0.6, 6 * s), (-27.5, y + 1.2, 13 * s), (-22.6, y + 1.7, 17.6 * s), (-17.6, y + 2.0, 18.6 * s)], [1.5 * s, 1.35 * s, 1.1 * s, 0.8 * s, 0.2], BONE, seg=7)
    for i in range(9):
        k.ball((-31.5 + 0.4 * math.sin(i), -20 + i * 5.4, 0.7), 1.7, BONE, sub=1, squash=(1.2, 0.9, 0.9), lump=0.2)
    # Chains from the great blades to the ground, thick as a man.
    for (ax, ay, az), (bx, by) in (((-9, 34, 45), (-20, 15)), ((9, 34, 48), (21, 14)), ((-1, 35, 60), (28, -6))):
        m = int(math.dist((ax, ay, az), (bx, by, 0)) / 2.5)
        for i in range(m):
            t = (i + 0.5) / m
            p = Vector((ax + (bx - ax) * t, ay + (by - ay) * t, az * (1 - t) - 9 * math.sin(math.pi * t)))
            t2 = t + 0.01
            q = Vector((ax + (bx - ax) * t2, ay + (by - ay) * t2, az * (1 - t2) - 9 * math.sin(math.pi * t2)))
            R = (q - p).to_track_quat('X', 'Z').to_matrix() @ rot(x=90 * (i % 2))
            with k.frame(tuple(p), R):
                k.tube([(1.55 * math.cos(b), 0.82 * math.sin(b), 0) for b in [j * math.pi / 5 for j in range(10)]], 0.34, IRON, seg=5, closed=True)
        shard(k, (bx, by), 4.5, 2.0, (0, 0))
    # Dead trees, black, leaning in.
    for i, (x, y, h) in enumerate(((25, -23, 15), (-22, -29, 12), (33, 8, 13), (-14, -34, 10), (21, -31, 9), (37, -13, 11))):
        a = math.atan2(-y, -x)
        c, s = math.cos(a), math.sin(a)
        k.tube([(x, y, -1.5), (x + c * 0.6, y + s * 0.6, h * 0.3), (x + c * 0.2, y + s * 0.2, h * 0.6), (x + c * 1.8, y + s * 1.8, h)], [0.95, 0.66, 0.48, 0.1], IRON, seg=6)
        for j in range(5):
            b = a + (j - 2) * 1.2
            z = h * (0.42 + 0.1 * j)
            k.tube([(x + c * 0.4, y + s * 0.4, z), (x + math.cos(b) * h * 0.2, y + math.sin(b) * h * 0.2, z + h * 0.1), (x + math.cos(b) * h * 0.34, y + math.sin(b) * h * 0.34, z + h * 0.24)], [0.34, 0.24, 0.05], IRON, seg=5)
    # The heart over it all.
    k.ball((-2.5, 30, 80), 4.2, VIOLET, sub=1, squash=(0.8, 0.8, 1.5), crease=20)
    for i in range(6):
        a = i * 1.05
        shard_at = (-2.5 + math.cos(a) * 9, 30 + math.sin(a) * 9)
        with k.frame((shard_at[0], shard_at[1], 77 + 3 * math.sin(i * 2)), rot(x=20 * i, y=30 * i)):
            shard(k, (0, 0), 5, 1.5, (0, 0), sink=2)


TURF = Mat('#BFE063', '#8FBF4A', '#DDE67C', drift=0.6, patch=(2.2, 0.8), stone=0.0, skin='moss')
EARTH = Mat('#A98662', '#6B5140', '#C49A6C', drift=0.6, patch=(1.8, 0.8), stone=0.35, skin='cliff')
LOFT = (40.0, 11.6, 0.56)  # how high its grass lies, how far out the middle of it is, and half the gap in it, radians


def crumb(k, at, r, seed, R=None, squash=(1, 1, 1), sod=False, deep=1.35, tris=150, hangs=True):
    """A piece of the hill as it broke off: flat faces that meet in edges, narrowing to where it tore; and with its own `sod`, a mat of turf thicker than a hand
    that hangs over its edge in rags, and roots out of its underside. (A ball with a ball of turf in it was an acorn.)"""
    d = lambda i: rnd(seed, i, 77)
    faces = [((0, 0, 1), 0.6)]
    for i in range(8):
        a, up = 2 * math.pi * (i + 0.7 * d(i)) / 8, -0.5 + 0.55 * d(i + 20)
        faces.append(((math.cos(a), math.sin(a), up), 0.74 + 0.26 * d(i + 40)))
    for i in range(4):
        a = 2 * math.pi * (i + d(i + 60)) / 4
        faces.append(((math.cos(a) * 0.55, math.sin(a) * 0.55, -1), deep * (0.72 + 0.3 * d(i + 80))))
    faces = [(Vector(n).normalized(), h) for n, h in faces]

    def out(way):
        """How far the rock goes that way: to the nearest face, its edges worn a little."""
        q = sorted(h / max(1e-3, n.dot(way)) for n, h in faces if n.dot(way) > 0.05) + [9.0, 99.0]
        return q[0] - 0.05 * max(0.0, 1 - (q[1] - q[0]) / 0.09)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4 if r > 2.2 else 3, radius=1.0)
    for v in bm.verts:
        w = v.co.normalized()
        q = r * out(w) * (1 + 0.05 * n3(w * 2.6, 1.0, seed))
        v.co = Vector((w.x * q * squash[0], w.y * q * squash[1], w.z * q * squash[2]))
    me = bpy.data.meshes.new('crumb')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('crumb', me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio, m.use_collapse_triangulate = min(1.0, tris / len(me.polygons)), True
    bm = bmesh.new()
    bm.from_mesh(Kit._applied(ob))
    bpy.data.objects.remove(ob)
    M = R or Matrix.Identity(3)
    k.add_bm(bm, EARTH, at, M, crease=24)
    if not sod:
        return
    n, V, F = 15 if hangs else 12, [], []
    rows = ((0.0, 0.12), (0.62, 0.11), (1.03, 0.02), (1.09, -0.12), (1.0, None))
    for j, (t, h) in enumerate(rows):
        for i in range(n):
            a = 2 * math.pi * i / n
            w = Vector((math.cos(a), math.sin(a), 0.62)).normalized()
            rim = out(w) * w  # where its flat top ends
            rag = 0.2 + 0.32 * d(200 + i) + (0.35 if d(240 + i) > 0.8 else 0)
            z = rim.z + (h if h is not None else (-rag if j == 4 else -rag * 0.7))
            bump = 0.05 * n3((math.cos(a) * t * 3, math.sin(a) * t * 3, seed), 1.0, 3) if j < 3 else 0
            z = (0.6 + h + bump) if j < 2 else z
            wide = t * (1 + 0.04 * math.sin(i * 2.4 + seed))
            V.append((rim.x * wide * r * squash[0], rim.y * wide * r * squash[1], z * r * squash[2]))
    for j in range(len(rows) - 1):
        for i in range(n):
            q = (i + 1) % n
            F.append((j * n + i, j * n + q, (j + 1) * n + q, (j + 1) * n + i))
    V = [tuple(M @ Vector(v) + Vector(at)) for v in V]
    F = [f[::-1] for f in F]
    k.add(V, F, TURF, crease=70, solid=False)
    for i in range(4 if hangs else 0):
        a, l = 2 * math.pi * d(300 + i), r * (0.7 + 0.9 * d(310 + i))
        x, y, z = math.cos(a) * r * 0.45, math.sin(a) * r * 0.45, -r * 0.55 * squash[2]
        way = [(x, y, z), (x * 1.3, y * 1.2, z - l * 0.4), (x * 1.1 + 0.2 * r * (d(320 + i) - 0.5), y * 1.3, z - l)]
        k.tube([tuple(M @ Vector(p) + Vector(at)) for p in way], [0.055 * r, 0.035 * r, 0.01 * r], ROOT, seg=4, solid=False, fine=True)


def loft(k):
    """A hill's head, torn off and hanging over where it stood: a crescent of turf and rock with a well of rising air through
    its middle, open toward the Hearth. What broke off with it hangs under it still."""
    top, mid, gap = LOFT
    lobes = []
    n = 13
    for i in range(n):
        a = -math.pi / 2 + gap + (2 * math.pi - 2 * gap) * (i / (n - 1))
        j = rnd(i, 3) if abs(i - 6) > 1 else 0.3  # level where its keepers' stone lies
        lobes.append((a, j, 4.5 + 2.6 * rnd(i, 4), 9 + 17 * j * (0.5 + 0.5 * math.sin((i / (n - 1)) * math.pi))))

    def rock():
        for a, j, r, deep in lobes:
            c, s = math.cos(a), math.sin(a)
            m = mid + 1.6 * (rnd(a, 9) - 0.3)
            k.tube([(c * m, s * m, top - 0.4 + 1.6 * j), (c * m, s * m, top - 3.2), (c * (m + 0.4), s * (m + 0.4), top - deep * 0.42), (c * (m - 0.2), s * (m - 0.2), top - deep * 0.75), (c * (m - 0.7), s * (m - 0.7), top - deep)],
                   [r * 0.98, r, r * 0.8, r * 0.42, 0.35], EARTH, seg=9)
            for q in range(2):
                b, w = a + 0.34 * (q - 0.5), mid + (2.8 if q else -2.2)
                k.tube([(math.cos(b) * w, math.sin(b) * w, top - 2.5), (math.cos(b) * w, math.sin(b) * w, top - 5 - deep * 0.3 * (0.6 + rnd(i, q, a)))], [2.4, 0.3], EARTH, seg=6)
    k.sculpt(rock, 0.55, 3900, EARTH, wear=0.75, wear_size=3.4, soften=1, courses=(2.6, 0.34))

    def turf():
        for a, j, r, _ in lobes:
            c, s = math.cos(a), math.sin(a)
            m = mid + 1.6 * (rnd(a, 9) - 0.3)
            h = top + 1.6 * j
            k.lathe([(r * 0.92, h - 2.6), (r + 0.55, h - 1.3), (r + 0.3, h - 0.25), (r * 0.6, h + 0.1), (0.1, h + 0.25)], TURF, at=(c * m, s * m, 0), seg=14)
    k.sculpt(turf, 0.5, 2600, TURF, wear=0.22, wear_size=2.4, soften=3,
             carve=lambda p, n: -0.9 * smooth(0.35, -0.4, n[2]) * (0.5 + 0.5 * math.sin(math.atan2(p[1], p[0]) * 31 + 3 * n3(p, 0.4))))

    # What held it to the ground, torn through.
    for i in range(26):
        a, _, r, deep = lobes[int(rnd(i, 21) * n) % n]
        b, w = a + (rnd(i, 22) - 0.5) * 0.4, mid + (rnd(i, 23) - 0.5) * 7
        x, y, z, l = math.cos(b) * w, math.sin(b) * w, top - 2.4 - deep * 0.35, 5 + 8 * rnd(i, 24)
        d = (rnd(i, 25) - 0.5) * 3
        k.tube([(x, y, z), (x + d * 0.3, y - d * 0.2, z - l * 0.35), (x - d * 0.2, y + d * 0.4, z - l * 0.7), (x + d * 0.6, y + d * 0.2, z - l)], [0.34, 0.26, 0.17, 0.05], ROOT, seg=5, solid=False)
    # Its crumbs, hung where they came off.
    for i in range(15):
        z = 5 + 29 * (i + rnd(i, 31)) / 15
        a, w, r = i * 2.4 + rnd(i, 32), 9.5 + 7 * rnd(i, 33), 0.7 + 1.9 * rnd(i, 34) ** 2 + z * 0.018
        x, y = math.cos(a) * w, math.sin(a) * w
        if y < 0 and abs(x) < 5.5:
            x += 7 if x >= 0 else -7
        crumb(k, (x, y, z), r, i + 1, R=rot(x=(rnd(i, 35) - 0.5) * 34, y=(rnd(i, 36) - 0.5) * 34, z=360 * rnd(i, 37)), sod=r > 1.15, tris=170 if r > 1.6 else 80)
    # The hole it left: slabs of the ground heaved up round the Kindlers' floor, whose mark drives the wind.
    for i in range(17):
        a = -math.pi / 2 + 0.42 + (2 * math.pi - 0.84) * (i / 16)
        c, s, h = math.cos(a), math.sin(a), 2.2 + 3.4 * rnd(i, 41)
        w = 12.4 + 2.6 * rnd(i, 42)
        lean = rot(z=math.degrees(a) - 90) @ rot(x=-(26 + 18 * rnd(i, 45)), y=(rnd(i, 46) - 0.5) * 24)
        crumb(k, (c * w, s * w, h * 0.42 - 0.2), 1.0, i + 101, R=lean, squash=(2.1 + 1.1 * rnd(i, 43), 1.15 + 0.5 * rnd(i, 44), h * 0.62 + 1.2), sod=True, deep=1.1, tris=120, hangs=False)
    dais(k, 5.2, steps=2)
    # Their watch on it, at the back of the turf: two horns that cup a light, one broken.
    y = mid + 0.6
    horn(k, (-4.4, y, top - 0.6), (-1.5, y - 0.4, top + 13), (-3.6, 0.6, 0), 1.35, 0.5)
    horn(k, (4.4, y, top - 0.6), (4.7, y + 0.1, top + 6.4), (1.6, 0.4, 0), 1.35, 0.95)
    k.lathe([(2.5, top - 0.2), (2.45, top + 0.98), (2.1, top + 1.16), (0.1, top + 1.2)], PALE, at=(0, y, 0), seg=16)
    k.ball((0, y + 0.3, top + 7.8), 1.25, EMBER, sub=1, squash=(0.85, 0.85, 1.3), crease=20)
    loft_green(k)


@grows
def loft_green(k):
    top, mid, _ = LOFT
    for i, (a, w, r) in enumerate(((2.72, 14.6, 4.6), (2.95, 16, 3.4), (2.5, 16, 3.2), (0.62, 13.6, 2.6))):
        k.foliage((math.cos(a) * w, math.sin(a) * w, top + 3 + r * 1.35), r, LEAF, 1.3, squash=(1.15, 1.1, 0.8), seed=i + 60)


IVORY = Mat('#E6DCC6', '#A08E74', '#F2E3C0', drift=0.35, patch=(2.8, 0.7), stone=0.45, skin='plaster')
HEART = Mat('#8FFFEA', '#3FC9D8', drift=0.0, glow=1.0, when=pk.NIGHT)
BACK = ((0, -17, 12.4), (0, -9, 16.4), (0, 0, 17.8), (0, 9, 16.4), (0, 17, 12), (0, 24, 6.8), (0, 30, 2.4), (0, 35, -1.4))


def along(path, t):
    """A place on a line through points, smoothly, and which way it runs there."""
    n = len(path) - 1
    i = min(n - 1, int(t * n))
    u = t * n - i
    p = [Vector(path[max(0, min(n, i + q))]) for q in (-1, 0, 1, 2)]
    at = 0.5 * (2 * p[1] + (p[2] - p[0]) * u + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * u * u + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * u ** 3)
    way = 0.5 * ((p[2] - p[0]) + 2 * (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * u + 3 * (3 * p[1] - p[0] - 3 * p[2] + p[3]) * u * u)
    return at, way.normalized()


def whale(k):
    """What is left of a whale that swam in the sky, where it came down: its jaws a gate toward the Hearth, its ribs a hall, and the heart
    that never quite stopped still hanging in it."""
    def bent(path, rad, seg, n=3):
        """A bone through points with no corner in it."""
        m = (len(path) - 1) * n
        wide = [Vector((*(r if isinstance(r, tuple) else (r, r)), 0)) for r in rad]
        k.tube([tuple(along(path, q / m)[0]) for q in range(m + 1)], [tuple(along(wide, q / m)[0][:2]) for q in range(m + 1)], IVORY, seg=seg)

    t, i = 0.0, 0
    while t < 0.985:
        c, way = along(BACK, t)
        r = 1.35 * (1 - 0.7 * t ** 1.5)
        turn = rot(x=math.degrees(math.atan2(way.z, way.y)))
        k.cyl(tuple(c - way * r * 0.72), r * 0.92, r * 1.44, IVORY, r1=r * 0.92, seg=11, r=turn @ rot(x=-90), crease=50)
        up = turn @ Vector((0, 0.35, 1))
        k.tube([tuple(c + up * r * 0.6), tuple(c + up * r * 1.7 + way * r * 0.3), tuple(c + up * r * (2.7 + 0.5 * rnd(i, 1)) + way * r * 0.9)], [(r * 0.24, r * 0.75), (r * 0.2, r * 0.6), (r * 0.1, r * 0.3)], IVORY, seg=6)
        for sg in (-1, 1):
            k.tube([tuple(c + Vector((sg * r * 0.7, 0, 0))), tuple(c + Vector((sg * r * 2.0, 0, -0.15 * r)) + way * r * 0.2)], [(r * 0.5, r * 0.2), (r * 0.26, r * 0.1)], IVORY, seg=6)
        t += r * 1.62 / 57
        i += 1
    for i in range(9):
        y = -13 + 3.25 * i
        c, _ = along(BACK, max(0.03, min(0.97, (y + 17) / 52 * 0.98)))
        z = c.z
        w = 8.4 + 3.2 * math.sin(math.pi * (i + 0.6) / 9.2)
        for sg in (-1, 1):
            j = rnd(i, sg, 7) - 0.5
            path = [(sg * 0.7, y, z - 0.3), (sg * w * 0.5, y - 0.5, z * 0.985), (sg * w * 0.88, y - 1.0 + j, z * 0.78), (sg * w, y - 1.2 + j, z * 0.48), (sg * w * 0.93, y - 0.8, z * 0.2), (sg * w * 0.74, y - 0.2, -2.4)]
            rad = [(0.46, 0.7), (0.5, 0.82), (0.5, 0.86), (0.46, 0.8), (0.4, 0.7), (0.32, 0.5)]
            if (i, sg) in ((3, 1), (7, -1)):  # snapped; what broke off lies under it
                path, rad = path[:3] + [tuple(Vector(path[2]).lerp(Vector(path[3]), 0.55))], rad[:3] + [(0.3, 0.5)]
                k.tube([(sg * w * 1.12, y + 2.4, 0.35), (sg * w * 1.05, y - 1, 1.0), (sg * w * 0.86, y - 4.2, 0.5)], [(0.34, 0.6), (0.46, 0.76), (0.2, 0.3)], IVORY, seg=8)
            bent(path, rad, 8)

    def head():
        k.ball((0, -19.5, 9.6), 5.2, IVORY, sub=3, squash=(1.12, 0.95, 0.86))
        k.ball((0, -16.4, 11.6), 2.8, IVORY, sub=2, squash=(1, 1.2, 0.9))
        for sg in (-1, 1):
            k.tube([(sg * 4.2, -19, 9.4), (sg * 6.6, -18.4, 7.6), (sg * 7.4, -16.8, 5.2)], [1.9, 1.6, 1.1], IVORY, seg=9)
            k.tube([(sg * 2.6, -21, 10.2), (sg * 2.7, -27, 10.6), (sg * 2.0, -33, 9.0), (sg * 0.9, -39, 5.6)], [2.3, 1.9, 1.35, 0.6], IVORY, seg=9)
        k.tube([(0, -20, 11.6), (0, -27, 11.8), (0, -33, 9.8), (0, -39.4, 5.7)], [2.4, 1.7, 1.1, 0.5], IVORY, seg=9)
    eyes = [Vector((sg * 6.0, -21.6, 9.4)) for sg in (-1, 1)]
    k.sculpt(head, 0.34, 4200, IVORY, wear=0.22, wear_size=2.6, soften=2,
             carve=lambda p, _n: -1.5 * max(0.0, 1 - min((Vector(p) - e).length for e in eyes) / 2.3) ** 0.7 - 0.4 * smooth(0.5, 0.0, abs(p[0])) * smooth(-24, -27, p[1]))
    for sg in (-1, 1):
        bent([(sg * 7.2, -16.4, 4.6), (sg * 9.6, -21, 2.2), (sg * 10.2, -27, 1.3), (sg * 8.4, -34, 1.5), (sg * 4.2, -39.4, 2.7), (sg * 3.0, -40.6, 4.2)], [(0.9, 1.5), (0.95, 1.6), (0.85, 1.3), (0.7, 1.0), (0.5, 0.65), (0.2, 0.22)], 10)
        # A flipper laid out on the ground, its fingers spread.
        bent([(sg * 9.4, -12.6, 7.4), (sg * 14.5, -10.6, 3.0), (sg * 18, -9, 0.7)], [(1.2, 0.9), (0.8, 0.62), (0.85, 0.5)], 8)
        for q in range(4):
            a = 0.5 + 0.28 * q
            bent([(sg * 18, -9, 0.6), (sg * (18 + 4.4 * math.sin(a + 0.5)), -9 + 4.4 * math.cos(a + 0.5), 0.55), (sg * (18 + (8.6 - q) * math.sin(a + 0.25)), -9 + (8.6 - q) * math.cos(a + 0.25), 0.1)], [0.46, 0.38, 0.14], 6, 2)
    k.ball((0, 0, 9.2), 1.5, HEART, sub=1, squash=(0.8, 0.8, 1.35), crease=20)
    k.ball((0, 0, 9.2), 0.7, HEART, sub=1, squash=(2.6, 0.5, 0.7), crease=20)
    rubble(k, 13, 25, 16, (0.5, 1.6), mat=BONE, keep=lambda x, y: abs(x) > 12)


# kind: (build, near triangles are what it builds, far triangles, seed, occlusion reach)
KINDS = {
    'whale': (whale, 1700, 67, 9), 'loft': (loft, 1700, 61, 10),
    'shrine': (shrine, 1050, 3, 5), 'spire': (spire, 1350, 5, 9), 'circle': (circle, 1350, 7, 9),
    'eldertree': (eldertree, 1700, 11, 10), 'beacon': (beacon, 1350, 13, 9), 'bridge': (bridge, 1650, 17, 9),
    'guardian': (guardian, 1500, 19, 9), 'temple': (temple, 1700, 23, 9), 'gate': (gate, 675, 29, 4),
    'head': (head, 750, 31, 4), 'king': (king, 700, 43, 4), 'spirit': (spirit, 750, 47, 4), 'skull': (skull, 750, 53, 4), 'owl': (owl, 640, 59, 3),
    'waypost': (waypost, 630, 37, 3), 'lair': (lair, 1700, 41, 10),
}


def main():
    afar, argv = '--far' in sys.argv, [a for a in sys.argv[1:] if a != '--far']
    kind, out = argv[0], argv[1]
    build, far, seed, reach = KINDS[kind]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Kit(seed)
    build(k)
    everything = k.parts
    k.parts = [p for p in everything if not getattr(p, 'far_only', False)]
    near = k.arrays(reach=reach, rays=48, seat=2.2)
    k.parts = everything
    hull = k.hull(0.4 if near[0][:, 2].max() > 30 else 0.22, 700)
    pk.from_afar(k)
    # What is small beside the whole would only be thinned to splinters.
    least = 3.4 if near[0][:, 2].max() > 30 else 1.3
    k.parts = [p for p in k.parts if np.ptp(p.V, axis=0).max() > least or p.mat.glow > 0 or p.V[:, 2].max() > 0.93 * near[0][:, 2].max()]
    simple = pk.decimated(k.arrays(reach=reach, rays=24, seat=2.2), far)
    pk.write_glb(out, [('near', *near), ('far', *simple)], hull, laid=False)
    pk.pack(out)
    pk.report(out, len(near[5]), len(near[0]))
    print(f'far: {len(simple[5])} triangles, {len(simple[0])} vertices')
    if len(argv) > 2:
        cam = [tuple(float(q) for q in a.split(',')) for a in argv[3:5]]
        pk.preview(argv[2], simple if afar else near, *(cam or [None, None]))


if __name__ == '__main__':
    main()
