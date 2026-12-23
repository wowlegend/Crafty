"""The island on the giant's back. Its ground is painted in strips that go round the hill and meet themselves (the picture's
width is one turn's share), and the same relief that shades a cliff also pushes its mesh, so ledges stand out where they are
drawn. Boulders, palms' trunks, planks, barnacles and the crystals' crust are cut from the rest of the same picture."""
import numpy as np

from kit import D, Part, blur, cavity, cells, grid_tris, lin, mix, noise, normals, patch, picture, ramp, shards, step, tap, unit
from shellform import along, rounded

TURN = 34.0       # metres of ground across the picture, at a strip's own middle
GRASS = [(0.0, '#31591a'), (0.3, '#527f26'), (0.55, '#7ba63a'), (0.8, '#a9c855'), (1.0, '#d9e08a')]
SAND = [(0.0, '#c39a5f'), (0.3, '#e0bd80'), (0.6, '#f3daa4'), (0.85, '#fdecc6'), (1.0, '#fff8e6')]
ROCK = [(0.0, '#4b443d'), (0.2, '#7a7066'), (0.45, '#a99e91'), (0.68, '#ccc1b1'), (0.88, '#e7dccb'), (1.0, '#f8f0e2')]
MOSS = [(0.0, '#2c4a10'), (0.45, '#5a8a1c'), (0.8, '#93bc36'), (1.0, '#c6dc66')]

#         rows of the picture: metres each strip is deep
BEACH, CLIFF, GREEN, INNER, CROWN, SMALL = 6.5, 5.3, 7.4, 6.3, 6.2, 4.6


class Ground:
    """Points of one strip as a flat sheet: `x` round, `y` along, in metres; noise on it goes round without a seam."""

    def __init__(self, W, H, deep, seed=0):
        self.W, self.H, self.deep, self.seed = W, H, deep, seed
        self.px = TURN / W, deep / H
        x, y = np.meshgrid((np.arange(W) + 0.5) / W * TURN, (np.arange(H) + 0.5) / H * deep)
        self.x, self.y = x.astype(np.float32), y.astype(np.float32)

    def pts(self, z=0.0):
        return np.stack([self.x, self.y, np.full_like(self.x, z + self.seed * 3.17)], -1)

    def n(self, size, octaves=1, seed=0, gain=0.5, squash=1.0, x=None, y=None):
        k = max(1, round(TURN / size))
        p = self.pts()
        if x is not None: p[..., 0] = x
        if y is not None: p[..., 1] = y
        return noise(p, (TURN / k, size * squash, size), octaves, seed, gain, px=k)

    def c(self, size, seed=0, jitter=0.9, squash=1.0, x=None, y=None):
        k = max(1, round(TURN / size))
        p = self.pts(0.5)
        p[..., 2] = 0.5
        if x is not None: p[..., 0] = x
        if y is not None: p[..., 1] = y
        return cells(p, (TURN / k, size * squash, 1.0), seed, jitter, px=k)

    def pic(self, name, kind, size, turn=0.0):
        """A library surface laid `size` metres to a tile, a whole number of times round."""
        k = max(1, round(TURN / size))
        return tap(picture(name, kind, 512 if size < 2.6 else 1024), self.x / TURN * k + turn, self.y / (TURN / k) + turn * 0.7)

    def soft(self, a, metres):
        return blur(a, (metres / self.px[1], metres / self.px[0]), True)


def lum(c):
    return c @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def flat_lum(c, blur_px=60):
    """A picture's light and dark about 1, its large patches taken out."""
    l = lum(c)
    return l / np.maximum(blur(l, blur_px, True), 1e-3)


