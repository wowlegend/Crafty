"""Sculpt a member of the cast into a rigged, painted, animated GLB.

    python3 -I frontend/scripts/art/sculpt/build.py <who> <out.glb>      (needs Blender's module: pip install bpy scipy)

Each file in cast/ is one character: `make()` returns a Character. The game's side is render/CharacterBody.tsx."""
import importlib
import os
import sys
import time
from dataclasses import dataclass, field

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cast')]
import numpy as np  # noqa: E402

import glb  # noqa: E402
import mesh  # noqa: E402


@dataclass
class Character:
    name: str
    rig: object
    shells: list
    clips: list = field(default_factory=list)
    scale: float = 1.0
    lift: float = 0.0      # metres added to every height: the game's origin stands above the feet
    extras: dict = field(default_factory=dict)
    size: float = 1.0      # how big the character is beside a person: sets the reach of the baked shade


# The dragon and the Silt Warden have moves that what the player makes of them never does (src/render/beastForms.ts BEASTS).
UNPLAYED = {'form-comet': {'hover', 'windup_bite', 'windup_breath', 'stagger', 'death'}, 'form-golem': {'stampup', 'stamp', 'stagger'}}


def played(ch):
    """The clips its file carries. What has eight legs, or six, crawls by rule (src/render/crawling.ts); only the storm hounds are ever seen glad."""
    if 'femur1_L' in ch.rig.names:
        return []
    return [c for c in ch.clips if c[0] not in UNPLAYED.get(ch.name, ()) and not (c[0] == 'joy' and ch.name.startswith(('creature-', 'mob-')))]


SUFFIX = {'body': '', 'face': '-face', 'glow': '-glow', 'crust': '-crust'}


def quantize_weights(W):
    if W.shape[1] < 4:  # glTF wants four influences a vertex, however few joints there are
        W = np.hstack([W, np.zeros((len(W), 4 - W.shape[1]))])
    j = np.argsort(-W, axis=1, kind='stable')[:, :4]
    w = np.take_along_axis(W, j, 1)
    w = np.where(w < 0.02, 0, w)
    w = w / w.sum(1, keepdims=True)
    q = np.floor(w * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    return np.where(q > 0, j, 0), q


def build(ch, out, quiet=False):
    parts = {}
    clay = [s for s in ch.shells if s.kind != 'fur']
    for s in clay:
        t0 = time.time()
        v, n, t = mesh.surface(s)
        c, W = s.attributes(v, ch.rig.names)
        c = np.clip(c, 0, 1) if s.kind == 'glow' else mesh.paint(s, clay, v, n, c, ch.size)
        alpha = np.full((len(v), 1), 1.0)
        j, w = quantize_weights(W)
        parts.setdefault(s.kind, []).append((v, n, np.hstack([c, alpha]), j, w, t))
        if not quiet:
            print(f'  {s.name:14s} {len(v):5d} v {len(t):5d} t  {time.time() - t0:.1f}s')
    k, up = ch.scale, np.array([0, ch.lift, 0])
    meshes, tris = [], 0
    for kind, ps in parts.items():
        base = np.cumsum([0] + [len(p[0]) for p in ps])
        m = {'v': np.concatenate([p[0] for p in ps]) * k + up, 'n': np.concatenate([p[1] for p in ps]),
             'c': np.concatenate([p[2] for p in ps]), 'j': np.concatenate([p[3] for p in ps]),
             'w': np.concatenate([p[4] for p in ps]), 't': np.concatenate([p[5] + b for p, b in zip(ps, base)])}
        tris += len(m['t'])
        meshes.append((ch.name + SUFFIX[kind], m))
    root = [p for p in ch.rig.parent].count(-1)
    assert root == 1, 'a rig has one root'
    joints = [(n, p, ch.rig.pos[i] * k + up) for i, (n, p) in enumerate(zip(ch.rig.names, ch.rig.parent))]
    clips = []
    for name, times, rots, moves in played(ch):
        moved = {j: m * k + (up if ch.rig.parent[j] < 0 else 0) for j, m in moves.items()}
        clips.append((name, times, rots, moved))
    extras = dict(ch.extras)
    if ch.rig.springs:
        extras['springs'] = [[n, *map(float, s)] for n, *s in ch.rig.springs]
    glb.write(out, ch.name, joints, meshes, clips, extras or None)
    if not quiet:
        print(f'{ch.name}: {tris} triangles, {len(ch.rig.names)} joints, {len(clips)} clips, {os.path.getsize(out) // 1024} KB')


if __name__ == '__main__':
    who, out = sys.argv[1:3]
    build(importlib.import_module(who).make(), out)
