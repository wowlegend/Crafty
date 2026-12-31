"""The realistic build: a smooth, denser body with its fine detail in textures, all read from the same clay.

    python bake.py <who> <out.glb> [--size 2048] [--tris 24000]

build.py's models carry colour in their vertices. Here every texel is put back on the sculpted surface and asked for the
surface's own normal, its paint, and the relief of what it is made of (matter.py), so nothing is lost between a high mesh and a
low one. The character's file says what its paint is made of, `MATTER = {'#9EBEB2': 'stone', ...}` with '*' for the rest, and
`grain(p)` which way its fur, hair or grain runs, and
`FINE = {'head': 0.5}` which shells wear their detail smaller. `DEPTH = 0.4`: how much darker the hairs of a coat are than its skin (1, less on a pale one). `COAT_EVEN = True`: on the whole as light as its skin. `APART = True`: what glows stays a mesh of its own, in vertex
colour, for the game to light (the hands' stones, a blade's fire). `DYED = ('tunic',)`: the shells whose cloth the game dyes; their
vertices carry a colour with no alpha. `PARTS = {'hair': ('hair', 'scalp')}`: what else of a hero the player gives a colour, each part with
an alpha of its own (PART below; src/render/heroBody.tsx reads them).

The normal map's basis is the one three.js derives from the UVs when a mesh has no tangents."""
import argparse
import importlib
import io
import itertools
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cast')]
import numpy as np  # noqa: E402

from sdf import srgb  # noqa: E402

CH = None  # the worker's own copy of the character
KINDS = ('body', 'face', 'crust', 'glow')
HEAD = ('head', 'jaw', 'neck', 'eyes', 'brow', 'ear_L', 'ear_R', 'muzzle')
FAR = 3000  # triangles of the copy drawn from afar and into the shadow map


class Of:
    """Which material a painted colour is."""

    def __init__(self, table):
        import matter
        self.names = sorted(set(matter.TABLE))
        self.rest = table.get('*', 'stone')
        self.by = {tuple(np.round(srgb(c), 4)): m for c, m in table.items() if c != '*'}

    def nearest(self, colour):
        """For a shell that paints itself: each point is what the declared colour nearest its own is made of."""
        out = np.zeros((len(colour), len(self.names)))
        if not self.by:
            out[:, self.names.index(self.rest)] = 1
            return out
        d = ((np.sqrt(colour)[:, None] - np.sqrt(np.array(list(self.by)))[None]) ** 2).sum(2)
        w = np.exp(-(d - d.min(1, keepdims=True)) / 0.002)
        w /= w.sum(1, keepdims=True)
        for j, m in enumerate(self.by.values()):
            out[:, self.names.index(m)] += w[:, j]
        return out

    def __call__(self, colour, shell):
        # What a face is painted with and nobody listed (a paler brow, a shaved jaw) is skin: as 'wet' it shone like an eye.
        name = self.by.get(tuple(np.round(colour, 4))) or ('skin' if shell.name == 'head' else self.rest)
        return self.names.index(name)


def _made(cast):
    """BAKE_ONLY=head,eyes,hair: those shells alone, for a quick look."""
    ch, only = cast.make(), os.environ.get('BAKE_ONLY')
    if only:
        ch.shells = [s for s in ch.shells if s.name in only.split(',')]
    return ch


def _load(who, tris, fine):
    global CH
    sys.path[:] = [p for p in sys.path if 'scripts/modules' not in p]  # the parent's Blender left its own bpy ahead of ours
    import mesh  # noqa: F401  (Blender comes up once a worker)
    import human
    human.THREADS[0] = 1
    cast = importlib.import_module(who)
    CH = _made(cast)
    CH.matter, CH.lie, CH.fine = getattr(cast, 'MATTER', {}), getattr(cast, 'grain', None), getattr(cast, 'FINE', {})
    total = sum(s.tris for s in CH.shells if s.kind in KINDS)
    for s in CH.shells:
        if s.kind in KINDS:
            s.tris = int(s.tris * tris / total * (2 if s.kind == 'glow' else 1))
            s.voxel *= fine


# What a surface does with light beside mirroring it, a corner's worth at a time (src/render/bodyLight.ts): blood under skin, the nap of cloth, the sheen along a hair.
LIVES = {'skin': 0, 'flesh': 0, 'cloth': 1, 'wool': 1}


def lives(M, names):
    out = np.zeros((len(M), 4))
    for j, n in enumerate(names):
        if n in LIVES:
            out[:, LIVES[n]] += M[:, j]
    return out


