"""The kit every place in Crafty is built with: the Hearth's buildings (build-building.py) and the landmarks of the wild
(build-landmark.py). Run by those two with Blender's Python module (`bpy`), never on its own.

A Kit gathers painted parts. Crisp parts (hewn timber, laid stone, shingles) are made one by one; weathered masses (a
statue, a root, an eroded pillar) are gathered as closed solids and fused by `sculpt`: a voxel remesh rounds every joint,
noise wears the surface, and a decimation spends the triangles where the form turns. `arrays` then gives the whole model
smooth normals with creases kept, bakes occlusion by casting rays from every corner, paints it into the vertex colour as
cool shade rather than black, and writes a small quantised GLB.

What the vertex carries (render/placeNodeMaterial.ts reads it, and nothing else does):
  COLOR_0  rgb the painted albedo with the baked shade in it, a the baked occlusion on its own
  _FX      x which photographed surface it wears (LAYER, the low four bits) and how much it is stone (it takes moss,
           snow and wear, the high four), y how strongly it gives light,
           z how far it moves in the wind, w when it gives light (0 always, a quarter as the Hearth burns, a half only at night, 1 only when relit)
  _LOC     (the village alone) metres in the part's own frame, x along its grain: where the photograph is laid. A landmark's
           weathered stone is laid by its place in the model.

Blender is Z-up and a front faces -Y; the file is written Y-up with the front facing +Z. The origin is the ground.
"""
import json
import math
import os
import struct
import subprocess

import bpy  # first: bpy puts bmesh and mathutils on the path
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ALWAYS, HEARTH, NIGHT, RELIT = 0.0, 0.25, 0.5, 1.0
# The strips' order (bake-place-surfaces.py LAYERS); render/placeNodeMaterial.ts says how each is laid.
LAYER = {'wood': 0, 'plaster': 1, 'rock': 2, 'cliff': 3, 'bark': 4, 'cloth': 5, 'iron': 6, 'moss': 7, 'gravel': 8, 'dark': 9, 'plain': 15}


def srgb(hexstr):
    """A painted sRGB hex colour as linear RGB."""
    h = hexstr.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def n3(p, k=1.0, o=0.0):
    """Smooth noise, about -1 to 1."""
    return noise.noise(Vector((p[0] * k + o, p[1] * k + o * 1.7 + 3.1, p[2] * k - o * 0.6 + 7.7)))


def rnd(*key):
    """A repeatable random number, 0 to 1, from a key of numbers."""
    h = 2166136261
    for k in key:
        for b in struct.pack('<d', float(k)):
            h = ((h ^ b) * 16777619) & 0xFFFFFFFF
    h ^= h >> 15
    h = (h * 0x2545F491) & 0xFFFFFFFF
    return (h ^ (h >> 13)) / 4294967295


def rot(x=0, y=0, z=0):
    """Degrees about each axis, x first."""
    return (Matrix.Rotation(math.radians(z), 3, 'Z') @ Matrix.Rotation(math.radians(y), 3, 'Y') @ Matrix.Rotation(math.radians(x), 3, 'X'))


class Mat:
    """A painted material. `tone` and `deep` are its light and dark; `drift` how far one part's tone strays from the
    next's; `patch` (metres, amount) the brush-size variation over one surface; `grain` an axis streaks run along."""

    def __init__(self, tone, deep=None, warm=None, drift=0.5, patch=(1.4, 0.5), grain=None, stone=0.0, glow=0.0, when=ALWAYS, wind=0.0, foot=0.0, skin='plain'):
        self.tone = srgb(tone)
        self.deep = srgb(deep) if deep else self.tone * np.array([0.55, 0.56, 0.66])
        self.warm = srgb(warm) if warm else self.tone
        self.drift, self.patch, self.grain = drift, patch, grain
        self.stone, self.glow, self.when, self.wind, self.foot = stone, glow, when, wind, foot
        self.surface = (LAYER[skin] + 16 * round(stone * 15)) / 255

    def paint(self, p, tint):
        k = 1 / self.patch[0]
        q = [p[0] * k, p[1] * k, p[2] * k]
        if self.grain is not None:
            for i in range(3):
                q[i] *= 0.18 if i == self.grain else 4.0
        t = 0.5 + 0.5 * n3(q, 1.0, tint * 40) * 1.6 * self.patch[1] + (tint - 0.5) * self.drift
        t = min(1.0, max(0.0, 0.18 + t * 0.82))
        c = self.deep + (self.tone - self.deep) * t
        w = max(0.0, n3(p, 0.6 * k, 11 + tint * 17)) * 0.8
        c = c + (self.warm - c) * w * 0.7
        return c


class Part:
    def __init__(self, V, F, mat, tint, crease=35, glow=None, wind=None, colour=None, solid=True, loc=None, soft=None, fine=False):
        self.V = np.asarray(V, float)
        self.soft, self.fine = soft, fine  # soft: its normals as given; fine: too small to be seen from a way off
        self.loc = self.V if loc is None else np.asarray(loc, float)
        self.F = F
        self.mat, self.tint, self.crease = mat, tint, crease
        self.glow, self.wind, self.colour, self.solid = glow, wind, colour, solid


