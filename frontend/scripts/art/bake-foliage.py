"""Bakes the trees' texture layers (src/render/trees/leafLayers.js LAYERS) from photographed leaves, shoots and bark.

  python3 scripts/art/bake-foliage.py <library folder with leaves/ and textures/> [--sheet out.png]     needs numpy, scipy, pillow

A leaf layer is a real twig: photographed leaves set along drawn stems, each turned and tilted its own way, inside the
outline a crown's card is cut to (growTree.js CARD). Two files in src/render/trees/leaves/, every layer a 512 px row of both:
  detail.avif  grey: left the light and dark (the square root of the photo's light over its mean, halved), right the
               edge as a distance, 0.5 on the edge
  relief.avif  the slope in red and green; blue tells a leaf's hue (96 to 255) from wood (under 64), and on bark its height
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

S, BIG, EDGE = 512, 1024, 9
OUT = Path(__file__).resolve().parents[2] / 'src' / 'render' / 'trees' / 'leaves'
LUM = np.array([0.2126, 0.7152, 0.0722])


class Sprites:
    """The separate leaves of one sheet: linear colour, alpha and slope, each standing on its stalk."""

    def __init__(self, lib, name, least=0.004):
        im = np.asarray(Image.open(lib / 'leaves' / f'{name}.albedo.avif').convert('RGBA'), dtype=np.float32) / 255
        nm = np.asarray(Image.open(lib / 'leaves' / f'{name}.normal.avif').convert('RGB'), dtype=np.float32) / 255 * 2 - 1
        lab, n = nd.label(nd.binary_dilation(im[..., 3] > 0.4, iterations=2))
        self.all = []
        for k, sl in enumerate(nd.find_objects(lab), 1):
            m = lab[sl] == k
            if m.sum() < least * m.size * 0 + least * im[..., 3].size:
                continue
            a = im[sl][..., 3] * m
            rgb = im[sl][..., :3] ** 2.2
            foot = a[int(a.shape[0] * 0.96):].sum(0)
            x = (foot * np.arange(foot.size)).sum() / foot.sum() if foot.sum() > 0 else a.shape[1] / 2
            self.all.append((rgb, a, nm[sl][..., :2], x))
        w = sum((s[1][..., None] * s[0]).sum((0, 1)) for s in self.all) / sum(s[1].sum() for s in self.all)
        self.mean = w


class Card:
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.v = np.zeros((BIG, BIG), np.float32) + 0.8     # light over its mean
        self.h = np.zeros((BIG, BIG), np.float32)           # hue: warm above 0
        self.wood = np.zeros((BIG, BIG), np.float32)
        self.n = np.zeros((BIG, BIG, 2), np.float32)
        self.a = np.zeros((BIG, BIG), np.float32)

    def lay(self, x0, y0, x1, y1, alpha, v, h, n, wood, shade=0.34):
        """Put a patch over the card; what lies under it falls into its shade."""
        sl = np.s_[y0:y1, x0:x1]
        if shade:
            soft = nd.gaussian_filter(alpha, 9)
            self.v[sl] *= 1 - shade * soft * (1 - alpha)
        k = alpha
        self.v[sl] = self.v[sl] * (1 - k) + v * k
        self.h[sl] = self.h[sl] * (1 - k) + h * k
        self.wood[sl] = self.wood[sl] * (1 - k) + wood * k
        self.n[sl] = self.n[sl] * (1 - k[..., None]) + n * k[..., None]
        self.a[sl] = np.maximum(self.a[sl], alpha)

    def leaf(self, sp, x, y, ang, length, *, wide=1.0, light=1.0, warm=0.0, roll=None, stalk=True, contrast=1.0, wood=False):
        """A sprite from its stalk at (x, y) along `ang`, `length` texels. `roll` turns it about its own rib."""
        rgb, a, nm, foot = sp.all[self.r.integers(len(sp.all))]
        roll = self.r.normal(0, 0.55) if roll is None else roll
        roll = float(np.clip(roll, -1.1, 1.1))
        H, W = a.shape
        k = length / H
        d, right = np.array([np.cos(ang), np.sin(ang)]), np.array([np.sin(ang), -np.cos(ang)])
        ext = max(length, W * k * wide) * 1.1
        cx, cy = x + d[0] * length / 2, y + d[1] * length / 2
        x0, x1 = max(0, int(cx - ext)), min(BIG, int(cx + ext))
        y0, y1 = max(0, int(cy - ext)), min(BIG, int(cy + ext))
        if x1 - x0 < 3 or y1 - y0 < 3:
            return
        gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        dx, dy = gx - x, gy - y
        along, across = dx * d[0] + dy * d[1], dx * right[0] + dy * right[1]
        px = foot + across / (k * wide * np.cos(roll)) * (1 if self.r.random() < 0.5 else -1)
        py = H - 1 - along / k
        s = max(1.0, 1 / k)  # a sprite shrunk is softened first
        if s > 1.4:
            rgb = nd.zoom(rgb, (1 / s, 1 / s, 1), order=1); a = nd.zoom(a, 1 / s, order=1); nm = nd.zoom(nm, (1 / s, 1 / s, 1), order=1)
            px, py = px / s, py / s
        at = [py, px]
        alpha = np.clip(nd.map_coordinates(a, at, order=1, cval=0), 0, 1)
        c = np.stack([nd.map_coordinates(rgb[..., i], at, order=1, mode='nearest') for i in range(3)], -1)
        m = np.stack([nd.map_coordinates(nm[..., i], at, order=1, mode='nearest') for i in range(2)], -1)
        v = (c @ LUM) / (sp.mean @ LUM)
        v = np.clip(1 + (v - 1) * contrast, 0.12, 3.5) * light
        q = c / np.maximum(sp.mean, 1e-3)
        h = np.clip(np.log(np.maximum(q[..., 0], 0.05) / np.maximum(q[..., 1], 0.05)) * 0.5, -0.6, 0.6) + warm
        tip = self.r.normal(0, 0.22) - 0.12
        n = (m[..., 0:1] + np.sin(roll)) * right + (m[..., 1:2] + tip) * d
        # Browned stalks and the wood of a photographed shoot stay wood.
        brown = np.clip((c[..., 0] / np.maximum(c[..., 1], 1e-3) - 0.98) * 6, 0, 1) if wood else 0
        self.lay(x0, y0, x1, y1, alpha, v, h, n, brown)

    def stem(self, pts, r0, r1, light=0.9):
        pts = np.asarray(pts, float)
        seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); run = np.concatenate([[0], np.cumsum(seg)]); n = max(2, int(run[-1] / 3))
        t = np.linspace(0, run[-1], n)
        p = np.stack([np.interp(t, run, pts[:, i]) for i in (0, 1)], 1)
        rad = np.linspace(r0, r1, n)
        x0, y0 = np.maximum(0, (p.min(0) - r0 - 3)).astype(int); x1, y1 = np.minimum(BIG, (p.max(0) + r0 + 4)).astype(int)
        gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        best = np.full(gx.shape, -9.0, np.float32); side = np.zeros(gx.shape + (2,), np.float32)
        for (cx, cy), q in zip(p, rad):
            ddx, ddy = gx - cx, gy - cy
            sd = q - np.hypot(ddx, ddy)
            better = sd > best
            best = np.where(better, sd, best)
            side[better] = np.stack([ddx, ddy], -1)[better] / q
        alpha = np.clip(best + 0.5, 0, 1)
        self.lay(x0, y0, x1, y1, alpha, light * (0.75 + 0.5 * np.clip(best / r0, 0, 1)), np.zeros_like(alpha), side * 0.8, 1.0, shade=0.2)

    def done(self):
        """(detail, relief) at S, the edge as a distance."""
        a = self.a
        sd = nd.distance_transform_edt(a > 0.5) - nd.distance_transform_edt(a <= 0.5)
        # Past the edge the nearest leaf's own paint, so no filter drags in the ground.
        i = nd.distance_transform_edt(a <= 0.5, return_distances=False, return_indices=True)
        take = lambda q: q[tuple(i)]
        half = lambda q: q.reshape(S, 2, S, 2, *q.shape[2:]).mean((1, 3))
        v, h, w, n = half(take(self.v)), half(take(self.h)), half(take(self.wood)), half(take(self.n))
        inside = half(a) > 0.5
        leafy = inside & (w < 0.5)
        v = v / v[leafy].mean() if leafy.any() else v
        blue = np.where(w > 0.5, 20, np.clip(96 + 80 + h * 150, 100, 255))
        detail = np.concatenate([np.clip(np.sqrt(np.maximum(v, 0)) / 2, 0, 1), np.clip(0.5 + half(sd) / 2 / (2 * EDGE), 0, 1)], 1) * 255
        l = np.maximum(1, np.linalg.norm(n, axis=-1, keepdims=True) / 0.92)
        return detail, np.concatenate([(n / l * 0.5 + 0.5) * 255, blue[..., None]], -1), inside.mean()


def inside(x, y):
    """The outline a crown's card is cut to: growTree.js CARD."""
    v = y / BIG
    half = 0.2 + (0.5 - 0.2) * v / 0.45 if v < 0.45 else 0.5 + (0.32 - 0.5) * (v - 0.45) / 0.55
    return 0.01 < v < 0.985 and abs(x / BIG - 0.5) < half - 0.012