def grass(g, seed=0):
    """(colour, relief, roughness) of turf."""
    a = flat_lum(g.pic('grass', 'color', 2.6))
    b = g.pic('grass', 'orh', 2.6)[..., 2]
    big, mid = g.n(5.0, 3, 101 + seed), g.n(1.4, 3, 102 + seed)
    f, f2, k = g.c(0.62, 103 + seed)
    clump = np.clip(1 - f / 0.75, 0, 1)
    tone = 0.50 + 0.17 * big + 0.15 * mid + 0.30 * (a - 1) + 0.17 * (clump - 0.4) + 0.08 * (k - 0.5)
    col = ramp(np.clip(tone, 0, 1), GRASS)
    # Dry straw and clover, so it is a meadow and not a carpet.
    straw = step(0.20, 0.55, g.n(2.1, 4, 104 + seed)) * 0.45
    col = mix(col, col * np.array([1.35, 1.06, 0.6]) + lin('#2a2408') * 0.2, straw)
    clover = step(0.25, 0.5, g.n(1.7, 3, 105 + seed)) * 0.6
    col = mix(col, col * np.array([0.55, 0.92, 0.85]), clover)
    relief = 0.05 * clump + 0.035 * (b - 0.5) + 0.03 * mid
    for size, seed2, hexes, n in ((0.62, 111, ('#ffffff', '#fff3b0'), 0.80), (0.8, 112, ('#ffd93b', '#ffb81f'), 0.86), (0.9, 113, ('#ff9fc8', '#f0609f'), 0.88)):
        f, _, k = g.c(size, seed2 + seed, 0.95)
        where = step(0.10, 0.30, g.n(3.2, 2, seed2 + 40))
        r = 0.055 / size
        petal = step(r, r * 0.7, f) * (k > n) * where
        heart = step(r * 0.42, r * 0.3, f) * (k > n) * where
        col = mix(col, lin(hexes[0]), petal)
        col = mix(col, lin(hexes[1] if size != 0.62 else '#ffc629'), heart)
        relief = relief + 0.02 * petal
    return col, relief, 0.88 - 0.08 * clump


def sand(g, wet, seed=0):
    a = flat_lum(g.pic('sand-soft', 'color', 4.2))
    big, mid = g.n(6.0, 3, 121 + seed), g.n(1.1, 3, 122 + seed)
    wave = np.sin((g.y + 0.35 * g.n(3.0, 2, 123) + 0.10 * g.n(0.9, 2, 124)) * 2 * np.pi / 0.42)
    ripple = wave * step(-0.2, 0.3, g.n(4.0, 2, 125)) * (1 - wet)
    tone = 0.66 + 0.14 * big + 0.08 * mid + 0.7 * (a - 1) + 0.045 * ripple + 0.05 * g.n(0.09, 2, 126)
    col = ramp(np.clip(tone, 0, 1), SAND)
    col = mix(col, col * np.array([0.62, 0.52, 0.42]), wet * 0.85)
    relief = 0.012 * ripple + 0.035 * mid + 0.01 * (a - 1)
    rough = 0.92 - 0.5 * wet
    # Pebbles and shells, thicker along the tide line.
    line = np.exp(-((g.y - 1.75 - 0.45 * g.n(4.0, 2, 133)) / 0.22) ** 2)
    weed = line * step(0.05, 0.5, g.n(0.5, 3, 135) + 0.3 * g.n(0.10, 2, 136))
    col = mix(col, ramp(np.clip(0.5 + 0.5 * g.n(0.08, 2, 137), 0, 1), [(0, '#3f3417'), (0.5, '#6d6526'), (1, '#a08a45')]), weed * 0.8)
    relief = relief + 0.03 * weed
    for size, seed2, many in ((0.30, 131, 0.97), (0.62, 132, 0.985)):
        x = g.x + 0.05 * g.n(0.25, 2, 138)
        f, _, k = g.c(size, seed2, 0.95, x=x)
        near = line * 0.22 + step(0.25, 0.6, g.n(2.0, 3, 134)) * 0.10
        r = 0.20 + 0.16 * ((k * 37) % 1)
        q = np.clip(f / r, 0, 1)
        on = (k > many - near) * (f < r)
        shell = ramp((k * 91) % 1, [(0, '#fff7ea'), (0.3, '#f6d9c2'), (0.45, '#f2b7a0'), (0.6, '#b9ada0'), (0.8, '#8c8278'), (1.0, '#fdf3e0')])
        col = mix(col, shell * (0.75 + 0.35 * (1 - q * q))[..., None], on * 1.0)
        shade = step(r * 1.7, r * 0.9, f) * (k > many - near) * (1 - on)
        col = col * (1 - 0.28 * shade)[..., None]
        relief = relief + on * (1 - q * q) ** 0.5 * size * 0.16
        rough = mix(rough, 0.4, on * 1.0)
    return col, relief, rough


