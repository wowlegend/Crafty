"""A small, deterministic binary glTF writer: skinned meshes, their skeleton and their clips. Positions are float; normals
are signed bytes; colour is 16-bit linear RGBA (8 bits band in the dark tones); weights are bytes (KHR_mesh_quantization)."""
import json
import struct

import numpy as np

COMP = {np.dtype('float32'): 5126, np.dtype('uint16'): 5123, np.dtype('uint8'): 5121, np.dtype('int8'): 5120, np.dtype('uint32'): 5125}
KIND = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class Writer:
    def __init__(self):
        self.bin, self.views, self.accessors = bytearray(), [], []

    def add(self, arr, normalized=False, target=None, minmax=False):
        arr = np.ascontiguousarray(arr)
        cols = 1 if arr.ndim == 1 else arr.shape[1]
        kind = cols
        raw = arr
        if cols == 3 and arr.dtype == np.int8:  # a vertex attribute starts on four bytes
            raw = np.concatenate([arr, np.zeros((len(arr), 1), np.int8)], 1)
        while len(self.bin) % 4:
            self.bin.append(0)
        view = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': raw.nbytes}
        if raw is not arr:
            view['byteStride'] = 4
        if target:
            view['target'] = target
        self.bin += raw.tobytes()
        self.views.append(view)
        acc = {'bufferView': len(self.views) - 1, 'componentType': COMP[arr.dtype], 'count': len(arr), 'type': KIND[kind]}
        if normalized:
            acc['normalized'] = True
        if minmax:
            a = arr.reshape(len(arr), -1)
            acc['min'], acc['max'] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        self.accessors.append(acc)
        return len(self.accessors) - 1


def grid(a, step):
    """Floats on a binary grid: their low bits are then zero, and the packer below has less to write."""
    return (np.round(np.asarray(a, float) / step) * step).astype(np.float32)


def pack(w):
    """The bin with every view meshopt makes smaller packed by it (EXT_meshopt_compression, undone by three's own decoder):
    vertices, triangles and keys to about a third."""
    import meshoptimizer as mo
    mo.encode_vertex_version(0)
    raw, out, packed = bytes(w.bin), bytearray(), False
    acc = {a['bufferView']: a for a in w.accessors}
    for i, view in enumerate(w.views):
        b = raw[view['byteOffset']:view['byteOffset'] + view['byteLength']]
        a = acc.get(i)
        best = None
        if a and view['byteLength'] > 400:
            n = a['count']
            stride = len(b) // n
            if view.get('target') == 34963:
                idx = np.frombuffer(b, np.uint16 if stride == 2 else np.uint32).astype(np.uint32)
                best = (bytes(mo.encode_index_buffer(idx, n, int(idx.max()) + 1)), 'TRIANGLES', stride)
            elif stride % 4 == 0:
                best = (bytes(mo.encode_vertex_buffer(np.frombuffer(b, np.uint8).copy(), n, stride)), 'ATTRIBUTES', stride)
        while len(out) % 4:
            out.append(0)
        if best and len(best[0]) + 160 < len(b):
            data, mode, stride = best
            view['extensions'] = {'EXT_meshopt_compression': {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), 'byteStride': stride, 'count': a['count'], 'mode': mode}}
            view['buffer'], b, packed = 1, data, True
        else:
            view['byteOffset'] = len(out)
        out += b
    while len(out) % 4:
        out.append(0)
    w.bin = out
    return len(raw) if packed else 0


