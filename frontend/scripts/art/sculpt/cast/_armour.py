"""What every suit of armour shares (armour_leather.py, armour_iron.py, armour_crystal.py): one body to fit it on, since the three
heroes stand on the same joints, plates that lie so far off that body, and what a plate is edged and fixed with. A suit is a file of its
own with its helmet, cuirass, boots and shield; the game puts on what is worn, told apart by the joints each piece hangs on
(src/render/armour.ts): the head, the shins and feet, `shield`, and the rest is the cuirass."""
from _wear import *  # noqa: F403
from build import Character  # noqa: F401
from sdf import Shell  # noqa: F401
from siltwarden import solid

SHIELD = V(0.62, 1.00, 0.30)  # where the shield is made: clear of the body, its face to +X; the game hangs it on an arm or a back


def crystal(a, d, ln, w, turn=0.0):
    """Six long sides and a point, standing on `a` along d."""
    a, d = V(a), V(d) / np.linalg.norm(d)
    x = np.cross(d, V(.31, .2, 1))
    x /= np.linalg.norm(x)
    y = np.cross(d, x)
    q = np.radians(np.arange(6) * 60 + turn)
    side = np.outer(np.cos(q), x) + np.outer(np.sin(q), y)
    side += np.outer(.10 * np.cos(q * 2 + turn), d)
    tip = side * .78 + d * np.array([.55, .72, .60, .80, .52, .68])[:, None]
    N = np.vstack([side, tip, -d[None]])
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    c = a + d * ln * .5
    s = np.r_[np.full(6, w), (d * ln * .5) @ tip.T / np.linalg.norm(tip, axis=1), ln * .5]
    out = solid(c, N, s, .004)
    out.radius = ln * .5 + w
    return out


def body():
    """The broadest of the three."""
    return Human({'gender': 1.0, 'age': 0.46, 'muscle': 0.72, 'weight': 0.34, 'proportions': 1.0, 'race': {'caucasian': 0.35, 'asian': 0.5, 'african': 0.15}},  # noqa: F405
                 {'neck/neck-scale-horiz-incr': 0.4}, onto='hero')


