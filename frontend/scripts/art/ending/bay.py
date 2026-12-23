"""Draw the ending's picture (src/ui/ending/EndingPicture.tsx), the whole world mended: the morning after, the giant asleep in
its bay with gold in every healed crack and a coral tree in leaf where its crystals were, green land behind it with small mended
places of its own, a ship at anchor, and the treasure open on the near sand.

    CRAFTY_LIBRARY=<surface library> CRAFTY_LOOKS=<the picked look's source, unpacked> \
        python3 frontend/scripts/art/ending/bay.py wide frontend/public/ending/bay-wide.webp      (or: tall ... bay-tall.webp)

Python 3.13 with bpy 5.3 (Blender as a module), numba, scipy, pillow; no GPU, 10 GB. Ten minutes on four cores. SAMPLES=6 SCALE=0.5
is a draft in a minute and a half; REGION=x0,y0,x1,y1 (0 to 1, from the top left) draws a part at full size; KEEP=1 leaves the
light it drew beside the file, for finish.py to grade again in seconds. The look (its plants, stone, gold, air,
mountains, clouds and finish) is imported from CRAFTY_LOOKS, so this picture and the game's own target are one hand. sleeper.py
is the giant.

What the screen puts over it shapes it: the title stands in the sky, so only the coral tree's top and one peak come near the
upper quarter; the choices stand on the sand, so the chest ends four fifths down and the ground under it is calm. Blender's
space: metres, z up, the sea at 0, the camera over the origin looking along +y. Seeded."""
import math, os, resource, sys, time
LOOKS, LIB, HERE = os.environ['CRAFTY_LOOKS'], os.environ['CRAFTY_LIBRARY'], os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE] + [os.path.join(LOOKS, d) for d in ('', 'sculpt', 'trees', 'props', 'giant')]
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from scipy.interpolate import PchipInterpolator
from lib import N, attr, bump, daylight, link, lk, math_, mesh, mix, nodes, noise, principled, ramp, reset, srgb, unit
import copy, scan
scan.TX = os.path.join(LIB, 'textures') + '/'
from looks import LOOKS as ALL
import mend, plants as pl, props, sdf

CORAL = dict(deep='#b92c2c', mid='#ef5b42', light='#ffb488')  # the look's coral, warmer: it is seen against the sky

TALL, OUT = {'wide': False, 'tall': True}[sys.argv[1]], os.path.abspath(sys.argv[2])
SCALE, SAMPLES = float(os.environ.get('SCALE', '1')), int(os.environ.get('SAMPLES', '22'))
W, H = (round(v * SCALE) for v in ((1080, 1512) if TALL else (1920, 1080)))
L, T0, ss = copy.deepcopy(ALL['X']), time.time(), pl.ss
E = L['env']
E.update(sun=(37, -82), energy=9.5, suncol=(1, .92, .78), sky=.25, clear=90, fog=3400, fogtop=300, seam=2.1, bandmix=.28)
rng = np.random.default_rng(12)
reset()
sc = bpy.context.scene
SEAM, EYE = E['seam'], 8.7
G, YAW = np.array([5.5, 85.]) if not TALL else np.array([5.8, 92.]), math.radians(-13)


bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1)
BALL = bpy.context.object
BALL.location, BALL.scale = (0, -50, -50), (.001,) * 3
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=.105, depth=.024)
COIN = bpy.context.object
COIN.location = (0, -50, -50)


def P2(x, y):
    return np.column_stack([np.ravel(x), np.ravel(y), np.zeros(np.size(x))])


def grid(X, Y, Z, name, mat, attrs=None):
    n, m = X.shape
    i = np.arange(n * m).reshape(n, m)
    return mesh(name, np.column_stack([X.ravel(), Y.ravel(), Z.ravel()]), np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4), attrs, mat)


def lighter(ob, keep):
    """The same with a share of its faces: what stands far off needs no more, and the whole scene has to fit in 8 GB."""
    if ob.name not in sc.collection.objects:
        link(ob)
    ob.modifiers.new('far', 'DECIMATE').ratio = keep
    ob.data = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.location = (0, -90, -60)  # the first of its kind waits behind the camera
    return ob


def without(ob, gone):
    """A mesh less the faces `gone` says (a mask over its faces)."""
    b = bmesh.new()
    b.from_mesh(ob.data)
    b.faces.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.faces[i] for i in np.flatnonzero(gone)], context='FACES')
    b.to_mesh(ob.data)
    b.free()
    return ob


def middles(ob):
    v = np.empty(len(ob.data.polygons) * 3, np.float32)
    ob.data.polygons.foreach_get('center', v)
    return v.reshape(-1, 3)


# ---------------------------------------------------------------- the land: a near dune, and the coast that holds the bay
_coast = PchipInterpolator([-900, -420, -210, -150, -112, -70, -10, 60, 110, 150, 200, 300, 520, 900], [40, 60, 88, 118, 160, 190, 200, 208, 226, 270, 350, 520, 900, 1500])
_lip = PchipInterpolator([-40, -14, -9, -5, 0, 5, 10, 15, 40], [19, 17, 15.4, 13.4, 12.6, 13.0, 15.2, 18, 22])
HILLS = [(-88, 262, 30, 34), (100, 300, 34, 40), (-190, 215, 44, 48), (20, 380, 40, 70), (190, 450, 60, 80)]


