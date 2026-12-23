"""The ship's pictures: one sheet of stuffs for everything solid (planks, beam, paint, rope, iron, gold), one of sails, a
small one of lit glass, and the weave of the sailcloth. Colours come from palette.json, stuffs from the CC0 texture library.

    python3 textures.py <library>/textures ../../../src/ship/textures

The sheet is rows: along x every row repeats (2.4 m of ship), down y each row is one stuff, so a whole ship is one material.
Each row is near white, and build.mjs tints it to the palette by vertex colour (sheet.json carries each row's own mean)."""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
LIB, OUT = sys.argv[1], sys.argv[2]
SIZE = 1024
# name: rows of pixels, metres of ship from its top to its bottom
ROWS = [(f'plank{i}', 84, 0.21) for i in range(6)] + [('beam', 164, 0.36), ('paint', 124, 0.31), ('rope', 56, 0.14), ('iron', 80, 0.2), ('gold', 80, 0.2)]
PAL = json.load(open(os.path.join(HERE, 'palette.json')))
rng = np.random.default_rng(7)


def lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def load(name, kind='color'):
    return np.asarray(Image.open(os.path.join(LIB, f'{name}.{kind}.webp')).convert('RGB'), dtype=np.float64) / 255


def resize(a, w, h):
    if a.ndim == 2:
        return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS), dtype=np.float64)
    return np.stack([resize(a[..., i], w, h) for i in range(a.shape[2])], -1)


def blur(a, sx, sy):
    """A wrapped gaussian by FFT."""
    fy, fx = np.fft.fftfreq(a.shape[0]), np.fft.fftfreq(a.shape[1])
    k = np.exp(-2 * (np.pi ** 2) * ((fx[None] * sx) ** 2 + (fy[:, None] * sy) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * k))


def noise(h, w, sx, sy, seed):
    n = blur(np.random.default_rng(seed).standard_normal((h, w)), sx, sy)
    return n / n.std()


