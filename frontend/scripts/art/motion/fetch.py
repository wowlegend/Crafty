"""Get recordings and turn them into what source.py reads: python3 fetch.py [names...], or with none every one the moves use.

They are motion-captured clips of Adobe's Mixamo, free to use in a game, from a public copy
(huggingface.co/datasets/Linzhan/Mixamo-Animations-Characters; metadata.csv there names all 1,703 fighting and walking ones).
The recordings stay in MOTION_HOME (~/.cache/crafty-motion) and never go in the repo; only moves cut and fitted from them do.
Needs bpy (pip install bpy), Blender's own FBX reader.
"""
import contextlib
import io
import re
import sys
import urllib.request
from pathlib import Path

import numpy as np

from source import HOME, MADE

AT = 'https://huggingface.co/datasets/Linzhan/Mixamo-Animations-Characters/resolve/main/animation_motion/'
SIDE = ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'HandMiddle1', 'HandMiddle2', 'HandIndex1', 'HandPinky1', 'HandThumb1', 'UpLeg', 'Leg', 'Foot', 'ToeBase', 'Toe_End']
BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End'] + [s + b for s in ('Left', 'Right') for b in SIDE]
UP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # Blender's z up to y up


def used():
    """What the moves cut, but for the dog's own (Dog_*), which dog.py makes."""
    cuts = [p.read_text() for p in (Path(__file__).parent / 'moves').glob('*.py')]
    return sorted({m[1] for text in cuts for m in re.finditer(r"'(?!Dog_)([A-Z][\w.]{2,})'", text)})


def unit(M):
    M = np.array(M)[:3, :3]
    return M / np.linalg.norm(M, axis=0)


def convert(fbx, out):
    """Every main bone's turn from its rest and its place, in the world, y up, facing +z, in metres, 30 a second."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with contextlib.redirect_stdout(io.StringIO()):
        bpy.ops.wm.fbx_import(filepath=str(fbx), use_anim=True, ignore_leaf_bones=False)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    a, b = arm.animation_data.action.frame_range
    render = bpy.context.scene.render
    fps = render.fps / render.fps_base
    bones = {pb.name.split(':')[-1]: pb for pb in arm.pose.bones}
    names = [n for n in BONES if n in bones]
    rest = [arm.matrix_world @ bones[n].bone.matrix_local for n in names]
    n = max(2, round((b - a) / fps * 30) + 1)
    R, P = np.zeros((n, len(names), 3, 3), np.float32), np.zeros((n, len(names), 3), np.float32)
    for k in range(n):
        f = a + k * fps / 30
        bpy.context.scene.frame_set(int(f // 1), subframe=float(f % 1))
        for i, name in enumerate(names):
            M = arm.matrix_world @ bones[name].matrix
            R[k, i] = UP @ unit(M) @ unit(rest[i]).T @ UP.T
            P[k, i] = UP @ np.array(M.translation)
    np.savez_compressed(out, bones=np.array(names), R=R, P=P, rest=np.stack([UP @ np.array(M.translation) for M in rest]).astype(np.float32))


if __name__ == '__main__':
    HOME.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or used():
        out = HOME / f'{name}.npz'
        if out.exists() or (MADE / out.name).exists():
            continue
        fbx = HOME / f'{name}.fbx'
        urllib.request.urlretrieve(AT + name + '.fbx', fbx)
        convert(fbx, out)
        fbx.unlink()
        print(name)