def hgt(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    f = lambda s, k: sdf.noise(P2(x, y), s, k).reshape(np.shape(x))
    d = y - _coast(np.clip(x, -900, 900)) + 9 * f(38., 21) + 3 * f(11., 22)
    far = np.where(d < 0, .10 * d, .05 * np.minimum(d, 14)) + ss(9, 70, d) * (9 + 7 * f(70., 1) + 2.2 * f(24., 2)) + ss(60, 420, d) * (34 + 30 * f(160., 3))
    for hx, hy, up, wide in HILLS:
        far = far + up * np.exp(-((x - hx) ** 2 + (y - hy) ** 2) / wide ** 2) * ss(4, 40, d)
    e = _lip(np.clip(x, -40, 40)) + .9 * f(2.6, 5) + .35 * f(.8, 6) - y
    top = 6.1 + .30 * f(4.5, 7) + .07 * f(.9, 8) + .55 * ss(5, 11, np.abs(x)) - .10 * np.clip(y - 9, 0, 9) * ss(7, 0, np.abs(x + 1))
    near = np.where(e > 0, top, top + 1.05 * e - .06 * e * e * (e > -6))
    return np.where(y < 60, np.maximum(near * (y < 45) - 6 * (y >= 45), np.maximum(far, -8)), np.maximum(far, -8))


h1 = lambda x, y: float(hgt(np.array([x]), np.array([y]))[0])
CX, CY, CT = (-6.75, 11.3, .36) if not TALL else (-2.8, 10.2, .36)


def sandy(X, Y):
    """1 on open sand, 0 in grass: a clearing round the chest that runs down to the water."""
    r = np.hypot((X - CX - 2.6) / (6.4 if not TALL else 4.6), (Y - 9.0) / 5.6)
    n = .55 * sdf.noise(P2(X, Y), 2.2, 31).reshape(X.shape) + .3 * sdf.noise(P2(X, Y), .7, 32).reshape(X.shape)
    return 1 - ss(.72, 1.05, r + .30 * n)


g = pl.pal(L['grass'])
m, nt, o = nodes('dune')
c = mix(nt, srgb('#c9ad7c'), srgb('#e6cf9f'), ramp(nt, noise(nt, .9, 7, .62), (.32, 0), (.68, 1)))
c = mix(nt, mix(nt, g['deep'] * .42, srgb(L['earth']) * .5, ramp(nt, noise(nt, 1.3, 6, .7), (.5, 0), (.7, .7))), c, attr(nt, 'sand', 'Fac'))
principled(nt, o, c, .93, bump(nt, noise(nt, 1.7, 6, .6), .16, .8))
scan.over(m, 'sand-soft', 1.7, .8, .03, tint=.2)
gx, gy = np.linspace(-26, 26, 420), np.concatenate([np.linspace(1.5, 20, 300), np.linspace(20.2, 34, 60)])
X, Y = np.meshgrid(gx, gy)
grid(X, Y, hgt(X, Y), 'dune', m, {'sand': sandy(X, Y).ravel()})
m, nt, o = nodes('coast')
c = mix(nt, g['deep'] * .62, g['mid'] * .9, ramp(nt, noise(nt, .035, 8, .72), (.38, 0), (.62, 1)))
c = mix(nt, c, g['light'], ramp(nt, noise(nt, .16, 9, .75), (.52, 0), (.74, .7)))
c = mix(nt, c, mix(nt, srgb('#d9c79c'), srgb('#f0e2c0'), noise(nt, .3, 5, .6)), attr(nt, 'shore', 'Fac'))
principled(nt, o, c, .95, bump(nt, noise(nt, .6, 8, .7), .5, .6))
X, Y = np.meshgrid(np.concatenate([np.linspace(-900, -262, 60), np.linspace(-260, 260, 330), np.linspace(264, 1000, 60)]), np.concatenate([np.linspace(60, 420, 300), np.linspace(424, 1500, 90)]))
Z = hgt(X, Y)
grid(X, Y, Z, 'coast', m, {'shore': (1 - ss(.55, 1.5, Z + .5 * sdf.noise(P2(X, Y), 9., 41).reshape(X.shape))).ravel()})


# mountains: the look's two eroded ranges, the peak a third of the way across, clear of the title
def rockmat(name, snow, green, scale):
    m, nt, o = nodes(name)
    sp = N(nt, 'ShaderNodeSeparateXYZ')
    lk(nt, N(nt, 'ShaderNodeNewGeometry').outputs['Normal'], sp.inputs[0])
    n = noise(nt, scale, 10, .65)
    wob = lambda k: math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', n, .5), k)
    up, al = math_(nt, 'ADD', sp.outputs[2], wob(.5)), math_(nt, 'ADD', attr(nt, 'alt', 'Fac'), wob(.35))
    r = mix(nt, srgb(E['rock'][0]), srgb(E['rock'][1]), ramp(nt, n, (.35, 0), (.68, 1)))
    turf = srgb(green) if snow is not None else mix(nt, g['deep'] * .7, srgb(green) * .9, ramp(nt, noise(nt, scale * .9, 9, .75), (.40, 0), (.62, 1)))
    r = mix(nt, r, turf, math_(nt, 'MULTIPLY', ramp(nt, up, (.50, 0), (.70, 1)), ramp(nt, al, (.36, 1), (.62, 0))))
    if snow is not None:
        r = mix(nt, r, (.86, .90, .96), math_(nt, 'MULTIPLY', ramp(nt, up, (.50, 0), (.66, 1)), ramp(nt, al, (snow, 0), (snow + .14, 1))))
    principled(nt, o, r, .9, bump(nt, n, 6., .5))
    return m


def range_(name, y0, depth, width, height, x0, flip, mat, power, env):
    h = np.load(os.path.join(LOOKS, 'env', f'range_{name}.npz'))['H'][::2, ::2]
    h = h[:, ::-1] if flip else h
    u, v = np.meshgrid(np.linspace(0, 1, h.shape[1]), np.linspace(0, 1, h.shape[0]))
    z = np.clip(h, 0, 1) ** power * height * (.12 + .88 * ss(0, .42, v) * env(u)) - height * .06
    grid((u - .5) * width + x0, y0 + v * depth, z, 'range_' + name, mat, {'alt': (z / height).ravel()})


PEAK = .40
range_('far', 2400, 3600, 7600, 1470, -620 if not TALL else -110, True, rockmat('rockfar', .40, E['fell'], .006), 1.25, lambda u: .42 + .62 * np.exp(-((u - PEAK) / .085) ** 2) + .42 * np.exp(-((u - .72) / .10) ** 2))
range_('near', 760, 1500, 3800, 330, -100, True, rockmat('rocknear', None, E['fell'], .02), 1.1, lambda u: .30 + 1.5 * np.abs(u - .52) ** .9)
print('land', round(time.time() - T0, 1), flush=True)

# ---------------------------------------------------------------- the giant
import sleeper
PLACE = Matrix.Translation((*G, 0)) @ Matrix.Rotation(YAW, 4, 'Z')
top = sleeper.build(PLACE, SEAM)
root = top['root']
print('giant', round(time.time() - T0, 1), flush=True)


def put(ob, p, s=1., rz=None, tilt=.04):
    c = link(bpy.data.objects.new(ob.name, ob.data))
    c.location, c.scale = p, (s,) * 3 if np.isscalar(s) else s
    c.rotation_euler = (rng.normal() * tilt, rng.normal() * tilt, rng.uniform(0, 6.28) if rz is None else rz)
    return c


short, mead, tall = ([pl.grass_tuft(L, k, kind) for k in range(n)] for kind, n in (('short', 4), ('meadow', 4), ('tall', 3)))
bushes, ferns = [pl.bush(L, s) for s in (1, 2, 3)], [pl.fern(L, s) for s in (1, 2)]
daisy, bell = [pl.flower(L, s, 'daisy') for s in (1, 2, 3)], [pl.flower(L, s, 'bell') for s in (1, 2, 3)]
gold_daisy, pink = [pl.flower(L, s, 'daisy', '#ffcf2e') for s in (1, 2)], [pl.flower(L, s, 'bell', '#d64f9a') for s in (1, 2)]
for ob in [*short, *mead, *tall, *bushes, *ferns, *daisy, *bell, *gold_daisy, *pink]:
    ob.location = (0, -60, -40)  # the first of each kind waits behind the camera
# what grows on its back: turf on the terraces, thick at the lips; bushes and ferns at the cliffs' feet
tri, n, own = top['tri'], top['n'], top['own']
area = np.linalg.norm(n, axis=1)
flat, rad = n[:, 2] / np.maximum(area, 1e-9), np.hypot(own[:, 0] / 1.1, own[:, 2] / .96)
front = (tri.mean(1)[:, 1] < G[1] + 9)


def sow(k, where, seed):
    r = np.random.default_rng(seed)
    w = area * where
    q = r.choice(len(w), k, p=w / w.sum())
    u = r.random((k, 2))
    u[u.sum(1) > 1] = 1 - u[u.sum(1) > 1]
    return tri[q, 0] + u[:, :1] * (tri[q, 1] - tri[q, 0]) + u[:, 1:] * (tri[q, 2] - tri[q, 0])


turf = (flat > .72) & (rad < 20.9) & front
for p in sow(5200, turf, 1):
    put((short + mead)[rng.integers(8)], p - [0, 0, .05], rng.uniform(1.7, 3.4), rng.normal() * .55)
for p in sow(420, turf & (rad > 6), 2):
    put((daisy + pink + bell)[rng.integers(8)], p, rng.uniform(1.8, 2.9))
foot = ((np.abs(rad - 21.6) < .9) | (np.abs(rad - 13.9) < .8) | (np.abs(rad - 7.9) < .5) | (np.abs(rad - 19.9) < .6) | (np.abs(rad - 12.2) < .5)) & (flat > .5) & front
for p in sow(120, foot, 3):
    put(bushes[rng.integers(3)], p - [0, 0, .25], rng.uniform(1.0, 2.3))
for p in sow(90, foot, 4):
    put(ferns[rng.integers(2)], p - [0, 0, .1], rng.uniform(1.6, 2.9))
beach = (flat > .7) & (rad > 22) & (rad < 26.4) & front
for p in sow(150, beach, 5):
    put((tall + mead)[rng.integers(7)], p - [0, 0, .05], rng.uniform(1.3, 2.2), rng.normal() * .5)

# its palms, where the game has them
trunk, nt, o = nodes('palm trunk')
principled(nt, o, mix(nt, srgb('#7d6248'), srgb('#b8987a'), noise(nt, 6, 6, .7)), .85, bump(nt, noise(nt, 9, 6, .7), .05))
frond = pl.leaf_mat(L, 'frond', .36, .45)


def palm(at, h, lean, turn, s=1.):
    t = np.linspace(0, 1, 26)
    pts = np.stack([np.cos(turn) * lean * h * t ** 1.8, np.sin(turn) * lean * h * t ** 1.8, h * t], 1) + at
    v, f, _, _ = pl.tube(pts, (.34 - .15 * t + .02 * np.sin(t * 90)) * s, 12)
    mesh('palm', v, f, None, trunk)
    Q, C = [], []
    for i in range(19):
        a, el, l_, k = i * 2.04 + turn, rng.uniform(.05, .95) if i > 5 else rng.uniform(.8, 1.3), rng.uniform(3.6, 4.7) * s, 80
        t = np.linspace(.04, 1, k)
        out, side = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        sp = pts[-1] + out * (np.cos(el) * t * (1 - .12 * t))[:, None] * l_ + np.array([0, 0, 1]) * (np.sin(el) * t - 1.15 * t ** 2.1)[:, None] * l_ * .8
        for sg in (1, -1):
            d = unit(side * sg * .9 + out * .55 + [0, 0, -.42] + rng.normal(size=(k, 3)) * .07)
            e = sp + d * ((np.sin(np.clip(t * 3., 0, 3.1)) * .5 + .5) * .95 * s * (1.05 - .55 * t))[:, None]
            w = out * .075 * s
            Q.append(np.stack([sp - w, sp + w, e + w * .25, e - w * .25], 1))
            C.append(np.repeat(pl.tri(pl.pal(L['leaf']), np.clip(.40 + .25 * el * rng.uniform(.6, 1.3, k), 0, 1)), 4, 0))
    mesh('fronds', np.concatenate(Q).reshape(-1, 3), pl.tile([(0, 1, 2, 3)], sum(map(len, Q)), 4), {'Color': np.concatenate(C)}, frond)


for i, p in enumerate(top['palms']):
    if p[1] < G[1] + 14:
        lean = math.atan2(p[1] - G[1], p[0] - G[0])
        palm(p - [0, 0, .2], rng.uniform(6.4, 8.4), rng.uniform(.18, .34), lean + rng.normal() * .4, rng.uniform(.95, 1.15))

# the coral tree in leaf on its crown: the look's own, its leaves finer for its size
C = dict(np.load(os.path.join(LOOKS, 'giant', 'cache_0.0120_1.00.npz')))


def coral(at, s, turn, seed, rep=9, leaf=(.0125, .024)):
    r = np.random.default_rng(seed)
    foot = np.array([C['tv'][C['tv'][:, 1] < 2.86].mean(0)])
    c_, s_ = math.cos(turn), math.sin(turn)
    R = np.array([[c_, -s_, 0], [s_, c_, 0], [0, 0, 1.]])
    to = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1) @ R.T * s + at
    m = bpy.data.materials.get('coral bark')
    if not m:
        m, nt, o = nodes('coral bark')
        principled(nt, o, mix(nt, srgb('#4c3328'), srgb('#8a6a55'), noise(nt, 5., 7, .7, stretch=(1, 1, .25))), .85, bump(nt, noise(nt, 6, 7, .7, stretch=(1, 1, .2)), .10))
        scan.over(m, 'bark-grey', 2.2, .7, .06, tint=.2)
        def seam_(nt):
            d, _ = mend.vor_edge(nt, .55, N(nt, 'ShaderNodeTexCoord').outputs['Object'], .6)
            return math_(nt, 'MULTIPLY', ramp(nt, d, (.02, 1), (.045, 0)), ramp(nt, noise(nt, .5, 3, .5), (.50, 0), (.56, 1)))
        mend.gold_on(m, seam_, SEAM)
    mesh('coral trunk', to(C['tv'] - foot), C['tq'], None, m)
    mesh('coral branches', to(C['bv'] - foot), C['bq'], None, m)
    lp, ld = np.repeat(C['lp'] - foot, rep, 0), np.repeat(C['ld'], rep, 0)
    lp, ld = lp + r.normal(0, .026, lp.shape), unit(ld + r.normal(0, .6, ld.shape))
    up = unit(r.normal(0, .55, lp.shape) + [0, 1, .15])
    t = .52 + .26 * (lp[:, 1] - lp[:, 1].mean()) / .22 + .16 * sdf.noise(lp, .12, 2) + r.normal(0, .12, len(lp))
    P, Dn, U = to(lp), np.stack([ld[:, 0], -ld[:, 2], ld[:, 1]], 1) @ R.T, np.stack([up[:, 0], -up[:, 2], up[:, 1]], 1) @ R.T
    shape = np.array([(0, 0), (.30, .35), (.34, .75), (.0, 1.), (-.34, .75), (-.30, .35)])
    mesh('coral leaves', pl.cards(P, Dn, pl.perp(Dn, U), r.uniform(*leaf, len(P)) * s, shape, 1., .5, 1.2), pl.tile(pl.LEAF4F, len(P), 6), {'Color': np.repeat(pl.tri(pl.pal(CORAL), np.clip(t, 0, 1)) * r.uniform(.85, 1.15, (len(P), 1)), 6, 0)}, pl.leaf_mat(L, 'coral', .4, .4))
    return to


