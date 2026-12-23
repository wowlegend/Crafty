"""What gives light: the crystals, bare and broken, the eyes, and the sheet of light that is added over them. A crystal's body is
drawn with the crab's shell (wet and glossy, so it glints); its light is a second skin over it whose colour the game turns up."""
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from kit import D, Part, cells, lin, mix, noise, patch, ramp, srgb, step, unit
from crab import EYE_R

GEM = [(0.0, '#063b4c'), (0.35, '#0f8a97'), (0.65, '#3fd2cb'), (0.9, '#b5fbf0'), (1.0, '#ffffff')]


def want(atlas, density):
    atlas.want('gem', 2.6 * density, 5.2 * density)
    atlas.want('ball', 1.6 * density, 1.2 * density)


def shaft(rng, h, r, sides=6, slant=0.35, foot=0.72, shoulder=0.68):
    """One crystal: its flat faces, each as (four corners, foot left, foot right, shoulder right, shoulder left), and its point."""
    a = (np.arange(sides) + rng.uniform(-0.16, 0.16, sides)) / sides * 2 * np.pi
    rr = r * rng.uniform(0.86, 1.12, sides)
    ring = lambda k, y: np.stack([np.sin(a) * rr * k, y, np.cos(a) * rr * k], -1)
    lo = ring(foot, np.zeros(sides) - 0.25)
    hi = ring(1.0, h * shoulder * (1 + slant * 0.35 * np.sin(a + rng.uniform(0, 6))) + rng.uniform(-0.05, 0.05, sides) * h)
    tip = np.array([rng.uniform(-0.15, 0.15) * r, h, rng.uniform(-0.15, 0.15) * r])
    return lo, hi, tip


def faces(lo, hi, tip, broken=None):
    V, N, U, T = [], [], [], []
    n = len(lo)
    top = max(tip[1], hi[:, 1].max())

    def put(q, us, vs):
        q = np.array(q)
        f = unit(np.cross(q[1] - q[0], q[2] - q[0]))
        c = q.mean(0) - np.array([0, q.mean(0)[1], 0])
        order = list(range(len(q)))
        if f @ (c + [0, 0.2, 0]) < 0:
            f, order = -f, order[::-1]
        b = len(V)
        for i in order:
            V.append(q[i]); N.append(f); U.append((us[i], vs[i]))
        T.extend([[b, b + i, b + i + 1] for i in range(1, len(q) - 1)])
    for i in range(n):
        j = (i + 1) % n
        u0, u1 = i / n, (i + 1) / n
        v = lambda p: 1 - np.clip(p[1] / top, 0, 1)
        put([lo[i], lo[j], hi[j], hi[i]], [u0, u1, u1, u0], [v(lo[i]), v(lo[j]), v(hi[j]), v(hi[i])])
        put([hi[i], hi[j], tip], [u0, u1, (u0 + u1) / 2], [v(hi[i]), v(hi[j]), 0.0])
    return np.array(V), np.array(N), np.array(U), np.array(T)


def cluster(seed, h, r, small):
    """A great shaft and the young ones at its foot, or, broken, their stumps."""
    rng = np.random.default_rng(seed)
    out = []
    lo, hi, tip = shaft(rng, h, r)
    out.append((lo, hi, tip))
    for k in range(small):
        a = (k + rng.uniform(-0.25, 0.25)) / small * 2 * np.pi
        l2, h2, t2 = shaft(rng, h * rng.uniform(0.26, 0.5), r * rng.uniform(0.34, 0.5), 5 + k % 2)
        lean = rng.uniform(0.28, 0.6)
        d = np.array([np.sin(a), 0, np.cos(a)])
        side = np.array([np.cos(a), 0, -np.sin(a)])
        R = np.stack([side, d * np.sin(lean) + [0, np.cos(lean), 0], d * np.cos(lean) - np.array([0, np.sin(lean), 0])], -1)
        off = d * r * rng.uniform(0.75, 1.0)
        out.append(tuple((q @ R.T + off) for q in (l2, h2, t2)))
    return out


