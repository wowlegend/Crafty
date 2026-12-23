"""What every part of the giant is made with: noise, pictures from the library, an atlas, and the patch: a fine grid of points
with colour, relief and gloss for every texel, from which a light mesh and its share of the atlas are both read."""
import ctypes
import json
import os
import subprocess
import tempfile

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.environ.get('CRAFTY_LIBRARY', '')  # the surface library's folder: textures/ and leaves/ (NOTICE says what they are)
D = np.pi / 180


def _kernels():
    so = os.path.join(tempfile.gettempdir(), 'crafty-giant-noise.so')
    src = os.path.join(HERE, 'noise.c')
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src):
        subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-shared', '-fPIC', '-o', so, src, '-lm'], check=True)
    return ctypes.CDLL(so)


_C = _kernels()
_F = np.ctypeslib.ndpointer(np.float32, flags='C')


def _pts(P):
    return np.ascontiguousarray(P, dtype=np.float32)


def noise(P, size, octaves=1, seed=0, gain=0.5, px=0, pz=0):
    """Smooth noise about -1..1 with features `size` metres across (one number or three)."""
    p = _pts(P)
    s = np.broadcast_to(np.asarray(size, float), 3)
    out = np.empty(p.shape[:-1], np.float32)
    _C.fbm(p.ctypes.data_as(ctypes.c_void_p), ctypes.c_long(out.size), *map(ctypes.c_float, s), octaves, ctypes.c_float(gain), px, pz, ctypes.c_uint32(seed), out.ctypes.data_as(ctypes.c_void_p))
    return out * 1.5


