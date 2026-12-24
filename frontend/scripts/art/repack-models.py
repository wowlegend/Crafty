"""Packs the pictures inside the game's models as AVIF: two thirds of WebP's size at the same look, and half of a model is pictures.

  python3 scripts/art/repack-models.py [model.glb ...]     every model in src/ without a name; what is AVIF already stays

Each keeps its bytes when the new ones are no smaller. Meshes and motion are passed on untouched.
"""
import io
import json
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

QUALITY = {'colour': 57, 'normal': 55, 'orm': 53, 'glow': 57}  # beside the WebP at arm's length nobody could tell them apart
FROM, TO = 'EXT_texture_webp', 'EXT_texture_avif'


def uses(j):
    """What each picture is for, by its number."""
    kind = {}
    for m in j.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        for slot, k in ((pbr.get('baseColorTexture'), 'colour'), (pbr.get('metallicRoughnessTexture'), 'orm'), (m.get('occlusionTexture'), 'orm'),
                        (m.get('normalTexture'), 'normal'), (m.get('emissiveTexture'), 'glow')):
            if slot:
                t = j['textures'][slot['index']]
                kind.setdefault(t.get('extensions', {}).get(FROM, t).get('source'), k)
    return kind


def packed(raw, kind):
    im = Image.open(io.BytesIO(raw))
    if im.mode == 'RGBA' and im.getextrema()[3][0] == 255:
        im = im.convert('RGB')
    f = io.BytesIO()
    im.save(f, 'AVIF', quality=QUALITY[kind], subsampling='4:4:4' if kind in ('normal', 'orm') else '4:2:0', speed=6)
    return f.getvalue()


def repack(path):
    b = path.read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    j, held = json.loads(b[20:20 + n]), b[28 + n:]
    if FROM not in j.get('extensionsUsed', []):
        return f'{path.name}: as it was'
    kind, new, kept = uses(j), {}, set()
    for i, image in enumerate(j['images']):
        v = j['bufferViews'][image['bufferView']]
        raw = held[v.get('byteOffset', 0):][:v['byteLength']]
        small = packed(raw, kind.get(i, 'colour')) if image['mimeType'] == 'image/webp' else raw
        if len(small) < len(raw):
            new[image['bufferView']] = small
            image['mimeType'] = 'image/avif'
        else:
            kept.add(i)
    for t in j['textures']:
        e = t.get('extensions', {})
        if FROM in e and e[FROM]['source'] not in kept:
            e[TO] = e.pop(FROM)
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
    used = {e for t in j['textures'] for e in t.get('extensions', {})}
    for key in ('extensionsUsed', 'extensionsRequired'):
        if key in j:
            j[key] = sorted((set(j[key]) - {FROM, TO}) | (used & {FROM, TO}))
    text = json.dumps(j, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    whole = struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(out)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(out), b'BIN\0') + out
    if len(whole) >= len(b):
        return f'{path.name}: as it was'
    path.write_bytes(whole)
    return f'{path.name}: {len(b) // 1024} to {len(whole) // 1024} KB'


if __name__ == '__main__':
    src = Path(__file__).resolve().parents[2] / 'src'
    paths = [Path(p) for p in sys.argv[1:]] or sorted(src.rglob('*.glb'))
    with ProcessPoolExecutor(3) as pool:
        for said in pool.map(repack, paths):
            print(said, flush=True)