CROWN = (root @ [-.5, 16.2, 1.5, 1])[:3]
coral(CROWN - [0, 0, .5], 9.4, math.radians(200), 3, 12, (.015, .028))
for a, size in ((150, 3.6), (270, 4.2), (30, 3.3)):  # and a sapling where each lesser crystal stood
    q = (root @ [math.sin(math.radians(a)) * 5.6 + (2.5 if a == 30 else 0), 15.6, math.cos(math.radians(a)) * 5.2, 1])[:3]
    coral(q, size, math.radians(a), a, 5, (.03, .05))

# ---------------------------------------------------------------- the far shore: woods, cliffs, a tower, and the small mended places
MEND, TW = [(-88, 262), (100, 300), (-176, 205)], (-113, 238) if not TALL else (46, 226)
sl, ol = [pl.spruce(L, s, 15, lod=1) for s in (3, 4)], [pl.oak(dict(L, lobed=0), s, 9, lod=1) for s in (3, 4)]
for ob in sl + ol:
    ob.location = (0, -80, -40)
r = np.random.default_rng(5)
y = 95 + 560 * r.random(9000) ** 1.5
x = (r.random(9000) - .5) * 1.95 * (y + 20)
z, f = hgt(x, y), sdf.noise(P2(x, y), 52., 9) + .5 * sdf.noise(P2(x, y), 17., 10)
ok = (z > 2.6) & (f > -.22) & np.all([np.hypot(x - a, y - b) > 15 for a, b in [*MEND, TW]], 0)
for x, y, z in np.column_stack([x, y, z])[ok][:2300]:
    put(sl[r.integers(2)] if r.random() < .5 else ol[r.integers(2)], (x, y, z - .3), r.uniform(.6, 1.25), None, .015)
