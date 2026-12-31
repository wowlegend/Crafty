"""The Vault line: a treasure chest that woke up (coffret), grew legs and teeth (lockjaw), and became a bank (vaultmaw). One family:
a box whose lid is its brow, eyes that look out from under it over a hoard, violet light within, a jewel for a lock, a tongue
that will not stay in, and its own key on a chain for a tail.

The whole box is the joint `head`, over legs that hang from `hips`: the game turns it to look. `lid` is its jaw, modelled ajar:
turned by OPEN it is shut."""
from types import SimpleNamespace as NS

import numpy as np

from _crawler import Leg, crawl, scuttle
from _rune import Floor, Gem, HEART, POINT, ROOT, close, eyes, grow, shift_out, shut, solid, unit
from build import Character
from rig import Pose, Rig, bake, back, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, both, box, cone, bezier, curve, ell, plane, rot, torus, without

WOOD, WOOD2, BRASS, BRASS2 = '#B4602C', '#D98B45', '#B98A3E', '#D9B26A'
STEEL, STEEL2, GOLD = '#86A3DE', '#B4C9F2', '#B98A3E'
PLUM, PLUM2, TONGUE, TONGUE2, IVORY = '#5B2F86', '#7A46AE', '#FF7D9F', '#E8557F', '#FFF4DC'
IRIS, IRIS2, PUPIL, RIM = '#FFE056', '#F28A26', '#26102A', '#3A1B3E'
DUSK = '#3C1A8E'      # the light inside, where it is far
GEMS = ('#23C9FF', '#FF4E7E', '#3BE38A')

MATTER = {WOOD: 'plank', WOOD2: 'plank', BRASS: 'gilt', BRASS2: 'gilt', STEEL: 'gilt', STEEL2: 'gilt', GOLD: 'gilt', PLUM: 'down', PLUM2: 'down', TONGUE: 'flesh', TONGUE2: 'flesh', IVORY: 'smooth',
          IRIS: 'smooth', IRIS2: 'smooth', PUPIL: 'smooth', ROOT: 'smooth', HEART: 'smooth', POINT: 'smooth', '#B53DFF': 'smooth', RIM: 'smooth', '#FFFFFF': 'smooth', '#D8FFF4': 'smooth', **{g: 'smooth' for g in GEMS}, '*': 'gilt'}
FINE = {'box': .8, 'lid': .8}


GRAIN = [9, 9]


def grain(p):
    """Planks run round the box: from side to side, and from front to back on its ends."""
    side = (np.abs(p[:, 0]) > GRAIN[0]) & (np.abs(p[:, 2]) < GRAIN[1])
    return np.where(side[:, None], [.02, .02, 1.0], [1.0, .02, .02])


# w, h, d: half the box's width, its height, half its depth. low: how high its bottom stands. dome: the lid's height. open: how far
# the lid stands ajar in the sculpture. eye: (out, up from the rim, ahead, radius).
SMALL = NS(who='coffret', w=.315, h=.330, d=.235, low=.120, dome=.215, open=36, wall=.042, band=.034, at=.185, eye=(.135, .088, .085, .108), lids=58, wide=28, skin=WOOD, skin2=WOOD2, trim=BRASS, trim2=BRASS2,
           size=.55, vox=.0068, walk=(1.05, .44), run=(3.1, .36), tongue=(.125, .135, .043), fang=0, scale=1.08)
MID = NS(who='lockjaw', w=.430, h=.400, d=.310, low=.400, dome=.270, open=46, wall=.052, band=.044, at=.265, eye=(.175, .135, .080, .130), lids=40, wide=26, skin='#A9502B', skin2='#D07C3C', trim=BRASS, trim2=BRASS2,
         size=.85, vox=.0088, walk=(1.25, .62), run=(3.8, .42), tongue=(.170, .310, .066), fang=1, scale=1.0)
BIG = NS(who='vaultmaw', w=.700, h=.640, d=.500, low=.600, dome=.430, open=46, wall=.085, band=.070, at=.440, eye=(.275, .215, .130, .205), lids=42, wide=24, skin=STEEL, skin2=STEEL2, trim=GOLD, trim2='#D9B26A',
         size=1.35, vox=.0140, walk=(1.4, .95), run=(4.0, .56), tongue=(.330, .400, .100), fang=2, scale=1.0)
MATTER.update({MID.skin: 'plank', MID.skin2: 'plank', '#D9B26A': 'gilt'})


def turned(prim, pivot, R):
    """prim, swung round a pivot."""
    c = V(pivot)
    return Prim(lambda p: prim((p - c) @ R + c), c + R @ (prim.centre - c), prim.radius)


def relief(prim, fn):
    return Prim(lambda p: prim(p) + fn(p), prim.centre, prim.radius + .02)


def slab(axis, at, half):
    return Prim(lambda p: np.abs(p[:, axis] - at) - half, (0, 0, 0), 1e3)


def disc(c, n, r, h, worn=.004):
    """A coin: r wide, h thick (half), facing n, with a rim."""
    c, n = V(c), unit(n)

    def f(p):
        q = p - c
        y = q @ n
        rad = np.linalg.norm(q - y[:, None] * n, axis=1)
        dish = .35 * h * np.clip((.74 * r - rad) / (.08 * r), 0, 1)
        a, b = rad - r + worn, np.abs(y) - h + dish + worn
        return np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - worn
    return Prim(f, c, r + h)


def grooves(at, w, deep):
    """A dent of `deep` along each plank's edge: at(p) counts the planks."""
    def f(p):
        k = at(p)
        d = np.abs(k - np.round(k))
        return deep * np.exp(-(d / w) ** 2)
    return f


