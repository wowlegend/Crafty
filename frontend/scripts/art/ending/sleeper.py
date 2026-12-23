"""The giant as it is in the game (src/missions/giant/model, plan.ts), read into Blender and laid down to sleep: its own meshes
and pictures, made smooth, with real rock and shell over them and gold in its mended cracks. bay.py stands it in its bay.

Its own frame is the game's: metres, y up, +z out of its face. `bl` turns that to Blender's (z up, the face toward -y)."""
import gzip, json, math, os, struct
import numpy as np
import bpy
from mathutils import Matrix
from lib import N, attr, bump, lk, link, math_, mix, nodes, noise, principled, put, ramp
from mend import gold_on, vor_edge
import scan

MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/missions/giant/model')
D = math.pi / 180
WIDE, LONG = 1.1, .96
# How it lies: the rim over the water, the feet under it, and each claw's wrist and the way it points (its left side; the right is mirrored).
LIFT = 4.9
LEGS = [(a * D * s, s) for a in (66, 96, 126) for s in (1, -1)]
ARMS = [(34 * D * s, s) for s in (1, -1)]
bl = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def wander(a, r):
    k = min(1, max(0, (r - 6) / 8))
    return 1 + k * (.030 * math.sin(3 * a + .7) + .022 * math.sin(5 * a + 2.1) + .012 * math.sin(9 * a + 4))


def shell_point(r, y, a):
    w = r * wander(a, r)
    return np.array([math.sin(a) * w * WIDE, y, math.cos(a) * w * LONG])


def frame(p, along, out):
    y = unit(along)
    z = unit(out - y * (out @ y))
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = np.stack([np.cross(y, z), y, z], 1), p
    return m


def joint(a, b, l1, l2, pole):
    u = b - a
    far = np.linalg.norm(u)
    u = u / far
    l = min(max(far, abs(l1 - l2) + .3), (l1 + l2) * .998)
    b = a + u * l
    c = (l1 * l1 + l * l - l2 * l2) / (2 * l)
    h = math.sqrt(max(0, l1 * l1 - c * c))
    return a + u * c + unit(pole - u * (pole @ u)) * h, b


def rot(x=0, y=0, z=0):
    """three's Euler 'YXZ'"""
    return np.array(Matrix.Rotation(y, 4, 'Y') @ Matrix.Rotation(x, 4, 'X') @ Matrix.Rotation(z, 4, 'Z'))


def at(p, m=None):
    m = np.eye(4) if m is None else m.copy()
    m[:3, 3] = p
    return m


def pose(wrist=(24.5, -1.7, 31.), point=(-.72, -.03, .55)):
    """Every bone's frame, asleep: the legs drawn in, the claws laid before its face, the lids shut."""
    out = {'body': np.eye(4)}
    for i, (a, s) in enumerate(LEGS):
        o = np.array([math.sin(a), 0, math.cos(a)])
        hip, foot = shell_point(22.5, -2.6, a), shell_point(35.5, -15.5, a)
        knee, foot = joint(hip, foot, 13, 19, o * .7 + [0, 1.3, 0])
        out[f'leg{i}_upper'], out[f'leg{i}_lower'] = frame(hip, knee - hip, o + [0, .9, 0]), frame(knee, foot - knee, o + [0, .9, 0])
    for i, (a, s) in enumerate(ARMS):
        m = np.array([s, 1, 1])
        sh = shell_point(24.5, -.4, a)
        elbow, w = joint(sh, np.array(wrist) * m, 11, 13, np.array([s * .75, .8, -.1]))
        out[f'arm{i}_upper'], out[f'arm{i}_fore'] = frame(sh, elbow - sh, np.array([s * .3, 1, .2])), frame(elbow, w - elbow, np.array([s * .3, 1, .2]))
        c = out[f'arm{i}_claw'] = frame(w, np.array(point) * m, np.array([s * .15, 1, .35]))
        out[f'arm{i}_thumb'] = c @ at([0, 5.4, -2.2]) @ rot(-.28)
    for i, s in enumerate((1, -1)):
        e, face = shell_point(26.2, -1.2, 13 * D * s), 13 * D * s * .55
        big = np.diag([1.22, 1.22, 1.22, 1])
        out[f'lid{i}_up'] = at(e) @ rot(.42, face) @ big
        out[f'lid{i}_low'] = at(e) @ rot(.42, face) @ rot(0, 0, math.pi) @ big
        out[f'jaw{i}'] = np.eye(4)
        out[f'whip{i}'] = at([s * 2.6, -.95, shell_point(27.4, -.9, .05)[2]]) @ rot(.95, s * .75, -.5 * s)
    return out