def stumps(shafts, seed):
    """The same crystals snapped off low, their tops jagged."""
    rng = np.random.default_rng(seed)
    out = []
    for lo, hi, tip in shafts:
        k = rng.uniform(0.16, 0.42, len(lo))[:, None] * (0.75 if len(out) == 0 else 1.0)
        h2 = lo + (hi - lo) * k
        mid = h2.mean(0) + (tip - lo.mean(0)) * 0.05 * rng.uniform(-1, 1.5)
        out.append((lo, h2, mid))
    return out


def gather(name, mesh, bone, shafts, place, puff=0.0):
    V, N, U, T, b = [], [], [], [], 0
    C = []
    rng = np.random.default_rng(len(shafts))
    for lo, hi, tip in shafts:
        v, n, u, t = faces(lo, hi, tip)
        # Each flat face takes the light its own way, as cut glass does.
        f = np.unique(np.round(n, 3), axis=0, return_inverse=True)[1].ravel()
        C.append(rng.uniform(0.62, 1.38, f.max() + 1)[f])
        V.append(v + n * puff); N.append(n); U.append(u); T.append(t + b)
        b += len(v)
    u = np.concatenate(U)
    return Part(name, mesh, bone, np.concatenate(V), np.concatenate(N), place(u[:, 0], u[:, 1]), np.concatenate(T), np.repeat(np.concatenate(C)[:, None], 3, 1))


LIGHT_W, LIGHT_H = 1024, 512


def light_uv(key, u, v):
    x, y, w, h = {'gem': (4, 4, 376, 504), 'crack': (388, 4, 376, 504), 'iris': (772, 4, 248, 248), 'maw': (772, 260, 248, 248)}[key]
    return np.stack(np.broadcast_arrays((x + np.asarray(u) * (w - 1) + 0.5) / LIGHT_W, (y + np.asarray(v) * (h - 1) + 0.5) / LIGHT_H), -1)


def paint_gem(atlas):
    """The crystal's body and, returned, its light: bright at the heart, streaked along its growth, crossed by healed breaks."""
    _, _, w, h = atlas.at['gem']

    def fields(w, h):
        u, v = np.meshgrid(np.arange(w) / w, np.arange(h) / h)
        P = np.stack([np.cos(u * 2 * np.pi) * 0.8, (1 - v) * 3.4, np.sin(u * 2 * np.pi) * 0.8], -1)
        streak = noise(P * np.array([4.5, 0.55, 4.5]), 1.0, 3, 401)
        f, f2, k = cells(P * np.array([1, 0.8, 1]) + 0.3 * noise(P, 0.8, 2, 402)[..., None], 0.75, 403)
        crack = step(0.05, 0.0, f2 - f) * step(0.3, 0.7, k)
        plane = k
        edge = np.minimum((u * 6) % 1, 1 - (u * 6) % 1)
        rim = np.exp(-(edge / 0.055) ** 2) * step(0.97, 0.9, v)
        cloud = noise(P, 0.7, 4, 404)
        return v, streak, crack, plane, rim, cloud
    v, streak, crack, plane, rim, cloud = fields(w, h)
    t = 0.30 + 0.34 * (1 - v) + 0.16 * streak + 0.16 * (plane - 0.5) + 0.30 * crack + 0.30 * rim + 0.12 * cloud
    col = ramp(np.clip(t, 0, 1), GEM)
    n = np.zeros((h, w, 3), np.float32)
    n[..., 2] = 1
    n[..., 0] = 0.10 * streak
    atlas.paste('gem', col.astype(np.float32), unit(n), np.stack([np.ones((h, w)), np.clip(0.10 + 0.10 * np.abs(cloud), 0.08, 1), np.zeros((h, w))], -1).astype(np.float32))
    v, streak, crack, plane, rim, cloud = fields(376, 504)
    soft = ndi.gaussian_filter(crack, (3, 3), mode=('nearest', 'wrap')) * 0.9 + ndi.gaussian_filter(crack, (14, 14), mode=('nearest', 'wrap')) * 1.3
    e = 0.10 + 0.40 * np.exp(-((v - 0.86) / 0.26) ** 2) + 0.24 * streak + 0.30 * (plane - 0.5) + 0.45 * soft + 0.34 * rim + 0.34 * cloud
    e = np.clip(e, 0.03, 1.4)
    return ramp(np.clip(e, 0, 1), [(0.0, '#010e12'), (0.3, '#0b4750'), (0.55, '#1f9490'), (0.8, '#6fe6d2'), (1.0, '#e8fff6')])


