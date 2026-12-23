"""Keep the motion of a CC0 animal as numbers our own carved animals can wear: `python borrow_motion.py wolf.glb motion/wolf.npz`.

Source: the animals of Quaternius's Animated Animal Pack (https://quaternius.com, CC0 1.0), from the npm package
@netforge/asset-library-files 0.2.0 library/lowpoly, unpacked with ../decode-meshopt.mjs. The files are read as data; no code
of the package runs. What is kept, at 30 a second: how each joint of the trunk is turned from where it stands in Idle (world
axes, facing +Z), how far the hips move, and where each foot goes, both in hip heights, so an animal of any build can wear it."""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from _glb import Glb  # noqa: E402

FPS = 30
TRUNK = ['Back', 'Torso', 'Torso2', 'Torso3', 'Neck1', 'Neck2', 'Neck3', 'Head', 'Tail1', 'Tail2', 'Tail3', 'Tail4', 'Tail5', 'Tail6', 'Tail7', 'Tail8',
         'Ear1.L', 'Ear1.R']
FEET = ['IKFrontLeg.L', 'IKFrontLeg.R', 'IKBackLeg.L', 'IKBackLeg.R']
CLIPS = ['Idle', 'Idle_2', 'Idle_2_HeadLow', 'Idle_Headlow', 'Walk', 'Gallop', 'Attack', 'Attack_Headbutt', 'Attack_Kick', 'Gallop_Jump', 'Idle_HitReact_Left', 'Death', 'Eating']


def turn(m):
    u, _, v = np.linalg.svd(m[:3, :3])
    return u @ np.diag([1, 1, np.linalg.det(u @ v)]) @ v


def main(src, out):
    g = Glb(src)
    node = {x.get('name'): i for i, x in enumerate(g.json['nodes'])}
    trunk = [n for n in TRUNK if n in node]
    rest = g.worlds('Idle', 0)
    hip = rest[node['Back']][1, 3]
    bag = {'trunk': np.array(trunk)}
    for clip in CLIPS:
        if clip not in g.clips:
            continue
        T = g.duration(clip)
        n = max(2, round(T * FPS) + 1)
        R, H, F, P = [], [], [], []
        for k in range(n):
            w = g.worlds(clip, T * k / (n - 1))
            R.append([turn(w[node[j]]) @ turn(rest[node[j]]).T for j in trunk])
            H.append((w[node['Back']][:3, 3] - rest[node['Back']][:3, 3]) / hip)
            F.append([(w[node[f]][:3, 3] - rest[node[f]][:3, 3]) / hip for f in FEET])
            P.append([turn(w[node[f]]) @ turn(rest[node[f]]).T for f in FEET])
        bag[clip + '.turns'] = np.round(np.array(R) * 32767).astype('<i2')
        bag[clip + '.hips'] = np.array(H, '<f4')
        bag[clip + '.feet'] = np.array(F, '<f4')
        bag[clip + '.paws'] = np.round(np.array(P) * 32767).astype('<i2')
        bag[clip + '.seconds'] = T
    Path(out).parent.mkdir(exist_ok=True)
    np.savez_compressed(out, **bag)
    print(out, Path(out).stat().st_size // 1024, 'KB', [c for c in CLIPS if c + '.hips' in bag])


main(*sys.argv[1:3])
