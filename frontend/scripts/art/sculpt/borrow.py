"""Moves from a library, worn by a body of ours: reads a clip out of a GLB and answers a fn(t) that rig.bake takes.

    git clone --depth 1 https://github.com/Mesh2Motion/mesh2motion-app      (CC0 motion: 249 human clips, and fox, bird,
                                                                              dragon, kaiju, spider, snake, shark, horse)
    lib = '<clone>/static/assets/human/animations'
    fn, seconds, extras = borrow(rig, f'{lib}/fishing-cast.glb')
    clips.append(bake(rig, 'cast_line', seconds, fn))

Every bone takes the direction and the roll the library's bone has, so a big-headed body with short legs still acts; the hips
ride at our own leg's length and a foot that stood on the ground there stands on it here. Use it for the long tail (climb,
swim, fish, glide, ride, dodge) and as the under-drawing of a hero move; a sword blow still wants its own keys on top."""
import json
import os
import struct
import subprocess

import numpy as np

from rig import Pose, Rig, frame

# ours: (the library's bone, the library's child bone that says where it points)
HUMAN = {
    'hips': ('pelvis', 'spine_01'), 'spine': ('spine_01', 'spine_03'), 'chest': ('spine_03', 'neck_01'),
    'neck': ('neck_01', 'head'), 'head': ('head', 'head_leaf'),
    'arm_L': ('upperarm_l', 'lowerarm_l'), 'fore_L': ('lowerarm_l', 'hand_l'), 'hand_L': ('hand_l', 'middle_01_l'),
    'arm_R': ('upperarm_r', 'lowerarm_r'), 'fore_R': ('lowerarm_r', 'hand_r'), 'hand_R': ('hand_r', 'middle_01_r'),
    'thigh_L': ('thigh_l', 'calf_l'), 'shin_L': ('calf_l', 'foot_l'), 'foot_L': ('foot_l', 'ball_l'),
    'thigh_R': ('thigh_r', 'calf_r'), 'shin_R': ('calf_r', 'foot_r'), 'foot_R': ('foot_r', 'ball_r'),
}
# These keep their own rest line: an upright spine, a flat sole. A limb is turned onto the library's rest line first.
UPRIGHT = {'hips', 'spine', 'chest', 'neck', 'head', 'foot_L', 'foot_R'}
OUR_CHILD = {'arm_L': 'fore_L', 'fore_L': 'hand_L', 'arm_R': 'fore_R', 'fore_R': 'hand_R', 'hand_L': None, 'hand_R': None,
             'thigh_L': 'shin_L', 'shin_L': 'foot_L', 'thigh_R': 'shin_R', 'shin_R': 'foot_R'}


# The library packs its keys with meshopt; the decoder is the game's own npm package.
UNPACK = '''import { MeshoptDecoder as d } from 'meshoptimizer'; import { readFileSync } from 'node:fs';
await d.ready; const b = readFileSync(process.argv[1]), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
for (const v of g.bufferViews) { const e = v.extensions.EXT_meshopt_compression, out = new Uint8Array(e.count * e.byteStride);
d.decodeGltfBuffer(out, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter);
process.stdout.write(out); }'''


def _unpack(path, doc):
    app = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')
    got = subprocess.run(['node', '--input-type=module', '-e', UNPACK, os.path.abspath(path)], cwd=app, check=True, capture_output=True).stdout
    at = 0
    for v in doc['bufferViews']:
        e = v['extensions']['EXT_meshopt_compression']
        v.update(byteOffset=at, byteStride=e['byteStride'])
        at += e['byteStride'] * e['count']
    return got


def _mat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