class Kit:
    def __init__(self, seed=1):
        self.parts = []
        self.seed = seed
        self.count = 0
        self.at = (Matrix.Identity(3), Vector((0, 0, 0)))  # the frame new parts are placed in
        self.solids = None  # while sculpting: the closed solids to fuse

    # Frames ------------------------------------------------------------------------------------------------------------
    def frame(self, at=(0, 0, 0), r=None):
        """Place what follows in a frame: `with kit.frame((x, y, z), rot(z=30)): ...`"""
        kit = self

        class F:
            def __enter__(self):
                self.old = kit.at
                R, T = kit.at
                kit.at = (R @ (r or Matrix.Identity(3)), R @ Vector(at) + T)

            def __exit__(self, *_):
                kit.at = self.old
        return F()

    def rng(self, *key):
        return rnd(self.seed, self.count, *key)

    def add(self, V, F, mat, tint=None, grain=None, loc=None, **kw):
        """A part. `loc` is where each vertex lies on its photograph (metres, x along the grain); without one it is the
        vertex's own place, turned so that x runs along `grain` and z out of the face."""
        R, T = self.at
        A = np.array(R)
        V = np.asarray(V, float)
        self.count += 1
        if loc is None:
            loc = V
            if grain is not None:
                g = np.asarray(grain, float)
                g = g / np.linalg.norm(g)
                f = F[0]
                n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
                n = n - g * (n @ g)
                n = n / max(np.linalg.norm(n), 1e-9)
                loc = np.stack([V @ g, V @ np.cross(n, g), V @ n], 1)
        loc = np.asarray(loc, float) + np.array([self.rng(0.7), self.rng(0.71), self.rng(0.72)]) * 5.0
        kw['loc'] = loc
        V = V @ A.T + np.array(T)
        if np.linalg.det(A) < 0:
            F = [f[::-1] for f in F]
        part = Part(V, [tuple(f) for f in F], mat, self.rng(0.3) if tint is None else tint, **kw)
        (self.parts if self.solids is None else self.solids).append(part)
        return part

    def add_bm(self, bm, mat, at=(0, 0, 0), r=None, tint=None, **kw):
        bm.verts.index_update()
        R = r or Matrix.Identity(3)
        own = np.array([tuple(v.co) for v in bm.verts])
        kw.setdefault('loc', own[:, np.argsort(-np.ptp(own, axis=0), kind='stable')])  # the grain runs its longest way
        V = [tuple(R @ v.co + Vector(at)) for v in bm.verts]
        F = [tuple(v.index for v in f.verts) for f in bm.faces]
        bm.free()
        return self.add(V, F, mat, tint, **kw)

    # Crisp parts -------------------------------------------------------------------------------------------------------
    def box(self, at, size, mat, r=None, bevel=0.03, taper=(1, 1), wonk=0.0, tint=None, cuts=0, **kw):
        """A box centred at `at`; `taper` scales its top, `wonk` (metres) shifts each corner a little, as hewn things are."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        s = self.count + 1
        for i, v in enumerate(bm.verts):
            top = v.co.z > 0
            v.co = Vector((v.co.x * size[0] * (taper[0] if top else 1), v.co.y * size[1] * (taper[1] if top else 1), v.co.z * size[2]))
            if wonk:
                v.co += Vector([(rnd(self.seed, s, i, j) - 0.5) * 2 * wonk for j in range(3)])
        if cuts:
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
        elif bevel > 0:
            bmesh.ops.bevel(bm, geom=bm.verts[:] + bm.edges[:], offset=min(bevel, 0.45 * min(size)), segments=1, affect='EDGES', profile=0.5, clamp_overlap=True)
        return self.add_bm(bm, mat, at, r, tint, **{'crease': 50 if bevel > 0 and not cuts else 30, **kw})

    def beam(self, a, b, w, mat, h=None, bevel=0.03, **kw):
        """A squared timber from a to b, w wide and h deep."""
        a, b = Vector(a), Vector(b)
        d = b - a
        x = d.normalized()
        up = Vector((0, 0, 1)) if abs(x.z) < 0.95 else Vector((0, 1, 0))
        y = up.cross(x).normalized()
        z = x.cross(y)
        R = Matrix((x, y, z)).transposed()
        return self.box(tuple((a + b) / 2), (d.length, w, h or w), mat, r=R, bevel=bevel, **kw)

    def cyl(self, at, r0, h, mat, r1=None, seg=12, r=None, caps=True, **kw):
        """A round post or drum standing on `at`, r0 at the foot and r1 at the head."""
        r1 = r0 if r1 is None else r1
        return self.lathe([(r0, 0), (r1, h)], mat, at=at, seg=seg, r=r, caps=caps, **kw)

    def lathe(self, prof, mat, at=(0, 0, 0), seg=16, r=None, caps=True, squash=(1, 1), wonk=0.0, **kw):
        """A profile [(radius, z)] turned about z."""
        V, F = [], []
        s = self.count
        for i, (rad, z) in enumerate(prof):
            for j in range(seg):
                a = 2 * math.pi * j / seg
                q = rad * (1 + wonk * (rnd(s, i, j, 5) - 0.5) * 2)
                V.append((q * math.cos(a) * squash[0], q * math.sin(a) * squash[1], z))
        for i in range(len(prof) - 1):
            for j in range(seg):
                k = (j + 1) % seg
                F.append((i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j))
        if caps:
            F.append(tuple(range(seg))[::-1])
            F.append(tuple((len(prof) - 1) * seg + j for j in range(seg)))
        if max(z for _, z in prof) - min(z for _, z in prof) > 0.5 * max(q for q, _ in prof):  # a post or a drum: unrolled
            mean = sum(q for q, _ in prof) / len(prof)
            run = [0.0]
            for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
                run.append(run[-1] + math.hypot(r1 - r0, z1 - z0))
            kw.setdefault('loc', [(run[i], mean * 2 * math.pi * min(j, seg - j) / seg, 0) for i in range(len(prof)) for j in range(seg)])
        R = np.array(r or Matrix.Identity(3))
        V = np.array(V) @ R.T + np.array(at)
        return self.add(V, F, mat, **kw)

    def tube(self, path, radii, mat, seg=8, closed=False, caps=True, profile=None, twist=0.0, **kw):
        """A tube swept along `path` ([x, y, z]...), its radius from `radii` (a number, a list, or [(rx, ry)...]);
        `profile` is a list of (x, y) in place of a circle."""
        P = [Vector(p) for p in path]
        n = len(P)
        if not isinstance(radii, (list, tuple)):
            radii = [radii] * n
        prof = profile or [(math.cos(2 * math.pi * j / seg), math.sin(2 * math.pi * j / seg)) for j in range(seg)]
        m = len(prof)
        V, F, L = [], [], []
        up = None
        run = 0.0
        girth = 2 * math.pi * sum(max(q) if isinstance(q, (list, tuple)) else q for q in radii) / len(radii)
        for i in range(n):
            run += (P[i] - P[i - 1]).length if i else 0.0
            L += [(run, girth * min(j, m - j) / m, 0) for j in range(m)]
            a = P[(i - 1) % n] if closed or i > 0 else P[i]
            b = P[(i + 1) % n] if closed or i < n - 1 else P[i]
            t = (b - a).normalized()
            if up is None:
                up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0))
            x = (up - t * up.dot(t)).normalized()
            y = t.cross(x)
            up = x
            rr = radii[i] if isinstance(radii[i], (list, tuple)) else (radii[i], radii[i])
            tw = twist * i / max(1, n - 1)
            for px, py in prof:
                qx, qy = px * math.cos(tw) - py * math.sin(tw), px * math.sin(tw) + py * math.cos(tw)
                V.append(tuple(P[i] + x * qx * rr[0] + y * qy * rr[1]))
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            for j in range(m):
                l = (j + 1) % m
                F.append((i * m + j, i * m + l, k * m + l, k * m + j))
        if caps and not closed:
            F.append(tuple(range(m))[::-1])
            F.append(tuple((n - 1) * m + j for j in range(m)))
        return self.add(V, F, mat, **{'crease': 40, 'loc': L, **kw})

    def ball(self, at, r, mat, sub=2, squash=(1, 1, 1), lump=0.0, R=None, **kw):
        """A round lump: `lump` pushes its surface about by that share of its radius."""
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        s = self.count * 3.7
        for v in bm.verts:
            k = r * (1 + lump * n3(v.co, 1.3, s))
            v.co = Vector((v.co.x * k * squash[0], v.co.y * k * squash[1], v.co.z * k * squash[2]))
        return self.add_bm(bm, mat, at, R, **{'crease': 80 if sub > 1 else 60, **kw})

    def foliage(self, at, r, mat, leaf, squash=(1, 1, 0.8), thick=2.6, seed=0):
        """A mass of leaves `r` across its half: a dark heart, and over it leaves of `leaf` metres that each stand a little
        their own way, lit as the round they make up. From a way off the heart alone is drawn, in the leaves' colour."""
        dark = Mat('#000000', drift=0.2, patch=mat.patch, wind=mat.wind)
        dark.tone, dark.deep, dark.warm, dark.surface = mat.deep * 0.95, mat.deep * 0.6, mat.tone * 0.5, mat.surface
        heart = self.ball(at, r * 0.88, dark, sub=2 if thick > 2 else 1, squash=squash, lump=0.35)
        heart.from_afar = mat
        n = int(thick * (r / leaf) ** 2 * 5)
        V, F, S = [], [], []
        c = np.array(at, float)
        sq = np.array(squash, float)
        for i in range(n):
            z = 1 - 2 * (i + 0.5) / n
            a = i * 2.399963 + rnd(seed, i, 1)
            q = math.sqrt(max(0, 1 - z * z))
            d = np.array([q * math.cos(a), q * math.sin(a), z])
            out = d / sq
            out /= np.linalg.norm(out)
            lump = 1 + 0.35 * n3(d, 1.3, (self.count - 1) * 3.7)  # the heart's own lumps
            p = c + d * sq * r * (0.86 * lump + 0.2 * rnd(seed, i, 2))
            # It hangs out and down from the mass, turned about its stalk.
            side = np.cross(out, [0.3 * (rnd(seed, i, 3) - 0.5), 0.3 * (rnd(seed, i, 4) - 0.5), 1.0])
            side /= max(np.linalg.norm(side), 1e-6)
            fall = np.cross(side, out)
            t = (rnd(seed, i, 5) - 0.5) * 2.6
            along = fall * -math.cos(t) + side * math.sin(t) + out * (0.25 + 0.5 * rnd(seed, i, 6))
            along /= np.linalg.norm(along)
            wide = np.cross(along, out)
            wide /= max(np.linalg.norm(wide), 1e-6)
            up = np.cross(wide, along)
            s = leaf * (0.7 + 0.6 * rnd(seed, i, 7))
            o = len(V)
            V += [p, p + along * s * 0.45 + wide * s * 0.34 + up * s * 0.06, p + along * s, p + along * s * 0.45 - wide * s * 0.34 + up * s * 0.06]
            F += [(o, o + 1, o + 2), (o, o + 2, o + 3), (o + 2, o + 1, o), (o + 3, o + 2, o)]
            nn = out * 0.75 + np.array([0, 0, 0.35]) + up * 0.25 * np.sign(up @ out)
            S += [nn / np.linalg.norm(nn)] * 4
        lit = Mat('#000000', wind=mat.wind, patch=(leaf * 0.8, 1.0))
        lit.tone, lit.deep, lit.warm, lit.drift, lit.surface = mat.tone * 1.12, mat.deep * 1.15, mat.warm * 1.1, 0.3, mat.surface
        return self.add(V, F, lit, crease=179, soft=np.array(S), fine=True, solid=False)

    def sheet(self, f, nu, nv, mat, thick=0.0, **kw):
        """A surface f(u, v) -> (x, y, z), u and v 0 to 1, facing its u x v side; `thick` gives it a back and edges."""
        g = np.array([[f(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)], float)
        V = [tuple(g[i, j]) for i in range(nu + 1) for j in range(nv + 1)]
        idx = lambda i, j: i * (nv + 1) + j
        F = [(idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)) for i in range(nu) for j in range(nv)]
        if thick:
            du = np.gradient(g, axis=0)
            dv = np.gradient(g, axis=1)
            N = np.cross(du, dv)
            N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
            b = g - N * thick
            o = len(V)
            V += [tuple(b[i, j]) for i in range(nu + 1) for j in range(nv + 1)]
            F += [(o + idx(i, j), o + idx(i, j + 1), o + idx(i + 1, j + 1), o + idx(i + 1, j)) for i in range(nu) for j in range(nv)]
            rim = [idx(i, 0) for i in range(nu)] + [idx(nu, j) for j in range(nv)] + [idx(i, nv) for i in range(nu, 0, -1)] + [idx(0, j) for j in range(nv, 0, -1)]
            for a, c in zip(rim, rim[1:] + rim[:1]):
                F.append((a, o + a, o + c, c))
        return self.add(V, F, mat, **kw)

    # Weathered masses --------------------------------------------------------------------------------------------------
    def sculpt(self, build, voxel, tris, mat, wear=0.0, wear_size=2.0, soften=2, courses=None, carve=None, tint=0.5, **kw):
        """Fuse the closed solids `build()` makes into one worn mass of about `tris` triangles. `wear` (metres) is how far
        noise of `wear_size` metres moves the surface; `courses` (height, depth) cuts soft joints every `height` metres;
        `carve(p, n) -> metres` moves the surface out along its normal (in for less than 0)."""
        self.solids = []
        build()
        solids, self.solids = self.solids, None
        V, F, o = [], [], 0
        for s in solids:
            V.append(s.V)
            F += [tuple(i + o for i in f) for f in s.F]
            o += len(s.V)
        me = bpy.data.meshes.new('solid')
        me.from_pydata(np.concatenate(V).tolist(), [], F)
        ob = bpy.data.objects.new('solid', me)
        bpy.context.scene.collection.objects.link(ob)
        m = ob.modifiers.new('r', 'REMESH')
        m.mode, m.voxel_size, m.use_smooth_shade = 'VOXEL', voxel, True
        if soften:
            m = ob.modifiers.new('s', 'SMOOTH')
            m.iterations, m.factor = soften, 0.5
        me2 = self._applied(ob)
        nv = len(me2.vertices)
        co = np.empty(nv * 3)
        no = np.empty(nv * 3)
        me2.vertices.foreach_get('co', co)
        me2.vertices.foreach_get('normal', no)
        co, no = co.reshape(-1, 3), no.reshape(-1, 3)
        for i in range(nv):
            p, n = co[i], no[i]
            d = 0.0
            if wear:
                d += wear * (n3(p, 1 / wear_size, 5) + 0.45 * n3(p, 2.6 / wear_size, 9))
            if courses:
                h, dep = courses
                z = p[2] / h + 0.12 * n3(p, 0.35 / h, 3)
                f = abs(z - round(z)) * h
                d -= dep * (1 - smooth(0.0, 0.9 * voxel + 0.05, f)) * (1 - abs(n[2]))
            if carve:
                d += carve(p, n)
            co[i] = p + n * d
        me2.vertices.foreach_set('co', co.ravel())
        me2.update()
        ob2 = bpy.data.objects.new('worn', me2)
        bpy.context.scene.collection.objects.link(ob2)
        me2.calc_loop_triangles()
        have = len(me2.loop_triangles)
        if have > tris:
            m = ob2.modifiers.new('d', 'DECIMATE')
            m.ratio = tris / have
        me3 = self._applied(ob2)
        V = [tuple(v.co) for v in me3.vertices]
        F = [tuple(p.vertices) for p in me3.polygons]
        for ob_ in (ob, ob2):
            bpy.data.objects.remove(ob_)
        old, self.at = self.at, (Matrix.Identity(3), Vector((0, 0, 0)))  # the solids were placed in the frame already
        part = self.add(V, F, mat, tint, **{'crease': 55, **kw})
        self.at = old
        return part

    def carved(self, shape, at, scale, mat, tris, r=None, sink=0.0, fused=False, drape=None, **kw):
        """A carved thing from scripts/art/shapes/<shape>.npz (2.2 m high, on its base, looking along -Y), `scale` times as
        big, `sink` metres of it in the ground, thinned to `tris` triangles. The light still falls on it as on the fine one:
        it keeps the fine shape's normals and the dark of its hollows. `drape(p, n)` says how far out it stands at a place of
        the shape and which way it faces there then. `fused` closes it over what is carved deep first: a few
        hundred triangles would all go inside."""
        d = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shapes', shape + '.npz'))
        V, N, dark = d['v'] / 10000, d['n'] / 127, d['dark'] / 255
        me = bpy.data.meshes.new(shape)
        me.from_pydata(V.tolist(), [], d['f'].tolist())
        ob = bpy.data.objects.new(shape, me)
        bpy.context.scene.collection.objects.link(ob)
        have = len(d['f'])
        if fused:
            m = ob.modifiers.new('r', 'REMESH')
            m.mode, m.voxel_size = 'VOXEL', 0.05
            whole = self._applied(ob)
            whole.calc_loop_triangles()
            have = len(whole.loop_triangles)
        m = ob.modifiers.new('d', 'DECIMATE')
        m.ratio, m.use_collapse_triangulate = min(1.0, tris / have), True
        me2 = self._applied(ob)
        bpy.data.objects.remove(ob)
        tree = KDTree(len(V))
        for i, p in enumerate(V):
            tree.insert(p, i)
        tree.balance()
        own = np.array([tuple(v.co) for v in me2.vertices])
        near = [tree.find(p)[1] for p in own]
        faces = N[near]
        if drape:
            for i, p in enumerate(own):
                out, n = drape(p, faces[i])
                own[i], faces[i] = p + faces[i] * out, n
        R = r or Matrix.Identity(3)
        T = Vector(at) - Vector((0, 0, sink))
        part = self.add([tuple(R @ (Vector(p) * scale) + T) for p in own], [tuple(p.vertices) for p in me2.polygons], mat, 0.5, crease=180, **kw)
        turn = np.array(self.at[0]) @ np.array(R)
        part.soft = faces @ turn.T
        hollow = {tuple(np.round(p, 4)): dark[i] for p, i in zip(part.V, near)}
        part.colour = lambda p, n: mat.paint(p, 0.5) * (0.12 + 0.88 * hollow.get(tuple(np.round(p, 4)), 1.0))
        return part

    def hull(self, voxel, tris):
        """What the player bumps into: the solid parts fused and simplified, as (positions, triangles). Leaves, cloth and
        lights are walked through; so is anything smaller than a step."""
        V, F, o = [], [], 0
        for s in self.parts:
            if s.mat.glow > 0 or s.mat.wind > 0 or s.wind is not None or not s.solid or np.ptp(s.V, axis=0).max() < 1.1:
                continue
            V.append(s.V)
            F += [tuple(i + o for i in f) for f in s.F]
            o += len(s.V)
        me = bpy.data.meshes.new('hull')
        me.from_pydata(np.concatenate(V).tolist(), [], F)
        ob = bpy.data.objects.new('hull', me)
        bpy.context.scene.collection.objects.link(ob)
        m = ob.modifiers.new('r', 'REMESH')
        m.mode, m.voxel_size = 'VOXEL', voxel
        me2 = self._applied(ob)
        me2.calc_loop_triangles()
        have = len(me2.loop_triangles)
        ob2 = bpy.data.objects.new('hull2', me2)
        bpy.context.scene.collection.objects.link(ob2)
        m = ob2.modifiers.new('d', 'DECIMATE')
        m.ratio = min(1.0, tris / have)
        m.use_collapse_triangulate = True
        me3 = self._applied(ob2)
        for ob_ in (ob, ob2):
            bpy.data.objects.remove(ob_)
        return np.array([tuple(v.co) for v in me3.vertices]), np.array([tuple(p.vertices) for p in me3.polygons])

    @staticmethod
    def _applied(ob):
        dg = bpy.context.evaluated_depsgraph_get()
        dg.update()
        return bpy.data.meshes.new_from_object(ob.evaluated_get(dg))

    # Finish ------------------------------------------------------------------------------------------------------------
    def arrays(self, ground=True, rays=40, reach=4.0, shade=(0.50, 0.53, 0.68), ao_power=1.0, seat=1.2):
        """The model as arrays: position, normal, colour (linear, with the shade in it), occlusion, fx and the index."""
        tris, owner, loc = [], [], []
        V, o = [], 0
        for k, part in enumerate(self.parts):
            V.append(part.V)
            loc.append(part.loc)
            for f in part.F:
                for i in range(1, len(f) - 1):
                    tris.append((f[0] + o, f[i] + o, f[i + 1] + o))
                    owner.append(k)
            o += len(part.V)
        V, loc = np.concatenate(V), np.concatenate(loc)
        T = np.array(tris)
        owner = np.array(owner)
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        area = np.linalg.norm(fn, axis=1)
        keep = area > 1e-9
        T, owner, fn, area = T[keep], owner[keep], fn[keep], area[keep]
        un = fn / area[:, None]
        # Smoothing groups: round each vertex, faces that meet across an edge flatter than the part's crease share a normal.
        around = [[] for _ in range(len(V))]
        for t in range(len(T)):
            for j in range(3):
                around[T[t, j]].append((t, j))
        cos_of = [math.cos(math.radians(p.crease)) for p in self.parts]
        P, N, K, at, idx = [], [], [], [], np.empty_like(T)
        for v, fan in enumerate(around):
            if not fan:
                continue
            lead = {t: t for t, _ in fan}

            def find(t):
                while lead[t] != t:
                    t = lead[t]
                return t
            spokes = {}
            for t, j in fan:
                for w in (T[t, (j + 1) % 3], T[t, (j + 2) % 3]):
                    if w in spokes:
                        u = spokes[w]
                        if un[u] @ un[t] >= cos_of[owner[t]]:
                            lead[find(u)] = find(t)
                    else:
                        spokes[w] = t
            made = {}
            for t, j in fan:
                g = find(t)
                if g not in made:
                    s = np.zeros(3)
                    for u, _ in fan:
                        if find(u) == g:
                            s += fn[u]
                    l = np.linalg.norm(s)
                    made[g] = len(P)
                    P.append(V[v]); N.append(s / l if l > 1e-12 else un[t]); K.append(owner[t]); at.append(v)
                idx[t, j] = made[g]
        P, N = np.array(P), np.array(N)
        o = 0
        for part in self.parts:
            if part.soft is not None:
                mine = [i for i, v in enumerate(at) if o <= v < o + len(part.V)]
                N[mine] = part.soft[[at[i] - o for i in mine]]
            o += len(part.V)
        # Occlusion: rays over each corner's hemisphere, against the model and the ground it stands on.
        VV, TT = V.tolist(), T.tolist()
        if ground:
            g = len(VV)
            r = float(np.abs(V[:, :2]).max()) * 2 + 10
            VV += [(-r, -r, 0), (r, -r, 0), (r, r, 0), (-r, r, 0)]
            TT += [(g, g + 1, g + 2), (g, g + 2, g + 3)]
        tree = BVHTree.FromPolygons(VV, TT)
        dirs = []
        for i in range(rays):
            z = math.sqrt(1 - (i + 0.5) / rays)
            a = i * 2.399963
            s = math.sqrt(1 - z * z)
            dirs.append((s * math.cos(a), s * math.sin(a), z))
        ao = np.empty(len(P))
        for i in range(len(P)):
            n = Vector(N[i])
            x = n.orthogonal().normalized()
            y = n.cross(x)
            org = Vector(P[i]) + n * 0.03
            hit = 0.0
            for dx, dy, dz in dirs:
                h = tree.ray_cast(org, x * dx + y * dy + n * dz, reach)
                if h[0] is not None:
                    hit += 1 - 0.75 * h[3] / reach
            ao[i] = (1 - hit / rays) ** ao_power
        C = np.empty((len(P), 3))
        FX = np.zeros((len(P), 7))
        FX[:, 4:] = loc[at]
        tone = np.array(shade)
        for i in range(len(P)):
            part = self.parts[K[i]]
            m = part.mat
            c = part.colour(P[i], N[i]) if part.colour else m.paint(P[i], part.tint)
            glow = part.glow(P[i]) if callable(part.glow) else (m.glow if part.glow is None else part.glow)
            if glow <= 0:
                a = ao[i]
                c = c * (tone + (1 - tone) * a)
                low = 1 - smooth(0.0, seat, P[i][2])
                c = c * (1 - 0.22 * low)
            C[i] = c
            wind = part.wind(P[i]) if callable(part.wind) else (m.wind if part.wind is None else part.wind)
            FX[i, :4] = (m.surface, glow, wind, m.when)
        return P, N, np.clip(C, 0, 1), ao, FX, idx