def vault(stage):
    L = {1: SMALL, 2: MID, 3: BIG}[stage]
    GRAIN[:] = L.w * .96, L.d * .99
    w, d, rim, sh, k = L.w, L.d, L.low + L.h, [], L.w / .315
    hinge = V(0, rim, -d + L.wall * .3)
    Rl = rot(-L.open)
    up = lambda q: hinge + Rl @ (V(q) - hinge)  # noqa: E731     a place on the shut lid, where the open one has it

    # --- Bones.
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('hips', 'root', (0, L.low + .2 * L.h, 0)).joint('head', 'hips', (0, L.low + .08 * L.h, 0)).joint('lid', 'head', hinge)
    ex_, ey_, ez_, er_ = L.eye
    E = V(0, rim + ey_, ez_)
    r.joint('eyes', 'head', E)
    (ball_, shutters), at_eye = eyes(E, er_, ex_ / er_, 0, 0, 1.0, turn=11, open_=L.lids, iris=IRIS, deep=IRIS2, rim=RIM, pupil=PUPIL, lid=PLUM2, lash=RIM, voxel=.0034 * k ** .7, big=.84, bone='eyes', slit=1.0 if stage == 1 else .80)
    r.joint('lid_L', 'eyes', at_eye, sym=True)
    tx, tl, tw = L.tongue
    T = [V(tx, rim - .01, d * .30), V(tx, rim + .032 * k, d * .92), V(tx * 1.05, rim - tl * .30, d + .055 * k), V(tx * 1.10, rim - tl * .72, d + .062 * k), V(tx * 1.12, rim - tl, d + .085 * k)]
    r.chain('tongue', 'head', T[1:4], (.42, .22, 3))
    B = [V(0, L.low + L.h * .80, -d - .012 * k), V(0, L.low + L.h * .70, -d - .068 * k), V(0, L.low + L.h * .52, -d - .112 * k)]
    r.chain('tail', 'head', B, (.30, .16, 5))
    legs = feet(r, L, stage)

    # --- The box: planks swelling a little, bound in metal; hollow, and lined.
    mid = V(0, L.low + L.h / 2, 0)
    raw = box(mid, V(w, L.h / 2 + .06 * k, d), .070 * k, taper=-.07)
    swell = Prim(lambda p: raw(p) - .016 * k * np.clip(1 - ((p[:, 1] - mid[1]) / (L.h * .5)) ** 2, 0, 1), raw.centre, raw.radius + .03 * k)
    n = 3 if stage < 3 else 2
    top = plane((0, rim, 0), (0, 1, 0))
    planks = grooves(lambda p: (p[:, 1] - L.low) / L.h * n, .035, .010 * k)
    well = box(V(0, rim, 0), V(w - L.wall, L.h * .55, d - L.wall), .045 * k)
    b = Shell('box', L.vox, 1500, soft=.004, edge=.005 * k, ao=.9)
    b.add(relief(swell, planks) if stage < 3 else swell, L.skin, 'head', 0)
    trim = Shell('trim', L.vox * .82, 1700, soft=.004, edge=.004 * k, ao=.8, light=1.5)
    fat = shift_out(swell, .013 * k)
    band = lambda prim, col=L.trim: trim.add(prim, col, 'head', .004 * k)  # noqa: E731
    for x in (L.at, -L.at):
        band(both(fat, slab(0, x, L.band)))
    band(both(fat, slab(1, rim - .034 * k, .034 * k)))
    band(both(fat, slab(1, L.low + .018 * k, .030 * k)))
    for x in (L.at, -L.at):                                             # studs
        for y in np.linspace(L.low + .22 * L.h, rim - .10 * k, 2 if stage == 1 else 3):
            for z in (1, -1):
                q = lay(fat, (x, y, z * (d + .15 * k)), (0, 0, -z))
                trim.add(ell(q, V(.0135, .0135, .0095) * k), L.trim2, 'head', .002)
    for s in (b, trim):
        s.keep(top, .006 * k)
        s.cut(well, .008 * k, PLUM)
    if stage == 3:
        for x, y in ((-1, .24), (1, .24), (-1, .74), (1, .74), (-.33, .20), (.33, .20)):
            for z in (1, -1):
                b.add(ell(lay(swell, (x * w * .84, L.low + y * L.h, z * 1.0), (0, 0, -z)), V(.030, .030, .018)), STEEL2, 'head', .004)
    sh += [b, trim]

    # --- The lid: half a barrel.
    c, ry, rz = V(0, rim, 0), L.dome, d
    hull = barrel(c, w * 1.075, ry, rz * 1.02, .055 * k)
    staves = grooves(lambda p: np.arctan2(p[:, 1] - rim, p[:, 2]) / np.pi * (n + 3), .040, .010 * k)
    inner = barrel(c, w * 1.075 - L.wall * 1.1, ry - L.wall * 1.0, rz * 1.02 - L.wall * 1.0, .030 * k)
    lid = Shell('lid', L.vox, 1900, soft=.004, edge=.005 * k, ao=.9)
    lid.add(turned(relief(hull, staves) if stage < 3 else hull, hinge, Rl), L.skin, 'lid', 0)
    cap = Shell('cap', L.vox * .82, 1900, soft=.004, edge=.004 * k, ao=.8, light=1.5)
    wide = shift_out(hull, .013 * k)
    over = lambda prim, col=L.trim, m=.004: cap.add(turned(prim, hinge, Rl), col, 'lid', m * k)  # noqa: E731
    for x in (L.at, -L.at):
        over(both(wide, slab(0, x, L.band)))
    over(both(wide, slab(1, rim + .030 * k, .030 * k)))
    for x in (w * 1.075, -w * 1.075):
        over(without(both(shift_out(hull, .016 * k), slab(0, x, .036 * k)), Prim(lambda p: np.maximum(np.hypot((p[:, 1] - rim) / (ry * .78), p[:, 2] / (rz * .80)) - 1, (rim + .075 * k - p[:, 1]) / rz) * rz * .8, c, 9)), L.trim2)
    for x in (L.at, -L.at):
        for a in ((40, 90, 140) if stage == 1 else (30, 62, 95, 128, 158)):
            a = np.radians(a)
            q = lay(wide, (x, rim + np.sin(a) * ry * 1.5, np.cos(a) * rz * 1.5), (0, -np.sin(a) * ry, -np.cos(a) * rz))
            over(ell(q, V(.0135, .0125, .0125) * k), L.trim2, .002)
    for s in (lid, cap):
        s.keep(turned(plane((0, rim, 0), (0, -1, 0)), hinge, Rl), .006 * k)
        s.cut(turned(inner, hinge, Rl), .008 * k, PLUM)
    sh += [lid, cap]
    for x in (-.5, .5):                                                 # hinges
        trim.add(cone(hinge + V(x * w - .05 * k, 0, -.018 * k), hinge + V(x * w + .05 * k, 0, -.018 * k), .021 * k), L.trim2, 'head', .003)

    # --- The lock: a plate, and the jewel in it.
    f = V(0, rim - .085 * k, d + .012 * k)
    plate = Shell('plate', L.vox * .7, 480, soft=.004, edge=.004 * k, light=1.5)
    if stage < 3:
        plate.add(ell(f + V(0, .010 * k, 0), V(.078, .078, .030) * k), L.trim2, 'head', 0).add(cone(f, f + V(0, -.078 * k, .001), .050 * k, .020 * k, flat=((0, 0, 1), .55)), L.trim2, 'head', .02 * k)
        plate.cut(ell(f + V(0, .008 * k, .030 * k), V(.050, .050, .020) * k), .006 * k, L.trim)
    stone = Shell('jewel', .0036 * k ** .6, 420, 'face', soft=.004, edge=.002, ao=.2)       # a cut stone: it shines, it does not burn
    gem = Gem('crystals', .0060 * k ** .6, 0, 'glow', soft=.004, edge=.004)
    if stage < 3:
        jewel(stone, f + V(0, .010 * k, .020 * k), .046 * k, .030 * k)
        sh.append(plate)
    if stage == 3:
        wheel(r, sh, stone, L)
    sh.append(stone)
    if stage > 1:
        sh.append(gem)

    # --- The older it is, the more of what it guards has grown through its lid.
    if stage > 1:
        S = ((.60, 62, .30, .058, (.25, 1, .05)), (.80, 74, .20, .044, (.75, 1, .15)), (.44, 58, .19, .040, (-.35, 1, .25)), (.70, 92, .22, .046, (.35, 1, -.55)), (.52, 84, .15, .034, (-.45, 1, -.45)))
        gem.tris = 500 if stage == 2 else 1300
        for i, (x, a, ln, wd, way) in enumerate(S[:3] if stage == 2 else S):
            a, z = np.radians(a), (.62 if stage == 2 else .90)
            q = lay(hull, (x * w, rim + np.sin(a) * ry * 1.5, np.cos(a) * rz * 1.5), (0, -np.sin(a) * ry, -np.cos(a) * rz))
            u = Rl @ unit(way)
            grow(gem, 'lid', up(q) - u * .03 * k, up(q) + u * ln * k * z, wd * k * z, 47 * i, (.05, 1))

    # --- Within: light, and what it has been hoarding.
    glow = Shell('light', L.vox, 560, 'glow', soft=.004, ao=0)
    glow.add(box(V(0, rim - .085 * k, -.02 * k), V(w - L.wall * 1.02, .030 * k, d - L.wall * 1.02), .02 * k), DUSK, 'head', 0)
    glow.add(turned(barrel(V(0, rim, 0), w * .88, (ry - L.wall) * .89, (rz - L.wall) * .89, .02 * k), hinge, Rl), DUSK, 'lid', 0)
    glow.keep(either(plane((0, rim - .02 * k, 0), (0, 1, 0)), turned(both(shell_of(barrel(V(0, rim, 0), w * .88, (ry - L.wall) * .89, (rz - L.wall) * .89, .02 * k), .034 * k), plane((0, rim + .05 * k, 0), (0, -1, 0))), hinge, Rl)), 0)
    glow.paint(ball(V(0, rim + .10 * k, .02), .20 * k), HEART, .16 * k)
    sh.append(glow)
    hoard = Shell('hoard', L.vox * .72, 1100 if stage < 3 else 2400, soft=.004, edge=.003, light=1.4)
    jewels = Shell('gems', L.vox * .60, 200 if stage < 3 else 520, soft=.004, edge=.003, light=1.2)
    rng = np.random.default_rng(5 + stage)
    heap = ell(V(0, rim - .055 * k, .01 * k), V(w - L.wall * 1.4, (.070, .080, .098)[stage - 1] * k, d - L.wall * 1.3))
    hoard.add(heap, GOLD, 'head', 0)
    cr = (.038 if stage == 1 else .034 if stage == 2 else .036) * k
    for i in range(16 if stage < 3 else 34):
        a, q = rng.uniform(0, 2 * np.pi), np.sqrt(rng.uniform(.02, .95))
        x, z = q * np.cos(a) * (w - L.wall * 2.2), q * np.sin(a) * (d - L.wall * 2.2)
        y = lay(heap, (x, rim + .3, z), (0, -1, 0))[1]
        hoard.add(disc((x, y + .006 * k, z), unit((rng.normal(0, .5), 1, rng.normal(0, .5) + .5 * z / d)), cr, .0065 * k, .0025 * k), BRASS2 if i % 3 else GOLD, 'head', 0)
    for i, (x, z) in enumerate(((-.62, .62), (.70, .30), (-.80, -.05)) if stage < 3 else ((-.55, .70), (.62, .55), (-.78, .20), (.80, .02), (.10, .74), (-.25, .76))):
        q = lay(heap, (x * (w - L.wall), rim + .3, z * (d - L.wall)), (0, -1, 0)) + V(0, .014 * k, 0)
        cut_(jewels, q, .026 * k, GEMS[i % 3], 31 * i)
    sh += [hoard, jewels, ball_, shutters]

    # --- Mouth.
    if L.fang:
        sh.append(teeth(L, k, rim, up))
    else:                                                              # two milk teeth
        t = Shell('teeth', .0042, 200, 'face', soft=.004)
        for x in (.045,):
            t.add(ell(up((x, rim - .008, d * .985)), V(.022, .030, .013), Rl), IVORY, 'lid', 0, sym=True)
        sh.append(t)
    tongue = Shell('tongue', L.vox * .8, 760, soft=.03 * k, edge=.006 * k, ao=.6)
    way = bezier(T, 16)
    for i in range(16):
        a, e = way[i], way[i + 1]
        thin = unit(np.cross((1, 0, 0), e - a))
        rib = lambda u: tw * np.interp(u, (0, .25, .62, .85, 1), (.82, .92, 1.06, .98, .62))  # noqa: E731
        tongue.add(cone(a, e, rib(i / 16), rib((i + 1) / 16), flat=(thin, .32)), TONGUE, ('head', 'tongue0', 'tongue1', 'tongue2')[i // 4], .006 * k)
    tongue.paint(curve([T[1] + V(0, tw * .34, 0), T[2] + V(0, 0, tw * .34), T[3] + V(0, 0, tw * .34)], (tw * .10, tw * .16, tw * .08), 8), TONGUE2, .02 * k)
    sh.append(tongue)

    # --- The key, on its chain.
    chain = Shell('chain', L.vox * .62, 900, soft=.004, edge=.004, light=1.5)
    chain.add(torus(B[0] + V(0, 0, -.004 * k), .026 * k, .0085 * k, axis=(1, 0, 0)), L.trim2, 'tail0', 0)
    for i, (a, e, bone) in enumerate(((B[0], B[1], 'tail0'), (B[1], B[2], 'tail1'))):
        for j in range(2):
            q = a + (e - a) * (j + .55) / 2
            chain.add(link(q, e - a, .021 * k, .013 * k, .0072 * k, (i * 2 + j) % 2), STEEL2, bone, 0)
    key(chain, B[2], unit(B[2] - B[1] + V(0, -.05, 0)), k * (1.0 if stage < 3 else .92), L)
    sh.append(chain)
    sh += limbs(r, L, legs, k, stage)
    ex = {'walkMps': round(L.walk[0] * L.scale, 3), 'runMps': round(L.run[0] * L.scale, 3)}
    skip = {'light', 'tongue', 'chain', 'eyes', 'lids', 'hoard', 'gems', 'jewel'}
    return Character('creature-' + L.who, r, sh, lively(r, L, legs, stage, Floor(r, sh, skip)), scale=L.scale, lift=-.6, size=L.size, extras=ex)


def either(a, b):
    return Prim(lambda p: np.minimum(a(p), b(p)), a.centre, 1e3)


def shell_of(prim, wall):
    return Prim(lambda p: np.maximum(prim(p), -prim(p) - wall), prim.centre, prim.radius)


def barrel(c, w, ry, rz, round_):
    """A log along X, w to each side, ry high and rz deep, its ends rounded over."""
    c = V(c)

    def f(p):
        q = p - c
        rad = np.hypot(q[:, 1] / (ry - round_), q[:, 2] / (rz - round_))
        a = (rad - 1) * min(ry, rz) * .9
        b = np.abs(q[:, 0]) - w + round_
        return np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - round_
    return Prim(f, c, np.linalg.norm((w, ry, rz)))


def lay(prim, p, way):
    """Where a line from p along `way` first meets prim."""
    t = np.linspace(0, 2.0, 1601)
    q = V(p) + t[:, None] * unit(way)
    d = prim(q)
    return q[np.argmax(d < 0)] if (d < 0).any() else V(p)


def jewel(gem, c, a, deep, bone='head'):
    """A cut stone in a setting, facing +Z."""
    q = np.radians(np.arange(8) * 45 + 22.5)
    side = np.stack([np.cos(q), np.sin(q), 0 * q], 1)
    slope = np.stack([np.cos(q) * .55, np.sin(q) * .55, 0 * q + .84], 1)
    N = np.vstack([side, slope, [[0, 0, 1], [0, 0, -1]]])
    s = np.r_[np.full(8, a), np.full(8, a * .55 * .62 + deep * .84), deep, deep]
    gem.add(solid(c, N, s, a * 1.3, .0012), HEART, bone, 0)
    face = lambda n, ph: Prim(lambda p: -.004 * np.cos(n * np.arctan2(p[:, 1] - c[1], p[:, 0] - c[0]) + ph), c, 9)  # noqa: E731
    table = Prim(lambda p: np.hypot(p[:, 0] - c[0], p[:, 1] - c[1]) - a * .50, c, 9)
    gem.paint(both(face(4, 0), ball(c, a * 1.6)), ROOT, .001)                                  # every other facet dark, as a cut stone's are
    gem.paint(both(table, ball(c, a * 1.6)), '#B53DFF', .002)
    gem.paint(both(both(table, ball(c, a * 1.6)), plane(V(c) + V(-a * .1, a * .1, 0), (1, -1, 0))), POINT, .002)


def cut_(sh, c, a, colour, turn):
    """A loose gem lying in the gold."""
    R = rot(20, turn, 15)
    q = np.radians(np.arange(6) * 60)
    N = np.vstack([np.stack([np.cos(q), .55 + 0 * q, np.sin(q)], 1), np.stack([np.cos(q), -.9 + 0 * q, np.sin(q)], 1), [[0, 1, 0]]])
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    sh.add(solid(c, N @ R.T, np.r_[np.full(6, a * .92), np.full(6, a * .85), a * .62], a * 1.7, .0012), colour, 'head', 0)


def link(c, way, long_, wide, wire, turn):
    """One oval link of a chain that hangs along `way`."""
    z = unit(way)
    x = unit(np.cross(z, (0, .3, 1)) if turn else (1, 0, 0) - z * z[0])
    M = np.stack([x, np.cross(z, x), z], 1)
    c = V(c)

    def f(p):
        q = (p - c) @ M
        v = np.maximum(np.abs(q[:, 2]) - (long_ - wide), 0)
        return np.hypot(np.hypot(q[:, 0], v) - wide, q[:, 1]) - wire
    return Prim(f, c, long_ + wide + wire)


def key(sh, a, way, k, L):
    """Its own: a trefoil bow, a long shank and two wards, hanging from a along way."""
    x = V(1, 0, 0)
    m = lambda u, v: V(a) + (V(way) * u + x * v) * k  # noqa: E731
    n = np.cross(x, way)
    for u, v in ((.040, 0), (.072, .034), (.072, -.034)):
        sh.add(torus(m(u, v), .021 * k, .0095 * k, axis=n), L.trim, 'tail2', .004 * k)
    sh.add(cone(m(.080, 0), m(.215, 0), .0125 * k, .0110 * k), L.trim, 'tail2', .006 * k)
    sh.add(torus(m(.108, 0), .0125 * k, .0070 * k, axis=way), L.trim2, 'tail2', .003 * k)
    for u, ln in ((.176, .046), (.206, .058)):
        sh.add(box((m(u, 0) + m(u, ln)) / 2, V(ln / 2 * k, .0095 * k, .0085 * k), .003 * k, np.stack([x, way, n], 1)), L.trim, 'tail2', .003 * k)


def teeth(L, k, rim, up):
    """Two rows that mesh: round the front of the box, and round the lid's."""
    t = Shell('teeth', L.vox * .62, 1100, 'face', soft=.004, edge=.003, ao=.5)
    n = 7 if L.fang == 1 else 9
    x0, z0 = L.w - L.wall * .55, L.d - L.wall * .55

    def path(u):
        """Along the rim: 0 the middle of the front, 1 half way back along the side."""
        run, across = abs(u) * (x0 + z0 * .75), np.sign(u)
        return V(across * min(run, x0 - .03 * k), 0, z0 - max(0, run - x0))
    for i in range(n):
        for row in (0, 1):
            u = ((i + (.5 if row else 0)) / (n - 1) * 2 - 1) * .96
            if abs(u) > 1:
                continue
            q = path(u)
            big = (1.35 if i in (1, n - 2) else .92 + .18 * np.cos(i * 2.4 + row)) * (.060 if L.fang == 1 else .046) * k
            wide = big * .42
            tip = q * V(.97, 1, .985)
            if row:
                a, e = up(q + V(0, rim + .006 * k, 0)), up(tip + V(0, rim - big * .92, 0))
            else:
                a, e = q + V(0, rim - .006 * k, 0), tip + V(0, rim + big, 0)
            gold = L.fang == 2 and row == 0 and i == 1
            t.add(cone(a, e, wide, wide * .22), L.trim if gold else IVORY, 'lid' if row else 'head', .002)
    return t


# --- Legs.
FEET1 = (('fl', 1, 1), ('fr', -1, 1), ('bl', 1, -1), ('br', -1, -1))


def feet(r, L, stage):
    if stage == 1:
        for n, x, z in FEET1:
            r.joint('foot_' + n, 'root', (x * L.w * .80, .060, z * L.d * .78))
        return None
    if stage == 2:
        make = lambda n, z, az, ph: Leg(n, (.300, L.low + .075, z), az, (.225, .455), (.215, .130), .215, ph, .004)  # noqa: E731
        front, hind = make('_fL', .165, 38, 0), make('_bL', -.165, -38, .5)
        legs = [front, front.mirrored('_fR', .5), hind, hind.mirrored('_bR', 0)]
    else:
        spec = (('_fL', .300, 50, 0), ('_mL', 0, 2, .5), ('_bL', -.300, -46, 0))
        legs = []
        for n, z, az, ph in spec:
            a = Leg(n, (.560, L.low + .130, z), az, (.360, .930), (.500, .330), .500, ph, .006)
            legs += [a, a.mirrored(n[:-1] + 'R', (ph + .5) % 1)]
    for a in legs:
        a.joints(r, 'hips')
    return legs


def paw(s, claws, c, w, bone, L, way):
    """A cast foot like a lion's: three round toes and their nails."""
    way = unit(V(way) * [1, 0, 1])
    side = np.cross((0, 1, 0), way)
    s.add(ell(c + V(0, w * .72, 0), w * V(.95, .74, .95)), L.trim, bone, 0)
    for a, f in ((-.62, .52), (0, .82), (.62, .52)):
        q = c + side * w * a + way * w * f + V(0, w * .46, 0)
        s.add(ell(q, w * V(.37, .45, .37)), L.trim, bone, w * .10)
        n = .5 if L.who == 'coffret' else 1.0                           # a cub's nails are stubs
        claws.add(cone(q + way * w * .26 + V(0, w * .02, 0), q + way * w * (.26 + .34 * n) + V(0, w * (.02 - .36 * n), 0), w * .14, w * .13 * (1 - n) + w * .03), IVORY, bone, 0)


def limbs(r, L, legs, k, stage):
    s = Shell('paws', L.vox * .80, 1500 if stage == 1 else 1500 if stage == 2 else 2400, soft=.006 * k, edge=.004 * k, light=1.4)
    claws = Shell('claws', L.vox * .60, 300 if stage < 3 else 500, 'face', soft=.004)
    if stage == 1:
        for n, x, z in FEET1:
            a = r.at('foot_' + n)
            paw(s, claws, a * [1, 0, 1], .078, 'foot_' + n, L, (x * .30, 0, 1))
            s.add(cone(a + V(0, .02, 0), a + V(0, .090, 0), .058, .052), L.trim2, 'foot_' + n, .012)
        return [s.keep(plane((0, .001, 0), (0, -1, 0)), .004), claws]
    leg = Shell('legs', L.vox, 2200 if stage == 2 else 3800, soft=.008 * k, edge=.005 * k, ao=.8)
    for a in legs:
        f, t, q = a.bones
        c = a.tip * [1, 0, 1]
        if stage == 2:                                                 # bandy, turned like a table's
            leg.add(cone(a.hip, a.knee, .088, .074), L.skin, f, 0)
            leg.add(cone(a.knee, a.ankle + V(0, .03, 0), .070, .046), L.skin, t, .02)
            s.add(torus(a.knee * .55 + a.ankle * .45, .056, .016, axis=a.knee - a.ankle), L.trim2, t, .004)
            s.add(cone(a.ankle + V(0, .045, 0), a.ankle - V(0, .06, 0), .054, .050), L.trim, q, .01)
            paw(s, claws, c, .080, q, L, a.out + V(0, 0, .9))
        else:                                                          # plated, jointed, a claw of gold to each
            n = np.cross(a.out, (0, 1, 0))
            leg.add(cone(a.hip, a.knee, .128, .118, flat=(n, .86)), L.skin, f, 0)
            leg.add(cone(a.knee, a.ankle, .120, .082, flat=(n, .90)), L.skin2, t, .01)
            s.add(ball(a.knee, .142), L.trim, f, 0)
            s.add(torus(a.knee * .30 + a.ankle * .70, .098, .026, axis=a.knee - a.ankle), L.trim2, t, .006)
            leg.add(cone(a.ankle, c + V(0, .10, 0), .088, .100), L.skin, q, .01)
            s.add(ball(a.ankle, .100), L.trim, t, 0)
            paw(s, claws, c, .125, q, L, a.out + V(0, 0, .35))
    s.keep(plane((0, .001, 0), (0, -1, 0)), .004)
    return [leg, s, claws]


def wheel(r, sh, gem, L):
    """The bank's own door, round, in the front of it: a ring of bolts, a dial that turns, a jewel at its heart."""
    c = V(0, L.low + L.h * .45, L.d + .030)
    r.joint('dial', 'head', c)
    s = Shell('door', .0095, 1500, soft=.004, edge=.006, light=1.5)
    s.add(both(ball(c - V(0, 0, .62), .70), slab(2, c[2] + .02, .075)), STEEL2, 'head', 0)
    s.keep(Prim(lambda p: np.hypot(p[:, 0] - c[0], p[:, 1] - c[1]) - .285, c, 9), .02)
    s.add(torus(c + V(0, 0, .010), .280, .032, axis=(0, 0, 1)), L.trim, 'head', .006)
    for i in range(12):
        a = np.radians(30 * i + 15)
        s.add(ell(c + V(np.cos(a) * .280, np.sin(a) * .280, .038), V(.016, .016, .012)), L.trim2, 'head', .003)
    d = Shell('dial', .0088, 1300, soft=.004, edge=.006, light=1.5)
    f = c + V(0, 0, .105)
    d.add(torus(f, .155, .0205, axis=(0, 0, 1)), L.trim, 'dial', 0)
    for i in range(5):
        a = np.radians(72 * i + 90)
        q = V(np.cos(a), np.sin(a), 0)
        d.add(cone(f + V(0, 0, -.010), f + q * .202, .0185, .0145), L.trim, 'dial', .008)
        d.add(ball(f + q * .218, .0290), L.trim2, 'dial', .006)
    d.add(cone(c, f, .072, .068), L.trim2, 'dial', .008)
    sh += [s, d]
    jewel(gem, f + V(0, 0, .030), .056, .038, 'dial')


# --- Moves.
def lively(r, L, legs, stage, floor):
    h, d, big = L.low + L.h, L.d, stage == 3
    OPEN = L.open

    def stand(x=0, y=0, z=0, rx=0, ry=0, rz=0, lid=0.0, look=(0, 0), lids=0.0, feet=None, lick=0.0, dial=0.0, box_=(0, 0, 0), brow=0.0):
        """lid: how far from ajar, in degrees: OPEN shuts it, less than 0 opens it wider. look: the eyes, (left, down)."""
        p = Pose(r)
        p.move('hips', x, y, z).rot('hips', rx, ry, rz).rot('head', *box_)
        p.rot('lid', x=lid)
        # A lid that shuts pushes the eyes down into the gold.
        low = np.clip((lid - OPEN * .45) / (OPEN * .55), 0, 1)
        p.move('eyes', y=-L.eye[3] * .75 * low, z=-L.eye[3] * .3 * low).rot('eyes', x=look[1], y=look[0])
        close(p, (L.lids + 46) * max(lids, .55 * low), 11)
        for i in range(3):
            p.rot(f'tongue{i}', x=lick * (.6 + .3 * i))
        if big:
            p.rot('dial', z=dial)
        feet = feet or {}
        if legs is None:
            for n, *_ in FEET1:
                q = feet.get(n, (0, 0, 0, 0))
                p.move('foot_' + n, *q[:3]).rot('foot_' + n, x=q[3] if len(q) > 3 else 0)
        else:
            crawl(legs, p, feet)
        return p

    def shiver(t, n, amp):
        return amp * np.sin(2 * np.pi * n * t)

    def idle(t):
        """It breathes; then a noise, and it is only a chest; then one look out, and it is itself again."""
        hide = keys(t, (.50, 0), (.525, 1, ease_in), (.66, 1), (.70, .72, ease), (.80, .72), (.86, 0, back))
        look = keys(t, (.06, 0), (.12, 1, ease), (.26, 1), (.31, -1, ease), (.44, -1), (.49, 0, ease), (.70, 0), (.725, -1, ease), (.75, -1), (.775, 1, ease), (.80, 1), (.86, 0, ease))
        br = wave(t, 4)
        y = (.008 * br * (1 - hide) - .055 * hide * (1 if stage == 1 else 1.6)) * h
        return stand(y=y, rz=1.2 * wave(t, 2) * (1 - hide), lid=(OPEN - 1) * hide - 3 * br * (1 - hide), look=(20 * look, 0), box_=(0, 6 * look * (1 - hide), 3 * look * (1 - hide)),
                     lids=shut(t, .10, .29, .93, wide=.018), lick=5 * wave(t, 4, .2) - 14 * hide, dial=90 * keys(t, (.52, 0), (.62, 1, ease), (.84, 1), (.95, 4, ease)))

    if stage == 1:
        def waddle(mps, secs, high, rock, clap):
            """Two feet at a time, corner to corner; the box swings over them and the lid claps."""
            duty = .52
            travel = mps * secs * duty

            def fn(t):
                F = {}
                for n, x, z in FEET1:
                    q, y = scuttle(t + (0 if x * z > 0 else .5), travel, high, duty)
                    F[n] = (0, y, q, 26 * y / max(high, 1e-6))
                up = abs(wave(t, 1, .06))
                return stand(x=.018 * wave(t, 1, .1), y=.040 * up * (1 + clap / 14) - .008, rx=3 + 3 * wave(t, 2), rz=rock * wave(t, 1, .1), ry=6 * wave(t, 1, .02), lid=clap * wave(t, 2, .1) + 4, lick=16 * wave(t, 2, .35), feet=F)
            return fn

        def bound(t):
            """At a run it hops, all four feet together."""
            mps, secs = L.run
            duty = .34
            travel = mps * secs * duty
            F, air = {}, np.sin(np.pi * np.clip((t - .30) / .70, 0, 1))
            for n, x, z in FEET1:
                q, y = scuttle(t + (.02 if z > 0 else -.02), travel, .11, duty)
                F[n] = (0, y, q, 40 * wave(t, 1, .5) * (y > 0))
            sq = np.sin(np.pi * np.clip(t / .30, 0, 1))
            return stand(y=.120 * air - .030 * sq, rx=12 * wave(t, 1, .40), rz=2 * wave(t, 1), lid=8 + 20 * wave(t, 1, .55), lick=26 * wave(t, 1, .2), feet=F)
        walk, run = waddle(*L.walk, .060, 8, 7), bound
        runs = L.run[1]
    else:
        def trot(mps, secs, duty, high, bob, roll, clap, lean, spin):
            travel = mps * secs * duty

            def fn(t):
                F = {}
                for a in legs:
                    z, y = scuttle(t + a.phase, travel, high, duty)
                    F[a.name] = V(0, y, z)
                return stand(y=bob * wave(t, 2, .10), rx=lean + 1.5 * wave(t, 2, .2), rz=roll * wave(t, 1, .05), ry=.7 * roll * wave(t, 1, .3), lid=clap * wave(t, 2, .25), lick=9 * wave(t, 2, .4), feet=F, dial=spin * t, box_=(0, 0, .4 * roll * wave(t, 1, .2)))
            return fn
        walk = trot(*L.walk, .60, .10 * h, .016 * h, 4.5 if not big else 3, 4, 2, 72)
        run = trot(*L.run, .40, .20 * h, .045 * h, 5 if not big else 3.5, 12, 8, 144)
        runs = L.run[1]
    gape = -26 if not big else -20

    def lift(n, v):
        return {(a.name if legs else a): v(a) for a in (legs or [f[0] for f in FEET1])} if n else None

    def windup(t):
        """Down and back, the lid thrown wide, and it holds its breath."""
        k = ease_out(t)
        tr = shiver(t, 14, 1.0) * ease((t - .5) / .5)
        return stand(y=-.10 * h * k * (.4 if stage == 1 else 1), z=-.10 * h * k, rx=-15 * k + .6 * tr, rz=tr, lid=gape * k, look=(0, 6 * k), lick=-12 * k, lids=.20 * k, dial=-40 * k)

    def strike(t):
        """One leap and one bite: shut on it a tenth of a second in."""
        out = keys(t, (0, 0), (.17, 1, ease_out), (.42, .95), (1, 0, ease))
        air = np.sin(np.pi * np.clip(t / .30, 0, 1))
        bite = keys(t, (0, gape), (.10, gape - 8), (.17, OPEN - 2, ease_in), (.46, OPEN - 2), (.62, OPEN * .2, back), (1, 0, ease))
        chew = 5 * wave(t, 7) * keys(t, (.20, 0), (.24, 1), (.42, 1), (.46, 0))
        reach = (.42 if stage == 1 else .34 if stage == 2 else .24) * h
        F = {}
        if legs is None:
            for n, x, z in FEET1:
                F[n] = (0, .10 * air + .035 * np.sin(np.pi * np.clip((t - .5) / .4, 0, 1)), reach * out, 30 * air)
        else:
            for a in legs:
                ahead = a.hip[2] > .05
                F[a.name] = V(0, (.22 if ahead else .05) * h * air + .05 * h * np.sin(np.pi * np.clip((t - .5 - .08 * (a.out[0] > 0)) / .35, 0, 1)), reach * (1.0 if ahead else .55) * out)
        return stand(y=keys(t, (0, -.10 * h * (.4 if stage == 1 else 1)), (.10, .16 * h), (.20, .02 * h, ease_in), (.30, -.05 * h), (1, 0, ease)), z=keys(t, (0, -.10 * h), (.17, reach, ease_out), (.42, reach * .95), (1, 0, ease)), rx=keys(t, (0, -15), (.10, -6), (.18, 17, ease_in), (.42, 9), (1, 0, ease)),
                     rz=1.6 * chew, lid=bite + min(0, chew), lids=keys(t, (0, .2), (.14, 1), (.46, 1), (.56, 0)), lick=keys(t, (0, -12), (.17, -60), (.46, -60), (.60, 20), (1, 0)), feet=F, dial=keys(t, (0, -40), (.17, 180, ease_out), (1, 360 if big else 0, ease)))

    def hit(t):
        e = keys(t, (0, 0), (.18, 1, ease_out), (.50, -.25, ease), (.75, .1, ease), (1, 0, ease))
        return stand(y=.02 * h * max(e, 0), z=-.12 * h * e, rx=-13 * e, rz=7 * e, lid=keys(t, (0, 0), (.14, OPEN * .8, ease_in), (.40, -14, back), (.65, 8, ease), (1, 0, ease)), lids=keys(t, (0, 0), (.1, 1), (.55, 1), (.75, 0)), lick=34 * e, dial=-60 * e)

    def death(t):
        k = keys(t, (.12, 0), (.55, 1, ease_in), (1, 1))
        lids = keys(t, (.40, 0), (.62, 1), (1, 1))
        if stage == 3:                                                 # its legs go, and the vault comes down
            fall = keys(t, (.10, 0), (.50, 1, ease_in), (.60, .955), (.70, 1, ease), (1, 1))
            F = {a.name: V(a.out[0] * .30, 0, a.out[2] * .24) * ease(t / .5) for a in legs}
            drop = -(L.low - .035)
            return stand(y=drop * fall + .05 * h * np.sin(np.pi * np.clip(t / .16, 0, 1)), rx=5 * fall, rz=-7 * fall + 3 * np.sin(np.pi * np.clip((t - .5) / .2, 0, 1)), lid=keys(t, (0, 0), (.14, -16, ease_out), (.56, OPEN * .62, ease_in), (.68, OPEN * .50), (.80, OPEN * .62, ease), (1, OPEN * .62)),
                         lids=lids, lick=6 * k, dial=-120 * ease_out(t), feet=F)
        p = stand(y=.06 * h * np.sin(np.pi * np.clip(t / .22, 0, 1)), lid=keys(t, (0, 0), (.20, -14), (.60, 14, ease_in), (.72, 4, ease), (.86, 10, ease), (1, 10)), lids=lids, lick=10 * k)
        if legs:                                                       # on its side, its legs drawn up
            for a in legs:
                a.fold(p, 26 * k, 30 * k, 16 * k)
        p.move('root', x=-.55 * h * k).rot('root', z=-(90 + 5 * np.sin(np.pi * np.clip((t - .55) / .22, 0, 1))) * k)
        return floor(p, ease(min(1, t / .2)))

    def joy(t):
        """It jumps, clapping its lid, and turns a little each way."""
        u, way = (t * 2) % 1.0, 1 if t < .5 else -1
        air = np.sin(np.pi * np.clip((u - .20) / .62, 0, 1))
        dip = np.sin(np.pi * np.clip(u / .22, 0, 1)) + np.sin(np.pi * np.clip((u - .82) / .18, 0, 1))
        jump = (.30 if stage == 1 else .16 if stage == 2 else .085) * h
        F = {}
        for i, a in enumerate(legs or FEET1):
            y = jump * air * (.75 if stage < 3 else .5)
            F[a.name if legs else a[0]] = V(0, y, 0) if legs else (0, y, 0, 24 * air)
        return stand(y=jump * air - .055 * h * dip, ry=16 * way * air, rz=-9 * way * air, rx=-5 * air + 4 * dip, lid=-18 * air + 20 * dip, lids=1.0, lick=40 * air - 8, feet=F, dial=144 * t)

    LAIN = .055 * h if stage == 1 else L.low - (.05 if stage == 2 else .035)

    def sleep(t):
        """Shut, and down on the ground with its legs in: nobody would know it for anything but a chest. It breathes, though, and the lid lifts a little."""
        b = .5 + .5 * wave(t, 1)
        F = {a.name: V(a.out[0] * .16, 0, a.out[2] * .12) for a in legs} if legs else None
        return stand(y=-LAIN, lid=OPEN - 1 - 2.6 * b ** 3, lids=1.0, lick=16 + 3 * b, feet=F, box_=(-.35 * b, 0, 0))

    def graze(t):
        """Its face to the ground, it turns over what lies there with its tongue, and shuts on what it likes: coins, they say."""
        bite = np.sin(np.pi * np.clip((t * 3 % 1 - .55) / .30, 0, 1))
        side = keys(t, (0, 0), (.12, 1, ease), (.40, 1), (.52, -1, ease), (.84, -1), (1, 0, ease))
        return stand(y=(.03 if stage == 1 else -.10) * h, z=.04 * h, rx=11 + 2 * bite, ry=7 * side, lid=-9 + 26 * bite, look=(9 * side, 13), lids=.15, lick=22 + 16 * wave(t, 6) * (1 - bite), dial=0)
    return [bake(r, 'idle', 5.0, idle, True), bake(r, 'walk', L.walk[1], walk, True), bake(r, 'run', runs, run, True), bake(r, 'windup', .5, windup), bake(r, 'strike', .6, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.0, death), bake(r, 'joy', 1.2, joy, True),
            bake(r, 'sleep', 4.6, sleep, True), bake(r, 'graze', 4.8, graze, True)]
