"""Build a character as an authored, rigged, animated glTF (storybook-voxel V2).

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed) and npx on the path:
    python3 -I frontend/scripts/art/build-character.py <who> frontend/src/render/models/<file>.glb [preview.png]
where <who> is a hub NPC role (smith, merchant, guide or healer: world/npcSpawn.js HUB_NPCS, file hub-<role>),
bonepicker (the wild skeleton, file mob-bonepicker), emberhusk (the smouldering husk, file mob-emberhusk) or ox (the
grazing ox, mob type cow, file mob-ox, on a four-legged rig).

The export is then quantized (QUANTIZE below): normals, colours and skin weights as normalized integers, which three's
GLTFLoader reads through KHR_mesh_quantization, a third smaller. Positions stay float: quantized positions are
rescaled through the inverse bind matrices, so the ink outline, which pushes the skin out along its normals before
skinning, would be drawn as thick as that scale.

The model is soft voxel: bevelled blocks with painted vertex colour (a top light, a cool foot, a warm crown), skinned
rigidly to an eight-bone rig (named without dots, which three's loader rewrites), with two looping clips, `idle` (4 s) and `walk` (1 s); the wild mobs also carry four combat clips (`windup`,
`strike`, `hit`, `death`: render/characterInstance.js plays them). The game draws it with its own toon material (render/CharacterBody.jsx),
so the file carries geometry, COLOR_0, the skin and the clips, and no material: two skinned meshes, the body
(outlined) and its face paint (not outlined), named hub-<role> and hub-<role>-face. Blender is Z-up and faces -Y here; the
exporter writes glTF Y-up facing +Z, the direction the mob render's head and eyes face. The origin is 0.5 m above the
feet because the hub NPC stands at its ground plus 0.5 (systems/SpawnerSystem.jsx).
"""
import math
import subprocess
import sys

import bpy  # first: bpy puts bmesh and mathutils on the path
import bmesh
from mathutils import Color, Vector

