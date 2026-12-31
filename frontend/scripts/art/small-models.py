"""The bodies a phone meets in its first two days, with the pictures of their relief and shine of half the side: src/render/models/small/<name>.glb beside src/render/models/<name>.glb.

  python3 scripts/art/small-models.py [name ...]     all of NAMES without a name

Beside the great ones from two and a half metres, nearer than anybody talks or fights, nobody can tell them apart on a phone's screen, whichever way it is held. The file is a
third smaller, and most of its pictures are a quarter of the work to unpack and to pack for the chip. small-meshes.mjs then takes a third to a half of their near mesh's
triangles away. A laptop keeps the great ones (render/smallModels.ts).
"""
import io
import json
import struct
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

MODELS = Path(__file__).resolve().parents[2] / 'src/render/models'
NAMES = ['hero-warden', 'hero-wayfinder', 'hero-spellblade', 'hero-tansy', 'hub-smith', 'hub-merchant', 'hub-guide', 'hub-healer',
         'mob-husk', 'mob-emberhusk', 'mob-skitterling', 'mob-boar', 'mob-ox', 'mob-bonepicker', 'mob-duskhound',
         'mob-spider', 'mob-mossbrute', 'mob-settler-a', 'mob-settler-b', 'mob-settler-c', 'mob-settler-d', 'creature-scorchnewt', 'creature-rimelet', 'creature-coilet', 'creature-runekit',
         'creature-pyrehorn', 'creature-calderox', 'creature-geodolith', 'creature-glacimane', 'hub-hen', 'pet-cat']
QUALITY = {'normal': 55, 'orm': 53}  # repack-models.py's
# What a body is painted with keeps its size: held upright and near, a phone does show a shirt's weave
LEAST = 256  # what is smaller already stays


def uses(j):
    """What each picture is for, by its number."""
    kind = {}
    for m in j.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        for slot, k in ((pbr.get('baseColorTexture'), 'colour'), (pbr.get('metallicRoughnessTexture'), 'orm'), (m.get('occlusionTexture'), 'orm'),
                        (m.get('normalTexture'), 'normal'), (m.get('emissiveTexture'), 'glow')):
            if slot:
                t = j['textures'][slot['index']]
                kind.setdefault(next((e['source'] for e in t.get('extensions', {}).values() if 'source' in e), t.get('source')), k)
    return kind


def halved(raw, kind):
    im = Image.open(io.BytesIO(raw))
    if im.width <= LEAST:
        return raw
    a = np.asarray(im.convert('RGB'), np.float64) / 255
    if kind == 'normal': a = a * 2 - 1
    a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    if kind == 'normal': a = a / np.linalg.norm(a, axis=-1, keepdims=True).clip(1e-6) * 0.5 + 0.5
    f = io.BytesIO()
    Image.fromarray((a.clip(0, 1) * 255).round().astype(np.uint8)).save(f, 'AVIF', quality=QUALITY[kind], subsampling='4:4:4', speed=4)
    return f.getvalue()


def small(name):
    b = (MODELS / f'{name}.glb').read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    j, held = json.loads(b[20:20 + n]), b[28 + n:]
    kind = uses(j)
    new = {}
    for i, image in enumerate(j['images']):
        v = j['bufferViews'][image['bufferView']]
        if image['mimeType'] == 'image/avif' and kind.get(i) in QUALITY:
            new[image['bufferView']] = halved(held[v.get('byteOffset', 0):][:v['byteLength']], kind[i])
    out = bytearray()
    for i, v in enumerate(j['bufferViews']):
        # A packed mesh's view lies in the buffer by its extension; its own offset is where it would unpack to.
        place = v.get('extensions', {}).get('EXT_meshopt_compression', v)
        if place.get('buffer', 0) != 0:
            continue
        raw = new.get(i, held[place.get('byteOffset', 0):][:place['byteLength']])
        out += b'\0' * (-len(out) % 4)
        place['byteOffset'], place['byteLength'] = len(out), len(raw)
        out += raw
    out += b'\0' * (-len(out) % 4)
    j['buffers'][0]['byteLength'] = len(out)
    text = json.dumps(j, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    whole = struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(out)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(out), b'BIN\0') + out
    (MODELS / 'small').mkdir(exist_ok=True)
    (MODELS / 'small' / f'{name}.glb').write_bytes(whole)
    return f'{name}: {len(b) // 1024} to {len(whole) // 1024} KB'


if __name__ == '__main__':
    names = sys.argv[1:] or NAMES
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(small, names):
            print(line)
    subprocess.run(['node', Path(__file__).with_name('small-meshes.mjs'), *(MODELS / 'small' / f'{name}.glb' for name in names)], check=True)