def twig(card, sp, *, length, sides=4, per=5, spread=0.95, droop=0.0, fold=0.55, wide=1.0, spread_leaf=0.95):
    """A leafy shoot from the card's foot: a stem, side twigs left and right in turn, leaves in turn along each."""
    r = card.r
    cx = BIG / 2
    lines = [[(cx, -4), (cx + r.normal(0, 14), BIG * 0.3), (cx + r.normal(0, 30), BIG * 0.6), (cx + r.normal(0, 36), BIG * (0.95 - length))]]
    main = np.array(lines[0], float)
    for i in range(sides):
        t = 0.14 + 0.62 * (i + 0.3 * r.random()) / sides
        for side in ((-1, 1) if i % 2 else (1, -1)):
            f = np.array([np.interp(t + 0.04 * side, [0, 0.36, 0.72, 1], main[:, j]) for j in (0, 1)])
            v = f[1] / BIG
            reach = BIG * (0.40 if v < 0.45 else 0.40 - 0.3 * (v - 0.45)) * (0.85 + 0.3 * r.random()) * (0.75 + 0.5 * min(1, v * 3))
            reach -= length * BIG * 0.62
            a = np.pi / 2 - side * (spread + r.normal(0, 0.1))
            mid = f + reach * 0.55 * np.array([np.cos(a), np.sin(a)])
            b = a + side * (0.25 - droop) * 1.0
            lines.append([tuple(f), tuple(mid), tuple(mid + reach * 0.45 * np.array([np.cos(b), np.sin(b)]))])
    for q, l in enumerate(lines):
        card.stem(l, 6.5 if q == 0 else 4.2, 2.2)
    leaves = []
    for q, l in enumerate(lines):
        p = np.array(l, float); seg = np.linalg.norm(np.diff(p, axis=0), axis=1); run = np.concatenate([[0], np.cumsum(seg)])
        n = per if q else per + 2
        for i in range(n + 1):
            t = (0.16 + 0.84 * i / n) * run[-1] if q else (0.3 + 0.7 * i / n) * run[-1]
            at = np.array([np.interp(t, run, p[:, j]) for j in (0, 1)]); ahead = np.array([np.interp(min(run[-1], t + 8), run, p[:, j]) for j in (0, 1)]) - np.array([np.interp(t - 8, run, p[:, j]) for j in (0, 1)])
            a = np.arctan2(ahead[1], ahead[0])
            side = 0 if i == n else (1 if i % 2 else -1)
            for s in ([side] if i == n else [side, -side] if r.random() < 0.55 else [side]):
                leaves.append((at, a + s * spread_leaf * (0.75 + 0.5 * r.random()), length * BIG * (0.72 + 0.5 * r.random()) * (1 if i == n else 0.94)))
    r.shuffle(leaves)
    n = len(leaves)
    for i, (at, a, L) in enumerate(leaves):
        for shrink in (1, 0.82, 0.66):
            e = at + L * shrink * np.array([np.cos(a), np.sin(a)])
            if inside(*e):
                card.leaf(sp, at[0], at[1], a, L * shrink, wide=wide, roll=r.normal(0, fold), light=max(0.3, 0.55 + 0.6 * i / n + r.normal(0, 0.2)), warm=r.normal(0, 0.2) + 0.15 * i / n)
                break


