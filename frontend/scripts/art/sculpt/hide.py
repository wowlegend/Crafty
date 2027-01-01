"""The Tidewyrm's hide, a picture that repeats along its body: `python hide.py out.glb`. Across it (u) runs once round the body, from the
belly over the back and down again, and the last sixth is its fin, from root to tip; down it (v) goes toward the tail, HIDE_M metres to a
repeat (src/fishing/serpent.ts). Its colours are the head's own (cast/tidewyrm.py)."""
import json
import os
import struct
import sys

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cast')]
import numpy as np  # noqa: E402
from scipy.ndimage import gaussian_filter, map_coordinates  # noqa: E402

from bake import webp  # noqa: E402
from glb import Writer  # noqa: E402
from sdf import srgb  # noqa: E402
from tidewyrm import BACK, BELLY, FIN, FIN_EDGE, PALE, SIDE, SPAR  # noqa: E402

N, SKIN = 1024, 0.82          # texels a side; how much of the width is skin
HIDE_M, ROUND_M = 7.0, 9.4    # metres down the picture, and round the skin
DEEP = '#07293A'
v, u = (np.mgrid[0:N, 0:N] + 0.5) / N
s = np.clip(u / SKIN, 0, 1)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))  # noqa: E731


def soft(rows, cols, seed):
    """A soft noise that repeats, -1 to 1, with so many lumps down and across."""
    g = np.random.default_rng(seed).uniform(-1, 1, (rows, cols))
    return map_coordinates(g, [v * rows - .5, u * cols - .5], order=3, mode='grid-wrap')


def scales(rows, cols, long=1.75, seed=1):
    """(how high a scale stands here, 0 to 1; which one it is; how near its free edge) for rows of scales, each row over the next toward the tail."""
    # Grown, not laid: the rows wander, and crowd and spread as they go.
    y, x = v * rows + .55 * soft(4, 3, seed + 20) + .16 * soft(19, 17, seed + 30), s * cols + .40 * soft(6, 4, seed + 40) + .14 * soft(23, 19, seed + 50)
    high, who, rim = np.zeros((N, N)), np.zeros((N, N)), np.zeros((N, N))
    done = np.zeros((N, N), bool)
    hue = np.random.default_rng(seed).uniform(0, 1, (rows, cols + 1))
    for back in (1, 0):  # the row in front lies on top
        k = np.floor(y).astype(int) - back
        shift = 0.5 * (k % 2)
        c = np.floor(x - shift)
        dx, dy = x - shift - c - 0.5, y - k
        end = long - 0.62 * (1 - np.sqrt(np.clip(1 - (dx / 0.56) ** 2, 0, 1)))
        on = (dy < end) & ~done
        t = np.clip(dy / long, 0, 1)
        high = np.where(on, 0.25 + 0.75 * t ** 1.3 - 0.5 * dx * dx + 0.10 * np.exp(-(dx * 14) ** 2), high)
        rim = np.where(on, np.clip(1 - (end - dy) / 0.22, 0, 1), rim)
        who = np.where(on, hue[k % rows, np.clip(c.astype(int), 0, cols)], who)
        done |= on
    return high, who, rim


up = -np.cos(2 * np.pi * s)                                   # -1 the belly, 1 the back
lump, fine = soft(5, 5, 3), 0.6 * soft(24, 24, 4) + 0.4 * soft(70, 70, 5)
small, who, rim = scales(38, 34)
large, who2, rim2 = scales(22, 20, seed=2)                    # broader ones over the back
t = smooth(.35, .55, up + .06 * lump)
high, who, rim = small * (1 - t) * .8 + large * t, np.where(t > .5, who2, who), np.where(t > .5, rim2, rim)
across = np.minimum(s, 1 - s) / .14                            # 0 at the middle of the belly, 1 where it ends
plate = (v * 20 - .45 * across ** 2 + .22 * soft(7, 4, 11)) % 1.0  # the belly's plates run right across, bowed
belly = smooth(-.62, -.76, up + .03 * lump)
high = high * (1 - belly) + belly * (0.2 + 0.8 * plate ** .8 * smooth(1.0, .94, plate))

