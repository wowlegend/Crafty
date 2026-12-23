"""What stands on the hill: palms' trunks, boulders, planks, the barnacles in their three states, the crust over the crystals and
the crown's petals. Their pictures share the ground's sheet."""
import numpy as np

from kit import D, Part, blur, cavity, cells, grid_tris, lin, mix, noise, normals, patch, picture, ramp, shards, step, tap, unit
from land import BEACH, CLIFF, ROCK, TURN, MOSS, flat_lum, strip_uv
import land

BARK = [(0.0, '#4a3a2b'), (0.35, '#84705a'), (0.7, '#b9a68b'), (1.0, '#e0d3bb')]
WOOD = [(0.0, '#42301f'), (0.35, '#7d6247'), (0.7, '#b39a78'), (1.0, '#dccbaa')]
PLATE = [(0.0, '#8d8376'), (0.3, '#cfc5b4'), (0.65, '#f3ecdf'), (1.0, '#ffffff')]


def rects(atlas):
    """Where each small picture lies in the last strip."""
    y0, H, _ = atlas.strip['small']
    g, k = 4, atlas.W / 2048
    x, h = 0, H - 2 * g
    atlas.at = {}
    for key, w, part in (('bark', 430, 0), ('wood', 430, 1), ('barnacle', 420, None), ('crust', 620, None), ('petal', 520, None)):
        w = int(w * k)
        if part is None:
            atlas.at[key] = (x + g, y0 + g, w - 2 * g, h)
            x += w
        else:
            half = (h - 2 * g) // 2
            atlas.at[key] = (x + g, y0 + g + part * (half + 2 * g), w - 2 * g, half)
            x += w * part


