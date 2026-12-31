"""Gives a sculpted model that is already in the game the clips its script says now: its mesh and its pictures stay as they are, so a new
move takes seconds and not a bake.

  python3 scripts/art/sculpt/reclip.py coilet src/render/models/creature-coilet.glb [...]

Only for a change of clips. One to the clay or the bones is a bake: this refuses a model whose joints stand elsewhere.
"""
import importlib
import json
import os
import struct
import sys

import numpy as np

import glb

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cast'))
PACKED = 'EXT_meshopt_compression'


def reclip(who, path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j, held = json.loads(b[20:20 + n]), b[28 + n:]
    ch = importlib.import_module(who).make()
    k, up = ch.scale, np.array([0, ch.lift, 0])
    rig, nodes = ch.rig, j['nodes']
    for i, (name, par) in enumerate(zip(rig.names, rig.parent)):
        rest = rig.pos[i] * k + up - (rig.pos[par] * k + up if par >= 0 else 0)
        assert nodes[i]['name'] == name and np.abs(rest - nodes[i]['translation']).max() < 2e-4, f'{who}: {name} has moved since {path} was baked; bake it'
    clips = [(name, times, rots, {i: m * k + (up if rig.parent[i] < 0 else 0) for i, m in moves.items()}) for name, times, rots, moves in ch.clips]
    # What only the old clips used goes.
    old = {s[e] for a in j.get('animations', []) for s in a['samplers'] for e in ('input', 'output')}
    gone = {j['accessors'][a]['bufferView'] for a in old}
    out, views, accessors, at, seen = bytearray(), [], [], {}, {}
    for i, v in enumerate(j['bufferViews']):
        if i in gone:
            continue
        place = v.get('extensions', {}).get(PACKED, v)
        out += b'\0' * (-len(out) % 4)
        raw = held[place.get('byteOffset', 0):][:place['byteLength']]
        place['byteOffset'] = len(out)
        out += raw
        at[i] = len(views)
        views.append(v)
    for i, a in enumerate(j['accessors']):
        if i not in old:
            seen[i] = len(accessors)
            accessors.append({**a, 'bufferView': at[a['bufferView']]})
    for m in j['meshes']:
        for p in m['primitives']:
            p['indices'], p['attributes'] = seen[p['indices']], {key: seen[a] for key, a in p['attributes'].items()}
    for s in j['skins']:
        s['inverseBindMatrices'] = seen[s['inverseBindMatrices']]
    for image in j.get('images', []):
        image['bufferView'] = at[image['bufferView']]
    # The new ones, packed as a bake packs them.
    w = glb.Writer()
    anims = glb.animate(w, nodes, clips)
    was = glb.pack(w)
    spare = j['buffers'][1]['byteLength'] if len(j['buffers']) > 1 else 0
    spare += -spare % 4
    out += b'\0' * (-len(out) % 4)
    for v in w.views:
        if PACKED in v.get('extensions', {}):
            v['extensions'][PACKED]['byteOffset'] += len(out)
            v['byteOffset'] += spare
        else:
            v['byteOffset'] += len(out)
    out += w.bin
    for a in anims:
        for s in a['samplers']:
            s['input'], s['output'] = s['input'] + len(accessors), s['output'] + len(accessors)
    accessors += [{**a, 'bufferView': a['bufferView'] + len(views)} for a in w.accessors]
    views += w.views
    j.update(bufferViews=views, accessors=accessors, animations=anims)
    j['buffers'][0]['byteLength'] = len(out)
    if was:
        j['buffers'][1:] = [{'byteLength': spare + was, 'extensions': {PACKED: {'fallback': True}}}]
        for key in ('extensionsUsed', 'extensionsRequired'):
            j[key] = sorted({*j[key], PACKED})
    text = json.dumps(j, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(out)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(out), b'BIN\0') + out)
    print(f"{ch.name}: {', '.join(c[0] for c in clips)}; {len(b) // 1024} to {(28 + len(text) + len(out)) // 1024} KB", flush=True)


if __name__ == '__main__':
    for who, path in zip(sys.argv[1::2], sys.argv[2::2]):
        reclip(who, path)