# gltf-transform (MIT, Don McCurdy, the three.js glTF maintainer), pinned so a rebuild is byte-identical.
PACK = ['npx', '--yes', '@gltf-transform/cli@4.5.1', 'meshopt', '--level', 'high', '--quantize-position', '14', '--quantize-normal', '8',
        '--quantize-color', '8', '--quantize-generic', '16']


def pack(path):
    """Compress a written model in place (EXT_meshopt_compression): about two fifths of its size."""
    subprocess.run([*PACK, path, path], check=True, stdout=subprocess.DEVNULL)


def report(path, tris, verts):
    print(f'{os.path.basename(path)}: {tris} triangles, {verts} vertices, {os.path.getsize(path) / 1024:.0f} KB')


LAID_M = 16.0  # render/placeModels.ts reads _LOC by it


def write_glb(path, models, hull=None, laid=True):
    """A GLB of named meshes: 16-bit positions, 8-bit normals and colours (KHR_mesh_quantization); and the `solid` mesh,
    positions alone, from `hull`."""
    blob, views, acc, meshes, nodes = b'', [], [], [], []

    def view(data, stride=None, target=34962):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target}
        if stride:
            v['byteStride'] = stride
        views.append(v)
        blob += data
        return len(views) - 1

    for name, P, N, C, ao, FX, idx in models:
        P = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)  # Z-up to Y-up, -Y front to +Z
        N = np.stack([N[:, 0], N[:, 2], -N[:, 1]], 1)
        lo, hi = P.min(0), P.max(0)
        mid, half = (lo + hi) / 2, float((hi - lo).max()) / 2
        q = np.round((P - mid) / half * 32767).astype(np.int16)
        pos = np.zeros((len(P), 4), np.int16)
        pos[:, :3] = q
        nor = np.zeros((len(P), 4), np.int8)
        nor[:, :3] = np.round(N * 127)
        # Linear light in 8 bits bands in the darks; the colour is stored as its square root and squared by the shader.
        col = np.concatenate([np.sqrt(C), ao[:, None]], 1)
        col = np.round(np.clip(col, 0, 1) * 255).astype(np.uint8)
        fx = np.round(np.clip(FX[:, :4], 0, 1) * 255).astype(np.uint8)
        n = len(P)
        a0 = len(acc)
        acc.append({'bufferView': view(pos.tobytes(), 8), 'componentType': 5122, 'normalized': True, 'count': n, 'type': 'VEC3',
                    'min': (q.min(0) / 32767).tolist(), 'max': (q.max(0) / 32767).tolist()})
        acc.append({'bufferView': view(nor.tobytes(), 4), 'componentType': 5120, 'normalized': True, 'count': n, 'type': 'VEC3'})
        acc.append({'bufferView': view(col.tobytes(), 4), 'componentType': 5121, 'normalized': True, 'count': n, 'type': 'VEC4'})
        acc.append({'bufferView': view(fx.tobytes(), 4), 'componentType': 5121, 'normalized': True, 'count': n, 'type': 'VEC4'})
        at = {'POSITION': a0, 'NORMAL': a0 + 1, 'COLOR_0': a0 + 2, '_FX': a0 + 3}
        if laid and FX.shape[1] > 4:  # LAID_M metres either way: no part of the village is longer
            loc = np.zeros((n, 4), np.int16)
            loc[:, :3] = np.round(np.clip(FX[:, 4:] / LAID_M, -1, 1) * 32767)
            at['_LOC'] = len(acc)
            acc.append({'bufferView': view(loc.tobytes(), 8), 'componentType': 5122, 'normalized': True, 'count': n, 'type': 'VEC3'})
        wide = n > 65535
        ix = idx.astype(np.uint32 if wide else np.uint16).ravel()
        acc.append({'bufferView': view(ix.tobytes(), None, 34963), 'componentType': 5125 if wide else 5123, 'count': len(ix), 'type': 'SCALAR'})
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': len(acc) - 1}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1, 'translation': [float(x) for x in mid], 'scale': [half] * 3})
    if hull:
        P, I = hull
        P = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)
        lo, hi = P.min(0), P.max(0)
        mid, half = (lo + hi) / 2, float((hi - lo).max()) / 2
        pos = np.zeros((len(P), 4), np.int16)
        pos[:, :3] = np.round((P - mid) / half * 32767)
        a0 = len(acc)
        acc.append({'bufferView': view(pos.tobytes(), 8), 'componentType': 5122, 'normalized': True, 'count': len(P), 'type': 'VEC3',
                    'min': (pos[:, :3].min(0) / 32767).tolist(), 'max': (pos[:, :3].max(0) / 32767).tolist()})
        acc.append({'bufferView': view(I.astype(np.uint16).tobytes(), None, 34963), 'componentType': 5123, 'count': I.size, 'type': 'SCALAR'})
        meshes.append({'name': 'solid', 'primitives': [{'attributes': {'POSITION': a0}, 'indices': a0 + 1}]})
        nodes.append({'name': 'solid', 'mesh': len(meshes) - 1, 'translation': [float(x) for x in mid], 'scale': [half] * 3})
    blob += b'\0' * (-len(blob) % 4)
    doc = {'asset': {'version': '2.0', 'generator': 'crafty placekit'}, 'extensionsUsed': ['KHR_mesh_quantization'],
           'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
           'nodes': nodes, 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + blob)