def bough(card, shoot, brush):
    """A spruce's bough, its stem up the card: side shoots in a flat fan, each a photographed brush of needles."""
    r, cx = card.r, BIG / 2
    card.stem([(cx, -4), (cx + 6, BIG * 0.5), (cx, BIG * 0.9)], 10, 4, light=0.7)
    parts = []
    N = 11
    for i in range(N):
        k = i / N
        for side in (-1, 1):
            L = BIG * (0.47 * (1 - k) ** 0.8 * (0.5 + 0.5 * min(1, k / 0.14)) + 0.08) * (0.85 + 0.25 * r.random())
            parts.append((BIG * (0.02 + 0.84 * k + 0.02 * r.random()), side, L, 0.98 - 0.32 * k + r.normal(0, 0.07), k))
    parts.sort(key=lambda p: -p[0])
    for y, side, L, a, k in parts:
        d = np.pi / 2 - side * a
        sp = brush if r.random() < 0.6 else shoot
        deep = 0.72 + 0.2 * r.random()
        # a long side shoot is a row of brushes, the last the youngest and brightest
        n = max(1, round(L / (BIG * 0.19)))
        for j in range(n):
            s = j / n
            px, py = cx + np.cos(d) * L * s, y + np.sin(d) * L * s
            for q in ((-1, 1) if n > 1 and L > 210 else ()):
                card.leaf(brush, px + np.cos(d) * L / n * 0.4, py + np.sin(d) * L / n * 0.4, d + q * 0.75, L / n * 0.72, wide=0.9, light=deep * 0.95 + 0.2 * s, warm=-0.05, wood=True, roll=0.2 * q)
            card.leaf(sp if j == n - 1 else brush, px, py, d + r.normal(0, 0.06), L / n * 1.35, wide=0.95, light=deep + 0.45 * (j + 1) / n, warm=0.1 * (j + 1) / n, wood=True, roll=0.15)
    for a in (-0.42, 0.42, 0):
        card.leaf(shoot, cx, BIG * 0.78, np.pi / 2 + a, BIG * (0.21 - 0.1 * abs(a)), light=1.3, warm=0.15, wood=True, roll=0)