def tube(path, radii, H, W, up=(0, 0, 1)):
    """Fine points of a bent round limb: rows go round it, columns along, facing out."""
    path = np.asarray(path, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    s = np.linspace(0, d[-1], W)
    from scipy.interpolate import CubicSpline
    C = CubicSpline(d, path)(s)
    T = unit(np.gradient(C, axis=0))
    u = unit(np.cross(np.broadcast_to(np.asarray(up, float), T.shape), T))
    v = np.cross(T, u)
    r = np.interp(s, d * 0 + np.linspace(0, d[-1], len(radii)) if len(radii) == len(d) else np.linspace(0, d[-1], len(radii)), radii)
    th = np.linspace(0, 2 * np.pi, H)[:, None, None]
    P = C[None] + (np.cos(th) * u[None] + np.sin(th) * v[None]) * r[None, :, None]
    return P, s, C, np.broadcast_to(np.cos(th) * u[None] + np.sin(th) * v[None], P.shape)


def faced(part, out):
    """Turn the triangles so that they look along `out`, a direction for each vertex."""
    v, t = part.v, part.t
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    bad = np.einsum('ij,ij->i', fn, out[t].mean(1)) < 0
    part.t = np.where(bad[:, None], t[:, ::-1], t)
    part.n = np.where((part.n * out).sum(1, keepdims=True) < 0, -part.n, part.n)
    return part


def palms(atlas, spots):
    """One trunk picture on two trunks, one leaning more. Returns parts and where each crown sits."""
    _, _, W, H = atlas.at['bark']
    parts, heads = [], []
    for k, (path, r) in enumerate(((((0, -0.4, 0), (0.25, 1.6, 0), (0.75, 3.6, 0.1), (1.15, 5.6, 0.15), (1.3, 7.4, 0.1)), (0.52, 0.36, 0.29, 0.25, 0.23)),
                                  (((0, -0.4, 0), (0.6, 1.3, 0), (1.5, 2.8, -0.1), (2.2, 4.4, -0.1), (2.55, 6.1, 0)), (0.50, 0.35, 0.29, 0.25, 0.22)))):
        P, s, C, out = tube(path, r, H, W)
        S = np.broadcast_to(s, (H, W))
        Q = P * 1.0
        ring = (S + 0.05 * noise(Q, 0.4, 2, 201)) / 0.27
        f = ring % 1
        saw = step(0.0, 0.14, f) * (1 - 0.65 * f)
        fib = noise(np.stack([Q[..., 0] * 9, Q[..., 1] * 1.2, Q[..., 2] * 9], -1), 1.0, 3, 202)
        relief = 0.035 * saw + 0.010 * fib + 0.02 * noise(Q, 0.5, 2, 203)
        tone = 0.50 + 0.22 * saw - 0.25 * step(0.12, 0.0, f) + 0.17 * fib + 0.16 * noise(Q, 0.9, 3, 204)
        col = ramp(np.clip(tone, 0, 1), BARK)
        moss = step(0.1, 0.5, noise(Q, 0.9, 3, 205) + 0.55 - 0.35 * S)
        col = mix(col, ramp(np.clip(0.5 + 0.5 * fib, 0, 1), MOSS), moss * 0.7)
        t = patch(atlas, 'bark', P, np.linspace(0, H - 1, 8).round(), np.linspace(0, W - 1, 8).round(), relief, col.astype(np.float32), np.clip(0.75 + 0.35 * saw, 0, 1), 0.88, name=f'palm{k}', mesh='land', paste=k == 0)
        i, j = np.meshgrid(np.linspace(0, H - 1, 8).round().astype(int), np.linspace(0, W - 1, 8).round().astype(int), indexing='ij')
        faced(t, out[i, j].reshape(-1, 3))
        t.at = [s_[1:] for s_ in spots if s_[0] == k]
        parts.append(t)
        heads.append(C[-1])
    return parts, heads


def boulder(atlas, seed, flat=0.8, R=9, C=13):
    """A weathered stone about a metre across, cut by a handful of planes and worn round, wearing the first cliff's rock."""
    rng = np.random.default_rng(900 + seed)
    la, lo = np.meshgrid(np.linspace(-np.pi / 2 + 0.02, np.pi / 2 - 0.02, R), np.linspace(0, 2 * np.pi, C + 1), indexing='ij')
    d = np.stack([np.cos(la) * np.sin(lo), np.sin(la), np.cos(la) * np.cos(lo)], -1)
    N = unit(rng.normal(size=(17, 3)))
    w = rng.uniform(0.40, 0.56, 17)
    q = np.stack([w[i] / np.maximum(d @ N[i], 0.05) for i in range(17)], -1)
    r = -np.log(np.exp(-q * 14).sum(-1)) / 14                    # a soft least: worn arrises
    r = np.clip(r, 0.3, 0.75) * (1 + 0.09 * noise(d * 1.0, 0.5, 2, 210 + seed))
    P = d * r[..., None] * np.array([1.0, flat, 1.0])
    P[..., 1] += 0.18
    P[:, -1] = P[:, 0]
    n = normals(np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1))[:, 1:-1]
    n = n * np.sign((n * d).sum(-1, keepdims=True))
    n[0], n[-1] = (0, -1, 0), (0, 1, 0)
    y = (P[..., 1] - P[..., 1].min())
    uv = strip_uv(atlas, 'outer', BEACH + 0.5 + y * 2.6, seed * 0.31 + lo / (2 * np.pi) * 0.20)
    c = 1.18 - 0.55 * np.exp(-np.maximum(P[..., 1] + 0.05, 0) / 0.16)
    t = grid_tris(R, C + 1)
    p = Part(f'rock{seed}', 'land', 'body', P.reshape(-1, 3), n.reshape(-1, 3), uv.reshape(-1, 2), t, np.repeat(c.reshape(-1, 1), 3, 1))
    return faced(p, d.reshape(-1, 3))