x, y = (r.random(1500) - .5) * 520, 170 + 230 * r.random(1500)
z = hgt(x, y)
for x, y, z in np.column_stack([x, y, z])[(z > 2.2) & (sdf.noise(P2(x, y), 21., 11) > -.1)][:520]:
    put(bushes[r.integers(3)], (x, y, z - .3), r.uniform(2., 4.6))

cl = lighter(props.cliff(L, 1, 46, 20), .25)
for x, y, s, q in ((-128, 172, 1.05, 34), (128, 262, 1.3, -30)):
    put(cl, (x, y, h1(x, y) - 7), s, math.radians(q), 0)
put(lighter(props.watchtower(L), .15), (*TW, h1(*TW) - .2), 1.35, math.radians(20), 0)


stone, nt, o = nodes('old stone')
c = mix(nt, srgb('#b9ab94'), srgb('#efe2c6'), ramp(nt, noise(nt, .7, 7, .65), (.35, 0), (.68, 1)))
principled(nt, o, c, .85, bump(nt, noise(nt, 1.6, 8, .7), .10))
glow, nt, o = nodes('mended gold')
principled(nt, o, (1, .66, .20), .3, Metallic=.6)
p = [q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED'][0]
p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = (1., .52, .12, 1), SEAM * .8


CUBE = np.array([[x, y, z] for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)])
SIDES = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]


def block(at, size, rz=0., tilt=0., mat=stone, bev=.12):
    b = mesh('block', CUBE * size, SIDES, None, mat)
    q = b.modifiers.new('worn', 'BEVEL')
    q.width, q.segments = bev * min(size), 2
    b.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'Y')
    return b


def arch(x, y, s, rz):
    """A gate that fell and stands again, its joints filled with gold."""
    z, R = h1(x, y) - .6 * s, Matrix.Rotation(rz, 3, 'Z')
    at = lambda u, h: Vector((x, y, z)) + R @ Vector((u * s, 0, h * s))
    for sg in (-1, 1):
        block(at(sg * 4.2, 3.6), (1.9 * s, 1.9 * s, 7.4 * s), rz, 0, glow)
        for i in range(4):
            block(at(sg * (4.2 + rng.normal() * .06), .95 + i * 1.86), (2.15 * s, 2.3 * s, 1.44 * s), rz + rng.normal() * .03, rng.normal() * .015)
    for i in range(9):
        a = math.pi * (i + .5) / 9
        block(at(math.cos(a) * 4.2, 7.6 + math.sin(a) * 4.2), (2.15 * s, 2.3 * s, 1.06 * s), rz, -a, stone)
    for i in range(10):
        a = math.pi * i / 9
        block(at(math.cos(a) * 4.2, 7.6 + math.sin(a) * 4.2), (1.85 * s, 1.95 * s, .5 * s), rz, -a, glow)


def spire(x, y, s):
    """A round tower with its broken half set back on."""
    z = h1(x, y) - s
    v, f, _, _ = pl.tube(np.array([[x, y, z + 15 * s * t] for t in np.linspace(0, 1, 6)]), np.linspace(2.55, 2.05, 6) * s, 24)
    mesh('spire core', v, f, None, glow)
    for i in range(9):
        rr, k = (2.75 - .055 * i) * s, 9
        for j in range(k):
            a = (j + (i % 2) * .5) * 2 * math.pi / k
            if i == 8 and j % 3 == 0:
                continue
            block((x + math.cos(a) * rr * .86, y + math.sin(a) * rr * .86, z + (i + .5) * 1.72 * s), (.8 * s, 1.60 * s * rr / (2.75 * s), 1.34 * s), a, 0)


def ring(x, y, s):
    for i in range(7):
        a = i * 2 * math.pi / 7 + .3
        px, py, h = x + math.cos(a) * 7 * s, y + math.sin(a) * 7 * s, rng.uniform(4.6, 6.4) * s
        z = h1(px, py)
        for lo, hi in ((-.6, .42), (.47, 1.)):
            block((px, py, z + h * (lo + hi) / 2), (1.7 * s, 1.1 * s, h * (hi - lo)), a + math.pi / 2, rng.normal() * .03)
        block((px, py, z + h * .44), (1.5 * s, .95 * s, h * .3), a + math.pi / 2, 0, glow)


arch(-88, 262, 1.25, .28)
spire(100, 300, 1.35)
ring(-176, 205, 1.1)
for (x, y), s, dx in zip(MEND, (13, 13, 11), (-13, -10, 3)):
    coral(np.array([x + dx, y + 2, h1(x + dx, y + 2) - .4]), s, rng.uniform(0, 6), 7 + int(s), 4, (.03, .05))
print('shore', round(time.time() - T0, 1), len(bpy.data.objects), flush=True)