def clump(card, sp):
    """A Scots pine's end tuft: shoots of long needles bursting from the card's foot."""
    r = card.r
    for ring, (n, y, L) in enumerate([(7, 0.06, 0.66), (6, 0.26, 0.55), (5, 0.42, 0.46)]):
        for i in range(n):
            a = np.pi / 2 + (i / (n - 1) - 0.5) * (2.3 - 0.35 * ring) + r.normal(0, 0.08)
            x, yy = BIG / 2 + r.normal(0, 40), BIG * y
            for s in (1, 0.8, 0.62):
                if inside(x + np.cos(a) * L * BIG * s, yy + np.sin(a) * L * BIG * s):
                    card.leaf(sp, x, yy, a, L * BIG * s, light=0.7 + 0.2 * ring + r.normal(0, 0.08), warm=0.06 * ring, wood=True, roll=r.normal(0, 0.3), wide=1.15)
                    break


def strands(card, sp, *, n, length, step, spread, wander=36, short=0.3, wide=1.0):
    """Leaves hanging down strands from the card's top edge."""
    r = card.r
    for s in range(n):
        x = BIG * (s + 0.5) / n + r.normal(0, 24)
        end, ph, lean = BIG * (0.03 + short * r.random()), r.random() * 6, r.normal(0, 0.05)
        ys = np.arange(BIG + 4, end, -step)
        xs = np.clip(x + np.sin(ys * 0.008 + ph) * wander * (1 - ys / BIG) + (BIG - ys) * lean, 40, BIG - 40)
        card.stem(list(zip(xs, ys)), 4, 2)
        deep = 0.7 + 0.4 * r.random()
        for i, (px, py) in enumerate(zip(xs, ys)):
            a = -np.pi / 2 + (1 if i % 2 else -1) * spread * (0.7 + 0.5 * r.random())
            card.leaf(sp, px, py, a, BIG * length * (0.75 + 0.45 * r.random()) * min(1, (py - end) / 160 + 0.5), light=deep + r.normal(0, 0.1), warm=r.normal(0, 0.14), wide=wide)


