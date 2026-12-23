"""Draw the ending's picture (src/ui/ending/EndingPicture.tsx): the giant asleep in its bay as the sun comes up, a small ship
drawn up on its beach, and the treasure chest open on the near sand.

Run with Blender's Python module (pip package `bpy`, Blender 5.3; no GPU needed), about ten minutes each on four cores:
    python3 -I frontend/scripts/art/ending/bay.py wide frontend/public/ending/bay-wide.webp
    python3 -I frontend/scripts/art/ending/bay.py tall frontend/public/ending/bay-tall.webp
SAMPLES=12 SCALE=0.5 is a draft in half a minute; BORDER=x0,y0,x1,y1 (0 to 1, from the bottom left) draws a part.

What the screen puts over it shapes it: the title stands in the sky, so nothing rises above a quarter of the way down; the
choices stand on the sand, so the chest ends four fifths down. The sun that is seen stands behind the giant and the light
that models it comes from the left: a picture's licence. Every number is metres, z up, the camera looking along +y. Seeded.
"""
import bpy, sys, math, time, os
import numpy as np
from mathutils import Vector, Matrix, noise
TALL, OUT = {'wide': False, 'tall': True}[sys.argv[1]], os.path.abspath(sys.argv[2])
W, H = (1080, 1512) if TALL else (1920, 1080)
rng = np.random.default_rng(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
T0 = time.time()

# ---------------------------------------------------------------- nodes
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    return m, nt, nt.nodes.new('ShaderNodeOutputMaterial')
def N(nt, t, **k):
    n = nt.nodes.new(t)
    for a, b in k.items(): setattr(n, a, b)
    return n
def tex(nt, scale, detail=6, rough=.6, vec=None, dist=0.):
    n = N(nt, 'ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist
    if vec is None: vec = N(nt, 'ShaderNodeNewGeometry').outputs['Position']
    nt.links.new(vec, n.inputs['Vector']); return n.outputs[0]
def ramp(nt, src, stops):
    r = N(nt, 'ShaderNodeValToRGB'); e = r.color_ramp.elements
    e[1].position = 1.; e[0].position = stops[0][0]; e[0].color = (*stops[0][1], 1)
    for p, c in stops[1:-1]: e.new(p).color = (*c, 1)
    e[-1].position = stops[-1][0]; e[-1].color = (*stops[-1][1], 1)
    nt.links.new(src, r.inputs[0]); return r.outputs[0]
def mix(nt, a, b, f=1., mode='MIX'):
    m = N(nt, 'ShaderNodeMix', data_type='RGBA', blend_type=mode)
    for v, i in ((f, 0), (a, 6), (b, 7)):
        if isinstance(v, (int, float)): m.inputs[i].default_value = v
        elif isinstance(v, tuple): m.inputs[i].default_value = (*v, 1)
        else: nt.links.new(v, m.inputs[i])
    return m.outputs[2]
def bump(nt, src, strength, dist, normal=None):
    b = N(nt, 'ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = dist; nt.links.new(src, b.inputs['Height'])
    if normal is not None: nt.links.new(normal, b.inputs['Normal'])
    return b.outputs[0]
def vcol(nt): return N(nt, 'ShaderNodeVertexColor', layer_name='Color').outputs[0]
def principled(nt, o, col, rough, normal=None, **k):
    p = N(nt, 'ShaderNodeBsdfPrincipled'); p.inputs['Roughness'].default_value = rough
    if isinstance(col, tuple): p.inputs['Base Color'].default_value = (*col, 1)
    else: nt.links.new(col, p.inputs['Base Color'])
    if normal is not None: nt.links.new(normal, p.inputs['Normal'])
    for a, b in k.items(): p.inputs[a].default_value = b
    nt.links.new(p.outputs[0], o.inputs[0]); return p

def m_rock(name='rock', cols=((.20, .155, .165), (.33, .27, .26), (.46, .385, .34)), moss_at=.86):
    m, nt, o = mat(name); g = N(nt, 'ShaderNodeNewGeometry')
    c = ramp(nt, tex(nt, .35, 8, .62), [(.3, cols[0]), (.5, cols[1]), (.7, cols[2])])
    c = mix(nt, c, ramp(nt, tex(nt, 2.6, 10, .7), [(.35, (.62, .6, .6)), (.68, (1.18, 1.14, 1.1))]), 1., 'MULTIPLY')
    sp = N(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Normal'], sp.inputs[0])
    up = N(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD'); nt.links.new(sp.outputs[2], up.inputs[0]); up.inputs[1].default_value = .75; nt.links.new(tex(nt, .9, 8, .7), up.inputs[2])
    moss = ramp(nt, up.outputs[0], [(moss_at, (0, 0, 0)), (moss_at + .13, (1, 1, 1))])
    c = mix(nt, c, (.115, .20, .022), moss)
    principled(nt, o, c, .88, bump(nt, tex(nt, 1.6, 12, .68), 1., .35)); return m
def m_vc(name, rough, bs=0, bd=0, tr=0., gain=1.6, scale=1.):
    m, nt, o = mat(name); c = vcol(nt); nrm = bump(nt, tex(nt, bs, 10, .65), .9, bd) if bs else None
    p = principled(nt, o, c, rough, nrm)
    if tr:
        t = N(nt, 'ShaderNodeBsdfTranslucent'); nt.links.new(mix(nt, c, (gain, gain, gain * .7), 1., 'MULTIPLY'), t.inputs[0]); mx = N(nt, 'ShaderNodeMixShader'); mx.inputs[0].default_value = tr
        nt.links.new(p.outputs[0], mx.inputs[1]); nt.links.new(t.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    return m
def m_sand():
    m, nt, o = mat('sand'); g = N(nt, 'ShaderNodeNewGeometry'); sp = N(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'], sp.inputs[0])
    wet = N(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD'); nt.links.new(sp.outputs[2], wet.inputs[0]); wet.inputs[1].default_value = 1.4; nt.links.new(tex(nt, .5, 4), wet.inputs[2])
    dry = mix(nt, (.72, .49, .27), ramp(nt, tex(nt, 9, 8, .7), [(.3, (.8, .78, .76)), (.7, (1.12, 1.1, 1.08))]), 1., 'MULTIPLY')
    f = ramp(nt, wet.outputs[0], [(.55, (0, 0, 0)), (.95, (1, 1, 1))])
    c = mix(nt, (.36, .225, .12), dry, f)
    p = principled(nt, o, c, .9, bump(nt, tex(nt, 26, 10, .7), .5, .02, bump(nt, tex(nt, 2.2, 5, .55), .6, .09)))
    r = N(nt, 'ShaderNodeMapRange'); nt.links.new(f, r.inputs[0]); r.inputs[3].default_value = .32; r.inputs[4].default_value = .93; nt.links.new(r.outputs[0], p.inputs['Roughness']); return m
def m_sea():
    m, nt, o = mat('sea'); g = N(nt, 'ShaderNodeNewGeometry'); mp = N(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.55, 1.25, 1); nt.links.new(g.outputs['Position'], mp.inputs[0])
    big = tex(nt, .16, 3, .5, mp.outputs[0], .3); small = tex(nt, 1.05, 6, .58, mp.outputs[0], .4)
    c = mix(nt, vcol(nt), ramp(nt, tex(nt, .06, 3, .5), [(.35, (.8, .85, .9)), (.7, (1.15, 1.1, 1.05))]), 1., 'MULTIPLY')
    nrm = bump(nt, small, .42, .16, bump(nt, big, .55, .55))
    p = principled(nt, o, c, .07, nrm, **{'IOR': 1.33}); return m
def glow(name, col, s):
    m, nt, o = mat(name); e = N(nt, 'ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = s; nt.links.new(e.outputs[0], o.inputs[0]); return m
def m_crystal():
    m, nt, o = mat('crystal'); c = vcol(nt); p = principled(nt, o, c, .08, None, **{'IOR': 1.6}); nt.links.new(c, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = .42; return m
def m_gold():
    m, nt, o = mat('gold'); p = principled(nt, o, (1., .66, .16), .30, bump(nt, tex(nt, 60, 3), .15, .004), **{'Metallic': 1.}); p.inputs['Emission Color'].default_value = (1., .58, .10, 1); p.inputs['Emission Strength'].default_value = .30; return m
def m_wood():
    m, nt, o = mat('wood'); tc = N(nt, 'ShaderNodeTexCoord'); mp = N(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.2, 14, 14); nt.links.new(tc.outputs['Object'], mp.inputs[0])
    g = tex(nt, 2.2, 8, .6, mp.outputs[0]); c = ramp(nt, g, [(.3, (.10, .048, .022)), (.55, (.27, .135, .058)), (.72, (.40, .22, .10))])
    principled(nt, o, c, .62, bump(nt, g, .6, .02)); return m

# ---------------------------------------------------------------- meshes
def mesh(name, V, F, m, smooth=True, col=None):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V, float).tolist(), [], [list(map(int, f)) for f in F])
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if col is not None:
        a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c = np.ones((len(me.vertices), 4), dtype=np.float32); c[:, :3] = col; a.data.foreach_set('color', c.reshape(-1))
    if m: me.materials.append(m)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob
def cards(name, Q, C, m):
    n, k, _ = Q.shape; me = bpy.data.meshes.new(name)
    me.vertices.add(n * k); me.vertices.foreach_set('co', Q.reshape(-1).astype(np.float32)); me.loops.add(n * k); me.loops.foreach_set('vertex_index', np.arange(n * k, dtype=np.int32))
    me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * k, k, dtype=np.int32))
    a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c = np.ones((n * k, 4), dtype=np.float32); c[:, :3] = (C[:, None].repeat(k, 1) if C.ndim == 2 else C).reshape(-1, 3); a.data.foreach_set('color', c.reshape(-1))
    me.update(calc_edges=True); me.validate(); me.materials.append(m); ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def fbm(x, y, z=0., o=4):
    return noise.fractal((x, y, z), 1.0, 2.0, o)
def grid(xs, ys, zf):
    X, Y = np.meshgrid(xs, ys); Z = zf(X, Y); nx, ny = len(xs), len(ys); i = np.arange(nx * ny).reshape(ny, nx)
    return np.stack([X, Y, Z], -1).reshape(-1, 3), np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)

# world: the camera looks along +y; the giant's middle is at G; its face is toward the camera and a little to the left.
G = np.array([0., 118., 0.]); FACE = -math.pi / 2 - .16
PROFILE = [(28.5, -4.), (27.6, -1.), (27.2, .3), (26.2, 1.1), (23.2, 2.1), (21.4, 2.7), (20.7, 8.0), (19.8, 8.9), (16.6, 9.7), (13.6, 10.5), (12.9, 15.6), (12.1, 16.4), (9.6, 17.0), (7.6, 17.4), (7.2, 19.0), (6.4, 19.5), (3.2, 20.1), (0, 20.4)]
rs = np.array([p[0] for p in PROFILE]); zs = np.array([p[1] for p in PROFILE])
s_ = np.concatenate([[0], np.cumsum(np.hypot(np.diff(rs), np.diff(zs)))]); sf = np.linspace(0, s_[-1], 150); R = np.interp(sf, s_, rs); Z = np.interp(sf, s_, zs)
A = np.linspace(0, 2 * np.pi, 440, endpoint=False)
def wander(a, r):
    k = np.clip((r - 6) / 8, 0, 1); return 1 + k * (.030 * np.sin(3 * a + .7) + .022 * np.sin(5 * a + 2.1) + .012 * np.sin(9 * a + 4))
V = []
for r, z in zip(R, Z):
    w = r * wander(A, r); V.append(np.stack([np.cos(A) * w * 1.1, np.sin(A) * w * .96, np.full_like(A, z)], 1))
V = np.array(V);
flat = V.reshape(-1, 3)
d = np.array([fbm(p[0] * .16, p[1] * .16, p[2] * .22, 5) for p in flat]); d2 = np.array([fbm(p[0] * .5, p[1] * .5, p[2] * .5 + 7, 4) for p in flat])
rad = unit(flat * np.array([1, 1, 0])); keep = np.clip((np.hypot(flat[:, 0], flat[:, 1]) - 2) / 6, 0, 1)[:, None]
steep = np.zeros(len(R)); steep[1:-1] = np.abs(Z[2:] - Z[:-2]) / np.maximum(np.hypot(R[2:] - R[:-2], Z[2:] - Z[:-2]), 1e-6); st = np.repeat(steep, len(A))[:, None]
flat = flat + rad * keep * (d[:, None] * 1.25 + d2[:, None] * .5) * (.25 + .95 * st) + np.array([0, 0, 1]) * d2[:, None] * .22
P = flat + G; n, k = len(R), len(A); i = np.arange(n * k).reshape(n, k); j = np.roll(i, -1, 1)
F = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
rock = m_rock(); hide = m_rock('hide', ((.17, .075, .095), (.36, .165, .165), (.56, .30, .245)), .985); sand = m_sand(); leaf = m_vc('leaf', .5, tr=.45, gain=1.9); trunk = m_vc('trunk', .85, 7, .05); wood = m_wood(); gold = m_gold(); cry = m_crystal()
shell = mesh('shell', P, F, rock)
bm = sc.collection
top = P.reshape(n, k, 3)
def on_shell(r, a):
    i_ = np.argmin(np.abs(R - r)); j_ = int(round((a % (2 * np.pi)) / (2 * np.pi) * k)) % k; return top[i_, j_]

# grass over the terraces and the crown
def blades(name, pts, hgt, wid, cols, m, lean=(.2, 0)):
    n = len(pts); th = rng.random(n) * 6.283; sd = np.stack([np.cos(th), np.sin(th), 0 * th], 1) * wid; up = np.stack([rng.normal(size=n) * .38 + lean[0], rng.normal(size=n) * .38 + lean[1], np.ones(n)], 1)
    tip = pts + unit(up) * (hgt * rng.uniform(.5, 1.35, n))[:, None]; Q = np.stack([pts - sd, pts + sd, tip], 1); C = cols * rng.uniform(.65, 1.4, n)[:, None]
    return cards(name, Q, np.stack([C * .45, C * .45, C * 1.3], 1), m)
tri = np.concatenate([F[:, :3], F[:, [0, 2, 3]]]); a_, b_, c_ = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]; nn = np.cross(b_ - a_, c_ - a_); ar = np.linalg.norm(nn, axis=1); nu = nn / np.maximum(ar, 1e-9)[:, None]
okay = (nu[:, 2] > .55) & (a_[:, 2] > 2.0); w = ar * okay; w /= w.sum()
def scatter(n):
    q = rng.choice(len(w), n, p=w); r = rng.random((n, 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]; return a_[q] + r[:, :1] * (b_[q] - a_[q]) + r[:, 1:] * (c_[q] - a_[q])
pt = scatter(330000); cl = np.array([fbm(p[0] * .22, p[1] * .22, 2, 3) for p in pt]); pt = pt[(cl + rng.normal(size=len(cl)) * .12) > -.28]; g = np.where(rng.random((len(pt), 1)) < .2, np.array([[.42, .46, .06]]), np.array([[.17, .40, .028]]))
blades('grass', pt, .62, .035, g, leaf, (.25, -.1))
def bush(at, r, n, tint):
    d = unit(rng.normal(size=(n, 3))); d[:, 2] = np.abs(d[:, 2]) * .9 - .1; q = at + d * r * (rng.random((n, 1)) ** .25) * np.array([1.15, 1.15, .85]) * (1 + .22 * np.sin(d[:, :1] * 5 + r * 9))
    nrm = unit(d + rng.normal(size=(n, 3)) * .7); u = unit(np.cross(nrm, rng.normal(size=(n, 3)))); v = np.cross(nrm, u); s = (.16 * rng.uniform(.6, 1.4, n))[:, None]
    lit = np.clip(.45 + .75 * (d[:, 2:3]), .25, 1.2)
    return np.stack([q - u * s, q - v * s * .5, q + u * s, q + v * s * .5], 1), np.array(tint) * lit * rng.uniform(.7, 1.35, (n, 1))
QQ, CC = [], []
for r, a, sz in [(24.6, -2.2, 1.5), (24.2, -1.1, 1.2), (18.6, -1.95, 2.0), (18.4, -1.25, 1.7), (17.6, -.75, 1.9), (18.3, -2.75, 1.8), (17.2, 3.5, 1.8), (11.4, -1.5, 1.6), (11.0, -2.3, 1.5), (10.8, -.9, 1.5), (18.9, -.3, 1.6), (11, .2, 1.7), (18.8, -1.6, 1.1), (15.2, -1.0, 1.3), (15.0, -2.1, 1.4), (24.5, -.55, 1.4), (24.4, -2.75, 1.5)]:
    q, c = bush(on_shell(r, a) + np.array([0, 0, sz * .35]), sz, int(5200 * sz), (.15, .34, .03) if rng.random() < .6 else (.26, .42, .035)); QQ.append(q); CC.append(c)
cards('bushes', np.concatenate(QQ), np.concatenate(CC), leaf)
# vines over the cliffs
QQ, CC = [], []
for r0, z0, z1, cnt in [(20.9, 9.0, 3.0, 34), (13.0, 16.4, 10.6, 22)]:
    for _ in range(cnt):
        a = rng.uniform(-math.pi, 0.2); L = rng.uniform(.35, 1.) * (z0 - z1); m_ = int(260 * L / 5); t = rng.random(m_); wx = np.sin(t * 5 + a * 9) * .28
        rr = r0 * wander(a, r0) + .55 - t * .1; ca, sa = math.cos(a), math.sin(a); base = np.stack([ca * rr * 1.1 - sa * wx, sa * rr * .96 + ca * wx, z0 - t * L], 1) + G + rng.normal(size=(m_, 3)) * .16
        nr = unit(np.array([[ca, sa, .5]]) + rng.normal(size=(m_, 3)) * .6); u = unit(np.cross(nr, rng.normal(size=(m_, 3)))); v = np.cross(nr, u); s = (.17 * rng.uniform(.6, 1.4, m_))[:, None]
        QQ.append(np.stack([base - u * s, base - v * s * .6, base + u * s, base + v * s * .6], 1)); CC.append(np.array([[.13, .33, .03]]) * rng.uniform(.6, 1.5, (m_, 1)))
cards('vines', np.concatenate(QQ), np.concatenate(CC), leaf)

# palms
def palm(at, h, lean, turn, sc_=1.):
    t = np.linspace(0, 1, 26); cx = lean * h * t ** 1.8; pts = np.stack([np.cos(turn) * cx, np.sin(turn) * cx, h * t], 1) + at; ra = (.34 - .15 * t + .02 * np.sin(t * 90)) * sc_; ang = np.linspace(0, 2 * np.pi, 12, endpoint=False)
    V = np.concatenate([p + np.stack([np.cos(ang) * r, np.sin(ang) * r, 0 * ang], 1) for p, r in zip(pts, ra)]); i = np.arange(26 * 12).reshape(26, 12); j = np.roll(i, -1, 1); F = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
    c = np.where((np.arange(26 * 12) // 12 % 2)[:, None] > 0, np.array([[.30, .20, .12]]), np.array([[.40, .28, .17]])); mesh('trunk', V, F, trunk, True, c)
    tip = pts[-1]; QQ, CC = [], []
    for f in range(17):
        a = f / 17 * 6.283 * 2.04 + turn; el = rng.uniform(.05, 1.0) if f > 5 else rng.uniform(.8, 1.3); L = rng.uniform(3.6, 4.6) * sc_; m_ = 90; t = np.linspace(.04, 1, m_)
        out = np.array([math.cos(a), math.sin(a), 0]); side = np.array([-math.sin(a), math.cos(a), 0]); hh = np.sin(el) * t - 1.15 * t ** 2.1; sp = tip + out * (np.cos(el) * t * (1 - .12 * t))[:, None] * L + np.array([0, 0, 1]) * hh[:, None] * L * .8
        for sg in (1, -1):
            ln = (np.sin(np.clip(t * 3.0, 0, 3.1)) * .5 + .5) * .95 * sc_ * (1.05 - .55 * t); d = unit(side * sg * .9 + out * .55 + np.array([0, 0, -.42]) + rng.normal(size=(m_, 3)) * .07); e = sp + d * ln[:, None]; wv = out * .075 * sc_
            QQ.append(np.stack([sp - wv, sp + wv, e + wv * .25, e - wv * .25], 1)); CC.append(np.array([[.20, .42, .035]]) * rng.uniform(.65, 1.35, (m_, 1)) * (1.15 - .3 * el))
    cards('fronds', np.concatenate(QQ), np.concatenate(CC), leaf)
    for f in range(4):
        a = f * 1.7; bpy.ops.mesh.primitive_uv_sphere_add(radius=.27 * sc_, location=tip + np.array([math.cos(a) * .34, math.sin(a) * .34, -.36]) * sc_, segments=16, ring_count=10); ob = bpy.context.object; ob.data.materials.append(trunk2)
        bpy.ops.object.shade_smooth()
trunk2, nt, o = mat('nut'); principled(nt, o, (.14, .07, .03), .6)
for r, a, h, l, t, s in [(23.8, -2.55, 9.5, .36, 3.4, 1.25), (24.0, -.62, 9., .38, -.3, 1.2), (18.4, -2.25, 8.2, .28, 2.6, 1.1), (18.6, -1.02, 8.8, .30, .1, 1.15), (11.2, -2.0, 7.2, .26, 2.9, 1.), (10.6, -1.12, 7.6, .28, .2, 1.05), (17, .15, 8, .3, .4, 1.1), (17.6, 3.45, 8, .3, 2.9, 1.1), (24.5, -1.75, 6., .5, -1.2, .95)]:
    palm(on_shell(r, a) - np.array([0, 0, .2]), h, l, t, s)

# crystals on the crown, at rest
def crystal(at, h, r, lean, turn, sides=6):
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False) + turn; rr = r * rng.uniform(.8, 1.15, sides); lx = np.array([math.cos(turn) * lean, math.sin(turn) * lean, 0])
    V = np.concatenate([np.stack([np.cos(a) * rr * .8, np.sin(a) * rr * .8, 0 * a - .5], 1), np.stack([np.cos(a) * rr, np.sin(a) * rr, 0 * a + h * .62], 1) + lx * h * .62, [np.array([0, 0, h]) + lx * h]]) + at
    F = [[i, (i + 1) % sides, (i + 1) % sides + sides, i + sides] for i in range(sides)] + [[i + sides, (i + 1) % sides + sides, 2 * sides] for i in range(sides)]; V2 = np.concatenate([V[f] for f in F]); k0 = 0; F2 = []; C2 = []
    for q_, f in enumerate(F):
        F2.append(list(range(k0, k0 + len(f)))); k0 += len(f); mid = V[f].mean(0) - at; nf = np.cross(V[f][1] - V[f][0], V[f][2] - V[f][0]); nf /= np.linalg.norm(nf) + 1e-9; lit = .5 + .5 * float(nf @ np.array([-.84, .12, .53])); C2 += [np.array([.0, .14, .22]) * (1 - lit) + np.array([.10, 1., .84]) * lit ** 2.2] * len(f)
    mesh('crystal', V2, F2, cry, False, np.array(C2))
C0 = G + np.array([0, 0, 20.2])
crystal(C0, 7.2, 1.7, .03, .4)
for a, h in ((150, 3.8), (270, 3.2), (30, 3.6), (205, 2.6), (330, 2.4)): b = math.radians(a) + FACE; crystal(C0 + np.array([math.cos(b) * 3.5, math.sin(b) * 3.5, -.2]), h, .85, .22, b)

# what sticks out of the water: the brow with its shut eyes, and the two claws folded like rocks
def lump(at, r, name, seed, sq=(1, 1, 1), rot=0., amp=.22, lev=5, m=rock):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=lev, radius=1); ob = bpy.context.object; ob.name = name; me = ob.data; v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    f = np.array([fbm(p[0] * 1.1 + seed, p[1] * 1.1, p[2] * 1.1, 5) for p in v]); v = v * (1 + f[:, None] * amp) * np.array(sq) * r; me.vertices.foreach_set('co', v.reshape(-1)); ob.rotation_euler = (0, 0, rot); ob.location = at; me.materials.append(m); bpy.ops.object.shade_smooth(); return ob
fd = np.array([math.cos(FACE), math.sin(FACE), 0]); sd = np.array([-fd[1], fd[0], 0])
lump(G + fd * 26.6 + np.array([0, 0, -1.0]), 1, 'brow', 3, (4.6, 11.5, 4.6), FACE, .13)
lid, nt, o = mat('lid'); c = ramp(nt, tex(nt, 1.4, 8, .6), [(.3, (.23, .15, .15)), (.7, (.45, .33, .29))]); principled(nt, o, c, .7, bump(nt, tex(nt, 5, 8, .6), .5, .06))
hide2 = m_rock('hide2', ((.26, .12, .13), (.46, .24, .22), (.62, .37, .30)), 2.)
dark, nt, o = mat('dark'); principled(nt, o, (.02, .012, .012), .8)
for sg in (1, -1):
    e = G + fd * 30.0 + sd * 5.0 * sg + np.array([0, 0, 1.0]); lump(e, 2.45, 'lid', 9 + sg, (.85, 1.05, .95), FACE + .22 * sg, .05, 5, hide2)
    lump(e - fd * .45 + np.array([0, 0, 1.75]) + sd * .25 * sg, 1, 'ridge', 20 + sg * 3, (2.5, 3.2, 1.55), FACE + .22 * sg, .15, 5)
    # the shut lid's line: a smile turned over
    t = np.linspace(-1, 1, 40); L = np.stack([np.full(40, 0.), t * 2.0, -.15 - .72 * (1 - t ** 2)], 1); out = np.sqrt(np.clip(1 - (t * 2.0 / 2.47) ** 2 - ((L[:, 2]) / 2.23) ** 2, 0, 1)) * 2.08 + .06; L[:, 0] = out; rr = FACE + .22 * sg; M = np.array([[math.cos(rr), math.sin(rr), 0], [-math.sin(rr), math.cos(rr), 0], [0, 0, 1]]); L = L @ M + e
    cu = bpy.data.curves.new('lash', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .17; sp = cu.splines.new('POLY'); sp.points.add(39)
    for p, q in zip(sp.points, L): p.co = (*q, 1)
    ob = bpy.data.objects.new('lash', cu); sc.collection.objects.link(ob); cu.materials.append(dark)
def claw(at, turn, side, s, flip=1):
    # two halves of a pincer lying shut on the water, sculpted from an outline
    def half(outline, th, name, seed, teeth=False, teeth_y=1.):
        o_ = np.array(outline, float); m_ = len(o_); t = np.linspace(0, 1, 90); per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([o_, o_[:1]]), axis=0), axis=1))]); cl = np.vstack([o_, o_[:1]]); xs = np.interp(t * per[-1], per, cl[:, 0]); ys = np.interp(t * per[-1], per, cl[:, 1])
        for _ in range(5): xs = (np.roll(xs, 1) + xs * 2 + np.roll(xs, -1)) / 4; ys = (np.roll(ys, 1) + ys * 2 + np.roll(ys, -1)) / 4
        cx, cy = xs.mean(), ys.mean(); V = []; ks = np.linspace(-1, 1, 21)
        for k_ in ks: q = (1 - abs(k_) ** 2.4) ** .5; V.append(np.stack([cx + (xs - cx) * q, cy + (ys - cy) * q, np.full(90, k_ * th)], 1))
        V = np.concatenate(V); V[:, 1] += np.where(teeth, .34 * np.maximum(0, np.sin(V[:, 0] * 2.6)) ** 2, 0) * np.sign(teeth_y) * np.exp(-((V[:, 1] - teeth_y) / .8) ** 2) if teeth else 0
        tl = .20; V = np.stack([V[:, 0] * math.cos(tl) - V[:, 1] * math.sin(tl), V[:, 0] * math.sin(tl) + V[:, 1] * math.cos(tl), V[:, 2]], 1); V = V * s; V = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1); V[:, 0] *= side; c_, s__ = math.cos(turn), math.sin(turn); V = V @ np.array([[c_, s__, 0], [-s__, c_, 0], [0, 0, 1]]) + at
        i = np.arange(21 * 90).reshape(21, 90); j = np.roll(i, -1, 1); F = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4); ob = mesh(name, V, F if side < 0 else F[:, ::-1], hide); rm = ob.modifiers.new('r', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = .2; rm.use_smooth_shade = True; sm = ob.modifiers.new('s', 'SMOOTH'); sm.iterations = 12; sm.factor = .6
        for sc_, st_ in ((3.2, .9), (.9, .28)):
            tx = bpy.data.textures.new('c', type='CLOUDS'); tx.noise_scale = sc_; tx.noise_depth = 3; dm = ob.modifiers.new('d', 'DISPLACE'); dm.texture = tx; dm.strength = st_; dm.mid_level = .5; dm.texture_coords = 'GLOBAL'
    half([(-7, -3.2), (-4, -5.4), (1, -5.6), (6, -4.2), (10.5, -.6), (12.9, 2.6), (8.6, 1.0), (3.6, .6), (0, 1.6), (-4.6, 2.6), (-7.4, 0)], 3.3, 'claw', 1.)
    half([(-5.4, 1.2), (-1, 1.0), (4.2, 1.5), (8.2, 2.4), (12.6, 3.9), (8.6, 5.3), (3.4, 5.7), (-1.6, 5.2), (-5.4, 3.6)], 2.6, 'thumb', 5.)
claw(np.array([-29., 90., 2.2]), .30, 1, 1.02)
claw(np.array([30.5, 91., 2.0]), -.30, -1, 1.05)
for at, r, s in [((-46, 110, -.6), 2.6, 1), ((49, 112, -.5), 3.2, 2), ((-52, 118, -.6), 1.8, 3), ((55, 118, -.4), 2.0, 4), ((-13, 70, -.9), 1.5, 6), ((21, 74, -.8), 1.6, 8)]: lump(np.array(at, float), r, 'rock', s * 3.7, (1.3, 1, .8), s, .3, 4)

# a little ship drawn up on the giant's beach, its sail furled to one side
def hull(at, L, B, D, turn, tilt):
    u = np.linspace(-1, 1, 40); v = np.linspace(-1, 1, 15); V = []
    for a in u:
        w_ = B * (1 - abs(a) ** 2.6) ** .7 + .02; sheer = .55 * D * abs(a) ** 2.2
        for b in v: V.append([a * L, b * w_, sheer - D * (1 - abs(b) ** 2.2) * (1 - .35 * abs(a) ** 3)])
    V = np.array(V); M = Matrix.Rotation(turn, 3, 'Z') @ Matrix.Rotation(tilt, 3, 'X'); V = V @ np.array(M).T + at; i = np.arange(40 * 15).reshape(40, 15); F = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); ob = mesh('hull', V, F, wood); s = ob.modifiers.new('s', 'SOLIDIFY'); s.thickness = .18; return M