def carved(s):
    """Clay, whose field can be asked anything anywhere; the other kind is a mesh made by hand (cast/_made.py Made)."""
    return any(o[0] == 'add' for o in s.ops) and not hasattr(s, 'mesh')


def rounder(v, n, t, *more):
    """Each triangle as four, the new points lifted onto the curve the normals describe: a hand-made mesh with twice the edges."""
    e = np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    pair, at = np.unique(e, axis=0, return_inverse=True)
    a, b = pair.T
    mid = (v[a] + v[b]) / 2
    pa = mid - ((mid - v[a]) * n[a]).sum(1, keepdims=True) * n[a]
    pb = mid - ((mid - v[b]) * n[b]).sum(1, keepdims=True) * n[b]
    mn = n[a] + n[b]
    k = len(t)
    x, y, z = (at.ravel()[i * k:(i + 1) * k] + len(v) for i in range(3))
    A, B, C = t.T
    tri = np.vstack([np.stack(q, 1) for q in ((A, x, z), (x, B, y), (z, y, C), (x, y, z))])
    return (np.vstack([v, mid * 0.25 + (pa + pb) * 0.375]), np.vstack([n, mn / np.maximum(np.linalg.norm(mn, axis=1, keepdims=True), 1e-9)]), tri,
            *(np.vstack([m, (m[a] + m[b]) / 2]) for m in more))


def _surface(i):
    import mesh
    from build import quantize_weights
    s = CH.shells[i]
    if s.kind == 'fur':
        v, n, uv, c, W, t = s.grow(CH.rig.names)
        j, w = quantize_weights(W)
        return i, v, n, t, c, None, uv, j, w, 0, np.tile([0, 0, getattr(s, 'gleam', 0.35), 0], (len(v), 1))
    t0 = time.time()
    v, n, t = mesh.surface(s)
    c, W = s.attributes(v, CH.rig.names)
    if not carved(s) and not getattr(s, 'crisp', False):
        v, n, t, c, W = rounder(v, n, t, c, W)
    size = CH.size
    solid = [x for x in CH.shells if x.kind in ('body', 'face', 'crust')]
    if s.kind == 'glow':
        j, w = quantize_weights(W)
        return i, v, n, t, c, np.ones(len(v)), np.zeros(len(v)), j, w, 0, np.zeros((len(v), 4))
    occ = sum(w * np.clip((k * size - mesh.scene_field(solid, v + n * k * size)) / (k * size), 0, 1) for k, w in ((0.02, 1.0), (0.06, 0.9), (0.14, 0.7), (0.30, 0.5))) / 3.1
    e = 0.018 * size
    ring = np.mean([s.field(v + e * d) for d in np.vstack([np.eye(3), -np.eye(3)])], 0) / e
    j, w = quantize_weights(W)
    of = Of(CH.matter)
    alive = lives(s.matter(v, of) if carved(s) else of.nearest(np.clip(c, 0, 1)), of.names)
    return i, v, n, t, np.clip(c, 0, 1), np.clip(1 - 1.1 * s.ao * occ, 0.15, 1), np.clip(ring * 1.6, -0.4, 0.6), j, w, time.time() - t0, alive


def along(s, p, N, reach=0.012):
    """The way each form runs: along a lock, a horn or a limb, the way its surface bends least; downward where it is flat."""
    e = reach * CH.size
    down = np.tile([0.0, -1.0, -0.15], (len(p), 1))
    a = down - (down * N).sum(1, keepdims=True) * N
    thin = np.linalg.norm(a, axis=1) < 0.2
    a[thin] = np.cross(N[thin], [1.0, 0, 0])
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(N, a)
    na, nb = s.normal(p + e * a, e * 0.7)[0] - N, s.normal(p + e * b, e * 0.7)[0] - N
    aa, bb, ab = (na * a).sum(1), (nb * b).sum(1), 0.5 * ((na * b).sum(1) + (nb * a).sum(1))
    # The bend's own axes: the one of least bend.
    ang = 0.5 * np.arctan2(2 * ab, aa - bb)
    u = np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b
    v = np.cos(ang + np.pi / 2)[:, None] * a + np.sin(ang + np.pi / 2)[:, None] * b
    bend = lambda d: np.abs(aa * (d * a).sum(1) ** 2 + bb * (d * b).sum(1) ** 2 + 2 * ab * (d * a).sum(1) * (d * b).sum(1))  # noqa: E731
    ku, kv = bend(u), bend(v)
    f = np.where((ku < kv)[:, None], u, v)
    f *= np.where((f * a).sum(1) < 0, -1, 1)[:, None]
    sure = np.clip(np.abs(ku - kv) * 6, 0, 1)[:, None]
    return f * sure + a * (1 - sure)