def from_afar(k):
    """The parts a way off shows: no leaf by itself, and each heart of leaves in the colour its leaves gave it."""
    k.parts = [p for p in k.parts if not p.fine]
    for p in k.parts:
        p.mat = getattr(p, 'from_afar', p.mat)


def decimated(arrays, tris):
    """A model's arrays with about `tris` triangles left: the far version, the same form and paint with the small things gone."""
    P, N, C, ao, FX, idx = arrays
    me = bpy.data.meshes.new('far')
    me.from_pydata(P.tolist(), [], idx.tolist())
    for nm, data in (('c', np.concatenate([C, ao[:, None]], 1)), ('f', FX[:, :4])):
        a = me.color_attributes.new(nm, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', data.ravel())
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.05)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('far', me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1.0, tris / max(1, len(idx)))
    m.use_collapse_triangulate = True
    me2 = Kit._applied(ob)
    bpy.data.objects.remove(ob)
    n = len(me2.vertices)
    Pf = np.array([v.co for v in me2.vertices])
    Nf = np.array([v.normal for v in me2.vertices])
    cf = np.empty(n * 4)
    ff = np.empty(n * 4)
    me2.color_attributes['c'].data.foreach_get('color', cf)
    me2.color_attributes['f'].data.foreach_get('color', ff)
    cf, ff = cf.reshape(-1, 4), ff.reshape(-1, 4)
    # What it is made of does not blend: a face is wholly of the surface most of its corners lie nearest to.
    tree = KDTree(len(P))
    for i, p in enumerate(P):
        tree.insert(p, i)
    tree.balance()
    near = [tree.find(p)[1] for p in Pf]
    I = np.array([tuple(p.vertices) for p in me2.polygons])
    made, corner = {}, []
    for f in I:
        own = [(FX[near[v], 0], FX[near[v], 3], FX[near[v], 1] > 0) for v in f]
        best = max(own, key=own.count)
        corner.append([made.setdefault((v, *best), len(made)) for v in f])
    keys = list(made)
    at = [q[0] for q in keys]
    Pf, Nf, cf, ff, I = Pf[at], Nf[at], cf[at], ff[at], np.array(corner)
    ff[:, 0], ff[:, 3] = [q[1] for q in keys], [q[2] for q in keys]
    ff[[not q[3] for q in keys], 1] = 0
    return Pf, Nf, cf[:, :3], cf[:, 3], ff, I


