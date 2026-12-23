"""Where everything stands on the hill, kept off the ways a player walks: up a hanging vine to the beach, round it to a vine up the
first cliff, round the terrace to one up the second, and on to the crown."""
import numpy as np

from kit import D, Part, noise, unit
import glow
import leaf
import props
from leaf import euler, row, turn


def away(a, ways, wide):
    return min(abs((a - w + 180) % 360 - 180) for w in ways) > wide


class Hill:
    def __init__(self, form, plan):
        self.form, self.plan = form, plan
        self.deg = lambda v: round(np.degrees(v) % 360)
        self.vines = plan['VINES']
        self.hang = [self.deg(v['a']) for v in self.vines if v.get('hangs')]
        self.low = [self.deg(v['a']) for v in self.vines if not v.get('hangs') and v['from'][0] > 18]
        self.high = [self.deg(v['a']) for v in self.vines if not v.get('hangs') and v['from'][0] < 18]
        self.solids = []

    def at(self, r, a, lift=0.0):
        return self.form.foot(r, a * D, lift)


def frame(form, v):
    """A vine's own frame: x across, y up it, z off the rock; and how long it is."""
    a, b = (form.point(p[0], p[1], v['a']) for p in (v['from'], v['to']))
    up = b - a
    L = np.linalg.norm(up)
    up = up / L
    out = form.out(v['a'])
    z = unit(out - up * (out @ up))
    return a, np.stack([np.cross(up, z), up, z], -1), L


def vines(hill, sheet):
    form, rng = hill.form, np.random.default_rng(21)
    kinds = {}
    sprays, hearts, blooms = {0: [], 1: []}, [], {'pink': [], 'white': []}
    for v in hill.vines:
        o, R, L = frame(form, v)
        free, half = bool(v.get('hangs')), v['half']
        kinds.setdefault((round(L, 1), half, free), []).append(row(o, R))
        # Leaves in a mass that is thick at both edges and thinner down the middle, where the stems show and the hands go.
        n = int(L * (5.2 if free else 6.6))
        for k in range(n):
            y = (k + rng.uniform(0, 1)) / n * (L + (0.2 if free else 0.7)) - (0.1 if free else 0.25)
            side = 1 if k % 2 else -1
            x = side * half * np.sqrt(rng.uniform(0.12, 0.98)) * 0.94
            size = rng.uniform(0.85, 1.2) * (1.0 if y > 1 or not free else 0.75)
            z = rng.uniform(0.20, 0.36) + 0.10 * (abs(x) < 0.5 * half)
            back = free and k % 3 == 0
            q = turn(side * rng.uniform(-0.1, 0.55) + (np.pi if back else 0), rng.uniform(-0.42, -0.05), rng.uniform(-0.45, 0.45))
            p = o + R @ np.array([x, y, z if not back else -0.02])
            t = (0.80 + 0.34 * rng.uniform()) * (0.86 + 0.14 * min(1, abs(x) / half * 1.4))
            sprays[1 if rng.uniform() < 0.34 else 0].append(row(p, R @ q, size, (t * rng.uniform(0.92, 1.1), t, t * 0.92)))
        for k in range(int(L * 1.7)):
            y, x = rng.uniform(0.2, L), rng.choice([-1, 1]) * half * rng.uniform(0.2, 1.0)
            q = turn(rng.uniform(-0.5, 0.5), rng.uniform(-0.75, -0.15), np.pi + rng.uniform(-0.5, 0.5))
            hearts.append(row(o + R @ np.array([x, y, rng.uniform(0.36, 0.50)]), R @ q, rng.uniform(0.8, 1.15), rng.uniform(1.0, 1.3)))
        for k in range(int(L * 1.25)):
            y, x = rng.uniform(0.3, L), rng.choice([-1, 1]) * half * rng.uniform(0.15, 0.95)
            q = turn(rng.uniform(-0.5, 0.5), rng.uniform(-0.6, 0.0), rng.uniform(0, 6))
            blooms['pink' if rng.uniform() < 0.68 else 'white'].append(row(o + R @ np.array([x, y, rng.uniform(0.46, 0.58)]), R @ q, rng.uniform(0.8, 1.2), 1.12))
    parts = []
    for i, ((L, half, free), rows) in enumerate(sorted(kinds.items())):
        p = leaf.rope(sheet, f'rope{i}', L, half, free)
        p.at = rows
        parts.append(p)
    for k in (0, 1):
        p = leaf.card(sheet, f'spray{k}', 1.25, 1.25, 0.20, top=0.42)
        p.at = sprays[k]
        parts.append(p)
    p = leaf.card(sheet, 'heart', 0.46, 0.55, 0.05, top=0.9)
    p.t = p.t
    p.at = hearts
    parts.append(p)
    for k, rows in blooms.items():
        p = leaf.flower(sheet, k, 0.40)
        p.at = rows
        parts.append(p)
    return parts


