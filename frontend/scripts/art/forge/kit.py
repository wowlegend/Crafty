"""The forge: hard shapes and stuffs in, one small textured GLB out. Lays the surfaces flat in one picture, bakes the stuffs
into it (colour, normal, occlusion/roughness/metal, light), and writes plain glTF materials that any renderer reads.

    a = Arm('militia-sword')
    a.add(blade(rows), steel())                 # painted from the picture
    a.add(core, ember, kind='glow')             # unlit, a colour to a vertex
    build(a, 'arm-militia-sword.glb')

A part's `node` is a thing the game moves by itself (a floating shard, a lid), with the pivot it turns about."""
import io
import json
import os
import struct
import time

import bpy
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

from stuff import Nodes, srgb


class Arm:
    def __init__(self, name, sizes=((1024, 512),), density=1500, extras=None, wear=(0.003, 0.009, 0.03), hide=0.02, fold=62):
        """sizes: the pictures it may use, the first that holds everything at `density` pixels a metre, else the last.
        wear: how far in metres a corner's wear, a nook's dirt and the open air reach. hide: a face with something this close, metres, whichever way it looks, is never seen,
        so it is cut. fold: how sharply, in degrees, a surface may turn and still lie in one piece of the picture."""
        self.name, self.sizes, self.density, self.extras, self.wear, self.parts, self.pivots = name, sizes, density, extras or {}, wear, [], {}
        self.hide, self.fold = hide, fold

    def add(self, mesh, stuff, kind='paint', sharp=34, bevel=0.0, grain=1.0, node='', pivot=None):
        """kind: paint, ice (see-through), glow or veil (light, solid or added over what is behind it: stuff is then a colour, or
        fn(points) -> linear colours).
        sharp: corners over this many degrees stay hard. bevel: metres cut off every hard corner. grain: share of the
        picture's sharpness this part gets."""
        self.parts.append(dict(mesh=mesh, stuff=stuff, kind=kind, sharp=sharp, bevel=bevel, grain=grain, node=node))
        if pivot is not None:
            self.pivots[node] = np.asarray(pivot, float)
        return self


