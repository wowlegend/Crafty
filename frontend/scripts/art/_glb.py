"""Read a skinned, animated glTF binary with numpy alone: accessors, node poses at any clip time, and the skinned mesh.
Shared by import-creature.py and measure-creature.py; it reads the file as data and runs nothing from it. A file packed
with EXT_meshopt_compression goes through decode-meshopt.mjs first."""
import json
import struct

import numpy as np

COMPONENT = {5120: ('i1', 127), 5121: ('u1', 255), 5122: ('<i2', 32767), 5123: ('<u2', 65535), 5125: ('<u4', 1),
             5126: ('<f4', 1)}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def quat_matrix(q):
    """Rotation matrices of the unit quaternions `q` (x, y, z, w in the last axis)."""
    x, y, z, w = np.moveaxis(np.asarray(q, float), -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
                     2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
                     2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(*x.shape, 3, 3)


class Glb:
    def __init__(self, path):
        data = open(path, 'rb').read()
        n = struct.unpack('<I', data[12:16])[0]
        self.json, self.bin, self.size = json.loads(data[20:20 + n]), data[28 + n:], len(data)
        self.parent = {c: i for i, x in enumerate(self.json['nodes']) for c in x.get('children', [])}
        self.clips = {a['name']: a for a in self.json.get('animations', [])}
        self._keys = {}

    def accessor(self, i):
        a = self.json['accessors'][i]
        v = self.json['bufferViews'][a['bufferView']]
        code, full = COMPONENT[a['componentType']]
        t, width = np.dtype(code), WIDTH[a['type']]
        row = t.itemsize * width
        stride = v.get('byteStride') or row
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        raw = np.frombuffer(self.bin, np.uint8, count=stride * (a['count'] - 1) + row, offset=start)
        rows = raw[np.arange(a['count'])[:, None] * stride + np.arange(row)[None]].copy().view(t)
        rows = rows.reshape(a['count'], width)
        return np.maximum(rows / full, -1.0) if a.get('normalized') else rows

    def duration(self, clip):
        return max(self.json['accessors'][s['input']]['max'][0] for s in self.clips[clip]['samplers'])

    def worlds(self, clip=None, t=0.0):
        """Every node's world matrix at time `t` of `clip` (the file's own rest without one)."""
        nodes = self.json['nodes']
        at = {p: [np.array(x.get(p, d), float) for x in nodes]
              for p, d in (('translation', [0, 0, 0]), ('rotation', [0, 0, 0, 1]), ('scale', [1, 1, 1]))}
        for ch in (self.clips[clip]['channels'] if clip else ()):
            key = (clip, ch['sampler'])
            if key not in self._keys:
                s = self.clips[clip]['samplers'][ch['sampler']]
                self._keys[key] = (self.accessor(s['input'])[:, 0].astype(float), self.accessor(s['output']).astype(float),
                                   s.get('interpolation'))
            times, values, how = self._keys[key]
            i = int(np.clip(np.searchsorted(times, t, 'right') - 1, 0, len(times) - 1))
            j = min(i + 1, len(times) - 1)
            f = 0.0 if i == j or how == 'STEP' else float(np.clip((t - times[i]) / (times[j] - times[i]), 0, 1))
            a, b, path = values[i], values[j], ch['target']['path']
            if path == 'rotation' and a @ b < 0:
                b = -b
            v = a * (1 - f) + b * f
            at[path][ch['target']['node']] = v / np.linalg.norm(v) if path == 'rotation' else v
        out = [None] * len(nodes)

        def world(i):
            if out[i] is None:
                m = np.eye(4)
                if 'matrix' in nodes[i]:
                    m = np.array(nodes[i]['matrix'], float).reshape(4, 4).T
                else:
                    m[:3, :3] = quat_matrix(at['rotation'][i]) * at['scale'][i]
                    m[:3, 3] = at['translation'][i]
                out[i] = world(self.parent[i]) @ m if i in self.parent else m
            return out[i]
        return [world(i) for i in range(len(nodes))]

    def skinned(self):
        """(node, primitive) of every skinned mesh."""
        return [(n, p) for n in self.json['nodes'] if 'mesh' in n and 'skin' in n
                for p in self.json['meshes'][n['mesh']]['primitives']]

    def skin(self, node):
        s = self.json['skins'][node['skin']]
        return s['joints'], self.accessor(s['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)

    def weights(self, prim):
        a = prim['attributes']
        w = self.accessor(a['WEIGHTS_0']).astype(float)
        return self.accessor(a['JOINTS_0']).astype(int), w / w.sum(1, keepdims=True)

    def pose(self, clip=None, t=0.0):
        """Every skinned mesh's vertices in the world at time `t` of `clip`, as three would draw them."""
        world, out = self.worlds(clip, t), []
        for node, prim in self.skinned():
            joints, inverse = self.skin(node)
            move = np.array([world[j] for j in joints]) @ inverse
            j, w = self.weights(prim)
            m = (move[j] * w[..., None, None]).sum(1)
            p = self.accessor(prim['attributes']['POSITION']).astype(float)
            out.append((m[:, :3, :3] @ p[..., None])[..., 0] + m[:, :3, 3])
        return np.concatenate(out)
