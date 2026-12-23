"""What lies on the ground after a fight, as one small file: every thing in goods.py that falls out of a monster or a chest, thinned to
about a thousand triangles, and all of them painted on one picture. The world draws them in one draw a kind (src/drops/goods.ts).

    bpyenv/bin/python frontend/scripts/art/forge/drops.py frontend/src/render/models/drops.glb [names,or,all] [--png folder]

A mesh is named by its thing's slug, stands about its own middle and is as big as goods.py makes it, a third of a metre."""
import os
import subprocess
import sys
import tempfile

import bpy
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, '..')]
import goods  # noqa: E402
import kit  # noqa: E402
from _glb import Glb as Read  # noqa: E402

# What can fall: data/lootTables.ts, the relics (game/relics.ts) and the coin.
NAMES = ['coin', 'bone', 'leather', 'iron-nugget', 'emerald', 'arrow', 'spider-eye', 'string', 'ender-pearl', 'health-potion', 'mana-potion', 'diamond', 'golden-crown', 'star-fragment',
         'ember-fang', 'lodestone', 'snare-knot', 'prism-shard', 'storm-anklet', 'last-word', 'blood-cup', 'echo-bell', 'winter-heart', 'glass-fang', 'thorn-heart', 'ghost-blades', 'dragon-scale']
CELL, WIDE, HIGH = 192, 1152, 960
REACH = 0.5  # metres a whole step of a corner's place stands for
TRIS = 720
# What a thing's shape is made of many small parts keeps more of them.
MORE = {'coin': 0.45, 'leather': 2.2, 'string': 1.5, 'golden-crown': 1.5, 'snare-knot': 1.5, 'arrow': 0.7, 'diamond': 0.6, 'emerald': 0.6}


def plain(stuff, colour):
    """A stuff for what goods.py draws as bare light, or as glass: solid here."""
    def make(g):
        c = g.mix(colour, colour, 0.0)
        return dict(colour=c, rough=g.const(0.35), metal=g.const(0), height=g.const(0), glow=g.scale(c, 0.9))
    return make


def flask(liquid, level):
    """A flask as it is seen: what it holds up to `level`, pale glass over that."""
    def make(g):
        out = dict(liquid(g))
        over = g.y.step(level - 0.002, level + 0.003)
        glass = g.mix('#BFD6E2', '#F4FCFF', g.edge().step(0.1, 0.7))
        out['colour'] = g.mix(out['colour'], glass, over)
        out['glow'] = g.mix(out['glow'], g.scale(glass, 0.10), over)
        out['rough'] = g.const(0.06)
        return out
    return make


def solid(name):
    """goods.py's thing with nothing in it that the light goes through."""
    arm = goods.GOODS[name]()
    if name.endswith('-potion'):
        glass, liquid = arm.parts[0], arm.parts[1]
        glass['stuff'], glass['kind'] = flask(liquid['stuff'], max(p[1] for p in liquid['mesh'].v)), 'paint'
        arm.parts.pop(1)
    for p in arm.parts:
        if p['kind'] == 'ice':
            p['kind'] = 'paint'
        elif p['kind'] in ('glow', 'veil'):
            c = p['stuff'] if isinstance(p['stuff'], str) else '#BFE8FF'
            p['kind'], p['stuff'] = 'paint', plain(None, c)
        p['node'], p['bevel'] = '', 0.0
    arm.pivots = {}
    arm.sizes, arm.density, arm.fold, arm.hide = ((CELL, CELL),), 1500, 80, 0.0
    return arm


whole = kit._object


def thin(share):
    """kit's own object maker, and then each part keeps `share` of its triangles, a small part more of its own."""
    def make(name, mesh, sharp, bevel):
        ob = whole(name, mesh, sharp, bevel)
        n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        want = max(20 if n > 40 else n, n * share)
        if want < n:
            m = ob.modifiers.new('thin', 'DECIMATE')
            m.ratio, m.use_collapse_triangulate = want / n, True
            kit._pick([ob])
            bpy.ops.object.modifier_apply(modifier='thin')
            ob.data.set_sharp_from_angle(angle=np.radians(max(sharp, 34) if sharp > 20 else sharp))
        return ob
    return make


