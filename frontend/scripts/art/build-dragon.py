"""Build the Shadow Dragon as an authored, rigged, animated glTF (storybook-voxel V2).

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed) and npx on the path:
    python3 -I frontend/scripts/art/build-dragon.py frontend/src/render/models/boss-dragon.glb [preview.png [clip]]

It shares build-character.py's painted bevelled blocks and export, and adds what a dragon needs that the folk and the
mobs do not: segments placed along any direction, a wing membrane skinned across two bones, and a rig of its own (a
neck in two parts, a jaw, a tail in three, each wing an arm and a hand). Blender is Z-up and faces -Y here, so the
export faces +Z like the box dragon it replaces (render/BossEntity.jsx); the origin is the middle of its chest, where
the box torso's was, and its feet stand 0.8 m below it (BossEntity's LANDED_Y). The body is the outlined mesh, the
face paint (teeth, nostrils, the dark sockets) is not, and the eyes and the ember seams in the throat are the glow.

The clips are of two kinds. Loops, which play on the clock: `idle` (on the ground, wings folded), `walk`, `glide`,
`flap` and `hover`. Held poses, which the game scrubs from the fight's own timers (game/bossCombat.js): `windup_bite`,
`bite`, `windup_breath`, `breath`, `roar`, `hit`, `stagger` and `death`.
"""
import importlib.util
import math
import os
import subprocess
import sys

import bpy  # first: bpy puts bmesh and mathutils on the path
import bmesh
from mathutils import Vector

_spec = importlib.util.spec_from_file_location('build_character', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build-character.py'))
bc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bc)
Builder, shade, mix, srgb = bc.Builder, bc.shade, bc.mix, bc.srgb

FPS = bc.FPS
FEET_Z = -0.8
# Two bevel segments, not the folk's three: the dragon is many blocks, seen from metres away.
SEGMENTS = 2

LOOK = {
    # Dusk-indigo scales with a violet sheen on top, a lavender belly of plates, wing skin the colour of a bruise that
    # the game's phase light shows through, ash-pale horns and claws of black glass, violet eyes (the box dragon's
    # phase-one eye colour) and embers in the throat. Dark, but not black: the boss fight's light is a dim red key and
    # fill (render/mood.js, the obsidian state), and a scale that reflects 2% of it draws as a hole in the sky.
    # tests/render/dragonModel.test.js holds the body's mean reflectance to a floor.
    'scale': '#4B4488', 'scale_dark': '#352F63', 'belly': '#8676B4', 'membrane': '#6E3EA6', 'spar': '#3D366E',
    'horn': '#BDB3A2', 'claw': '#241D33', 'spike': '#5A4E92', 'socket': '#0C0A14', 'tooth': '#E6DFCF',
    'glow': '#C084FC', 'ember': '#FF7A2A',
}


class DragonBuilder(Builder):
    def block(self, *args, segments=SEGMENTS, **kw):
        return super().block(*args, segments=segments, **kw)

    def finish(self, name):
        # Triangulated by a fixed rule and put in a fixed order, so the same script builds the same bytes: the order of
        # the faces bevel and triangulate make varies from run to run.
        bm = self.bm
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='FIXED', ngon_method='EAR_CLIP')
        key = lambda co: (round(co.x, 4), round(co.y, 4), round(co.z, 4))
        for seq, k in ((bm.verts, lambda v: key(v.co)),
                       (bm.faces, lambda fc: (key(fc.calc_center_median()), sorted(key(v.co) for v in fc.verts)))):
            rank = {e: i for i, e in enumerate(sorted(seq, key=k))}  # BMesh's sort takes a number, so sort by rank
            seq.sort(key=lambda e: rank[e])
        return super().finish(name)


def seg(b, a, c, w, h, colour, bone, **kw):
    """A bevelled block from point `a` to point `c`, `w` wide and `h` deep across it, its paint lit on its own top."""
    a, c = Vector(a), Vector(c)
    d = c - a
    part = b.block((0, 0, 0), (w, d.length, h), colour, bone, **kw)
    rot = d.to_track_quat('Y', 'Z').to_matrix()
    mid = (a + c) / 2
    for v in part:
        v.co = rot @ v.co + mid
    return part