S0 = on_shell(24.6, -.98) + np.array([0, -1.4, 1.5]); M = hull(S0, 5.2, 1.75, 1.7, .22, .2)
def rod(a, b, r, m, r2=None):
    a, b = Vector(a), Vector(b); d = b - a; bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=r, radius2=r if r2 is None else r2, depth=d.length, location=(a + b) / 2, rotation=d.to_track_quat('Z', 'Y').to_euler()); bpy.context.object.data.materials.append(m); bpy.ops.object.shade_smooth()
mast = Vector(S0) + M @ Vector((.4, 0, 9.4)); foot = Vector(S0) + M @ Vector((.4, 0, -1.2)); rod(foot, mast, .15, wood, .08); y0, y1 = Vector(S0) + M @ Vector((-2.6, 0, 7.9)), Vector(S0) + M @ Vector((3.4, 0, 7.9)); rod(y0, y1, .09, wood)
cloth, nt, o = mat('cloth'); c = ramp(nt, tex(nt, 1.2, 5), [(.3, (.92, .78, .56)), (.7, (1., .93, .78))]); p = principled(nt, o, c, .9, bump(nt, tex(nt, 3, 4), .4, .1)); t = N(nt, 'ShaderNodeBsdfTranslucent'); nt.links.new(c, t.inputs[0]); mx = N(nt, 'ShaderNodeMixShader'); mx.inputs[0].default_value = .55; p.inputs['Emission Color'].default_value = (1, .80, .52, 1); p.inputs['Emission Strength'].default_value = .30; nt.links.new(p.outputs[0], mx.inputs[1]); nt.links.new(t.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
U, Vv = np.meshgrid(np.linspace(0, 1, 30), np.linspace(0, 1, 30)); loc = np.stack([-2.4 + 5.6 * U, -.9 * np.sin(np.pi * Vv) * np.sin(np.pi * U) - .25 * np.sin(U * 14) * Vv * .3, 7.8 - 5.2 * Vv - .5 * np.sin(np.pi * U) * Vv], -1).reshape(-1, 3); i = np.arange(900).reshape(30, 30); mesh('sail', loc @ np.array(M).T + S0, np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4), cloth)
red, nt, o = mat('red'); principled(nt, o, (.72, .06, .03), .8); fl = np.array([[0, 0, 0], [1.9, .1, -.35], [0, 0, -.9]]) ; mesh('flag', fl @ np.array(M).T + np.array(mast), [[0, 1, 2]], red)

