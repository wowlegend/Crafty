"""The antelope with a lyre on its head: fawn over white, a dark band along its flank, a blaze down its face, and a white rump it shows as it runs."""
from _herd import *  # noqa: F403

COAT, DARK, BAND, WHITE, LIT = '#BC8A56', '#8E5F38', '#4A2C1C', '#F2E9DA', '#D3A877'
HORN, HORN2 = '#2E2621', '#5C4D42'
MATTER = {COAT: 'down', DARK: 'down', BAND: 'down', WHITE: 'down', LIT: 'down', HORN: 'bone', HORN2: 'bone', HOOF: 'bone', INNER: 'velvet', EYE: 'wet', '#FFFFFF': 'smooth', '*': 'down'}
STRANDS = {'hairs': 46, 'wide': (.011, .024), 'spread': .86, 'blunt': .35, 'tiles': 'ffff'}
COAT_ROUGH, FAR_TRIS, FINE = .74, 2400, {'*': .5}


def marks(g, h, band, white, rump=True, belly=.795):
    """White under, and a band of dark along the edge of it."""
    Y = g.Y
    edge = lambda p: p[:, 1] - Y(belly) - .035 * np.clip((p[:, 2] - .1) / .3, 0, 1) - .012 * noise(p, .06, 9)  # noqa: E731
    h.paint(both(Prim(lambda p: np.abs(edge(p) - .050) - .036, (0, .9, 0), 2.0), both(plane((0, 0, .36), (0, 0, 1)), plane((0, 0, -.43), (0, 0, -1)))), band, .022, .95)
    h.paint(both(Prim(edge, (0, .9, 0), 2.0), both(plane((0, 0, .46), (0, 0, 1)), plane((0, 0, -.52), (0, 0, -1)))), white, .020, .95)
    if rump:
        h.paint(ell((0, Y(.94), -.66), (.13 * g.B, .20, .09)), white, .025, .95)


def make():
    import _ice  # noqa: F401
    g = Grazer('herd-lyrehorn', COAT, head=.98, nods=.16, thick=1.06, tail=.34)
    h = g.hide()
    L, Y = g.L, g.Y
    marks(g, h, BAND, WHITE)
    for x, z, s in ((g.fx, .335, 1), (g.hx, -.55, -1)):
        h.paint(cone((x * .55, L(.80), z), (x * .72, L(.10), z), .05, .024), WHITE, .025, .85, sym=True)          # the insides of its legs
        h.paint(cone((x * 1.2, L(.44), z + .04 * s), (x * 1.2, L(.16), z + .03), .024, .018), DARK, .025, .5, sym=True)
    h.paint(ell((0, Y(1.17), -.1), (.12, .05, .5)), DARK, .07, .45)
    h.paint(ell((0, Y(1.30), .62), (.05, .22, .07), rot(30)), WHITE, .05, .7)
    g.hooves('#221C19')
    d = g.head(jowl=1.05, muzzle=1.02, nose='#2A201C')
    d.paint(cone(g.face(.02, .0), g.face(.33, .13), .024, .020), WHITE, .012, .95)                                  # the blaze, and a dark stripe from each eye
    d.paint(cone(g.face(.13, .052, .047), g.face(.31, .150, .034), .0095, .0085), BAND, .007, .95, sym=True)
    d.paint(cone(g.face(.14, .130, .03), g.face(.33, .20, .015), .035, .03), WHITE, .02, .9, sym=True)
    d.paint(ell(g.face(.118, .03, .055), (.03, .026, .026)), WHITE, .010, .7, sym=True)
    g.ears(long=.155, wide=.036, out=.86, up=.52, back=-.28, rim=DARK)
    horn = Shell('horns', .0062, 620, soft=.008, edge=.006, light=1.3)
    rings = lambda p: .0042 * np.clip(np.sin((p[:, 1] - g.poll[1]) * 205), -.4, 1) * np.clip((g.poll[1] + .46 - p[:, 1]) / .1, 0, 1)  # noqa: E731
    P = lambda *q: g.poll + V(*q)  # noqa: E731
    line = curve([P(.032, .045, .03), P(.055, .16, -.01), P(.112, .29, -.085), P(.150, .42, -.14), P(.128, .54, -.13), P(.098, .63, -.075)], (.0235, .0215, .019, .015, .010, .003), 26)
    horn.add(shift(line, rings), HORN, 'head', 0, sym=True)
    horn.paint(plane((0, g.poll[1] + .40, 0), (0, -1, 0)), HORN2, .12, .5)
    g.sh.append(horn)
    t = Shell('tail', .0070, 200, soft=.01)
    D = g.dock
    t.add(curve([D + V(0, .02, .03), D + V(0, -.04, -.035), D + V(0, -.16, -.050), D + V(0, -.27, -.045)], (.022, .018, .013, .012), 10), WHITE, 'tail', 0)
    t.paint(plane(D + V(0, -.19, 0), (0, 1, 0)), BAND, .03)
    g.sh.append(t)
    g.sh.append(fur.Fur('tail hair', t, 90, lambda p, w: .03 + .07 * np.clip((D[1] - .12 - p[:, 1]) / .12, 0, 1), lambda p, w: np.tile([0, -1.0, -.1], (len(p), 1)), width=.42, lift=14, droop=14, seed=5, sunk=.004))
    g.sh += fur.over([h], {'hide': (900, .034)}, grain, width=.46, lift=12, droop=10, sunk=.003, outer=True)
    return g.done(coat=COAT)