PALMS = [  # trunk, radius, angle, which way it leans (degrees from straight out), size
    (0, 23.3, 79, 20, 1.02), (1, 23.6, 253, -30, 1.0), (0, 23.2, 346, 10, 0.92),
    (1, 18.7, 46, 25, 1.05), (0, 18.5, 143, -20, 1.12), (0, 18.6, 194, 30, 0.98), (1, 18.6, 252, -15, 1.1), (0, 18.4, 312, 5, 1.08),
    (0, 11.5, 34, -10, 1.0), (1, 11.6, 152, 15, 1.0), (0, 11.4, 212, 20, 1.08), (1, 11.6, 329, -25, 0.96),
]
ROCKS = [  # shape, radius, angle, size, turn
    (0, 21.9, 14, 1.9, 0), (1, 22.0, 44, 1.5, 2), (2, 22.1, 82, 2.0, 1), (0, 22.0, 113, 1.4, 4), (1, 22.1, 196, 2.1, 3), (2, 22.0, 246, 1.6, 5), (0, 22.1, 288, 2.0, 2), (1, 22.0, 314, 1.3, 1),
    (2, 25.4, 38, 0.9, 0), (0, 25.5, 210, 1.1, 2), (1, 25.2, 268, 0.9, 3), (2, 25.3, 150, 1.0, 1),
    (1, 14.3, 20, 1.6, 1), (0, 14.3, 88, 1.9, 3), (2, 14.3, 146, 1.5, 0), (1, 14.3, 214, 1.8, 5), (0, 14.3, 262, 1.4, 2), (2, 14.3, 332, 1.7, 4), (0, 18.9, 84, 1.0, 1), (1, 18.8, 286, 1.1, 0),
    (2, 8.1, 95, 1.1, 0), (0, 8.1, 205, 1.3, 1), (1, 8.1, 318, 1.2, 2), (2, 11.8, 88, 0.9, 5), (0, 11.7, 268, 1.0, 3),
]