def forge(name, folder):
    arm = solid(name)
    n = sum(sum(len(f) - 2 for f in p['mesh'].f) for p in arm.parts)
    kit._object, kit.GUTTER = thin(min(1.0, TRIS * MORE.get(name, 1.0) / n)), 1
    kit._prune = lambda obs, reach: 0
    out = os.path.join(folder, f'{name}.glb')
    for arm.density in (1500, 600, 250):  # kit looks for the sharpest that fits, down to a fifth of what it is given
        try:
            kit.build(arm, out, save=folder)
            break
        except TypeError:
            if arm.density == 250:
                raise
    r = Read(out)
    prim = [m['primitives'][0] for m in r.json['meshes']]
    return dict(p=[r.accessor(q['attributes']['POSITION']) for q in prim], n=[r.accessor(q['attributes']['NORMAL']) for q in prim],
                uv=[r.accessor(q['attributes']['TEXCOORD_0']) for q in prim], t=[r.accessor(q['indices']) for q in prim])


def pack(names, out, png=None):
    sheets = {k: np.zeros((HIGH, WIDE, 3), np.uint8) for k in ('colour', 'orm', 'glow')}
    glb, meshes, nodes, tris = kit.Glb(), [], [], 0
    with tempfile.TemporaryDirectory() as folder:
        for i, name in enumerate(names):
            g = forge(name, folder)
            cx, cy = (i % (WIDE // CELL)) * CELL, (i // (WIDE // CELL)) * CELL
            for k, sheet in sheets.items():
                f = os.path.join(folder, f'{name}-{k}.png')
                if os.path.exists(f):
                    sheet[cy:cy + CELL, cx:cx + CELL] = np.asarray(Image.open(f).convert('RGB').resize((CELL, CELL), Image.BICUBIC))
            base, P, N, U, T = 0, [], [], [], []
            for p, n, uv, t in zip(g['p'], g['n'], g['uv'], g['t']):
                P.append(p)
                N.append(n)
                U.append((np.clip(uv, 0.002, 0.998) * CELL + [cx, cy]) / [WIDE, HIGH])
                T.append(t.reshape(-1).astype(int) + base)
                base += len(p)
            P = np.concatenate(P)
            P = np.round((P - (P.min(0) + P.max(0)) / 2) / REACH * 32767).astype(np.int16)
            T = np.concatenate(T)
            tris += len(T) // 3
            at = {'POSITION': glb.add(np.hstack([P, np.zeros((len(P), 1), np.int16)]), True, box=True), 'NORMAL': glb.add(np.round(np.concatenate(N) * 127).astype(np.int8), True),
                  'TEXCOORD_0': glb.add(np.round(np.concatenate(U) * 65535).astype(np.uint16), True)}
            place = glb.acc[at['POSITION']]  # three numbers a corner, laid eight bytes apart
            place.update(type='VEC3', min=place['min'][:3], max=place['max'][:3])
            glb.views[place['bufferView']]['byteStride'] = 8
            meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': glb.add(T.astype(np.uint16), target=34963), 'material': 0}]})
            nodes.append({'name': name, 'mesh': i, 'scale': [REACH] * 3})
            print(f'{name}: {len(T) // 3} triangles, {len(P)} vertices, {np.round(np.ptp(P, 0) / 32767 * REACH, 2)} m', flush=True)
    images, textures = [], []

    def texture(k, half):
        raw, im = kit._picture(sheets[k] / 255.0, k, half)
        if png:
            im.save(os.path.join(png, f'drops-{k}.png'))
        images.append({'bufferView': glb.view(raw), 'mimeType': 'image/avif'})
        textures.append({'sampler': 0, 'extensions': {'EXT_texture_avif': {'source': len(images) - 1}}})
        print(f'{k}: {im.width} px, {len(raw) / 1024:.0f} KB')
        return {'index': len(textures) - 1}
    orm = texture('orm', True)
    paint = {'name': 'paint', 'pbrMetallicRoughness': {'baseColorTexture': texture('colour', False), 'metallicRoughnessTexture': orm}, 'occlusionTexture': orm,
             'emissiveTexture': texture('glow', True), 'emissiveFactor': [1, 1, 1]}
    glb.write(out, dict(asset={'version': '2.0', 'generator': 'crafty forge'}, scene=0, scenes=[{'name': 'drops', 'nodes': list(range(len(nodes)))}], nodes=nodes, meshes=meshes, materials=[paint],
                        images=images, textures=textures, samplers=[{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
                        extensionsUsed=['EXT_texture_avif', 'KHR_mesh_quantization'], extensionsRequired=['EXT_texture_avif', 'KHR_mesh_quantization']))
    print(f'{len(names)} things, {tris} triangles')
    subprocess.run(['node', os.path.join(here, 'squeeze.mjs'), out], check=True)


if __name__ == '__main__':
    argv = sys.argv[1:]
    png = argv.pop(argv.index('--png') + 1) if '--png' in argv else None
    args = [a for a in argv if not a.startswith('--')]
    pack(NAMES if len(args) < 2 or args[1] == 'all' else args[1].split(','), args[0], png)