def sober(col):
    """Stone's shadows kept cool: the game's tone curve takes the least channel off dark colours, so a warm grey comes out brown."""
    l = lum(col)[..., None]
    return mix(l * np.array([0.92, 1.0, 1.10], np.float32), col, 0.15 + 0.85 * step(0.05, 0.5, l[..., 0]))


def rock(g, seed=0, top=1.0, warm=1.0):
    """Bedded rock broken by weather: slabs that each face their own way, big over small, their beds leaning a little, with the
    library's own cracks laid over. (colour, relief, roughness, moss)."""
    lean = 0.16
    wx, wy = g.x + 0.45 * g.n(2.6, 3, 141 + seed) + 0.10 * g.n(0.5, 2, 142 + seed), g.y + 0.35 * g.n(3.6, 3, 143 + seed) + 0.07 * g.n(0.5, 2, 144 + seed)
    bed = wy + lean * TURN / 2 / np.pi * np.sin(g.x / TURN * 2 * np.pi + seed) + 0.5 * g.n(8.0, 2, 145 + seed)
    h, creases, tone = np.zeros_like(g.x), np.zeros_like(g.x), np.zeros_like(g.x)
    for wide, tall, high, tilt, k in ((4.6, 2.5, 0.30, 0.34, 0), (1.7, 0.85, 0.15, 0.22, 1), (0.62, 0.33, 0.055, 0.09, 2)):
        n = max(1, round(TURN / wide))
        p = np.stack([wx, bed, np.full_like(g.x, 0.5)], -1)
        f, f2, a, b, c, dx, dy = shards(p, (TURN / n, tall, 1.0), 151 + seed + k * 7, 0.95, px=n)
        near = (f2 - f) * tall
        h = h + high * (a - 0.5) + tilt * (dx * (b - 0.5) * 2 + dy * (c - 0.75) * 1.6) * (1.0 if k else 0.9)
        some = step(0.36, 0.62, a * 0.4 + 0.6 * (g.n(2.4, 2, 160 + seed + k) * 0.6 + 0.5))
        crease = np.exp(-(near / (0.075, 0.05, 0.03)[k]) ** 2) * some
        creases = np.maximum(creases, crease * (1.0, 0.55, 0.22)[k])
        tone = tone + (0.13, 0.12, 0.08)[k] * (b - 0.5) * 2
    # The beds' own lines, coming and going.
    beds = np.sin(bed * 2 * np.pi / 0.46 + 1.5 * g.n(2.0, 2, 163 + seed)) * step(-0.25, 0.45, g.n(4.0, 2, 164 + seed))
    band = g.n(5.0, 2, 165 + seed, squash=0.13, y=bed)
    h = g.soft(h, 0.028) + 0.042 * beds - 0.10 * creases + 0.05 * band
    photo = g.pic('rock-cliff', 'orh', 4.8)[..., 2] - 0.5
    photo2 = g.pic('rock-rough', 'orh', 2.4)[..., 2] - 0.5
    h = h + 0.15 * photo + 0.05 * photo2 + 0.03 * g.n(0.35, 3, 166 + seed)
    a, b = flat_lum(g.pic('rock-cliff', 'color', 4.8)), flat_lum(g.pic('rock-rough', 'color', 2.4))
    t = 0.60 + tone + 0.20 * band + 0.08 * beds + 0.22 * (np.clip(a, 0.4, 2.0) - 1) + 0.22 * (np.clip(b, 0.4, 2) - 1) + 0.10 * g.n(2.4, 3, 167 + seed) + 0.35 * photo
    col = ramp(np.clip(t, 0, 1), ROCK)
    hue = np.clip(0.5 + 0.9 * g.n(3.4, 2, 168 + seed, squash=0.25, y=bed), 0, 1)
    col = col * mix(np.array([0.93, 1.0, 1.09]), np.array([1.09, 0.99, 0.88]), hue)  # warm beds beside cool ones
    rust = step(0.30, 0.7, g.n(1.9, 4, 169 + seed)) * 0.4
    col = mix(col, col * np.array([1.18, 0.95, 0.74]), rust * warm)
    weep = step(0.12, 0.6, g.n(0.8, 3, 170 + seed, squash=8.0)) * 0.45
    col = col * (1 - 0.42 * weep)[..., None]
    fl, _, kl = g.c(0.36, 171 + seed)
    lich = step(0.55, 0.30, fl + 0.45 * g.n(0.16, 2, 172 + seed)) * (kl > 0.62) * step(0.05, 0.4, g.n(2.8, 2, 173 + seed))
    col = mix(col, ramp((kl * 53) % 1, [(0, '#e9e6c8'), (0.5, '#c9d49a'), (0.8, '#e8c367'), (1, '#f3efdf')]), lich * 0.7)
    col = col * (1 - 0.48 * np.clip(creases, 0, 1))[..., None]
    cav = np.mean([g.soft(h, 0.10) - h, g.soft(h, 0.4) - h], 0)
    col = col * np.clip(1 - 2.8 * cav, 0.62, 1.5)[..., None]
    col = sober(col)
    # Moss sits on the ledges, where the face lies back, and in families, not everywhere.
    lie = -np.gradient(g.soft(h, 0.07), axis=0) / g.px[1]
    m = step(0.22, 0.62, lie * 0.7 + g.n(3.0, 4, 174 + seed) * 1.0 + 0.16 * g.n(0.12, 2, 175) - 0.05) * top
    mcol = ramp(np.clip(0.5 + 0.35 * g.n(0.10, 2, 176) + 0.3 * g.n(0.8, 2, 177), 0, 1), MOSS)
    col = mix(col, mcol, m * 0.95)
    h = h + 0.045 * m
    return np.clip(col, 0, 1), h, mix(0.86 - 0.05 * tone, 0.95, m), m, cav