# gulls over the bay
bird, nt, o = mat('bird'); principled(nt, o, (.95, .90, .86), .7)
for x, y, z, w_, b_ in [(27, 100, 33, 1.5, .3), (31.5, 104, 35.2, 1.25, -.2), (22.5, 108, 36.5, 1.1, .1), (-24, 112, 30, 1.2, .25)]:
    q = np.array([[-w_ * 1.5, .1, .15], [-w_ * .75, .0, .62], [0, 0, .1], [w_ * .75, 0, .62], [w_ * 1.5, .1, .15], [-w_ * .7, .55, .5], [0, .75, .05], [w_ * .7, .55, .5]]); c_, s__ = math.cos(b_), math.sin(b_); q = np.stack([q[:, 0] * c_ - q[:, 2] * s__, q[:, 1], q[:, 0] * s__ + q[:, 2] * c_], 1) + [x, y, z]; mesh('bird', q, [[0, 1, 5], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 7]], bird, False)

# the sea, and the near shore
shoreY = lambda x: 21.5 + 2.4 * np.sin(x * .085 + .8) + .012 * x * x * .6
def seacol(X, Y):
    dg = np.hypot((X - G[0]) / 1.1, Y - G[1]) - 27; ds = Y - shoreY(X); sh = np.clip(np.minimum(dg, ds * .9) / 13, 0, 1)[..., None]; return np.array([.10, .52, .47]) * (1 - sh) ** 1.3 + np.array([.006, .125, .19]) * (1 - (1 - sh) ** 1.3)
