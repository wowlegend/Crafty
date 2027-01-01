"""The caribou: dark in the back and the legs, a mane of long pale hair down its throat, feet broad enough for snow, and a crown of antlers in velvet."""
from _herd import *  # noqa: F403

COAT, DARK, FACE, PALE, WHITE = '#8A705B', '#54412F', '#4A3A2E', '#D8CFBF', '#EFE9DD'
ANTLER, ANTLER2 = '#8C7556', '#CDB994'
MATTER = {COAT: 'fur', DARK: 'fur', FACE: 'down', PALE: 'fur', WHITE: 'fur', ANTLER: 'bone', ANTLER2: 'bone', HOOF: 'bone', INNER: 'velvet', EYE: 'wet', '#FFFFFF': 'smooth', '*': 'fur'}
STRANDS, COAT_EVEN = fur.LOCKS, True
COAT_ROUGH, FAR_TRIS, DEPTH, FINE = .86, 2800, .6, {'*': .6, 'head': .5}


def make():
    import _ice  # noqa: F401
    g = Grazer('herd-caribou', COAT, legs=.92, barrel=1.2, neck=1.7, ruff=.13, tall=-.12, head=1.10, nods=.16, thick=1.22, wide=1.28, tail=.16)
    h = g.hide()
    L, Y = g.L, g.Y
    a, b = g.root, g.poll
    h.add(cone(a + V(0, -.10, .10), a + (b - a) * .72 + V(0, -.085, .035), .125, .070, flat=((1, 0, 0), .72)), COAT, 'neck', .07)     # the weight of hair under its throat
    low = lambda p: p[:, 1] - Y(.83) - .03 * noise(p, .10, 9)  # noqa: E731
    h.paint(both(Prim(low, (0, .8, 0), 2.0), plane((0, L(.66), 0), (0, -1, 0))), PALE, .05, .75)
    for x, z in ((g.fx, .335), (g.hx, -.50)):
        h.paint(cone((x, L(.60), z), (x, .0, z), .10, .13), DARK, .10, .9, sym=True)
        h.paint(ell((x, .075, z + (.03 if z > 0 else -.03)), (.07, .020, .09)), WHITE, .012, .7, sym=True)
    h.paint(ell((0, Y(1.16), -.12), (.15, .07, .50)), DARK, .10, .65)
    neck = Prim(lambda p: -(p[:, 2] - .36 + .10 * np.clip(p[:, 1] - Y(1.0), -.2, .6) - .02 * noise(p, .08, 4)), (0, 1.1, .5), 1.0)
    h.paint(both(neck, plane((0, L(.80), 0), (0, -1, 0))), WHITE, .07, .88)
    h.paint(ell((0, Y(.97), -.66), (.12, .16, .07)), WHITE, .03, .95)
    s = g.hooves('#1C1816')
    for x, z, bone in ((g.fx, .352, 'knee_L'), (g.hx, -.518, 'hock_L')):
        s.add(cone((x + .020, .030, z + .012), (x + .034, .012, z + .046), .020, .022), '#1C1816', bone, .004, sym=True)
        s.add(cone((x - .020, .030, z + .012), (x - .030, .012, z + .046), .020, .022), '#1C1816', bone, .004, sym=True)
    d = g.head(jowl=1.18, muzzle=1.34, nose='#8F8376')
    d.paint(Prim(lambda p: np.full(len(p), -1.0), g.face(.2, .1), 1.0), FACE, .01, .88)
    d.paint(ell(g.face(-.02, .09), (.10, .09, .07)), PALE, .05, .8)
    d.paint(ell(g.face(.362, .165), (.05, .032, .024)), PALE, .012, .9)
    d.paint(ell(g.face(.118, .03, .055), (.026, .022, .022)), PALE, .010, .6, sym=True)
    g.ears(long=.115, wide=.034, out=.85, up=.42, back=-.32, rim=WHITE)
    w = Shell('antlers', .0078, 1500, soft=.014, edge=.006, light=1.3)
    P = lambda s, x, y, z: g.poll + V(s * x, y, z)  # noqa: E731
    for s_, q in ((1, 1.0), (-1, .96)):
        beam = [P(s_, .035, .045, .01), P(s_, .125, .19 * q, -.13), P(s_, .275, .37 * q, -.235), P(s_, .375, .58 * q, -.20), P(s_, .365, .77 * q, -.06), P(s_, .29, .88 * q, .07)]
        w.add(curve(beam, (.0225, .0200, .0175, .0165, .0150, .0070), 26), ANTLER, 'head', 0)
        w.add(ell(beam[0] + V(0, .012, 0), (.030, .012, .030)), ANTLER, 'head', .008)
        for i, d_, r0 in ((0, (.02, .07, .25), .014), (1, (.03, .13, .20), .013), (3, (.07, .14, -.11), .010), (4, (.05, .15, -.07), .010), (4, (-.02, .17, .03), .009), (5, (-.05, .10, .08), .007)):
            m = beam[i] + V(0, .02 if i == 0 else 0, 0)
            e = m + V(s_ * d_[0], d_[1] * q, d_[2])
            w.add(curve([m, (m + e) / 2 + V(0, -.018, .0), e], (r0, r0 * .85, .0035), 9), ANTLER, 'head', .012)
        brow = beam[0] + V(s_ * .012, .075, .20)                                 # the shovel over its brow
        w.add(ell(brow, (.008, .052, .070), rot(-18)), ANTLER, 'head', .016)
        for dy, dz in ((.055, .050), (.020, .078), (-.018, .070)):
            w.add(cone(brow + V(0, dy * .5, dz * .5), brow + V(0, dy * 1.5, dz * 1.45), .010, .003), ANTLER, 'head', .008)
        w.paint(Prim(lambda p, t_=[x for x in beam[3:]]: np.min([np.linalg.norm(p - x - V(0, .13, 0), axis=1) for x in t_], 0) - .06, beam[4], .4), ANTLER2, .10, .8)
    g.sh.append(w)
    t = Shell('tail', .0080, 120, soft=.01)
    D = g.dock
    t.add(curve([D + V(0, .02, .03), D + V(0, -.05, -.045), D + V(0, -.14, -.045)], (.026, .030, .014), 8), WHITE, 'tail', 0)
    g.sh.append(t)
    mane = lambda p: np.clip((p[:, 2] - .30) / .16, 0, 1) * np.clip((Y(1.50) - p[:, 1]) / .2, .25, 1)  # noqa: E731
    g.sh.append(fur.Fur('hide fur', h, 2700, lambda p, w_: (.062 + .135 * mane(p) * np.clip(1 - 2.2 * np.abs(p[:, 0]) / .2, .35, 1)) * np.clip((p[:, 1] - .10) / .35, .28, 1), lambda p, w_: grain(p), width=.44, lift=19, droop=16, sunk=.003, outer=True))
    g.sh.append(fur.Fur('tail fur', t, 70, lambda p, w_: np.full(len(p), .07), lambda p, w_: np.tile([0, -1.0, -.2], (len(p), 1)), width=.42, lift=16, droop=14, seed=5, sunk=.003))
    return g.done(coat=COAT)