def drip(g, seed, base=0.35, more=0.9):
    """How far the turf hangs over a cliff's edge at each x, metres."""
    a, b, c = g.n(1.9, 2, 161 + seed, y=0 * g.y), g.n(0.55, 2, 162 + seed, y=0 * g.y), g.n(0.16, 1, 163 + seed, y=0 * g.y)
    return base + more * np.clip(a + 0.25, 0, 1) + 0.22 * b + 0.10 * c


def crag(g):
    """Bare stone round the crown: the hill's own rock looked at from above, clean and pale, veined with the crystals' light."""
    wx, wy = g.x + 0.3 * g.n(1.8, 3, 182), g.y + 0.3 * g.n(1.8, 3, 183)
    h, crease, tone = np.zeros_like(g.x), np.zeros_like(g.x), np.zeros_like(g.x)
    for size, high, tilt, k in ((2.4, 0.10, 0.12, 0), (0.8, 0.05, 0.07, 1)):
        n = max(1, round(TURN / size))
        f, f2, a, b, c, dx, dy = shards(np.stack([wx, wy, np.full_like(wx, 0.5)], -1), (TURN / n, size, 1), 184 + k, 0.95, px=n)
        h = h + high * (a - 0.5) + tilt * (dx * (b - 0.5) + dy * (c - 0.5)) * 2
        crease = np.maximum(crease, g.soft(np.exp(-((f2 - f) * size / 0.05) ** 2), 0.012) * g.soft(step(0.2, 0.7, a), 0.08))
        tone = tone + 0.12 * (b - 0.5) * 2
    a = flat_lum(g.pic('rock-rough', 'color', 2.6))
    h = g.soft(h, 0.03) - 0.07 * crease + 0.05 * (g.pic('rock-rough', 'orh', 2.6)[..., 2] - 0.5)
    col = ramp(np.clip(0.66 + tone + 0.3 * (np.clip(a, 0.4, 2) - 1) + 0.12 * g.n(1.4, 3, 187), 0, 1), ROCK) * np.array([0.94, 1.0, 1.03])
    cav = np.mean([g.soft(h, 0.10) - h, g.soft(h, 0.4) - h], 0)
    return sober(col * (1 - 0.55 * crease)[..., None] * np.clip(1 - 3.5 * cav, 0.35, 1.4)[..., None]), h, crease