xs = np.concatenate([np.linspace(-1500, -92, 30), np.linspace(-90, 90, 220), np.linspace(92, 1500, 30)]); ys = np.concatenate([np.linspace(8, 130, 260), np.linspace(134, 3000, 60)])
Vv_, Ff = grid(xs, ys, lambda X, Y: .10 * np.sin(X * .22 + Y * .31) * np.clip((Y - 20) / 30, 0, 1)); mesh('sea', Vv_, Ff, m_sea(), True, seacol(Vv_[:, 0], Vv_[:, 1]))
def shore(X, Y):
    d = shoreY(X) - Y; f = np.vectorize(lambda a, b: fbm(a * .12, b * .12, 1, 4))(X, Y); return np.where(d > 0, .05 * d + .0016 * d * d, .10 * d) + f * .16 * np.clip(d / 6, 0, 1) + .0
xs = np.linspace(-60, 60, 260); ys = np.linspace(-6, 34, 180); Vv_, Ff = grid(xs, ys, shore); mesh('shore', Vv_, Ff, sand); hz = lambda x, y: float(shore(np.array([x]), np.array([y]))[0])
# foam: thin lace where the water meets sand and rock
foam, nt, o = mat('foam'); g = N(nt, 'ShaderNodeNewGeometry'); a = ramp(nt, tex(nt, 1.7, 9, .72), [(.46, (0, 0, 0)), (.56, (1, 1, 1))]); p = N(nt, 'ShaderNodeBsdfPrincipled'); p.inputs['Base Color'].default_value = (1, .97, .92, 1); p.inputs['Roughness'].default_value = .6; tr = N(nt, 'ShaderNodeBsdfTransparent'); mx = N(nt, 'ShaderNodeMixShader'); al = mix(nt, vcol(nt), a, 1., 'MULTIPLY'); nt.links.new(al, mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(p.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
def ribbon(line, w0, w1, z, prof):
    line = np.asarray(line); t = unit(np.gradient(line, axis=0)); nrm = np.stack([-t[:, 1], t[:, 0]], 1); ks = np.linspace(0, 1, len(prof)); V = np.concatenate([np.concatenate([line + nrm * (w0 + (w1 - w0) * k_), np.full((len(line), 1), z)], 1) for k_ in ks]); i = np.arange(len(V)).reshape(len(ks), -1); mesh('foam', V, np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4), foam, True, np.repeat(np.array(prof), len(line))[:, None] * np.ones(3))
lx = np.linspace(-60, 60, 400); ribbon(np.stack([lx, shoreY(lx) - .2 + .5 * np.sin(lx * .5)], 1), -.7, 1.6, .16, [0, 1, .85, .45, .2, 0]); ribbon(np.stack([lx, shoreY(lx) + 3.6 + .9 * np.sin(lx * .23 + 2)], 1), -.5, 1.0, .14, [0, .75, .4, .15, 0])
for r_, w_ in ((27.9, 1.9),): aa = np.linspace(0, 2 * np.pi, 500); q = r_ * wander(aa, r_); ribbon(np.stack([np.cos(aa) * q * 1.1 + G[0], np.sin(aa) * q * .96 + G[1]], 1), .5, -w_, .13, [0, 1, .8, .4, .15, 0])

# the chest, open on the near sand, and what spills from it
CX, CY = (-7.3, 17.6) if not TALL else (-2.0, 17.0); cz = hz(CX, CY); ct = .5; Mc = np.array(Matrix.Rotation(ct, 3, 'Z')); brass = gold
def box(c, s, m, rot=None, bev=.03):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); ob = bpy.context.object; ob.scale = s; bpy.ops.object.transform_apply(scale=True); b = ob.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 3; mt = Matrix.Translation(Vector((CX, CY, cz))) @ Matrix.Rotation(ct, 4, 'Z') @ Matrix.Translation(Vector(c));
    if rot is not None: mt = mt @ rot
    ob.matrix_world = mt; ob.data.materials.append(m); return ob
