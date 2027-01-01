"""The oryx: pale as sand, two spears for horns, a mask, black stockings and a black band."""
from _herd import *  # noqa: F403
from herd_lyrehorn import marks

COAT, DARK, BLACK, WHITE = '#CDBFA6', '#A8957A', '#231C1A', '#F1EBDF'
HORN, HORN2 = '#2A2421', '#54493F'
MATTER = {COAT: 'down', DARK: 'down', BLACK: 'down', WHITE: 'down', HORN: 'bone', HORN2: 'bone', HOOF: 'bone', INNER: 'velvet', EYE: 'wet', '#FFFFFF': 'smooth', '*': 'down'}
STRANDS = {'hairs': 50, 'wide': (.010, .022), 'spread': .86, 'blunt': .4, 'tiles': 'ffll'}
COAT_ROUGH, FAR_TRIS, FINE = .74, 2400, {'*': .5}


def make():
    import _ice  # noqa: F401
    g = Grazer('herd-oryx', COAT, barrel=1.12, neck=1.45, ruff=.02, tall=-.04, head=1.08, nods=.2, thick=1.12, wide=1.12, tail=.62)
    h = g.hide()
    L, Y = g.L, g.Y
    marks(g, h, BLACK, WHITE, rump=False, belly=.780)
    for x, z in ((g.fx, .325), (g.hx, -.45)):
        h.paint(both(Prim(lambda p, z=z: np.hypot(p[:, 2] - z, 0) - .20, (x, .6, z), 1.2), both(plane((0, L(.72), 0), (0, 1, 0)), plane((0, L(.45), 0), (0, -1, 0)))), BLACK, .028, .95)
        h.paint(cone((x, L(.42), z if z > 0 else -.56), (x, 0, z if z > 0 else -.53), .075, .09), WHITE, .018, .95, sym=True)
        h.paint(ell((x, L(.30), (z if z > 0 else -.56) + .03), (.03, .07, .02)), BLACK, .016, .85, sym=True)
    h.paint(cone((0, Y(1.19), .30), (0, Y(1.14), -.58), .028, .024), BLACK, .016, .8)
    h.paint(ell((0, Y(1.28), .66), (.016, .34, .12), rot(28)), BLACK, .014, .85)                                     # a line down its throat
    g.hooves('#1E1917')
    d = g.head(jowl=1.14, muzzle=1.15, nose='#201917')
    d.paint(ell(g.face(.04, -.01), (.030, .050, .045)), BLACK, .012, .95)
    d.paint(both(Prim(lambda p: np.abs((p - g.face(.215, .07)) @ (g.face(.3, .1) - g.face(.1, .02)) / np.linalg.norm(g.face(.3, .1) - g.face(.1, .02))) - .046, g.face(.2, .07), .3), ell(g.face(.215, .05), (.06, .08, .08))), BLACK, .012, .95)
    d.paint(cone(g.face(.07, .035, .05), g.face(.21, .120, .045), .016, .013), BLACK, .008, .95, sym=True)                # the stripe through its eye
    d.paint(ell(g.face(.335, .15), (.05, .045, .032)), WHITE, .012, .9)
    d.paint(ell(g.face(.366, .160), (.05, .020, .014)), '#201917', .008)
    g.ears(long=.150, wide=.040, out=.88, up=.50, back=-.22, rim=BLACK)
    horn = Shell('horns', .0062, 560, soft=.008, edge=.006, light=1.3)
    P = lambda *q: g.poll + V(*q)  # noqa: E731
    rings = lambda p: .0040 * np.clip(np.sin((p[:, 1] - g.poll[1]) * 190), -.4, 1) * np.clip((g.poll[1] + .46 - p[:, 1]) / .12, 0, 1)  # noqa: E731
    horn.add(shift(curve([P(.030, .045, .02), P(.050, .30, -.12), P(.075, .56, -.29), P(.100, .84, -.50)], (.0240, .0200, .0140, .0028), 26), rings), HORN, 'head', 0, sym=True)
    horn.paint(plane((0, g.poll[1] + .5, 0), (0, -1, 0)), HORN2, .2, .4)
    g.sh.append(horn)
    t = Shell('tail', .0075, 240, soft=.01)
    D = g.dock
    t.add(curve([D + V(0, .02, .03), D + V(0, -.05, -.045), D + V(0, -.26, -.055), D + V(0, -.46, -.05), D + V(0, -.60, -.045)], (.022, .018, .013, .018, .008), 12), COAT, 'tail', 0)
    t.paint(plane(D + V(0, -.16, 0), (0, 1, 0)), BLACK, .06)
    g.sh.append(t)
    g.sh.append(fur.Fur('tail hair', t, 150, lambda p, w: .16 * np.clip((D[1] - .20 - p[:, 1]) / .18, 0, 1), lambda p, w: np.tile([0, -1.0, -.1], (len(p), 1)), width=.36, lift=14, droop=18, seed=5, sunk=.004, tiles=(2, 3)))
    g.sh += [fur.Fur('hide fur', h, 900, lambda p, w: .034 * np.clip((p[:, 1] - .12) / .15, .25, 1), lambda p, w: grain(p), width=.46, lift=12, droop=10, sunk=.003, outer=True, tiles=(0, 1))]
    return g.done(coat=COAT)