# ---------------------------------------------------------------- the sea: shallow turquoise over sand, deep blue out, foam where it meets things
m, nt, o = nodes('sea')
mp = N(nt, 'ShaderNodeMapping')
mp.inputs['Scale'].default_value = (.5, 1.2, 1)
lk(nt, N(nt, 'ShaderNodeNewGeometry').outputs['Position'], mp.inputs[0])
calm = ramp(nt, noise(nt, .035, 4, .55, vec=mp.outputs[0]), (.36, .25), (.66, 1))
nrm = bump(nt, math_(nt, 'MULTIPLY', noise(nt, 1.0, 5, .55, .4, vec=mp.outputs[0]), calm), .15, .5, bump(nt, noise(nt, .17, 3, .5, .3, vec=mp.outputs[0]), .5, .5))
p = principled(nt, o, attr(nt, 'Color'), .07, nrm)
p.inputs['IOR'].default_value = 1.33
xs, ys = np.concatenate([np.linspace(-3000, -165, 40), np.linspace(-160, 160, 250), np.linspace(165, 3000, 40)]), np.concatenate([np.linspace(12, 260, 270), np.linspace(264, 5000, 80)])
X, Y = np.meshgrid(xs, ys)
own_ = np.hypot((X - G[0]) / 1.1, Y - G[1])
deep = np.minimum(-hgt(X, Y) * 1.15, np.clip((own_ - 23) * .34, 1.4, 9)) + .8 * sdf.noise(P2(X, Y), 13., 51).reshape(X.shape)
q = np.clip(deep / 6.5, 0, 1)[..., None]
col = srgb('#7fdccb') * (1 - q) ** 2.2 + srgb('#1fa0a8') * 2 * q * (1 - q) + srgb('#10718f') * q ** 2
grid(X, Y, np.zeros_like(X), 'sea', m, {'Color': col.reshape(-1, 3)})
foam, nt, o = nodes('foam')
lace = ramp(nt, noise(nt, .85, 9, .72), (.44, 0), (.56, 1))
p = N(nt, 'ShaderNodeBsdfPrincipled')
p.inputs['Base Color'].default_value, p.inputs['Roughness'].default_value = (.95, .97, .97, 1), .6
mx = N(nt, 'ShaderNodeMixShader')
lk(nt, math_(nt, 'MULTIPLY', attr(nt, 'edge', 'Fac'), lace), mx.inputs[0]); lk(nt, N(nt, 'ShaderNodeBsdfTransparent').outputs[0], mx.inputs[1]); lk(nt, p.outputs[0], mx.inputs[2]); lk(nt, mx.outputs[0], o.inputs[0])


def surf(z, x0, x1, y0, y1, n, k):
    """Foam where the ground passes through the water's level."""
    X, Y = np.meshgrid(np.linspace(x0, x1, n), np.linspace(y0, y1, k))
    d = -hgt(X, Y)
    w = np.clip(1 - np.abs(d - .10) / .30, 0, 1) + .55 * np.clip(1 - np.abs(d - 1.0) / .16, 0, 1)
    ob = grid(X, Y, np.full(X.shape, z), 'foam', foam, {'edge': w.ravel()})
    without(ob, (w[:-1, :-1] + w[1:, 1:] + w[1:, :-1] + w[:-1, 1:]).ravel() <= 0)


surf(.03, -240, 200, 80, 330, 700, 420)


def wash(centre, rx, ry, rz, wide=1.6):
    """Foam round a thing that stands in the water."""
    a, u = np.meshgrid(np.linspace(0, 2 * np.pi, 220), np.linspace(-1, 1, 9))
    r = 1 + u * wide / max(rx, ry) + .05 * np.sin(a * 5 + rx) + .03 * np.sin(a * 11)
    x, y = np.cos(a) * rx * r, np.sin(a) * ry * r
    c_, s_ = math.cos(rz), math.sin(rz)
    grid(centre[0] + x * c_ - y * s_, centre[1] + x * s_ + y * c_, np.full(a.shape, .04), 'foam', foam, {'edge': (np.clip(1 - np.abs(u + .1), 0, 1) ** .7).ravel()})


for q in top['wet']:
    wash((q[0], q[1]), q[2], q[3], q[4], 1.3)
print('sea', round(time.time() - T0, 1), flush=True)
# ---------------------------------------------------------------- a small ship at anchor
wood, nt, o = nodes('ship wood')
gr = noise(nt, 2.2, 8, .6, stretch=(1, 12, 12))
principled(nt, o, mix(nt, srgb('#5d3b22'), srgb('#a8713f'), ramp(nt, gr, (.3, 0), (.7, 1))), .6, bump(nt, gr, .03))
pale, nt, o = nodes('ship trim')
principled(nt, o, srgb('#e9d9b4'), .6)
cloth, nt, o = nodes('sail')
c = mix(nt, srgb('#e8d9b8'), srgb('#fffaf0'), noise(nt, .8, 5, .6))
p = principled(nt, o, c, .85, bump(nt, noise(nt, 2.4, 4, .6), .06))
t, mx = N(nt, 'ShaderNodeBsdfTranslucent'), N(nt, 'ShaderNodeMixShader')
lk(nt, c, t.inputs[0]); mx.inputs[0].default_value = .45; lk(nt, p.outputs[0], mx.inputs[1]); lk(nt, t.outputs[0], mx.inputs[2]); lk(nt, mx.outputs[0], o.inputs[0])
red, nt, o = nodes('pennant')
principled(nt, o, srgb('#d8452f'), .8)


def rod(a, b, r0, mat, r1=None):
    t = np.linspace(0, 1, 4)[:, None]
    v, f, _, _ = pl.tube(np.array(a) * (1 - t) + np.array(b) * t, np.linspace(r0, r0 if r1 is None else r1, 4), 12)
    mesh('rod', v, f, None, mat)


def ship(at, turn, s=1.):
    M = np.array(Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(.03, 4, 'X') @ Matrix.Scale(s, 4))
    to = lambda v: np.asarray(v, float).reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    one = lambda *v: to(v)[0]
    u, v = np.meshgrid(np.linspace(-1, 1, 60), np.linspace(-1, 1, 19), indexing='ij')
    beam = 1.9 * (1 - np.abs(np.where(u > 0, u, u * .86)) ** 2.6) ** .7 + .02
    sheer = 1.5 + .75 * np.maximum(u, 0) ** 2.2 + 1.05 * np.maximum(-u, 0) ** 2.5
    lap = .035 * np.abs(np.sin(np.abs(v) * 14))
    hull = np.stack([u * 5.6 + .5 * np.maximum(u, 0) ** 3 * (1 - np.abs(v) ** 2 * 0), v * beam * (1 - lap), sheer - (sheer + .7) * (1 - np.abs(v) ** 2.4)], -1)
    grid(*np.moveaxis(to(hull).reshape(60, 19, 3), -1, 0), 'hull', wood).modifiers.new('s', 'SOLIDIFY').thickness = .16 * s
    for sg in (0, 18):
        for a, b in zip(hull[:-1, sg], hull[1:, sg]):
            rod(one(*a), one(*b), .11 * s, pale)
    deck = np.stack([u * 5.2, v * beam * .93, .75 + 0 * u], -1)
    grid(*np.moveaxis(to(deck).reshape(60, 19, 3), -1, 0), 'deck', wood)
    block(tuple(one(-3.9, 0, 1.9)), (2.6 * s, 2.5 * s, 1.5 * s), turn, 0, wood, .05)
    mast = one(.5, 0, 12.4)
    rod(one(.5, 0, .3), mast, .17 * s, wood, .08 * s); rod(one(5.6, 0, 2.2), one(8.4, 0, 3.4), .10 * s, wood, .05 * s)
    rod(one(.45, -3.6, 10.6), one(.45, 3.6, 10.6), .09 * s, wood); rod(one(.45, -4.1, 3.6), one(.45, 4.1, 3.6), .09 * s, wood)
    for end in ((8.4, 0, 3.4), (-5.5, 1.2, 2.5), (-5.5, -1.2, 2.5), (.2, 1.9, 1.5), (.2, -1.9, 1.5)):
        rod(one(*end), mast, .025 * s, wood)
    a, b = np.meshgrid(np.linspace(0, 1, 30), np.linspace(0, 1, 30))
    half = 3.4 + .6 * b
    sail = np.stack([.62 + 1.15 * np.sin(np.pi * b) ** .8 * np.sin(np.pi * a) ** .7, (a * 2 - 1) * half, 10.5 - 6.7 * b + .25 * np.sin(np.pi * a) * b], -1)
    grid(*np.moveaxis(to(sail).reshape(30, 30, 3), -1, 0), 'sail', cloth)
    tri_ = lambda p0, p1, p2, bow: np.stack([(1 - b) * ((1 - a) * p0[i] + a * p1[i]) + b * p2[i] + (bow * np.sin(np.pi * a) * np.sin(np.pi * np.sqrt(b)) * (1 - b) if i == 1 else 0) for i in range(3)], -1)
    grid(*np.moveaxis(to(tri_((1.3, 0, 3.0), (8.0, 0, 3.4), (.9, 0, 11.4), 1.1)).reshape(30, 30, 3), -1, 0), 'jib', cloth)
    a, b = np.meshgrid(np.linspace(0, 1, 24), np.linspace(0, 1, 6))
    flag = np.stack([.5 - 2.6 * a, .22 * np.sin(a * 7) * a, 12.3 - .8 * b * (1 - .45 * a) - .25 * a], -1)
    grid(*np.moveaxis(to(flag).reshape(6, 24, 3), -1, 0), 'pennant', red)
    wash(at, 5.7 * s, 1.9 * s, turn, .7)