def eyes(atlas, parts):
    """Two wet dark balls, half shown, and the iris that burns over each: gold at the rim, a slit to see through."""
    _, _, w, h = atlas.at['ball']
    lon, lat = np.meshgrid(np.linspace(-1.75, 1.75, w), np.linspace(1.45, -1.45, h))
    P = np.stack([np.sin(lon) * np.cos(lat), np.sin(lat), np.cos(lon) * np.cos(lat)], -1) * EYE_R
    r = np.arccos(np.clip(P[..., 2] / EYE_R, -1, 1))
    vein = noise(P, 0.5, 4, 411)
    col = mix(ramp(np.clip(0.4 + 0.5 * vein, 0, 1), [(0, '#1b0705'), (1, '#4a150c')]), lin('#070203'), step(0.95, 0.75, r))
    ball = patch(atlas, 'ball', P, np.linspace(0, h - 1, 9).round(), np.linspace(0, w - 1, 13).round(), None, col.astype(np.float32), None, 0.10, name='ball')
    rr, aa = np.meshgrid(np.linspace(0, 1, 6), np.linspace(0, 2 * np.pi, 25), indexing='ij')
    ang = rr * 0.80
    R = EYE_R + 0.018
    Q = np.stack([np.sin(ang) * np.sin(aa), np.sin(ang) * np.cos(aa), np.cos(ang)], -1)
    from kit import grid_tris
    t = grid_tris(6, 25)
    q = Q.reshape(-1, 3)
    fn = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
    t = np.where((np.einsum('ij,ij->i', fn, q[t[:, 0]]) < 0)[:, None], t[:, ::-1], t)
    t = t[np.linalg.norm(fn, axis=1) > 1e-7]
    uv = light_uv('iris', 0.5 + 0.5 * rr * np.sin(aa), 0.5 - 0.5 * rr * np.cos(aa)).reshape(-1, 2)
    for i in (0, 1):
        parts.append(Part('ball', 'chitin', f'eye{i}', ball.v, ball.n, ball.uv, ball.t))
        parts.append(Part('iris', 'light', f'eye{i}', q * R, q, uv, t))


def light_sheet(gem, crack, folder):
    a = np.zeros((LIGHT_H, LIGHT_W, 3), np.float32)
    a[4:508, 4:380] = gem
    c = np.asarray(Image.fromarray((np.clip(crack, 0, 1) * 255).astype(np.uint8)).resize((376, 504), Image.LANCZOS)).astype(np.float32) / 255
    c = ndi.gaussian_filter(c, 0.8)
    halo = np.clip(ndi.gaussian_filter(c, 6) * 1.6, 0, 1) ** 1.3
    a[4:508, 388:764] = np.clip(c[..., None] * lin('#c9fff6') + halo[..., None] * lin('#1fb7b0') * 0.5, 0, 1)
    n = 248
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    r, th = np.hypot(x, y), np.arctan2(y, x)
    P = np.stack([np.cos(th) * 3, np.sin(th) * 3, r * 0.7], -1)
    fib = noise(P * np.array([2.4, 2.4, 1]), 1.0, 4, 421)
    slit = np.hypot(x / (0.17 * np.clip(1 - 0.9 * y ** 2, 0.05, 1)), y / 0.86)
    e = 0.62 + 0.42 * fib + 0.35 * np.exp(-((r - 0.42) / 0.16) ** 2)
    e = e * step(1.0, 0.90, r) * step(1.0, 1.18, slit) * (0.55 + 0.45 * step(1.0, 0.72, r))
    a[4:252, 772:1020] = ramp(np.clip(e, 0, 1), [(0, '#000000'), (0.25, '#5a1c02'), (0.55, '#e07a08'), (0.8, '#ffc02e'), (1, '#fff3b8')])
    a[260:508, 772:1020] = ramp(np.clip((1 - r) * 1.2 + 0.25 * fib, 0, 1), [(0, '#000000'), (0.4, '#3a0a16'), (0.8, '#c23d4e'), (1, '#ffb0a0')]) * step(1, 0.85, r)[..., None]
    path = os.path.join(folder, 'light.color.webp')
    Image.fromarray((srgb(a) * 255 + 0.5).astype(np.uint8)).save(path, quality=84, method=6)
    print(f'  light.color.webp {os.path.getsize(path) // 1024} KB')