def _object(name, mesh, sharp, bevel):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in mesh.v], [], mesh.f)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    zone = bm.faces.layers.float.new('zone')
    for f, z in zip(bm.faces, mesh.zone):
        f[zone] = z
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.calc_volume(signed=True) < 0:  # now and then it settles on inside out
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    if bevel:
        lim = np.radians(sharp)
        es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim]
        bmesh.ops.bevel(bm, geom=es, offset=bevel, offset_type='OFFSET', segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=np.radians(sharp))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _prune(obs, reach):
    """Cut the faces nobody can see: buried in, or lying against, another part. obs share a node, so nothing opens them."""
    import bmesh
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    vs, fs = [], []
    for o in obs:
        k = len(vs)
        vs += [v.co.copy() for v in o.data.vertices]
        fs += [[k + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(vs, fs, epsilon=0.0)
    g = np.random.default_rng(1)
    dirs = g.normal(size=(40, 3))
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    cut = 0
    for o in obs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        doomed = []
        for f in bm.faces:
            n, c = f.normal, f.calc_center_median()
            seen = False
            for p in [c] + [c.lerp(v.co, 0.88) for v in f.verts]:
                p = p + n * 2e-4
                for d in dirs:
                    d = Vector(d) if d @ np.array(n) > 0 else Vector(-d)
                    if d.dot(n) > 0.05 and tree.ray_cast(p, d, reach)[0] is None:
                        seen = True
                        break
                if seen:
                    break
            if not seen:
                doomed.append(f)
        cut += len(doomed)
        bmesh.ops.delete(bm, geom=doomed, context='FACES')
        bm.to_mesh(o.data)
        bm.free()
    return cut


def _pick(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def _islands(me):
    """Faces that lie together in the picture, as lists of loop indices with their size in metres to a UV unit."""
    n = len(me.polygons)
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers.active.uv.foreach_get('vector', uv)
    uv = uv.reshape(-1, 2)
    up = list(range(n))

    def find(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    seen = {}
    for p in me.polygons:
        ls = list(p.loop_indices)
        for a, b in zip(ls, ls[1:] + ls[:1]):
            ka = (me.loops[a].vertex_index, *np.round(uv[a], 5))
            kb = (me.loops[b].vertex_index, *np.round(uv[b], 5))
            k = (ka, kb) if ka < kb else (kb, ka)
            if k in seen:
                up[find(p.index)] = find(seen[k])
            else:
                seen[k] = p.index
    groups = {}
    for p in me.polygons:
        groups.setdefault(find(p.index), []).append(p)
    out = []
    for ps in groups.values():
        a3 = sum(p.area for p in ps)
        a2 = 0.0
        for p in ps:
            q = uv[list(p.loop_indices)]
            r = np.roll(q, -1, 0)
            a2 += abs((q[:, 0] * r[:, 1] - r[:, 0] * q[:, 1]).sum()) / 2
        out.append((np.concatenate([list(p.loop_indices) for p in ps]), np.sqrt(a3 / max(a2, 1e-12)), a3))
    return uv, out


def _upright(q):
    """Turn points so their box is smallest and its long side runs along u."""
    best = None
    for a in np.radians(np.arange(0, 90, 1.5)):
        R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        r = q @ R.T
        s = np.ptp(r, axis=0)
        if best is None or s[0] * s[1] < best[0] - 1e-12:
            best = (s[0] * s[1], r)
    r = best[1]
    if np.ptp(r[:, 0]) < np.ptp(r[:, 1]):
        r = np.stack([-r[:, 1], r[:, 0]], 1)
    return r - r.min(0)


def _skyline(boxes, W, H):
    """Bottom-left places for (w, h) boxes, tallest first, or None."""
    sky = [(0, 0, W)]
    places = [None] * len(boxes)
    for i in sorted(range(len(boxes)), key=lambda k: (-boxes[k][1], -boxes[k][0])):
        w, h = boxes[i]
        best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > W:
                break
            y, j, left = 0, k, w
            while left > 0:
                y = max(y, sky[j][1])
                left -= sky[j][2]
                j += 1
            if y + h <= H and (best is None or (y, x) < best[:2]):
                best = (y, x, k)
        if best is None:
            return None
        y, x, k = best
        new, end = [], x + w
        for (sx, sy, sw) in sky:
            if sx + sw <= x or sx >= end:
                new.append((sx, sy, sw))
                continue
            if sx < x:
                new.append((sx, sy, x - sx))
            if sx + sw > end:
                new.append((end, sy, sx + sw - end))
        new.append((x, y + h, w))
        new.sort()
        sky = [new[0]]
        for s in new[1:]:
            if s[1] == sky[-1][1]:
                sky[-1] = (sky[-1][0], s[1], sky[-1][2] + s[2])
            else:
                sky.append(s)
        places[i] = (x, y)
    return places


GUTTER = 3


def _lay_flat(obs, sizes, density, fold):
    """Unwrap every object and pack them all into one picture. Returns its size and the pixels a metre got."""
    tiles = []
    for ob in obs:
        _pick([ob])
        me = ob.data
        if not me.uv_layers:
            me.uv_layers.new(name='uv')
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=np.radians(fold), margin_method='SCALED', island_margin=0.0, area_weight=0.6)
        bpy.ops.object.mode_set(mode='OBJECT')
        uv, isl = _islands(me)
        g = np.empty(len(me.polygons), np.float32)
        me.attributes['grain'].data.foreach_get('value', g)
        of = np.empty(len(me.loops), int)
        for p in me.polygons:
            of[list(p.loop_indices)] = p.index
        for loops, k, _a in isl:
            tiles.append((ob, loops, _upright(uv[loops] * k) * g[of[loops[0]]]))

    def fit(W, H, d):
        return _skyline([tuple(np.ceil(np.ptp(q, axis=0) * d).astype(int) + 1 + GUTTER * 2) for _, _, q in tiles], W, H)
    for W, H in sizes:
        at, d = fit(W, H, density), density
        if at or (W, H) == tuple(sizes[-1]):
            break
    if at is None:
        lo, hi = density * 0.2, density
        for _ in range(12):
            mid = (lo + hi) / 2
            got = fit(W, H, mid)
            lo, hi, at, d = (mid, hi, got, mid) if got else (lo, mid, at, d)
    for (ob, loops, q), (x, y) in zip(tiles, at):
        px = (q * d + np.array([x + GUTTER + 0.5, y + GUTTER + 0.5])) / np.array([W, H])
        lay = ob.data.uv_layers.active.uv
        for i, p in zip(loops, px):
            lay[int(i)].vector = p
    return W, H, d


OVER = 2


def _air(obs, W, H, wear):
    """Where each point of the picture is worn, dirty and open to the sky, as an image the stuffs read."""
    img = bpy.data.images.new('air', W, H, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('air')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    emit, end, vec = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeCombineXYZ')
    for i, (inside, local) in enumerate(((True, True), (False, False), (False, False))):
        n = t.nodes.new('ShaderNodeAmbientOcclusion')
        n.samples, n.inside, n.only_local, n.inputs['Distance'].default_value = 24, inside, local, wear[i]
        k = t.nodes.new('ShaderNodeMath')
        k.operation, k.inputs[0].default_value = 'SUBTRACT', 1.0
        t.links.new(n.outputs['AO'], k.inputs[1])
        t.links.new(k.outputs[0] if i < 2 else n.outputs['AO'], vec.inputs[i])
    t.links.new(vec.outputs[0], emit.inputs['Color'])
    t.links.new(emit.outputs[0], end.inputs['Surface'])
    tex = t.nodes.new('ShaderNodeTexImage')
    tex.image = img
    t.nodes.active = tex
    own = [[s.material for s in o.material_slots] for o in obs]
    for o in obs:
        for s in o.material_slots:
            s.material = m
    _pick(obs)
    bpy.context.scene.cycles.samples = 1
    bpy.ops.object.bake(type='EMIT')
    for o, ms in zip(obs, own):
        for s, k in zip(o.material_slots, ms):
            s.material = k
    return img


def _bake(obs, mats, W, H, samples, wear):
    """Every map of the picture as rows of floats. It is baked OVER times larger and averaged down: the baker itself leaves the
    border between two stuffs in steps."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.use_denoising, sc.cycles.use_adaptive_sampling = 'CPU', False, False
    sc.render.bake.margin, sc.render.bake.use_clear = 3, True
    air = _air(obs, W, H, wear)
    sc.cycles.samples = samples
    W, H = W * OVER, H * OVER
    sc.render.bake.margin = 3 * OVER
    img = bpy.data.images.new('atlas', W, H, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    for m in mats:
        g, o = m['desk'], m['out']
        m['emit'], m['end'] = g.node('ShaderNodeEmission'), g.node('ShaderNodeOutputMaterial')
        bump = g.node('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 1.0
        bump.inputs['Distance'].default_value = 1.0
        g.plug(bump.inputs['Height'], o['height'])
        m['bsdf'] = g.node('ShaderNodeBsdfDiffuse')
        g.t.links.new(bump.outputs[0], m['bsdf'].inputs['Normal'])
        g.air()
        g.wear_image.image = air
        n = g.node('ShaderNodeTexImage')
        n.image = img
        g.t.nodes.active = n

    def run(kind):
        _pick(obs)
        bpy.ops.object.bake(type=kind)
        a = np.empty(W * H * 4, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(H, W, 4)[::-1].reshape(H // OVER, OVER, W // OVER, OVER, 4).mean((1, 3))  # the file's first row is the top
        return a / np.maximum(a[..., 3:], 1e-3)

    def show(pick):
        for m in mats:
            g, o = m['desk'], m['out']
            g.plug(m['emit'].inputs['Color'], pick(g, o))
            g.t.links.new(m['emit'].outputs[0], m['end'].inputs['Surface'])
    out = {}
    show(lambda g, o: o['colour'])
    out['colour'] = run('EMIT')
    show(lambda g, o: g.vec(g.air(), o['rough'], o['metal']))
    out['orm'] = run('EMIT')
    if any('glow' in m['out'] for m in mats):
        show(lambda g, o: o.get('glow', (0, 0, 0)))
        out['glow'] = run('EMIT')
    if any('clear' in m['out'] for m in mats):
        show(lambda g, o: g.vec(o.get('clear', 1.0), 0.0, 0.0))
        out['clear'] = run('EMIT')
    for m in mats:
        m['desk'].t.links.new(m['bsdf'].outputs[0], m['end'].inputs['Surface'])
    out['normal'] = run('NORMAL')
    return out


def _spread(a, solid):
    """Fill the empty parts of a picture from the nearest painted pixel, so mips and compression see no edges."""
    i = distance_transform_edt(~solid, return_distances=False, return_indices=True)
    return a[tuple(i)]


def _to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def _covered(obs, W, H):
    """The pixels some face lies on."""
    from PIL import ImageDraw
    im = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(im)
    for ob in obs:
        uv = np.empty(len(ob.data.loops) * 2, np.float32)
        ob.data.uv_layers.active.uv.foreach_get('vector', uv)
        uv = uv.reshape(-1, 2) * [W, H]
        for p in ob.data.polygons:
            d.polygon([(x, H - y) for x, y in uv[list(p.loop_indices)]], fill=255, outline=255)
    return np.asarray(im) > 0


QUALITY = {'colour': 60, 'normal': 62, 'orm': 55, 'glow': 60}


def _picture(a, kind, half=False, slow=True):
    im = Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8))
    if half:
        im = im.resize((im.width // 2, im.height // 2), Image.BOX)
    f = io.BytesIO()
    im.save(f, 'AVIF', quality=QUALITY[kind], subsampling='4:4:4' if kind in ('normal', 'orm') else '4:2:0', speed=4 if slow else 8)
    return f.getvalue(), im


COMP = {'float32': 5126, 'uint16': 5123, 'int16': 5122, 'uint8': 5121, 'int8': 5120}


class Glb:
    def __init__(self):
        self.bin, self.views, self.acc = bytearray(), [], []

    def view(self, raw, **kw):
        self.bin += b'\0' * (-len(self.bin) % 4)
        self.views.append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(raw), **kw})
        self.bin += raw
        return len(self.views) - 1

    def add(self, a, norm=False, target=34962, box=False):
        a = np.ascontiguousarray(a)
        cols = 1 if a.ndim == 1 else a.shape[1]
        raw, kw = a, {'target': target}
        if cols == 3 and a.dtype.itemsize == 1:
            raw, kw['byteStride'] = np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1), 4
        acc = {'bufferView': self.view(raw.tobytes(), **kw), 'componentType': COMP[str(a.dtype)], 'count': len(a), 'type': ['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'][cols]}
        if norm:
            acc['normalized'] = True
        if box:
            acc['min'], acc['max'] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        self.acc.append(acc)
        return len(self.acc) - 1

    def write(self, path, doc):
        self.bin += b'\0' * (-len(self.bin) % 4)
        doc.update(buffers=[{'byteLength': len(self.bin)}], bufferViews=self.views, accessors=self.acc)
        js = json.dumps(doc, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(self.bin)))
            f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(self.bin), b'BIN\0') + bytes(self.bin))


def _corners(ob, glow=None, pivot=0.0):
    """An object's triangles with one vertex for each corner that differs. Glow parts carry a colour, the rest a UV."""
    me = ob.data
    me.calc_loop_triangles()
    nl = len(me.loops)
    vi, co = np.empty(nl, np.int32), np.empty(len(me.vertices) * 3, np.float32)
    me.loops.foreach_get('vertex_index', vi)
    me.vertices.foreach_get('co', co)
    n = np.empty(nl * 3, np.float32)
    me.corner_normals.foreach_get('vector', n)
    p, n = np.round((co.reshape(-1, 3)[vi] - pivot) * 32768) / 32768, n.reshape(-1, 3)  # 0.03 mm: short floats that the host's brotli packs well
    cols = [p, np.round(n * 127)]
    if glow is None:
        me.calc_tangents()
        t, s, uv = np.empty(nl * 3, np.float32), np.empty(nl, np.float32), np.empty(nl * 2, np.float32)
        me.loops.foreach_get('tangent', t)
        me.loops.foreach_get('bitangent_sign', s)
        me.uv_layers.active.uv.foreach_get('vector', uv)
        uv = uv.reshape(-1, 2) * [1, -1] + [0, 1]
        cols += [np.round(t.reshape(-1, 3) * 127), s[:, None], np.round(np.clip(uv, 0, 1) * 65535)]
    else:
        cols.append(np.round(glow[vi] * 1000))
    key = np.hstack(cols)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    back = back.reshape(-1)
    tri = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('loops', tri)
    # Vertices in the order the triangles meet them: kinder to the GPU's cache, and the same file every time.
    idx = back[tri]
    _, seen = np.unique(idx, return_index=True)
    order = idx[np.sort(seen)]
    to = np.empty(len(first), int)
    to[order] = np.arange(len(order))
    k = first[order]
    out = dict(p=p[k].astype(np.float32), n=np.round(n[k] * 127).astype(np.int8), t=to[idx].astype(np.uint16))
    if glow is None:
        out['tan'] = np.hstack([np.round(t.reshape(-1, 3)[k] * 127), s[k][:, None] * 127]).astype(np.int8)
        out['uv'] = np.round(np.clip(uv[k], 0, 1) * 65535).astype(np.uint16)
    else:
        out['c'] = np.round(np.clip(glow[vi][k], 0, 1) * 65535).astype(np.uint16)
    return out


def build(arm, out, samples=1, scale=1.0, save=None):
    """scale: a share of the picture's size, for a quick look. save: a folder for the pictures as PNG."""
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    groups = {}
    for i, p in enumerate(arm.parts):
        ob = _object(f'part{i}', p['mesh'], p['sharp'], p['bevel'])
        g = ob.data.attributes.new('grain', 'FLOAT', 'FACE')
        g.data.foreach_set('value', np.full(len(ob.data.polygons), p['grain'], np.float32))
        groups.setdefault((p['node'], p['kind']), []).append((ob, p))
    solid_ = {}
    for (node, kind), obs in groups.items():
        if kind == 'paint':
            solid_.setdefault(node, []).extend(ob for ob, _ in obs)
    cut = sum(_prune(obs, arm.hide) for obs in solid_.values())
    for key in list(groups):
        groups[key] = [(ob, p) for ob, p in groups[key] if len(ob.data.polygons)]
    mats, desks, flat, glows = [], {}, [], []
    for (node, kind), obs in groups.items():
        if kind in ('glow', 'veil'):
            cols = [p['stuff'](np.array([v.co for v in ob.data.vertices])) if callable(p['stuff']) else np.tile(srgb(p['stuff']), (len(ob.data.vertices), 1)) for ob, p in obs]
            for (ob, _p), c in zip(obs, cols):
                glows.append((node, kind, ob, np.asarray(c, np.float32)))
            continue
        for ob, p in obs:
            key = id(p['stuff'])
            if key not in desks:
                g = Nodes(f'stuff{len(desks)}')
                desks[key] = dict(desk=g, out=p['stuff'](g))
                mats.append(desks[key])
            ob.data.materials.append(desks[key]['desk'].mat)
        objs = [ob for ob, _ in obs]
        _pick(objs)
        if len(objs) > 1:
            bpy.ops.object.join()
        flat.append((node, kind, bpy.context.view_layer.objects.active))
    obs = [o for _, _, o in flat]
    for _n, _k, o, _c in glows:
        o.hide_render = True  # a light inside the ice shades nothing
    sizes = [(int(w * scale), int(h * scale)) for w, h in arm.sizes]
    W, H, d = _lay_flat(obs, sizes, arm.density * scale, arm.fold)
    t1 = time.time()
    maps = _bake(obs, mats, W, H, samples, arm.wear)
    solid = _covered(obs, W, H)
    t2 = time.time()

    glb, doc = Glb(), {'asset': {'version': '2.0', 'generator': 'crafty forge'}, 'scene': 0}
    used = {'KHR_mesh_quantization', 'EXT_texture_avif'}
    images, textures, sizes_kb = [], [], {}

    def texture(a, kind, half=False):
        raw, im = _picture(_spread(a, solid), kind, half, scale == 1.0)
        if save:
            im.save(os.path.join(save, f'{arm.name}-{kind}.png'))
        sizes_kb[kind] = len(raw) / 1024
        images.append({'bufferView': glb.view(raw), 'mimeType': 'image/avif'})
        textures.append({'sampler': 0, 'extensions': {'EXT_texture_avif': {'source': len(images) - 1}}})
        return {'index': len(textures) - 1}
    base = _to_srgb(maps['colour'][..., :3])
    if 'clear' in maps:
        base = np.dstack([base, np.clip(maps['clear'][..., 0], 0, 1)])
    nrm = maps['normal'][..., :3]
    paint = {'name': 'paint', 'pbrMetallicRoughness': {'baseColorTexture': texture(base, 'colour')}, 'normalTexture': texture(nrm, 'normal')}
    paint['pbrMetallicRoughness']['metallicRoughnessTexture'] = paint['occlusionTexture'] = texture(maps['orm'][..., :3], 'orm', half=True)
    if 'glow' in maps:
        light = maps['glow'][..., :3]
        top = max(1.0, float(light.max()))
        paint['emissiveTexture'], paint['emissiveFactor'] = texture(_to_srgb(light / top), 'glow', half=True), [1, 1, 1]
    materials, which = [], {}

    def material(kind):
        if kind not in which:
            if kind in ('glow', 'veil'):
                used.add('KHR_materials_unlit')
                m = {'name': kind, 'extensions': {'KHR_materials_unlit': {}}}
            else:
                m = {**json.loads(json.dumps(paint)), 'name': kind}
                if kind == 'ice':
                    m['alphaMode'] = 'BLEND'
            which[kind] = len(materials)
            materials.append(m)
        return which[kind]
    nodes, meshes, tris, verts, kids = [], [], 0, 0, {}

    def put(node, kind, m):
        nonlocal tris, verts
        at = {'POSITION': glb.add(m['p'], box=True), 'NORMAL': glb.add(m['n'], True)}
        if 'c' in m:
            at['COLOR_0'] = glb.add(np.hstack([m['c'], np.full((len(m['c']), 1), 65535, np.uint16)]), True)
        else:
            at['TANGENT'], at['TEXCOORD_0'] = glb.add(m['tan'], True), glb.add(m['uv'], True)
        name = '-'.join(x for x in (arm.name, node, '' if kind == 'paint' else kind) if x)
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': glb.add(m['t'], target=34963), 'material': material(kind)}]})
        n = {'name': name, 'mesh': len(meshes) - 1}
        if node:
            n['translation'] = [round(float(x), 5) for x in arm.pivots.get(node, np.zeros(3))]
        kids.setdefault(node, []).append(len(nodes))
        nodes.append(n)
        tris, verts = tris + len(m['t']) // 3, verts + len(m['p'])
    for node, kind, ob in flat:
        put(node, kind, _corners(ob, pivot=arm.pivots.get(node, np.zeros(3)).astype(np.float32)))
    by = {}
    for node, kind, ob, c in glows:
        m = _corners(ob, c, arm.pivots.get(node, np.zeros(3)).astype(np.float32))
        a = by.setdefault((node, kind), dict(p=[], n=[], c=[], t=[], k=0))
        a['t'].append(m['t'].astype(int) + a['k'])
        a['k'] += len(m['p'])
        for q in 'pnc':
            a[q].append(m[q])
    for (node, kind), a in by.items():
        put(node, kind, dict(p=np.concatenate(a['p']), n=np.concatenate(a['n']), c=np.concatenate(a['c']), t=np.concatenate(a['t']).astype(np.uint16)))
    doc.update(scenes=[{'name': arm.name, 'nodes': list(range(len(nodes))), 'extras': arm.extras}], nodes=nodes, meshes=meshes, materials=materials, images=images,
               textures=textures, samplers=[{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], extensionsUsed=sorted(used), extensionsRequired=['EXT_texture_avif', 'KHR_mesh_quantization'])
    glb.write(out, doc)
    pics = ' '.join(f'{k} {v:.0f}' for k, v in sizes_kb.items())
    print(f'{arm.name}: {tris} triangles ({cut} hidden faces cut), {verts} vertices, {W}x{H} at {d:.0f} px/m, {os.path.getsize(out) / 1024:.0f} KB ({pics}); '
          f'shape {t1 - t0:.0f}s bake {t2 - t1:.0f}s write {time.time() - t2:.0f}s', flush=True)