ship(*(((54., 81., -.1), math.radians(222), 1.2) if not TALL else ((33., 118., -.1), math.radians(150), 1.2)))

# ---------------------------------------------------------------- the near dune: the treasure, grass in the wind, flowers
CZ = h1(CX, CY)
planks, nt, o = nodes('chest wood')
principled(nt, o, mix(nt, srgb('#6b3f20'), srgb('#a0673a'), ramp(nt, noise(nt, 1.6, 7, .6, stretch=(1, 9, 9)), (.32, 0), (.68, 1))), .55, bump(nt, noise(nt, 2., 6, .6, stretch=(1, 12, 12)), .01))
scan.over(planks, 'planks-ship', 1.1, .75, .02, tint=.2)
brass, nt, o = nodes('brass')
principled(nt, o, mix(nt, srgb('#8f6a2c'), srgb('#d9ab55'), noise(nt, 5, 6, .7)), .34, bump(nt, noise(nt, 14, 5, .7), .004), Metallic=1.)
gold, nt, o = nodes('coin')
principled(nt, o, (.92, .60, .19), .27, bump(nt, noise(nt, 40, 3, .6), .003), Metallic=1.)
Mc = Matrix.Translation((CX, CY, CZ - .06)) @ Matrix.Rotation(CT, 4, 'Z')
cw = lambda *v: Mc @ Vector(v)


def box(c, s, mat, m=None, bev=.03):
    b = block((0, 0, 0), s, 0, 0, mat, 0)
    q = b.modifiers[0]
    q.width = bev
    b.matrix_world = Mc @ (m if m is not None else Matrix()) @ Matrix.Translation(c)


LX, BY, HZ = 2.3, 1.4, .95
for c, s in (((0, -BY / 2, HZ / 2), (LX, .11, HZ)), ((0, BY / 2, HZ / 2), (LX, .11, HZ)), ((-LX / 2, 0, HZ / 2), (.11, BY, HZ)), ((LX / 2, 0, HZ / 2), (.11, BY, HZ)), ((0, 0, .06), (LX, BY, .1))):
    box(c, s, planks)
for x in (-LX / 2 + .1, 0, LX / 2 - .1):
    box((x, -BY / 2 - .03, HZ / 2), (.15, .10, HZ + .05), brass, None, .02)
for z, d in ((.06, .1), (HZ, .12)):
    box((0, -BY / 2 - .03, z), (LX + .08, d, .11), brass, None, .02)
box((0, -BY / 2 - .10, HZ - .16), (.30, .07, .36), brass, None, .03)
lid = Matrix.Translation((0, BY / 2, HZ)) @ Matrix.Rotation(math.radians(-70), 4, 'X') @ Matrix.Translation((0, -BY / 2, 0))
arc = np.linspace(0, np.pi, 24)


def vault(x0, x1, k, mat, thick, ends=False):
    v = np.array([[x, -math.cos(q) * BY / 2 * k, math.sin(q) * BY * .42 * k] for x in (x0, x1) for q in arc])
    v = np.array([Mc @ lid @ Vector(p) for p in v])
    f = [(i, i + 1, i + 25, i + 24) for i in range(23)]
    me = bpy.data.meshes.new('lid')
    me.from_pydata(v.tolist(), [], f + ([tuple(range(23, -1, -1)), tuple(range(24, 48))] if ends else []))
    me.polygons.foreach_set('use_smooth', [True] * 23 + [False] * (2 if ends else 0))
    me.materials.append(mat)
    b = link(bpy.data.objects.new('lid', me))
    b.modifiers.new('s', 'SOLIDIFY').thickness = thick


vault(-LX / 2, LX / 2, 1., planks, .09, True)
for x in (-LX / 2 + .1, 0, LX / 2 - .1):
    vault(x - .08, x + .08, 1.06, brass, .05)
coin = COIN
q = coin.modifiers.new('b', 'BEVEL')
q.width, q.segments = .008, 2
coin.data.materials.append(gold)


def drop(p, loose):
    c = link(coin.copy())
    c.location, c.rotation_euler = p, (rng.normal() * loose, rng.normal() * loose, rng.random() * 6)


for _ in range(1500):
    x, y = rng.uniform(-LX / 2 + .12, LX / 2 - .12), rng.uniform(-BY / 2 + .12, BY / 2 - .12)
    drop(cw(x, y, HZ * .93 + .46 * math.exp(-((x / .8) ** 2 + (y / .55) ** 2)) + rng.normal() * .03), .45)
for _ in range(210):
    a, d = -math.pi / 2 + rng.normal() * .7 + CT, 1.0 + abs(rng.normal()) * .7
    x, y = CX + math.cos(a) * d * 1.3, CY + math.sin(a) * d
    drop((x, y, h1(x, y) + .02 + .16 * math.exp(-(d - .9) * 2.4) * rng.random()), .35)
for x, y, z, c, s in ((.42, -.2, 1.40, (.95, .03, .07), .13), (-.5, -.05, 1.36, (.03, .45, .95), .12), (.0, -.38, 1.26, (.05, .75, .25), .11), (-1.05, -1.2, .14, (.95, .03, .07), .13)):
    m, nt, o = nodes('gem')
    p = principled(nt, o, c, .04)
    p.inputs['Transmission Weight'].default_value, p.inputs['IOR'].default_value = .6, 1.7
    c = link(BALL.copy())
    c.data = BALL.data.copy()
    c.location, c.scale = cw(x, y, z), (s,) * 3
    c.data.materials.append(m)


