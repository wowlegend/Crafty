"""Everything green that is cut out of a sheet: the climbing vines, palms' crowns, tufts, fan palms and flowers. The leaves are
photographs from the library, coloured again to one family and laid over each other into sprays."""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

from kit import D, LIB, Part, grid_tris, lin, mix, noise, ramp, srgb, step, unit

SHEET = 1024
VINE = [(0.0, '#2e5f0e'), (0.35, '#5d9c1c'), (0.65, '#93cf34'), (0.9, '#c9ee68'), (1.0, '#eefaa8')]
PALM = [(0.0, '#24480f'), (0.35, '#4c7f1d'), (0.65, '#83b335'), (0.9, '#bcd75c'), (1.0, '#e6ee9a')]
BLADE = [(0.0, '#2f5716'), (0.4, '#5c9126'), (0.75, '#95c843'), (1.0, '#d3e87c')]


def leaves(name):
    """The leaves of one library sheet, each cropped to itself, upright, as RGBA pictures."""
    im = Image.open(os.path.join(LIB, 'leaves', f'{name}.albedo.avif')).convert('RGBA')
    a = np.asarray(im)
    lab, n = ndi.label(ndi.binary_dilation(a[..., 3] > 60, iterations=2))
    out = []
    for i, s in enumerate(ndi.find_objects(lab)):
        if (lab[s] == i + 1).sum() < 900:
            continue
        b = a[s].copy()
        b[..., 3] = np.where(lab[s] == i + 1, b[..., 3], 0)
        out.append(Image.fromarray(b))
    return out


def dye(im, stops, lo=0.03, hi=0.97, shift=0.0, gain=1.0):
    """The leaf's own light and dark, stretched over a ramp."""
    a = np.asarray(im).astype(np.float32) / 255
    l = a[..., :3] @ np.array([0.3, 0.6, 0.1], np.float32)
    on = a[..., 3] > 0.5
    p, q = np.quantile(l[on], [0.04, 0.96])
    t = np.clip((l - p) / max(q - p, 1e-3), 0, 1) * (hi - lo) + lo
    c = srgb(ramp(np.clip(0.5 + (t - 0.5) * gain + shift, 0, 1), stops))
    return Image.fromarray((np.dstack([c, a[..., 3]]) * 255 + 0.5).astype(np.uint8))