def preview(path, arrays, eye=None, look=None, size=(640, 480), samples=20, lens=35):
    """A Cycles still of the model in a soft key and sky, for the author's eye only."""
    P, N, C, ao, FX, idx = arrays
    scene = bpy.context.scene
    me = bpy.data.meshes.new('view')
    me.from_pydata(P.tolist(), [], idx.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).ravel())
    e = me.color_attributes.new('Fx', 'FLOAT_COLOR', 'POINT')
    e.data.foreach_set('color', FX[:, :4].ravel())
    me.normals_split_custom_set_from_vertices(N.tolist())
    ob = bpy.data.objects.new('view', me)
    scene.collection.objects.link(ob)
    mat = bpy.data.materials.new('paint')
    mat.use_nodes = True
    nt = mat.node_tree
    b = nt.nodes['Principled BSDF']
    v = nt.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Col'
    f = nt.nodes.new('ShaderNodeVertexColor'); f.layer_name = 'Fx'
    s = nt.nodes.new('ShaderNodeSeparateColor')
    m = nt.nodes.new('ShaderNodeMath'); m.operation = 'MULTIPLY'; m.inputs[1].default_value = 3
    nt.links.new(v.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(v.outputs['Color'], b.inputs['Emission Color'])
    nt.links.new(f.outputs['Color'], s.inputs['Color'])
    nt.links.new(s.outputs[1], m.inputs[0])
    nt.links.new(m.outputs[0], b.inputs['Emission Strength'])
    b.inputs['Roughness'].default_value = 0.95
    me.materials.append(mat)
    gm = bpy.data.meshes.new('ground')
    r = 400
    gm.from_pydata([(-r, -r, 0), (r, -r, 0), (r, r, 0), (-r, r, 0)], [], [(0, 1, 2, 3)])
    go = bpy.data.objects.new('ground', gm)
    gmat = bpy.data.materials.new('g'); gmat.use_nodes = True
    gmat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.16, 0.24, 0.06, 1)
    gm.materials.append(gmat)
    scene.collection.objects.link(go)
    hi = float(P[:, 2].max())
    wide = float(np.abs(P[:, :2]).max())
    d = max(hi * 1.25, wide * 2.6)
    eye = Vector(eye or (d * 0.55, -d, hi * 0.35 + 1.7))
    look = Vector(look or (0, 0, hi * 0.45))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.location = eye
    cam.rotation_euler = (look - eye).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    cam.data.clip_end = 5000
    scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.color, sun.data.angle = 4.0, (1.0, 0.92, 0.78), 0.02
    sun.rotation_euler = (math.radians(48), math.radians(8), math.radians(48))
    scene.collection.objects.link(sun)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.42, 0.6, 0.95, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
    scene.world = w
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 3
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
