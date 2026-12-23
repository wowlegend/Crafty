"""Build the Hearth's outpost buildings as authored, painted glTF models (storybook-voxel: architecture).

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed) and npx on the path:
    python3 -I frontend/scripts/art/build-building.py <kind> frontend/src/render/models/building-<kind>.glb [preview.png]
where <kind> is one of world/hubLayout.js HUB_BUILDINGS' kinds: forge (the smith's open-fronted smithy), stall (the
merchant's awninged market stall), watchtower (the guide's timber lookout) or cabin (the healer's thatched cottage).

A building is one static mesh with painted vertex colour and no material; the game draws it in the mobs' toon material
(render/HubModels.jsx), so buildings, trees and creatures share one light. Each surface is painted as a storybook board
paints it rather than lit: stone laid in blocks of varied tone, planks banded, shingles and thatch in rows, and every
colour cooler and darker toward the ground, so the forms read before any light falls on them. Faces are flat-shaded and
coloured per face corner, so a stone or a shingle keeps its own tone. Each build is deterministic, so a rebuild is
byte-identical.

Blender is Z-up and the front faces -Y; the exporter writes glTF Y-up with the front facing +Z, the side the forge's
fire and the cabin's door face in HubRender's frame. The origin is the ground, at the building's anchor.
"""
import math
import subprocess
import sys

import bpy  # first: bpy puts bmesh and mathutils on the path
import bmesh
from mathutils import Color, Matrix, Vector, noise

# gltf-transform (MIT, Don McCurdy, the three.js glTF maintainer), pinned so a rebuild is byte-identical.
QUANTIZE = ['npx', '--yes', '@gltf-transform/cli@4.5.1', 'quantize', '--pattern', '{NORMAL,COLOR_*}',
            '--quantize-normal', '8', '--quantize-color', '8']


def srgb(hexstr):
    """A painted sRGB hex colour as the linear RGB a float colour attribute holds (and glTF's COLOR_0 carries)."""
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def vary(rgb, k):
    """A small painted variation: value and a touch of hue, by k in -1..1."""
    c = Color(rgb)
    c.hsv = ((c.h + 0.012 * k) % 1.0, c.s, max(0.0, min(1.0, c.v * (1 + 0.16 * k))))
    return tuple(c)


