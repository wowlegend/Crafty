"""Build the trees as authored, painted glTF models (storybook-voxel V3: foliage).

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed) and npx on the path:
    python3 -I frontend/scripts/art/build-tree.py <kind> frontend/src/render/models/tree-<kind>.glb [preview.png]
where <kind> is one of world/treeKinds.js TREE_KINDS: oak (the round broadleaf of the plains and forest), pine (the
tapered evergreen of the taiga), snowpine (the pine under snow), acacia (the flat crown of the savanna), jungle (a tall
trunk under a broad vine-hung canopy), willow (the swamp's drooping tree) or bush (a low shrub).

A tree is one static mesh with painted vertex colour and no material: the game draws every tree of a kind as one
instanced mesh with its own toon material. The canopy is a clump of lumpy rounded masses, painted the way the storybook
board asks (docs/superpowers/specs/2026-12-13-storybook-look-reference.md, Foliage): a warm sunlit crown, a cool
shadowed underside, and darker hollows between the masses, so it reads round before any light falls on it. The bark
runs warm to cool from the crown to the root. Each build is seeded, so a rebuild is byte-identical.

Blender is Z-up; the exporter writes glTF Y-up. The origin is the foot of the trunk, on the ground.
"""
import math
import random
import subprocess
import sys

import bpy  # first: bpy puts bmesh and mathutils on the path
import bmesh
from mathutils import Color, Vector, noise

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


def hue_shift(rgb, dh, ds=0.0, dv=0.0):
    c = Color(rgb)
    c.hsv = ((c.h + dh) % 1.0, max(0.0, min(1.0, c.s + ds)), max(0.0, min(1.0, c.v + dv)))
    return tuple(c)