def snow(spray):
    """Snow lying on the bough the needles make: thick along its shoots, broken where the needles stand through."""
    card = Card(77)
    lie = nd.gaussian_filter(spray.a, 11)
    g = np.random.default_rng(3)
    rough = sum(nd.zoom(g.random((k + 1, k + 1)).astype(np.float32), BIG / k, order=3)[:BIG, :BIG] * w for k, w in ((9, 0.5), (26, 0.33), (64, 0.17)))
    keep = nd.gaussian_filter(((lie * 1.1 + (rough - 0.5) * 2.0) > 0.78).astype(np.float32), 5)
    high = nd.gaussian_filter(keep, 9)
    gy, gx = np.gradient(high)
    card.a = np.clip((keep - 0.5) * 6 + 0.5, 0, 1)
    card.v = np.clip(0.72 + 0.4 * high + 0.1 * (rough - 0.5), 0.3, 1.4).astype(np.float32)
    card.n = np.stack([-gx, -gy], -1).astype(np.float32) * 26
    return card


def twigs(card):
    r = card.r

    def go(x, y, a, L, w, depth):
        ex, ey = x + np.cos(a) * L, y + np.sin(a) * L
        card.stem([(x, y), ((x + ex) / 2 + r.normal(0, L * 0.04), (y + ey) / 2), (ex, ey)], w, w * 0.45, light=1.0 + r.normal(0, 0.1))
        if depth:
            for i in range(3):
                k = 0.35 + 0.3 * i + 0.1 * r.random()
                go(x + (ex - x) * k, y + (ey - y) * k, a + (1 if i % 2 else -1) * (0.45 + 0.35 * r.random()), L * 0.56, w * 0.6, depth - 1)
    go(BIG / 2, 0, np.pi / 2, 570, 20, 3)


def litter(card, kinds):
    """Fallen leaves, singly, thinning toward the edge."""
    r = card.r
    for i in range(74):
        a, d = r.random() * 2 * np.pi, 0.42 * r.random() ** 0.62 * BIG
        L = BIG * r.uniform(0.045, 0.08)
        card.leaf(kinds[i % len(kinds)], BIG / 2 + np.cos(a) * d, BIG / 2 + np.sin(a) * d, r.random() * 2 * np.pi, L, light=r.uniform(0.6, 1.3), warm=r.normal(0, 0.3), roll=r.normal(0, 0.5))


def bark(lib, name, contrast, hue, rings=0, dashes=False, slope=1.0):
    def read(kind, mode):
        im = Image.open(lib / 'textures' / f'{name}.{kind}.webp').convert(mode)
        side = max(im.size); sq = Image.new(mode, (side, side))
        for y in range(0, side, im.height):
            for x in range(0, side, im.width):
                sq.paste(im, (x, y))
        return np.asarray(sq.resize((S, S), Image.LANCZOS), dtype=np.float32) / 255
    c, orh, n = read('color', 'RGB') ** 2.2, read('orh', 'RGB'), read('normal', 'RGB') * 2 - 1
    c = c * (0.4 + 0.6 * orh[..., :1])
    v = c @ LUM; v = v / v.mean()
    # broad light and dark would show the tile: only the grain stays
    v = v / (0.35 + 0.65 * nd.gaussian_filter(v, 60, mode='wrap'))
    v = np.clip(1 + (v / v.mean() - 1) * contrast, 0.1, 3.4)
    high = orh[..., 2]
    g = np.random.default_rng(5)
    if dashes:  # a birch: white paper with dark dashes and a few torn scars
        def noise(ny, nx):
            q = g.random((ny, nx)).astype(np.float32)
            return nd.zoom(np.pad(q, 3, mode='wrap'), (S / ny, S / nx), order=3)[int(3 * S / ny):, int(3 * S / nx):][:S, :S]
        st = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
        dash = st(0.74, 0.86, noise(64, 7)) * st(0.4, 0.6, noise(8, 5)); scar = st(0.86, 0.93, noise(9, 5))
        v = v * (1 - 0.72 * dash) * (1 - 0.85 * scar); high = high * (1 - dash)
    if rings:  # a palm: the stubs of old fronds, ring over ring
        y = (np.mgrid[0:S, 0:S][0] / S * rings + 0.12 * np.sin(np.mgrid[0:S, 0:S][1] / S * 2 * np.pi * 5)) % 1
        v = v * (0.55 + 0.75 * np.clip(y * 1.4, 0, 1)) ; high = high * 0.4 + 0.6 * y
        n[..., 1] += (y < 0.12) * 0.6 - 0.1
    # The bark's rows run up the tree: the picture's top is the card's top.
    f = lambda q: q[::-1]
    slope_ = np.stack([f(n[..., 0]), f(n[..., 1])], -1) * slope
    detail = np.concatenate([np.clip(np.sqrt(f(v)) / 2, 0, 1), np.ones((S, S))], 1) * 255
    return detail, np.concatenate([np.clip(slope_ * 0.5 + 0.5, 0, 1) * 255, f(high)[..., None] * 255], -1), 1