# The palette, sRGB as painted.
P = {k: srgb(v) for k, v in {
    'stone': '#A39C8E', 'slate_dark': '#323C4C', 'stone_dark': '#6E6A66', 'stone_warm': '#B39A7E', 'moss': '#6F8A4A',
    'timber': '#8A5E38', 'timber_dark': '#5A3C26', 'plank': '#A8774A',
    'plaster': '#EADFC4', 'clay': '#B4553C', 'clay_dark': '#7E3428', 'slate': '#56657A',
    'thatch': '#D2AE5E', 'thatch_dark': '#9A7A3C', 'iron': '#434650', 'ember': '#E2622A', 'soot': '#2A201C',
    'red': '#C23B3B', 'cream': '#F1E4C6', 'blue': '#3F6FA0', 'apple': '#C0392B', 'leaf': '#6FA04A',
    'herb': '#4E8A3E', 'shutter': '#4E7A5A', 'pane': '#2E3A48', 'lamp': '#F5D76E', 'gold': '#D8A33E',
}.items()}


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('Col')
        self.made = self.bm.verts.layers.int.new('made')
        self.top = 1.0

    def _mark(self):
        for v in self.bm.verts:
            v[self.made] = 1

    def _fresh(self):
        return [v for v in self.bm.verts if not v[self.made]]

    def _faces(self, verts):
        s = set(verts)
        return [f for f in self.bm.faces if all(v in s for v in f.verts)]

    def _subdivide(self, verts, cuts):
        if cuts <= 0:
            return
        self.bm.edges.index_update()
        edges = sorted({e for v in verts for e in v.link_edges}, key=lambda e: e.index)
        bmesh.ops.subdivide_edges(self.bm, edges=edges, cuts=cuts, use_grid_fill=True)

    def _place(self, verts, scale, rot, at):
        for v in verts:
            v.co = rot @ Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + Vector(at)

    def box(self, at, size, paint, rot=None, cuts=0, bevel=0.0):
        """A box centred at `at`, `size` before `rot` (a 3x3 matrix), painted face by face by `paint(face)`."""
        self._mark()
        bmesh.ops.create_cube(self.bm, size=1.0)
        verts = self._fresh()
        self._place(verts, size, rot or Matrix.Identity(3), at)
        if bevel > 0:
            self.bm.edges.index_update()
            edges = sorted({e for v in verts for e in v.link_edges}, key=lambda e: e.index)
            bmesh.ops.bevel(self.bm, geom=list(verts) + edges, offset=bevel, segments=1, affect='EDGES',
                            profile=0.5, clamp_overlap=True)
        self._subdivide(self._fresh(), cuts)
        self._paint(self._fresh(), paint)

    def beam(self, a, b, t, paint):
        """A squared timber from a to b, `t` thick."""
        a, b = Vector(a), Vector(b)
        d = b - a
        rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix()
        self.box((a + b) / 2, (t, t, d.length), paint, rot=rot, bevel=0.02)

    def cylinder(self, at, r, h, paint, segments=10):
        self._mark()
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segments, radius1=r, radius2=r, depth=h)
        verts = self._fresh()
        for v in verts:
            v.co += Vector((at[0], at[1], at[2] + h / 2))
        self._paint(verts, paint)

    def pyramid(self, at, r, h, paint, cuts=4):
        """A four-sided roof, its eaves' corners at radius r, rising h from `at`."""
        self._mark()
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=True, segments=4, radius1=r, radius2=0.0, depth=h)
        verts = self._fresh()
        rot = Matrix.Rotation(math.pi / 4, 3, 'Z')
        for v in verts:
            v.co = rot @ v.co + Vector((at[0], at[1], at[2] + h / 2))
        self._subdivide(verts, cuts)
        self._paint(self._fresh(), paint)

    def ball(self, at, r, paint):
        self._mark()
        bmesh.ops.create_icosphere(self.bm, subdivisions=1, radius=r)
        verts = self._fresh()
        for v in verts:
            v.co += Vector(at)
        self._paint(verts, paint)

    def gable(self, x0, x1, half, z0, z1, paint):
        """The triangular end wall under a gable roof running along X: base `half` either side of y = 0."""
        self._mark()
        pts = [(-half, z0), (half, z0), (0.0, z1)]
        a = [self.bm.verts.new((x0, y, z)) for y, z in pts]
        b = [self.bm.verts.new((x1, y, z)) for y, z in pts]
        self.bm.faces.new(a[::-1])
        self.bm.faces.new(b)
        for i in range(3):
            j = (i + 1) % 3
            self.bm.faces.new((a[i], a[j], b[j], b[i]))
        self._paint(self._fresh(), paint)

    def _paint(self, verts, paint):
        for f in self._faces(verts):
            base = paint(f)
            for loop in f.loops:
                # Cooler and darker toward the ground, as the board's ambient fall-off paints it.
                h = max(0.0, min(1.0, loop.vert.co.z / 1.8))
                low = (base[0] * 0.66, base[1] * 0.7, base[2] * 0.84)
                col = mix(low, base, 0.35 + 0.65 * h)
                if f.normal.z < -0.5:  # an underside, under eaves and floors: in its own shade
                    col = (col[0] * 0.55, col[1] * 0.58, col[2] * 0.7)
                loop[self.col] = (*col, 1.0)

    def _start_low(self):
        """Each face starts at its lowest-numbered vertex, so its corners, and how it splits into triangles, are fixed."""
        for f in list(self.bm.faces):
            loops = list(f.loops)
            k = min(range(len(loops)), key=lambda i: loops[i].vert.index)
            if k == 0:
                continue
            loops = loops[k:] + loops[:k]
            cols = [tuple(lp[self.col]) for lp in loops]
            verts = [lp.vert for lp in loops]
            self.bm.faces.remove(f)
            g = self.bm.faces.new(verts)
            for lp, c in zip(g.loops, cols):
                lp[self.col] = c

    def finish(self, name):
        # Blender's bevel and subdivide leave their new vertices and corners in no fixed order, so the mesh is put in
        # one: vertices by place, each face from its lowest vertex, then triangles by their corners. A rebuild is then
        # byte-identical.
        def place(v):
            return (round(v.co.z, 5), round(v.co.y, 5), round(v.co.x, 5))

        vkey = {v: (place(v), sorted(place(e.other_vert(v)) for e in v.link_edges)) for v in self.bm.verts}
        rank = {v: i for i, v in enumerate(sorted(self.bm.verts, key=vkey.get))}
        self.bm.verts.sort(key=lambda v: rank[v])
        self.bm.verts.index_update()
        self._start_low()
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:], quad_method='FIXED', ngon_method='EAR_CLIP')
        self._start_low()
        fkey = {f: [v.index for v in f.verts] for f in self.bm.faces}
        frank = {f: i for i, f in enumerate(sorted(self.bm.faces, key=fkey.get))}
        self.bm.faces.sort(key=lambda f: frank[f])
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        mesh.color_attributes.active_color = mesh.color_attributes['Col']
        return obj