# Colours are sRGB, as painted: each canopy runs from its shadow to its sunlit crown, with a hollow darker still.
KINDS = {
    'oak': {
        'seed': 7, 'height': 4.2, 'trunk_r': 0.42, 'trunk_top': 0.24,
        'bark': '#7A5434', 'bark_shade': '#4A3A3A',
        'leaf_lit': '#C4DC62', 'leaf_mid': '#5E9A3E', 'leaf_shadow': '#2A5048', 'leaf_hollow': '#1A3538',
        # (centre x, y, z; radius) of each mass, in metres from the trunk's foot.
        'masses': [(0.0, 0.0, 4.2, 1.65), (1.2, 0.35, 3.6, 1.2), (-1.1, 0.55, 3.65, 1.15), (0.25, -1.15, 3.55, 1.15),
                   (-0.5, -0.6, 4.75, 1.05), (0.65, 0.75, 4.8, 1.0), (-0.2, 1.1, 3.3, 0.95), (1.0, -0.7, 4.3, 0.9),
                   (-1.15, -0.45, 4.1, 0.9)],
        'lump': 0.22,
        'branches': [(0.9, 0.3, 3.4), (-0.8, 0.5, 3.5), (0.2, -0.85, 3.3)],
    },
    'pine': {
        'seed': 11, 'height': 5.4, 'trunk_r': 0.24, 'trunk_top': 0.08,
        'bark': '#6E4A34', 'bark_shade': '#3E3238',
        'leaf_lit': '#8DBA5E', 'leaf_mid': '#3C7448', 'leaf_shadow': '#1E4246', 'leaf_hollow': '#142E36',
        # (base height, base radius, cone height) of each tier, bottom to top.
        'tiers': [(1.2, 1.75, 2.0), (2.25, 1.4, 1.85), (3.25, 1.05, 1.7), (4.2, 0.7, 1.5)],
        'lump': 0.1,
    },
    # The snow pine: the pine's build with snow lying on the top of each tier (the snow biome's own).
    'snowpine': {
        'seed': 13, 'height': 5.4, 'trunk_r': 0.24, 'trunk_top': 0.08,
        'bark': '#6E4A34', 'bark_shade': '#3E3238',
        'leaf_lit': '#7FA866', 'leaf_mid': '#36684A', 'leaf_shadow': '#1C3E48', 'leaf_hollow': '#132A36',
        'snow': '#F4F6FA', 'snow_shade': '#B8C6DA',
        'tiers': [(1.2, 1.75, 2.0), (2.25, 1.4, 1.85), (3.25, 1.05, 1.7), (4.2, 0.7, 1.5)],
        'lump': 0.1,
    },
    # The acacia of the savanna: a tall, forked trunk under one wide, flat umbrella of a crown.
    'acacia': {
        'seed': 17, 'height': 5.2, 'trunk_r': 0.3, 'trunk_top': 0.14,
        'bark': '#8A6440', 'bark_shade': '#4E3A30',
        'leaf_lit': '#C8D45A', 'leaf_mid': '#7A9A3C', 'leaf_shadow': '#3C5A36', 'leaf_hollow': '#243A30',
        'masses': [(0.0, 0.0, 5.2, 1.7), (1.5, 0.3, 5.0, 1.25), (-1.5, 0.2, 5.0, 1.25), (0.3, 1.45, 5.05, 1.15),
                   (-0.2, -1.45, 5.0, 1.15), (1.05, -1.0, 5.1, 0.95), (-1.0, 1.05, 5.1, 0.95)],
        'squash': 0.38, 'lump': 0.18,
        'branches': [(1.3, 0.2, 4.9), (-1.3, 0.1, 4.9), (0.2, 1.2, 4.9), (-0.1, -1.25, 4.9)],
    },
    # The jungle giant: a tall trunk with a broad crown in two layers and vines hanging from the lower one.
    'jungle': {
        'seed': 19, 'height': 8.0, 'trunk_r': 0.5, 'trunk_top': 0.26,
        'bark': '#7A5A3C', 'bark_shade': '#3C3430',
        'leaf_lit': '#A6D04E', 'leaf_mid': '#3E8A3A', 'leaf_shadow': '#1E4A3C', 'leaf_hollow': '#123028',
        'masses': [(0.0, 0.0, 8.1, 1.9), (1.5, 0.4, 7.6, 1.4), (-1.5, 0.4, 7.65, 1.4), (0.3, -1.5, 7.55, 1.35),
                   (-0.3, 1.5, 7.6, 1.3), (2.0, -0.8, 6.2, 1.15), (-1.9, -0.9, 6.25, 1.1), (0.4, 2.0, 6.3, 1.05)],
        'squash': 0.62, 'lump': 0.24,
        'branches': [(1.7, -0.7, 6.0), (-1.7, -0.8, 6.05), (0.4, 1.8, 6.1), (1.2, 0.4, 7.3)],
        'vines': [(1.9, -0.6, 5.4, 2.0), (-1.8, -0.7, 5.5, 1.8), (0.5, 1.9, 5.6, 2.2), (2.3, -1.1, 5.6, 1.4),
                  (-2.2, -1.2, 5.6, 1.6), (0.0, 2.3, 5.7, 1.5)],
    },
    # The swamp willow: a short, bent trunk, a low drooping crown, and long strands of leaves hanging to the water.
    'willow': {
        'seed': 23, 'height': 3.6, 'trunk_r': 0.36, 'trunk_top': 0.2,
        'bark': '#6A5A44', 'bark_shade': '#383430',
        'leaf_lit': '#A8BC5A', 'leaf_mid': '#5E7E44', 'leaf_shadow': '#2E4A3E', 'leaf_hollow': '#1C322E',
        'masses': [(0.0, 0.0, 3.6, 1.45), (1.1, 0.3, 3.2, 1.1), (-1.0, 0.4, 3.25, 1.05), (0.2, -1.05, 3.15, 1.0),
                   (-0.2, 1.05, 3.2, 1.0)],
        'squash': 0.7, 'lump': 0.2,
        'branches': [(0.9, 0.3, 3.0), (-0.8, 0.4, 3.0)],
        'vines': [(1.6, 0.4, 2.6, 1.9), (-1.5, 0.5, 2.6, 2.0), (0.3, -1.5, 2.6, 1.8), (0.4, 1.55, 2.6, 2.1),
                  (1.2, -1.1, 2.7, 1.7), (-1.15, -1.05, 2.7, 1.9), (-1.2, 1.2, 2.7, 1.6), (1.2, 1.2, 2.7, 1.8)],
    },
    'bush': {
        'seed': 3, 'height': 0.0, 'trunk_r': 0.0, 'trunk_top': 0.0,
        'bark': '#6E4A34', 'bark_shade': '#3E3238',
        'leaf_lit': '#BCD862', 'leaf_mid': '#5A9244', 'leaf_shadow': '#285044', 'leaf_hollow': '#1A3836',
        'masses': [(0.0, 0.0, 0.55, 0.62), (0.5, 0.2, 0.42, 0.45), (-0.45, 0.25, 0.45, 0.44), (0.1, -0.45, 0.4, 0.42)],
        'lump': 0.16,
        'branches': [],
    },
}