def box(atlas, key, size, u0=0.0, v0=0.0, du=1.0, dv=0.30, name='plank', cuts=(-1, -0.33, 0.33, 1)):
    """A board along x, its grain along the picture's columns, its long edges eased."""
    x, y, z = np.asarray(size) / 2
    b = min(y, z) * 0.35
    sec = np.array([[-z + b, y], [z - b, y], [z, y - b], [z, -y + b], [z - b, -y], [-z + b, -y], [-z, -y + b], [-z, y - b]])
    xs = np.array(cuts) * x
    n_ = len(cuts)
    v, uv = [], []
    rng = np.random.default_rng(int(abs(size[0] * 977)) + 3)
    ends = rng.uniform(-0.12, 0.12, (2, 9))
    for i in range(n_):
        for j in range(9):
            q = sec[j % 8]
            e = ends[0, j % 8] if i == 0 else ends[1, j % 8] if i == n_ - 1 else 0
            v.append([xs[i] + e, q[0 + 1] + 0.02 * np.sin(i * 2.1), q[0]])
            uv.append([u0 + du * i / (n_ - 1), v0 + dv * j / 8])
    v = np.array(v)
    ax, ay, aw, ah = atlas.at[key]
    uv = np.array(uv) * [aw, ah] + [ax, ay]
    uv = uv / [atlas.W, atlas.H]
    t = grid_tris(n_, 9)
    n = unit(v * np.array([0.0, 1 / y, 1 / z]) ** 1.0)
    p = Part(name, 'land', 'body', v, n, uv, t)
    faced(p, n)
    for i, s in ((0, -1), (n_ - 1, 1)):  # the sawn ends
        ring = v[i * 9:i * 9 + 8]
        base = len(p.v)
        p.v = np.concatenate([p.v, ring]); p.n = np.concatenate([p.n, np.tile([[s, 0, 0]], (8, 1))]); p.uv = np.concatenate([p.uv, uv[i * 9:i * 9 + 8] * 0.2 + uv[i * 9 + 3] * 0.8]); p.c = np.concatenate([p.c, np.full((8, 3), 1.25)])
        f = np.array([[base, base + k, base + k + 1] for k in range(1, 7)])
        p.t = np.concatenate([p.t, f if s > 0 else f[:, ::-1]])
        fn = np.cross(p.v[f[0, 1]] - p.v[f[0, 0]], p.v[f[0, 2]] - p.v[f[0, 0]])
        if fn[0] * s * (1 if s > 0 else -1) < 0:
            p.t[-6:] = p.t[-6:, ::-1]
    return p


def paint_wood(atlas):
    x, y, w, h = atlas.at['wood']
    u, v = np.meshgrid(np.arange(w) / w * 3.6, np.arange(h) / h * 1.1)
    P = np.stack([u, v, 0 * u], -1)
    a = flat_lum(tap(picture('planks-weathered', 'color', 1024), u / 3.6, v / 2.2))
    fib = noise(P * np.array([0.5, 12, 1]), 1.0, 4, 221)
    fine = noise(P * np.array([1.2, 40, 1]), 1.0, 2, 222)
    crack = step(0.09, 0.0, np.abs(noise(P * np.array([0.35, 5, 1]), 1.0, 2, 223))) * step(0.0, 0.4, noise(P, 0.7, 2, 224))
    col = ramp(np.clip(0.58 + 0.22 * fib + 0.10 * fine + 0.35 * (a - 1) - 0.4 * crack, 0, 1), WOOD)
    grey = step(-0.1, 0.5, noise(P, 1.1, 3, 225))
    col = mix(col, col @ np.array([[0.5, 0.48, 0.46], [0.45, 0.45, 0.45], [0.1, 0.12, 0.14]], np.float32), grey * 0.7)
    moss = step(0.32, 0.55, noise(P, 0.6, 4, 226))
    col = mix(col, ramp(np.clip(0.5 + fine, 0, 1), MOSS), moss * 0.7)
    rel = 0.006 * fib + 0.004 * fine - 0.012 * crack + 0.01 * moss
    px = 3.6 / w
    n = unit(np.stack([-np.gradient(rel, axis=1) / px, -np.gradient(rel, axis=0) / px, np.ones_like(rel)], -1))
    atlas.paste('wood', np.clip(col, 0, 1).astype(np.float32), n, np.stack([1 - 0.5 * crack, np.full_like(rel, 0.86), 0 * rel], -1))