def main():
    lib = Path(sys.argv[1])
    sheets = {}
    def sp(name, least=0.004):
        return sheets.setdefault(name, Sprites(lib, name, least))
    def leafy(seed, of, **k):
        c = Card(seed); twig(c, sp(of), **k); return c.done()
    def with_(seed, fn, *a, **k):
        c = Card(seed); fn(c, *a, **k); return c
    spray = with_(11, bough, sp('norwaySpruceShoot'), sp('whiteSpruceShoot'))
    frond = Card(9); frond.leaf(sp('queenFrond'), BIG / 2, 0, np.pi / 2, BIG * 0.985, roll=0, wide=0.98)
    layers = {
        'broad': leafy(1, 'oak', length=0.125, sides=5, per=5),
        'broad2': leafy(2, 'beech', length=0.1, sides=6, per=6),
        'birch': leafy(3, 'birch', length=0.085, sides=6, per=7, droop=0.3),
        'maple': leafy(4, 'norMaple', length=0.14, sides=5, per=4, fold=0.45),
        'maple2': leafy(5, 'maple', length=0.135, sides=5, per=4, fold=0.45),
        'spray': spray.done(),
        'snow': snow(spray).done(),
        'jungle': leafy(8, 'sweetChestnut', length=0.19, sides=5, per=4),
        'frond': frond.done(),
        'willow': with_(10, strands, sp('willow'), n=6, length=0.15, step=36, spread=0.4).done(),
        'vine': with_(12, strands, sp('deltoid'), n=4, length=0.13, step=60, spread=0.9, wander=70, short=0.6).done(),
        'acacia': leafy(13, 'ash', length=0.25, sides=4, per=4, fold=0.3, spread_leaf=1.05),
        'twigs': with_(14, twigs).done(),
        'clump': with_(15, clump, sp('scotsPineShoot')).done(),
        'litter': with_(16, litter, [sp('oak'), sp('beech'), sp('maple'), sp('birch')]).done(),
        'barkOak': bark(lib, 'bark-grey', 1.0, 0.5),
        'barkBirch': bark(lib, 'bark-pale', 0.4, 0.3, dashes=True, slope=0.5),
        'barkPine': bark(lib, 'bark-mossy', 1.7, 0.5, slope=2),
        'barkSmooth': bark(lib, 'bark-oak', 0.9, 0.3, slope=1),
        'barkPalm': bark(lib, 'bark-oak', 0.7, 0.3, rings=8),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    detail = np.concatenate([d for d, _, _ in layers.values()]).round().astype(np.uint8)
    relief = np.concatenate([r for _, r, _ in layers.values()]).round().astype(np.uint8)
    Image.fromarray(detail, 'L').save(OUT / 'detail.avif', quality=56, speed=6)
    Image.fromarray(relief).save(OUT / 'relief.avif', quality=57, subsampling='4:4:4', speed=6)
    print({k: round(float(v[2]), 2) for k, v in layers.items()}, *(f'{p.name} {p.stat().st_size // 1024} KB' for p in OUT.iterdir()))
    if '--sheet' in sys.argv:
        tiles = []
        for d, r, _ in layers.values():
            v = (d[::-1, :S] / 255 * 2) ** 2; a = d[::-1, S:, None] > 127; b = r[::-1, :, 2]
            leaf = np.where((b < 64)[..., None], [0.2, 0.13, 0.08], [0.13, 0.36, 0.03]) * (1 + 0.5 * np.array([1, 0, -1]) * ((b[..., None] - 176) / 150))
            rgb = np.clip(leaf * v[..., None], 0, 1) ** (1 / 2.2) * 255
            tiles.append(np.where(a, rgb, 235)); tiles.append(np.where(a, r[::-1], 235))
        rows = [np.concatenate(tiles[i:i + 8] + [np.full((S, S, 3), 235.0)] * (8 - len(tiles[i:i + 8])), 1) for i in range(0, len(tiles), 8)]
        Image.fromarray(np.concatenate(rows).astype(np.uint8)).resize((2048, 256 * len(rows))).save(sys.argv[sys.argv.index('--sheet') + 1])


if __name__ == '__main__':
    main()
