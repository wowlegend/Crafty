"""What a surface is made of. Each material is a height field on the clay (metres, at the character's own scale), and how
that relief colours and dulls it. bake.py asks for these at every texel, so stone is pitted and cloth is woven in the
normal map, not in the triangles.

A material is fn(S) -> (height, tint, rough, metal): S.p the points, S.n their normals, S.c their painted colour (linear),
S.f the way hair or grain lies there, S.k the size of a person-sized detail on this character. `height` alone is asked for
again just beside each point to find the slope, so it must depend on nothing but S."""
import numpy as np

import photo

from sdf import _hash, noise


class Sample:
    def __init__(self, p, n, c, f, k):
        self.p, self.n, self.c, self.f, self.k = p, n, c, f, k

    def at(self, d):
        return Sample(self.p + d, self.n, self.c, self.f, self.k)


def fbm(p, scale, octaves=4, seed=0, fall=0.5):
    out, a, total = 0.0, 1.0, 0.0
    for i in range(octaves):
        out = out + a * noise(p, scale * 0.5 ** i, seed + 17 * i)
        total += a
        a *= fall
    return out / total


def ridge(p, scale, seed=0):
    """Thin lines where a noise crosses zero: 1 on the line, 0 away from it."""
    return np.exp(-np.abs(noise(p, scale, seed)) * 14)


def cells(p, scale, seed=0):
    """(distance to the nearest scattered point, distance to the edge between two cells), both about 0 to 1."""
    q = p / scale
    i = np.floor(q).astype(np.int64)
    a, b = np.full(len(p), 9.0), np.full(len(p), 9.0)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i + np.array([dx, dy, dz])
                j = np.stack([_hash(c, seed), _hash(c, seed + 1), _hash(c, seed + 2)], 1)
                d = np.linalg.norm(q - (c + j), axis=1)
                b = np.where(d < a, a, np.minimum(b, d))
                a = np.minimum(a, d)
    return a, b - a


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def tangent(n, d):
    t = d - (d * n).sum(1, keepdims=True) * n
    return t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6)


def _white(x):
    return np.repeat(np.asarray(x, float)[:, None], 3, 1)


# Each material's relief: fn(S) -> metres.
def _stone(S):
    p, k = S.p, S.k
    bent = p + 0.05 * k * np.stack([noise(p, 0.12 * k, s) for s in (1, 2, 3)], 1)
    pits = smooth(0.30, 0.75, noise(p, 0.020 * k, 5)) * smooth(-0.3, 0.4, noise(p, 0.16 * k, 6))
    crack = ridge(bent, 0.42 * k, 9) * smooth(0.05, 0.4, noise(p, 0.5 * k, 8))
    # Chisel strokes: short slanted cuts, where the mason's work has not worn away.
    q = np.stack([(p[:, 0] + p[:, 1] * 0.8) * 0.22, p[:, 1] - p[:, 0] * 0.5, p[:, 2]], 1)
    cut = np.abs(noise(q, 0.024 * k, 12)) * smooth(0.0, 0.6, noise(p, 0.30 * k, 13))
    grain = noise(p, 0.0060 * k, 14) + 0.7 * noise(p, 0.0032 * k, 15)
    return k * (0.0075 * fbm(p, 0.14 * k, 4, 1, 0.6) - 0.0050 * pits - 0.0110 * crack - 0.0034 * cut + 0.0010 * grain)


