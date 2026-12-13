"""Build a hub NPC as an authored, rigged, animated glTF (storybook-voxel V2).

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed):
    python3 -I frontend/scripts/art/build-hub-npc.py smith frontend/public/models/hub-smith.glb [preview.png]

The model is soft voxel: bevelled blocks with painted vertex colour (a top light, a cool foot, a warm crown), skinned
rigidly to an eight-bone rig (named without dots, which three's loader rewrites), with two looping clips: `idle` (4 s) and `walk` (1 s). The game draws it with its own toon material (render/HubNpcBody.jsx),
so the file carries geometry, COLOR_0, the skin and the clips, and no material: two skinned meshes, the body
(outlined) and its face paint (not outlined), named hub-<role> and hub-<role>-face. Blender is Z-up and faces -Y here; the
exporter writes glTF Y-up facing +Z, the direction the mob render's head and eyes face. The origin is 0.5 m above the
feet because the hub NPC stands at its ground plus 0.5 (systems/SpawnerSystem.jsx).
"""
import math
import sys

import bpy  # first: bpy puts bmesh and mathutils on the path
import bmesh
from mathutils import Color, Vector

FPS = 24
IDLE_FRAMES = 96  # a 4 s loop: one breath cycle is 2 s, the head's look is 4 s
WALK_FRAMES = 24  # a 1 s stride; the game scales its rate to the walking speed
FOOT_Z = -0.5


def srgb(hexstr):
    """A painted sRGB hex colour as the linear RGB a float colour attribute holds (and glTF's COLOR_0 carries)."""
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def shade(rgb, k):
    return tuple(max(0.0, min(1.0, c * k)) for c in rgb)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def warm_cool(rgb, t):
    """Shift a colour warmer (t > 0) or cooler (t < 0) by a little hue and value, as a painter does with light."""
    c = Color(rgb)
    h, s, v = c.h, c.s, c.v
    target = 0.08 if t > 0 else 0.62
    dh = ((target - h + 0.5) % 1.0) - 0.5
    c.hsv = ((h + dh * abs(t) * 0.12) % 1.0, min(1.0, s * (1 + 0.15 * abs(t))), v)
    return tuple(c)


# One look per hub NPC (world/npcSpawn.js HUB_NPCS). Colours are sRGB, as painted.
LOOKS = {
    'smith': {
        'skin': '#E2A57E', 'hair': '#9C3F22', 'shirt': '#E6D6B4', 'apron': '#7A5230', 'trousers': '#4B536A',
        'boots': '#3B2A1E', 'belt': '#2E2219', 'buckle': '#D8A33E', 'eye': '#1C1A22', 'brow': '#6E2A17',
        'blush': '#E88C7A', 'tool': 'hammer', 'braid': True,
    },
}


class Builder:
    def __init__(self, look):
        self.look = {k: (srgb(v) if isinstance(v, str) and v.startswith('#') else v) for k, v in look.items()}
        self.bm = bmesh.new()
        # One colour a vertex (not a face corner), so smooth-shaded blocks export without split vertices.
        self.color = self.bm.verts.layers.float_color.new('Col')
        self.deform = self.bm.verts.layers.deform.verify()
        self.groups = []

    def group(self, name):
        if name not in self.groups:
            self.groups.append(name)
        return self.groups.index(name)

    def block(self, centre, size, colour, bone, bevel=0.3, top=1.14, foot=0.76, warm=0.5, rot_x=0.0):
        """A bevelled block. `bevel` is the corner radius as a share of the smallest side; the paint runs from `foot`
        (a multiplier at the block's bottom) to `top`, warm at the top and cool at the foot."""
        cx, cy, cz = centre
        sx, sy, sz = size
        verts_before = set(self.bm.verts)
        made = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = made['verts']
        for v in verts:
            v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        edges = list({e for v in verts for e in v.link_edges})
        r = bevel * min(sx, sy, sz)
        if r > 0:
            bmesh.ops.bevel(self.bm, geom=verts + edges, offset=r, offset_type='OFFSET', segments=3, profile=0.5,
                            affect='EDGES', clamp_overlap=True)
        # The block is what the cube and its bevel added; bevel does not keep vertex tags, so compare sets.
        part = set(self.bm.verts) - verts_before
        if rot_x:
            c, s = math.cos(rot_x), math.sin(rot_x)
            for v in part:
                y, z = v.co.y, v.co.z
                v.co.y, v.co.z = y * c - z * s, y * s + z * c
        for v in part:
            v.co += Vector((cx, cy, cz))
        gi = self.group(bone)
        z0, z1 = cz - sz / 2, cz + sz / 2
        for v in part:
            t = max(0.0, min(1.0, (v.co.z - z0) / max(1e-6, z1 - z0)))
            c = warm_cool(shade(colour, foot + (top - foot) * t), warm * (t * 2 - 1))
            v[self.color] = (*c, 1.0)
        for v in part:
            v[self.deform][gi] = 1.0
        return part

    def finish(self, name):
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        for g in self.groups:
            obj.vertex_groups.new(name=g)
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.color_attributes.active_color = mesh.color_attributes['Col']
        return obj