FPS = 24
IDLE_FRAMES = 96  # a 4 s loop: one breath cycle is 2 s, the head's look is 4 s
WALK_FRAMES = 24  # a 1 s stride; the game scales its rate to the walking speed
FOOT_Z = -0.5
# gltf-transform (MIT, Don McCurdy, the three.js glTF maintainer), pinned so a rebuild is byte-identical.
QUANTIZE = ['npx', '--yes', '@gltf-transform/cli@4.5.1', 'quantize', '--pattern', '{NORMAL,COLOR_*,WEIGHTS_*,JOINTS_*}',
            '--quantize-normal', '8', '--quantize-color', '8']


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
        'blush': '#E88C7A',
    },
    'merchant': {
        'skin': '#DDA07A', 'hair': '#6B3F22', 'shirt': '#D9B25A', 'vest': '#3F6B4A', 'trousers': '#6A4A33',
        'boots': '#3B2A1E', 'belt': '#2E2219', 'buckle': '#D8A33E', 'purse': '#8B5A2B', 'hat': '#7A4E2A',
        'band': '#B5483A', 'eye': '#1C1A22', 'brow': '#4E2C17', 'blush': '#E3846E',
    },
    'guide': {
        'skin': '#D4A07C', 'hair': '#C9C5BC', 'tunic': '#6B5A3A', 'cloak': '#4E5E3A', 'trousers': '#4A4238',
        'boots': '#2F241C', 'belt': '#2E2219', 'buckle': '#B8BEC6', 'shaft': '#7A5A38', 'steel': '#A3ADB8',
        'tassel': '#B5483A', 'eye': '#1C1A22', 'brow': '#9E9A92', 'blush': '#E09078',
    },
    'healer': {
        'skin': '#E8B48E', 'hair': '#7A4A2A', 'robe': '#6F8FA6', 'apron': '#EDE3CC', 'sash': '#9A6A4A',
        'scarf': '#F2EEE4', 'satchel': '#8B5A3A', 'leaf': '#5E8C4A', 'boots': '#4A3426', 'eye': '#1C1A22',
        'brow': '#5E3820', 'blush': '#EE9484',
    },
    # The Bonepicker (mob type skeleton): a skeleton scavenger in a torn mantle with a rusted pick, drawn a sixth larger
    # than the hub folk to fill the box mob's envelope (feet 0.6 m under the origin, about 2.7 m tall), with its own
    # rattling walk and its head tilting as it looks about.
    'bonepicker': {
        'mesh': 'mob-bonepicker', 'scale': 1.17, 'foot': -0.6, 'clips': 'bones',
        'bone': '#EDE6D0', 'cloth': '#3E3646', 'rust': '#8E7A6C', 'wood': '#8A6239', 'eye': '#1E1A1C',
        'glow': '#FF2A1A',
    },
    # The Ember Husk (mob type emberhusk): a body burnt to char that still smoulders, hunched, long in the arm, with
    # an ember heart glowing through its split chest and embers in its eyes, in the scorched rags it died in. It stands as
    # tall as the Bonepicker and fights with the same clips (its claws in place of the pick).
    'emberhusk': {
        'mesh': 'mob-emberhusk', 'scale': 1.15, 'foot': -0.6, 'clips': 'bones',
        'char': '#5A4741', 'ash': '#857669', 'rag': '#5C3A2C', 'claw': '#1E1A1A',
        'eye': '#140E0E', 'glow': '#FF5A1A',
    },
    # The Ox (mob type cow): a stocky, shaggy-shouldered ox on four legs, horns swept up and out (game/mobFeatures.js
    # gives the box ox the same), a pale muzzle. It is drawn at the box ox's size (body 1.2 x 1.0 x 1.6 m on 0.6 m
    # legs) on a four-legged rig: the same eight bones, the arms as its forelegs and the spine run along its back.
    'ox': {
        'mesh': 'mob-ox', 'scale': 1.0, 'foot': -0.6, 'clips': 'quad', 'rig': 'quad',
        'coat': '#8B5A34', 'mane': '#5E3A22', 'muzzle': '#E2C9A6', 'horn': '#EDE3C8', 'hoof': '#3A2C24',
        'eye': '#1C1A22', 'nose': '#4A2E26',
    },
    # The Boar (mob type pig): a bristly russet boar with a dark crest down its back, a pale snout and curling tusks,
    # drawn on the Ox's rig a fifth smaller, at the box pig's size, rooting where the Ox grazes.
    'boar': {
        'mesh': 'mob-boar', 'scale': 0.8, 'foot': -0.6, 'clips': 'quad', 'rig': 'quad',
        'coat': '#8A5638', 'crest': '#3E2A20', 'snout': '#D79A88', 'tusk': '#F1E8D2', 'hoof': '#2E241E',
        'eye': '#1C1A22', 'nose': '#4A2A26',
    },
    # The Husk (mob type zombie): a shambling, moss-grey dead farmhand, arms reaching out in front, in a torn shirt and
    # patched trousers, one boot gone, sunken eyes with a sickly green glow. It fights in the Bonepicker's clips.
    'husk': {
        'mesh': 'mob-husk', 'scale': 1.1, 'foot': -0.6, 'clips': 'shamble',
        'skin': '#8A9A72', 'shirt': '#6A6E58', 'trousers': '#4E4A5A', 'patch': '#7A5A3A', 'boot': '#3A2E26',
        'eye': '#141A10', 'mouth': '#2A1E1A', 'glow': '#B6F25A',
    },
    # The Moss Brute (mob type moss_brute): a hulking, stooped giant of stone and earth grown over with moss, huge
    # arms that hang to its knees, a small head sunk between boulder shoulders crowned with moss and a fern, amber eyes
    # deep in its brow. It stands half again as tall as the Bonepicker and fights in the same clips.
    'mossbrute': {
        'mesh': 'mob-mossbrute', 'scale': 1.5, 'foot': -0.6, 'clips': 'bones',
        'stone': '#7C7A72', 'moss': '#4E7A3A', 'earth': '#5A4634', 'fern': '#7AA84A', 'eye': '#16120C',
        'glow': '#FFB43A',
    },
    # The Duskhound (mob type duskhound): a lean, long-legged hound the colour of dusk, a dark mane of spikes over its
    # shoulders, a pale chest ruff, pricked ears and a bushy tail, cold violet eyes that glow, and bared fangs. It runs on
    # a narrower four-legged rig than the Ox, and fights in its own clips: a crouch, a lunge, a flinch, a fall.
    'duskhound': {
        'mesh': 'mob-duskhound', 'scale': 1.0, 'foot': -0.6, 'clips': 'hound', 'rig': 'hound',
        'fur': '#4E4058', 'mane': '#2A2232', 'ruff': '#9A8CA6', 'fang': '#EFE8DA', 'claw': '#1C1820',
        'eye': '#120E16', 'nose': '#0E0C10', 'glow': '#C49BFF',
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

    def block(self, centre, size, colour, bone, bevel=0.3, top=1.14, foot=0.76, warm=0.5, rot_x=0.0, segments=3):
        """A bevelled block. `bevel` is the corner radius as a share of the smallest side; the paint runs from `foot`
        (a multiplier at the block's bottom) to `top`, warm at the top and cool at the foot."""
        cx, cy, cz = centre
        sx, sy, sz = size
        verts_before = set(self.bm.verts)
        made = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = made['verts']
        for v in verts:
            v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        # In a fixed order: a set of BMEdges iterates by address, and bevel's faces follow the order it is given.
        self.bm.edges.index_update()
        edges = sorted({e for v in verts for e in v.link_edges}, key=lambda e: e.index)
        r = bevel * min(sx, sy, sz)
        if r > 0:
            bmesh.ops.bevel(self.bm, geom=verts + edges, offset=r, offset_type='OFFSET', segments=segments, profile=0.5,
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


def legs(b, trousers, boots):
    """Legs and boots (bones leg_L, leg_R): the legs swing from the hip at z 0.25."""
    for side, x in (('L', 0.17), ('R', -0.17)):
        bone = f'leg_{side}'
        b.block((x, 0.0, 0.0), (0.27, 0.3, 0.5), trousers, bone, bevel=0.25)
        b.block((x, -0.04, -0.37), (0.31, 0.4, 0.26), boots, bone, bevel=0.32, top=1.2)


def bare_arms(b, sleeve, skin):
    """Arms (arm_L, arm_R hang from the shoulder at z 1.0): rolled sleeves, bare forearms, hands."""
    for side, x in (('L', 0.5), ('R', -0.5)):
        bone = f'arm_{side}'
        b.block((x, 0, 0.84), (0.26, 0.3, 0.34), sleeve, bone, bevel=0.3)
        b.block((x, 0, 0.73), (0.28, 0.32, 0.1), shade(sleeve, 0.9), bone, bevel=0.35)  # the roll
        b.block((x, 0, 0.5), (0.22, 0.25, 0.38), skin, bone, bevel=0.3)
        b.block((x, -0.01, 0.26), (0.24, 0.27, 0.16), shade(skin, 0.95), bone, bevel=0.4)


def sleeved_arms(b, sleeve, cuff, skin, width=0.27):
    """Arms in full sleeves to a turned cuff, then the hand."""
    for side, x in (('L', 0.5), ('R', -0.5)):
        bone = f'arm_{side}'
        b.block((x, 0, 0.68), (width, width + 0.04, 0.66), sleeve, bone, bevel=0.3)
        b.block((x, 0, 0.37), (width + 0.03, width + 0.07, 0.09), cuff, bone, bevel=0.35)
        b.block((x, -0.01, 0.25), (0.23, 0.26, 0.15), skin, bone, bevel=0.4)


def head(b, skin):
    """The neck (head bone, from z 1.06) and a big storybook head."""
    b.block((0, 0, 1.06), (0.26, 0.24, 0.12), shade(skin, 0.9), 'head', bevel=0.3)
    b.block((0, 0, 1.38), (0.64, 0.6, 0.6), skin, 'head', bevel=0.26, top=1.08, foot=0.9, warm=0.5)


def face(f, L, blush=True, brow_z=1.5):
    """Eyes with a catchlight, brows, blush and a nose, painted on the head's front (-Y) and not outlined."""
    for x in (0.14, -0.14):
        f.block((x, -0.3, 1.38), (0.09, 0.02, 0.12), L['eye'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
        f.block((x + 0.012, -0.31, 1.41), (0.03, 0.01, 0.03), srgb('#F4F1EA'), 'head', bevel=0.3, top=1, foot=1,
                warm=0)  # the catchlight
        f.block((x, -0.3, brow_z), (0.14, 0.02, 0.04), L['brow'], 'head', bevel=0.4, warm=0)
        if blush:
            f.block((x * 1.45, -0.302, 1.29), (0.1, 0.01, 0.05), L['blush'], 'head', bevel=0.4, warm=0)
    f.block((0, -0.32, 1.33), (0.08, 0.06, 0.09), shade(L['skin'], 1.02), 'head', bevel=0.4)  # the nose


def build_smith(b, f):
    """`b` is the body, which wears the ink outline; `f` is the face paint, which does not (an outline round an eye
    or a brow reads as spectacles)."""
    L = b.look
    legs(b, L['trousers'], L['boots'])
    # Torso (spine): shirt, the leather apron over its front, a belt with a brass buckle.
    b.block((0, 0, 0.66), (0.74, 0.46, 0.78), L['shirt'], 'spine', bevel=0.22)
    b.block((0, -0.245, 0.48), (0.6, 0.06, 0.9), L['apron'], 'spine', bevel=0.35, top=1.18, foot=0.78)
    b.block((0, -0.255, 0.98), (0.34, 0.05, 0.14), L['apron'], 'spine', bevel=0.35)  # the bib
    b.block((0, -0.02, 0.33), (0.78, 0.58, 0.12), L['belt'], 'spine', bevel=0.3, top=1.3)  # over the apron
    f.block((0, -0.315, 0.33), (0.13, 0.04, 0.1), L['buckle'], 'spine', bevel=0.25, top=1.35, foot=0.95)
    bare_arms(b, L['shirt'], L['skin'])
    # The smith's hammer, gripped in the right hand, head forward.
    hx = -0.5
    b.block((hx, -0.16, 0.27), (0.08, 0.56, 0.08), srgb('#8A6239'), 'arm_R', bevel=0.4, top=1.15)
    b.block((hx, -0.44, 0.27), (0.17, 0.15, 0.3), srgb('#5E6672'), 'arm_R', bevel=0.16, top=1.35, foot=0.75)
    b.block((hx, -0.44, 0.27), (0.19, 0.17, 0.06), srgb('#3E444D'), 'arm_R', bevel=0.3)  # the band
    # Head: hair cap and fringe, a braid down the back.
    head(b, L['skin'])
    b.block((0, 0.04, 1.62), (0.7, 0.66, 0.2), L['hair'], 'head', bevel=0.4, top=1.2)
    b.block((0, 0.28, 1.4), (0.7, 0.14, 0.52), L['hair'], 'head', bevel=0.35)
    for x in (0.33, -0.33):
        b.block((x, 0.06, 1.44), (0.08, 0.5, 0.34), L['hair'], 'head', bevel=0.4)
    b.block((0.12, -0.27, 1.6), (0.34, 0.12, 0.14), L['hair'], 'head', bevel=0.45, rot_x=0.2)  # the fringe
    for i, z in enumerate((1.22, 1.08, 0.95)):
        b.block((0, 0.38 + i * 0.02, z), (0.17 - i * 0.02, 0.15, 0.16), L['hair'], 'head', bevel=0.45)
    b.block((0, 0.42, 0.85), (0.1, 0.1, 0.06), L['buckle'], 'head', bevel=0.4)  # a brass tie
    face(f, L)


def build_merchant(b, f):
    """Bram the Trader: stout, a green waistcoat over a mustard shirt, a broad hat, a full beard, a coin purse."""
    L = b.look
    legs(b, L['trousers'], L['boots'])
    # A deep, round torso: the shirt, and the waistcoat's two fronts (open on a strip of shirt) and its back.
    b.block((0, -0.02, 0.64), (0.8, 0.58, 0.8), L['shirt'], 'spine', bevel=0.3)
    for x in (0.21, -0.21):
        b.block((x, -0.3, 0.66), (0.3, 0.07, 0.74), L['vest'], 'spine', bevel=0.3, top=1.18)
    b.block((0, 0.27, 0.66), (0.78, 0.07, 0.74), L['vest'], 'spine', bevel=0.3, top=1.18)
    for z in (0.88, 0.7, 0.52):
        f.block((0.12, -0.34, z), (0.05, 0.02, 0.05), L['buckle'], 'spine', bevel=0.4, top=1.2, foot=1.0)
    b.block((0, -0.04, 0.3), (0.86, 0.66, 0.12), L['belt'], 'spine', bevel=0.3, top=1.3)
    f.block((0, -0.38, 0.3), (0.13, 0.04, 0.1), L['buckle'], 'spine', bevel=0.25, top=1.35, foot=0.95)
    b.block((0.33, -0.3, 0.17), (0.17, 0.13, 0.2), L['purse'], 'spine', bevel=0.45, top=1.2)  # the coin purse
    f.block((0.33, -0.375, 0.23), (0.08, 0.02, 0.04), L['buckle'], 'spine', bevel=0.4, top=1.2, foot=1.0)
    sleeved_arms(b, L['shirt'], shade(L['shirt'], 0.88), L['skin'], width=0.28)
    head(b, L['skin'])
    # A full beard and moustache (outlined: they are the body's shape, not paint), short hair at the sides.
    b.block((0, -0.2, 1.2), (0.58, 0.26, 0.26), L['hair'], 'head', bevel=0.42, top=1.12)
    b.block((0, -0.3, 1.27), (0.3, 0.08, 0.07), shade(L['hair'], 0.9), 'head', bevel=0.45)
    for x in (0.31, -0.31):
        b.block((x, 0.04, 1.36), (0.08, 0.5, 0.3), L['hair'], 'head', bevel=0.4)
    b.block((0, 0.26, 1.4), (0.66, 0.12, 0.36), L['hair'], 'head', bevel=0.35)
    # The broad hat: brim, crown and a red band.
    b.block((0, 0, 1.7), (0.96, 0.92, 0.07), L['hat'], 'head', bevel=0.3, top=1.2)
    b.block((0, 0.02, 1.83), (0.6, 0.56, 0.24), L['hat'], 'head', bevel=0.3, top=1.18)
    b.block((0, 0.02, 1.75), (0.63, 0.59, 0.07), L['band'], 'head', bevel=0.35)
    face(f, L, brow_z=1.52)


def build_guide(b, f):
    """Old Pike the Warden: a tall old soldier in a moss cloak with its hood down, a long grey beard, his pike."""
    L = b.look
    legs(b, L['trousers'], L['boots'])
    b.block((0, 0, 0.66), (0.72, 0.46, 0.8), L['tunic'], 'spine', bevel=0.22)
    b.block((0, -0.05, 0.27), (0.74, 0.5, 0.18), L['tunic'], 'spine', bevel=0.3, top=1.05)  # the skirt of the tunic
    b.block((0, -0.02, 0.4), (0.76, 0.52, 0.1), L['belt'], 'spine', bevel=0.3, top=1.3)
    f.block((0, -0.285, 0.4), (0.12, 0.04, 0.08), L['buckle'], 'spine', bevel=0.25, top=1.35, foot=0.95)
    # The cloak: a back panel to the knee and the hood rolled on the shoulders.
    b.block((0, 0.27, 0.55), (0.84, 0.08, 1.06), L['cloak'], 'spine', bevel=0.3, top=1.15, foot=0.72)
    b.block((0, 0.08, 1.02), (0.86, 0.6, 0.16), L['cloak'], 'spine', bevel=0.4, top=1.2)
    sleeved_arms(b, L['tunic'], L['cloak'], L['skin'])
    # The pike, upright in the right hand: shaft, a steel head and a red tassel.
    px = -0.5
    b.block((px, -0.05, 0.62), (0.07, 0.07, 2.16), L['shaft'], 'arm_R', bevel=0.4, top=1.15, foot=0.8)
    b.block((px, -0.05, 1.8), (0.06, 0.14, 0.24), L['steel'], 'arm_R', bevel=0.2, top=1.35, foot=0.85)
    b.block((px, -0.05, 1.66), (0.1, 0.1, 0.06), L['tassel'], 'arm_R', bevel=0.4)
    head(b, L['skin'])
    # A long grey beard down the chest, a moustache, a bald crown ringed with grey hair, heavy brows (in the paint).
    b.block((0, -0.22, 1.13), (0.5, 0.22, 0.36), L['hair'], 'head', bevel=0.42, top=1.12)
    b.block((0, -0.27, 0.9), (0.32, 0.14, 0.22), L['hair'], 'head', bevel=0.45, top=1.05, foot=0.85)
    b.block((0, -0.3, 1.27), (0.34, 0.08, 0.07), shade(L['hair'], 0.92), 'head', bevel=0.45)
    for x in (0.31, -0.31):
        b.block((x, 0.06, 1.42), (0.08, 0.48, 0.32), L['hair'], 'head', bevel=0.4)
    b.block((0, 0.27, 1.42), (0.66, 0.1, 0.34), L['hair'], 'head', bevel=0.35)
    face(f, L, blush=False, brow_z=1.5)


def build_healer(b, f):
    """Sister Wren: a dusty-blue robe to the ankle with a cream apron, a white headscarf, a satchel of herbs."""
    L = b.look
    legs(b, L['robe'], L['boots'])
    # The robe's skirt hangs from the hips, so it sways with them and the legs step under it.
    b.block((0, 0, 0.06), (0.7, 0.5, 0.56), L['robe'], 'hips', bevel=0.3, top=1.05, foot=0.8)
    b.block((0, 0, 0.66), (0.7, 0.44, 0.78), L['robe'], 'spine', bevel=0.22)
    b.block((0, -0.24, 0.36), (0.5, 0.06, 0.96), L['apron'], 'spine', bevel=0.35, top=1.15, foot=0.82)
    f.block((0, -0.275, 0.62), (0.12, 0.02, 0.12), L['leaf'], 'spine', bevel=0.45, top=1.15, foot=0.95)
    b.block((0, -0.02, 0.4), (0.74, 0.5, 0.08), L['sash'], 'spine', bevel=0.3, top=1.2)
    # The satchel at her left hip, hung from the sash, a sprig of herbs at its flap.
    b.block((0.33, -0.08, 0.28), (0.12, 0.3, 0.26), L['satchel'], 'spine', bevel=0.35, top=1.2)
    b.block((0.33, -0.23, 0.38), (0.06, 0.04, 0.08), L['leaf'], 'spine', bevel=0.4)
    sleeved_arms(b, L['robe'], L['apron'], L['skin'], width=0.26)
    head(b, L['skin'])
    # The headscarf: a cap, the back and the sides, a fringe of brown hair showing in front.
    b.block((0, 0.03, 1.62), (0.72, 0.68, 0.22), L['scarf'], 'head', bevel=0.4, top=1.12)
    b.block((0, 0.27, 1.34), (0.72, 0.14, 0.64), L['scarf'], 'head', bevel=0.35, top=1.1, foot=0.85)
    for x in (0.34, -0.34):
        b.block((x, 0.04, 1.38), (0.08, 0.56, 0.5), L['scarf'], 'head', bevel=0.4)
    b.block((0, -0.27, 1.6), (0.5, 0.1, 0.08), L['hair'], 'head', bevel=0.45)
    face(f, L, brow_z=1.51)


def build_bonepicker(b, f, g):
    """The Bonepicker: thin bones with knobbed joints, a ribcage with its gaps painted dark, a torn mantle on the
    shoulders, a rusted pick in the right hand, a skull with dark sockets. `g` is the eyes' glow, drawn unlit and only
    on a hostile."""
    L = b.look
    bone, cloth = L['bone'], L['cloth']
    for side, x in (('L', 0.15), ('R', -0.15)):
        leg = f'leg_{side}'
        b.block((x, 0.0, 0.06), (0.13, 0.14, 0.42), bone, leg, bevel=0.35)
        b.block((x, -0.01, -0.17), (0.17, 0.17, 0.09), shade(bone, 0.95), leg, bevel=0.4)  # the knee
        b.block((x, 0.0, -0.31), (0.11, 0.12, 0.22), bone, leg, bevel=0.35)
        b.block((x, -0.07, -0.44), (0.19, 0.3, 0.12), shade(bone, 0.92), leg, bevel=0.35)
    b.block((0, 0.0, 0.3), (0.48, 0.28, 0.14), bone, 'hips', bevel=0.35)  # the pelvis
    b.block((0, 0.06, 0.53), (0.12, 0.12, 0.36), shade(bone, 0.9), 'spine', bevel=0.35)  # the backbone
    b.block((0, -0.02, 0.84), (0.56, 0.4, 0.4), bone, 'spine', bevel=0.3)  # the ribcage
    for z in (0.74, 0.84, 0.94):
        f.block((0, -0.226, z), (0.4, 0.02, 0.035), L['eye'], 'spine', bevel=0.4, top=1.0, foot=1.0, warm=0)
    f.block((0, -0.227, 0.84), (0.05, 0.02, 0.3), shade(bone, 0.85), 'spine', bevel=0.4, warm=0)  # the breastbone
    b.block((0, 0.0, 1.03), (0.86, 0.18, 0.08), bone, 'spine', bevel=0.4)  # the collarbones
    # The torn mantle over the shoulders, one strip hanging down the back.
    b.block((0, 0.08, 1.07), (0.74, 0.44, 0.13), cloth, 'spine', bevel=0.4, top=1.2)
    b.block((0.08, 0.2, 0.8), (0.44, 0.06, 0.5), cloth, 'spine', bevel=0.35, foot=0.7)
    b.block((-0.16, 0.2, 0.62), (0.14, 0.05, 0.16), shade(cloth, 0.9), 'spine', bevel=0.4, foot=0.7)
    for side, x in (('L', 0.48), ('R', -0.48)):
        arm = f'arm_{side}'
        b.block((x, 0, 0.8), (0.11, 0.12, 0.38), bone, arm, bevel=0.35)
        b.block((x, 0, 0.59), (0.15, 0.15, 0.08), shade(bone, 0.95), arm, bevel=0.4)  # the elbow
        b.block((x, 0, 0.43), (0.1, 0.1, 0.28), bone, arm, bevel=0.35)
        b.block((x, -0.02, 0.25), (0.15, 0.17, 0.12), shade(bone, 0.93), arm, bevel=0.35)
    # The pick, gripped in the right hand: a haft held forward and a rusted spike.
    b.block((-0.48, -0.2, 0.25), (0.06, 0.54, 0.06), L['wood'], 'arm_R', bevel=0.4, top=1.15)
    b.block((-0.48, -0.45, 0.3), (0.08, 0.09, 0.56), L['rust'], 'arm_R', bevel=0.3, top=1.35, foot=0.7, rot_x=0.35)
    # The skull on its neck, with a separate jaw.
    b.block((0, -0.02, 1.11), (0.1, 0.1, 0.1), shade(bone, 0.9), 'head', bevel=0.4)
    b.block((0, -0.04, 1.4), (0.56, 0.56, 0.48), bone, 'head', bevel=0.3, top=1.06, foot=0.9)
    b.block((0, -0.1, 1.15), (0.42, 0.38, 0.12), shade(bone, 0.93), 'head', bevel=0.35)
    for x in (0.13, -0.13):
        f.block((x, -0.32, 1.41), (0.15, 0.02, 0.14), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        g.block((x, -0.332, 1.405), (0.06, 0.02, 0.06), L['glow'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
    f.block((0, -0.32, 1.29), (0.07, 0.02, 0.07), L['eye'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)  # the nose
    f.block((0, -0.292, 1.18), (0.3, 0.02, 0.025), L['eye'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)  # the teeth


def build_emberhusk(b, f, g):
    """The Ember Husk: a charred, hunched body under a three-spiked crown, its shoulders ash-grey where the fire burnt hottest, scorched rags
    at the hips and one shoulder, long arms ending in black claws, an ember heart glowing through a split in the chest
    with cracks running from it, and ember eyes in dark sockets. `g` is the glow, drawn unlit while it is hostile (always, for a husk)."""
    L = b.look
    char, ash, rag = L['char'], L['ash'], L['rag']
    # Char is dark, so its paint runs over a wider range of value and warmth than cloth or bone: a glowing warm crown
    # to a cold, sooty foot, or it reads as one flat black.
    burnt = {'top': 1.45, 'foot': 0.6, 'warm': 0.9}
    for side, x in (('L', 0.16), ('R', -0.16)):
        leg = f'leg_{side}'
        b.block((x, 0.0, 0.04), (0.19, 0.2, 0.44), char, leg, bevel=0.35, **burnt)
        b.block((x, 0.0, -0.29), (0.16, 0.17, 0.3), char, leg, bevel=0.35, **burnt)
        b.block((x, -0.06, -0.44), (0.2, 0.3, 0.12), shade(char, 0.8), leg, bevel=0.35, **burnt)
    b.block((0, 0.0, 0.3), (0.5, 0.3, 0.2), char, 'hips', bevel=0.35, **burnt)
    # The rags at the hips: a scorched wrap, burnt dark at its hem.
    b.block((0, 0.0, 0.26), (0.56, 0.36, 0.2), rag, 'hips', bevel=0.35, top=1.2, foot=0.55)
    # The torso, hunched forward over its hips, and its ash-grey shoulders.
    b.block((0, -0.04, 0.72), (0.58, 0.38, 0.62), char, 'spine', bevel=0.3, rot_x=0.18, **burnt)
    b.block((0, 0.02, 1.02), (0.74, 0.36, 0.16), ash, 'spine', bevel=0.4, top=1.15)
    b.block((0.2, 0.0, 1.0), (0.32, 0.42, 0.22), rag, 'spine', bevel=0.4, foot=0.8)  # a rag over the left shoulder
    # The ember heart shows through a split in the chest; thin cracks run up and down from it.
    f.block((0.02, -0.246, 0.76), (0.16, 0.02, 0.16), L['eye'], 'spine', bevel=0.45, top=1.0, foot=1.0, warm=0)
    g.block((0.02, -0.256, 0.76), (0.1, 0.02, 0.1), L['glow'], 'spine', bevel=0.45, top=1.0, foot=1.0, warm=0)
    for x, z, h in ((-0.04, 0.92, 0.14), (0.07, 0.6, 0.14)):
        g.block((x, -0.248, z), (0.03, 0.02, h), L['glow'], 'spine', bevel=0.4, top=1.0, foot=1.0, warm=0)
    for side, x in (('L', 0.47), ('R', -0.47)):
        arm = f'arm_{side}'
        b.block((x, 0, 0.82), (0.16, 0.17, 0.38), char, arm, bevel=0.35, **burnt)
        b.block((x, 0, 0.48), (0.13, 0.14, 0.36), char, arm, bevel=0.35, **burnt)
        b.block((x, -0.02, 0.24), (0.17, 0.19, 0.14), shade(char, 0.85), arm, bevel=0.35, **burnt)
        for dx in (-0.04, 0.04):  # black claws
            b.block((x + dx, -0.06, 0.13), (0.04, 0.05, 0.14), L['claw'], arm, bevel=0.35, top=1.3, foot=0.8)
    # The head, low between the shoulders, with an ash crown, dark sockets and ember eyes, and a burnt jaw.
    b.block((0, -0.04, 1.1), (0.14, 0.14, 0.12), shade(char, 0.9), 'head', bevel=0.4, **burnt)
    b.block((0, -0.06, 1.33), (0.48, 0.48, 0.44), char, 'head', bevel=0.3, **burnt)
    # Its charred crown (game/mobFeatures.js gives the husk the same three spikes): centre tallest, ash-tipped.
    for x, h in ((-0.15, 0.2), (0.0, 0.3), (0.15, 0.2)):
        b.block((x, -0.04, 1.55 + h / 2 - 0.02), (0.1, 0.12, h), char, 'head', bevel=0.35, top=1.7, foot=0.8, warm=0.9)
    b.block((0, -0.12, 1.13), (0.34, 0.3, 0.1), shade(char, 0.85), 'head', bevel=0.35, **burnt)
    for x in (0.11, -0.11):
        f.block((x, -0.302, 1.37), (0.14, 0.02, 0.1), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        g.block((x, -0.314, 1.365), (0.07, 0.02, 0.045), L['glow'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
    f.block((0, -0.29, 1.2), (0.22, 0.02, 0.04), L['eye'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)  # the mouth


def build_ox(b, f):
    """The Ox: a deep barrel of a body with a shaggy darker hump over the shoulders, four sturdy legs on dark hooves, a
    heavy head carried low and forward with a pale muzzle, horns swept up and out, and a tufted tail. Blender's -Y is
    its front, so the head is at -Y; the feet stand at the rig's foot."""
    L = b.look
    coat, mane = L['coat'], L['mane']
    b.block((0, 0.1, 0.62), (1.1, 1.5, 0.92), coat, 'spine', bevel=0.3, top=1.18, foot=0.8)  # the barrel
    b.block((0, -0.42, 0.98), (1.06, 0.62, 0.42), mane, 'spine', bevel=0.4, top=1.2, foot=0.85)  # the shoulder hump
    b.block((0, 0.62, 0.66), (1.0, 0.5, 0.84), coat, 'hips', bevel=0.35, top=1.15, foot=0.8)  # the rump
    b.block((0, 0.9, 0.62), (0.1, 0.1, 0.5), coat, 'hips', bevel=0.4, rot_x=-0.35)  # the tail
    b.block((0, 0.99, 0.36), (0.16, 0.14, 0.18), mane, 'hips', bevel=0.45)  # its tuft
    for side, x in (('L', 0.36), ('R', -0.36)):
        for bone, y in ((f'arm_{side}', -0.42), (f'leg_{side}', 0.58)):
            b.block((x, y, -0.1), (0.26, 0.28, 0.6), coat if bone.startswith('leg') else mane, bone, bevel=0.35, foot=0.75)
            b.block((x, y - 0.02, -0.44), (0.28, 0.3, 0.14), L['hoof'], bone, bevel=0.35)
    # The head, low and forward, with a pale muzzle, horns swept up and out, and ears.
    b.block((0, -0.98, 0.88), (0.62, 0.56, 0.58), coat, 'head', bevel=0.3, top=1.15, foot=0.85)
    b.block((0, -1.3, 0.74), (0.5, 0.26, 0.36), L['muzzle'], 'head', bevel=0.4, top=1.08)
    for side in (1, -1):
        b.block((side * 0.36, -0.94, 1.12), (0.3, 0.13, 0.12), L['horn'], 'head', bevel=0.45, top=1.1, foot=0.85)
        b.block((side * 0.52, -0.94, 1.27), (0.1, 0.1, 0.26), L['horn'], 'head', bevel=0.45, top=1.2)
        b.block((side * 0.38, -0.86, 0.94), (0.18, 0.08, 0.12), mane, 'head', bevel=0.45)  # an ear
        f.block((side * 0.2, -1.265, 0.98), (0.1, 0.02, 0.09), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        f.block((side * 0.11, -1.44, 0.76), (0.07, 0.02, 0.06), L['nose'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)


def build_husk(b, f, g):
    """The Husk: a thin, stooped body in a torn shirt and patched trousers, one bare foot, long arms (the clip holds them
    out in front), a lolling head with sunken eyes glowing green, a slack dark mouth and a few strands of hair."""
    L = b.look
    skin, shirt = L['skin'], L['shirt']
    for side, x in (('L', 0.17), ('R', -0.17)):
        leg = f'leg_{side}'
        b.block((x, 0.0, 0.02), (0.25, 0.28, 0.52), L['trousers'], leg, bevel=0.28, foot=0.7)
        if side == 'L':
            b.block((x, -0.04, -0.37), (0.29, 0.38, 0.24), L['boot'], leg, bevel=0.32, top=1.2)
        else:
            b.block((x, 0.0, -0.33), (0.18, 0.2, 0.2), skin, leg, bevel=0.35)  # the bare shin
            b.block((x, -0.06, -0.45), (0.2, 0.32, 0.1), shade(skin, 0.9), leg, bevel=0.35)
    b.block((0.14, -0.15, 0.08), (0.12, 0.02, 0.14), L['patch'], 'leg_L', bevel=0.4)  # a patch on the knee
    b.block((0, 0.0, 0.3), (0.52, 0.3, 0.18), L['trousers'], 'hips', bevel=0.3)
    b.block((0, -0.03, 0.7), (0.56, 0.34, 0.6), shirt, 'spine', bevel=0.28, rot_x=0.14, top=1.15, foot=0.75)
    b.block((0.12, -0.2, 0.62), (0.2, 0.02, 0.16), skin, 'spine', bevel=0.4, rot_x=0.14)  # a rip, the skin showing
    b.block((0, 0.02, 1.0), (0.62, 0.3, 0.12), shade(shirt, 0.9), 'spine', bevel=0.4)  # the hunched shoulders
    for side, x in (('L', 0.45), ('R', -0.45)):
        arm = f'arm_{side}'
        b.block((x, 0, 0.82), (0.22, 0.25, 0.34), shirt, arm, bevel=0.3)
        b.block((x, 0, 0.5), (0.15, 0.16, 0.38), skin, arm, bevel=0.35)
        b.block((x, -0.02, 0.27), (0.19, 0.21, 0.14), shade(skin, 0.95), arm, bevel=0.4)
    b.block((0, -0.04, 1.08), (0.18, 0.16, 0.12), shade(skin, 0.9), 'head', bevel=0.4)
    b.block((0, -0.06, 1.34), (0.52, 0.5, 0.48), skin, 'head', bevel=0.3, top=1.08, foot=0.85)
    for x, z in ((-0.14, 1.6), (0.05, 1.62), (0.18, 1.59)):
        b.block((x, 0.02, z), (0.06, 0.18, 0.06), L['trousers'], 'head', bevel=0.4)  # strands of hair
    for x in (0.12, -0.12):
        f.block((x, -0.312, 1.38), (0.14, 0.02, 0.12), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        g.block((x, -0.324, 1.375), (0.06, 0.02, 0.05), L['glow'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
    f.block((0.02, -0.31, 1.2), (0.18, 0.02, 0.08), L['mouth'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)


def build_mossbrute(b, f, g):
    """The Moss Brute: thick stone legs, a barrel of earth for a body under boulder shoulders, moss over the back and
    shoulders, arms like tree trunks ending in great stone fists, a small head sunk low with moss and a fern on top, and
    amber eyes in a heavy brow."""
    L = b.look
    stone, moss, earth = L['stone'], L['moss'], L['earth']
    for side, x in (('L', 0.18), ('R', -0.18)):
        leg = f'leg_{side}'
        b.block((x, 0.0, 0.0), (0.32, 0.34, 0.5), stone, leg, bevel=0.3, foot=0.7)
        b.block((x, -0.04, -0.38), (0.36, 0.42, 0.24), shade(stone, 0.85), leg, bevel=0.32)
    b.block((0, 0.0, 0.32), (0.62, 0.42, 0.22), earth, 'hips', bevel=0.35)
    b.block((0, 0.0, 0.66), (0.72, 0.5, 0.56), earth, 'spine', bevel=0.35, rot_x=0.2, top=1.15, foot=0.8)  # the body
    for side in (1, -1):
        b.block((side * 0.34, 0.04, 1.0), (0.42, 0.5, 0.36), stone, 'spine', bevel=0.3, top=1.25, foot=0.85)  # a shoulder
        b.block((side * 0.34, 0.08, 1.2), (0.38, 0.42, 0.1), moss, 'spine', bevel=0.45, top=1.25)
    b.block((0, 0.2, 0.86), (0.6, 0.18, 0.46), moss, 'spine', bevel=0.4, top=1.25, foot=0.85)  # moss down its back
    for side, x in (('L', 0.54), ('R', -0.54)):
        arm = f'arm_{side}'
        b.block((x, 0, 0.78), (0.3, 0.32, 0.44), stone, arm, bevel=0.3)
        b.block((x, 0, 0.44), (0.26, 0.28, 0.36), shade(stone, 0.92), arm, bevel=0.3)
        b.block((x, -0.02, 0.17), (0.36, 0.38, 0.26), shade(stone, 0.85), arm, bevel=0.32, top=1.2)  # the fist
        b.block((x, 0.06, 0.9), (0.32, 0.12, 0.2), moss, arm, bevel=0.45)
    b.block((0, -0.12, 1.22), (0.4, 0.36, 0.36), stone, 'head', bevel=0.3, top=1.15, foot=0.85)
    b.block((0, -0.1, 1.42), (0.44, 0.38, 0.1), moss, 'head', bevel=0.45, top=1.25)  # the moss crown
    for dx, rot in ((-0.06, 0.3), (0.06, -0.2)):
        b.block((dx, -0.05, 1.56), (0.06, 0.05, 0.24), L['fern'], 'head', bevel=0.4, rot_x=rot, top=1.3)  # a fern
    b.block((0, -0.31, 1.3), (0.36, 0.06, 0.07), shade(stone, 0.8), 'head', bevel=0.4)  # the heavy brow
    for x in (0.09, -0.09):
        f.block((x, -0.302, 1.25), (0.1, 0.02, 0.07), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        g.block((x, -0.314, 1.25), (0.05, 0.02, 0.035), L['glow'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
    f.block((0, -0.302, 1.12), (0.18, 0.02, 0.04), L['eye'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)  # the mouth


def build_boar(b, f):
    """The Boar: a round, deep body higher at the shoulder, a dark bristle crest from the nape down the spine, short
    legs on dark trotters, a wedge of a head with a pale snout disc, two tusks curling up, small ears and a thin tail.
    Drawn in the Ox's frame (its legs on the rig's leg points) and scaled down as a whole."""
    L = b.look
    coat, crest = L['coat'], L['crest']
    b.block((0, 0.05, 0.6), (1.04, 1.4, 0.9), coat, 'spine', bevel=0.4, top=1.2, foot=0.78)  # the body
    b.block((0, -0.36, 0.86), (0.98, 0.6, 0.6), coat, 'spine', bevel=0.4, top=1.2, foot=0.85)  # the high shoulders
    b.block((0, 0.6, 0.6), (0.94, 0.46, 0.76), coat, 'hips', bevel=0.42, top=1.15, foot=0.8)  # the rump
    for i, (y, z, h) in enumerate(((-0.62, 1.18, 0.26), (-0.36, 1.2, 0.24), (-0.1, 1.12, 0.2), (0.16, 1.06, 0.16))):
        b.block((0, y, z), (0.2, 0.26, h), crest, 'spine', bevel=0.4, top=1.25, foot=0.9)  # the bristle crest
    b.block((0, 0.84, 0.72), (0.06, 0.06, 0.3), coat, 'hips', bevel=0.4, rot_x=-0.5)  # the thin tail
    b.block((0, 0.9, 0.56), (0.1, 0.08, 0.12), crest, 'hips', bevel=0.45)  # its tuft
    for side, x in (('L', 0.36), ('R', -0.36)):
        for bone, y in ((f'arm_{side}', -0.42), (f'leg_{side}', 0.58)):
            b.block((x, y, -0.08), (0.24, 0.26, 0.58), coat, bone, bevel=0.35, foot=0.72)
            b.block((x, y - 0.02, -0.44), (0.26, 0.28, 0.14), L['hoof'], bone, bevel=0.35)
    # The head, a wedge carried low, the snout disc, the tusks curling up from the jaw, the ears.
    b.block((0, -0.96, 0.8), (0.66, 0.6, 0.62), coat, 'head', bevel=0.35, top=1.15, foot=0.85)
    b.block((0, -1.28, 0.7), (0.44, 0.3, 0.36), coat, 'head', bevel=0.4, top=1.1, foot=0.9)
    b.block((0, -1.44, 0.7), (0.36, 0.06, 0.3), L['snout'], 'head', bevel=0.45, top=1.06)
    for side in (1, -1):
        b.block((side * 0.22, -1.24, 0.6), (0.07, 0.08, 0.16), L['tusk'], 'head', bevel=0.45, top=1.15, foot=0.9)
        b.block((side * 0.25, -1.27, 0.71), (0.06, 0.07, 0.1), L['tusk'], 'head', bevel=0.45, top=1.2, rot_x=-0.5)
        b.block((side * 0.3, -0.78, 1.14), (0.16, 0.08, 0.22), crest, 'head', bevel=0.4, rot_x=0.35)  # an ear
        f.block((side * 0.2, -1.265, 0.94), (0.09, 0.02, 0.08), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        f.block((side * 0.09, -1.48, 0.7), (0.06, 0.02, 0.09), L['nose'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)


def build_duskhound(b, f, g):
    """The Duskhound: a deep chest and a tucked waist on long legs, a mane of dark spikes over the shoulders, a pale ruff
    under the throat, a long head with a narrow muzzle and bared fangs, tall pricked ears, a bushy tail held out, black
    claws, and violet eyes glowing in dark sockets. `g` is the glow, drawn unlit (a hostile)."""
    L = b.look
    fur, mane, ruff = L['fur'], L['mane'], L['ruff']
    b.block((0, -0.36, 0.64), (0.6, 0.66, 0.72), fur, 'spine', bevel=0.38, top=1.25, foot=0.8)  # the deep chest
    b.block((0, 0.12, 0.66), (0.46, 0.56, 0.48), fur, 'spine', bevel=0.4, top=1.2, foot=0.8)  # the tucked waist
    b.block((0, 0.56, 0.66), (0.52, 0.42, 0.56), fur, 'hips', bevel=0.4, top=1.2, foot=0.8)  # the haunch
    b.block((0, -0.62, 0.54), (0.42, 0.24, 0.5), ruff, 'spine', bevel=0.4, top=1.15, foot=0.85)  # the chest ruff
    for y, z, h in ((-0.6, 1.08, 0.28), (-0.4, 1.1, 0.3), (-0.2, 1.03, 0.24), (0.0, 0.96, 0.18)):
        b.block((0, y, z), (0.16, 0.18, h), mane, 'spine', bevel=0.35, top=1.35, foot=0.9, rot_x=0.45)  # the mane spikes
    b.block((0, 0.98, 0.86), (0.2, 0.7, 0.22), fur, 'hips', bevel=0.45, top=1.25, foot=0.85, rot_x=0.45)  # the tail
    b.block((0, 1.3, 1.02), (0.16, 0.2, 0.16), ruff, 'hips', bevel=0.45, top=1.1)  # its pale tip
    for side, x in (('L', 0.24), ('R', -0.24)):
        for bone, y in ((f'arm_{side}', -0.42), (f'leg_{side}', 0.58)):
            hind = bone.startswith('leg')
            b.block((x, y + (0.04 if hind else 0), 0.14), (0.22, 0.3 if hind else 0.22, 0.56), fur, bone, bevel=0.4, foot=0.8)
            b.block((x, y, -0.25), (0.16, 0.17, 0.38), shade(fur, 0.9), bone, bevel=0.35, foot=0.75)
            b.block((x, y - 0.04, -0.45), (0.18, 0.24, 0.1), shade(fur, 0.8), bone, bevel=0.4)  # the paw
            b.block((x, y - 0.17, -0.46), (0.14, 0.05, 0.06), L['claw'], bone, bevel=0.35)  # the black claws
    # The head on its neck: the skull, the long narrow muzzle, the lower jaw a little open with the fangs, the ears.
    b.block((0, -0.8, 0.92), (0.32, 0.3, 0.34), fur, 'head', bevel=0.4, top=1.2, foot=0.85)  # the neck
    b.block((0, -1.0, 1.06), (0.48, 0.42, 0.4), fur, 'head', bevel=0.35, top=1.2, foot=0.85)
    b.block((0, -1.32, 1.0), (0.24, 0.42, 0.18), fur, 'head', bevel=0.4, top=1.15, foot=0.9)  # the muzzle
    b.block((0, -1.28, 0.86), (0.2, 0.36, 0.08), shade(fur, 0.85), 'head', bevel=0.4)  # the lower jaw
    for side in (1, -1):
        b.block((side * 0.15, -0.94, 1.34), (0.12, 0.08, 0.3), mane, 'head', bevel=0.35, top=1.3, rot_x=0.2)  # an ear
        b.block((side * 0.08, -1.46, 0.9), (0.04, 0.04, 0.1), L['fang'], 'head', bevel=0.4, top=1.1)  # a fang
        f.block((side * 0.13, -1.212, 1.12), (0.12, 0.02, 0.07), L['eye'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        g.block((side * 0.13, -1.224, 1.12), (0.06, 0.02, 0.04), L['glow'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
    f.block((0, -1.535, 1.04), (0.1, 0.02, 0.08), L['nose'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)


BUILDERS = {'husk': build_husk, 'mossbrute': build_mossbrute, 'duskhound': build_duskhound, 'boar': build_boar, 'ox': build_ox, 'emberhusk': build_emberhusk, 'bonepicker': build_bonepicker, 'smith': build_smith, 'merchant': build_merchant, 'guide': build_guide, 'healer': build_healer}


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


def quad_rig(x=0.36):
    """The four-legged rig: the same eight names, so render/characterInstance.js needs nothing new. The spine runs along
    the back to the shoulders (-Y), the arms are the forelegs, the legs the hind legs, the hips the rump; `x` is how far
    each leg stands out from the middle."""
    return {
        'root': ((0, 0, FOOT_Z), (0, 0, FOOT_Z + 0.2), None),
        'hips': ((0, 0.55, 0.6), (0, 0.55, 0.75), 'root'),
        'spine': ((0, 0.55, 0.62), (0, -0.6, 0.62), 'hips'),
        'head': ((0, -0.72, 0.86), (0, -1.25, 0.8), 'spine'),
        'arm_L': ((x, -0.42, 0.28), (x, -0.42, -0.5), 'spine'),
        'arm_R': ((-x, -0.42, 0.28), (-x, -0.42, -0.5), 'spine'),
        'leg_L': ((x, 0.58, 0.28), (x, 0.58, -0.5), 'hips'),
        'leg_R': ((-x, 0.58, 0.28), (-x, 0.58, -0.5), 'hips'),
    }


RIGS = {'biped': RIG, 'quad': quad_rig(), 'hound': quad_rig(0.24)}


def build_rig(meshes, rig=RIG):
    arm_data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (h, t, parent) in rig.items():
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


def key_bones_walk(arm):
    """A 1 s rattling walk: stiff legs, the arms swinging against them in jerks (the swing is eased so it snaps through
    the middle and hangs at either end), the skull bobbing and the backbone twisting. Every curve ends where it starts."""
    action = bpy.data.actions.new('walk')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, WALK_FRAMES + 1, 2):
        ph = f / WALK_FRAMES * 2 * math.pi
        stride = math.sin(ph)
        jerk = math.copysign(abs(stride) ** 0.45, stride)
        pb['leg_L'].rotation_euler = (math.radians(24) * stride, 0, 0)
        pb['leg_R'].rotation_euler = (math.radians(-24) * stride, 0, 0)
        pb['arm_L'].rotation_euler = (math.radians(-20) * jerk, 0, math.radians(-4))
        pb['arm_R'].rotation_euler = (math.radians(12) * jerk - math.radians(8), 0, math.radians(4))
        pb['spine'].rotation_euler = (math.radians(2), math.radians(7) * stride, 0)
        pb['head'].rotation_euler = (math.radians(-4) * math.sin(ph * 2), math.radians(-6) * stride, 0)
        pb['hips'].location = (0, 0.03 * abs(math.cos(ph)) - 0.015, 0)
        for name in ('leg_L', 'leg_R', 'arm_L', 'arm_R', 'spine', 'head'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
        pb['hips'].keyframe_insert('location', frame=f)
    return action


def key_bones_idle(arm):
    """A 4 s look about: the skull tilts to one side, then the other, as if listening, the arms hang and sway a little,
    the backbone rocks. The loop has no seam."""
    action = bpy.data.actions.new('idle')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, IDLE_FRAMES + 1, 4):
        ph = f / IDLE_FRAMES * 2 * math.pi
        pb['head'].rotation_euler = (math.radians(3) * math.sin(ph * 2), math.radians(14) * math.sin(ph),
                                     math.radians(12) * math.sin(ph + 0.6))
        pb['spine'].rotation_euler = (math.radians(1.5) * math.sin(ph * 2), math.radians(3) * math.sin(ph), 0)
        pb['arm_L'].rotation_euler = (math.radians(4) * math.sin(ph + 0.4), 0, math.radians(-3))
        pb['arm_R'].rotation_euler = (math.radians(-8) + math.radians(4) * math.sin(ph + 2.0), 0, math.radians(3))
        pb['hips'].rotation_euler = (0, math.radians(2) * math.sin(ph), 0)
        for name in ('spine', 'head', 'arm_L', 'arm_R', 'hips'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
    return action


def key_poses(arm, name, poses):
    """An action from a few held poses: `poses` is [(frame, {bone: (x, y, z) degrees}, {bone: (x, y, z) metres})].
    Every bone any pose names is keyed in every pose (at rest where a pose leaves it out), so no channel drifts between
    keys. In the bone's own frame: an arm or leg (pointing down) swings back on +X and toward -X world on +Z; the spine
    and head nod forward on +X; the hips' +Y location is up."""
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    rot_bones = sorted({b for _, r, _ in poses for b in r})
    loc_bones = sorted({b for _, _, l in poses for b in l})
    for frame, rots, locs in poses:
        for b in rot_bones:
            pb[b].rotation_euler = tuple(math.radians(v) for v in rots.get(b, (0, 0, 0)))
            pb[b].keyframe_insert('rotation_euler', frame=frame)
        for b in loc_bones:
            pb[b].location = locs.get(b, (0, 0, 0))
            pb[b].keyframe_insert('location', frame=frame)
    return action


# The Bonepicker's stance between its looping clips: the pick arm held a little forward, as idle starts.
BONES_REST = {'arm_R': (-8, 0, 3), 'arm_L': (0, 0, -3)}


def key_bones_windup(arm):
    """The windup, 12 frames that the game scrubs across its windup (game/attackTelegraph.js WINDUP_MS), not played on
    a clock: from rest, the pick swings back and up over the shoulder, the backbone arches back, the free arm reaches
    forward to balance and the right foot steps back. Readable from across the fight: the raised pick is the warning."""
    coiled = {'arm_R': (160, 0, 24), 'arm_L': (-35, 0, -12), 'spine': (-14, -10, 0), 'head': (-12, 0, 0),
              'leg_L': (-14, 0, 0), 'leg_R': (16, 0, 0), 'hips': (0, 6, 0)}
    return key_poses(arm, 'windup', [
        (0, BONES_REST, {}),
        (6, {'arm_R': (95, 0, 14), 'arm_L': (-20, 0, -8), 'spine': (-7, -5, 0), 'head': (-6, 0, 0),
             'leg_L': (-8, 0, 0), 'leg_R': (9, 0, 0), 'hips': (0, 3, 0)}, {'hips': (0, -0.03, 0)}),
        (12, coiled, {'hips': (0, -0.06, 0)}),
    ])


def key_bones_strike(arm):
    """The strike, 8 frames (a third of a second) played once when the windup ends: the pick comes over and down in
    front by frame 3, the backbone folds into it, then it eases back to rest."""
    return key_poses(arm, 'strike', [
        (0, {'arm_R': (160, 0, 24), 'arm_L': (-35, 0, -12), 'spine': (-14, -10, 0), 'head': (-12, 0, 0),
             'leg_L': (-14, 0, 0), 'leg_R': (16, 0, 0), 'hips': (0, 6, 0)}, {'hips': (0, -0.06, 0)}),
        (3, {'arm_R': (-75, 0, 6), 'arm_L': (25, 0, -16), 'spine': (26, 8, 0), 'head': (14, 0, 0),
             'leg_L': (-20, 0, 0), 'leg_R': (12, 0, 0), 'hips': (0, -6, 0)}, {'hips': (0, -0.1, 0)}),
        (5, {'arm_R': (-60, 0, 5), 'arm_L': (18, 0, -12), 'spine': (20, 6, 0), 'head': (10, 0, 0),
             'leg_L': (-16, 0, 0), 'leg_R': (10, 0, 0), 'hips': (0, -4, 0)}, {'hips': (0, -0.08, 0)}),
        (8, BONES_REST, {}),
    ])


def key_bones_hit(arm):
    """The hit, 6 frames that the game scrubs across the 250 ms flinch: the skull snaps back and to the side, the ribs
    rock back, both arms fling out loose, then it all settles to rest. The whole-body tilt toward the blow is the
    game's (render/MobModel.jsx); this is the rattle inside it."""
    return key_poses(arm, 'hit', [
        (0, BONES_REST, {}),
        (2, {'head': (-26, 12, 14), 'spine': (-16, 6, 0), 'arm_L': (-10, 0, -38), 'arm_R': (12, 0, 38),
             'leg_L': (6, 0, 0), 'leg_R': (-4, 0, 0)}, {}),
        (4, {'head': (-8, -6, -6), 'spine': (-5, -2, 0), 'arm_L': (-4, 0, -14), 'arm_R': (-2, 0, 14),
             'leg_L': (2, 0, 0), 'leg_R': (-1, 0, 0)}, {}),
        (6, BONES_REST, {}),
    ])


def key_bones_death(arm):
    """The death, 12 frames that the game scrubs across its death dissolve (game/deathFx.js): the bones give way, the
    knees buckle and the hips drop, the backbone folds forward, the skull lolls off to one side and the arms drop
    wide, the pick falling slack, all while the game shrinks and spins the body away."""
    return key_poses(arm, 'death', [
        (0, BONES_REST, {}),
        (4, {'leg_L': (-30, 0, 8), 'leg_R': (-24, 0, -8), 'spine': (18, 0, 6), 'head': (16, 18, 22),
             'arm_L': (-6, 0, -30), 'arm_R': (-20, 0, 30), 'hips': (10, 0, 0)}, {'hips': (0, -0.16, 0)}),
        (12, {'leg_L': (-70, 0, 20), 'leg_R': (-62, 0, -18), 'spine': (42, 0, 12), 'head': (30, 34, 48),
              'arm_L': (-18, 0, -62), 'arm_R': (-40, 0, 58), 'hips': (24, 0, 0)}, {'hips': (0, -0.42, 0)}),
    ])


def key_quad_walk(arm):
    """A 1 s trot: the legs move in diagonal pairs (the near foreleg with the far hind leg), the body rolls a little and
    dips at each footfall, the head nods with the stride."""
    action = bpy.data.actions.new('walk')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, WALK_FRAMES + 1, 2):
        ph = f / WALK_FRAMES * 2 * math.pi
        stride = math.sin(ph)
        pb['arm_L'].rotation_euler = (math.radians(-24) * stride, 0, 0)
        pb['leg_R'].rotation_euler = (math.radians(-24) * stride, 0, 0)
        pb['arm_R'].rotation_euler = (math.radians(24) * stride, 0, 0)
        pb['leg_L'].rotation_euler = (math.radians(24) * stride, 0, 0)
        pb['spine'].rotation_euler = (0, math.radians(2.5) * stride, 0)
        pb['head'].rotation_euler = (math.radians(4) * math.cos(2 * ph), 0, 0)
        pb['hips'].location = (0, 0.025 * abs(math.cos(ph)) - 0.0125, 0)
        for name in ('arm_L', 'arm_R', 'leg_L', 'leg_R', 'spine', 'head'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
        pb['hips'].keyframe_insert('location', frame=f)
    return action


def key_quad_idle(arm):
    """A 4 s graze: the head dips to the grass and comes up chewing, a breath lifts the barrel, the tail swings with the
    rump. The loop has no seam."""
    action = bpy.data.actions.new('idle')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, IDLE_FRAMES + 1, 4):
        t = f / IDLE_FRAMES
        graze = 0.5 - 0.5 * math.cos(2 * math.pi * t)  # 0 up, 1 down at the loop's middle
        breath = math.sin(4 * math.pi * t)
        pb['head'].rotation_euler = (math.radians(38) * graze, math.radians(6) * math.sin(2 * math.pi * t), 0)
        pb['spine'].rotation_euler = (math.radians(1.2) * breath, 0, 0)
        pb['hips'].rotation_euler = (0, math.radians(2) * math.sin(2 * math.pi * t), 0)
        for name in ('head', 'spine', 'hips'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
    return action


SHAMBLE_ARMS = {'arm_L': (-78, 0, -6), 'arm_R': (-72, 0, 6)}  # held out in front, a little apart


def key_shamble_walk(arm):
    """A 1 s shamble: one leg drags (the bare-footed one steps short), the body lurches side to side over it, the arms
    stay out in front and bob, the head lolls."""
    action = bpy.data.actions.new('walk')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, WALK_FRAMES + 1, 2):
        ph = f / WALK_FRAMES * 2 * math.pi
        stride = math.sin(ph)
        pb['leg_L'].rotation_euler = (math.radians(26) * stride, 0, 0)
        pb['leg_R'].rotation_euler = (math.radians(-14) * stride, 0, math.radians(-3))
        pb['arm_L'].rotation_euler = (math.radians(SHAMBLE_ARMS['arm_L'][0] + 6 * math.sin(ph * 2)), 0, math.radians(-6))
        pb['arm_R'].rotation_euler = (math.radians(SHAMBLE_ARMS['arm_R'][0] + 6 * math.sin(ph * 2 + 1)), 0, math.radians(6))
        pb['spine'].rotation_euler = (math.radians(10), math.radians(5) * stride, math.radians(7) * stride)
        pb['head'].rotation_euler = (math.radians(6), 0, math.radians(-12) * stride)
        pb['hips'].location = (0, 0.035 * abs(math.cos(ph)) - 0.0175, 0)
        for name in ('leg_L', 'leg_R', 'arm_L', 'arm_R', 'spine', 'head'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
        pb['hips'].keyframe_insert('location', frame=f)
    return action


def key_shamble_idle(arm):
    """A 4 s sway on the spot, arms out in front: the body rocks, the head lolls one way and back, the arms drift."""
    action = bpy.data.actions.new('idle')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, IDLE_FRAMES + 1, 4):
        ph = f / IDLE_FRAMES * 2 * math.pi
        pb['arm_L'].rotation_euler = (math.radians(SHAMBLE_ARMS['arm_L'][0] + 5 * math.sin(ph)), 0, math.radians(-6))
        pb['arm_R'].rotation_euler = (math.radians(SHAMBLE_ARMS['arm_R'][0] + 5 * math.sin(ph + 1.2)), 0, math.radians(6))
        pb['spine'].rotation_euler = (math.radians(8) + math.radians(2) * math.sin(2 * ph), 0, math.radians(4) * math.sin(ph))
        pb['head'].rotation_euler = (math.radians(6), math.radians(6) * math.sin(ph), math.radians(16) * math.sin(ph + 0.5))
        for name in ('arm_L', 'arm_R', 'spine', 'head'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
    return action


def key_hound_idle(arm):
    """A 4 s prowl in place: the head carried low sweeps one way and the other, sniffing, the chest heaves with its
    breath, the haunch shifts and the tail with it. The loop has no seam."""
    action = bpy.data.actions.new('idle')
    action.use_fake_user = True
    arm.animation_data.action = action
    pb = arm.pose.bones
    for f in range(0, IDLE_FRAMES + 1, 4):
        t = f / IDLE_FRAMES
        ph = 2 * math.pi * t
        pb['head'].rotation_euler = (math.radians(8) + math.radians(5) * math.sin(4 * ph), math.radians(20) * math.sin(ph), 0)
        pb['spine'].rotation_euler = (math.radians(1.6) * math.sin(3 * ph), 0, 0)
        pb['hips'].rotation_euler = (0, math.radians(4) * math.sin(ph + 0.8), 0)
        for name in ('head', 'spine', 'hips'):
            pb[name].keyframe_insert('rotation_euler', frame=f)
    return action


# The Duskhound's stance between its looping clips is its rest: every fight clip starts and ends there.
HOUND_CROUCH = ({'spine': (12, 0, 0), 'head': (10, 0, 0), 'arm_L': (14, 0, 0), 'arm_R': (14, 0, 0),
                 'leg_L': (-30, 0, 0), 'leg_R': (-30, 0, 0)}, {'hips': (0, -0.16, 0)})


def key_hound_windup(arm):
    """The windup, 12 frames scrubbed across the game's windup: the hound sinks onto its haunches, the chest drops, the
    head goes low and level with the ground, the hind legs gather under it. The coiled crouch is the warning."""
    half = ({k: tuple(v / 2 for v in r) for k, r in HOUND_CROUCH[0].items()}, {'hips': (0, -0.08, 0)})
    return key_poses(arm, 'windup', [(0, {}, {}), (6, *half), (12, *HOUND_CROUCH)])


def key_hound_strike(arm):
    """The strike, 8 frames played once as the windup ends: the hound springs, the forelegs reach out in front, the hind
    legs kick out behind, the chest rises and the head drives forward to bite; then it lands back at rest."""
    return key_poses(arm, 'strike', [
        (0, *HOUND_CROUCH),
        (3, {'spine': (-14, 0, 0), 'head': (-6, 0, 0), 'arm_L': (-62, 0, 0), 'arm_R': (-56, 0, 0),
             'leg_L': (40, 0, 0), 'leg_R': (36, 0, 0)}, {'hips': (0, 0.14, 0)}),
        (5, {'spine': (-6, 0, 0), 'head': (4, 0, 0), 'arm_L': (-30, 0, 0), 'arm_R': (-26, 0, 0),
             'leg_L': (18, 0, 0), 'leg_R': (16, 0, 0)}, {'hips': (0, 0.06, 0)}),
        (8, {'spine': (0, 0, 0), 'head': (0, 0, 0), 'arm_L': (0, 0, 0), 'arm_R': (0, 0, 0),
             'leg_L': (0, 0, 0), 'leg_R': (0, 0, 0)}, {'hips': (0, 0, 0)}),
    ])


def key_hound_hit(arm):
    """The hit, 6 frames across the flinch: the head jerks up and away, the chest rears back, the forelegs brace, then it
    settles."""
    return key_poses(arm, 'hit', [
        (0, {}, {}),
        (2, {'head': (-28, 16, 0), 'spine': (-10, 0, 0), 'arm_L': (-18, 0, 0), 'arm_R': (-14, 0, 0)}, {'hips': (0, -0.05, 0)}),
        (4, {'head': (-8, -5, 0), 'spine': (-3, 0, 0), 'arm_L': (-5, 0, 0), 'arm_R': (-4, 0, 0)}, {'hips': (0, -0.02, 0)}),
        (6, {'head': (0, 0, 0), 'spine': (0, 0, 0), 'arm_L': (0, 0, 0), 'arm_R': (0, 0, 0)}, {'hips': (0, 0, 0)}),
    ])


def key_hound_death(arm):
    """The death, 12 frames across the dissolve: the legs give way and the hound rolls onto its side, the legs going
    out stiff, the head dropping to the ground."""
    return key_poses(arm, 'death', [
        (0, {}, {}),
        (4, {'hips': (0, 0, 24), 'spine': (8, 0, 0), 'head': (18, 0, 0), 'arm_L': (-10, 0, 10), 'arm_R': (-10, 0, 10),
             'leg_L': (12, 0, 10), 'leg_R': (12, 0, 10)}, {'hips': (0, -0.14, 0)}),
        (12, {'hips': (0, 0, 80), 'spine': (12, 0, 0), 'head': (34, 0, 18), 'arm_L': (-28, 0, 22), 'arm_R': (-34, 0, 22),
              'leg_L': (26, 0, 22), 'leg_R': (30, 0, 22)}, {'hips': (0, -0.34, 0)}),
    ])


CLIPS = {
    'npc': (key_walk, key_idle),
    # The combat clips follow the looping two, so the hub folk's files (which have none) build as before.
    'bones': (key_bones_walk, key_bones_idle, key_bones_windup, key_bones_strike, key_bones_hit, key_bones_death),
    'quad': (key_quad_walk, key_quad_idle),
    # The Husk shambles with its arms out and fights in the Bonepicker's clips.
    'shamble': (key_shamble_walk, key_shamble_idle, key_bones_windup, key_bones_strike, key_bones_hit, key_bones_death),
    'hound': (key_quad_walk, key_hound_idle, key_hound_windup, key_hound_strike, key_hound_hit, key_hound_death),
}


def preview(path, objs, k=1.0):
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
    target = Vector((0, 0, 0.6 * k))
    cam.data.lens = 45
    s.frame_set(12)
    for suffix, at in (('', (2.3, -4.2, 1.6)), ('-back', (-2.0, 4.3, 1.8))):
        cam.location = Vector(at) * k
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
    look = LOOKS[who]
    name = look.get('mesh', f'hub-{who}')
    b, f, g = Builder(look), Builder(look), Builder(look)
    if 'glow' in look:
        BUILDERS[who](b, f, g)
    else:
        BUILDERS[who](b, f)
    meshes = [b.finish(name), f.finish(f'{name}-face')]
    if g.groups:
        meshes.append(g.finish(f'{name}-glow'))
    else:
        g.bm.free()
    arm = build_rig(meshes, RIGS[look.get('rig', 'biped')])
    # A larger figure is the same rig scaled on its root node, its feet put back where its kind stands.
    k = look.get('scale', 1.0)
    arm.scale = (k, k, k)
    arm.location = (0, 0, look.get('foot', FOOT_Z) - FOOT_Z * k)
    arm.animation_data_create()
    for p in arm.pose.bones:
        p.rotation_mode = 'XYZ'
    for clip in CLIPS[look.get('clips', 'npc')]:
        for p in arm.pose.bones:
            p.rotation_euler = (0, 0, 0)
            p.location = (0, 0, 0)
        clip(arm)
    if shot:
        # The still shows the idle pose, whichever clip was keyed last; the export's own choice is put back after.
        last = arm.animation_data.action
        for p in arm.pose.bones:
            p.rotation_euler = (0, 0, 0)
            p.location = (0, 0, 0)
        arm.animation_data.action = bpy.data.actions.get('idle', last)
        preview(shot, meshes, k)
        arm.animation_data.action = last
    bpy.ops.object.select_all(action='DESELECT')
    for o in [*meshes, arm]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE',
        export_vertex_color='ACTIVE', export_animations=True, export_anim_single_armature=True,
        export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_def_bones=False,
        export_texcoords=False, export_normals=True,
    )
    subprocess.run([*QUANTIZE, out, out], check=True, stdout=subprocess.DEVNULL)
    print('built', out, 'verts', sum(len(o.data.vertices) for o in meshes),
          'tris', sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons))


if __name__ == '__main__':
    main()