L_, B_, H_ = 2.3, 1.4, .95
for c, s in [((0, -B_ / 2, H_ / 2), (L_, .11, H_)), ((0, B_ / 2, H_ / 2), (L_, .11, H_)), ((-L_ / 2, 0, H_ / 2), (.11, B_, H_)), ((L_ / 2, 0, H_ / 2), (.11, B_, H_)), ((0, 0, .06), (L_, B_, .1))]: box(c, s, wood)
for x in (-L_ / 2 + .1, 0, L_ / 2 - .1): box((x, -B_ / 2 - .03, H_ / 2), (.15, .10, H_ + .05), brass, None, .02)
box((0, -B_ / 2 - .03, .06), (L_ + .08, .1, .12), brass, None, .02); box((0, -B_ / 2 - .03, H_), (L_ + .08, .12, .1), brass, None, .02)
lidM = Matrix.Translation((0, B_ / 2, H_)) @ Matrix.Rotation(math.radians(-68), 4, 'X') @ Matrix.Translation((0, -B_ / 2, 0)); a = np.linspace(0, np.pi, 24); V = []
for x in np.linspace(-L_ / 2, L_ / 2, 2): V += [[x, -math.cos(q) * B_ / 2, math.sin(q) * B_ * .42] for q in a]
V = np.array(V); mw = Matrix.Translation((CX, CY, cz)) @ Matrix.Rotation(ct, 4, 'Z') @ lidM; V = np.array([mw @ Vector(v) for v in V]); F = [[i, i + 1, i + 25, i + 24] for i in range(23)] + [list(range(23, -1, -1)), list(range(24, 48))]; ob = mesh('lid', V, F, wood, False); ob.modifiers.new('s', 'SOLIDIFY').thickness = .1
for x in (-L_ / 2 + .1, 0, L_ / 2 - .1):
    V = []
    for dx in (-.08, .08): V += [[x + dx, -math.cos(q) * B_ / 2 * 1.05, math.sin(q) * B_ * .42 * 1.07] for q in a]
    V = np.array([mw @ Vector(v) for v in V]); ob = mesh('band', V, [[i, i + 1, i + 25, i + 24] for i in range(23)], brass, True); ob.modifiers.new('s', 'SOLIDIFY').thickness = .05