def build_smith(b, f):
    """`b` is the body, which wears the ink outline; `f` is the face paint, which does not (an outline round an eye
    or a brow reads as spectacles)."""
    L = b.look
    # Legs and boots (bones leg_L, leg_R): the legs swing from the hip at z 0.25.
    for side, x in (('L', 0.17), ('R', -0.17)):
        bone = f'leg_{side}'
        b.block((x, 0.0, 0.0), (0.27, 0.3, 0.5), L['trousers'], bone, bevel=0.25)
        b.block((x, -0.04, -0.37), (0.31, 0.4, 0.26), L['boots'], bone, bevel=0.32, top=1.2)
    # Torso (spine): shirt, the leather apron over its front, a belt with a brass buckle.
    b.block((0, 0, 0.66), (0.74, 0.46, 0.78), L['shirt'], 'spine', bevel=0.22)
    b.block((0, -0.245, 0.48), (0.6, 0.06, 0.9), L['apron'], 'spine', bevel=0.35, top=1.18, foot=0.78)
    b.block((0, -0.255, 0.98), (0.34, 0.05, 0.14), L['apron'], 'spine', bevel=0.35)  # the bib
    b.block((0, -0.02, 0.33), (0.78, 0.58, 0.12), L['belt'], 'spine', bevel=0.3, top=1.3)  # over the apron
    f.block((0, -0.315, 0.33), (0.13, 0.04, 0.1), L['buckle'], 'spine', bevel=0.25, top=1.35, foot=0.95)
    # Arms (arm_L, arm_R hang from the shoulder at z 1.0): rolled sleeves, bare forearms, hands.
    for side, x in (('L', 0.5), ('R', -0.5)):
        bone = f'arm_{side}'
        b.block((x, 0, 0.84), (0.26, 0.3, 0.34), L['shirt'], bone, bevel=0.3)
        b.block((x, 0, 0.73), (0.28, 0.32, 0.1), shade(L['shirt'], 0.9), bone, bevel=0.35)  # the roll
        b.block((x, 0, 0.5), (0.22, 0.25, 0.38), L['skin'], bone, bevel=0.3)
        b.block((x, -0.01, 0.26), (0.24, 0.27, 0.16), shade(L['skin'], 0.95), bone, bevel=0.4)
    # The smith's hammer, gripped in the right hand, head forward.
    hx = -0.5
    b.block((hx, -0.16, 0.27), (0.08, 0.56, 0.08), srgb('#8A6239'), 'arm_R', bevel=0.4, top=1.15)
    b.block((hx, -0.44, 0.27), (0.17, 0.15, 0.3), srgb('#5E6672'), 'arm_R', bevel=0.16, top=1.35, foot=0.75)
    b.block((hx, -0.44, 0.27), (0.19, 0.17, 0.06), srgb('#3E444D'), 'arm_R', bevel=0.3)  # the band
    # Head (head bone, neck at z 1.06): a big storybook head, hair cap and fringe, braid down the back, face paint.
    b.block((0, 0, 1.06), (0.26, 0.24, 0.12), shade(L['skin'], 0.9), 'head', bevel=0.3)  # the neck
    b.block((0, 0, 1.38), (0.64, 0.6, 0.6), L['skin'], 'head', bevel=0.26, top=1.08, foot=0.9, warm=0.5)
    b.block((0, 0.04, 1.62), (0.7, 0.66, 0.2), L['hair'], 'head', bevel=0.4, top=1.2)
    b.block((0, 0.28, 1.4), (0.7, 0.14, 0.52), L['hair'], 'head', bevel=0.35)
    for x in (0.33, -0.33):
        b.block((x, 0.06, 1.44), (0.08, 0.5, 0.34), L['hair'], 'head', bevel=0.4)
    b.block((0.12, -0.27, 1.6), (0.34, 0.12, 0.14), L['hair'], 'head', bevel=0.45, rot_x=0.2)  # the fringe
    if L.get('braid'):
        for i, z in enumerate((1.22, 1.08, 0.95)):
            b.block((0, 0.38 + i * 0.02, z), (0.17 - i * 0.02, 0.15, 0.16), L['hair'], 'head', bevel=0.45)
        b.block((0, 0.42, 0.85), (0.1, 0.1, 0.06), L['buckle'], 'head', bevel=0.4)  # a brass tie
    for x in (0.14, -0.14):
        f.block((x, -0.3, 1.38), (0.09, 0.02, 0.12), L['eye'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
        f.block((x + 0.012, -0.31, 1.41), (0.03, 0.01, 0.03), srgb('#F4F1EA'), 'head', bevel=0.3, top=1, foot=1,
                warm=0)  # the catchlight
        f.block((x, -0.3, 1.5), (0.14, 0.02, 0.04), L['brow'], 'head', bevel=0.4, warm=0)
        f.block((x * 1.45, -0.302, 1.29), (0.1, 0.01, 0.05), L['blush'], 'head', bevel=0.4, warm=0)
    f.block((0, -0.32, 1.33), (0.08, 0.06, 0.09), shade(L['skin'], 1.02), 'head', bevel=0.4)  # the nose


RIG = {
    # name: (head, tail, parent), in Blender's Z-up, facing -Y.
    'root': ((0, 0, FOOT_Z), (0, 0, FOOT_Z + 0.2), None),
    'hips': ((0, 0, 0.25), (0, 0, 0.4), 'root'),
    'spine': ((0, 0, 0.3), (0, 0, 1.0), 'hips'),
    'head': ((0, 0, 1.02), (0, 0, 1.7), 'spine'),
    'arm_L': ((0.5, 0, 1.0), (0.5, 0, 0.25), 'spine'),
    'arm_R': ((-0.5, 0, 1.0), (-0.5, 0, 0.25), 'spine'),
    'leg_L': ((0.17, 0, 0.25), (0.17, 0, -0.5), 'hips'),
    'leg_R': ((-0.17, 0, 0.25), (-0.17, 0, -0.5), 'hips'),
}


def build_rig(meshes):
    arm_data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (h, t, parent) in RIG.items():
        eb = arm_data.edit_bones.new(name)
        eb.head, eb.tail = Vector(h), Vector(t)
        if parent:
            eb.parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for m in meshes:
        m.parent = arm
        mod = m.modifiers.new('skin', 'ARMATURE')
        mod.object = arm
    return arm


def key_walk(arm):
    """A 1 s stride, two steps: legs swing from the hip, arms swing against them, the body dips at each footfall."""
    action = bpy.data.actions.new('walk')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, WALK_FRAMES + 1, 2):
        ph = f / WALK_FRAMES * 2 * math.pi
        stride = math.sin(ph)
        pb['leg_L'].rotation_euler = (math.radians(26) * stride, 0, 0)
        pb['leg_R'].rotation_euler = (math.radians(-26) * stride, 0, 0)
        pb['arm_L'].rotation_euler = (math.radians(-18) * stride, 0, math.radians(-3))
        pb['arm_R'].rotation_euler = (math.radians(14) * stride - math.radians(6), 0, math.radians(3))
        pb['spine'].rotation_euler = (math.radians(3), math.radians(3) * stride, 0)
        pb['head'].rotation_euler = (math.radians(-2), math.radians(-2) * stride, 0)
        pb['hips'].location = (0, 0.03 * abs(math.cos(ph)) - 0.015, 0)
        for name in ('leg_L', 'leg_R', 'arm_L', 'arm_R', 'spine', 'head'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
        pb['hips'].keyframe_insert('location', frame=f)
    return action


def key_idle(arm):
    """A 4 s loop: a breath every 2 s (the spine lifts and the arms ease out), the head looks left and right over 4 s,
    a slow weight shift in the hips. Every curve starts and ends on the same value, so the loop has no seam."""
    action = bpy.data.actions.new('idle')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for p in pb:
        p.rotation_mode = 'XYZ'
    two_pi = 2 * math.pi
    step = 4
    for f in range(0, IDLE_FRAMES + 1, step):
        ph = f / IDLE_FRAMES * two_pi
        breath = math.sin(ph * 2)
        pb['spine'].rotation_euler = (math.radians(1.6) * breath, 0, 0)
        pb['spine'].location = (0, 0.012 * (breath + 1) / 2, 0)
        pb['head'].rotation_euler = (math.radians(-2.5) * breath, math.radians(9) * math.sin(ph),
                                     math.radians(3) * math.sin(ph + 1.1))
        pb['arm_L'].rotation_euler = (math.radians(3) * breath, 0, math.radians(-4) - math.radians(2) * breath)
        pb['arm_R'].rotation_euler = (math.radians(-6) + math.radians(2) * breath, 0,
                                      math.radians(4) + math.radians(1.5) * breath)
        pb['hips'].rotation_euler = (0, math.radians(1.5) * math.sin(ph), 0)
        for name in ('spine', 'head', 'arm_L', 'arm_R', 'hips'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
        pb['spine'].keyframe_insert('location', frame=f)
    return action


def preview(path, objs):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 48
    s.render.resolution_x, s.render.resolution_y = 720, 540
    s.view_settings.view_transform = 'Standard'
    mat = bpy.data.materials.new('preview')
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.8
    for o in objs:
        o.data.materials.append(mat)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, FOOT_Z))
    ground = bpy.context.object
    gm = bpy.data.materials.new('ground')
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.45, 0.22, 1)
    ground.data.materials.append(gm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), math.radians(-20), math.radians(-35))
    s.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.68, 0.85, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    s.world = world
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    target = Vector((0, 0, 0.6))
    cam.data.lens = 45
    s.frame_set(12)
    for suffix, at in (('', (2.3, -4.2, 1.6)), ('-back', (-2.0, 4.3, 1.8))):
        cam.location = Vector(at)
        cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = path.replace('.png', suffix + '.png')
        bpy.ops.render.render(write_still=True)
    for o in objs:
        o.data.materials.clear()


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    who, out = argv[0], argv[1]
    shot = argv[2] if len(argv) > 2 else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps = FPS
    s.frame_start, s.frame_end = 0, IDLE_FRAMES
    b, f = Builder(LOOKS[who]), Builder(LOOKS[who])
    build_smith(b, f)
    body = b.finish(f'hub-{who}')
    face = f.finish(f'hub-{who}-face')
    arm = build_rig([body, face])
    arm.animation_data_create()
    for p in arm.pose.bones:
        p.rotation_mode = 'XYZ'
    key_walk(arm)
    for p in arm.pose.bones:
        p.rotation_euler = (0, 0, 0)
        p.location = (0, 0, 0)
    key_idle(arm)
    if shot:
        preview(shot, [body, face])
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    face.select_set(True)
    arm.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE',
        export_vertex_color='ACTIVE', export_animations=True, export_anim_single_armature=True,
        export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_def_bones=False,
        export_texcoords=False, export_normals=True,
    )
    print('built', out, 'verts', sum(len(o.data.vertices) for o in (body, face)),
          'tris', sum(len(p.vertices) - 2 for o in (body, face) for p in o.data.polygons))


main()