def _stone_tint(S, t):
    """Lichen in pale and rust rosettes, mineral speckle, and rain stains drawn down the faces."""
    p, k = S.p, S.k
    a, _ = cells(p + 0.02 * k * np.stack([noise(p, 0.03 * k, s) for s in (21, 22, 23)], 1), 0.11 * k, 24)
    patch = smooth(0.48, 0.28, a + 0.18 * noise(p, 0.014 * k, 25)) * smooth(-0.05, 0.35, noise(p, 0.45 * k, 26))
    rust = (noise(p, 0.30 * k, 27) > 0.1)[:, None]
    lichen = np.where(rust, [1.45, 1.10, 0.52], [1.22, 1.22, 0.95])
    t = t * (1 - 0.75 * patch[:, None]) + 0.75 * patch[:, None] * lichen
    speck = noise(p, 0.0045 * k, 28)
    t = t * (1 + 0.22 * np.clip(speck - 0.35, 0, 1) - 0.42 * np.clip(-speck - 0.45, 0, 1))[:, None]
    rain = smooth(0.1, 0.7, noise(p * [1, 0.10, 1], 0.045 * k, 29)) * (1 - np.abs(S.n[:, 1]))
    warm = noise(p, 0.55 * k, 30)[:, None] * np.array([0.13, 0.03, -0.12])
    return t * (1 - 0.26 * rain)[:, None] * (1 + warm)


def _metal(S):
    p, k = S.p, S.k
    return k * (0.0022 * noise(p, 0.045 * k, 3) + 0.0007 * noise(p, 0.010 * k, 4) - 0.0016 * ridge(p, 0.09 * k, 7) * (noise(p, 0.07 * k, 8) > 0.35))


def _plate(S):
    """Armour that somebody looks after: hammered flat, and scratched."""
    p, k = S.p, S.k
    return k * (0.0007 * noise(p, 0.028 * k, 3) + 0.00025 * noise(p, 0.007 * k, 4) - 0.0005 * ridge(p, 0.07 * k, 7) * (noise(p, 0.05 * k, 8) > 0.3))


def _coral(S):
    a, e = cells(S.p, 0.026 * S.k, 2)
    return S.k * (0.0060 * (1 - smooth(0.1, 0.55, a)) - 0.0050 * (1 - smooth(0.0, 0.10, a)) + 0.0030 * noise(S.p, 0.07 * S.k, 4))


def _moss(S):
    a, _ = cells(S.p, 0.020 * S.k, 11)
    b, _ = cells(S.p, 0.0085 * S.k, 12)
    return S.k * (0.0090 * (1 - a) + 0.0045 * (1 - b) + 0.006 * noise(S.p, 0.09 * S.k, 13))


def _strand(S, fine, seed=0, long=9.0):
    """Hair or grain along S.f: a fine noise smeared along it (`long` times its width), so strands follow the form."""
    p, step = S.p, fine * S.k * 0.9
    n = int(long)
    out, total = 0.0, 0.0
    for i in range(-n, n + 1):
        w = 1 - (i / (n + 1)) ** 2
        out = out + w * noise(p + S.f * (i * step), fine * S.k, seed)
        total += w
    return np.clip(out / total * 3.2, -1.4, 1.4)


def _fur(S):
    return S.k * (0.0022 * _strand(S, 0.0065, 20, 8) + 0.0060 * _strand(S, 0.024, 40, 5))


def _down(S):
    return S.k * (0.0016 * _strand(S, 0.0050, 25, 7) + 0.0020 * _strand(S, 0.013, 45, 6))


def _short(S):
    return S.k * (0.0017 * _strand(S, 0.0056, 25, 8) + 0.0016 * _strand(S, 0.015, 45, 6))


def _hair(S):
    return S.k * (0.0022 * _strand(S, 0.0062, 60, 9) + 0.0046 * _strand(S, 0.018, 70, 7))


def _cloth(S):
    p, n, k = S.p, S.n, S.k
    s = 0.0052 * k
    w = np.abs(n) ** 6
    w = w / w.sum(1, keepdims=True)
    h = 0
    for ax, (u, v) in enumerate(((2, 1), (0, 2), (0, 1))):
        a, b = p[:, u] / s, p[:, v] / s
        over = np.cos(np.pi * (np.floor(a) + np.floor(b)))
        h = h + w[:, ax] * (0.5 + 0.5 * over * 1.0) * np.abs(np.sin(np.pi * a)) + w[:, ax] * (0.5 - 0.5 * over) * np.abs(np.sin(np.pi * b))
    return k * (0.0011 * h + 0.0040 * fbm(p * [1, 0.45, 1], 0.06 * k, 3, 21) + 0.0012 * noise(p, 0.012 * k, 23))