# coins
bpy.ops.mesh.primitive_cylinder_add(vertices=26, radius=.115, depth=.028); coin = bpy.context.object; bv = coin.modifiers.new('b', 'BEVEL'); bv.width = .008; bv.segments = 2; coin.data.materials.append(gold); coin.location = (0, 0, -50)
def put(p, flat=True):
    ob = coin.copy(); ob.location = p; ob.rotation_euler = (rng.normal() * (.35 if flat else .9), rng.normal() * (.35 if flat else .9), rng.random() * 6); sc.collection.objects.link(ob)
for _ in range(1500):
    x, y = rng.uniform(-L_ / 2 + .12, L_ / 2 - .12), rng.uniform(-B_ / 2 + .12, B_ / 2 - .12); z = H_ * .93 + .46 * math.exp(-((x / .8) ** 2 + (y / .55) ** 2)) + rng.normal() * .03; put(Vector((CX, CY, cz)) + Matrix.Rotation(ct, 3, 'Z') @ Vector((x, y, z)))
for _ in range(330):
    a = -math.pi / 2 + rng.normal() * .75 + ct; r = 1.0 + abs(rng.normal()) * .95; x, y = CX + math.cos(a) * r * 1.35, CY + math.sin(a) * r; put(Vector((x, y, hz(x, y) + .03 + .22 * math.exp(-(r - .9) * 2.2) * rng.random())))