def strips(atlas):
    """Paint the ground. Rows run from the rim in and up: beach, first cliff, first terrace; second cliff; crown."""
    W = atlas.W
    rows = lambda m: int(round(m / TURN * W * RATE))
    names = [('outer', BEACH + CLIFF + GREEN), ('inner', INNER), ('crown', CROWN), ('small', SMALL)]
    at, y0 = {}, 0
    for k, m in names:
        at[k] = (y0, rows(m), m)
        y0 += rows(m)
    scale = atlas.H / y0
    y = 0
    for k, m in names:
        h = int(at[k][1] * scale)
        at[k] = (y, h, m)
        y += h
    atlas.strip = at
    atlas.high = {}

    def lay(key, col, h, rough, extra_ao, lo_blur):
        y0, H, deep = at[key]
        g = Ground(W, H, deep)
        lo = g.soft(h, lo_blur)
        d = h - lo
        gx = (np.roll(d, -1, 1) - np.roll(d, 1, 1)) / 2 / g.px[0]
        gy = np.gradient(d, axis=0) / g.px[1]
        n = unit(np.stack([-gx, -gy, np.ones_like(gx)], -1))
        ao = np.clip(1 - 5 * np.clip(np.mean([g.soft(h, 0.10) - h, g.soft(h, 0.4) - h], 0), 0, 1), 0.3, 1) * extra_ao
        atlas.color[y0:y0 + H], atlas.normal[y0:y0 + H] = np.clip(col, 0, 1), n
        atlas.orm[y0:y0 + H] = np.stack([ao, np.clip(rough, 0.1, 1), 0 * ao], -1)
        atlas.high[key] = lo

    # Outer: beach, cliff, terrace, in one sweep.
    y0, H, deep = at['outer']
    g = Ground(W, H, deep)
    s = g.y
    wet = step(1.5, 0.25, s + 0.35 * g.n(3.6, 3, 171)) * 1.0
    sc, sh, sr = sand(g, wet)
    gc, gh, gr = grass(g)
    kc, kh, kr, moss, _ = rock(g, 1)
    grow = step(0.05, 0.45, (s - BEACH + 1.15) * 0.8 + g.n(1.7, 4, 172) * 1.1 + 0.25 * g.n(0.14, 2, 173) - 0.15) * (s < BEACH + 0.5)
    col, h, r = mix(sc, gc, grow), sh + grow * (0.05 + gh), mix(sr, gr, grow)
    foot = BEACH - 0.10 + 0.16 * g.n(1.5, 3, 174) + 0.10 * g.n(0.3, 2, 175)
    up = step(-0.02, 0.05, s - foot)
    col, h, r = mix(col, kc, up), mix(h, kh, up), mix(r, kr, up)
    col = col * (1 - 0.25 * np.exp(-((s - foot) / 0.22) ** 2))[..., None]
    lipline = BEACH + CLIFF - drip(g, 0)
    turf = step(-0.015, 0.03, s - lipline)
    col, h, r = mix(col, gc * mix(np.array([0.62, 0.74, 0.62]), 1.0, step(0.0, 0.5, s - lipline)), turf), mix(h, 0.16 + gh, turf * step(BEACH + CLIFF + 0.4, BEACH + CLIFF - 0.3, s)) , mix(r, gr, turf)
    h = np.where(s > BEACH + CLIFF - 0.3, mix(h, gh, step(BEACH + CLIFF - 0.3, BEACH + CLIFF + 0.5, s)), h)
    shade = np.exp(-np.clip(lipline - s, 0, 9) / 0.22) * (1 - turf) * up
    col = col * (1 - 0.38 * shade)[..., None]
    lay('outer', col, h, r, 1 - 0.3 * shade, 0.16)

    # Inner: the second cliff, greener, its foot in the grass.
    y0, H, deep = at['inner']
    g = Ground(W, H, deep, 5)
    s = g.y
    gc, gh, gr = grass(g, 7)
    kc, kh, kr, moss, _ = rock(g, 2, 1.0, 1.0)
    foot = 0.55 + 0.30 * g.n(1.3, 3, 176) + 0.12 * g.n(0.2, 2, 177)
    up = step(-0.02, 0.06, s - foot)
    col, h, r = mix(gc, kc, up), mix(gh + 0.05, kh, up), mix(gr, kr, up)
    col = col * (1 - 0.25 * np.exp(-((s - foot) / 0.2) ** 2))[..., None]
    lipline = 5.15 - drip(g, 9, 0.4, 1.1)
    turf = step(-0.015, 0.03, s - lipline)
    col, h, r = mix(col, gc * mix(np.array([0.62, 0.74, 0.62]), 1.0, step(0.0, 0.5, s - lipline)), turf), mix(h, 0.16 + gh, turf * step(5.5, 4.8, s)), mix(r, gr, turf)
    h = np.where(s > 4.8, mix(h, gh, step(4.8, 5.6, s)), h)
    shade = np.exp(-np.clip(lipline - s, 0, 9) / 0.22) * (1 - turf) * up
    col = col * (1 - 0.38 * shade)[..., None]
    lay('inner', col, h, r, 1 - 0.3 * shade, 0.16)

    # Crown: a kerb of rock, then turf that gives way to bare stone veined with the crystals' own light.
    y0, H, deep = at['crown']
    g = Ground(W, H, deep, 9)
    s = g.y
    gc, gh, gr = grass(g, 3)
    kc, kh, kr, moss, _ = rock(g, 3, 1.0, 0.6)
    stone, sh2, crease = crag(g)
    vein = step(0.05, 0.0, np.abs(g.n(1.6, 3, 185))) * step(3.4, 5.4, s) * step(-0.1, 0.3, g.n(2.2, 2, 189))
    stone = mix(stone, lin('#57d8cf'), vein * 0.6)
    bare = step(-0.15, 0.25, (s - 3.3) * 0.32 + g.n(1.6, 4, 186) * 0.9)
    col, h, r = mix(gc, stone, bare), mix(gh + 0.03, sh2, bare), mix(gr, 0.75, bare)
    kerb = step(1.45, 1.25, s + 0.22 * g.n(1.1, 3, 187))
    col, h, r = mix(col, kc, kerb), mix(h, kh * 0.7, kerb), mix(r, kr, kerb)
    foot = step(0.30, 0.18, s + 0.15 * g.n(0.8, 3, 188))
    col, h, r = mix(col, gc, foot), mix(h, gh, foot), mix(r, gr, foot)
    lay('crown', col, h, r, 1, 0.16)