# The board's materials, each a paint(face) -> linear colour.
def centre(f):
    return f.calc_center_median()


def stone(f):
    c = centre(f)
    k = noise.noise(c * 2.7 + Vector((3.1, 7.7, 1.3)))
    col = mix(P['stone_dark'], P['stone'], 0.55 + 0.9 * k)
    col = mix(col, P['stone_warm'], max(0.0, noise.noise(c * 0.9 + Vector((9, 2, 4)))) * 0.7)
    if f.normal.z > 0.6 and noise.noise(c * 1.7) > 0.18:
        col = mix(col, P['moss'], 0.6)
    return col


def tone(key, scale=1.0):
    def paint(f):
        return vary(P[key], noise.noise(centre(f) * 3.3 + Vector((1.7, 4.2, 8.1))) * scale)
    return paint


def planks(key, axis, width):
    def paint(f):
        c = centre(f)
        row = math.floor(c[axis] / width)
        return vary(P[key], (0.35 if row % 2 else -0.35) + noise.noise(Vector((row, 3.3, 1.1))) * 0.6)
    return paint


def shingles(lit, dark, rows):
    def paint(f):
        c = centre(f)
        row = math.floor(c.z * rows)
        k = noise.noise(c * 4.1) * 0.5
        col = mix(dark, lit, 0.95 if row % 2 else 0.55)
        return vary(col, k)
    return paint


def stripes(a, b, width, x0=0.0):
    def paint(f):
        return P[a] if math.floor((centre(f).x - x0) / width) % 2 == 0 else P[b]
    return paint


def flat(key):
    return lambda f: P[key]