def lay(sheet, leaf, x, y, size, turn, light=1.0, shadow=0.45):
    """One leaf on a spray: scaled to `size` tall, its stalk at (x, y), turned clockwise, over a soft shadow."""
    k = size / leaf.height
    im = leaf.resize((max(2, int(leaf.width * k)), max(2, int(size))), Image.LANCZOS)
    pad = Image.new('RGBA', (int(size * 2.4),) * 2, (0, 0, 0, 0))
    c = pad.width // 2
    pad.paste(im, (c - im.width // 2, c - im.height))
    pad = pad.rotate(-turn, Image.BICUBIC)
    if light != 1:
        b = np.asarray(pad).astype(np.float32)
        b[..., :3] = np.clip(b[..., :3] * light, 0, 255)
        pad = Image.fromarray(b.astype(np.uint8))
    at = (int(x - c), int(y - c))
    if shadow:
        # Darken what is already there, never the air.
        al = pad.getchannel('A').filter(ImageFilter.GaussianBlur(size * 0.05))
        dark = Image.new('RGBA', sheet.size, (0, 0, 0, 0))
        m = Image.new('L', sheet.size, 0)
        m.paste(al, (at[0] + int(size * 0.03), at[1] + int(size * 0.07)))
        s = np.asarray(sheet).astype(np.float32)
        s[..., :3] *= (1 - shadow * np.asarray(m, np.float32) / 255)[..., None]
        sheet.paste(Image.fromarray(s.astype(np.uint8)))
    sheet.alpha_composite(pad, (max(0, at[0]), max(0, at[1])), (max(0, -at[0]), max(0, -at[1])))


def bloom(size, petals, lobes=5, throat='#fff6d8', heart='#ffd24a', star=0.0):
    """An open trumpet seen from the front."""
    n = size * 2
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    edge = 0.86 + 0.07 * np.cos(a * lobes) + 0.02 * np.cos(a * lobes * 3 + 1)
    t = np.clip(r / edge, 0, 1)
    ray = 0.5 + 0.5 * np.cos(a * lobes * 6)
    c = ramp(np.clip(t * 0.9 + 0.08 * ray, 0, 1), petals)
    c = mix(c, lin(throat), step(0.36, 0.10, r))
    c = mix(c, lin(throat), star * np.exp(-((np.abs(((a / (2 * np.pi) * lobes) % 1) - 0.5) - 0.0) / 0.05) ** 2) * step(0.95, 0.3, t))
    c = mix(c, lin(heart), step(0.12, 0.05, r))
    c = c * (0.78 + 0.28 * t + 0.10 * np.cos(a * lobes) * t)[..., None]
    al = step(1.0, 0.95, r / edge)
    im = Image.fromarray((np.dstack([srgb(np.clip(c, 0, 1)), al]) * 255).astype(np.uint8))
    return im.resize((size, size), Image.LANCZOS)


PINK = [(0.0, '#fff0f6'), (0.35, '#ffb3d1'), (0.75, '#ff6fa8'), (1.0, '#e8488c')]
WHITE = [(0.0, '#fffbe6'), (0.5, '#ffffff'), (1.0, '#e9ecf2')]


def tuft(w, h, seed, blades=34, flowers=()):
    """Grass drawn blade by blade, dark at the root and light at the tip."""
    k = 3
    im = Image.new('RGBA', (w * k, h * k), (0, 0, 0, 0))
    rng = np.random.default_rng(seed)
    d = ImageDraw.Draw(im)
    for b in range(blades):
        x0 = w * k * (0.5 + 0.30 * rng.normal() * 0.6)
        tall = h * k * rng.uniform(0.55, 0.97) * (1 - 0.55 * min(1, abs(x0 / (w * k) - 0.5) * 2))
        lean = (x0 / (w * k) - 0.5) * w * k * 0.9 + rng.normal() * w * k * 0.10
        wide = w * k * rng.uniform(0.014, 0.026)
        tone = rng.uniform(-0.16, 0.16) + 0.28 * b / blades - 0.10
        seg = 14
        for i in range(seg):
            q = []
            for j, s in ((i, 1), (i + 1, 1), (i + 1, -1), (i, -1)):
                t = j / seg
                q.append((x0 + lean * t ** 1.9 + s * wide * (1 - t) ** 0.7, h * k - 1 - tall * (t - 0.10 * t ** 3 * abs(lean) / (w * k) * 2)))
            c = srgb(ramp(np.array(np.clip(0.18 + 0.72 * i / seg + tone, 0, 1)), BLADE))
            d.polygon(q, fill=tuple(int(v * 255) for v in c) + (255,))
    im = im.resize((w, h), Image.LANCZOS)
    for f, x, y, s in flowers:
        im.alpha_composite(f.resize((s, s), Image.LANCZOS), (int(x * w - s / 2), int(y * h - s / 2)))
    return im


class Leaves:
    """The sheet, and where each picture is on it."""

    def __init__(self):
        self.im = Image.new('RGBA', (SHEET, SHEET), (0, 0, 0, 0))
        self.at = {}

    def put(self, key, im, x, y):
        self.im.paste(im, (x, y))
        self.at[key] = (x, y, im.width, im.height)

    def uv(self, key, u, v):
        x, y, w, h = self.at[key]
        return np.stack(np.broadcast_arrays((x + 0.5 + np.asarray(u) * (w - 1)) / SHEET, (y + 0.5 + np.asarray(v) * (h - 1)) / SHEET), -1)

    def save(self, path, size=1024, quality=80):
        a = np.asarray(self.im).astype(np.float32)
        al = a[..., 3]
        # The clear air takes the colour of the nearest leaf, so no dark rim shows round a leaf far off.
        _, (i, j) = ndi.distance_transform_edt(al < 128, return_indices=True)
        rgb = np.where((al < 128)[..., None], a[i, j, :3], a[..., :3])
        out = Image.fromarray(np.dstack([rgb, al]).astype(np.uint8))
        if size != SHEET:
            out = out.resize((size, size), Image.LANCZOS)
        out.save(path, quality=quality, method=6, exact=True, alpha_quality=80)
        print(f'  leaf.color.webp {size}x{size} {os.path.getsize(path) // 1024} KB')


def sheet():
    s = Leaves()
    rng = np.random.default_rng(5)
    hearts = [dye(l, VINE, shift=k) for l in leaves('deltoid') for k in (0.0,)]
    pink, white = bloom(150, PINK, star=0.55), bloom(150, WHITE, heart='#ffdf6b')
    # Two sprays of hanging heart leaves, one in flower.
    for n, (x, flowers) in enumerate(((0, ()), (384, ((0.30, 0.36, pink), (0.67, 0.58, pink), (0.52, 0.22, white))))):
        im = Image.new('RGBA', (384, 384), (0, 0, 0, 0))
        spots = []
        for i in range(19):
            a, r = i * 2.4 + rng.uniform(-0.2, 0.2), 128 * np.sqrt((i + 0.5) / 19)
            spots.append((192 + np.cos(a) * r * 0.95, 142 + np.sin(a) * r * 0.95, r))
        for i, (px, py, r) in enumerate(sorted(spots, key=lambda q: -q[2])):
            turn = 180 + (192 - px) * -0.38 + rng.uniform(-22, 22)
            l = hearts[rng.integers(len(hearts))]
            lay(im, l, px, py - 40, rng.uniform(116, 150), -turn, 0.66 + 0.42 * i / 18)
        for fx, fy, f in flowers:
            q = f.resize((96, 96), Image.LANCZOS)
            im.alpha_composite(q, (int(fx * 384 - 48), int(fy * 384 - 48)))
        s.put(f'spray{n}', im, x, 0)
    big = dye(leaves('deltoid')[0], VINE, shift=0.08)
    s.put('heart', big.resize((160, 190), Image.LANCZOS), 768, 0)
    s.put('pink', pink.resize((128, 128), Image.LANCZOS), 768, 192)
    s.put('white', white.resize((128, 128), Image.LANCZOS), 896, 192)
    s.put('heart2', dye(leaves('deltoid')[-1], VINE, shift=-0.04).resize((96, 126), Image.LANCZOS), 928, 0)
    f = max(leaves('frond'), key=lambda q: q.height)
    f = dye(f, PALM, gain=1.05).rotate(-90, expand=True)
    s.put('frond', f.resize((640, 236), Image.LANCZOS), 0, 384)
    fan = dye(max(leaves('fan'), key=lambda q: q.height), PALM, shift=0.05)
    s.put('fan', fan.resize((250, 252), Image.LANCZOS), 0, 624)
    yellow = bloom(64, [(0, '#fff6c0'), (0.6, '#ffe04a'), (1, '#ffb81f')])
    s.put('tuft0', tuft(256, 190, 11), 256, 624)
    s.put('tuft1', tuft(256, 190, 12, 26), 512, 624)
    s.put('tuft2', tuft(256, 230, 13, 22, [(pink, 0.32, 0.20, 40), (white, 0.60, 0.13, 38), (yellow, 0.46, 0.34, 34), (white, 0.74, 0.36, 30), (pink, 0.52, 0.52, 30)]), 768, 624)
    # The vines' own bark, round and round, as a strip that repeats along its length.
    h, w = 90, 1000
    v, u = np.mgrid[0:h, 0:w]
    a = v / h * 2 * np.pi
    P = np.stack([np.cos(u / w * 2 * np.pi) * 3, np.sin(u / w * 2 * np.pi) * 3, a * 0], -1) + np.stack([0 * a, np.cos(a) * 0.35, np.sin(a) * 0.35], -1)
    twist = np.sin(a * 3 + u / w * 2 * np.pi * 14)
    t = 0.5 + 0.22 * twist + 0.35 * noise(P * np.array([1, 1, 1]), 0.16, 3, 301) + 0.25 * noise(P, 0.6, 2, 302)
    c = ramp(np.clip(t, 0, 1), [(0, '#4a3517'), (0.35, '#7d6428'), (0.6, '#a08f3c'), (0.85, '#b9bb58'), (1, '#dbe08a')])
    s.put('stem', Image.fromarray((np.dstack([srgb(c), np.ones((h, w))]) * 255).astype(np.uint8)), 0, 900)
    return s


# ---------------------------------------------------------------------------------------------------------------- meshes

def euler(R):
    """(yaw, pitch, roll) of a rotation, for three's Euler(pitch, yaw, roll, 'YXZ')."""
    p = np.arcsin(np.clip(-R[1, 2], -1, 1))
    return np.arctan2(R[0, 2], R[2, 2]), p, np.arctan2(R[1, 0], R[1, 1])


def turn(yaw=0.0, pitch=0.0, roll=0.0):
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    return np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])