def lay(obs, k, smin, smax, seed, y0=3.6, y1=17., bare=.35, patch=None, wide=1.0):
    """Tufts over the dune where it is not sand, up to the lip."""
    r, n = np.random.default_rng(seed), k * 14
    y = y0 + (y1 - y0) * r.random(n)
    x = (r.random(n) * 2 - 1) * (1.0 * (y + 1.5) * (.92 if not TALL else .55)) * wide
    ok = (y < _lip(x) + .2) & (sandy(x[None], y[None])[0] <= bare * r.random(n) * 2)
    if patch:
        ok &= sdf.noise(P2(x, y), patch[0], seed) > patch[1] + r.normal(size=n) * .1
    x, y = x[ok][:k], y[ok][:k]
    for p in np.column_stack([x, y, hgt(x, y) - .02]):
        c = link(bpy.data.objects.new('g', obs[r.integers(len(obs))].data))
        s = r.uniform(smin, smax)
        c.location, c.scale, c.rotation_euler = p, (s, s, s * r.uniform(.85, 1.15)), (0, 0, r.normal() * .55)


lay(short, 1500, .8, 1.5, 1)
lay(mead, 620, .7, 1.3, 2, patch=(2.6, -.35))
lay(tall, 120, .6, 1.05, 3, 5.5, patch=(2.8, -.05))
seeds = [pl.seedhead(L, s) for s in (1, 2, 3)]
for ob in seeds:
    ob.location = (0, -60, -40)
lay(seeds, 80, .75, 1.2, 9, 5., patch=(2.2, -.05))
lay(daisy, 200, .9, 1.5, 6, 4.5, patch=(1.8, -.05)); lay(bell, 190, 1., 1.6, 7, 4.5, patch=(1.7, .0))
lay(gold_daisy, 90, .9, 1.5, 10, 4.5, patch=(1.6, .1)); lay(pink, 90, 1., 1.6, 11, 4.5, patch=(1.6, .1))
lay(ferns, 9, .8, 1.2, 12, 6., 14.)
rocks = [lighter(props.rock(L, s, 1.5), .4) for s in (1, 2)]
for x, y, s, k in ((6.4, 11.2, .8, 0), (7.5, 10.2, .45, 1), (-8.6, 12.4, .7, 1), (2.4, 11.9, .28, 0)) if not TALL else ((3.6, 10.8, .55, 0), (-4.4, 12.0, .5, 1)):
    put(rocks[k], (x, y, h1(x, y) - .03), s)
pebble = [props.pebbles(L, s) for s in (1, 2)]
for ob in pebble:
    ob.location = (0, -60, -40)
for x, y in ((-1.2, 8.2), (.6, 9.8), (2.4, 9.0), (-2.4, 11.2), (1.6, 11.4), (3.4, 10.6)):
    put(pebble[rng.integers(2)], (x, y, h1(x, y) - .03), rng.uniform(.8, 1.1), None, 0)
if not TALL:  # a bough of the green wood hangs in at the left; of what the picture does not see, enough stays to give shade
    oak = put(pl.oak(L, 2, 9.5), (-12.6, 11.5, h1(-12.6, 11.5) - .2), 1.12, 2.2, 0)
    q = middles(oak) @ np.array(Matrix.Rotation(2.2, 3, 'Z')).T * 1.12 + oak.location
    seen = (q[:, 1] > 1) & (np.abs(q[:, 0]) < .92 * q[:, 1]) & (np.abs(q[:, 2] - EYE) < .66 * q[:, 1])
    without(oak, ~seen & (np.random.default_rng(3).random(len(q)) > .3))


# coral leaves on the wind from the tree toward the watcher, a few come down on the sand; motes over the gold
def flight(k, a, b, spread, size, seed, still=None):
    r = np.random.default_rng(seed)
    t = r.random(k)
    P = np.array(a) * (1 - t[:, None]) + np.array(b) * t[:, None] + r.normal(size=(k, 3)) * np.array(spread) * (.4 + .6 * t[:, None])
    Dn = unit(r.normal(size=(k, 3)))
    if still:
        P[:, 2] = hgt(P[:, 0], P[:, 1]) + .025
        Dn = unit(Dn * [1, 1, .15])
    shape = np.array([(0, 0), (.30, .35), (.34, .75), (.0, 1.), (-.34, .75), (-.30, .35)])
    mesh('coral adrift', pl.cards(P, Dn, pl.perp(Dn, np.tile([0, 0, 1.], (k, 1)) + r.normal(size=(k, 3)) * (.3 if still else 1.)), r.uniform(*size, k), shape, 1., .5, 1.2), pl.tile(pl.LEAF4F, k, 6), {'Color': np.repeat(pl.tri(pl.pal(CORAL), r.uniform(.25, .9, k)), 6, 0)}, pl.petal_mat())


flight(150, CROWN + [0, -4, 8], (G[0] - 30, 62, 9), (9, 9, 5), (.35, .75), 21)
flight(26, (3, 20, 10.5), (-5, 9, 10), (3.5, 3, 1.4), (.07, .12), 22)
flight(34, (3.5, 12, 0), (-3.6, 6.8, 0), (1.6, 1.0, 0), (.07, .11), 23, True)
m, nt, o = nodes('mote')
e = N(nt, 'ShaderNodeEmission')
e.inputs[0].default_value, e.inputs[1].default_value = (1., .62, .20, 1), 5.
lk(nt, e.outputs[0], o.inputs[0])
mote = BALL
mote.data.materials.append(m)
for _ in range(120):
    a, d = rng.uniform(0, 6.28), rng.uniform(3, 26)
    c = link(bpy.data.objects.new('mote', mote.data))
    c.location, c.scale, c.visible_shadow = (G[0] + math.cos(a) * d * 1.2, G[1] - abs(math.sin(a)) * d, rng.uniform(6, 34)), (rng.uniform(.06, .13),) * 3, False
# the gold lights what is near it
for x, y, z, w in ((-10, 8, 19, 900), (8, 10, 17, 900), (0, 12.5, 13.5, 700), (-17, 5, 25, 900), (17, 5, 25, 900), (0, 4, 31, 700)):
    l = bpy.data.lights.new('gold light', 'POINT')
    l.energy, l.color, l.shadow_soft_size = w, (1., .56, .17), .8
    ob = link(bpy.data.objects.new('gold light', l))
    ob.location, ob.visible_camera = (root @ [x, y, z, 1])[:3], False
print('dune', round(time.time() - T0, 1), len(bpy.data.objects), flush=True)

# by day the gold must read as gold, never white: deeper than the look's own, which is seen from three steps away
for m in bpy.data.materials:
    for q in m.node_tree.nodes if m.node_tree else ():
        if q.type == 'BSDF_PRINCIPLED' and q.inputs['Emission Strength'].default_value == SEAM and q.inputs['Emission Color'].links:
            for name, a, b in (('Base Color', (1., .50, .10), (1., .70, .28)), ('Emission Color', (1., .35, .035), (1., .55, .13))):
                x = q.inputs[name].links[0].from_node
                x.inputs[6].default_value, x.inputs[7].default_value = (*a, 1), (*b, 1)