for x, y, z, c, s in [(.42, -.2, 1.38, (.95, .03, .07), .19), (-.5, -.05, 1.34, (.03, .55, .95), .17), (.0, -.38, 1.24, (.08, .8, .25), .15), (-1.2, -1.35, .12, (.95, .03, .07), .15), (1.0, -1.6, .1, (.35, .08, .95), .15)]:
    m, nt, o = mat('gem'); principled(nt, o, c, .03, None, **{'Transmission Weight': .7, 'IOR': 1.7}); p = Vector((CX, CY, cz)) + Matrix.Rotation(ct, 3, 'Z') @ Vector((x, y, z)); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=s, location=p); bpy.context.object.data.materials.append(m)
pl = bpy.data.lights.new('chest', 'POINT'); pl.energy = 170; pl.color = (1, .80, .46); pl.shadow_soft_size = .4; po = bpy.data.objects.new('chest', pl); po.location = Vector((CX, CY, cz + 1.75)) + Matrix.Rotation(ct, 3, 'Z') @ Vector((0, -.1, 0)); sc.collection.objects.link(po)

# near things: a palm leaning in from each side, beach grass, shells and stones
if not TALL:
    palm(np.array([10.4, 13.5, hz(10.4, 13.5) - .3]), 9.2, .06, .2, 1.25); palm(np.array([13.4, 17.5, hz(13.4, 17.5) - .3]), 7.4, .22, .1, 1.1); palm(np.array([-13.6, 18, hz(-13.6, 18) - .3]), 9.8, .05, .3, 1.2)
else:
    palm(np.array([5.6, 14.5, hz(5.6, 14.5) - .3]), 8.6, .06, .2, 1.1)
pts = []
for cx, cy, r in [(11.2, 13, 1.9), (13.6, 16.5, 2.2), (-13.6, 16.6, 2.2), (-10.6, 12.5, 1.5), (8.6, 10.5, 1.2), (-7.2, 9.4, .9), (6, 8.6, .7)]:
    n_ = int(2600 * r); q = rng.normal(size=(n_, 2)) * r * .42 + np.array([cx, cy]); pts.append(q)
q = np.concatenate(pts); z = shore(q[:, 0], q[:, 1]); blades('beachgrass', np.stack([q[:, 0], q[:, 1], z - .04], 1), .95, .017, np.where(rng.random((len(q), 1)) < .3, np.array([[.40, .33, .08]]), np.array([[.15, .29, .035]])), leaf, (.35, .1))
pebble, nt, o = mat('pebble'); principled(nt, o, ramp(nt, tex(nt, .9, 3), [(.35, (.30, .22, .18)), (.6, (.62, .50, .40))]), .7)
for _ in range(46):
    x, y = rng.uniform(-20, 20), rng.uniform(5, 20.5); s = rng.uniform(.03, .11); lump(np.array([x, y, hz(x, y) + s * .15]), s, 'stone', rng.random() * 50, (1.3, 1, .6), rng.random() * 6, .2, 3, pebble)