def save(name, a, q, lossless=False):
    path = os.path.join(OUT, name)
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=q, method=6, lossless=lossless)
    print(name, os.path.getsize(path) // 1024, 'KB')


def normals(h, strength):
    """Tangent normals of a height picture, g along the picture's own down (the sheets load unflipped)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5


def warm(v, k):
    """A picture of tones round 1 as wood: the darker the grain, the redder."""
    v = np.clip(1 + (v - 1) * k, 0.05, None)
    return np.stack([v ** 0.86, v ** 1.02, v ** 1.2], -1)


def stuffs():
    honey = load('planks-honey').transpose(1, 0, 2)          # planks along x, 64 pixels each
    grain = load('wood-grain-3', 'orh')[..., 2]
    grain = grain - blur(grain, 60, 60)
    pale = load('wood-grain-4')
    iron = load('iron')
    col, hgt, rough, metal, ao = (np.zeros((SIZE, SIZE, 3)), np.zeros((SIZE, SIZE)), np.ones((SIZE, SIZE)), np.zeros((SIZE, SIZE)), np.ones((SIZE, SIZE)))
    y, meta = 0, {}
    picks = [1, 3, 5, 6, 9, 14]
    for name, n, metres in ROWS:
        yy = (np.arange(n) + 0.5) / n
        edge = np.minimum(yy, 1 - yy)[:, None] * n           # pixels to the row's edge
        x = np.arange(SIZE)[None]
        g = np.roll(grain, rng.integers(SIZE), 1)[(y * 3) % (SIZE - n):][:n]
        if name.startswith('plank'):
            i = int(name[5:])
            s = lin(resize(honey[picks[i] * 64 + 3:picks[i] * 64 + 61], SIZE, n))
            lum = s.mean(-1)
            base = blur(np.repeat(lum.mean(0)[None], 8, 0), 90, 0)[0]
            s = s / base[None, :, None]                       # joints in the source change its tone; ours are at x = 0
            s = warm(s.mean(-1) / s.mean(), 1.3) * 0.62
            s *= (1 + g * 0.55)[..., None]
            end = np.minimum(x, SIZE - x)                     # pixels to the plank's end
            seam = np.clip((edge - 0.4) / 3.2, 0, 1) * np.clip((end - 0.6) / 2.6, 0, 1)
            wear = np.clip((edge + 1) / 13, 0, 1) ** 0.5
            shade = (0.2 + 0.8 * seam) * (0.88 + 0.12 * wear)
            h = np.minimum(np.clip(edge / 5, 0, 1), np.clip(end / 5, 0, 1)) ** 0.6 * 2.2 + g * 1.7
            r = 0.62 - 0.1 * g + 0.25 * (1 - seam)
            for cx in (15, SIZE - 15):                        # two trenails at each end
                for cy in (0.27, 0.73):
                    d = np.hypot(x - cx, np.arange(n)[:, None] - cy * n)
                    k = np.clip(5.2 - d, 0, 1)
                    s = s * (1 - 0.35 * k[..., None])
                    ring = np.exp(-((d - 5.2) ** 2) / 1.2)
                    shade = shade * (1 - 0.45 * ring)
                    h = h - ring * 0.8
            s = s * shade[..., None]
            a = 0.5 + 0.5 * seam
        elif name == 'beam':
            p = lin(resize(pale[300:300 + n * 2], SIZE, n))
            s = warm(p.mean(-1) / p.mean(), 1.7) * 0.6 * (1 + g * 0.8)[..., None]
            h, r, a = g * 2.2, 0.55 - 0.15 * g, 1
        elif name == 'paint':
            brush = noise(n, SIZE, 60, 0.8, 3) * 0.028 + noise(n, SIZE, 30, 12, 4) * 0.03
            s = np.repeat((0.8 * (1 + brush + g * 0.12))[..., None], 3, -1)
            h, r, a = brush * 7 + g * 0.7, 0.48 + brush * 1.2, 1
        elif name == 'rope':
            v = np.arange(n)[:, None] / n
            tw = (x / SIZE * 48 + v * 2) % 1                  # laid strands, crossing the row twice round
            lay = np.sin(np.pi * tw)
            fib = np.sin((x / SIZE * 48 * 6 + v * 22) * 2 * np.pi) * 0.5 + 0.5
            s = np.repeat((0.7 * (0.34 + 0.66 * lay ** 0.7) * (0.86 + 0.2 * fib) * (1 + noise(n, SIZE, 3, 2, 5) * 0.05))[..., None], 3, -1)
            h, r, a = lay ** 0.6 * 5 + fib * 0.5, np.full((n, SIZE), 0.85), 0.5 + 0.5 * lay
        elif name == 'iron':
            t = lin(iron[200:200 + n]); t = t / t.mean((0, 1))
            pit = noise(n, SIZE, 3.5, 3.5, 6)
            s = 0.6 * (1 + (t - 1) * 0.7) * (1 + pit * 0.05)[..., None]
            h, r, m, a = pit * 0.7, 0.55 + pit * 0.05, 0.3, 1
        else:  # gold
            t = noise(n, SIZE, 14, 14, 8); f = noise(n, SIZE, 2.5, 2.5, 9)
            s = 0.8 * np.stack([1 + t * 0.03, 1 + t * 0.05, 1 + t * 0.1], -1) * (1 + f * 0.02)[..., None]
            h, r, m, a = f * 0.3 + t * 0.6, 0.27 + t * 0.045 + f * 0.02, 0.72, 1
        sl = slice(y, y + n)
        col[sl], hgt[sl], rough[sl], ao[sl] = s, h, r, a
        metal[sl] = m if name in ('iron', 'gold') else 0
        meta[name] = {'y': y, 'h': n, 'm': metres, 'mean': [round(float(v), 4) for v in s.mean((0, 1))]}
        y += n
    col[y:], hgt[y:], rough[y:], metal[y:] = col[y - 1], hgt[y - 1], rough[y - 1], metal[y - 1]
    json.dump({'size': SIZE, 'u': 2.4, 'rows': meta}, open(os.path.join(HERE, 'sheet.json'), 'w'), indent=1)
    save('ship-color.webp', srgb(col), 84)
    # A row's edge is no cliff: slopes are taken row by row.
    nm = np.concatenate([normals(np.pad(hgt[m['y']:m['y'] + m['h']], ((1, 1), (0, 0)), 'edge'), 0.42)[1:-1] for m in meta.values()] + [np.full((SIZE - y, SIZE, 3), 0.5) + [0, 0, 0.5]])
    save('ship-normal.webp', nm, 82)
    orm = np.stack([ao, np.clip(rough, 0.05, 1), metal], -1)
    save('ship-orm.webp', resize(orm, 512, 512), 80)


# ---- the emblem ------------------------------------------------------------------------------------------------------
EMB = json.load(open(os.path.join(HERE, 'emblem.json')))


def curve(pts, closed=True, k=14):
    """A smooth line through the points; a point with a third number is a corner."""
    n, out = len(pts), []
    P = [np.array(p[:2], float) for p in pts]
    sharp = [len(p) > 2 for p in pts]
    for i in range(n if closed else n - 1):
        a, b = P[i], P[(i + 1) % n]
        pa = P[i - 1] if (closed or i) and not sharp[i] else a
        nb = P[(i + 2) % n] if (closed or i + 2 < n) and not sharp[(i + 1) % n] else b
        ma, mb = (b - pa) / 2, (nb - a) / 2
        for t in np.arange(k) / k:
            out.append((2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * ma + (-2 * t**3 + 3 * t**2) * b + (t**3 - t**2) * mb)
    if not closed:
        out.append(P[-1])
    return np.array(out)


def whole(half):
    """The outline with its mirror: the half runs from the middle line to the middle line."""
    left = [[-p[0], *p[1:]] for p in half[::-1] if p[0] > 1e-6]
    return half + left


def emblem(img, cx, cy, s, ink, paper, blades=True):
    """Draw the mark `s` pixels to the unit, its middle at (cx, cy), in `ink` with `paper` showing through."""
    d = ImageDraw.Draw(img)
    at = lambda P: [(cx + p[0] * s, cy - p[1] * s) for p in P]
    if blades:
        for side in (-1, 1):
            R = lambda a, p: np.array([side * (p[0] * np.cos(a) - p[1] * np.sin(a)), p[0] * np.sin(a) + p[1] * np.cos(a) - 0.12])
            a = -np.radians(52)
            t = np.linspace(0, 1, 30)
            mid = np.stack([0.2 * np.sin(t * np.pi * 0.9) * 0.9, -0.75 + 2.35 * t], -1)
            wide = 0.085 * (1 + 0.55 * t) * np.clip((1 - t) * 6, 0, 1) ** 0.6
            blade = np.concatenate([mid - np.stack([wide, 0 * t], -1), (mid + np.stack([wide, 0 * t], -1))[::-1]])
            d.polygon(at([R(a, p) for p in blade]), fill=ink)
            th = np.linspace(0, 2 * np.pi, 40)
            d.polygon(at([R(a, (0.03 + 0.2 * np.cos(q), -0.78 + 0.075 * np.sin(q))) for q in th]), fill=ink)
            d.polygon(at([R(a, p) for p in ((-0.055, -0.8), (0.055, -0.8), (0.07, -1.18), (-0.04, -1.18))]), fill=ink)
            d.polygon(at([R(a, (0.015 + 0.1 * np.cos(q), -1.22 + 0.1 * np.sin(q))) for q in th]), fill=ink)
        halo = curve(whole(EMB['skull'])) * 1.09
        d.polygon(at(halo), fill=paper)
    d.polygon(at(curve(whole(EMB['skull']))), fill=ink)
    for key in ('ear', 'eye'):
        c = curve(EMB[key])
        for side in (-1, 1):
            d.polygon(at(c * [side, 1]), fill=paper)
    d.polygon(at(curve(whole(EMB['nose']))), fill=paper)
    m = curve(EMB['mouth'], closed=False)
    d.line(at(m), fill=paper, width=int(s * 0.055), joint='curve')
    for x in EMB['teeth']:
        y = np.interp(x, m[:, 0], m[:, 1])
        d.line(at([(x, y + 0.075), (x * 0.96, y - 0.1)]), fill=paper, width=int(s * 0.045))


# ---- the sails: one picture, a box for each (sailBoxes in sheet terms: x0, y0, x1, y1 of 1024) -------------------------
BOX = {'main': (0, 0, 1024, 608), 'jib': (0, 616, 340, 1024), 'top': (348, 616, 748, 1024), 'flag': (756, 616, 1024, 760)}


def cloth(w, h, base, seed, seams=(), hem=9):
    """Linen: base colour, weather, stitched seams at the given x (0..1), a doubled hem."""
    c = np.ones((h, w, 3)) * lin(hexc(base))
    t = noise(h, w, 90, 60, seed) * 0.035 + noise(h, w, 18, 26, seed + 1) * 0.022 + noise(h, w, 1.0, 1.0, seed + 2) * 0.012
    c *= (1 + t)[..., None]
    c *= 1 + (noise(h, w, 60, 90, seed + 3) * 0.02)[..., None] * np.array([0.2, 0.6, 1.6])
    x = np.arange(w)[None]
    y = np.arange(h)[:, None]
    for s in seams:
        d = x - s * w
        c *= (1 - 0.16 * np.exp(-(d ** 2) / 2.2) - 0.07 * ((d > 0) & (d < 6)))[..., None]
        c *= (1 + 0.06 * np.exp(-((d - 7) ** 2) / 3))[..., None]
    e = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y))
    c *= np.where(e < hem, 0.88, 1)[..., None]
    c *= (1 - 0.3 * np.exp(-((e - hem) ** 2) / 1.5))[..., None]
    dash = ((x + y) % 7 < 4) & (np.abs(e - hem * 0.55) < 0.8)
    c *= np.where(dash, 0.8, 1)[..., None]
    return c


def sails():
    atlas = np.ones((SIZE, SIZE, 3)) * lin(hexc(PAL['sail']))
    S = 4

    def put(name, a):
        x0, y0, x1, y1 = BOX[name]
        atlas[y0:y1, x0:x1] = a

    def mask(name, draw):
        """An antialiased 0..1 picture drawn four times as big."""
        x0, y0, x1, y1 = BOX[name]
        im = Image.new('L', ((x1 - x0) * S, (y1 - y0) * S), 0)
        draw(im)
        return np.asarray(im.resize((x1 - x0, y1 - y0), Image.LANCZOS), dtype=np.float64)[..., None] / 255

    # The mainsail: u runs from the mast to the leech, broad faded stripes between the seams.
    x0, y0, x1, y1 = BOX['main']
    w, h = x1 - x0, y1 - y0
    seams = [i / 9 for i in range(1, 9)]
    c = cloth(w, h, PAL['sail'], 20, seams, 10)
    red = np.zeros((h, w))
    x = np.arange(w)[None] / w
    wob = noise(h, w, 10, 30, 31) * 0.0006
    for i in (1, 3, 5, 7):
        a, b = i / 9, (i + 1) / 9
        red = np.maximum(red, np.clip((x + wob - a) * w / 1.6, 0, 1) * np.clip((b - x - wob) * w / 1.6, 0, 1))
    fade = np.clip(0.9 + noise(h, w, 40, 70, 32) * 0.05 + noise(h, w, 2.5, 8, 33) * 0.035, 0, 1)
    dye = lin(hexc(PAL['sailRed'])) / lin(hexc(PAL['sail']))
    c = c * (1 - (red * fade)[..., None] * (1 - dye))
    yy = np.arange(h)[:, None] / h
    for rv in (0.70, 0.84):                                   # two reef bands with their points
        d = (yy - rv) * h
        c *= (1 - 0.13 * (np.abs(d) < 5) - 0.2 * np.exp(-((np.abs(d) - 5) ** 2) / 1.2))[..., None]
        for k in range(18):
            px, py = (k + 0.5) / 18 * w, rv * h
            dx, dy = np.arange(w)[None] - px, np.arange(h)[:, None] - py
            c *= (1 - 0.55 * np.clip(2.6 - np.hypot(dx, dy), 0, 1))[..., None]
            tail = (np.abs(dx - np.sin(dy * 0.12) * 1.5) < 1.5) & (dy > 0) & (dy < 24)
            c = np.where(tail[..., None], lin(hexc(PAL['rope'])) * 0.95, c)
    for px, py, pw, ph, tone in ((0.262, 0.42, 62, 50, '#e2cfa2'), (0.70, 0.17, 54, 64, '#c9b184')):  # two patches, sewn on
        X, Y = np.arange(w)[None] - px * w, np.arange(h)[:, None] - py * h
        X, Y = X + Y * 0.1, Y - X * 0.1
        inn = (np.abs(X) < pw / 2) & (np.abs(Y) < ph / 2)
        rim = np.maximum(np.abs(X) - pw / 2, np.abs(Y) - ph / 2)
        c = np.where(inn[..., None], lin(hexc(tone)) * (1 + noise(h, w, 6, 6, 40) * 0.03)[..., None], c)
        st = (np.abs(rim) < 4) & (((X + Y) % 9) < 2.4)
        c = np.where(st[..., None], lin(hexc('#6b4a33')), c)
        c *= (1 - 0.25 * np.exp(-(rim ** 2) / 2))[..., None]
    put('main', c)

    # The jib: v up the stay, u across; a red foot and a red luff.
    x0, y0, x1, y1 = BOX['jib']
    w, h = x1 - x0, y1 - y0
    c = cloth(w, h, PAL['sail'], 50, [1 / 4, 2 / 4, 3 / 4], 9)
    yy = np.arange(h)[:, None] / h
    band = np.zeros((h, w))
    for a, b in ((0.66, 0.8), (0.38, 0.52)):
        band = np.maximum(band, np.clip((yy - a) * h / 1.6, 0, 1) * np.clip((b - yy) * h / 1.6, 0, 1))
    fade = np.clip(0.9 + noise(h, w, 40, 40, 52) * 0.05 + noise(h, w, 8, 2.5, 53) * 0.03, 0, 1)
    c = c * (1 - (band * fade)[..., None] * (1 - lin(hexc(PAL['sailRed'])) / lin(hexc(PAL['sail']))))
    put('jib', c)

    # The topsail: the mark.
    x0, y0, x1, y1 = BOX['top']
    w, h = x1 - x0, y1 - y0
    c = cloth(w, h, PAL['sail'], 60, [0.2, 0.4, 0.6, 0.8], 9)
    k = mask('top', lambda im: emblem(im, w * S / 2, h * S * 0.47, w * S * 0.29, 255, 0))
    k = k * np.clip(0.93 + noise(h, w, 0.8, 7, 61) * 0.02 + noise(h, w, 40, 40, 62) * 0.02, 0, 1)[..., None]
    c = c * (1 - k) + lin(hexc(PAL['ink'])) * k
    put('top', c)

    # The flag: u from the hoist to the fly.
    x0, y0, x1, y1 = BOX['flag']
    w, h = x1 - x0, y1 - y0
    c = cloth(w, h, PAL['flag'], 70, [], 5)
    k = mask('flag', lambda im: emblem(im, h * S * 0.62, h * S * 0.52, h * S * 0.36, 255, 0, blades=False))
    c = c * (1 - k) + lin(hexc(PAL['flagInk'])) * k
    red = mask('flag', lambda im: [ImageDraw.Draw(im).rectangle((0, 0, w * S, h * S * 0.09), fill=255), ImageDraw.Draw(im).rectangle((0, h * S * 0.91, w * S, h * S), fill=255)])
    c = c * (1 - red) + lin(hexc(PAL['crimson'])) * red
    put('flag', c)
    save('sails-color.webp', srgb(atlas), 86)

    # The weave and the soft creases, one tile: 1.2 m of cloth.
    n = 512
    X, Y = np.meshgrid(np.arange(n), np.arange(n))
    weave = np.sin(X * 2 * np.pi / 4) * np.where((Y // 2) % 2, 1, -1) * 0.25 + np.sin(Y * 2 * np.pi / 4) * np.where((X // 2) % 2, 1, -1) * 0.25
    crease = noise(n, n, 9, 34, 80) * 1.7 + noise(n, n, 30, 12, 81) * 1.6 + noise(n, n, 5, 6, 82) * 0.28
    save('cloth-normal.webp', normals(weave * 0.5 + crease, 0.4), 74)


def glass():
    """Leaded diamond panes with a warm room behind (left), and a flame in a lantern (right)."""
    n, S = 256, 4
    im = Image.new('RGB', (n * S, n // 2 * S))
    y, x = np.mgrid[0:n // 2, 0:n // 2] / (n / 2)
    warm = lin(hexc('#ffb03c'))
    deep = lin(hexc('#d9560c'))
    k = np.clip(1.15 - np.hypot(x - 0.5, y - 0.62) * 1.15, 0, 1)[..., None]
    room = deep * (1 - k) + warm * k
    room = room * (1 + noise(n // 2, n // 2, 6, 6, 90) * 0.05)[..., None]
    lead = np.minimum(np.abs(((x + y * 1.0) * 4) % 1 - 0.5), np.abs(((x - y * 1.0) * 4) % 1 - 0.5))
    pane = np.clip((lead - 0.035) * 14, 0, 1)[..., None]
    room = room * (0.12 + 0.88 * pane) * (0.86 + 0.14 * np.clip(lead * 3, 0, 1)[..., None] * 2)
    f = np.exp(-(((x - 0.5) / 0.26) ** 2 + ((y - 0.56) / 0.36) ** 2))[..., None]
    lamp = deep * 0.9 * (1 - f) + lin(hexc('#ffd27a')) * f
    a = np.concatenate([room, lamp], 1)
    save('ship-glass.webp', srgb(a), 88)
    del im


os.makedirs(OUT, exist_ok=True)
json.dump(BOX, open(os.path.join(HERE, 'sails.json'), 'w')) if False else None
stuffs()
sails()
glass()
