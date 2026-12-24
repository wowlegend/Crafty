"""From a sculpted field to a light, clean mesh: sparse surface nets, Blender's decimator, then every vertex put back
on the true surface with the surface's own normal, so a few hundred triangles shade as smoothly as the clay did."""
import bpy
import numpy as np

BLOCK = 8


def _net(shell):
    h = shell.voxel
    lo, hi = shell.bounds()
    lo = lo - 3 * h
    n = np.ceil((hi - lo + 3 * h) / h).astype(int) + 1
    n = ((n + BLOCK - 1) // BLOCK) * BLOCK
    # Which blocks the surface can cross: the field at a block's heart is within reach of its corners.
    bn = n // BLOCK
    bi = np.stack(np.meshgrid(*[np.arange(k) for k in bn], indexing='ij'), -1).reshape(-1, 3)
    mid = lo + (bi * BLOCK + (BLOCK - 1) / 2) * h
    reach = BLOCK * h * 0.5 * np.sqrt(3) * 2.4 + 0.03
    d = np.concatenate([shell.field(mid[i:i + 60000]) for i in range(0, len(mid), 60000)])
    live = bi[np.abs(d) < reach]
    vol = np.ones(tuple(n), dtype=np.float32)
    sign = d.reshape(tuple(bn))
    vol *= np.kron(np.where(sign < 0, -1, 1), np.ones((BLOCK,) * 3)).astype(np.float32)
    off = np.stack(np.meshgrid(*[np.arange(BLOCK)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for i in range(0, len(live), 300):
        idx = (live[i:i + 300, None] * BLOCK + off[None]).reshape(-1, 3)
        vol[idx[:, 0], idx[:, 1], idx[:, 2]] = shell.field(lo + idx * h)
    s = vol < 0
    if s[0].any() or s[-1].any() or s[:, 0].any() or s[:, -1].any() or s[:, :, 0].any() or s[:, :, -1].any():
        raise ValueError(f'{shell.name}: the surface leaves its box')
    # A cell holds a vertex where its eight corners disagree: the mean of its edges' crossings.
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    count = sum(s[a:n[0] - 1 + a, b:n[1] - 1 + b, c:n[2] - 1 + c].astype(np.int8) for a, b, c in corners)
    cells = np.argwhere((count > 0) & (count < 8))
    val = np.stack([vol[cells[:, 0] + a, cells[:, 1] + b, cells[:, 2] + c] for a, b, c in corners], 1)
    acc, hits = np.zeros((len(cells), 3)), np.zeros(len(cells))
    for i, ca in enumerate(corners):
        for j, cb in enumerate(corners):
            if j <= i or sum(x != y for x, y in zip(ca, cb)) != 1:
                continue
            va, vb = val[:, i], val[:, j]
            cross = (va < 0) != (vb < 0)
            t = np.where(cross, va / np.where(cross, va - vb, 1), 0)[:, None]
            acc += np.where(cross[:, None], np.array(ca) + t * (np.array(cb) - np.array(ca)), 0)
            hits += cross
    verts = lo + (cells + acc / hits[:, None]) * h
    where = np.full(tuple(n), -1, dtype=np.int64)
    where[cells[:, 0], cells[:, 1], cells[:, 2]] = np.arange(len(cells))
    quads = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        e = np.eye(3, dtype=int)
        a = s.take(range(0, n[ax] - 1), ax)
        b = s.take(range(1, n[ax]), ax)
        at = np.argwhere(a != b)
        at = at[(at[:, u] > 0) & (at[:, v] > 0)]
        flip = a[at[:, 0], at[:, 1], at[:, 2]]
        q = [where[tuple((at - du * e[u] - dv * e[v]).T)] for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1))]
        q = np.stack(q, 1)
        quads.append(np.where(flip[:, None], q, q[:, ::-1]))
    return verts, np.concatenate(quads)


def _decimate(verts, quads, tris, fine=None):
    """fine: which corners matter more than their shape says (an edge that is seen against something else)."""
    me = bpy.data.meshes.new('clay')
    me.from_pydata(verts.tolist(), [], quads.tolist())
    ob = bpy.data.objects.new('clay', me)
    bpy.context.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = min(1.0, tris / (2 * len(quads)))
    mod.use_collapse_triangulate = True
    if fine is not None and fine.any():
        g = ob.vertex_groups.new(name='less')
        g.add(np.nonzero(~fine)[0].tolist(), 1.0, 'REPLACE')
        g.add(np.nonzero(fine)[0].tolist(), 0.5, 'REPLACE')
        mod.vertex_group, mod.vertex_group_factor = 'less', 1.0
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    v = np.empty(len(out.vertices) * 3)
    out.vertices.foreach_get('co', v)
    out.calc_loop_triangles()
    t = np.empty(len(out.loop_triangles) * 3, dtype=np.int32)
    out.loop_triangles.foreach_get('vertices', t)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return v.reshape(-1, 3), t.reshape(-1, 3)


def surface(shell):
    """(positions, normals, triangles) of a shell."""
    if hasattr(shell, 'cloth'):  # a garment brings its own mesh (drape.py)
        return shell.cloth()
    v, q = _net(shell)
    v, t = _decimate(v, q, shell.tris)
    for _ in range(3):
        n, g = shell.normal(v)
        step = np.clip(shell.field(v) / np.maximum(g, 0.3), -shell.voxel, shell.voxel)
        v = v - n * step[:, None] * 0.9
    n, _ = shell.normal(v, shell.voxel * 0.6)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    fn = np.cross(b - a, c - a)
    if (np.einsum('ij,ij->i', fn, n[t].mean(1)) < 0).mean() > 0.5:
        t = t[:, ::-1]
        fn = -fn
    t = t[np.linalg.norm(fn, axis=1) > 1e-10]
    return v, n, t


def scene_field(shells, p):
    d = np.full(len(p), 1e3)
    for s in shells:
        d = np.minimum(d, s.field(p))
    return d


COOL = np.array([0.55, 0.62, 1.0])
WARM = np.array([1.0, 0.965, 0.90])


def paint(shell, shells, v, n, colour, size):
    """The painter's light, baked into the vertex colours: contact shade where forms meet, a warm crown, a cool foot and
    a lighter worn edge where the clay turns sharply."""
    occ = np.zeros(len(v))
    total = 0
    solid = [s for s in shells if s.kind != 'glow']
    for k, w in ((0.018, 1.0), (0.05, 0.9), (0.12, 0.7), (0.25, 0.4)):
        h = k * size
        occ += w * np.clip((h - scene_field(solid, v + n * h)) / h, 0, 1)
        total += w
    ao = np.clip(1 - 1.15 * shell.ao * occ / total, 0.25, 1)[:, None]
    e = 0.02 * size
    ring = np.mean([shell.field(v + e * d) for d in np.vstack([np.eye(3), -np.eye(3)])], 0) / e
    edge = np.clip(ring * 1.6, -0.35, 0.5)[:, None] * shell.light
    up = (n[:, 1:2] * 0.5 + 0.5)
    out = colour * (0.86 + 0.24 * up) * (1 + edge * 0.55)
    out = out * (WARM * up + (1 - up)) if shell.light else out
    # Shade is a hue, not a black: occluded clay sinks toward a deeper, cooler, richer version of itself.
    grey = colour.mean(1, keepdims=True)
    deep = (colour * 0.8 + grey * 0.2) * (0.55 + 0.45 * COOL) * 0.42
    out = deep + (out - deep) * ao
    return np.clip(toned(out), 0, 1)


def toned(c):
    """The colour that the game's Neutral tone map (Khronos PBR Neutral, a 4% toe taken off every channel) shows as c."""
    m = c.min(1, keepdims=True)
    toe = np.where(m < 0.04, np.sqrt(np.maximum(m, 0) / 6.25) - m, 0.04)
    return c + toe