def _leather(S):
    _, e = cells(S.p, 0.0085 * S.k, 31)
    crease = ridge(S.p * [1, 1.6, 1], 0.07 * S.k, 33) * smooth(-0.1, 0.5, noise(S.p, 0.12 * S.k, 34))
    return S.k * (0.0011 * smooth(0.0, 0.25, e) + 0.0022 * noise(S.p, 0.05 * S.k, 32) - 0.0020 * crease)


def _skin(S):
    _, e = cells(S.p, 0.0042 * S.k, 51)
    return S.k * (0.00022 * smooth(0.0, 0.3, e) + 0.0002 * noise(S.p, 0.022 * S.k, 52))


def _skin_tint(S, t):
    """Blood and pigment lie unevenly under it: red blotches a thumb wide, freckle-small specks, and between them the paler, yellower skin."""
    k = S.k
    blood = 0.6 * noise(S.p, 0.026 * k, 53) + 0.55 * noise(S.p, 0.010 * k, 54) + 0.35 * noise(S.p, 0.0042 * k, 55)
    speck = smooth(0.42, 0.80, noise(S.p, 0.0050 * k, 56)) * smooth(-0.2, 0.5, noise(S.p, 0.05 * k, 57))
    return t * (1 + 0.075 * blood[:, None] * np.array([0.35, -0.85, -0.70])) * (1 - speck[:, None] * np.array([0.05, 0.09, 0.11]))


def _cloth_tint(S, t):
    """Homespun: threads that took the dye unevenly, up it and across it, paler where it has been rubbed."""
    p, k = S.p, S.k
    side = np.where(np.abs(S.n[:, 0]) > np.abs(S.n[:, 2]), p[:, 2], p[:, 0])
    q = np.stack([side, p[:, 1], 0 * side], 1)
    warp, weft = noise(q * [1, 0.045, 1], 0.0045 * k, 24), noise(q * [0.045, 1, 1], 0.0045 * k, 25)
    worn = smooth(0.1, 0.8, fbm(p, 0.09 * k, 3, 26))[:, None]
    return t * (1 + 0.10 * warp + 0.10 * weft)[:, None] * (1 + worn * np.array([0.20, 0.17, 0.11]))


def _down_tint(S, t):
    """Velvet: pale tips over a dark ground, in tufts, and rubbed thin in places."""
    a, b = _strand(S, 0.0050, 25, 7)[:, None], _strand(S, 0.013, 45, 6)[:, None]
    bare = smooth(0.25, 0.8, noise(S.p, 0.060 * S.k, 46))[:, None]
    return t * (1 + 0.24 * a + 0.20 * b) * (1 - 0.34 * bare)


def _husk(S):
    """A dried leaf: ribs that run its whole length, papery between them, split here and there."""
    a, b = _strand(S, 0.0048, 141, 14), _strand(S, 0.0017, 142, 10)
    split = smooth(0.55, 0.85, _strand(S, 0.0075, 143, 12)) * smooth(0.0, 0.5, noise(S.p, 0.07 * S.k, 144))
    return S.k * (0.0016 * a + 0.0005 * b - 0.0022 * split + 0.0016 * noise(S.p, 0.028 * S.k, 145))


def _husk_tint(S, t):
    a, b = _strand(S, 0.0048, 141, 14)[:, None], _strand(S, 0.0017, 142, 10)[:, None]
    spot = smooth(0.35, 0.75, noise(S.p, 0.032 * S.k, 146) + 0.4 * noise(S.p, 0.009 * S.k, 147))[:, None]
    return t * (1 + 0.20 * a + 0.10 * b) * (1 - spot * np.array([0.22, 0.34, 0.42]))


def _bone(S):
    g = _strand(S, 0.012, 80)
    crack = ridge(S.p, 0.11 * S.k, 81) * smooth(0.1, 0.5, noise(S.p, 0.16 * S.k, 82))
    pits = smooth(0.45, 0.85, noise(S.p, 0.010 * S.k, 83))
    return S.k * (0.0016 * g - 0.0030 * crack - 0.0016 * pits + 0.0020 * noise(S.p, 0.06 * S.k, 84))