def _texels(job):
    """What each texel of shell i is: (normal, albedo, rough, metal, cavity)."""
    import matter
    i, p, n, ao, wear, texel, colour = job
    s, of = CH.shells[i], Of(CH.matter)
    p = p.astype(float)
    if s.kind == 'glow':
        one = np.ones(len(p), np.float32)
        return n, (s.attributes(p, CH.rig.names)[0] if carved(s) else colour).astype(np.float32), one * 0.5, one * 0, one * 0, None
    if carved(s):
        for _ in range(2):
            N, g = s.normal(p, max(texel, 1e-4))
            p = p - N * np.clip(s.field(p) / np.maximum(g, 0.3), -s.voxel, s.voxel)[:, None]
        N, g = s.normal(p, max(texel * 1.5, 2e-4))
        bad = (g < 0.2) | ((N * n).sum(1) < 0.2)
        N[bad] = n[bad]
        colour, _ = s.attributes(p, CH.rig.names)
        M = s.matter(p, of)
    else:
        N, colour = n.astype(float), colour.astype(float)
        M = of.nearest(np.clip(colour, 0, 1))
    f = matter.tangent(N, CH.lie(p) if CH.lie else s.lay(p) if hasattr(s, 'lay') else along(s, p, N) if carved(s) else np.tile([0.0, -1.0, -0.15], (len(p), 1)))
    slope, tint = np.zeros_like(p), np.zeros_like(p)
    rough, metal, cav = np.zeros(len(p)), np.zeros(len(p)), np.zeros(len(p))
    for m, name in enumerate(of.names):
        at = M[:, m] > 0.01
        if not at.any():
            continue
        w = M[at, m]
        sub = matter.Sample(p[at], N[at], colour[at], f[at], CH.size * CH.fine.get(s.name, CH.fine.get('*', 1)))
        g, t, r, mt, c = matter.sample(name, sub, max(texel, 2e-4))
        slope[at] += w[:, None] * g
        tint[at] += w[:, None] * t
        rough[at] += w * r
        metal[at] += w * mt
        cav[at] += w * c
    slope -= (slope * N).sum(1, keepdims=True) * N
    out = N - slope
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    # Edges are worn lighter; hollows keep a deeper, richer version of their own colour, not grey.
    albedo = colour * tint * (1 + 0.45 * np.clip(wear, -0.3, 0.6))[:, None]
    shade = (0.55 + 0.45 * ao)[:, None]
    albedo = albedo * shade + (1 - shade) * albedo * albedo * 0.6
    return out.astype(np.float32), np.clip(albedo, 0.004, 0.95).astype(np.float32), rough.astype(np.float32), metal.astype(np.float32), cav.astype(np.float32), s.burn(p).astype(np.float32) if hasattr(s, 'burn') else None