class Clip:
    """One animation of a GLB: `at(seconds)` gives every bone's (rotation, position) in the model's space."""

    def __init__(self, path, name=None):
        raw = open(path, 'rb').read()
        n = struct.unpack('<I', raw[12:16])[0]
        self.doc, self.bin = json.loads(raw[20:20 + n]), raw[28 + n:]
        if 'EXT_meshopt_compression' in self.doc.get('extensionsUsed', []):
            self.bin = _unpack(path, self.doc)
        nodes = self.doc['nodes']
        self.id = {x.get('name'): i for i, x in enumerate(nodes)}
        self.up = {c: i for i, x in enumerate(nodes) for c in x.get('children', [])}
        self.rest = [(np.array(x.get('translation', [0, 0, 0]), float), np.array(x.get('rotation', [0, 0, 0, 1]), float),
                      np.array(x.get('scale', [1, 1, 1]), float)) for x in nodes]
        clips = self.doc.get('animations', [])
        clip = next((a for a in clips if a['name'] == name), clips[0] if clips else {'channels': []})
        self.tracks, self.seconds = {}, 0.0
        for c in clip['channels']:
            s = clip['samplers'][c['sampler']]
            t, v = self._array(s['input'])[:, 0], self._array(s['output'])
            if s.get('interpolation') == 'CUBICSPLINE':
                v = v.reshape(len(t), 3, -1)[:, 1]
            self.tracks[c['target']['node'], c['target']['path']] = (t, v, s.get('interpolation') == 'STEP')
            self.seconds = max(self.seconds, float(t[-1]))

    def _array(self, i):
        a = self.doc['accessors'][i]
        kind = {5126: '<f4', 5122: '<i2', 5120: 'i1', 5123: '<u2', 5121: 'u1'}[a['componentType']]
        cols = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        v = self.doc['bufferViews'][a['bufferView']]
        at, wide = v.get('byteOffset', 0) + a.get('byteOffset', 0), np.dtype(kind).itemsize * cols
        step = v.get('byteStride') or wide
        out = np.stack([np.frombuffer(self.bin, kind, cols, at + k * step) for k in range(a['count'])]).astype(float)
        return out / {'<i2': 32767, 'i1': 127, '<u2': 65535, 'u1': 255}[kind] if a.get('normalized') else out

    def _sample(self, key, s, rest):
        if key not in self.tracks:
            return rest
        t, v, hold = self.tracks[key]
        k = int(np.clip(np.searchsorted(t, s, 'right') - 1, 0, len(t) - 1))
        if hold or k == len(t) - 1 or s <= t[0]:
            return v[k]
        u, a, b = (s - t[k]) / (t[k + 1] - t[k]), v[k], v[k + 1]
        return a + ((-b if key[1] == 'rotation' and a @ b < 0 else b) - a) * u

    def at(self, s=None):
        out = {}

        def world(i):
            if i in out:
                return out[i]
            T, Q, S = self.rest[i]
            if s is not None:
                T, Q = self._sample((i, 'translation'), s, T), self._sample((i, 'rotation'), s, Q)
            M, p = _mat(Q), T
            if i in self.up:
                PM, pp, PS = world(self.up[i])
                M, p, S = PM @ M, pp + PM @ (T * PS), S * PS
            out[i] = (M, p, S)
            return out[i]
        return {n: world(i)[:2] for n, i in self.id.items()}