def quat(R):
    """(x, y, z, w) of a rotation matrix."""
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q = [(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(R)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(1 + R[i, i] - R[j, j] - R[k, k]) * 2
        q = [0, 0, 0, (R[k, j] - R[j, k]) / s]
        q[i], q[j], q[k] = s / 4, (R[j, i] + R[i, j]) / s, (R[k, i] + R[i, k]) / s
    return np.array(q)


def _thin(times, vals, tol):
    """The fewest keys whose straight lines stay within tol of every sample."""
    keep = [0, len(times) - 1]
    stack = [(0, len(times) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        u = (times[a + 1:b] - times[a]) / (times[b] - times[a])
        err = np.abs(vals[a + 1:b] - (vals[a] + (vals[b] - vals[a]) * u[:, None])).max(1)
        i = int(err.argmax())
        if err[i] > tol:
            m = a + 1 + i
            keep.append(m)
            stack += [(a, m), (m, b)]
    return np.array(sorted(keep))


def animate(w, nodes, clips):
    """The clips as glTF has them, their keys added to w. nodes: the file's, its joints first, each where it rests."""
    anims, stamps = [], {}
    for cname, times, rots, moves in clips:
        ch, sa = [], []

        def track(node, path, vals, tol):
            if np.abs(vals - vals[0]).max() < 1e-5:
                rest = np.array([0, 0, 0, 1.0]) if path == 'rotation' else np.array(nodes[node]['translation'])
                if np.abs(vals[0] - rest).max() < 1e-4:
                    return
                keep = np.array([0])
            else:
                keep = _thin(times, vals, tol)
            tk = tuple(np.round(times[keep], 5))
            if tk not in stamps:
                stamps[tk] = w.add(times[keep].astype(np.float32), minmax=True)
            v = vals[keep]
            out = w.add(grid(v, 2 ** (-17 if path == 'rotation' else -13)))
            sa.append({'input': stamps[tk], 'output': out, 'interpolation': 'LINEAR'})
            ch.append({'sampler': len(sa) - 1, 'target': {'node': node, 'path': path}})
        for j, R in sorted(rots.items()):
            q = np.array([quat(r) for r in R])
            for i in range(1, len(q)):
                if q[i] @ q[i - 1] < 0:
                    q[i] = -q[i]
            track(j, 'rotation', q, 0.002)
        for j, T in sorted(moves.items()):
            track(j, 'translation', T, 0.0008)
        anims.append({'name': cname, 'channels': ch, 'samplers': sa})
    return anims


def write(path, name, joints, meshes, clips, extras=None, textures=None, cut=False):
    """joints: [(name, parent index or -1, world position)] at rest with no rotation. meshes: [(name, dict of arrays)].
    clips: [(name, times, {joint index: (N, 3, 3) rotations}, {joint index: (N, 3) local translations})]. textures: webp bytes
    for 'albedo', 'normal', 'orm' and perhaps 'glow', worn by every mesh that has a 'uv'."""
    w = Writer()
    nodes, kids = [], {i: [] for i in range(-1, len(joints))}
    for i, (jn, par, pos) in enumerate(joints):
        base = joints[par][2] if par >= 0 else np.zeros(3)
        nodes.append({'name': jn, 'translation': [round(float(x), 5) for x in np.asarray(pos) - base]})
        kids[par].append(i)
    for i in range(len(joints)):
        if kids[i]:
            nodes[i]['children'] = kids[i]
    inv = np.tile(np.eye(4, dtype=np.float32), (len(joints), 1, 1))
    inv[:, 3, :3] = [-np.asarray(j[2]) for j in joints]  # column major
    gl_meshes, tops = [], list(kids[-1])
    for mname, m in meshes:
        at = {
            'POSITION': w.add(grid(m['v'], 2 ** -12), target=34962, minmax=True),
            'NORMAL': w.add(np.round(np.clip(m['n'], -1, 1) * 127).astype(np.int8), True, 34962),
            'JOINTS_0': w.add(m['j'].astype(np.uint8), target=34962),
            'WEIGHTS_0': w.add(m['w'].astype(np.uint8), True, 34962),
        }
        if 'c' in m:
            at['COLOR_0'] = w.add(np.round(np.clip(m['c'], 0, 1) * 65535).astype(np.uint16), True, 34962)
        if 'm' in m and m['m'].any():
            at['_MATTER'] = w.add(np.round(np.clip(m['m'], 0, 1) * 255).astype(np.uint8), True, 34962)
        if 'uv' in m:
            at['TEXCOORD_0'] = w.add(np.round(np.clip(m['uv'], 0, 1) * 65535).astype(np.uint16), True, 34962)
        wide = np.uint16 if len(m['v']) < 65536 else np.uint32
        prim = {'attributes': at, 'indices': w.add(m['t'].reshape(-1).astype(wide), target=34963)}
        if 'uv' in m and textures:
            prim['material'] = 0
        gl_meshes.append({'name': mname, 'primitives': [prim]})
        if 'far' in m:  # the same vertices under fewer triangles (render/characterInstance.ts draws it from afar)
            gl_meshes.append({'name': mname + '-far', 'primitives': [{**prim, 'indices': w.add(m['far'].reshape(-1).astype(wide), target=34963)}]})
        for i in range(len(nodes) - len(joints), len(gl_meshes)):
            nodes.append({'name': gl_meshes[i]['name'], 'mesh': i, 'skin': 0})
            tops.append(len(nodes) - 1)
    skin = {'joints': list(range(len(joints))), 'inverseBindMatrices': w.add(inv.reshape(-1, 16)), 'skeleton': 0}
    anims = animate(w, nodes, clips)
    while len(w.bin) % 4:
        w.bin.append(0)
    doc = {
        'asset': {'version': '2.0', 'generator': 'crafty sculpt'}, 'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'name': 'cast', 'nodes': tops}],
        'nodes': nodes, 'meshes': gl_meshes, 'skins': [skin], 'buffers': [{'byteLength': len(w.bin)}],
        'bufferViews': w.views, 'accessors': w.accessors,
    }
    if textures:
        doc['extensionsUsed'].append('EXT_texture_webp')
        doc['extensionsRequired'].append('EXT_texture_webp')
        doc['images'], doc['textures'], doc['samplers'] = [], [], [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
        for i, tname in enumerate(textures):
            while len(w.bin) % 4:
                w.bin.append(0)
            w.views.append({'buffer': 0, 'byteOffset': len(w.bin), 'byteLength': len(textures[tname])})
            w.bin += textures[tname]
            doc['images'].append({'name': tname, 'bufferView': len(w.views) - 1, 'mimeType': 'image/webp'})
            doc['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}})
        while len(w.bin) % 4:
            w.bin.append(0)
        doc['buffers'][0]['byteLength'] = len(w.bin)
        doc['materials'] = [{'name': name, 'normalTexture': {'index': 1}, 'occlusionTexture': {'index': 2}, 'pbrMetallicRoughness': {
            'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 2}}}]
        if cut:
            doc['materials'][0].update(alphaMode='MASK', alphaCutoff=0.42)
        if 'glow' in textures:
            doc['materials'][0].update(emissiveTexture={'index': 3}, emissiveFactor=[1, 1, 1])
    if anims:
        doc['animations'] = anims
    if extras:
        doc['scenes'][0]['extras'] = extras
    was = pack(w) if textures else 0
    if was:
        doc['buffers'] = [{'byteLength': len(w.bin)}, {'byteLength': was, 'extensions': {'EXT_meshopt_compression': {'fallback': True}}}]
        for key in ('extensionsUsed', 'extensionsRequired'):
            doc[key].append('EXT_meshopt_compression')
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(w.bin)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(w.bin), b'BIN\0') + bytes(w.bin))