def row(p, R=None, size=1.0, tint=1.0):
    s, t = np.broadcast_to(size, 3), np.broadcast_to(tint, 3)
    return [*p, *(euler(R) if R is not None else (0, 0, 0)), *s, *t]


def card(sheet, key, w, h, bend=0.0, name=None, top=0.5, lift=0.35):
    """A picture on a cloth of 2 x 2 cells, its middle bowed toward the viewer, hung by its middle (`top` how far down). Its
    normals fan out, so a wall of them shades like one mass."""
    u, v = np.meshgrid([0, 0.5, 1], [0, 0.5, 1])
    x, y = (u - 0.5) * w, (top - v) * h
    z = bend * (1 - (u * 2 - 1) ** 2) * (1 - 0.5 * (v * 2 - 1) ** 2)
    P = np.stack([x, y, z], -1).reshape(-1, 3)
    n = unit(np.stack([x / w * 0.9, y / h * 0.6 + lift, 0 * x + 1.0], -1)).reshape(-1, 3)
    t = np.array([[0, 3, 4], [0, 4, 1], [1, 4, 2], [2, 4, 5], [3, 6, 4], [4, 6, 7], [4, 7, 8], [4, 8, 5]])
    return Part(name or key, 'leaf', 'body', P, n, sheet.uv(key, u, v).reshape(-1, 2), t)