# ---------------------------------------------------------------- light and sky: the sun a hand above the sea, left of the giant
SUN = math.radians(-19 if not TALL else -12.5); EL = math.radians(7.0); sdv = Vector((math.sin(SUN) * math.cos(EL), math.cos(SUN) * math.cos(EL), math.sin(EL)))
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.2; sun.angle = math.radians(1.2); sun.color = (1, .66, .34); so = bpy.data.objects.new('sun', sun); so.rotation_euler = (-sdv).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(so)
fill = bpy.data.lights.new('fill', 'SUN'); fill.energy = 5.6; fill.angle = math.radians(9); fill.color = (1, .74, .46); fo = bpy.data.objects.new('fill', fill); fo.rotation_euler = Vector((.86, .42, -.42)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(fo)
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; nt = wd.node_tree; nt.nodes.clear(); out = N(nt, 'ShaderNodeOutputWorld'); bg = N(nt, 'ShaderNodeBackground'); tc = N(nt, 'ShaderNodeTexCoord'); sx = N(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs[0])
sky = ramp(nt, sx.outputs[2], [(.0, (1.0, .50, .16)), (.05, (.98, .52, .22)), (.12, (.80, .43, .33)), (.21, (.34, .37, .52)), (.34, (.075, .23, .47)), (.8, (.02, .09, .27))])
dt = N(nt, 'ShaderNodeVectorMath', operation='DOT_PRODUCT'); nt.links.new(tc.outputs['Generated'], dt.inputs[0]); dt.inputs[1].default_value = sdv
ac = N(nt, 'ShaderNodeMath', operation='ARCCOSINE'); nt.links.new(dt.outputs['Value'], ac.inputs[0]); dv = N(nt, 'ShaderNodeMath', operation='DIVIDE'); nt.links.new(ac.outputs[0], dv.inputs[0]); dv.inputs[1].default_value = .5
halo = ramp(nt, dv.outputs[0], [(.0, (5, 4.2, 2.8)), (.052, (5, 4.2, 2.8)), (.062, (.95, .62, .24)), (.12, (.50, .29, .09)), (.30, (.20, .10, .03)), (.62, (.05, .02, .0)), (1., (0, 0, 0))]); sky = mix(nt, sky, halo, 1., 'ADD')
mp = N(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.5, 1.5, 8.5); mp.inputs['Location'].default_value = (.35, .1, .2); nt.links.new(tc.outputs['Generated'], mp.inputs[0]); cn = tex(nt, 1.9, 10, .56, mp.outputs[0], .25)
cf = ramp(nt, cn, [(.50, (0, 0, 0)), (.72, (.9, .9, .9))]); fade = ramp(nt, sx.outputs[2], [(.0, (0, 0, 0)), (.05, (.8, .8, .8)), (.45, (.75, .75, .75)), (.7, (.2, .2, .2))]); cf = mix(nt, cf, fade, 1., 'MULTIPLY'); ccol = ramp(nt, sx.outputs[2], [(.0, (1.25, .74, .36)), (.14, (1.25, .66, .42)), (.32, (.96, .62, .60)), (.6, (.55, .55, .72))]); sky = mix(nt, sky, ccol, cf)
nt.links.new(sky, bg.inputs[0]); bg.inputs[1].default_value = 1.0; nt.links.new(bg.outputs[0], out.inputs[0])

cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
if not TALL: co.location = (0, -1.5, 3.8); tgt = Vector((0, 118, 9.0)); cam.lens = 28
else: co.location = (0, -3, 4.2); tgt = Vector((0, 118, 15.5)); cam.sensor_fit = 'HORIZONTAL'; cam.lens = 58
co.rotation_euler = (tgt - co.location).to_track_quat('-Z', 'Y').to_euler(); cam.clip_end = 6000
cam.dof.use_dof = True; cam.dof.focus_distance = 60; cam.dof.aperture_fstop = 5.6

# distance haze, warm, seen by the camera alone
for m in list(bpy.data.materials):
    nt = m.node_tree; o = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
    if not o or not o.inputs[0].links or m.name in ('foam',): continue
    src = o.inputs[0].links[0].from_socket; cd = N(nt, 'ShaderNodeCameraData'); mr = N(nt, 'ShaderNodeMapRange'); nt.links.new(cd.outputs['View Distance'], mr.inputs[0]); mr.inputs[1].default_value = 95; mr.inputs[2].default_value = 1500; mr.inputs[4].default_value = .92
    pw = N(nt, 'ShaderNodeMath', operation='POWER'); nt.links.new(mr.outputs[0], pw.inputs[0]); pw.inputs[1].default_value = .62; lp = N(nt, 'ShaderNodeLightPath'); mm = N(nt, 'ShaderNodeMath', operation='MULTIPLY'); nt.links.new(pw.outputs[0], mm.inputs[0]); nt.links.new(lp.outputs['Is Camera Ray'], mm.inputs[1])
    e = N(nt, 'ShaderNodeEmission'); e.inputs[0].default_value = (1., .55, .26, 1); e.inputs[1].default_value = .85; mx = N(nt, 'ShaderNodeMixShader'); nt.links.new(mm.outputs[0], mx.inputs[0]); nt.links.new(src, mx.inputs[1]); nt.links.new(e.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])

sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = int(os.environ.get('SAMPLES', '40')); cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03; cy.use_denoising = True; cy.max_bounces = 6; cy.transparent_max_bounces = 12; cy.sample_clamp_indirect = 6; cy.sample_clamp_direct = 14
sc.render.resolution_x = W; sc.render.resolution_y = H; sc.render.resolution_percentage = round(100 * float(os.environ.get('SCALE', '1'))); sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('THREADS', '4'))
sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = .35
B = os.environ.get('BORDER')
if B: b = list(map(float, B.split(','))); sc.render.use_border = True; sc.render.use_crop_to_border = True; sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = b
print('built', round(time.time() - T0, 1), flush=True); sc.render.filepath = OUT; sc.render.image_settings.file_format = 'WEBP' if OUT.endswith('.webp') else 'PNG'; sc.render.image_settings.quality = 84; bpy.ops.render.render(write_still=True); print('done', round(time.time() - T0, 1), flush=True)