RATE = 1.0


def grain(folder, side=512):
    """What the ground is made of from an arm's length, laid over it many times: red is stone, green turf, blue sand and shell,
    each its light and dark about a middle grey, so that far off it fades to nothing by itself."""
    import os
    from PIL import Image
    y, x = np.mgrid[0:side, 0:side] / side
    ring = np.stack([np.cos(x * 2 * np.pi), np.sin(x * 2 * np.pi), np.cos(y * 2 * np.pi), np.sin(y * 2 * np.pi)], -1) * 0.5

    def even(a, spread, px=40):
        a = a - blur_all(a, px)
        return np.clip(0.5 + a / max(a.std(), 1e-6) * spread, 0, 1)

    def blur_all(a, s):
        from scipy.ndimage import gaussian_filter
        return gaussian_filter(a, s, mode='wrap')
    pic = lambda n, k, px: np.asarray(picture(n, k, px))
    stone = even(lum(pic('rock-rough', 'color', side)) ** 0.6 + 0.35 * pic('rock-rough', 'orh', side)[..., 2], 0.17)
    turf = even(lum(pic('grass', 'color', side)) ** 0.5, 0.17)
    p = np.stack([ring[..., 0] * 26, ring[..., 1] * 26, ring[..., 2] * 26 + ring[..., 3] * 57], -1)
    f, _, k = cells(p, 1.0, 77)
    sandy = even(0.6 * lum(pic('sand-ripples', 'color', side)) ** 0.5 + 0.10 * noise(p, 0.9, 2, 78) + 0.05 * (k - 0.5) * (f < 0.4), 0.13)
    a = np.stack([stone, turf, sandy], -1)
    path = os.path.join(folder, 'grain.webp')
    Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(path, quality=72, method=6)
    print(f'  grain.webp {side}x{side} {os.path.getsize(path) // 1024} KB')