def forge(b):
    b.box((0, 0, 0.25), (3.6, 3.2, 0.5), stone, cuts=6)
    b.box((0, 1.3, 1.35), (3.4, 0.5, 1.7), stone, cuts=6)  # back wall
    b.box((0, 0.1, 0.95), (1.9, 1.4, 0.9), stone, cuts=4)  # hearth
    b.box((0, -0.62, 0.85), (1.0, 0.06, 0.42), lambda f: P['ember'] if centre(f).z < 0.8 else P['soot'])
    b.box((0, 0.9, 2.8), (0.8, 0.8, 2.8), stone, cuts=5)  # chimney
    b.box((0, 0.9, 4.26), (1.0, 1.0, 0.12), flat('stone_dark'))
    for x in (-1.6, 1.6):
        b.box((x, -1.3, 1.5), (0.22, 0.22, 2.0), tone('timber'), bevel=0.025)
    b.box((0, -1.3, 2.56), (3.6, 0.24, 0.22), tone('timber_dark'), bevel=0.025)
    slope = math.atan2(1.0, 3.4)
    b.box((0, 0, 3.1), (4.0, 3.9, 0.16), shingles(P['slate'], P['slate_dark'], 4),
          rot=Matrix.Rotation(slope, 3, 'X'), cuts=8)
    b.box((0.9, -0.9, 0.75), (0.36, 0.36, 0.5), tone('timber_dark'), bevel=0.02)  # anvil stump
    b.box((0.9, -0.9, 1.08), (0.6, 0.26, 0.16), tone('iron', 0.5), bevel=0.02)
    b.cylinder((-1.2, -0.9, 0.5), 0.28, 0.6, planks('plank', 0, 0.12))  # water barrel
    b.box((-1.2, -0.9, 1.11), (0.5, 0.5, 0.02), flat('pane'))