def membrane(b, pts, colour, weight, thick=0.05):
    """A wing's skin: a thin slab over the outline `pts` (in order), each vertex skinned by `weight(point)`, a list of
    (bone, weight). Painted lighter toward its edge, where the light comes through."""
    bm = b.bm
    n = len(pts)
    centre = sum((Vector(p) for p in pts), Vector()) / n
    up = Vector((0, 0, thick / 2))
    rings = []
    for off in (up, -up):
        ring = [bm.verts.new(Vector(p) + off) for p in pts]
        mid = bm.verts.new(centre + off)
        rings.append((ring, mid))
    (top, tmid), (bot, bmid) = rings
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((tmid, top[i], top[j]))
        bm.faces.new((bmid, bot[j], bot[i]))
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    far = max((Vector(p) - centre).length for p in pts)
    for ring, mid in rings:
        for v in (*ring, mid):
            t = (v.co - centre).length / far
            v[b.color] = (*shade(colour, 0.85 + 0.35 * t), 1.0)
            for bone, wgt in weight(v.co):
                v[b.deform][b.group(bone)] = wgt


def build_dragon(b, f, g):
    L = b.look
    sc, dark, belly = L['scale'], L['scale_dark'], L['belly']
    # The body: a deep chest, a narrower belly and haunch, the plated underside.
    b.block((0, -0.55, 0.25), (2.1, 2.0, 1.75), sc, 'chest', bevel=0.38, top=1.25, foot=0.75)
    b.block((0, 0.95, 0.15), (1.7, 1.7, 1.45), sc, 'hips', bevel=0.4, top=1.25, foot=0.75)
    b.block((0, 0.25, -0.35), (1.3, 2.8, 0.5), belly, 'chest', bevel=0.4, top=1.1, foot=0.85)
    for y in (-1.2, -0.5, 0.2, 0.9):
        f.block((0, y, -0.61), (1.0, 0.08, 0.04), shade(belly, 0.7), 'chest', bevel=0.4, warm=0)  # plate seams
    # The ridge of spikes from the neck down the back to the tail.
    for y, z, h in ((-1.2, 1.15, 0.55), (-0.5, 1.2, 0.7), (0.2, 1.12, 0.7), (0.9, 0.98, 0.6), (1.5, 0.85, 0.45)):
        b.block((0, y, z), (0.2, 0.36, h), L['spike'], 'chest' if y < 0.4 else 'hips', bevel=0.35, top=1.4, foot=0.9, rot_x=0.5)
    # The neck in two parts, rising forward, with its own row of spikes and the ember seams in its throat.
    seg(b, (0, -1.25, 0.65), (0, -2.15, 1.35), 1.05, 1.0, sc, 'neck1', bevel=0.4, top=1.2, foot=0.8)
    seg(b, (0, -2.05, 1.25), (0, -2.85, 1.85), 0.85, 0.85, sc, 'neck2', bevel=0.4, top=1.2, foot=0.8)
    for y, z, bone in ((-1.75, 1.45, 'neck1'), (-2.5, 2.05, 'neck2')):
        b.block((0, y, z), (0.16, 0.3, 0.45), L['spike'], bone, bevel=0.35, top=1.4, rot_x=0.6)
    for y, z, bone in ((-1.85, 0.68, 'neck1'), (-2.55, 1.32, 'neck2')):
        g.block((0, y, z), (0.5, 0.36, 0.06), L['ember'], bone, bevel=0.4, top=1.0, foot=1.0, warm=0)
    # The head: a broad skull, a long snout, a heavy lower jaw, brows, horns swept back, teeth.
    b.block((0, -3.25, 2.05), (1.05, 1.05, 0.8), sc, 'head', bevel=0.35, top=1.25, foot=0.85)
    b.block((0, -3.95, 1.95), (0.72, 1.0, 0.5), sc, 'head', bevel=0.35, top=1.2, foot=0.85)
    b.block((0, -3.85, 1.6), (0.68, 1.15, 0.26), dark, 'jaw', bevel=0.35, top=1.1, foot=0.85)
    for side in (1, -1):
        b.block((side * 0.36, -3.6, 2.38), (0.3, 0.5, 0.16), dark, 'head', bevel=0.4, top=1.15)  # a brow
        seg(b, (side * 0.4, -3.0, 2.35), (side * 0.62, -2.2, 2.75), 0.2, 0.22, L['horn'], 'head', bevel=0.4, top=1.25, foot=0.8)
        seg(b, (side * 0.62, -2.25, 2.72), (side * 0.7, -1.65, 2.62), 0.13, 0.14, shade(L['horn'], 0.9), 'head', bevel=0.4)
        seg(b, (side * 0.52, -3.15, 1.75), (side * 0.85, -2.55, 1.95), 0.08, 0.22, L['spike'], 'head', bevel=0.35)  # a cheek frill
        for y in (-4.25, -3.95, -3.65):
            f.block((side * 0.3, y, 1.76), (0.07, 0.07, 0.14), L['tooth'], 'head', bevel=0.4, top=1.05, foot=1.0, warm=0)
            f.block((side * 0.28, y + 0.12, 1.76), (0.06, 0.06, 0.12), L['tooth'], 'jaw', bevel=0.4, top=1.05, foot=1.0, warm=0)
        f.block((side * 0.36, -3.79, 2.2), (0.24, 0.02, 0.16), L['socket'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)
        g.block((side * 0.36, -3.8, 2.2), (0.14, 0.02, 0.08), L['glow'], 'head', bevel=0.4, top=1.0, foot=1.0, warm=0)
        f.block((side * 0.16, -4.46, 2.06), (0.1, 0.02, 0.06), L['socket'], 'head', bevel=0.45, top=1.0, foot=1.0, warm=0)  # nostril
    # The tail in three parts, tapering, a spade of dark scale at its tip.
    seg(b, (0, 1.6, 0.25), (0, 3.0, -0.05), 1.05, 0.9, sc, 'tail1', bevel=0.4, top=1.25, foot=0.8)
    seg(b, (0, 2.9, -0.05), (0, 4.3, -0.3), 0.7, 0.6, sc, 'tail2', bevel=0.4, top=1.25, foot=0.8)
    seg(b, (0, 4.2, -0.3), (0, 5.6, -0.45), 0.42, 0.38, sc, 'tail3', bevel=0.4, top=1.25, foot=0.8)
    b.block((0, 5.85, -0.47), (0.95, 0.75, 0.12), L['spike'], 'tail3', bevel=0.4, top=1.3)
    for y, z, bone in ((2.3, 0.45, 'tail1'), (3.6, 0.1, 'tail2'), (4.9, -0.18, 'tail3')):
        b.block((0, y, z), (0.14, 0.28, 0.36), L['spike'], bone, bevel=0.35, top=1.4, rot_x=0.5)
    # Four legs: a thick thigh, a shin, a foot with three black claws.
    for side, x in (('L', 1), ('R', -1)):
        for bone, y, w in ((f'foreleg_{side}', -0.75, 0.55), (f'hindleg_{side}', 1.1, 0.65)):
            b.block((x * 0.95, y, -0.05), (w, w + 0.1, 0.8), sc, bone, bevel=0.4, top=1.2, foot=0.8)
            b.block((x * 0.97, y - 0.05, -0.5), (w * 0.75, w * 0.8, 0.5), dark, bone, bevel=0.4, foot=0.8)
            b.block((x * 0.97, y - 0.15, -0.72), (w * 0.95, w * 1.1, 0.18), dark, bone, bevel=0.4)
            for dx in (-0.18, 0, 0.18):
                seg(b, (x * 0.97 + dx, y - 0.4, -0.72), (x * 0.97 + dx * 1.3, y - 0.68, -0.79), 0.08, 0.1, L['claw'], bone, bevel=0.35)
    # The wings, spread at rest: an arm from the shoulder, a hand with three spars, the skin across them.
    for side, x in (('L', 1), ('R', -1)):
        sh, el, wr = (x * 0.9, -0.6, 0.95), (x * 3.0, -0.3, 1.35), (x * 3.1, -0.3, 1.35)
        tips = [(x * 6.2, 0.2, 1.05), (x * 5.2, 1.6, 0.85), (x * 3.8, 2.3, 0.75)]
        arm, hand = f'wing_{side}', f'wingtip_{side}'
        seg(b, sh, el, 0.38, 0.34, sc, arm, bevel=0.4, top=1.25, foot=0.85)
        b.block(wr, (0.34, 0.34, 0.34), dark, hand, bevel=0.45)
        seg(b, wr, (x * 3.15, -0.75, 1.55), 0.1, 0.12, L['claw'], hand, bevel=0.35)  # the thumb claw
        for t in tips:
            seg(b, wr, t, 0.14, 0.12, L['spar'], hand, bevel=0.4, top=1.2)

        def weight(p, arm=arm, hand=hand):
            # The skin by the flank stays with the body, the inner skin follows the arm and the outer skin the hand,
            # blended across the shoulder and the wrist so it folds smoothly.
            ax = abs(p.x)
            body = max(0.0, min(1.0, (1.7 - ax) / 0.8))
            k = max(0.0, min(1.0, (ax - 2.2) / 1.4))
            parts = (('chest', body), (arm, (1 - body) * (1 - k)), (hand, (1 - body) * k))
            return [(bone, w) for bone, w in parts if w > 0]
        outline = [sh, el, (x * 3.6, -0.2, 1.3), tips[0], (x * 5.4, 0.95, 0.98), tips[1], (x * 4.3, 1.75, 0.82), tips[2],
                   (x * 2.5, 1.85, 0.7), (x * 1.6, 1.4, 0.7), (x * 0.85, 0.9, 0.75)]
        membrane(b, outline, L['membrane'], weight)


RIG = {
    # name: (head, tail, parent), Z-up, facing -Y. `hips` stands upright like the folk's (its +Y is up), the rest run
    # along the body, the legs point down, each wing out to its side.
    'root': ((0, 0, FEET_Z), (0, 0, FEET_Z + 0.3), None),
    'hips': ((0, 1.0, 0.2), (0, 1.0, 0.6), 'root'),
    'chest': ((0, 1.0, 0.3), (0, -0.9, 0.4), 'hips'),
    'neck1': ((0, -1.2, 0.6), (0, -2.1, 1.3), 'chest'),
    'neck2': ((0, -2.1, 1.3), (0, -2.85, 1.85), 'neck1'),
    'head': ((0, -2.85, 1.85), (0, -4.4, 1.95), 'neck2'),
    'jaw': ((0, -3.2, 1.62), (0, -4.3, 1.55), 'head'),
    'tail1': ((0, 1.6, 0.25), (0, 2.95, -0.05), 'hips'),
    'tail2': ((0, 2.95, -0.05), (0, 4.25, -0.3), 'tail1'),
    'tail3': ((0, 4.25, -0.3), (0, 5.6, -0.45), 'tail2'),
}
for _side, _x in (('L', 1), ('R', -1)):
    RIG[f'wing_{_side}'] = ((_x * 0.9, -0.6, 0.95), (_x * 3.1, -0.3, 1.35), 'chest')
    RIG[f'wingtip_{_side}'] = ((_x * 3.1, -0.3, 1.35), (_x * 6.2, 0.2, 1.05), f'wing_{_side}')
    RIG[f'foreleg_{_side}'] = ((_x * 0.95, -0.75, 0.3), (_x * 0.95, -0.75, FEET_Z), 'chest')
    RIG[f'hindleg_{_side}'] = ((_x * 0.95, 1.1, 0.3), (_x * 0.95, 1.1, FEET_Z), 'hips')


def mirror(pose):
    """A pose given for the left side (`*_L` bones) and the middle, with the right side mirrored: the bones' X axes
    point the same way on both sides and their Y axes out, so a raise (X) carries over and a sweep (Y, Z) flips."""
    out = dict(pose)
    for k, (x, y, z) in pose.items():
        if k.endswith('_L'):
            out[k[:-2] + '_R'] = (x, -y, -z)
    return out


# The wings folded along the flanks, as it stands: each arm swept back and raised, the hand folded back along it.
FOLD = {'wing_L': (12, 0, 70), 'wingtip_L': (-25, 0, -160)}
# The legs drawn up under the body in flight.
TUCK = {'foreleg_L': (55, 0, 0), 'hindleg_L': (75, 0, 0)}


def key_loop(arm, name, frames, poses):
    """A loop of `frames` frames from mirrored poses [(frame, rotations, hips location)]; its last pose is its first."""
    keyed = [(fr, mirror(r), {'hips': loc} if loc else {}) for fr, r, loc in poses]
    keyed.append((frames, keyed[0][1], keyed[0][2]))
    return bc.key_poses(arm, name, keyed)


def key_idle(arm):
    def p(breath, look, sway):
        return {**FOLD, 'chest': (-2 * breath, 0, 0), 'neck1': (-4 + 3 * breath, 0, look * 4),
                'head': (2, 0, look * 12), 'jaw': (3 * breath, 0, 0),
                'tail1': (0, 0, sway * 7), 'tail2': (-3, 0, sway * 9), 'tail3': (-3, 0, sway * 12),
                'wing_L': (12 + 3 * breath, 0, 70)}
    key_loop(arm, 'idle', 96, [(0, p(0, 0, 1), (0, 0, 0)), (24, p(1, 1, 0), (0, 0.05, 0)),
                               (48, p(0, 0, -1), (0, 0, 0)), (72, p(1, -1, 0), (0, 0.05, 0))])


def key_walk(arm):
    def p(k, sway):
        return {**FOLD, 'foreleg_L': (-24 * k, 0, 0), 'hindleg_L': (24 * k, 0, 0),
                'foreleg_R': (24 * k, 0, 0), 'hindleg_R': (-24 * k, 0, 0), 'neck1': (-2, 0, sway * 4),
                'tail1': (0, 0, -sway * 8), 'tail2': (0, 0, -sway * 10), 'tail3': (0, 0, -sway * 12)}
    poses = [(0, p(1, 1), (0, 0, 0)), (6, p(0, 0), (0, 0.07, 0)), (12, p(-1, -1), (0, 0, 0)), (18, p(0, 0), (0, 0.07, 0))]
    # The legs are not mirrored: the diagonal pairs step together.
    keyed = [(fr, {**mirror({k: v for k, v in r.items() if 'leg' not in k}), **{k: v for k, v in r.items() if 'leg' in k}},
              {'hips': loc}) for fr, r, loc in poses]
    keyed.append((24, keyed[0][1], keyed[0][2]))
    bc.key_poses(arm, 'walk', keyed)


def key_glide(arm):
    def p(bank, k):
        return {**TUCK, 'wing_L': (6 + 4 * k, 0, -4), 'wingtip_L': (-8 - 3 * k, 0, 0), 'hips': (bank * 0, 0, 0),
                'neck1': (-8, 0, bank * 3), 'head': (6, 0, bank * 5), 'chest': (0, bank * 4, 0),
                'tail1': (3, 0, bank * 5), 'tail2': (2, 0, bank * 7), 'tail3': (2, 0, bank * 9)}
    key_loop(arm, 'glide', 48, [(0, p(1, 0), (0, 0, 0)), (12, p(0, 1), (0, 0.06, 0)),
                                (24, p(-1, 0), (0, 0, 0)), (36, p(0, 1), (0, 0.06, 0))])


def flap(arm, name, frames, extra, depth=1.0, lift=0.2):
    up = {'wing_L': (48 * depth, 0, 8), 'wingtip_L': (-22 * depth, 0, -6)}
    down = {'wing_L': (-36 * depth, 0, -10), 'wingtip_L': (18 * depth, 0, 4)}
    mid_d = {'wing_L': (6, 0, -2), 'wingtip_L': (-4, 0, 0)}
    mid_u = {'wing_L': (8, 0, 6), 'wingtip_L': (-14, 0, -8)}
    q = frames // 4
    key_loop(arm, name, frames, [(0, {**extra, **up}, (0, 0, 0)), (q, {**extra, **mid_d}, (0, lift * 0.6, 0)),
                                 (2 * q, {**extra, **down}, (0, lift, 0)), (3 * q, {**extra, **mid_u}, (0, lift * 0.4, 0))])


def key_flap(arm):
    flap(arm, 'flap', 24, {**TUCK, 'neck1': (-6, 0, 0), 'head': (5, 0, 0), 'tail1': (4, 0, 0), 'tail2': (3, 0, 0)})


def key_hover(arm):
    # Reared back with the head held level, legs hanging, the wings beating deep and forward.
    flap(arm, 'hover', 20, {'hips': (-32, 0, 0), 'neck1': (30, 0, 0), 'neck2': (8, 0, 0), 'head': (6, 0, 0),
                            'foreleg_L': (-10, 0, 0), 'hindleg_L': (-28, 0, 0), 'tail1': (-12, 0, 0), 'tail2': (-10, 0, 0),
                            'tail3': (-8, 0, 0)}, depth=1.2, lift=0.25)


def held(arm, name, poses):
    """A held clip the game scrubs: [(frame, rotations)] on the bones it names only, mirrored, with the hips' location
    where a pose gives one as `hips_at`."""
    keyed = []
    for fr, r in poses:
        r = dict(r)
        loc = r.pop('hips_at', None)
        keyed.append((fr, mirror(r), {'hips': loc} if loc is not None else {}))
    if any(l for _, _, l in keyed):
        keyed = [(fr, r, l or {'hips': (0, 0, 0)}) for fr, r, l in keyed]
    return bc.key_poses(arm, name, keyed)


NEUTRAL_HEAD = {'neck1': (0, 0, 0), 'neck2': (0, 0, 0), 'head': (0, 0, 0), 'jaw': (0, 0, 0)}


def key_combat(arm):
    held(arm, 'windup_bite', [(0, NEUTRAL_HEAD), (12, {'neck1': (-28, 0, 0), 'neck2': (-14, 0, 0), 'head': (-6, 0, 0), 'jaw': (28, 0, 0)})])
    held(arm, 'bite', [(0, {'neck1': (-28, 0, 0), 'neck2': (-14, 0, 0), 'head': (-6, 0, 0), 'jaw': (28, 0, 0)}),
                       (3, {'neck1': (22, 0, 0), 'neck2': (10, 0, 0), 'head': (4, 0, 0), 'jaw': (0, 0, 0)}),
                       (8, {'neck1': (10, 0, 0), 'neck2': (4, 0, 0), 'head': (4, 0, 0), 'jaw': (6, 0, 0)})])
    held(arm, 'windup_breath', [(0, {**NEUTRAL_HEAD, 'chest': (0, 0, 0)}),
                                (18, {'chest': (-6, 0, 0), 'neck1': (-34, 0, 0), 'neck2': (-22, 0, 0), 'head': (-14, 0, 0), 'jaw': (34, 0, 0)})])
    held(arm, 'breath', [(0, {'chest': (-6, 0, 0), 'neck1': (-34, 0, 0), 'neck2': (-22, 0, 0), 'head': (-14, 0, 0), 'jaw': (34, 0, 0)}),
                         (3, {'chest': (2, 0, 0), 'neck1': (14, 0, 0), 'neck2': (10, 0, 0), 'head': (8, 0, 0), 'jaw': (44, 0, 0)}),
                         (12, {'chest': (0, 0, 0), 'neck1': (10, 0, 0), 'neck2': (8, 0, 0), 'head': (6, 0, 0), 'jaw': (36, 0, 0)})])
    spread = {'wing_L': (0, 0, 0), 'wingtip_L': (0, 0, 0)}
    held(arm, 'roar', [(0, {**NEUTRAL_HEAD, **spread}),
                       (8, {'neck1': (-20, 0, 0), 'neck2': (-14, 0, 0), 'head': (-10, 0, 0), 'jaw': (52, 0, 0),
                            'wing_L': (44, 0, -6), 'wingtip_L': (-22, 0, -8)}),
                       (18, {'neck1': (-18, 0, 0), 'neck2': (-12, 0, 0), 'head': (-8, 0, 0), 'jaw': (48, 0, 0),
                             'wing_L': (40, 0, -6), 'wingtip_L': (-20, 0, -8)})])
    held(arm, 'hit', [(0, {**NEUTRAL_HEAD, 'chest': (0, 0, 0)}),
                      (2, {'chest': (-5, 0, 0), 'neck1': (-16, 0, 6), 'neck2': (-10, 0, 4), 'head': (-22, 0, 8), 'jaw': (18, 0, 0)}),
                      (6, {**NEUTRAL_HEAD, 'chest': (0, 0, 0)})])
    droop = {'hips': (12, 0, 0), 'neck1': (12, 0, 0), 'neck2': (6, 0, 0), 'head': (6, 0, 0), 'jaw': (14, 0, 0),
             'wing_L': (-24, 0, 20), 'wingtip_L': (26, 0, 30), 'tail1': (-14, 0, 0), 'tail2': (-8, 0, 0)}
    held(arm, 'stagger', [(0, {**droop, 'hips': (12, 0, 4), 'hips_at': (0, -0.25, 0)}),
                          (12, {**droop, 'hips': (12, 0, -4), 'head': (14, 0, -10), 'hips_at': (0, -0.35, 0)}),
                          (24, {**droop, 'hips': (12, 0, 4), 'hips_at': (0, -0.25, 0)})])
    rest = {k: (0, 0, 0) for k in ('hips', 'chest', 'neck1', 'neck2', 'head', 'jaw', 'wing_L', 'wingtip_L', 'tail1', 'tail2',
                                     'tail3', 'foreleg_L', 'hindleg_L')}
    held(arm, 'death', [(0, {**rest, 'hips_at': (0, 0, 0)}),
                        (10, {**rest, 'neck1': (-34, 0, 0), 'neck2': (-20, 0, 0), 'head': (-20, 0, 0), 'jaw': (46, 0, 0),
                              'wing_L': (40, 0, -4), 'wingtip_L': (-18, 0, 0), 'hips': (-8, 0, 0), 'hips_at': (0, 0.1, 0)}),
                        (36, {**rest, 'neck1': (10, 0, -22), 'neck2': (4, 0, -20), 'head': (-8, 32, -16), 'jaw': (22, 0, 0),
                              'wing_L': (-16, 0, 26), 'wingtip_L': (14, 0, 36), 'tail1': (-8, 0, 16), 'tail2': (-6, 0, 18),
                              'tail3': (-4, 0, 20), 'foreleg_L': (-50, 0, 0), 'hindleg_L': (60, 0, 0), 'hips_at': (0, -0.62, 0)})])


CLIPS = (key_idle, key_walk, key_glide, key_flap, key_hover, key_combat)


def probe():
    """Print each bone's local axes in world space, to write the poses by."""
    arm = bpy.data.objects['rig']
    for bone in arm.data.bones:
        m = bone.matrix_local.to_3x3()
        cols = [tuple(round(c, 2) for c in m.col[i]) for i in range(3)]
        print(f'{bone.name:12s} X{cols[0]} Y{cols[1]} Z{cols[2]}')


def preview(path, objs, arm, clip, frame):
    """Cycles stills of `clip` at `frame`, from the front quarter and from above behind."""
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 32
    s.render.resolution_x, s.render.resolution_y = 800, 560
    s.view_settings.view_transform = 'Standard'
    mat = bpy.data.materials.new('preview')
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.7
    for o in objs:
        o.data.materials.append(mat)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, FEET_Z))
    gm = bpy.data.materials.new('ground')
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.45, 0.22, 1)
    bpy.context.object.data.materials.append(gm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), math.radians(-15), math.radians(-30))
    s.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.68, 0.85, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    s.world = world
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.lens = 40
    arm.animation_data.action = bpy.data.actions[clip]
    s.frame_set(frame)
    target = Vector((0, 0.3, 0.6))
    for suffix, at in (('', (9.0, -11.0, 4.5)), ('-top', (-8.0, 10.0, 9.0))):
        cam.location = Vector(at)
        cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = path.replace('.png', suffix + '.png')
        bpy.ops.render.render(write_still=True)
    for o in objs:
        o.data.materials.clear()


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = argv[0]
    shot = argv[1] if len(argv) > 1 else None
    clip, frame = (argv[2].split(':') + ['12'])[:2] if len(argv) > 2 else ('idle', '12')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps = FPS
    s.frame_start, s.frame_end = 0, 96
    b, f, g = DragonBuilder(LOOK), DragonBuilder(LOOK), DragonBuilder(LOOK)
    build_dragon(b, f, g)
    name = 'boss-dragon'
    meshes = [b.finish(name), f.finish(f'{name}-face'), g.finish(f'{name}-glow')]
    arm = bc.build_rig(meshes, RIG)
    if out == 'probe':
        probe()
        return
    arm.animation_data_create()
    for p in arm.pose.bones:
        p.rotation_mode = 'XYZ'
    for key in CLIPS:
        for p in arm.pose.bones:
            p.rotation_euler = (0, 0, 0)
            p.location = (0, 0, 0)
        key(arm)
    last = arm.animation_data.action
    if shot:
        preview(shot, meshes, arm, clip, int(frame))
        arm.animation_data.action = last
    bpy.ops.object.select_all(action='DESELECT')
    for o in [*meshes, arm]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE',
        export_vertex_color='ACTIVE', export_animations=True, export_anim_single_armature=True,
        export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=True, export_skins=True,
        export_def_bones=False, export_texcoords=False, export_normals=True,
    )
    subprocess.run([*bc.QUANTIZE, out, out], check=True, stdout=subprocess.DEVNULL)
    print('built', out, 'verts', sum(len(o.data.vertices) for o in meshes),
          'tris', sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons))


if __name__ == '__main__':
    main()