def strip_uv(atlas, key, y, u):
    """Picture coordinates `y` metres up a strip, `u` in turns of the picture."""
    y0, H, deep = atlas.strip[key]
    v = (y0 + 1.0 + np.clip(y / deep, 0, 1) * (H - 2.0)) / atlas.H
    return np.stack(np.broadcast_arrays(u, v), -1)


def read(atlas, key, y, u):
    """The relief a strip's mesh takes, at y metres up and u turns round."""
    _, H, deep = atlas.strip[key]
    from scipy.ndimage import map_coordinates
    y, u = np.broadcast_arrays(np.asarray(y, float), np.asarray(u, float))
    return map_coordinates(atlas.high[key], [np.clip(y / deep * H - 0.5, 0, H - 1), (u % 1) * atlas.W - 0.5], order=1, mode='grid-wrap')


def band(atlas, form, key, line, ys, soft, start, N, turns, push, phase=0.0, tint=None, uv_y=None, name='ground'):
    """Turn a stretch of the outline round the hill: `line` its (radius, height) points, `ys` how far along each row lies,
    `start` where that is on the strip, `push(y)` how much of the relief the mesh takes."""
    p, s = rounded(line, 2000, soft)
    ys = np.asarray(ys, float)
    r, y = np.interp(ys, s, p[:, 0]), np.interp(ys, s, p[:, 1])
    a = np.linspace(0, 2 * np.pi, N + 1)[None]
    B = form.point(r[:, None], y[:, None], a)
    u = a / (2 * np.pi) * turns + phase
    sy = (start + ys) if uv_y is None else uv_y(ys)
    h = np.zeros((len(ys), N + 1))
    keys = key if isinstance(key, list) else [key] * len(ys)
    for i, k in enumerate(keys):
        h[i] = 0.28 * np.tanh(read(atlas, k, sy[i], u[0]) * push(ys[i]) / 0.28)  # never far from what a player collides with
    # Outward of the outline itself: across it and round it.
    T = np.stack([np.cos(a) * form.wide, 0 * a, -np.sin(a) * form.long], -1)
    G = np.gradient(B, ys, axis=0)
    n = unit(np.cross(T, G)) if True else None
    n = n * np.sign((n * np.stack([np.sin(a), 0 * a + 0.4, np.cos(a)], -1)).sum(-1, keepdims=True))
    V = B + n * h[..., None]
    V[:, -1] = V[:, 0]
    nn = normals(np.concatenate([V[:, -2:-1], V, V[:, 1:2]], 1))[:, 1:-1]
    nn = nn * np.sign((nn * n).sum(-1, keepdims=True))
    uv = np.stack([strip_uv(atlas, k, sy[i], u[0]) for i, k in enumerate(keys)])
    c = np.ones(V.shape) if tint is None else tint(V, nn, ys[:, None], a)
    t = grid_tris(len(ys), N + 1)
    q = V.reshape(-1, 3)
    fn = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
    flip = (fn * n.reshape(-1, 3)[t[:, 0]]).sum(1).mean() < 0
    return Part(name, 'land', 'body', q, nn.reshape(-1, 3), uv.reshape(-1, 2), t[:, ::-1] if flip else t, c.reshape(-1, 3))


def macro(V, seed, warm=0.10, light=0.14):
    """Slow patches of light and warmth over the ground, so its strips' turns are not seen."""
    a, b = noise(V + seed, 9.0, 2, 191), noise(V + seed, 13.0, 2, 192)
    c = 1 + light * a
    return np.stack([c * (1 + warm * b), c, c * (1 - warm * b)], -1)