def stall(b):
    for x in (0.0, 2.4):
        b.box((x, -0.6, 1.25), (0.2, 0.2, 2.5), tone('timber'), bevel=0.02)
        b.box((x, 0.6, 1.5), (0.2, 0.2, 3.0), tone('timber'), bevel=0.02)
    b.box((1.2, -0.1, 0.45), (2.6, 1.0, 0.9), planks('plank', 2, 0.18), cuts=5)  # counter
    b.box((1.2, -0.1, 0.94), (2.8, 1.15, 0.08), tone('timber_dark'), bevel=0.015)
    for i, x in enumerate((0.35, 0.65, 0.5)):
        b.ball((x, -0.3 + 0.2 * (i % 2), 1.08 + 0.08 * (i // 2)), 0.1, flat('apple'))
    for x in (1.1, 1.38):
        b.ball((x, -0.25, 1.12), 0.16, tone('leaf'))
    b.box((1.95, -0.2, 1.07), (0.5, 0.3, 0.18), tone('blue'))  # bolt of cloth
    b.box((1.95, 0.15, 1.07), (0.5, 0.25, 0.18), tone('cream'))
    b.box((2.15, -0.45, 1.03), (0.16, 0.16, 0.1), flat('gold'))
    slope = math.atan2(0.55, 1.8)
    b.box((1.2, -0.15, 2.78), (3.2, 1.95, 0.06), stripes('red', 'cream', 0.4, -0.4),
          rot=Matrix.Rotation(slope, 3, 'X'), cuts=7)
    for i in range(8):  # the valance
        b.box((-0.2 + 0.4 * i, -1.08, 2.36), (0.38, 0.03, 0.22), flat('red' if i % 2 == 0 else 'cream'))
    b.box((-0.55, 0.3, 0.3), (0.6, 0.6, 0.6), planks('timber', 2, 0.15), cuts=3)  # crates
    b.box((-0.5, 0.35, 0.82), (0.45, 0.45, 0.44), planks('plank', 2, 0.15), cuts=2)


def watchtower(b):
    """The lookout: a ladder up the side the Hearth sees (+Y here, -Z in the game), a floor with room to stand under the
    roof, and a board out over the drop on the sea's side (-X). world/hubLayout.js WATCHTOWER holds the same measures."""
    b.box((0, 0, 0.3), (3.0, 3.0, 0.6), stone, cuts=6)
    p = 1.2
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((p * sx, p * sy, 4.8), (0.28, 0.28, 8.4), tone('timber'), bevel=0.03)
    for z0, z1 in ((0.7, 3.4), (3.4, 6.0)):
        for s in (-1, 1):  # braces crossed on every side
            b.beam((p * s, -p, z0), (p * s, p, z1), 0.14, tone('timber_dark'))
            b.beam((p * s, p, z0), (p * s, -p, z1), 0.14, tone('timber_dark'))
            b.beam((-p, p * s, z0), (p, p * s, z1), 0.14, tone('timber_dark'))
            b.beam((p, p * s, z0), (-p, p * s, z1), 0.14, tone('timber_dark'))
    for s in (-1, 1):
        b.box((0, p * s, 3.4), (2.6, 0.18, 0.18), tone('timber'), bevel=0.02)
        b.box((p * s, 0, 3.4), (0.18, 2.6, 0.18), tone('timber'), bevel=0.02)
    b.box((0, 0, 6.1), (3.3, 3.3, 0.2), planks('plank', 0, 0.28), cuts=5)  # the floor
    e = 1.55
    for z in (6.65, 7.05):
        b.box((0, -e, z), (3.2, 0.1, 0.1), tone('timber_dark'))
        b.box((e, 0, z), (0.1, 3.2, 0.1), tone('timber_dark'))
        for s in (-1, 1):  # open where the ladder comes up, and where the board goes out
            b.box((1.1 * s, e, z), (0.96, 0.1, 0.1), tone('timber_dark'))
            b.box((-e, 1.1 * s, z), (0.1, 0.96, 0.1), tone('timber_dark'))
    for s in (-1, 1):
        b.box((0.62 * s, e, 6.65), (0.12, 0.12, 0.95), tone('timber'), bevel=0.015)
        b.box((-e, 0.62 * s, 6.65), (0.12, 0.12, 0.95), tone('timber'), bevel=0.015)
    # The board, held from under by two struts, its end painted.
    b.box((-2.6, 0, 6.13), (2.3, 0.9, 0.12), planks('plank', 1, 0.23), cuts=3)
    b.box((-3.85, 0, 6.13), (0.24, 0.92, 0.13), flat('red'))
    for s in (-1, 1):
        b.beam((-p, 0.36 * s, 4.9), (-3.1, 0.36 * s, 6.04), 0.12, tone('timber_dark'))
    # The roof on its four posts, a lamp under it, and the flag.
    for s in (-1, 1):
        b.box((0, p * s, 8.86), (2.7, 0.18, 0.2), tone('timber'), bevel=0.02)
        b.box((p * s, 0, 8.86), (0.18, 2.7, 0.2), tone('timber'), bevel=0.02)
    b.pyramid((0, 0, 8.95), 2.9, 1.6, shingles(P['clay'], P['clay_dark'], 6))
    b.beam((0, 0, 8.9), (0, 0, 8.72), 0.05, flat('iron'))
    b.box((0, 0, 8.55), (0.3, 0.3, 0.36), lambda f: P['lamp'] if abs(f.normal.z) < 0.5 else P['iron'])
    b.beam((0, 0, 10.4), (0, 0, 11.5), 0.06, flat('timber_dark'))
    b.box((0.24, 0, 11.3), (0.44, 0.03, 0.28), flat('red'))
    # The ladder, its rails standing over the floor to hold on to.
    for i in range(17):
        b.box((0, 1.74, 0.35 + 0.36 * i), (1.1, 0.07, 0.07), tone('timber_dark'))
    for x in (-0.56, 0.56):
        b.box((x, 1.74, 3.65), (0.09, 0.09, 7.3), tone('timber'))
    # Hay under the board, bedded into the slope that falls away past the terrace.
    for at, size, turn in (((-3.0, 0.1, 0.1), (2.2, 2.0, 1.1), 0.1), ((-3.1, 0.0, 0.8), (1.5, 1.4, 0.4), -0.25), ((-2.3, -1.2, 0.17), (0.9, 0.7, 0.54), 0.5)):
        b.box(at, size, shingles(P['thatch'], P['thatch_dark'], 9), rot=Matrix.Rotation(turn, 3, 'Z'), cuts=3, bevel=0.09)


def cabin(b):
    b.box((0, 0, 0.2), (3.3, 2.9, 0.4), stone, cuts=6)
    b.box((0, 0, 1.25), (3.0, 2.6, 1.7), tone('plaster', 0.5), cuts=3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((1.5 * sx, 1.3 * sy, 1.25), (0.22, 0.22, 1.7), tone('timber'), bevel=0.02)
        b.box((0, 1.3 * sx, 2.08), (3.2, 0.2, 0.2), tone('timber_dark'), bevel=0.02)
        b.box((0, 1.3 * sx, 0.48), (3.2, 0.18, 0.16), tone('timber_dark'))
        b.gable(1.5 * sx - 0.1, 1.5 * sx + 0.1, 1.3, 2.15, 3.25, tone('plaster', 0.5))
    run, rise = 1.8, 1.35
    slope = math.atan2(rise, run)
    length = math.hypot(run, rise) + 0.1
    for s in (-1, 1):  # thatch, in two slopes meeting at the ridge
        b.box((0, s * run / 2, 2.0 + rise / 2 + 0.08), (3.7, length, 0.22), shingles(P['thatch'], P['thatch_dark'], 5),
              rot=Matrix.Rotation(-s * slope, 3, 'X'), cuts=6)
    b.box((0, 0, 3.42), (3.8, 0.34, 0.18), tone('thatch_dark'))  # the ridge
    b.box((0.55, -1.33, 0.95), (0.72, 0.06, 1.3), planks('timber_dark', 0, 0.18), cuts=3)  # door
    b.box((0.8, -1.38, 0.95), (0.06, 0.04, 0.06), flat('gold'))
    b.box((-0.7, -1.32, 1.4), (0.6, 0.04, 0.55), flat('pane'))  # window and shutters
    for x in (-1.13, -0.27):
        b.box((x, -1.36, 1.4), (0.26, 0.05, 0.6), planks('shutter', 2, 0.12), cuts=2)
    b.box((-0.7, -1.38, 1.1), (0.8, 0.12, 0.06), tone('timber_dark'))
    b.box((1.0, 0.7, 3.0), (0.55, 0.55, 1.9), stone, cuts=4)  # chimney
    b.box((-1.0, -1.55, 0.35), (0.9, 0.35, 0.3), planks('timber', 2, 0.1), cuts=2)  # herb box
    for i in range(4):
        b.ball((-1.32 + 0.21 * i, -1.55, 0.58), 0.13, tone('herb'))


KINDS = {'forge': forge, 'stall': stall, 'watchtower': watchtower, 'cabin': cabin}


def preview(path, obj):
    """A Cycles still of the building in a soft key and sky, painted colour as its base colour."""
    scene = bpy.context.scene
    mat = bpy.data.materials.new('paint')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    obj.data.materials.append(mat)
    zmax = max(v.co.z for v in obj.data.vertices)
    wide = max(max(abs(v.co.x), abs(v.co.y)) for v in obj.data.vertices)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    d = max(zmax, wide * 2.2) * 1.6
    cam.location = (d * 0.6, -d, zmax * 0.6)
    cam.rotation_euler = (math.radians(82), 0, math.radians(31))
    cam.data.lens = 40
    scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.data.color = (1.0, 0.93, 0.82)
    sun.rotation_euler = (math.radians(40), math.radians(12), math.radians(35))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.68, 0.9, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
    scene.world = world
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.render.resolution_x = 540
    scene.render.resolution_y = 540
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[1:]
    kind, out = argv[0], argv[1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = Builder()
    KINDS[kind](b)
    obj = b.finish(f'building-{kind}')
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_materials='NONE',
        export_vertex_color='ACTIVE', export_animations=False, export_yup=True, export_apply=True,
    )
    subprocess.run([*QUANTIZE, out, out], check=True)
    if len(argv) > 2:
        preview(argv[2], obj)


if __name__ == '__main__':
    main()