def gridded(form, lo, hi, step=0.008):
    """`form` read off once on a grid and drawn smooth between: a suit asks the same body millions of times."""
    from scipy.ndimage import map_coordinates, spline_filter
    lo, n = V(lo), np.ceil((V(hi) - V(lo)) / step).astype(int) + 1
    P = np.stack(np.meshgrid(*[lo[i] + step * np.arange(n[i]) for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    G = spline_filter(form(P).reshape(n), order=3)

    def f(p):
        q = (p - lo) / step
        inside = np.clip(q, 0, n - 1)
        return map_coordinates(G, inside.T, order=3, prefilter=False, mode='nearest') + np.linalg.norm(q - inside, axis=1) * step
    return f


class Boot(Worn):  # noqa: F405
    def attributes(self, p, bones):
        colour, W = super().attributes(p, bones)
        for sd in ('_L', '_R'):
            hip, shin = bones.index('thigh' + sd), bones.index('shin' + sd)
            over = np.maximum(0, (W[:, hip] - 0.9 * W[:, shin]) / 1.9)
            W[:, hip] -= over
            W[:, shin] += over
        return colour, W


class Suit:
    def __init__(self, shield=True):
        self.m = m = body()
        self.A, self.rig, self.sh = m.at, m.rig(grips=True), []
        self.rig.joint('shield', 'fore_L', SHIELD)
        w, n = self.A['spine'][1], self.A['neck'][1]
        self.trunk = gridded(m.short(0.1).plain(60), (-0.30, w - 0.06, -0.26), (0.30, n + 0.07, 0.28))
        self.arm = gridded(m.plain(14), (-0.44, self.A['fore_L'][1] - 0.04, -0.20), (0.44, n + 0.12, 0.20))

    def shell(self, name, voxel=0.0036, tris=2500, follow=24, edge=0.0012, boot=False, **k):
        """boot: it is off with the boots, so no part of it may hang on a thigh more than on the shin below (the game tells pieces apart by that)."""
        s = (Boot if boot else Worn)(self.m, name, voxel, tris, follow=follow, edge=edge, **k)  # noqa: F405
        self.sh.append(s)
        return s


def step(x, w=0.0012):
    """0 below 0, 1 above it."""
    return np.clip(0.5 + x / (2 * w), 0, 1)


def bead(x, w):
    """A round moulding w wide on either side of x = 0, 1 high."""
    return np.sqrt(np.clip(1 - (x / w) ** 2, 0, 1))


def plate(form, off, half, inside, centre, radius, edge=0.0045, roll=0.0028, bevel=0.0012, relief=None):
    """A sheet `off` metres outside `form`, twice `half` thick, where inside(p) < 0, its border rolled over `edge` wide. off may be fn(p).
    relief(p) stands on its outer face alone, so that no step in it tears the sheet."""
    o = off if callable(off) else (lambda p: off)

    def f(p):
        cut = inside(p)
        out = cut.copy()
        near = cut < 0.02
        if near.any():
            q, u = p[near], cut[near]
            d, r = form(q) - o(q), roll * bead(u + edge, edge) if edge else 0
            v = np.maximum(d - half - r - (relief(q) if relief else 0), -d - half - r)
            a, b = u + bevel, v + bevel
            out[near] = np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - bevel
        return out
    return Prim(f, centre, radius)  # noqa: F405


def border(inside, wide, centre, radius):
    """The rolled border of such a sheet, to paint."""
    return Prim(lambda p: -inside(p) - wide, centre, radius)  # noqa: F405


def facets(p, size, tilt=0.35, seed=5):
    """Cut faces: a low pyramid about every `size`, each with flat sides that lean `tilt`, one running into the next with no step. Metres."""
    q = p / size
    i = np.floor(q)
    N = np.array([[0.93, 0.31, 0.19], [-0.88, 0.42, 0.22], [0.15, 0.96, -0.24], [0.21, -0.91, 0.36], [0.33, 0.20, 0.92], [-0.18, 0.34, -0.92]])
    best = np.full(len(p), 9.0)
    for d in np.stack(np.meshgrid(*[(-1, 0, 1)] * 3, indexing='ij'), -1).reshape(-1, 3):
        c = i + d
        h = np.sin(c @ np.array([[127.1, 269.5, 113.5], [311.7, 183.3, 271.9], [74.7, 246.1, 124.6]]).T + seed) * 43758.5453
        best = np.minimum(best, ((q - (c + 0.15 + 0.7 * (h - np.floor(h)))) @ N.T).max(1))
    return (0.35 - best) * tilt * size


def onto(form, off, p, way, steps=40):
    """From p along `way` in to the sheet."""
    p, way = V(p), V(way) / np.linalg.norm(way)
    for _ in range(steps):
        p = p - way * (form(p[None])[0] - off) * 0.7
    return p


def rivet(s, at, r, colour, bone, k=0.0008):
    s.add(ball(at, r), colour, bone, k)  # noqa: F405


def neckhole(neck, wide=0.100):
    """Under 0 outside the hole a head goes through."""
    return lambda p: wide - 1.2 * np.maximum(0, neck - 0.070 - p[:, 1]) - np.hypot(p[:, 0] / 1.18, p[:, 2] + 0.012)


def armhole(A, r=0.088, out=0.016):
    c = A['arm_L'] + V(out, -0.012, 0)
    return lambda p: r - np.linalg.norm((np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1) - c) * [1, 0.86, 1], axis=1)


def shoulder(S, s, off, lames, colour, edge, half=0.0040, ridge=0.0, drop=0.065, wide=0.128, rolled=0.0045):
    """A pauldron on both sides: lames = ((from, to, further out), ...) along the upper arm, the outermost last."""
    for sd, sg in (('_L', 1), ('_R', -1)):
        a0, e0 = S.A['arm' + sd], S.A['fore' + sd]
        ln = np.linalg.norm(e0 - a0)
        for i, (t0, t1, more) in enumerate(lames):
            top = i == len(lames) - 1
            bone = {'clav' + sd: 0.55, 'arm' + sd: 0.45} if top else 'arm' + sd
            lame(s, S.arm, a0, (e0 - a0) / ln, sg, t0 * ln, t1 * ln, off + more, half, ridge, drop, wide, rolled, colour, edge, bone)


def lame(s, form, a0, ax, sg, t0, t1, off, half, ridge, drop, wide, rolled, colour, edge, bone, relief=None):
    def o(p):
        return off - 0.010 * np.clip(((p - a0) @ ax - t0) / (t1 - t0), 0, 1) + ridge * gauss(p[:, 2] - a0[2], 0.016)  # noqa: F405

    def inside(p):
        q = (p - a0) @ ax
        low = -(p[:, 1] - a0[1] + drop) * 0.8 + 0.5 * np.minimum(0, 0.10 - np.abs(p[:, 2] - a0[2]))
        return np.maximum.reduce([t0 - q, q - t1, low, 0.102 - sg * p[:, 0], np.abs(p[:, 2] - a0[2]) - wide])
    s.add(plate(form, o, half, inside, a0, 0.30, edge=rolled, relief=relief), colour, bone, 0)
    if edge:
        s.paint(Prim(lambda p: np.maximum(np.abs(form(p) - o(p)) - half - 0.004 - (np.abs(relief(p)) if relief else 0), np.abs(inside(p) + rolled) - rolled), a0, 0.30), edge, 0.0015)  # noqa: F405


def hoop(top, y0, flare=0.36, flat=0.74):
    """The way a skirt of plates widens from the waist down: `top` across at the height y0."""
    return lambda p: (np.hypot(p[:, 0], (p[:, 2] - 0.010) / flat) - top - flare * np.maximum(0, y0 - p[:, 1])) * 0.86


def skirts(s, form, rows, colour, edge, half=0.0036, bones=None, rolled=0.0040):
    """Hoops below the waist, each under the one above: rows = ((from, to, further out), ...) in heights."""
    for i, (lo, hi, more) in enumerate(rows):
        def inside(p, lo=lo, hi=hi):
            return np.maximum(lo - p[:, 1] - 0.10 * np.maximum(0, np.abs(p[:, 0]) - 0.10), p[:, 1] - hi)
        c = V(0, (lo + hi) / 2, 0)
        s.add(plate(form, more, half, inside, c, 0.36, edge=rolled), colour, (bones or (lambda i: 'hips'))(i), 0)
        if edge:
            s.paint(Prim(lambda p, more=more, inside=inside: np.maximum(np.abs(form(p) - more) - half - 0.004, np.abs(inside(p) + rolled) - rolled), c, 0.36), edge, 0.0015)  # noqa: F405


def tasset(s, form, sg, middle, half_wide, hi, lo, off, colour, edge, half=0.0040, rolled=0.0045, ridge=0.008, point=0.030, relief=None):
    """A plate over a thigh, hung from the hoops: `middle` degrees round from the front."""
    a0 = np.radians(middle)

    def across(p):
        return (np.arctan2(sg * p[:, 0], (p[:, 2] - 0.010) / 0.74) - a0) * 0.20

    def inside(p):
        x = across(p)
        v = np.clip((hi - p[:, 1]) / (hi - lo), 0, 1)
        return np.maximum.reduce([np.abs(x) - half_wide * (1 - 0.25 * v ** 2), p[:, 1] - hi, lo + point * (np.abs(x) / half_wide) ** 1.5 - p[:, 1]])

    def o(p):
        return off + ridge * np.exp(-np.abs(across(p)) / 0.012)
    c = V(sg * 0.12, (hi + lo) / 2, 0.12)
    s.add(plate(form, o, half, inside, c, 0.24, edge=rolled, relief=relief), colour, {'hips': 0.6, 'thigh_L' if sg > 0 else 'thigh_R': 0.4}, 0)
    if edge:
        s.paint(Prim(lambda p: np.maximum(np.abs(form(p) - o(p)) - half - 0.004 - (np.abs(relief(p)) if relief else 0), np.abs(inside(p) + rolled) - rolled), c, 0.24), edge, 0.0015)  # noqa: F405


def boots_of(S, s, thick, colour, high, sole):
    """Boots over the hero's own, no toe told from the next (_wear.py boots), up to `high`: thick(p, y, z) -> metres outside them, relief and all."""
    m, A = S.m, S.A
    leg, last = gridded(m.plain(9), (-0.30, -0.03, -0.14), (0.30, A['shin_L'][1] + 0.03, 0.25)), gridded(m.plain(60), (-0.30, -0.03, -0.10), (0.30, 0.16, 0.25))
    t = m.v[(m.v[:, 1] < 0.05) & (m.v[:, 0] > 0)]
    t = t[t[:, 2] > t[:, 2].max() - 0.075]
    toe = box((t.min(0) + t.max(0)) / 2, (t.max(0) - t.min(0)) / 2 * [0.96, 1.05, 1.0], 0.022)  # noqa: F405
    ank, knee = A['foot_L'], A['shin_L']
    line = cone(ank - V(0, 0.02, 0), knee, 0.045, 0.065)  # noqa: F405
    foot = cone(ank * [1, 0, 1] + V(0, 0.03, -0.02), (toe.centre[0], 0.03, toe.centre[2]), 0.050, 0.045)  # noqa: F405

    def form(p):
        q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
        out = np.minimum(line(q), foot(q))
        near = out < 0.10
        if near.any():
            p, q = p[near], q[near]
            w = smooth(ank[1] + 0.05, ank[1] - 0.01, p[:, 1]) * smooth(-0.02, 0.05, p[:, 2])  # noqa: F405
            d = leg(p) * (1 - w) + np.minimum(last(p) - 0.006, toe(q)) * w
            out[near] = d - 0.009 - 0.014 * smooth(ank[1] + 0.02, ank[1] + 0.20, p[:, 1])  # noqa: F405
        return out
    s.add(Prim(lambda p: form(p) - thick(p, p[:, 1], p[:, 2]), (0, 0.25, 0.05), 0.55), colour, 'skin', 0)  # noqa: F405
    s.keep(plane((0, high, 0), (0, 1, 0)), 0.002)  # noqa: F405
    s.keep(plane((0, -0.006, 0), (0, -1, 0)), 0.002)  # noqa: F405
    s.paint(plane((0, 0.013, 0), (0, 1, 0)), sole, 0.002)  # noqa: F405
    s.within((-0.32, -0.02, -0.16), (0.32, knee[1] + 0.10, 0.27))
    return form


def face(points, normal=(1, 0, 0)):
    """Flat outline of a shield seen from its front, as a field over (across, up): points round it, metres."""
    P = np.array(points, float)

    def f(u):
        d, inside = np.full(len(u), 1e3), np.zeros(len(u), bool)
        for a, b in zip(P, np.roll(P, -1, 0)):
            t = np.clip(((u - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)[:, None]
            d = np.minimum(d, np.linalg.norm(u - a - t * (b - a), axis=1))
            if a[1] != b[1]:
                inside ^= ((a[1] > u[:, 1]) != (b[1] > u[:, 1])) & (u[:, 0] < (b[0] - a[0]) * (u[:, 1] - a[1]) / (b[1] - a[1]) + a[0])
        return np.where(inside, -d, d)
    return f


def board(outline, bow, thick, at=SHIELD, grow=0.0, bend=0.0):
    """A shield's body: the outline, curved back at its sides by `bow` (metres at 0.25 m out) and by `bend` at its foot and head."""
    def f(p):
        q = p - at
        u = np.stack([-q[:, 2], q[:, 1]], 1)
        deep = q[:, 0] + bow * (u[:, 0] / 0.25) ** 2 + bend * (u[:, 1] / 0.35) ** 2
        a, b = outline(u) - grow + 0.003, np.abs(deep) - thick + 0.003
        return (np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - 0.003) * 0.9
    return Prim(f, at, 0.62)  # noqa: F405


def on_board(u, bow, bend=0.0, out=0.0, at=SHIELD):
    """The place on a shield's face at (across, up)."""
    x, y = u
    return at + V(out - bow * (x / 0.25) ** 2 - bend * (y / 0.35) ** 2, y, -x)


def lining(s, outline, bow, colour, bend=0.0, inset=0.030):
    """What the one who holds a shield sees of it all day: leather over wool, sewn down in diamonds."""
    at, slab = SHIELD - V(0.0095, 0, 0), board(outline, bow, 0.0030, at=SHIELD - V(0.0095, 0, 0), grow=-inset, bend=bend)

    def sewn(p):
        x, y = -(p[:, 2] - at[2]), p[:, 1] - at[1]
        a, b = np.abs(np.sin((x + y) * np.pi / 0.062)), np.abs(np.sin((x - y) * np.pi / 0.062))
        return slab(p) - 0.0020 * np.minimum(a, b) ** 0.5 + 0.0010
    s.add(Prim(sewn, SHIELD, 0.45), colour, 'shield', 0.0008)  # noqa: F405


def straps(S, s, colour, bow):
    """Behind the board: what an arm goes through."""
    for y in (0.075, -0.075):
        at = SHIELD + V(-0.056, y, 0)
        s.add(Prim(lambda p, at=at: np.maximum(np.abs(np.hypot(p[:, 0] - at[0], p[:, 2] - at[2]) - 0.050) - 0.0030, np.abs(p[:, 1] - at[1]) - 0.0165 + 0.0015 * (np.abs(np.abs(p[:, 1] - at[1]) - 0.012) < 0.0012)), at, 0.09), colour, 'shield', 0.0015)  # noqa: F405
