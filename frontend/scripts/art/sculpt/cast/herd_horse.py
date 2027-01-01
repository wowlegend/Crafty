"""A wild horse: a bay with black points, a mane that falls to one side and a tail to its hocks. The game gives each its own colour (src/world/herds.ts)."""
from _herd import *  # noqa: F403

COAT, DARK, POINT, LIT = '#A4673C', '#6E3F24', '#1E1714', '#C08A58'
MANE, MANE2 = '#1C1513', '#3A2A22'
MATTER = {COAT: 'down', DARK: 'down', POINT: 'down', LIT: 'down', MANE: 'hair', MANE2: 'hair', HOOF: 'bone', INNER: 'velvet', EYE: 'wet', '#FFFFFF': 'smooth', '*': 'down'}
STRANDS = {'hairs': 60, 'wide': (.010, .020), 'spread': .86, 'blunt': .6, 'tiles': 'llll'}
COAT_ROUGH, FAR_TRIS = .62, 2600
FINE = {'*': .45, 'mane': 1, 'tail': 1}


def make():
    import _ice  # noqa: F401    the matter of a wet eye
    g = Grazer('herd-horse', COAT, legs=1.12, barrel=1.34, neck=2.3, ruff=.03, tall=.05, head=1.40, nods=.44, thick=1.30, wide=1.55, cloven=False, tail=.95)
    h = g.hide()
    L, Y = g.L, g.Y
    for x, z in ((g.fx, .335), (g.hx, -.55)):
        h.paint(cone((x, L(.46), z), (x, 0, z), .09, .12), POINT, .10, .95, sym=True)
    h.paint(ell((0, Y(.72), -.05), (.20, .10, .45)), DARK, .14, .7)
    h.paint(ell((0, Y(1.20), -.1), (.14, .07, .6)), DARK, .10, .45)
    h.paint(ell((.26, Y(1.02), -.40), (.07, .13, .16)), LIT, .12, .6, sym=True)
    h.paint(ell((.25, Y(1.02), .26), (.06, .14, .12)), LIT, .12, .5, sym=True)
    g.hooves()
    d = g.head(jowl=1.35, muzzle=1.30, nose='#2A1F1B')
    d.paint(cone(g.face(.30, .15), g.face(.37, .16), .06, .06), POINT, .05, .75)
    d.paint(ell(g.face(.12, .03, .07), (.03, .035, .035)), DARK, .02, .6, sym=True)
    g.ears(long=.135, wide=.030, out=.28, up=1.0, back=.10, rim=POINT)
    # Mane, forelock and tail: a thin keel under each, and locks that fall from it.
    a, b = g.root, g.poll
    way = (b - a) / np.linalg.norm(b - a)
    back = V(0, way[2], -way[1])
    m = Shell('mane', .0085, 300, soft=.01)
    line = [a + (b - a) * u - back * off for u, off in ((-.02, -.215), (.30, -.165), (.62, -.110), (.92, -.088), (1.06, -.055))]
    m.add(curve(line, (.016, .020, .020, .018, .014), 14), MANE, 'neck', 0)
    m.paint(Prim(lambda p: .15 - noise(p, .05, 7), a, 2.0), MANE2, .2, .5)
    top = Shell('forelock', .0070, 120, soft=.01)
    top.add(cone(g.face(-.04, -.045), g.face(.035, -.018), .020, .018), MANE, 'head', 0)
    t = Shell('tail', .0110, 420, soft=.02)
    D, T = g.dock, g.hang
    run = [D + V(0, .03, .04), D + V(0, -.05, -.055), D + V(0, -.24 * T, -.085), D + V(0, -.60 * T, -.090), D + V(0, -.90 * T, -.075)]
    t.add(curve(run, (.030, .036, .050, .046, .012), 14), MANE, 'tail', 0)
    t.paint(Prim(lambda p: .15 - noise(p, .06, 8), D, 2.0), MANE2, .2, .5)
    g.sh += [m, top, t]
    side = lambda p: np.where(noise(p, .05, 41) > -.42, 1.0, -1.0)[:, None]  # noqa: E731    most of it falls to one side
    along = lambda p: np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)  # noqa: E731
    g.sh.append(fur.Fur('mane hair', m, 520, lambda p, w: .15 + .13 * np.sin(np.pi * np.clip(along(p) * .9 + .05, 0, 1)), lambda p, w: side(p) * [.55, 0, 0] + [0, -.95, -.25], width=.34, lift=18, droop=34, seed=3, sunk=.006))
    g.sh.append(fur.Fur('forelock hair', top, 46, lambda p, w: np.full(len(p), .17), lambda p, w: np.stack([noise(p, .02, 5) * .3, np.full(len(p), -.85), np.full(len(p), .55)], 1), width=.34, lift=12, droop=20, seed=4, sunk=.005))
    g.sh.append(fur.Fur('tail hair', t, 420, lambda p, w: .20 + .12 * np.clip((D[1] - p[:, 1]) / T, 0, 1), lambda p, w: np.stack([0 * p[:, 0], np.full(len(p), -1.0), np.full(len(p), -.12)], 1), width=.34, lift=13, droop=16, seed=5, sunk=.006))
    return g.done(coat=COAT)