class Tree:
    def __init__(self, kind):
        self.k = kind
        self.look = {k: (srgb(v) if isinstance(v, str) and v.startswith('#') else v) for k, v in kind.items()}
        self.bm = bmesh.new()
        self.color = self.bm.verts.layers.float_color.new('Col')
        # A vertex of leaves is marked in a layer, not kept in a list: a later bmesh op can leave the Python handles of
        # earlier vertices dead (an icosphere invalidates the last one's), while the layer travels with the vertex.
        self.leaf = self.bm.verts.layers.int.new('leaf')
        self.made = self.bm.verts.layers.int.new('made')
        self.rng = random.Random(kind['seed'])

    def trunk(self):
        k = self.k
        if k['trunk_r'] <= 0:
            return
        top = k['height'] * 0.82
        made = bmesh.ops.create_cone(self.bm, cap_ends=False, segments=9, radius1=k['trunk_r'], radius2=k['trunk_top'],
                                     depth=top)
        verts = made['verts']
        for v in verts:
            v.co.z += top / 2
            # A slight lean and bend, and a flared root.
            t = v.co.z / top
            v.co.x += 0.12 * math.sin(t * 2.2)
            flare = 1 + 0.55 * max(0.0, 1 - v.co.z / 0.45) ** 2
            v.co.x *= flare if v.co.z < 0.45 else 1
            v.co.y *= flare if v.co.z < 0.45 else 1
        self.bm.edges.index_update()
        tall = sorted({e for v in verts for e in v.link_edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.1},
                      key=lambda e: e.index)
        bmesh.ops.subdivide_edges(self.bm, edges=tall, cuts=3, use_grid_fill=False)
        for v in list(self.bm.verts):
            self._paint_bark(v, top)
        for (bx, by, bz) in k.get('branches', []):
            self.branch(Vector((0.1 * math.sin(bz / top * 2.2), 0, bz - 0.9)), Vector((bx, by, bz)))

    def branch(self, a, b):
        d = b - a
        self.mark()
        bmesh.ops.create_cone(self.bm, cap_ends=False, segments=6, radius1=0.12, radius2=0.05, depth=d.length)
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        for v in self.fresh():
            v.co.z += d.length / 2
            v.co = q @ v.co + a
            self._paint_bark(v, self.k['height'] * 0.82)

    def mark(self):
        """Mark every vertex so far as made, so fresh() finds the next op's vertices without holding handles."""
        for v in self.bm.verts:
            v[self.made] = 1

    def fresh(self):
        return [v for v in self.bm.verts if not v[self.made]]

    def leaves(self):
        return [v for v in self.bm.verts if v[self.leaf]]

    def _paint_bark(self, v, top):
        t = max(0.0, min(1.0, v.co.z / top))
        c = mix(self.look['bark_shade'], self.look['bark'], 0.35 + 0.65 * t)
        v[self.color] = (*c, 1.0)

    def vine(self, x, y, top, length):
        """A strand of leaves hanging from the crown: a string of small leafy beads, smaller toward its tip, swaying a
        little off the plumb line, painted with the leaves."""
        n = max(3, int(length / 0.14))
        for i in range(n):
            t = i / (n - 1)
            r = 0.21 - 0.1 * t
            sway = 0.1 * math.sin(t * 4 + x * 3)
            self.mass((x + sway, y + 0.1 * math.cos(t * 3 + y * 3), top - t * length), r, 1.0, subdivisions=1)

    def mass(self, centre, radius, squash=0.82, subdivisions=3):
        self.mark()
        bmesh.ops.create_icosphere(self.bm, subdivisions=subdivisions, radius=1.0)
        c = Vector(centre)
        off = Vector((self.rng.uniform(0, 100), self.rng.uniform(0, 100), self.rng.uniform(0, 100)))
        for v in self.fresh():
            n = v.co.normalized()
            # Lumps a few to a mass, a painter's clumps of leaves, not a ball.
            bump = noise.noise(n * 1.9 + off) * self.k['lump'] + noise.noise(n * 4.3 + off) * self.k['lump'] * 0.35
            r = radius * (1 + bump)
            v.co = Vector((n.x * r, n.y * r, n.z * r * squash)) + c
            v[self.leaf] = 1

    def cone(self, base_z, radius, height):
        self.mark()
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=True, segments=14, radius1=radius, radius2=0.0,
                              depth=height)
        self.bm.edges.index_update()
        edges = sorted({e for v in self.fresh() for e in v.link_edges}, key=lambda e: e.index)
        bmesh.ops.subdivide_edges(self.bm, edges=edges, cuts=2, use_grid_fill=True)
        verts = self.fresh()
        off = Vector((self.rng.uniform(0, 100), self.rng.uniform(0, 100), 0))
        for v in verts:
            v.co.z += height / 2 + base_z
            # The tier's skirt droops and frays a little.
            rr = math.hypot(v.co.x, v.co.y)
            if rr > 0.05:
                ang = math.atan2(v.co.y, v.co.x)
                fray = 1 + self.k['lump'] * noise.noise(Vector((math.cos(ang) * 2.5, math.sin(ang) * 2.5, base_z)) + off)
                v.co.x *= fray
                v.co.y *= fray
                v.co.z -= 0.18 * (rr / radius) ** 2
            v[self.leaf] = 1

    def paint_leaves(self):
        lk = self.look
        leaves = self.leaves()
        if not leaves:
            return
        zs = [v.co.z for v in leaves]
        z0, z1 = min(zs), max(zs)
        sun = Vector((0.35, -0.45, 0.82)).normalized()
        centre = sum((v.co for v in leaves), Vector()) / len(leaves)
        self.bm.normal_update()
        for v in leaves:
            h = (v.co.z - z0) / max(1e-6, z1 - z0)
            facing = max(0.0, v.normal.dot(sun))
            # Hollow: how far inside the clump's outer shell this point sits (between masses, under the crown).
            outward = max(0.0, min(1.0, (v.co - centre).length / (max(1e-6, (z1 - z0)) * 0.62)))
            col = mix(lk['leaf_shadow'], lk['leaf_mid'], h * 1.2)
            col = mix(col, lk['leaf_lit'], facing * (0.35 + 0.65 * h))
            col = mix(lk['leaf_hollow'], col, 0.45 + 0.55 * outward)
            # A little per-clump variation, warm and cool.
            j = noise.noise(v.co * 0.9) * 0.025
            col = hue_shift(col, j, ds=0.0, dv=j * 0.6)
            if 'snow' in lk and v.normal.z > 0.35:
                # Snow lies where a tier faces up, brightest in the sun, blue in its own shade.
                lay = min(1.0, (v.normal.z - 0.35) / 0.3)
                col = mix(col, mix(lk['snow_shade'], lk['snow'], 0.3 + 0.7 * facing), lay)
            v[self.color] = (*col, 1.0)

    def build(self):
        self.trunk()
        for m in self.k.get('masses', []):
            self.mass(m[:3], m[3], self.k.get('squash', 0.82))
        for x, y, top, length in self.k.get('vines', []):
            self.vine(x, y, top, length)
        for t in self.k.get('tiers', []):
            self.cone(*t)
        self.paint_leaves()

    def finish(self, name):
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.color_attributes.active_color = mesh.color_attributes['Col']
        return obj


def preview(path, obj):
    """A Cycles still of the tree in a soft key and sky, on a neutral ground, painted colour as its base colour."""
    scene = bpy.context.scene
    mat = bpy.data.materials.new('paint')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.85
    obj.data.materials.append(mat)
    zmax = max(v.co.z for v in obj.data.vertices)
    wide = max(max(abs(v.co.x), abs(v.co.y)) for v in obj.data.vertices)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    d = max(zmax, wide * 2.2) * 1.55
    cam.location = (d * 0.55, -d, zmax * 0.55)
    cam.rotation_euler = (math.radians(84), 0, math.radians(29))
    cam.data.lens = 45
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
    scene.render.resolution_x = 480
    scene.render.resolution_y = 540
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[1:]
    kind, out = argv[0], argv[1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tree = Tree(KINDS[kind])
    tree.build()
    obj = tree.finish(f'tree-{kind}')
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