def stand(hill, sheet, atlas):
    """Palms, stones, planks, driftwood and the small green round them."""
    rng, form = np.random.default_rng(33), hill.form
    parts, spots, heads = [], [], []
    trunk = []
    for k, r, a, lean, s in PALMS:
        p = hill.at(r, a)
        yaw = (a + lean - 90) * D  # the trunk leans along its own +x
        spots.append([k, *row(p, turn(yaw), s, rng.uniform(0.92, 1.1))])
        trunk.append((k, p, yaw, s))
        hill.solids.append(('palm', p, 0.45 * s, 6.5 * s))
    got, tops = props.palms(atlas, spots)
    parts += got
    young, old, nuts = [], [], []
    for k, p, yaw, s in trunk:
        top = p + turn(yaw) @ tops[k] * s
        off = rng.uniform(0, 6.28)
        for i in range(13):
            up = i < 5
            a = off + i * 2 * np.pi / 5 + (0.35 if i >= 10 else 0) if up else off + 0.3 + (i - 5) * 2 * np.pi / 8
            R = turn(a + rng.uniform(-0.15, 0.15), rng.uniform(-0.75, -0.40) if up else rng.uniform(-0.12, 0.30), rng.uniform(-0.25, 0.25))
            t = rng.uniform(0.88, 1.18)
            (young if up else old).append(row(top, R, s * rng.uniform(0.86, 1.12), (t * rng.uniform(0.95, 1.12), t, t * 0.9)))
        for i in range(3):
            a = off + i * 2.1
            nuts.append(row(top + np.array([np.sin(a) * 0.26, -0.24, np.cos(a) * 0.26]) * s, turn(a), 0.36 * s, (0.75, 0.55, 0.36)))
    y, o = leaf.frond(sheet, 'frond_up', 3.7, 1.45, 0.9, 1.7), leaf.frond(sheet, 'frond_down', 4.0, 1.5, 0.45, 2.7)
    y.at, o.at = young, old
    parts += [y, o]

    stones, pebbles = {0: [], 1: [], 2: []}, []
    for k, r, a, s, t in ROCKS:
        p = hill.at(r, a)
        yaw = a * D + t * 1.05
        wide, tall = s * rng.uniform(1.0, 1.25), s * rng.uniform(0.85, 1.1)
        stones[k].append(row(p - [0, 0.12 * s, 0], turn(yaw, rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1)), (wide, tall, s), rng.uniform(0.95, 1.12)))
        if s > 0.95:
            hill.solids.append(('rock', p, 0.50 * wide, 0.80 * tall))
        for i in range(2):  # rubble at its foot, on the side away from the cliff
            q = hill.at(r + rng.uniform(0.35, 0.75) * s, a + rng.uniform(-1, 1) * s * 40 / r, -0.05)
            b = rng.uniform(0, 6.28)
            pebbles.append(row(q, turn(b), rng.uniform(0.18, 0.4) * s ** 0.5, rng.uniform(0.9, 1.15)))
    # The brows: long stones over each eye, tipped down toward the middle.
    for s in (1, -1):
        e = form.point(26.6, 0.0, s * 13 * D)
        for dx, dy, dz, w, h, d, roll, k, yaw in ((0.15, -0.12, 0.55, 3.5, 1.75, 2.1, 0.24, 0, 0.0), (2.2, 0.35, -0.15, 2.4, 1.8, 2.0, 0.38, 1, 0.5), (-1.95, -0.42, 0.68, 2.2, 1.2, 1.7, 0.16, 2, -0.15)):
            stones[k].append(row(e + [s * dx, dy - 0.45, dz], turn(s * (0.22 + yaw), 0.10, s * roll), (w, h, d), 1.05))
    for k in range(3):
        b = props.boulder(atlas, k, (0.8, 0.95, 0.72)[k], 8, 12)
        b.at = stones[k]
        parts.append(b)
    pebble = props.boulder(atlas, 4, 0.8, 6, 8)
    pebble.name, pebble.at = 'pebble', pebbles
    parts.append(pebble)
    nut = props.boulder(atlas, 5, 1.0, 5, 6)
    nut.name, nut.at = 'nut', nuts
    parts.append(nut)

    # The old steps: planks that somebody once drove into both cliffs. Half are gone.
    plank = props.box(atlas, 'wood', (1.9, 0.13, 0.46), 0.02, 0.05, 0.5, 0.42, 'plank')
    post = props.box(atlas, 'wood', (1.3, 0.16, 0.16), 0.55, 0.5, 0.35, 0.3, 'post', (-1, 1))
    planks, posts = [], []
    for (r0, y0), (r1, y1), a0, a1, n, gone in (((21.35, 2.9), (20.75, 7.3), 62, 47, 11, (2, 5, 6, 9)), ((13.5, 9.4), (12.95, 13.3), 47, 24, 10, (1, 4, 7)), ((7.5, 14.5), (7.2, 15.4), 20, 12, 3, ())):
        for i in range(n):
            if i in gone:
                continue
            t = (i + 0.5) / n
            a = (a0 + (a1 - a0) * t) * D
            p, out = form.point(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t, a), form.out(a)
            snapped = i % 4 == 3
            droop = rng.uniform(-0.05, 0.10) + (0.35 if snapped else 0)
            yaw = np.arctan2(out[0], out[2])
            R = turn(yaw, droop, rng.uniform(-0.10, 0.10)) @ turn(rng.uniform(-0.12, 0.12))
            for j, off in enumerate((0.28, 0.78) if not snapped else (0.30,)):
                planks.append(row(p + out * off + [0, rng.uniform(-0.02, 0.02) - 0.10 * j * droop, 0], R, (0.72 if snapped else rng.uniform(0.9, 1.05), 1, 1), rng.uniform(0.85, 1.12)))
            for s in (-0.62, 0.62) if not snapped else (0.5,):
                side = np.array([out[2], 0, -out[0]])
                posts.append(row(p + out * 0.30 + side * s + [0, -0.14, 0], turn(yaw - np.pi / 2, 0, rng.uniform(-0.1, 0.1)), 1, 0.85))
    # A ring of leaning posts at the first landing, driftwood on the beach.
    for a, r, s in ((40, 24.6, 1.0), (305, 24.8, 1.0), (107, 25.0, 0.8)):
        p = hill.at(r, a, 0.12)
        for k, (l, w, tl) in enumerate(((1.7, 2.2, 0.05), (0.8, 1.3, 0.30), (0.9, 1.1, -0.5))):
            posts.append(row(p + np.array([np.sin(k * 2.2 + a), 0.03 * k, np.cos(k * 2.2 + a)]) * 0.5 * (k > 0), turn(a * D + 0.6 + k * 1.1, 0, tl * 0.4), (l * s, w * s, w * s), (1.25, 1.2, 1.12)))
        hill.solids.append(('wood', p, 0.7 * s, 0.5))
    plank.at, post.at = planks, posts
    parts += [plank, post]

    # Tufts and fans: along each cliff's foot and lip, round what stands, and thin over the turf, but not on the ways.
    tufts, fans = {0: [], 1: [], 2: []}, []
    ways_low, ways_high = hill.low + [128, 232, 0], hill.high + [118, 242]

    def sow(r, a, s, k=None):
        p = hill.at(r, a, -0.03)
        kk = rng.choice(3, p=(0.42, 0.36, 0.22)) if k is None else k
        t = rng.uniform(0.85, 1.15)
        tufts[kk].append(row(p, turn(rng.uniform(0, 6.28), rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12)), s * rng.uniform(0.75, 1.3), (t * rng.uniform(0.76, 0.98), t, t * 0.95)))
    for i in range(230):
        a = rng.uniform(0, 360)
        zone = i % 5
        if zone == 0 and away(a, hill.low, 5):
            sow(rng.uniform(21.7, 22.6), a, 0.75, i % 2)
        elif zone == 1:
            sow(rng.uniform(19.5, 20.35), a, 0.8)
        elif zone == 2 and away(a, hill.high, 8):
            sow(rng.uniform(13.8, 14.8), a, 0.95)
        elif zone == 3:
            sow(rng.uniform(11.7, 12.6), a, 0.75)
        elif zone == 4 and away(a, hill.high + [128, 232], 12):
            sow(rng.uniform(7.7, 8.6), a, 0.75)
    for i in range(110):
        a, r = rng.uniform(0, 360), rng.choice([rng.uniform(15.2, 19.2), rng.uniform(9.0, 11.6)])
        if away(a, ways_low if r > 14 else ways_high, 9):
            sow(r, a, 0.55, 2 if i % 2 else 0)
    for (k, r, a, s, t) in ROCKS:
        for i in range(2):
            if r < 24:
                sow(r + rng.uniform(0.0, 0.5) * s, a + rng.choice([-1, 1]) * rng.uniform(0.62, 0.9) * s * 62 / r, 0.8)
    for r, a, s in ((22.2, 8, 1.0), (22.1, 75, 1.2), (22.2, 120, 0.9), (22.2, 190, 1.1), (22.1, 252, 1.2), (22.2, 320, 1.0), (14.5, 12, 1.1), (14.4, 96, 1.2), (14.5, 207, 1.0), (14.4, 254, 1.2), (14.5, 340, 1.0),
                    (18.9, 50, 0.9), (18.8, 138, 0.9), (18.7, 306, 1.0), (8.4, 100, 0.8), (8.4, 210, 0.8), (8.3, 324, 0.8), (11.9, 40, 0.8), (11.9, 218, 0.8)):
        p = hill.at(r, a, -0.05)
        o = rng.uniform(0, 6.28)
        for i in range(6):
            fans.append(row(p, turn(o + i * 1.05 + rng.uniform(-0.2, 0.2), rng.uniform(0.35, 0.95), 0), s * rng.uniform(0.85, 1.2), (rng.uniform(0.85, 1.12),) * 3))
    for k in range(3):
        p = leaf.cross(sheet, f'tuft{k}', 1.05, (0.78, 0.78, 0.95)[k])
        p.at = tufts[k]
        parts.append(p)
    f = leaf.card(sheet, 'fan', 1.1, 1.15, -0.10, top=0.97, lift=0.8)
    f.at = fans
    parts.append(f)
    return parts


def plan_r(form, p):
    """A point's outline radius."""
    u, v = p[0] / form.wide, p[2] / form.long
    a, w = np.arctan2(u, v), np.hypot(u, v)
    r = w
    for _ in range(3):
        r = w / form.wander(a, r)
    return r