def flower(sheet, key, size):
    """A shallow cone, open to the front."""
    r = size / 2
    P = np.array([[-r, r, 0.3 * r], [r, r, 0.3 * r], [r, -r, 0.3 * r], [-r, -r, 0.3 * r], [0, 0, -0.35 * r]])
    n = unit(np.array([[-0.3, 0.5, 1], [0.3, 0.5, 1], [0.3, 0.1, 1], [-0.3, 0.1, 1], [0, 0.3, 1]]))
    return Part(key, 'leaf', 'body', P, n, sheet.uv(key, [0, 1, 1, 0, 0.5], [0, 0, 1, 1, 0.5]), np.array([[0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]])[:, ::-1])


def frond(sheet, name, length, wide, rise, fall, fold=0.34, n=7):
    """A palm leaf out along z: it rises, then falls, folded along its rib."""
    t = np.linspace(0, 1, n)
    z = length * (t - 0.16 * t ** 2 * (fall / length + 0.3))
    y = rise * np.sin(np.minimum(t * 1.6, np.pi / 2)) - fall * t ** 2.3
    half = wide * 0.5 * np.ones(n)
    C = np.stack([0 * t, y, z], -1)
    T = unit(np.gradient(C, axis=0))
    up = unit(np.cross(T, np.array([1.0, 0, 0])))
    P = np.stack([C + np.stack([s * half * np.cos(fold), 0 * t, 0 * t], -1) + up * (np.abs(s) * -half * np.sin(fold + 0.5 * t))[:, None] for s in (-1, 0, 1)], 1)
    N = np.stack([unit(up + np.array([s * 0.5, 0.25, 0])) for s in (-1, 0, 1)], 1)
    uv = sheet.uv('frond', np.repeat(t[:, None], 3, 1), np.broadcast_to([0.0, 0.5, 1.0], (n, 3)))
    p = Part(name, 'leaf', 'body', P.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), grid_tris(n, 3))
    q = p.v[p.t]
    if np.cross(q[0, 1] - q[0, 0], q[0, 2] - q[0, 0])[1] < 0:
        p.t = p.t[:, ::-1]
    return p