def _chitin(S):
    a, _ = cells(S.p, 0.016 * S.k, 91)
    return S.k * (-0.0016 * (1 - smooth(0.0, 0.28, a)) + 0.0020 * noise(S.p, 0.07 * S.k, 92) + 0.0006 * noise(S.p, 0.012 * S.k, 93))


def _plates(S):
    """(how far over its neighbour a scale stands, 0 to 1; which scale it is) for scales that lie along S.f, each over the next."""
    k = S.k * 0.050
    q = S.p / k
    i = np.floor(q).astype(np.int64)
    best, high, who = np.full(len(q), 9.0), np.zeros(len(q)), np.zeros(len(q))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i + np.array([dx, dy, dz])
                j = 0.5 + 0.55 * (np.stack([_hash(c, 151), _hash(c, 152), _hash(c, 153)], 1) - 0.5)
                d = q - (c + j)
                on = (d * S.f).sum(1)
                r = np.linalg.norm(d - on[:, None] * S.f * 0.35, axis=1) + 0.10 * on
                near = r < best
                best, high, who = np.where(near, r, best), np.where(near, 0.5 + 0.55 * on, high), np.where(near, _hash(c, 154), who)
    return np.clip(high, 0, 1) * smooth(0.95, 0.45, best), who


def _scales(S):
    h, _ = _plates(S)
    return S.k * (0.0110 * h + 0.0008 * noise(S.p, 0.010 * S.k, 155))


def _scales_tint(S, t):
    h, who = _plates(S)
    return t * (0.62 + 0.55 * h)[:, None] * (1 + 0.22 * (who[:, None] - 0.5) * np.array([1.0, 0.6, 1.4]))


def _sail(S):
    v = ridge(S.p + 0.03 * S.k * np.stack([noise(S.p, 0.08 * S.k, s) for s in (161, 162, 163)], 1), 0.26 * S.k, 164)
    return S.k * (0.0040 * v + 0.0020 * noise(S.p, 0.05 * S.k, 165) + 0.0006 * noise(S.p, 0.010 * S.k, 166))


def _sail_tint(S, t):
    v = ridge(S.p + 0.03 * S.k * np.stack([noise(S.p, 0.08 * S.k, s) for s in (161, 162, 163)], 1), 0.26 * S.k, 164)
    return t * (1 - 0.32 * v)[:, None] * (1 + 0.12 * noise(S.p, 0.20 * S.k, 167))[:, None]


def _bark(S):
    g = _strand(S, 0.026, 100)
    return S.k * (0.0110 * g + 0.0040 * fbm(S.p, 0.05 * S.k, 3, 101))


def _straw(S):
    return S.k * (0.0030 * _strand(S, 0.010, 130) + 0.0016 * _cloth(S) / (0.004 * S.k))


def _smooth(S):
    return S.k * 0.0005 * noise(S.p, 0.05 * S.k, 111)


def _flesh(S):
    return S.k * (0.0012 * noise(S.p, 0.012 * S.k, 121) + 0.0016 * noise(S.p, 0.04 * S.k, 122))


def _slug(S):
    """A snail's or a newt's skin: long low beads packed side by side, wet furrows between them, finest where it is thin."""
    p, k = S.p, S.k
    bent = p + 0.010 * k * np.stack([noise(p, 0.05 * k, s) for s in (51, 52, 53)], 1)
    a, e = cells(bent * [1, 0.62, 1], 0.019 * k, 54)
    b, _ = cells(bent, 0.0060 * k, 55)
    big = smooth(-0.35, 0.45, noise(p, 0.16 * k, 56))
    return k * ((0.0014 + 0.0014 * big) * smooth(0.0, 0.42, e) * (1 - 0.6 * a * a) + 0.0001 * (1 - b) + 0.0016 * noise(p, 0.06 * k, 57) - 0.0018)