def crystals(atlas, plan):
    """Every crystal's three states share a foot: (parts, [(height, radius)] for the crust)."""
    gems = [(c['h'], c['wide'] / 2) for c in plan['CRYSTALS']] + [(plan['HEART']['h'], plan['HEART']['wide'] / 2)]
    place = lambda u, v: atlas.uv('gem', v * 999, u * 999, 1000, 1000)
    parts = []
    for i, (h, r) in enumerate(gems):
        s = cluster(500 + i, h, r, 5 if i == 3 else 4)
        parts.append(gather(f'gem{i}', 'chitin', f'crystal{i}_bare', s, place))
        parts.append(gather(f'gemlight{i}', 'light', f'crystal{i}_bare', s, lambda u, v: light_uv('gem', u, v)))
        parts.append(gather(f'stump{i}', 'chitin', f'crystal{i}_broken', stumps(s, 600 + i), lambda u, v: atlas.uv('gem', (0.55 + 0.4 * v) * 999, u * 999, 1000, 1000)))
        parts[-1].c = parts[-1].c * np.array([0.56, 0.60, 0.62])
    return parts, gems


def maw():
    """The glow down a gaping barnacle's throat."""
    a = np.linspace(0, 2 * np.pi, 13)[:-1]
    v = np.concatenate([[[0, 0.62, 0]], np.stack([np.sin(a) * 0.36, 0 * a + 0.74, np.cos(a) * 0.36], -1)])
    uv = np.concatenate([[light_uv('maw', 0.5, 0.5)], light_uv('maw', 0.5 + 0.48 * np.sin(a), 0.5 + 0.48 * np.cos(a))])
    return Part('maw', 'light', 'barnacle_open', v, np.tile([[0, 1.0, 0]], (13, 1)), uv, np.array([[0, 1 + i, 1 + (i + 1) % 12] for i in range(12)]))


def druse(atlas, petals, radius):
    """Young crystals inside the crown: on each petal's underside, and round the hollow's edge. Shut, they stand in the dark."""
    place = lambda u, v: atlas.uv('gem', v * 999, u * 999, 1000, 1000)
    rng = np.random.default_rng(77)
    parts = []

    def shard(p, d, h, r):
        lo, hi, tip = shaft(rng, h, r, 5)
        d = unit(np.asarray(d, float))
        x = unit(np.cross(d, [0.3, 0.2, 1.0]))
        R = np.stack([x, d, np.cross(x, d)], -1)
        return tuple(q @ R.T + p for q in (lo, hi, tip))
    for k in range(petals):
        m = k / petals * 2 * np.pi
        s = []
        for i in range(5):
            r, a = rng.uniform(0.9, 2.3), m + rng.uniform(-0.30, 0.30)
            y = 16.40 - 0.42 - 0.28 * np.sin(r / radius * np.pi)
            s.append(shard([np.sin(a) * r, y + 0.05, np.cos(a) * r], [np.sin(a) * rng.uniform(-0.6, 0.3), -1, np.cos(a) * rng.uniform(-0.6, 0.3)], rng.uniform(0.28, 0.62), rng.uniform(0.08, 0.15)))
        parts.append(gather(f'druse{k}', 'chitin', f'petal{k}', s, place))
    s = []
    for i in range(15):
        a = (i + rng.uniform(-0.3, 0.3)) / 15 * 2 * np.pi
        s.append(shard([np.sin(a) * 2.05, 14.85, np.cos(a) * 2.05], [np.sin(a) * -0.35, 1, np.cos(a) * -0.35], rng.uniform(0.35, 0.85), rng.uniform(0.10, 0.19)))
    parts.append(gather('druse', 'chitin', 'body', s, place))
    parts.append(gather('druselight', 'light', 'hollow', s, lambda u, v: light_uv('gem', u, v)))
    return parts