c = lambda h: srgb(h)[None, None]  # noqa: E731
mix = lambda a, b, k: a * (1 - k[..., None]) + b * k[..., None]  # noqa: E731
col = np.broadcast_to(c(SIDE), (N, N, 3)).copy()
col = mix(col, c(BACK), smooth(.10, .72, up + .22 * lump))
bars = smooth(.15, .65, np.cos(2 * np.pi * (v * 3 + .10 * lump + .05 * np.cos(2 * np.pi * s))) + .35 * fine) * smooth(-.35, .25, up)
col = mix(col, c(DEEP), .72 * bars)
line = np.exp(-((up + .22 + .05 * lump) / .10) ** 2)          # a pale line along its side, broken into spots
col = mix(col, c(PALE), .85 * line * smooth(-.35, .35, np.cos(2 * np.pi * v * 11) + .5 * fine))
col = mix(col, c(PALE), smooth(-.38, -.58, up + .05 * lump) * .8)
stain = smooth(-.15, .55, soft(9, 9, 12) + .5 * fine + .35 * across)
col = mix(col, c(BELLY), belly)
col = mix(col, c('#6E6A3E'), .42 * belly * stain)             # old weed in it, more toward the sides
sheen = np.array([.35, .10, -.25])                            # one scale is greener, the next bluer
col = col * (1 + .46 * (who[..., None] - .5) * (1 + sheen) * (1 - belly[..., None])) * (.44 + .66 * np.clip(high, 0, 1))[..., None] * (1 + .10 * fine[..., None])
col = mix(col, col * 1.55 + .015, .45 * rim * (1 - belly))
metres = .040 * high * (.75 + .5 * who) + .003 * fine
scar = np.exp(-((soft(3, 4, 15) + .10 * fine) / .020) ** 2) * smooth(.2, .6, soft(5, 5, 16)) * (1 - belly)   # where a hook or a tooth once went along it
col = mix(col, c('#6FA39A'), .30 * scar)
metres = metres * (1 - .7 * scar)
rough = .50 - .20 * np.clip(high, 0, 1) + .08 * fine + .10 * belly
ao = .55 + .45 * smooth(.15, .6, high)

# The fin: ribs from root to tip, thin skin between them.
q = np.clip((u - SKIN) / (1 - SKIN), 0, 1)
rib = np.abs(((v * 12 - .55 * q) % 1.0) - .5) * 2             # 0 on a rib, 1 between two; they lean back
ribbed = np.exp(-(rib / (.16 - .09 * q)) ** 2)
vein = np.exp(-(np.abs(soft(30, 60, 9)) * 7)) * (1 - ribbed)
web = mix(np.broadcast_to(c(FIN), (N, N, 3)), c(FIN_EDGE), smooth(.25, .95, q)) * (1 - .22 * vein + .10 * fine)[..., None]
web = mix(web, c(SPAR), .85 * ribbed)
fin = u >= SKIN
col[fin], metres[fin], rough[fin], ao[fin] = web[fin], (.030 * ribbed + .004 * vein + .003 * fine)[fin], (.52 - .12 * ribbed)[fin], (.8 + .2 * ribbed)[fin]

metres = gaussian_filter(metres, .7, mode='wrap')
du, dv = (np.roll(metres, -1, 1) - np.roll(metres, 1, 1)) / (2 * ROUND_M / SKIN / N), (np.roll(metres, -1, 0) - np.roll(metres, 1, 0)) / (2 * HIDE_M / N)
edge = np.abs(u - SKIN) < 2 / N
du[edge] = 0
n = np.stack([-du, dv, np.ones_like(du)], 2)                  # glTF's green points up the picture
n /= np.linalg.norm(n, axis=2, keepdims=True)
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, .0031308) ** (1 / 2.4) - .055)  # noqa: E731
byte = lambda a: np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)  # noqa: E731
pics = {'albedo': webp(byte(enc(np.clip(col, 0, 1))), 86), 'normal': webp(byte(n * .5 + .5), 90), 'orm': webp(byte(np.stack([ao, np.clip(rough, .15, 1), np.zeros_like(ao)], 2)), 80)}

# One triangle that nobody draws, to carry the material.
w = Writer()
at = {'POSITION': w.add(np.zeros((3, 3), np.float32), target=34962, minmax=True), 'NORMAL': w.add(np.tile(np.float32([0, 1, 0]), (3, 1)), target=34962), 'TEXCOORD_0': w.add(np.zeros((3, 2), np.float32), target=34962)}
doc = {'asset': {'version': '2.0', 'generator': 'crafty sculpt'}, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'], 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': 'hide', 'mesh': 0}],
       'meshes': [{'name': 'hide', 'primitives': [{'attributes': at, 'material': 0}]}], 'images': [], 'textures': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
       'materials': [{'name': 'hide', 'normalTexture': {'index': 1}, 'occlusionTexture': {'index': 2}, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 2}}}]}
for i, (name, b) in enumerate(pics.items()):
    while len(w.bin) % 4:
        w.bin.append(0)
    w.views.append({'buffer': 0, 'byteOffset': len(w.bin), 'byteLength': len(b)})
    w.bin += b
    doc['images'].append({'name': name, 'bufferView': len(w.views) - 1, 'mimeType': 'image/webp'})
    doc['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}})
while len(w.bin) % 4:
    w.bin.append(0)
doc.update(buffers=[{'byteLength': len(w.bin)}], bufferViews=w.views, accessors=w.accessors)
js = json.dumps(doc, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
with open(sys.argv[1], 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(w.bin)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(w.bin), b'BIN\0') + bytes(w.bin))
if len(sys.argv) > 2:
    from PIL import Image
    Image.fromarray(np.hstack([byte(enc(np.clip(col, 0, 1))), byte(n * .5 + .5)])).save(sys.argv[2])
print(f'hide: {" / ".join(str(len(b) // 1024) for b in pics.values())} KB')