# relief, how deep `cavity` reads from -h (metres), roughness (raised, sunk), metal, colour swing by large noise, cavity tint
TABLE = {
    'stone': (_stone, 0.006, (0.82, 0.96), 0.0, 0.16, (0.62, 0.62, 0.66)),
    'metal': (_metal, 0.002, (0.34, 0.62), 1.0, 0.10, (0.50, 0.42, 0.36)),
    'steel': (_metal, 0.0016, (0.50, 0.74), 1.0, 0.08, (0.50, 0.46, 0.44)),  # worn plate: the sun lies on it broad and soft
    'plate': (_plate, 0.0012, (0.36, 0.58), 1.0, 0.07, (0.46, 0.43, 0.42)),  # the same, cared for (cast/armour_iron.py)
    'coral': (_coral, 0.004, (0.70, 0.92), 0.0, 0.14, (0.62, 0.42, 0.48)),
    'moss': (_moss, 0.008, (0.90, 1.00), 0.0, 0.26, (0.40, 0.46, 0.34)),
    'fur': (_fur, 0.006, (0.70, 0.95), 0.0, 0.10, (0.58, 0.52, 0.58)),
    'down': (_short, 0.004, (0.74, 0.94), 0.0, 0.08, (0.74, 0.70, 0.78)),  # a young or a friendly face: short, soft, even
    'velvet': (_down, 0.004, (0.74, 0.94), 0.0, 0.08, (0.74, 0.70, 0.78)),
    'hair': (_hair, 0.004, (0.45, 0.80), 0.0, 0.10, (0.52, 0.46, 0.48)),
    'cloth': (_cloth, 0.0035, (0.86, 0.98), 0.0, 0.08, (0.66, 0.64, 0.70)),
    'wool': (_down, 0.004, (0.88, 1.00), 0.0, 0.08, (0.62, 0.60, 0.66)),
    'wood': (_bark, 0.008, (0.62, 0.88), 0.0, 0.14, (0.50, 0.44, 0.40)),
    'leather': (_leather, 0.002, (0.50, 0.80), 0.0, 0.16, (0.55, 0.48, 0.46)),
    'skin': (_skin, 0.0006, (0.53, 0.64), 0.0, 0.05, (0.86, 0.62, 0.56)),
    'husk': (_husk, 0.0026, (0.62, 0.86), 0.0, 0.14, (0.60, 0.46, 0.32)),
    'bone': (_bone, 0.003, (0.52, 0.86), 0.0, 0.12, (0.62, 0.50, 0.38)),
    'chitin': (_chitin, 0.002, (0.42, 0.70), 0.0, 0.12, (0.55, 0.52, 0.62)),
    'scales': (_scales, 0.006, (0.34, 0.66), 0.0, 0.12, (0.66, 0.58, 0.70)),
    'sail': (_sail, 0.004, (0.46, 0.62), 0.0, 0.10, (0.70, 0.55, 0.62)),
    'bark': (_bark, 0.010, (0.85, 0.98), 0.0, 0.18, (0.48, 0.42, 0.38)),
    'straw': (_straw, 0.004, (0.72, 0.95), 0.0, 0.12, (0.52, 0.42, 0.28)),
    'smooth': (_smooth, 0.001, (0.28, 0.40), 0.0, 0.0, (0.9, 0.9, 0.9)),
    'slug': (_slug, 0.0022, (0.34, 0.50), 0.0, 0.10, (0.80, 0.74, 0.84)),
    'gem': (_smooth, 0.001, (0.10, 0.20), 0.25, 0.04, (0.9, 0.9, 0.9)),  # a cut stone: hard light on flat faces
    'wet': (_smooth, 0.001, (0.05, 0.10), 0.0, 0.0, (0.9, 0.9, 0.9)),
    'flesh': (_flesh, 0.002, (0.36, 0.55), 0.0, 0.08, (0.70, 0.44, 0.44)),
}


def _coral_tint(S, t):
    a, _ = cells(S.p, 0.026 * S.k, 2)  # a pale polyp in each cup
    return t * (1 + smooth(0.22, 0.05, a)[:, None] * [0.5, 0.9, 0.8])