def read():
    raw = gzip.open(os.path.join(MODEL, 'giant.glb.gz')).read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, data = json.loads(raw[20:20 + n]), raw[28 + n:]
    kind = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32}

    def get(i):
        a = j['accessors'][i]
        v, k, t = j['bufferViews'][a['bufferView']], {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']], kind[a['componentType']]
        step = v.get('byteStride', k * np.dtype(t).itemsize)
        x = np.ndarray((a['count'], k), t, data, v['byteOffset'], (step, np.dtype(t).itemsize))
        return x / np.iinfo(t).max if a.get('normalized') else x.copy()
    for node in j['nodes']:
        e, p = node['extras'], j['meshes'][node['mesh']]['primitives'][0]
        g = p['attributes']
        v = get(g['POSITION']) * node['scale'][0] + node['translation']
        rows = get(e['at']).reshape(-1, 12) * np.array([64] * 3 + [math.pi] * 3 + [8] * 3 + [2] * 3) if 'at' in e else None
        yield dict(name=node['name'], draw=e['mesh'], bone=e['bone'], v=v, uv=get(g['TEXCOORD_0']) * e['uv'], c=get(g['COLOR_0'])[:, :3] * 2, t=get(p['indices']).reshape(-1, 3), rows=rows)


def solid(name, v, uv, c, t, mat, levels=0, weld=True):
    """A mesh whose corners keep their own picture coordinates, so its skin is whole and can be made smooth."""
    w, back = np.unique(np.round(v, 4), axis=0, return_inverse=True) if weld else (v, np.arange(len(v)))
    f = back.reshape(-1)[t]
    ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    f, t = f[ok], t[ok]
    me = bpy.data.meshes.new(name)
    me.from_pydata(w.tolist(), [], f.tolist())
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    u = me.uv_layers.new(name='UVMap')
    q = uv[t.ravel()].copy()
    q[:, 1] = 1 - q[:, 1]
    if len(me.loops) != len(q):
        raise RuntimeError(name)
    u.data.foreach_set('uv', q.astype(np.float32).ravel())
    a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    a.data.foreach_set('color', np.column_stack([c[t.ravel()], np.ones(t.size)]).astype(np.float32).ravel())
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    if levels:
        s = ob.modifiers.new('smooth', 'SUBSURF')
        s.levels = s.render_levels = levels
        s.uv_smooth = 'PRESERVE_BOUNDARIES'
        whole = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))  # Cycles would cut it far finer itself
        ob.modifiers.clear()
        ob.data = whole
    return ob


def picture(nt, name, colour=True):
    i = bpy.data.images.load(os.path.join(MODEL, name + '.webp'), check_existing=True)
    i.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return N(nt, 'ShaderNodeTexImage', image=i)