def barnacles(atlas, feet):
    """Shut, gaping and broken: one plated cone, its mouth closed by a beak, held open, or smashed to a ragged hole."""
    _, _, W, H = atlas.at['barnacle']
    th, s = np.meshgrid(np.linspace(0, 2 * np.pi, W), np.linspace(0, 1, H))
    parts = []

    def cone(rim, top, wide, tall, broken):
        # Out and up from the foot, over the lip, down the throat.
        prof = np.array([[wide, 0.0], [wide * 0.86, tall * 0.18], [wide * 0.66, tall * 0.55], [rim * 1.12, tall * 0.92], [rim, top], [rim * 0.82, top - 0.06], [rim * 0.72, top - 0.45], [0.02, top - 0.62]])
        from shellform import rounded
        q, _ = rounded(prof, H, 0.03)
        six = np.abs(((th * 6 / (2 * np.pi)) % 1) - 0.5) * 2                  # 1 at the seams between its six plates
        r = q[:, :1] * (1 + 0.07 * (1 - six ** 6) * step(0, 0.2, s) * step(0.72, 0.5, s))
        y = q[:, 1:].copy() * np.ones_like(th)
        lip = np.exp(-((s - 0.62) / 0.10) ** 2)
        y = y + lip * (0.10 * np.cos(th * 6) + broken * (0.22 * noise(np.stack([np.cos(th), np.sin(th), 0 * th], -1) * 1.2, 0.6, 3, 231)))
        return np.stack([np.sin(th) * r, y, np.cos(th) * r], -1), six
    for name, rim, top, wide, tall, broken in (('shut', 0.30, 1.22, 0.82, 1.22, 0), ('open', 0.46, 1.12, 0.84, 1.12, 0), ('vent', 0.56, 0.62, 0.88, 0.66, 1)):
        P, six = cone(rim, top, wide, tall, broken)
        Q = P
        rib = noise(np.stack([np.cos(th) * 5, 0.8 * P[..., 1], np.sin(th) * 5], -1), 0.7, 3, 232)
        seam = step(0.86, 1.0, six) * step(0.66, 0.5, s)
        grow = np.sin((s * 26 + 1.2 * noise(Q, 0.5, 2, 233)) * 2 * np.pi * 0.5)
        throat = step(0.63, 0.72, s)
        relief = 0.06 * rib - 0.07 * seam + 0.012 * grow
        col = ramp(np.clip(0.66 + 0.26 * rib + 0.05 * grow + 0.12 * noise(Q, 0.5, 3, 234), 0, 1), PLATE)
        col = mix(col, lin('#e58ea6'), 0.55 * step(0.30, 0.62, s) * (1 - throat) * np.clip(0.7 + rib, 0, 1))
        col = col * (1 - 0.6 * seam)[..., None]
        green = step(0.1, 0.5, noise(Q, 0.4, 3, 235) + 0.25 - 3.0 * s)
        col = mix(col, ramp(np.clip(0.5 + rib, 0, 1), MOSS), 0.7 * green)
        col = mix(col, lin('#5a1220') * (1 - 0.7 * step(0.72, 1.0, s))[..., None], throat)
        ao = np.clip(0.45 + s * 3, 0, 1) * (1 - 0.6 * throat)
        base = normals(P)
        base = base * np.sign((base[H // 3, W // 3] * np.array([P[H // 3, W // 3, 0], 0.2, P[H // 3, W // 3, 2]])).sum())

        def cut(rows, cols, name, bone, paste):
            rows, cols = np.unique((np.asarray(rows) * (H - 1)).astype(int)), np.unique(np.linspace(0, W - 1, cols).round().astype(int))
            p = patch(atlas, 'barnacle', P, rows, cols, relief, col.astype(np.float32), ao, mix(0.8, 0.3, throat), wrap=True, name=name, mesh='land', bone=bone, paste=paste)
            return faced(p, base[np.ix_(rows, cols)].reshape(-1, 3))
        parts.append(cut([0, 0.10, 0.28, 0.45, 0.56, 0.62, 0.68, 0.82, 1.0], 15, f'barnacle_{name}', f'barnacle_{name}', name == 'shut'))
        if name == 'shut':  # and the young ones that crowd round its foot whatever becomes of it
            few, rng = cut([0, 0.3, 0.58, 0.64, 1.0], 9, 'young', 'body', False), np.random.default_rng(88)
            few.at = []
            for foot in feet:
                for k in range(5):
                    a, big = k * 1.26 + rng.uniform(-0.35, 0.35), rng.uniform(0.26, 0.46)
                    few.at.append([*(foot + np.array([np.sin(a) * 0.98, -0.05, np.cos(a) * 0.98])), a, 0.18, 0, big, big, big, 1, 1, 1])
            parts.append(few)
    # The beak: four plates that meet in a point, or stand apart.
    ax, ay, aw, ah = atlas.at['barnacle']
    for name, lift, lean in (('shut', 1.02, 0.0), ('open', 0.98, 0.95)):
        v, n, uv, t = [], [], [], []
        r = 0.31 if name == 'shut' else 0.42
        for k in range(4):
            a0, a1 = (k - 0.47) * np.pi / 2, (k + 0.47) * np.pi / 2
            m = k * np.pi / 2
            tip = np.array([np.sin(m), 0, np.cos(m)]) * (0.02 + lean * 0.42) + [0, 0.62 - 0.12 * lean, 0]
            A, B = np.array([np.sin(a0) * r, 0, np.cos(a0) * r]), np.array([np.sin(a1) * r, 0, np.cos(a1) * r])
            M = np.array([np.sin(m) * r * 1.12, 0.20, np.cos(m) * r * 1.12]) + np.array([np.sin(m), 0, np.cos(m)]) * lean * 0.10
            q = [A, M, B, tip]
            for tri in ((0, 1, 3), (1, 2, 3)):
                b = len(v)
                f = np.cross(q[tri[1]] - q[tri[0]], q[tri[2]] - q[tri[0]])
                f = f / np.linalg.norm(f)
                out = np.array([np.sin(m), 0.3, np.cos(m)])
                order = tri if f @ out > 0 else tri[::-1]
                for i in order:
                    v.append(q[i] + [0, lift, 0]); n.append(f if f @ out > 0 else -f); uv.append([(ax + aw * (0.1 + 0.2 * (i % 3))) / atlas.W, (ay + ah * (0.12 + 0.3 * (i == 3))) / atlas.H])
                t.append([b, b + 1, b + 2]); t.append([b + 2, b + 1, b])
        parts.append(Part(f'beak_{name}', 'land', f'barnacle_{name}', np.array(v), np.array(n), np.array(uv), np.array(t), np.array([1.25, 1.12, 0.98]) * np.ones((len(v), 1))))
    return parts


def crust(atlas, gems):
    """The dark stone that sheathes each crystal: its own shape, thicker, split by cracks the light comes through. Returns the
    parts and, for the light's own sheet, the crack picture."""
    _, _, W, H = atlas.at['crust']
    th, s = np.meshgrid(np.linspace(0, 2 * np.pi, W), np.linspace(0, 1, H))
    parts = []
    made = None
    for k, (h, r) in enumerate(gems):
        rad = np.interp(s, [0, 0.10, 0.62, 0.80, 0.93, 1.0], [1.32, 1.22, 1.20, 0.92, 0.45, 0.02]) * r
        six = np.cos(((th * 6 / (2 * np.pi)) % 1 - 0.5) * np.pi / 3) / np.cos(np.pi / 6)
        c = np.stack([np.cos(th) * 0.8, s * 3.2, np.sin(th) * 0.8], -1)
        lump = noise(c, 0.7, 3, 241)
        P = np.stack([np.sin(th) * rad / six * (1 + 0.10 * lump), s * h * 1.05 - 0.15, np.cos(th) * rad / six * (1 + 0.10 * lump)], -1)
        if made is None:
            f, f2, a = cells(c + 0.25 * noise(c, 0.5, 2, 243)[..., None], 0.62, 242)
            near = f2 - f
            open_ = step(0.0, 0.35, noise(c, 0.9, 2, 248) + 0.25)      # some have healed
            crack = step(0.040 * open_ + 0.004, 0.0, near) * open_ * step(0.02, 0.2, s) * step(1.0, 0.92, s)
            deep = step(0.20, 0.05, near)
            fine = noise(c, 0.10, 3, 244)
            relief = 0.07 * (a - 0.5) - 0.10 * deep + 0.02 * fine + 0.04 * lump
            col = ramp(np.clip(0.56 + 0.30 * (a - 0.5) + 0.22 * fine + 0.14 * lump, 0, 1), [(0, '#24272a'), (0.35, '#50534f'), (0.7, '#85867c'), (1, '#c2beab')])
            col = mix(col, lin('#2faea6'), 0.30 * deep * open_)
            moss = step(0.15, 0.5, noise(c, 0.5, 3, 245) + 0.3 - 0.5 * s)
            col = mix(col, ramp(np.clip(0.5 + fine, 0, 1), MOSS), moss * 0.45 * (1 - deep) * step(0.55, 0.2, s))
            f, _, q = cells(c, 0.26, 246, 0.7)
            on = (q > 0.62) * step(0.0, 0.3, noise(c, 0.9, 2, 247))
            cone, hole = step(0.34, 0.12, f) * on, step(0.13, 0.08, f) * on
            relief = relief + 0.07 * cone - 0.06 * hole
            col = mix(mix(col, ramp(np.clip(0.6 + fine, 0, 1), PLATE), np.clip(cone * 2, 0, 1)), lin('#1c1815'), hole)
            col = mix(col, lin('#9ff0e6'), crack * 0.8)
            ao = np.clip(1 - 0.5 * deep, 0, 1) * np.clip(0.5 + s * 3, 0, 1)
            made = (relief.astype(np.float32), np.clip(col * 1.5, 0, 1).astype(np.float32), ao, 0.7 - 0.2 * fine, crack)
        relief, col, ao, rough, crack = made
        p = patch(atlas, 'crust', P, np.linspace(0, H - 1, 9).round(), np.linspace(0, W - 1, 13).round(), relief, col, ao, rough, wrap=True, name=f'crust{k}', mesh='land', bone=f'crystal{k}_crusted', paste=k == 0)
        out = np.stack([np.sin(th), 0.1 + 0 * th, np.cos(th)], -1)[np.ix_(np.linspace(0, H - 1, 9).round().astype(int), np.linspace(0, W - 1, 13).round().astype(int))].reshape(-1, 3)
        parts.append(faced(p, out))
    return parts, made[4]


PETALS, PETAL_R = 6, 2.85


def petals(atlas):
    """The crown's middle, cut like a cake: each slice a slab of the same stone, its underside a lining of small crystals."""
    x, y, W, H = atlas.at['petal']
    a = np.linspace(-1, 1, W) * np.pi / PETALS
    # The picture: the left two thirds the top, the rest the lining.
    u, v = np.meshgrid(np.arange(W) / W * 5.0, np.arange(H) / H * 2.8)

    class G(land.Ground):
        def __init__(self):
            self.W, self.H, self.deep, self.seed = W, H, 2.8, 4
            self.x, self.y, self.px = u.astype(np.float32), v.astype(np.float32), (5.0 / W, 2.8 / H)
    g = G()
    old, land.TURN = land.TURN, 5.0
    col, h, crease = land.crag(g)
    land.TURN = old
    P = np.stack([u, v, 0 * u], -1)
    vein = step(0.05, 0.0, np.abs(noise(P, 0.9, 3, 251)))
    col = mix(col, lin('#57d8cf'), vein * 0.7 * step(1.2, 2.6, v))
    fs, fs2, a1, b1, c1, dx, dy = shards(P + 0.02 * noise(P, 0.2, 2, 256)[..., None], (0.17, 0.30, 1), 255, 0.95)
    face = (dx * (b1 - 0.5) + dy * (c1 - 0.5)) * 2 * 1.3
    gem = ramp(np.clip(0.42 + 0.55 * face + 0.35 * (a1 - 0.5) + 0.5 * np.exp(-((fs2 - fs) / 0.10) ** 2) * (b1 > 0.4), 0, 1), [(0, '#062a36'), (0.35, '#0f7480'), (0.7, '#45cdc4'), (1, '#e9fffa')])
    inner = step(3.1, 3.14, u)
    col, h = mix(col, gem, inner), mix(h, 0.10 * face + 0.05 * a1, inner)
    px = 5.0 / W
    n = unit(np.stack([-np.gradient(h, axis=1) / px, -np.gradient(h, axis=0) / px, np.ones_like(h)], -1))
    atlas.paste('petal', np.clip(col, 0, 1).astype(np.float32), n, np.stack([np.clip(1 - 0.6 * crease * (1 - inner), 0, 1), mix(0.75, 0.22, inner), 0 * h], -1))
    parts = []
    uv = lambda px_, py_: [(x + W * px_) / atlas.W, (y + H * py_) / atlas.H]
    for k in range(PETALS):
        mid = k / PETALS * 2 * np.pi
        half = np.pi / PETALS
        V, N, U, T = [], [], [], []

        def sheet(pts, normal, where, flip):
            b = len(V)
            R, C = pts.shape[:2]
            V.extend(pts.reshape(-1, 3)); N.extend(np.broadcast_to(normal, pts.shape).reshape(-1, 3)); U.extend(where.reshape(-1, 2))
            t = grid_tris(R, C)
            q = pts.reshape(-1, 3)
            nn = np.broadcast_to(normal, pts.shape).reshape(-1, 3)
            fn = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
            t = np.where(((fn * nn[t].mean(1)).sum(1) < 0)[:, None], t[:, ::-1], t)
            T.extend(t[np.linalg.norm(fn, axis=1) > 1e-8] + b)
        rr, tt = np.meshgrid(np.array([0.04, 0.35, 0.7, 1.0]) * PETAL_R, np.linspace(-1, 1, 5), indexing='ij')
        ang = mid + tt * (half - 0.006)
        jag = 0.05 * noise(np.stack([rr, 0 * rr + k, tt], -1), 0.7, 2, 253)
        top = np.stack([np.sin(ang) * rr, 16.40 - 0.16 * (rr / 2.85) + 0.05 + jag, np.cos(ang) * rr], -1)
        low = np.stack([np.sin(ang) * rr * 0.97, 16.40 - 0.42 - 0.35 * np.sin(rr / 2.85 * np.pi) * 0.8, np.cos(ang) * rr * 0.97], -1)
        W2 = lambda a0, a1: np.array([[uv(a0 + (a1 - a0) * (0.5 + 0.5 * tt[i, j] * rr[i, j] / PETAL_R), 0.04 + 0.92 * rr[i, j] / PETAL_R) for j in range(5)] for i in range(4)])
        sheet(top, np.array([0.0, 1, 0]), W2(0.02, 0.60), False)
        sheet(low, np.array([0.0, -1, 0]), W2(0.66, 0.98), False)
        for j, s in ((0, -1), (4, 1)):
            side = np.stack([top[:, j], low[:, j]], 1)
            nrm = np.array([np.cos(ang[1, j]) * s, 0, -np.sin(ang[1, j]) * s])
            sheet(side, nrm, np.array([[uv(0.05 + 0.5 * rr[i, j] / PETAL_R, 0.1 + 0.15 * e) for e in (0, 1)] for i in range(4)]), False)
        back = np.stack([top[3], low[3]], 0)
        sheet(back, np.array([np.sin(mid), 0, np.cos(mid)]), np.array([[uv(0.05 + 0.12 * j, 0.1 + 0.15 * e) for j in range(5)] for e in (0, 1)]), False)
        parts.append(Part(f'petal{k}', 'land', f'petal{k}', np.array(V), np.array(N), np.array(U), np.array(T)))
    # The hollow under them, a bowl of the same small crystals with a flat floor for the chest.
    rr, aa = np.meshgrid([2.60, 2.45, 1.95, 1.6, 0.02], np.linspace(0, 2 * np.pi, 25), indexing='ij')
    yy = np.interp(rr, [0, 1.6, 1.95, 2.45, 2.6], [14.72, 14.72, 14.86, 15.8, 16.3])
    B = np.stack([np.sin(aa) * rr, yy, np.cos(aa) * rr], -1)
    B[1:3] += (0.12 * noise(B[1:3], 0.6, 2, 254))[..., None] * unit(np.stack([-np.sin(aa), 0.6 + 0 * aa, -np.cos(aa)], -1))[1:3]
    B[:, -1] = B[:, 0]
    n = unit(np.stack([-np.sin(aa) * np.interp(rr, [0, 1.6, 1.9, 2.6], [0, 0.1, 0.8, 1]), 0.35 + 0 * aa, -np.cos(aa) * np.interp(rr, [0, 1.6, 1.9, 2.6], [0, 0.1, 0.8, 1])], -1))
    w = np.array([[uv(0.66 + 0.32 * (0.5 + 0.5 * np.sin(aa[i, j] * 3)), [0.05, 0.25, 0.5, 0.62, 0.95][i]) for j in range(25)] for i in range(5)])
    p = Part('hollow', 'land', 'body', B.reshape(-1, 3), n.reshape(-1, 3), w.reshape(-1, 2), grid_tris(5, 25))
    parts.append(faced(p, n.reshape(-1, 3)))
    # Its light, a second skin that wakes as the crown opens.
    import glow
    parts.append(Part('hollowlight', 'light', 'hollow', p.v + p.n * 0.02, p.n, glow.light_uv('gem', (aa / (2 * np.pi)).ravel(), np.interp(rr, [0, 1.6, 2.6], [0.95, 0.80, 0.30]).ravel()), p.t))
    return parts