def raster(uv, tri, size):
    """(pixel index, triangle, barycentric) of every texel a triangle covers, and half a texel round it."""
    px, tr, ba = [], [], []
    P = uv * size - 0.5
    for t, (a, b, c) in enumerate(tri):
        A, B, C = P[a], P[b], P[c]
        x0, y0 = np.floor(np.minimum(np.minimum(A, B), C)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(A, B), C)).astype(int)
        d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])
        if abs(d) < 1e-9:
            continue
        X, Y = np.meshgrid(np.arange(max(x0, 0), min(x1, size - 1) + 1), np.arange(max(y0, 0), min(y1, size - 1) + 1))
        X, Y = X.ravel(), Y.ravel()
        v = ((X - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (Y - A[1])) / d
        w = ((B[0] - A[0]) * (Y - A[1]) - (X - A[0]) * (B[1] - A[1])) / d
        u = 1 - v - w
        slack = 0.75 * np.array([np.linalg.norm(C - B), np.linalg.norm(A - C), np.linalg.norm(B - A)]) / abs(d)
        on = (u > -slack[0]) & (v > -slack[1]) & (w > -slack[2])
        px.append(Y[on] * size + X[on])
        tr.append(np.full(on.sum(), t))
        ba.append(np.stack([u[on], v[on], w[on]], 1))
    px, tr, ba = np.concatenate(px), np.concatenate(tr), np.concatenate(ba)
    # Where two triangles claim a texel, the one it is most inside keeps it.
    order = np.lexsort((-ba.min(1), px))
    first = np.r_[True, px[order][1:] != px[order][:-1]]
    keep = order[first]
    return px[keep], tr[keep], np.clip(ba[keep], 0, 1) / np.clip(ba[keep], 0, 1).sum(1, keepdims=True)


def lighter(m, tri, most, target):
    """The triangles in the order a GPU likes, and a copy of about `target` of them on the same vertices. Eyes and embers
    (`lock` 1) are kept whole: they are what shows at night, and small enough for the pruning to take. So is what is too fine to lose an
    edge (3, a cord on a cloak), and the copy goes without it."""
    import meshoptimizer as mo
    v = m['v'].astype(np.float32).copy(order='C')
    idx = tri.astype(np.uint32).ravel()
    near = np.zeros_like(idx)
    mo.optimize_vertex_cache(near, idx)
    attr = np.hstack([m['n'], m['uv']]).astype(np.float32).copy(order='C')
    # The package leaves this call's C types undeclared, so its own wrapper refuses a float.
    from ctypes import c_float, c_size_t, c_uint, c_void_p
    from meshoptimizer._loader import lib
    call = lib.meshopt_simplifyWithAttributes
    call.restype = c_size_t
    call.argtypes = [c_void_p, c_void_p, c_size_t, c_void_p, c_size_t, c_size_t, c_void_p, c_size_t, c_void_p, c_size_t, c_void_p, c_size_t, c_float, c_uint, c_void_p]
    lock = m.pop('lock').astype(np.uint8)
    weights = np.array([0.4, 0.4, 0.4, 0.2, 0.2], np.float32)

    def fewer(src, count, error, prune=True):
        dst = np.zeros_like(src)
        n = call(dst.ctypes.data, src.ctypes.data, len(src), v.ctypes.data, len(v), 12, attr.ctypes.data, 20, weights.ctypes.data, 5, None, count * 3, error, mo.SIMPLIFY_PRUNE if prune else 0, None)
        return dst[:n].copy()

    def welded(src, count, error):
        """For a body in so many small charts (ribs, rags, shards) that its seams hold it up: they are sewn shut first. A face left lying
        across two charts gets corners of its own, all three on one spot of the sheet: the colour it had there."""
        nonlocal v
        _, rep, inv = np.unique(np.round(v, 5), axis=0, return_index=True, return_inverse=True)
        inv = inv.ravel()
        one, pv, none, dst = inv[src].astype(np.uint32), v[rep].copy(order='C'), np.zeros((len(rep), 5), np.float32), np.zeros_like(src)
        n = call(dst.ctypes.data, one.ctypes.data, len(one), pv.ctypes.data, len(pv), 12, none.ctypes.data, 20, weights.ctypes.data, 5, None, count * 3, error, mo.SIMPLIFY_PRUNE, None)
        order, start, uv = np.argsort(inv, kind='stable'), np.r_[0, np.cumsum(np.bincount(inv))], m['uv']
        wide = lambda c: max(np.abs(uv[c[i]] - uv[c[i - 1]]).sum() for i in range(3))  # noqa: E731
        out, own = [], []
        for t in dst[:n].reshape(-1, 3):
            best = min(itertools.product(*(order[start[a]:start[a + 1]][:6] for a in t)), key=wide)
            if wide(best) > 0.10:
                own.append(best)
                best = np.arange(3) + len(v) + 3 * (len(own) - 1)
            out.append(best)
        if own:
            own = np.array(own).ravel()
            for a in m:
                m[a] = np.concatenate([m[a], np.repeat(m[a][own[::3]], 3, 0) if a == 'uv' else m[a][own]])
            v = m['v'].astype(np.float32).copy(order='C')
        return np.array(out, np.uint32).ravel()
    kind = lock[near.reshape(-1, 3)[:, 0]]
    whole = kind == 1
    near, kept = near.reshape(-1, 3)[~whole].ravel(), near.reshape(-1, 3)[whole].ravel()
    sewn, near = near.reshape(-1, 3)[lock[near.reshape(-1, 3)[:, 0]] == 3].ravel(), near.reshape(-1, 3)[lock[near.reshape(-1, 3)[:, 0]] != 3].ravel()
    if len(near) > most * 3.3:  # hand-made parts come with more edges than their share
        near = fewer(near, most, 0.01)
    edge = lock[near.reshape(-1, 3)[:, 0]] == 2
    main, bits = near.reshape(-1, 3)[~edge].ravel(), near.reshape(-1, 3)[edge].ravel()
    far, bits = fewer(main, target, 0.08), [fewer(bits, target // 4, 0.05, False)] if len(bits) else []
    if len(far) > target * 3 * 1.4:
        far = welded(main, target, 0.05)
    far = np.concatenate([far, *bits, kept])
    near = np.concatenate([near, kept, sewn])
    out = np.zeros_like(far)
    mo.optimize_vertex_cache(out, far)
    used = np.unique(np.concatenate([near, out]))
    near, out = np.searchsorted(used, near), np.searchsorted(used, out)
    for a in m:
        m[a] = m[a][used]
    return near.reshape(-1, 3), out.reshape(-1, 3)


def webp(img, quality, lossless=False):
    from PIL import Image
    b = io.BytesIO()
    Image.fromarray(img).save(b, 'WEBP', quality=quality, method=6, lossless=lossless, exact=True)
    return b.getvalue()


# What of a hero takes a colour, and the alpha its vertices are known by: 0 what DYED names, 1 what stays as it was painted.
PART = {'skin': 0.2, 'hair': 0.4, 'second': 0.6, 'legs': 0.8, 'leather': 0.9}
TRIM = 0.15  # how far from the rest of its shell a thing's hue lies that is no part of it, as shares of red, green and blue


def bake(who, out, size=2048, tris=24000, fine=0.62, quality=(82, 88, 80), maps=None):
    import xatlas

    import glb
    from build import SUFFIX, played
    t0 = time.time()
    cast = importlib.import_module(who)
    ch, apart = _made(cast), getattr(cast, 'APART', False)
    dyed = dict.fromkeys(getattr(cast, 'DYED', ()), 0) | {name: PART[part] for part, names in getattr(cast, 'PARTS', {}).items() for name in names}
    with ProcessPoolExecutor(4, get_context('spawn'), _load, (who, tris, fine)) as pool:
        got = sorted(pool.map(_surface, range(len(ch.shells))), key=lambda r: r[0])
        print(f'  clay {time.time() - t0:.0f}s, {sum(len(g[3]) for g in got)} triangles')
        lamps = [g for g in got if apart and ch.shells[g[0]].kind == 'glow']
        skin = [g for g in got if ch.shells[g[0]].kind in KINDS and not (apart and ch.shells[g[0]].kind == 'glow')]
        atlas = xatlas.Atlas()
        for g in skin:
            # Heads are what players look at: their charts get more of the sheet, and a person's face and eyes the most.
            near_face = np.isin(np.array(ch.rig.names)[g[7][np.arange(len(g[7])), g[8].argmax(1)]], HEAD).mean() > 0.5
            face, share = ch.shells[g[0]].name in ('head', 'eyes'), getattr(cast, 'FACE_SHARE', None)
            part = getattr(cast, 'SHARES', {}).get(ch.shells[g[0]].name, 1)  # a cloak's plain weave needs less than its size asks for
            atlas.add_mesh((g[1] * part * (share if share and face else (1.2 if share else 1.75) if near_face else 1)).astype(np.float32), g[3].astype(np.uint32), g[2].astype(np.float32))
        coats = [g for g in got if ch.shells[g[0]].kind == 'fur']
        if coats:  # the strand picture's own square on the sheet
            side = getattr(cast, 'COAT_SHARE', 0.34) * np.sqrt(sum(np.linalg.norm(np.cross(g[1][g[3][:, 1]] - g[1][g[3][:, 0]], g[1][g[3][:, 2]] - g[1][g[3][:, 0]]), axis=1).sum() / 2 for g in skin))
            square = np.array([[0, 0, 0], [side, 0, 0], [side, side, 0], [0, side, 0]], np.float32)
            atlas.add_mesh(square, np.array([[0, 1, 2], [0, 2, 3]], np.uint32), np.tile(np.float32([0, 0, 1]), (4, 1)))
        co, po = xatlas.ChartOptions(), xatlas.PackOptions()
        co.max_cost, co.normal_deviation_weight, co.normal_seam_weight = getattr(cast, 'CHARTS', (4.0, 1.0, 1.0))
        po.resolution, po.padding, po.bilinear, po.blockAlign = size, 3, True, False
        atlas.generate(co, po)
        W, H = atlas.width, atlas.height
        print(f'  uv {time.time() - t0:.0f}s, {atlas.chart_count} charts, {atlas.utilization * 100:.0f}% used, {W}x{H}')
        fit = max(W, H)
        jobs, back, pieces, glows = [], [], [], []
        for k, g in enumerate(skin):
            vm, ti, uv = atlas[k]
            uv = uv * np.array([W, H]) / fit
            i, v, n, ao, wear = g[0], g[1][vm], g[2][vm], g[5][vm], g[6][vm]
            pieces.append((g, vm, ti, uv))
            px, tr, ba = raster(uv, ti, size)
            f = ti[tr]
            P = np.einsum('ij,ijk->ik', ba, v[f])
            N = np.einsum('ij,ijk->ik', ba, n[f])
            N /= np.linalg.norm(N, axis=1, keepdims=True)
            hue = None if carved(ch.shells[i]) else np.einsum('ij,ijk->ik', ba, g[4][vm][f]).astype(np.float32)
            A, E = (ba * ao[f]).sum(1), (ba * wear[f]).sum(1)
            a, b, c = v[ti[:, 0]], v[ti[:, 1]], v[ti[:, 2]]
            du, dv = uv[ti[:, 1]] - uv[ti[:, 0]], uv[ti[:, 2]] - uv[ti[:, 0]]
            fn = np.cross(b - a, c - a)
            l2 = np.maximum((fn * fn).sum(1, keepdims=True), 1e-20)
            # The gradients of u and v over each triangle: the basis three works out from the screen's derivatives.
            gb, gc = np.cross(c - a, fn) / l2, np.cross(fn, b - a) / l2
            U, Vv = gb * du[:, :1] + gc * dv[:, :1], gb * du[:, 1:] + gc * dv[:, 1:]
            texel = 1 / size / max(np.median(np.linalg.norm(U, axis=1)), 1e-9)
            for q in range(0, len(px), 60000):
                r = slice(q, q + 60000)
                glows.append(np.full(len(px[r]), ch.shells[i].kind == 'glow'))
                jobs.append((i, P[r].astype(np.float32), N[r].astype(np.float32), A[r], E[r], texel, None if hue is None else hue[r]))
                back.append((px[r], tr[r], N[r], A[r], U, Vv))
        img = {'alpha': np.ones((size * size, 1), np.float32), 'albedo': np.zeros((size * size, 3), np.float32), 'normal': np.tile(np.float32([0, 0, 1]), (size * size, 1)), 'orm': np.tile(np.float32([1, 0.9, 0]), (size * size, 1))}
        full, lit = np.zeros(size * size, bool), np.zeros((size * size, 3), np.float32)
        for (px, tr, N, A, U, Vv), (nn, al, ro, me, cav, fire), glows_ in zip(back, pool.map(_texels, jobs), glows):
            if glows_[0]:
                lit[px] = al
                al = al * 0.25
            elif fire is not None:  # a surface with a fire in its cracks
                lit[px] = fire
                al = al * (1 - 0.92 * np.clip(fire.max(1, keepdims=True) * 1.6, 0, 1))
            T, B = U[tr], Vv[tr]
            T, B = T - (T * N).sum(1, keepdims=True) * N, B - (B * N).sum(1, keepdims=True) * N
            m = np.sqrt(np.maximum((T * T).sum(1), (B * B).sum(1)))[:, None] + 1e-12
            T, B = T / m, B / m
            # nn = x T + y B + z N, T and B square to N but not quite to each other.
            tt, bb, tb = (T * T).sum(1), (B * B).sum(1), (T * B).sum(1)
            x, y = (nn * T).sum(1), (nn * B).sum(1)
            det = np.maximum(tt * bb - tb * tb, 1e-6)
            tx = np.stack([(x * bb - y * tb) / det, (y * tt - x * tb) / det, np.maximum((nn * N).sum(1), 0.05)], 1)
            tx[:, 1] *= -1  # glTF's green points up the picture; three turns it back
            tx /= np.linalg.norm(tx, axis=1, keepdims=True)
            img['normal'][px] = np.where(np.isfinite(tx).all(1, keepdims=True), tx, [0, 0, 1])  # a sliver of a triangle has no basis
            img['albedo'][px] = np.nan_to_num(al, nan=0.2)
            if glows_[0]:
                img['normal'][px] = [0, 0, 1]
            img['orm'][px] = np.stack([A * (1 - 0.45 * cav), ro, me], 1)
            full[px] = True
    if coats:
        import fur
        vm, ti, uv = atlas[len(skin)]
        uv = uv * np.array([W, H]) / fit
        px, tr, ba = raster(uv, ti, size)
        st = np.einsum('ij,ijk->ik', ba, (square[vm][:, :2] / side)[ti[tr]])
        a, light, slope = fur.sheet(1024, **getattr(cast, 'STRANDS', {}))
        light = 1 - getattr(cast, 'DEPTH', 1.0) * (1 - light)
        even = light[a > 0.5].mean() if getattr(cast, 'COAT_EVEN', False) else 1  # a hair is darker than what it is painted, and beside bare skin it would be a grey speck
        r, q = np.clip((st[:, 1] * 1024).astype(int), 0, 1023), np.clip((st[:, 0] * 1024).astype(int), 0, 1023)
        img['alpha'][px, 0], img['albedo'][px] = a[r, q], light[r, q, None]
        img['orm'][px], full[px] = [getattr(cast, 'COAT_OPEN', 1.0), getattr(cast, 'COAT_ROUGH', 0.82), 0], True
        corner = [uv[np.nonzero((square[vm][:, :2] == square[k, :2]).all(1))[0][0]] for k in (0, 1, 3)]
        across = (corner[1] - corner[0]) / np.linalg.norm(corner[1] - corner[0]) * [1, -1]  # the square may lie on its side; and glTF's green points up
        bump = np.concatenate([slope[r, q, None] * 0.75 * across, np.ones((len(r), 1))], 1)
        img['normal'][px] = bump / np.linalg.norm(bump, axis=1, keepdims=True)
    print(f'  texels {time.time() - t0:.0f}s, {full.mean() * 100:.0f}% of the sheet')
    from scipy.ndimage import distance_transform_edt
    near = distance_transform_edt(~full.reshape(size, size), return_distances=False, return_indices=True)
    near = (near[0] * size + near[1]).ravel()
    enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0.0031308) ** (1 / 2.4) - 0.055)  # noqa: E731
    byte = lambda a: np.round(np.clip(a[near].reshape(size, size, 3), 0, 1) * 255).astype(np.uint8)  # noqa: E731
    pics = {'albedo': byte(enc(img['albedo'])), 'normal': byte(img['normal'] * 0.5 + 0.5), 'orm': byte(img['orm'])}
    glow = lit.max(1) > 0
    if glow.any():  # what glows, on a sheet a quarter as wide (or GLOW_FINE of one): soft light, and black everywhere else
        mean = lit[glow].mean(0) @ [0.2126, 0.7152, 0.0722]
        near2 = distance_transform_edt(~glow.reshape(size, size), return_distances=False, return_indices=True)
        reach = distance_transform_edt(~glow.reshape(size, size)) < 4
        spread = np.where(reach[..., None], lit.reshape(size, size, 3)[near2[0], near2[1]], 0)
        k = getattr(cast, 'GLOW_FINE', 4)
        spread = spread.reshape(size // k, k, size // k, k, 3).mean((1, 3))
        pics['glow'] = np.round(np.clip(enc(spread), 0, 1) * 255).astype(np.uint8)
    if coats:
        cut = np.round(np.clip(img['alpha'], 0, 1).reshape(size, size, 1) * 255).astype(np.uint8)
        pics['albedo'] = np.concatenate([pics['albedo'], cut], 2)
    if maps:
        from PIL import Image
        for name, a in pics.items():
            Image.fromarray(a).save(f'{maps}-{name}.png')
    files = {n: webp(pics[n], q) for n, q in zip(('albedo', 'normal', 'orm', 'glow'), (*getattr(cast, 'QUALITY', quality), 80)) if n in pics}
    # The file.
    k, up = ch.scale, np.array([0, ch.lift, 0])
    parts = {}
    if dyed:
        from scipy.ndimage import uniform_filter
        seen = uniform_filter(img['albedo'][near].reshape(size, size, 3), (5, 5, 1))
    for g, vm, ti, uv in pieces:
        parts.setdefault('crust' if ch.shells[g[0]].kind == 'crust' else 'body', []).append({'v': g[1][vm], 'n': g[2][vm], 'uv': uv, 'j': g[7][vm], 'w': g[8][vm], 'm': g[10][vm], 't': ti, 'lock': np.full(len(vm), 1 if ch.shells[g[0]].kind == 'glow' and len(ti) < 900 else 2 if ch.shells[g[0]].name in getattr(cast, 'FAR_KEEPS', ()) else 3 if getattr(ch.shells[g[0]], 'fine', False) else 0)})
        if dyed:
            c = np.tile([1.0, 1, 1, dyed.get(ch.shells[g[0]].name, 1)], (len(vm), 1))
            if c[0, 3] not in (0, 1, PART['skin']):  # a rivet, a hem or a buckle on it is of another colour and stays as it was painted
                x, y = (np.clip((uv[:, i] * size).astype(int), 0, size - 1) for i in (0, 1))
                hue = seen[y, x] / (seen[y, x].sum(1, keepdims=True) + 1e-6)
                c[np.linalg.norm(hue - np.median(hue, 0), axis=1) > TRIM, 3] = 1
                print(f'  {ch.shells[g[0]].name}: {(c[:, 3] == 1).mean() * 100:.0f}% keeps its own colour')
            parts['crust' if ch.shells[g[0]].kind == 'crust' else 'body'][-1]['c'] = c
    meshes = []
    for kind, ps in parts.items():
        base = np.cumsum([0] + [len(p['v']) for p in ps])
        m = {a: np.concatenate([p[a] for p in ps]) for a in ps[0] if a != 't'}
        m['v'] = m['v'] * k + up
        m['t'], m['far'] = lighter(m, np.concatenate([p['t'] + b for p, b in zip(ps, base)]), tris, getattr(cast, 'FAR_TRIS', FAR) if kind == 'body' else 700)
        if coats:
            m.setdefault('c', np.ones((len(m['v']), 4)))  # a hero's cloth has said already what its player dyes
            for g in coats:
                if getattr(ch.shells[g[0]], 'on', 'body') != kind:
                    continue
                b = len(m['v'])
                uv = corner[0] + g[6][:, :1] * (corner[1] - corner[0]) + g[6][:, 1:] * (corner[2] - corner[0])
                for a, x in (('v', g[1] * k + up), ('n', g[2]), ('uv', uv), ('j', g[7]), ('w', g[8]), ('m', g[10]), ('c', np.hstack([np.minimum(g[4] / even, 1), np.full((len(uv), 1), dyed.get(ch.shells[g[0]].name, 1.0))]))):
                    m[a] = np.concatenate([m[a], x])
                # Both faces, drawn one at a time: a double-sided material would light a lock's back as if it faced the skull.
                f = g[3]
                if ch.shells[g[0]].kind == 'fur' and getattr(ch.shells[g[0]], 'closed', False):  # a rope of hair has no inside to see
                    a, b_, c_ = (g[1][f[:, i]] for i in range(3))
                    both = np.where(((np.cross(b_ - a, c_ - a) * g[2][f].sum(1)).sum(1) < 0)[:, None], f[:, ::-1], f)
                elif getattr(ch.shells[g[0]], 'outer', False):  # it lies so close that nobody looks under it
                    both = f
                else:
                    both = np.vstack([f, f[:, ::-1]])
                m['t'] = np.concatenate([m['t'], both + b])
                if getattr(cast, 'FAR_KEEPS', ()) and hasattr(ch.shells[g[0]], 'steps') and ch.shells[g[0]].name not in ('brows', 'lashes'):  # a head of hair: a few of its locks, whole
                    m['far'] = np.concatenate([m['far'], both[(both.min(1) // ch.shells[g[0]].per) % (ch.shells[g[0]].far or getattr(cast, 'FAR_EVERY', 3 if ch.shells[g[0]].count < 500 else 7)) == 0] + b])
        meshes.append((ch.name + SUFFIX[kind], m))
    if lamps:
        base = np.cumsum([0] + [len(g[1]) for g in lamps])
        meshes.append((ch.name + '-glow', {'v': np.vstack([g[1] for g in lamps]) * k + up, 'n': np.vstack([g[2] for g in lamps]), 'j': np.vstack([g[7] for g in lamps]), 'w': np.vstack([g[8] for g in lamps]),
                       'c': np.vstack([np.hstack([g[4], np.ones((len(g[1]), 1))]) for g in lamps]), 't': np.vstack([g[3] + b for g, b in zip(lamps, base)])}))
    joints = [(n, p, ch.rig.pos[i] * k + up) for i, (n, p) in enumerate(zip(ch.rig.names, ch.rig.parent))]
    clips = [(name, times, rots, {j: m * k + (up if ch.rig.parent[j] < 0 else 0) for j, m in moves.items()}) for name, times, rots, moves in played(ch)]
    extras = dict(ch.extras)
    if ch.rig.springs:
        extras['springs'] = [[n, *map(float, s)] for n, *s in ch.rig.springs]
    if 'glow' in files:
        # The game lifts what glows until its mean colour blooms (render/CharacterBody.tsx). SHINE: by this much instead, for a body painted with hot and dim.
        extras['glow'] = round(1.375 / cast.SHINE if hasattr(cast, 'SHINE') else float(mean), 4)
    glb.write(out, ch.name, joints, meshes, clips, extras or None, textures=files, cut=bool(coats))
    print(f"{ch.name}: {sum(len(m['t']) for _, m in meshes)} triangles ({sum(len(m.get('far', ())) for _, m in meshes)} far), {sum(len(m['v']) for _, m in meshes)} vertices, maps "
          f"{'/'.join(str(len(f) // 1024) for f in files.values())} KB, file {os.path.getsize(out) // 1024} KB, {time.time() - t0:.0f}s")


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('who')
    a.add_argument('out')
    a.add_argument('--size', type=int, default=2048)
    a.add_argument('--tris', type=int, default=24000)
    a.add_argument('--maps')
    a = a.parse_args()
    bake(a.who, a.out, a.size, a.tris, maps=a.maps)