def skin(name, seam):
    """Shell ('chitin') or ground ('land'): the game's picture, then a photographed surface, then the gold."""
    m, nt, o = nodes('giant_' + name)
    shell = name == 'chitin'
    c = mix(nt, picture(nt, name + '.color').outputs[0], attr(nt, 'Color'), 1., 'MULTIPLY')
    orm = N(nt, 'ShaderNodeSeparateColor')
    lk(nt, picture(nt, name + '.orm', False).outputs[0], orm.inputs[0])
    up = N(nt, 'ShaderNodeSeparateXYZ')
    lk(nt, N(nt, 'ShaderNodeNewGeometry').outputs['Normal'], up.inputs[0])
    world = N(nt, 'ShaderNodeNewGeometry').outputs['Position']
    h = N(nt, 'ShaderNodeHueSaturation')
    lk(nt, c, h.inputs['Color'])
    h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = (1.16, 1.02) if shell else (1.05, 1.0)
    c = mix(nt, h.outputs[0], mix(nt, h.outputs[0], ramp(nt, orm.outputs[0], (.35, .34), (.95, 1.08)), 1., 'MULTIPLY'), .9)
    c = mix(nt, c, (1., .86, .76) if shell else (1., .92, .78), 1., 'MULTIPLY')
    if shell:  # sun-bleached on top, wet and dark at the water, a little moss where it lies still
        c = mix(nt, c, (1., .60, .40), math_(nt, 'MULTIPLY', ramp(nt, math_(nt, 'ADD', up.outputs[2], math_(nt, 'MULTIPLY', noise(nt, .5, 6, .65, vec=world), .5)), (.95, 0), (1.35, 1)), .10))
        moss = ramp(nt, math_(nt, 'ADD', up.outputs[2], math_(nt, 'MULTIPLY', noise(nt, .42, 9, .7, vec=world), 1.1)), (1.36, 0), (1.46, 1))
        c = mix(nt, c, mix(nt, (.035, .085, .010), (.13, .24, .022), noise(nt, 2.6, 6, .7, vec=world)), moss)
    wet = N(nt, 'ShaderNodeSeparateXYZ')
    lk(nt, world, wet.inputs[0])
    low = ramp(nt, math_(nt, 'MULTIPLY_ADD', wet.outputs[2], .3, math_(nt, 'MULTIPLY', noise(nt, .8, 5, .6, vec=world), .4)), (.24, 1), (.62, 0))
    c = mix(nt, c, mix(nt, c, (.42, .44, .42), 1., 'MULTIPLY'), low)
    nm = N(nt, 'ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 1.
    lk(nt, picture(nt, name + '.normal', False).outputs[0], nm.inputs['Color'])
    p = principled(nt, o, c, math_(nt, 'MULTIPLY_ADD', low, -.45, math_(nt, 'MULTIPLY', orm.outputs[1], .92 if shell else 1.)), nm.outputs[0])
    p.inputs['Specular IOR Level'].default_value = .5 if shell else .3
    if shell:
        scan.over(m, 'rock-rough', 4.2, .55, .05, tint=.1, contrast=.8)
    else:
        steep = lambda nt: ramp(nt, math_(nt, 'ABSOLUTE', up.outputs[2]), (.45, 1), (.75, .15))
        scan.over(m, 'rock-cliff', 8.5, .85, .22, mask=steep, tint=.15, contrast=.95)

    def mask(nt):
        ob = N(nt, 'ShaderNodeTexCoord').outputs['Object']
        if shell:
            d, _ = vor_edge(nt, .20, ob, .9)
            a = math_(nt, 'MULTIPLY', ramp(nt, d, (.010, 1), (.019, 0)), ramp(nt, noise(nt, .13, 3, .5, vec=ob), (.50, 0), (.57, 1)))
            d2, _ = vor_edge(nt, .52, ob, .5)
            b = math_(nt, 'MULTIPLY', ramp(nt, d2, (.012, 1), (.026, 0)), ramp(nt, noise(nt, .24, 3, .5, vec=ob), (.61, 0), (.66, 1)))
            j = math_(nt, 'MULTIPLY', ramp(nt, orm.outputs[0], (.34, 1), (.50, 0)), ramp(nt, noise(nt, .16, 3, .5, vec=ob), (.50, 0), (.58, 1)))
            return math_(nt, 'MULTIPLY', math_(nt, 'MAXIMUM', math_(nt, 'MAXIMUM', a, b), j), math_(nt, 'SUBTRACT', 1., low))
        q = N(nt, 'ShaderNodeMapping')
        q.inputs['Scale'].default_value = (1, 1, .62)
        lk(nt, ob, q.inputs[0])
        d, _ = vor_edge(nt, .19, q.outputs[0], 1.)
        a = math_(nt, 'MULTIPLY', ramp(nt, d, (.011, 1), (.021, 0)), ramp(nt, noise(nt, .11, 3, .5, vec=ob), (.44, 0), (.53, 1)))
        d2, _ = vor_edge(nt, .5, q.outputs[0], .6)
        b = math_(nt, 'MULTIPLY', ramp(nt, d2, (.014, 1), (.028, 0)), ramp(nt, noise(nt, .2, 3, .5, vec=ob), (.62, 0), (.67, 1)))
        return math_(nt, 'MULTIPLY', math_(nt, 'MAXIMUM', a, b), ramp(nt, math_(nt, 'ABSOLUTE', up.outputs[2]), (.50, 1), (.72, 0)))
    gold_on(m, mask, seam)
    return m


def leaf_skin():
    m, nt, o = nodes('giant_leaf')
    t = picture(nt, 'leaf.color')
    c = mix(nt, t.outputs[0], attr(nt, 'Color'), 1., 'MULTIPLY')
    h = N(nt, 'ShaderNodeHueSaturation')
    h.inputs['Value'].default_value = 1.5
    lk(nt, c, h.inputs['Color'])
    p = principled(nt, o, h.outputs[0], .5)
    tl, mx, tp, cut = N(nt, 'ShaderNodeBsdfTranslucent'), N(nt, 'ShaderNodeMixShader'), N(nt, 'ShaderNodeBsdfTransparent'), N(nt, 'ShaderNodeMixShader')
    lk(nt, mix(nt, h.outputs[0], (1.5, 1.5, .9), 1., 'MULTIPLY'), tl.inputs[0])
    mx.inputs[0].default_value = .5
    lk(nt, p.outputs[0], mx.inputs[1]); lk(nt, tl.outputs[0], mx.inputs[2])
    lk(nt, math_(nt, 'GREATER_THAN', t.outputs[1], .42), cut.inputs[0]); lk(nt, tp.outputs[0], cut.inputs[1]); lk(nt, mx.outputs[0], cut.inputs[2])
    lk(nt, cut.outputs[0], o.inputs[0])
    return m


def build(place, seam):
    """Everything of it, stood by `place` (a 4x4 in Blender's space, its frame's origin on the water). Returns the top's points and
    normals for what grows there, and where its palms stand."""
    mats = {'chitin': skin('chitin', seam), 'land': skin('land', seam), 'leaf': leaf_skin()}
    bones, X = pose(), np.diag([-1., 1, 1, 1])
    root = np.array(place) @ bl @ at([0, LIFT, 0])
    ground, palms = [], []
    skip = ('gem', 'crust', 'stump', 'crack', 'hollow', 'druse', 'maw', 'ball', 'iris', 'frond', 'tuft', 'fan', 'nut', 'plank', 'post')
    for p in read():
        name, bone = p['name'], p['bone']
        if name.startswith(skip) or bone.startswith(('barnacle_open', 'barnacle_vent')):
            continue
        if name.startswith('palm'):
            palms += [(root @ [*r[:3], 1])[:3] for r in p['rows']]
            continue
        part, _, seg = bone.partition('_')
        who = [(f'{part}{i}_{seg}', s < 0) for i, (_, s) in enumerate(LEGS if part == 'leg' else ARMS)] if part in ('leg', 'arm') else [(bone, False)]
        if bone.startswith(('barnacle', 'petal')):
            who = [('body', False)]
            if bone.startswith('barnacle'):
                continue
        big = p['draw'] == 'chitin' or name == 'ground'
        for b, flip in who:
            V, U, C, T, k = [], [], [], [], 0
            for r in (p['rows'] if p['rows'] is not None else [None]):
                m = np.eye(4) if r is None else at(r[:3], rot(r[4], r[3], r[5])) @ np.diag([*r[6:9], 1])
                m = X @ m if flip else m
                V.append(p['v'] @ m[:3, :3].T + m[:3, 3]); U.append(p['uv']); C.append(p['c'] * (1 if r is None else r[9:12])); T.append((p['t'][:, ::-1] if flip else p['t']) + k); k += len(p['v'])
            V, U, C, T = map(np.concatenate, (V, U, C, T))
            ob = solid(f'giant {name} {b}', V, U, C, T, mats[p['draw']], (2 if name != 'ground' else 1) if big else 0, p['draw'] != 'leaf')
            ob.matrix_world = Matrix((root @ bones[b]).tolist())
            if name == 'ground':
                w = V @ root[:3, :3].T + root[:3, 3]
                a, bb, c = w[T[:, 0]], w[T[:, 1]], w[T[:, 2]]
                n = np.cross(bb - a, c - a)
                ground.append((np.stack([a, bb, c], 1), n, V[T].mean(1)))
    lashes(root, bones)
    wet = []  # what stands in the water: x, y, how long and wide, and which way it lies
    for i in range(2):
        m = root @ bones[f'arm{i}_claw']
        a, b = (m @ [0, 0, 0, 1])[:2], (m @ [0, 11.5, 0, 1])[:2]
        wet.append((*(a + b) / 2, np.linalg.norm(b - a) * .52, 2.5, math.atan2(*(b - a)[::-1])))
    for i in range(6):
        m = root @ bones[f'leg{i}_lower']
        a, b = m @ [0, 0, 0, 1], m @ [0, 19, 0, 1]
        t = np.clip(a[2] / (a[2] - b[2]), 0, 1)
        wet.append((*(a + (b - a) * t)[:2], 1.9, 1.7, 0))
    wet.append((*(root @ [0, 0, 24.5, 1])[:2], 15.5, 3.6, math.atan2(root[1, 0], root[0, 0])))
    return dict(tri=np.concatenate([g[0] for g in ground]), n=np.concatenate([g[1] for g in ground]), own=np.concatenate([g[2] for g in ground]), palms=palms, root=root, wet=wet)


def lashes(root, bones):
    """The line where each pair of lids meets: what says asleep from across a bay."""
    m, nt, o = nodes('lash')
    principled(nt, o, (.045, .010, .008), .6)
    for i in (0, 1):
        t = np.linspace(-1.25, 1.25, 40)
        q = np.stack([np.sin(t) * 1.72, -.10 - .10 * np.cos(t), np.cos(t) * 1.74], 1)
        w = (np.column_stack([q, np.ones(40)]) @ (root @ bones[f'lid{i}_up']).T)[:, :3]
        cu = bpy.data.curves.new('lash', 'CURVE')
        cu.dimensions, cu.bevel_depth = '3D', .15
        s = cu.splines.new('POLY')
        s.points.add(39)
        for k, p in enumerate(w):
            s.points[k].co, s.points[k].radius = (*p, 1), .45 + .55 * math.cos(t[k] * 1.1)
        cu.materials.append(m)
        link(bpy.data.objects.new('lash', cu))