def _metal_tint(S, t):
    h = _metal(S) / S.k
    warm = (S.c[:, :1] > S.c[:, 2:]) * 1.0  # bronze goes green, iron browns
    old = smooth(0.0, 0.55, noise(S.p, 0.085 * S.k, 41) + 0.35 * noise(S.p, 0.02 * S.k, 42) - 120 * h)[:, None] * (0.3 + 0.7 * warm)
    return t * (1 - 0.35 * old) * (1 + old * (warm * [-0.25, 0.05, 0.25] + (1 - warm) * [0.35, 0.02, -0.25]))


def _hair_tint(S, t):
    a = _strand(S, 0.0062, 60, 9)[:, None]
    b = _strand(S, 0.018, 70, 7)[:, None]
    return t * (1 + 0.24 * a + 0.26 * b) * (1 + 0.10 * b * [1, 0.2, -0.6])


def _fur_tint(S, t):
    a = _strand(S, 0.0085, 21, 8)[:, None]
    b = _strand(S, 0.034, 41, 5)[:, None]
    return t * (1 + 0.20 * a + 0.18 * b)


def _slug_tint(S, t):
    """Freckled darker in drifts, the crown of each bead a shade paler."""
    p, k = S.p, S.k
    a, e = cells(p + 0.010 * k * np.stack([noise(p, 0.05 * k, s) for s in (51, 52, 53)], 1) * 1.0, 0.016 * k, 58)
    drift = smooth(-0.1, 0.5, noise(p, 0.10 * k, 59))
    speck = smooth(0.34, 0.16, a) * (noise(p, 0.030 * k, 60) > 0.05) * drift
    return 1.06 * t * (1 - 0.18 * speck)[:, None] * (1 + 0.10 * noise(p, 0.045 * k, 61)[:, None] * np.array([1.0, 0.5, -0.4]))


def _short_tint(S, t):
    return t * (1 + 0.15 * _strand(S, 0.0068, 26, 8) + 0.11 * _strand(S, 0.024, 46, 5))[:, None]


TINTS = {'down': _short_tint, 'velvet': _down_tint, 'cloth': _cloth_tint, 'skin': _skin_tint, 'slug': _slug_tint, 'husk': _husk_tint, 'scales': _scales_tint, 'sail': _sail_tint, 'hair': _hair_tint, 'fur': _fur_tint, 'stone': _stone_tint, 'coral': _coral_tint, 'metal': _metal_tint, 'steel': _metal_tint}


def sample(name, S, eps):
    """(slope (N, 3) of the relief, albedo tint (N, 3), roughness, metal, cavity 0..1) of a material at S."""
    form, deep, (hi, lo), metal, swing, sunk = TABLE[name]
    shot = name in photo.OF
    # Where a photo gives the grain, our own marks (chips, creases, cracks) stay under it, quieter.
    relief = (lambda s: 0.55 * form(s) + photo.relief(name, s)) if shot else form
    h = relief(S)
    g = np.stack([(relief(S.at(eps * e)) - h) / eps for e in np.eye(3)], 1)
    cav = smooth(0.15, 1.0, -h / (deep * S.k))
    big = fbm(S.p, 0.22 * S.k, 3, 7)
    tint = _white(1 + swing * big + 0.10 * np.clip(h / (deep * S.k), -1, 1)) * (1 + 0.5 * swing * big[:, None] * np.array([0.6, 0.1, -0.7]))
    tint = tint * (1 - cav[:, None] * (1 - np.array(sunk)))
    if name in TINTS:
        tint = TINTS[name](S, tint)
    if shot:
        tint = tint * photo.tint(name, S)
    m = np.full(len(h), metal)
    if name in ('metal', 'steel', 'plate'):  # verdigris and grime lie in the hollows
        m = metal * (1 - 0.7 * cav)
    rough = hi + (lo - hi) * np.clip(cav + 0.12 * big, 0, 1)
    if shot:
        rough = np.clip(rough + 0.6 * photo.lay(name, S, 2), 0.2, 1)
    return g, tint, rough, m, cav