# ---------------------------------------------------------------- light, sky and air: the look's own (its hero.py), the clouds turned so the title has clear blue
el, az = E['sun']
so, world, sk = daylight(el, az, E['energy'], E['soft'], E['suncol'], E['sky'], E['air'], E['dust'])
e_, a_ = math.radians(el), math.radians(az)
SUN = Vector((math.sin(a_) * math.cos(e_), -math.cos(a_) * math.cos(e_), math.sin(e_)))
nt, K = world.node_tree, 1 / E['sky']
cn = np.load(os.path.join(LOOKS, 'env', 'clouds_G.npy')).astype(np.float32)
im = bpy.data.images.new('clouds', cn.shape[1], cn.shape[0], alpha=True, float_buffer=True)
im.colorspace_settings.name = 'Non-Color'
im.pixels.foreach_set(cn.ravel())
im.update()
im.pack()
TURN = 46 if not TALL else 30
tc, sx, cb = N(nt, 'ShaderNodeTexCoord'), N(nt, 'ShaderNodeSeparateXYZ'), N(nt, 'ShaderNodeCombineXYZ')
lk(nt, tc.outputs['Generated'], sx.inputs[0])
lk(nt, math_(nt, 'ADD', math_(nt, 'DIVIDE', math_(nt, 'ARCTAN2', sx.outputs[0], sx.outputs[1]), math.radians(200)), .5 + TURN / 200), cb.inputs[0])
lk(nt, math_(nt, 'DIVIDE', math_(nt, 'ARCSINE', sx.outputs[2]), math.pi / 2 * .98), cb.inputs[1])
t, s3 = N(nt, 'ShaderNodeTexImage', image=im, extension='EXTEND'), N(nt, 'ShaderNodeSeparateColor')
lk(nt, cb.outputs[0], t.inputs[0]); lk(nt, t.outputs[0], s3.inputs[0])


def times(col, k):
    v = N(nt, 'ShaderNodeVectorMath', operation='SCALE')
    if hasattr(col, 'is_output'):
        lk(nt, col, v.inputs[0])
    else:
        v.inputs[0].default_value = tuple(np.array(col) * K)
    lk(nt, k, v.inputs[3])
    return v.outputs[0]


def add(a, b):
    v = N(nt, 'ShaderNodeVectorMath', operation='ADD')
    lk(nt, a, v.inputs[0]); lk(nt, b, v.inputs[1])
    return v.outputs[0]


tot = add(add(add(times(mix(nt, sk.outputs[0], tuple(E['skytint']), 1., 'MULTIPLY'), t.outputs[1]), times(np.array(E['cloudsun']) * 1.8, s3.outputs[0])), times(np.array(E['cloudsky']) * 1.2, s3.outputs[1])), times(E['haze'], s3.outputs[2]))
tot = mix(nt, tot, tuple(np.array(E['haze']) * 1.25 * K), math_(nt, 'MULTIPLY', ramp(nt, sx.outputs[2], (.0, 1), (E['band'], 0)), E['bandmix']))
lk(nt, tot, [n_ for n_ in nt.nodes if n_.type == 'BACKGROUND'][0].inputs[0])


def haze(nt):
    o = [n_ for n_ in nt.nodes if n_.type == 'OUTPUT_MATERIAL'][0]
    if not o.inputs[0].links:
        return
    src, cd, ge, sp = o.inputs[0].links[0].from_socket, N(nt, 'ShaderNodeCameraData'), N(nt, 'ShaderNodeNewGeometry'), N(nt, 'ShaderNodeSeparateXYZ')
    lk(nt, ge.outputs['Position'], sp.inputs[0])
    d = math_(nt, 'MAXIMUM', math_(nt, 'SUBTRACT', cd.outputs['View Distance'], E['clear']), 0.)
    hf = math_(nt, 'MULTIPLY_ADD', math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', math_(nt, 'MAXIMUM', sp.outputs[2], 0.), -1 / E['fogtop'])), .75, .25)
    f = math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', 1., math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', math_(nt, 'MULTIPLY', d, hf), -1 / E['fog']))), E['fogmax'])
    f = math_(nt, 'MULTIPLY', f, N(nt, 'ShaderNodeLightPath').outputs['Is Camera Ray'])
    vd = N(nt, 'ShaderNodeVectorMath', operation='DOT_PRODUCT')
    lk(nt, ge.outputs['Incoming'], vd.inputs[0])
    vd.inputs[1].default_value = tuple(-SUN)
    col = mix(nt, ramp(nt, math_(nt, 'DIVIDE', cd.outputs['View Distance'], 900.), (.0, E['haze_near']), (1., E['haze'])), E['hazesun'], math_(nt, 'POWER', math_(nt, 'MAXIMUM', vd.outputs['Value'], 0.), 5.))
    e, mx = N(nt, 'ShaderNodeEmission'), N(nt, 'ShaderNodeMixShader')
    lk(nt, col, e.inputs[0]); lk(nt, f, mx.inputs[0]); lk(nt, src, mx.inputs[1]); lk(nt, e.outputs[0], mx.inputs[2]); lk(nt, mx.outputs[0], o.inputs[0])


for m in bpy.data.materials:
    if m.node_tree and m.name != 'foam':
        haze(m.node_tree)

# ---------------------------------------------------------------- camera, render, finish
cam = bpy.data.cameras.new('c')
co = link(bpy.data.objects.new('c', cam))
sc.camera = co
vfov, pitch = (50., 4.3) if not TALL else (60., 1.6)
co.location = (0, 0, EYE)
co.rotation_euler = Vector((0, math.cos(math.radians(pitch)), math.sin(math.radians(pitch)))).to_track_quat('-Z', 'Y').to_euler()
cam.sensor_fit, cam.sensor_height, cam.clip_end = 'VERTICAL', 24, 20000
cam.lens = 12 / math.tan(math.radians(vfov / 2))
cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop = True, 34., 1.6
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.device, cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold, cy.use_denoising = 'CPU', SAMPLES, True, .045, True
cy.max_bounces, cy.diffuse_bounces, cy.transparent_max_bounces, cy.sample_clamp_indirect = 5, 3, 10, 4
cy.debug_use_spatial_splits, cy.debug_use_compact_bvh = False, True
R = sc.render
R.resolution_x, R.resolution_y, R.resolution_percentage, R.threads_mode, R.threads = W, H, 100, 'FIXED', int(os.environ.get('THREADS', '4'))
R.filepath, R.image_settings.file_format, R.image_settings.color_depth = OUT + '.exr', 'OPEN_EXR', '16'
if os.environ.get('REGION'):
    x0, y0, x1, y1 = map(float, os.environ['REGION'].split(','))
    R.use_border, R.use_crop_to_border, R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = True, True, x0, x1, 1 - y1, 1 - y0
print('built', round(time.time() - T0, 1), 'GB', round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 1), flush=True)
bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(OUT + '.exr')
im.colorspace_settings.name = 'Non-Color'
w, h = im.size
a = np.empty(w * h * 4, np.float32)
im.pixels.foreach_get(a)
os.remove(OUT + '.exr')
a = a.reshape(h, w, 4)[::-1, :, :3]
if os.environ.get('KEEP'):
    np.save(OUT + '.npy', a.astype(np.float16))
import finish
finish.save(a, OUT)
print('done', round(time.time() - T0, 1), 'peak GB', round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 1), flush=True)