def cross(sheet, key, w, h, name=None):
    """A tuft: two cards that cross, their normals up, so it takes the light of the ground it grows from."""
    V, N, U, T = [], [], [], []
    for k, a in enumerate((0.3, 0.3 + np.pi / 2)):
        d = np.array([np.cos(a), 0, np.sin(a)])
        f = np.array([-np.sin(a), 0, np.cos(a)])
        for u, v in ((0, 0), (1, 0), (1, 1), (0, 1)):
            V.append(d * (u - 0.5) * w + f * 0.10 * h * (1 - v) + [0, (1 - v) * h - 0.05, 0]); N.append([d[0] * (u - 0.5) * 0.5, 1, d[2] * (u - 0.5) * 0.5]); U.append(sheet.uv(key, u, v))
        T += [[k * 4, k * 4 + 2, k * 4 + 1], [k * 4, k * 4 + 3, k * 4 + 2]]
    p = Part(name or key, 'leaf', 'body', np.array(V), np.array(N, float), np.array(U), np.array(T))
    p.c = np.where(p.v[:, 1:2] < 0.1, 0.72, 1.12) * np.ones((1, 3))
    return p


def rope(sheet, name, length, half, free):
    """The stems of a vine: three as thick as an arm that wind about each other in the middle, and a thinner pair that wander out
    to its edges. y runs up it, z stands off the face. A free one thins to a point below."""
    V, N, U, T = [], [], [], []
    many = 32 if free else 22
    rng = np.random.default_rng(len(name))
    lines = [(0.30 * half, 1.5, k * 2 * np.pi / 3, 0.16, 0.15) for k in range(3)] + [(0.62 * half, 3.4, 0.6, 0.085, 0.04), (0.66 * half, 3.9, 3.5, 0.085, 0.04)]
    for amp, turn_, ph, r, z in lines:
        seg, side = (many, 5) if r > 0.1 else (many * 5 // 8, 3)
        y = np.linspace(-0.25, length + 0.3, seg)
        a = y / turn_ * 2 * np.pi / 1.6 + ph
        x = amp * np.sin(a) + (0.08 * np.sin(y * 2.1 + ph))
        d = z + 0.14 * np.cos(a) * (r > 0.1) + 0.10
        thin = np.clip((y + 0.4) / 2.2, 0.12, 1) if free else np.ones(seg)
        C = np.stack([x, y, d], -1)
        Tn = unit(np.gradient(C, axis=0))
        u = unit(np.cross(Tn, np.array([0, 0, 1.0])))
        w = np.cross(u, Tn)
        b = len(V)
        for i in range(seg):
            for j in range(side + 1):
                q = j / side * 2 * np.pi
                n = u[i] * np.cos(q) + w[i] * np.sin(q)
                V.append(C[i] + n * r * thin[i]); N.append(n); U.append(sheet.uv('stem', (y[i] * 0.42) % 2 / 2 if False else np.clip((i / (seg - 1)) * 0.98 + 0.01, 0, 1), j / side))
        t = grid_tris(seg, side + 1) + b
        v = np.array(V)
        f = t[len(t) // 2]
        if np.dot(np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]]), N[f[0]]) < 0:
            t = t[:, ::-1]
        T.append(t)
    p = Part(name, 'leaf', 'body', np.array(V), np.array(N), np.array(U), np.concatenate(T))
    p.c = np.full((len(V), 3), 1.0)
    return p