def cells(P, size, seed=0, jitter=0.9, px=0, pz=0):
    """(nearest, second nearest, the cell's own random number), distances in cells."""
    p = _pts(P)
    s = np.broadcast_to(np.asarray(size, float), 3)
    out = np.empty(p.shape[:-1] + (3,), np.float32)
    _C.cells(p.ctypes.data_as(ctypes.c_void_p), ctypes.c_long(out.size // 3), *map(ctypes.c_float, s), ctypes.c_float(jitter), px, pz, ctypes.c_uint32(seed), out.ctypes.data_as(ctypes.c_void_p))
    return out[..., 0], out[..., 1], out[..., 2]


def shards(P, size, seed=0, jitter=0.9, px=0, pz=0):
    """The same cells: nearest, second, three random numbers of the cell's, and where in it the point lies, x and y in cells."""
    p = _pts(P)
    s = np.broadcast_to(np.asarray(size, float), 3)
    out = np.empty(p.shape[:-1] + (7,), np.float32)
    _C.shards(p.ctypes.data_as(ctypes.c_void_p), ctypes.c_long(out.size // 7), *map(ctypes.c_float, s), ctypes.c_float(jitter), px, pz, ctypes.c_uint32(seed), out.ctypes.data_as(ctypes.c_void_p))
    return tuple(out[..., i] for i in range(7))


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    if np.ndim(t) and (np.ndim(a) > np.ndim(t) or np.ndim(b) > np.ndim(t) or np.shape(a) == (3,) or np.shape(b) == (3,)):
        t = np.asarray(t)[..., None]
    return a + (b - a) * t


def lin(c):
    """sRGB (a hex string or an array 0..1) as linear light."""
    if isinstance(c, str):
        c = np.array([int(c.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def ramp(t, stops):
    """Linear colour along `stops` = [(position, '#hex'), ...]."""
    xs = [s[0] for s in stops]
    cs = np.array([lin(s[1]) for s in stops])
    return np.stack([np.interp(t, xs, cs[:, i]) for i in range(3)], -1).astype(np.float32)


_pics = {}


def picture(name, kind='color', px=None):
    """A library surface as floats: colour in linear light, the rest as they are; `px` is the side it is read at."""
    key = (name, kind, px)
    if key not in _pics:
        im = Image.open(os.path.join(LIB, 'textures', f'{name}.{kind}.webp')).convert('RGB')
        if px:
            im = im.resize((px, px * im.height // im.width), Image.LANCZOS)
        a = np.asarray(im, dtype=np.float32) / 255
        _pics[key] = lin(a) if kind == 'color' else a
    return _pics[key]


def tap(img, u, v):
    """Bilinear, wrapping read of `img` at u, v in turns of the picture."""
    H, W = img.shape[:2]
    x, y = (u % 1) * W - 0.5, (v % 1) * H - 0.5
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = (x - i).astype(np.float32), (y - j).astype(np.float32)
    if img.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    i0, i1, j0, j1 = i % W, (i + 1) % W, j % H, (j + 1) % H
    return (img[j0, i0] * (1 - fx) + img[j0, i1] * fx) * (1 - fy) + (img[j1, i0] * (1 - fx) + img[j1, i1] * fx) * fy


def blur(a, s, wrap=False):
    """Gaussian blur, `s` in texels (rows, columns); `wrap` joins the left edge to the right."""
    s = (s, s) if np.isscalar(s) else s
    if a.ndim == 3:
        return np.stack([blur(a[..., k], s, wrap) for k in range(a.shape[-1])], -1)
    return ndi.gaussian_filter(a, s, mode=('nearest', 'wrap' if wrap else 'nearest'))


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def slopes(P, wrap=False):
    """The surface's two edge vectors at each texel, along the columns and down the rows."""
    if wrap:
        du = (np.roll(P, -1, 1) - np.roll(P, 1, 1)) / 2
    else:
        du = np.gradient(P, axis=1)
    return du, np.gradient(P, axis=0)


def normals(P, wrap=False):
    du, dv = slopes(P, wrap)
    return unit(np.cross(du, dv))


class Atlas:
    """One material's pictures. A patch asks for a rectangle; its edge texels are spread outward so mips do not bleed."""
    GUTTER = 6

    def __init__(self, name, side, height=None):
        self.name, self.W, self.H = name, side, height or side
        self.color = np.zeros((self.H, self.W, 3), np.float32)
        self.normal = np.zeros((self.H, self.W, 3), np.float32)
        self.normal[..., 2] = 1
        self.orm = np.ones((self.H, self.W, 3), np.float32)
        self.orm[..., 2] = 0
        self.filled = np.zeros((self.H, self.W), bool)
        self.jobs = []

    def want(self, key, w, h):
        self.jobs.append((key, int(round(w)), int(round(h))))

    def pack(self, order=None):
        """Shelf packing, tallest first; fails when the sheet is too small, saying how full it is."""
        g = self.GUTTER
        self.at, spaces = {}, [(0, 0, self.W, self.H)]
        for key, w, h in (order or sorted(self.jobs, key=lambda j: (-max(j[1], j[2]), -j[1] * j[2]))):
            W, H = w + 2 * g, h + 2 * g
            fit = [(min(s[2] - W, s[3] - H), s) for s in spaces if s[2] >= W and s[3] >= H]
            if not fit:
                raise ValueError(f'{self.name}: no room for {key} {w}x{h}; {sum(j[1] * j[2] for j in self.jobs) / (self.W * self.H):.0%} wanted')
            x, y, _, _ = min(fit, key=lambda f: (f[0], f[1][1], f[1][0]))[1]
            self.at[key] = (x + g, y + g, w, h)
            out = []
            for sx, sy, sw, sh in spaces:  # every free rectangle that is left, overlapping (max rects)
                if x >= sx + sw or x + W <= sx or y >= sy + sh or y + H <= sy:
                    out.append((sx, sy, sw, sh))
                    continue
                if x > sx: out.append((sx, sy, x - sx, sh))
                if x + W < sx + sw: out.append((x + W, sy, sx + sw - x - W, sh))
                if y > sy: out.append((sx, sy, sw, y - sy))
                if y + H < sy + sh: out.append((sx, y + H, sw, sy + sh - y - H))
            spaces = [a for i, a in enumerate(out) if not any(i != j and b[0] <= a[0] and b[1] <= a[1] and b[0] + b[2] >= a[0] + a[2] and b[1] + b[3] >= a[1] + a[3] and (a != b or j < i) for j, b in enumerate(out))]

    def fit(self, wants, density):
        """Pack what `wants(atlas, texels a metre)` asks for, as fine as it will go in."""
        while True:
            self.jobs = []
            for w in wants:
                w(self, density)
            if self._try():
                break
            density *= 0.985
        used = sum(j[1] * j[2] for j in self.jobs) / (self.W * self.H)
        print(f'  {self.name}: {used:.0%} of {self.W}x{self.H}, {density:.1f} texels a metre')

    def _try(self, times=300):
        rng = np.random.default_rng(7)
        size = np.array([j[1] * j[2] for j in self.jobs], float)
        if size.sum() > 0.95 * self.W * self.H:
            return False
        for k in range(times):
            order = None if k == 0 else [self.jobs[i] for i in np.argsort(-size * rng.uniform(0.3, 1.7, len(size)))]
            try:
                self.pack(order)
                return True
            except ValueError:
                pass
        return False

    def paste(self, key, color, normal, orm):
        x, y, w, h = self.at[key]
        g = self.GUTTER
        for dst, src in ((self.color, color), (self.normal, normal), (self.orm, orm)):
            assert src.shape[:2] == (h, w), (key, src.shape, (h, w))
            y0, x0 = max(0, y - g), max(0, x - g)
            pad = np.pad(src, ((y - y0, min(self.H, y + h + g) - y - h), (x - x0, min(self.W, x + w + g) - x - w), (0, 0)), mode='edge')
            dst[y0:y0 + pad.shape[0], x0:x0 + pad.shape[1]] = pad

    def uv(self, key, i, j, rows, cols):
        """The picture's coordinates of texel row i, column j of a patch `rows` x `cols` texels."""
        x, y, w, h = self.at[key]
        return np.stack([(x + 0.5 + j * (w - 1) / (cols - 1)) / self.W, (y + 0.5 + i * (h - 1) / (rows - 1)) / self.H], -1)

    def save(self, folder, scale=None, quality=(82, 82, 70), sizes=None):
        """Three WebP: colour, normal (y down the picture), and occlusion/roughness/metal."""
        os.makedirs(folder, exist_ok=True)
        total = 0
        for k, (kind, a) in enumerate((('color', srgb(self.color)), ('normal', self.normal), ('orm', self.orm))):
            size = (sizes or {}).get(kind)
            if size:
                a = shrink(a if kind != 'color' else lin(a), size)
                a = srgb(a) if kind == 'color' else a
            if kind == 'normal':
                a = unit(a) * 0.5 + 0.5
            im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
            path = os.path.join(folder, f'{self.name}.{kind}.webp')
            im.save(path, quality=quality[k], method=6)
            total += os.path.getsize(path)
            print(f'  {self.name}.{kind}.webp {im.size[0]}x{im.size[1]} {os.path.getsize(path) // 1024} KB')
        return total


def shrink(a, size):
    """Box-filtered to `size` = (w, h), a whole fraction of what it was."""
    fy, fx = a.shape[0] // size[1], a.shape[1] // size[0]
    return a.reshape(size[1], fy, size[0], fx, -1).mean((1, 3))


def tangent(P, base_n, n_hi, wrap=False):
    """The fine normal `n_hi` as three.js's derivative frame reads it over a mesh whose smooth normal is `base_n`."""
    du, dv = slopes(P, wrap)
    # The gradients of u and v on the surface (metres to texels), as getTangentFrame builds them, scaled by the longer.
    N = unit(base_n)
    a, b = np.cross(dv, N), np.cross(N, du)
    det = np.einsum('...i,...i->...', du, a)
    dead = np.abs(det) < 1e-10  # where the picture is pinched to a point
    det = np.where(dead, 1, det)[..., None]
    T, B = a / det, b / det
    s = np.maximum(np.maximum(np.linalg.norm(T, axis=-1), np.linalg.norm(B, axis=-1)), 1e-9)[..., None]
    T, B = T / s, B / s
    # n_hi = T x + B y + N z, in a frame that need not be square.
    vol = np.einsum('...i,...i->...', np.cross(T, B), N)
    dead |= np.abs(vol) < 1e-3
    vol = np.where(dead, 1, vol)[..., None]
    q = np.concatenate([np.einsum('...i,...i->...', x, y)[..., None] for x, y in ((np.cross(B, N), n_hi), (np.cross(N, T), n_hi), (np.cross(T, B), n_hi))], -1) / vol
    q[dead] = (0, 0, 1)
    q = np.nan_to_num(q, nan=0.0, posinf=1.0, neginf=-1.0)
    q[..., 2] = np.maximum(q[..., 2], 0.05)
    return unit(np.clip(q, -20, 20)).astype(np.float32)


class Part:
    """A light mesh: v, n, uv, c (tint, linear), t. `mesh` is the draw it goes to, `bone` what carries it, `at` its copies."""

    def __init__(self, name, mesh, bone, v, n, uv, t, c=None, at=None):
        self.name, self.mesh, self.bone, self.at = name, mesh, bone, at
        self.v, self.n, self.uv, self.t = np.asarray(v, float), unit(np.asarray(n, float)), np.asarray(uv, float), np.asarray(t, int)
        self.c = np.ones((len(self.v), 3)) if c is None else np.asarray(c, float)

    @property
    def copies(self):
        return 1 if self.at is None else len(self.at)


def grid_tris(R, C, wrap=False):
    """Two triangles a cell over R x C vertices, facing the side the cross of columns and rows points to; the shorter
    diagonal is not looked for."""
    i, j = np.meshgrid(np.arange(R - 1), np.arange(C if wrap else C - 1), indexing='ij')
    a, b = i * C + j, i * C + (j + 1) % C
    c, d = a + C, b + C
    odd = ((i + j) % 2 == 1)[..., None]
    q = np.where(np.concatenate([odd] * 6, -1), np.stack([a, b, c, b, d, c], -1), np.stack([a, b, d, a, d, c], -1))
    return q.reshape(-1, 3)


def patch(atlas, key, P, rows, cols, relief=None, color=None, ao=None, rough=None, metal=None, wrap=False, name=None, mesh=None, bone='body', smooth=None, paste=True, flip=False):
    """Bake one patch into its rectangle and read its light mesh off it. P: (H, W, 3) fine points, going round in columns and
    along in rows, seen from the side cross(columns, rows) points to. relief: metres out of the surface, in the picture only.
    rows, cols: the fine rows and columns the mesh keeps. wrap: the last column is the first again (a tube)."""
    H, W = P.shape[:2]
    rows, cols = np.unique(np.clip(np.asarray(rows, int), 0, H - 1)), np.unique(np.clip(np.asarray(cols, int), 0, W - 1))
    base = normals(P, False)
    if wrap:  # the seam's two columns are one place
        m = unit(base[:, 0] + base[:, -1])
        base[:, 0] = base[:, -1] = m
    base = -base if flip else base
    soft = base if smooth is None else unit(blur(base, smooth))
    if wrap and smooth is not None:
        m = unit(soft[:, 0] + soft[:, -1])
        soft[:, 0] = soft[:, -1] = m
    low_n = soft[np.ix_(rows, cols)]
    if paste:
        fine = P if relief is None else P + base * relief[..., None]
        n_hi = normals(fine)
        if wrap:
            m = unit(n_hi[:, 0] + n_hi[:, -1])
            n_hi[:, 0] = n_hi[:, -1] = m
        n_hi = -n_hi if flip else n_hi
        # What the mesh's own shading gives at each texel.
        r = np.interp(np.arange(H), rows, np.arange(len(rows)))
        c = np.interp(np.arange(W), cols, np.arange(len(cols)))
        rr, cc = np.meshgrid(r, c, indexing='ij')
        flat_n = np.stack([ndi.map_coordinates(low_n[..., k], [rr, cc], order=1, mode='nearest') for k in range(3)], -1)
        tn = tangent(P, flat_n, n_hi)
        one = np.ones((H, W), np.float32)
        orm = np.stack([one if ao is None else ao, one * 0.8 if rough is None else np.broadcast_to(rough, (H, W)), one * 0 if metal is None else np.broadcast_to(metal, (H, W))], -1)
        atlas.paste(key, color, tn, orm)
    v = P[np.ix_(rows, cols)]
    i, j = np.meshgrid(rows, cols, indexing='ij')
    uv = atlas.uv(key, i.astype(float), j.astype(float), H, W)
    t = grid_tris(len(rows), len(cols))
    t = t[:, ::-1] if flip else t
    v, low_n, uv = v.reshape(-1, 3), low_n.reshape(-1, 3), uv.reshape(-1, 2)
    area = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1)
    return Part(name or key, mesh or atlas.name, bone, v, low_n, uv, t[area > 1e-7])


def cavity(h, sizes, wrap=False):
    """How sunk each texel is among its neighbours, metres: the mean of `sizes` blurs, less itself."""
    return np.mean([blur(h, s, wrap) - h for s in sizes], 0)


def save_parts(parts, folder, extras):
    """The meshes as plain arrays for pack.mjs."""
    os.makedirs(folder, exist_ok=True)
    blob, meta = bytearray(), []
    for p in parts:
        row = {'name': p.name, 'mesh': p.mesh, 'bone': p.bone, 'at': None if p.at is None else np.round(np.asarray(p.at, float), 4).tolist()}
        for k, a, ty in (('v', p.v, np.float32), ('n', p.n, np.float32), ('uv', p.uv, np.float32), ('c', p.c, np.float32), ('t', p.t, np.uint32)):
            raw = np.ascontiguousarray(a, ty)
            row[k] = [len(blob), int(raw.size)]
            blob += raw.tobytes()
        meta.append(row)
    with open(os.path.join(folder, 'parts.bin'), 'wb') as f:
        f.write(bytes(blob))
    with open(os.path.join(folder, 'parts.json'), 'w') as f:
        json.dump({'parts': meta, 'extras': extras}, f)