def ground(atlas, form):
    prof = [tuple(p) for p in form.profile]
    parts = []

    def tint_outer(V, n, s, a):
        t = macro(V, 0)
        crease = 1 - 0.30 * np.exp(-np.abs(s - BEACH + 0.15) / 0.55)
        inner = 1 - 0.28 * np.exp(-np.abs(s - (BEACH + CLIFF + GREEN)) / 0.8)
        return t * (crease * inner)[..., None]
    line = [(26.95, -0.12), (27.22, 0.12)] + prof[2:9]
    line[-1] = (13.35, 8.86)
    p, s = rounded(line, 2000, 0.16)
    at = lambda r: float(np.interp(-r, -p[:, 0], s))
    foot, lip, end = at(21.4), at(20.62), s[-1]
    # The strip's own lengths against the outline's: a stretch each, so the turf turns at the cliff's edge.
    uvy = lambda y: np.interp(y, [0, foot, lip, end], [0, BEACH, BEACH + CLIFF, BEACH + CLIFF + GREEN])
    ys = np.concatenate([np.linspace(0, foot - 0.25, 8), np.linspace(foot, lip - 0.35, 12), lip + np.array([-0.1, 0.15, 0.45, 0.9]), np.linspace(lip + 2.2, end, 5)])
    parts.append(band(atlas, form, 'outer', line, ys, 0.16, 0, 208, 4, lambda y: 1.0 if foot < y < lip + 0.2 else 0.8, 0, tint_outer, uvy))

    def tint_inner(V, n, s, a):
        t = macro(V, 5)
        return t * (1 - 0.28 * np.exp(-np.abs(s - 0.3) / 0.6))[..., None] * (1 - 0.25 * np.exp(-np.abs(s - s.max()) / 0.7))[..., None]
    line = [(14.0, 8.62), (13.62, 8.80), (12.9, 13.3), (12.1, 13.6), (9.6, 14.0), (7.3, 14.34)]
    p, s = rounded(line, 2000, 0.16)
    lip, end = float(np.interp(-12.85, -p[:, 0], s)), s[-1]
    ys = np.concatenate([[0, 0.35], np.linspace(0.6, lip - 0.35, 11), lip + np.array([-0.1, 0.15, 0.45, 0.9]), np.linspace(lip + 2.0, end, 4)])
    keys = ['inner' if y < lip + 0.9 else 'outer' for y in ys]
    cut = lip + 0.9
    # Past the edge it is the same turf as below: the strip changes under a row that is kept twice.
    a_ys = np.array([y for y in ys if y <= cut + 1e-6])
    b_ys = np.array([cut] + [y for y in ys if y > cut + 1e-6])
    uvi = lambda y: np.interp(y, [0, lip, cut], [0, 5.15, 6.25])
    parts.append(band(atlas, form, 'inner', line, a_ys, 0.16, 0, 160, 3, lambda y: 1.0 if y < lip else 0.7, 0.13, tint_inner, uvi))
    parts.append(band(atlas, form, 'outer', line, b_ys, 0.16, 0, 160, 3, lambda y: 0.7, 0.31, tint_inner, lambda y: BEACH + CLIFF + 1.2 + (y - cut) * 1.1))

    line = [(7.95, 14.22), (7.58, 14.34), (7.2, 15.5), (6.4, 15.8), (3.2, 16.2), (2.55, 16.24)]
    p, s = rounded(line, 2000, 0.10)
    ys = np.concatenate([[0, 0.38], np.linspace(0.65, 1.45, 4), np.linspace(1.8, s[-1], 8)])
    parts.append(band(atlas, form, 'crown', line, ys, 0.10, 0, 72, 1, lambda y: 0.8, 0.2, lambda V, n, s, a: macro(V, 9) * (1 - 0.4 * np.exp(-np.abs(s - 0.35) / 0.4))[..., None], lambda y: y * CROWN / s[-1]))
    return parts


def settle(parts, solids):
    """Shade the ground where something stands on it."""
    for g in parts:
        for kind, p, r, h in solids:
            d = np.linalg.norm(g.v - p, axis=1)
            g.c *= (1 - 0.45 * np.exp(-np.maximum(d - r, 0) / 0.45) * (0.5 + 0.5 * (kind != 'palm')))[:, None]