def _turn(a, b):
    """The least rotation taking direction a onto b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    pole = np.array([0, 0, 1.0]) if abs(a[2]) < 0.9 else np.array([0, 1.0, 0])
    c = np.cross(a, b)
    s, d = np.linalg.norm(c), float(a @ b)
    if s < 1e-6:
        return np.eye(3) if d > 0 else frame(b, pole) @ frame(a, pole).T
    K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + K + K @ K * ((1 - d) / (s * s))


def library_rig(path):
    """A Rig standing on a library skeleton's own joints: sculpt a dragon, a spider, a shark onto it, then `replay` every move that
    skeleton has. path is any clip or skeleton of the family (static/assets/dragon/skeleton.glb)."""
    clip = Clip(path)
    joints = clip.doc['skins'][0]['joints'] if clip.doc.get('skins') else sorted({k[0] for k in clip.tracks})
    rest, names, rig = clip.at(), [x.get('name') for x in clip.doc['nodes']], Rig()
    todo = list(joints)
    while todo:
        i = next(i for i in todo if clip.up.get(i) not in todo)
        todo.remove(i)
        up = clip.up.get(i)
        rig.joint(names[i], names[up] if up in joints else None, rest[names[i]][1])
    return rig


def replay(rig, path, name=None):
    """(fn, seconds) of a clip made for the very skeleton library_rig read: every joint goes where it went."""
    clip = Clip(path, name)
    rest = clip.at()

    def fn(t):
        w, p, now = clip.at(t * clip.seconds), Pose(rig), {}
        for i, n in enumerate(rig.names):
            j = rig.parent[i]
            R, at = w[n][0] @ rest[n][0].T, w[n][1]
            PR, pp = now[j] if j >= 0 else (np.eye(3), np.zeros(3))
            p.R[i], p.T[i] = PR.T @ R, PR.T @ (at - pp) - rig.offset(i)
            now[i] = (R, at)
        return p

    return fn, clip.seconds


def borrow(rig, path, name=None, bones=HUMAN, travel=False, feet=True):
    """(fn, seconds, extras). fn(t 0..1) -> Pose. travel keeps the clip's own walk across the floor; without it the body stays
    on its spot and extras['mps'] is the speed its feet mean. feet plants soles where the library planted them."""
    clip = Clip(path, name)
    rest = clip.at()
    ours = {b: src for b, src in bones.items() if b in rig.names and src[0] in rest}
    align = {}
    for b, (src, child) in ours.items():
        kid = OUR_CHILD.get(b)
        if b in UPRIGHT or (kid is None and rig.parent[rig.i(b)] < 0):
            align[b] = np.eye(3)
            continue
        mine = rig.at(kid) - rig.at(b) if kid else rig.at(b) - rig.pos[rig.parent[rig.i(b)]]
        align[b] = _turn(mine, rest[child][1] - rest[src][1])
    R0 = {b: rest[s][0].T for b, (s, _) in ours.items()}
    hip = bones['hips'][0]
    floor = min(rest[bones[f][0]][1][1] for f in ('foot_L', 'foot_R'))
    k = (rig.at('hips')[1] - rig.at('foot_L')[1]) / (rest[hip][1][1] - floor)
    order = [b for b in rig.names if b in ours]
    first, last = clip.at(0.0)[hip][1], clip.at(clip.seconds)[hip][1]
    drift = (last - first) * [1, 0, 1]

    def fn(t):
        w, p = clip.at(t * clip.seconds), Pose(rig)
        off = np.zeros(3) if travel else drift * t
        p.move('hips', *((w[hip][1] - off - rest[hip][1]) * k))
        for b in order:
            i = rig.i(b)
            parent = rig.names[rig.parent[i]]
            turn = w[ours[b][0]][0] @ R0[b] @ align[b]
            p.R[i] = p.world(parent)[0].T @ turn
        if feet:
            for s in ('_L', '_R'):
                f = 'foot' + s
                src = w[ours[f][0]][1]
                sole = p.world(f)[0]
                knee = p.world('shin' + s)[1] - (p.world('thigh' + s)[1] + p.world(f)[1]) / 2
                side = src - w[hip][1]
                want = p.world('hips')[1] + side * k
                want[0] += rig.at(f)[0] - rest[ours[f][0]][1][0] * k   # our own stance width
                want[1] = rig.at(f)[1] + (src[1] - floor) * k
                p.reach('thigh' + s, 'shin' + s, f, want, knee if np.linalg.norm(knee) > 0.02 else (0, 0, 1), sole)
        return p

    # A walk made on the spot still says how fast it means to go: a sole that is down slides back at that speed.
    n = max(8, int(clip.seconds * 30))
    walk = [clip.at(clip.seconds * i / n) for i in range(n + 1)]
    slide = []
    for f in ('foot_L', 'foot_R'):
        src = np.array([w[ours[f][0]][1] for w in walk])
        down = src[1:, 1] - src[:, 1].min() < 0.02 * (rest[hip][1][1] - floor)
        slide += list((np.diff(src[:, [0, 2]], axis=0) * n / clip.seconds)[down])
    mps = float(np.linalg.norm(np.median(slide, 0))) * k if slide else 0.0
    return fn, clip.seconds, {'mps': mps or float(np.linalg.norm(drift) * k / clip.seconds)}
