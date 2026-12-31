"""The Bell line: a jellyfish shaped like a bell, that lives hung under a cloud of its own, at three ages. A baby under a puff of
cotton; a youth whose cloud is turning to storm; a thunderhead with lightning for tendrils.

It floats: the sculpture rests with its lowest tip on the ground and every clip lifts it. Six joints round the lip (rim0 to
rim5) draw in and let go, which is how it swims, and how it rings."""
from types import SimpleNamespace as NS

import numpy as np
from scipy.interpolate import PchipInterpolator

import matter
from _coil import BLUSH, HOT, MOUTH, bolt, eyelids, eyes, turn
from build import Character
from _made import Made
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, bezier, cone, curve, ell, noise, rot, srgb

CLOUD, SHADE, STORM = '#FFFFFF', '#C4D2FF', '#6E7BC4'
JELLY, LIGHT, RIM, THREAD = '#B07CFF', '#E9CCFF', '#7A48E0', '#9A66F2'
FRILL, GOLD, GOLD2 = '#FFC2E6', '#B98A3E', '#D9B26A'
SPARK, WARM = '#FFC41C', '#FFEB90'
IRIS, IRIS2 = '#FFC62E', '#E0701A'
DEEP, HAZE, NIGHT = '#6B3AE0', '#B48BFF', '#3A1C9C'      # the last one's bell, darker under its storm
MATTER = {CLOUD: 'cloud', '#8C97DC': 'cloud', '#2C3276': 'cloud', '#F2F0FF': 'cloud', '#1E2258': 'cloud', SHADE: 'cloud', STORM: 'cloud', '#8E9BE0': 'cloud', '#4E57A8': 'cloud', '#A9B8F2': 'cloud', GOLD: 'gold', GOLD2: 'gold', MOUTH: 'flesh', '*': 'jelly'}
matter.TABLE['cloud'] = (lambda S: S.k * (.0060 * matter.fbm(S.p, .085 * S.k, 3, 3, .42)), .014, (.95, 1.0), 0.0, .02, (.93, .95, 1.0))


def _jelly(S):
    """Clear flesh over threads: fine canals that run from the crown to the lip, and a skin like a wet grape's."""
    p, k = S.p, S.k
    long = noise(p * [1, .16, 1], .020 * k, 5)
    return k * (.0010 * noise(p, .06 * k, 5) + .0012 * np.abs(long) + .0004 * noise(p, .008 * k, 6) - .0008)


def _jelly_tint(S, t):
    p, k = S.p, S.k
    vein = np.exp(-np.abs(noise(p * [1, .16, 1], .020 * k, 5)) * 7) * matter.smooth(-.3, .4, noise(p, .12 * k, 7))
    deep = noise(p, .11 * k, 8)
    return t * (1 - .26 * vein)[:, None] * (1 + .12 * deep[:, None] * np.array([.6, 1.0, .1]))


matter.TABLE['jelly'], matter.TINTS['jelly'] = (_jelly, .002, (.24, .40), 0.0, .10, (.80, .70, .96)), _jelly_tint
matter.TABLE['gold'] = (lambda S: S.k * .0008 * noise(S.p, .040 * S.k, 3), .002, (.18, .30), .38, .04, (.85, .66, .42))
LOOK = (.14, -.02, 1)
RIMS = 6

AGES = {
    # B: the lip's radius; y: its height; h: the bell's own. prof: (height 0 to 1, radius over B). hover: metres in the clips.
    1: NS(name='nimbell', size=.62, B=.235, y=.30, h=.44, prof=[(0, 1.0), (.05, 1.0), (.16, .86), (.32, .80), (.52, .82), (.72, .74), (.90, .48), (1, .05)],
          eye=(.200, .235, .13), eyeat=(.365, .47), mouth=.27, hover=.42, mps=(1.0, 3.0),
          cloud=[(0, .74, -.02, .165), (.17, .70, .02, .120), (-.18, .71, -.01, .125), (.09, .84, -.01, .115), (-.09, .85, -.03, .110), (0, .72, -.14, .13), (.05, .735, .125, .085), (-.095, .72, .115, .080), (.14, .73, .09, .070), (.26, .665, -.02, .070), (-.275, .67, .0, .075), (.015, .945, -.02, .062)],
          tint=(CLOUD, SHADE, .67, .10), small=26, curls=[([(.01, .93, -.02), (-.01, 1.02, -.02), (.045, 1.075, -.01), (.115, 1.060, 0)], .052, .020)], threads=[(-.70, .10, .22), (.70, .16, .25), (.32, -.62, .28), (-.36, -.60, .24), (.02, .66, .17)], arms=0, bolts=0),
    2: NS(name='stormbell', size=.9, B=.31, y=.60, h=.56, prof=[(0, 1.04), (.05, 1.02), (.16, .88), (.32, .79), (.52, .78), (.72, .72), (.90, .48), (1, .05)],
          eye=(.175, .205, .12), eyeat=(.335, .49), mouth=.31, hover=.42, mps=(1.2, 3.8),
          cloud=[(0, 1.17, -.03, .23), (.27, 1.13, .02, .17), (-.29, 1.15, -.02, .18), (.13, 1.32, -.02, .165), (-.13, 1.30, -.05, .15), (0, 1.12, -.21, .18), (.10, 1.12, .19, .115), (-.13, 1.14, .17, .125), (.42, 1.07, -.02, .105), (-.45, 1.09, .02, .115), (.05, 1.45, -.03, .095), (.24, 1.12, .15, .10), (-.27, 1.09, .13, .09)],
          tint=(CLOUD, '#7F8EE0', 1.19, .17), small=40, curls=[([(x * .36, 1.18, -.03), (x * .54, 1.24, -.02), (x * .60, 1.40, -.01), (x * .50, 1.50, 0), (x * .42, 1.43, .01)], .085, .028) for x in (1, -1)], threads=[(-.72, .35, .56), (.70, .42, .52), (.30, -.66, .58), (-.38, -.62, .50)], arms=1, bolts=2),
    3: NS(name='tempestine', size=1.4, B=.50, y=.93, h=.80, prof=[(0, 1.10), (.05, 1.07), (.16, .90), (.32, .79), (.52, .76), (.72, .71), (.90, .48), (1, .05)],
          eye=(.165, .190, .11), eyeat=(.345, .49), mouth=.33, hover=.45, mps=(1.3, 3.8),
          # A thunderhead: a broad dark foot and two peaks on it, white only where the sun still finds them, with room between them for a rider (pets/mounts.ts).
          cloud=[(0, 1.70, -.05, .38), (.44, 1.66, .02, .29), (-.46, 1.68, -.02, .30), (0, 1.62, -.36, .32), (.17, 1.63, .33, .20), (-.20, 1.66, .31, .22), (.74, 1.60, -.04, .20), (-.78, 1.63, .0, .21), (.42, 1.60, .27, .17),
                 (-.46, 1.59, .25, .16), (.32, 1.64, -.36, .24), (-.34, 1.64, -.38, .24), (.46, 1.98, -.04, .27), (-.48, 2.00, -.06, .28), (0, 1.88, -.24, .28), (.02, 1.84, .20, .24), (.66, 1.88, -.10, .20), (-.70, 1.90, -.08, .20),
                 (.44, 2.26, -.08, .22), (-.48, 2.32, -.10, .24), (.34, 2.10, -.30, .20), (-.36, 2.12, -.32, .20), (.52, 2.44, -.10, .15), (-.44, 2.54, -.12, .17), (-.54, 2.70, -.12, .11), (.44, 2.56, -.12, .10)],
          tint=('#8C97DC', '#2C3276', 2.06, .30), small=84, curls=[([(x * .72, 1.72, -.06), (x * 1.04, 1.72, -.04), (x * 1.34, 1.90, -.01), (x * 1.38, 2.34, .02), (x * 1.16, 2.66, .05), (x * .84, 2.78, .06)], .200, .060) for x in (1, -1)], threads=[(-.80, .28, .86), (.78, .36, .82), (.62, -.52, .84), (-.66, -.50, .80), (.30, .80, .50), (-.34, .78, .58)], arms=2, bolts=5),
}


class Bell(Shell):
    """The bell's skin: the face is stiff, the lip hangs on the six joints round it."""
    y0 = y1 = 0.0

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W = np.zeros((len(p), len(bones)))
        low = np.clip((self.y1 - p[:, 1]) / (self.y1 - self.y0), 0, 1)
        low = low * low * (3 - 2 * low)
        W[:, bones.index('head')] = 1 - low
        a = (np.arctan2(p[:, 0], p[:, 2]) / (2 * np.pi) * RIMS) % RIMS
        for i in range(RIMS):
            d = np.abs((a - i + RIMS / 2) % RIMS - RIMS / 2)
            W[:, bones.index(f'rim{i}')] = low * np.clip(1 - d, 0, 1)
        return c, W


def jelly(age):
    g = AGES[age]
    k, B, y0 = g.size, g.B, g.y
    P = PchipInterpolator(*np.array(g.prof).T)
    skin, light, rim = (DEEP, HAZE, NIGHT) if age == 3 else (JELLY, LIGHT, RIM)
    r, sh = Rig(), []
    mid = V(0, y0 + g.h * .55, 0)
    r.joint('root', None, (0, 0, 0)).joint('body', 'root', mid).joint('head', 'body', mid)
    for i in range(RIMS):
        a = 2 * np.pi * i / RIMS
        r.joint(f'rim{i}', 'head', (B * .75 * np.sin(a), y0 + g.h * .22, B * .75 * np.cos(a)))
    r.joint('lid_L', 'head', mid, sym=True).joint('clap', 'head', (0, y0 + g.h * .25, 0)).joint('bolt', 'body', mid)
    C = V(0, g.cloud[0][1], 0)
    r.joint('cloud', 'head', C)
    for n, x in (('puff_L', 1), ('puff_R', -1), ('puff_T', 0)):
        r.joint(n, 'cloud', C + V(x * B * .7, (0 if x else B * .75), 0))
        r.springs.append((n, .30, .22, 0.0))

    def v_(p):
        return (p[:, 1] - y0) / g.h

    def R(p, inner=0.0):
        v = np.clip(v_(p), 0, 1)
        a = np.arctan2(p[:, 0], p[:, 2])
        w = P(v) * B
        w = w * (1 + .035 * np.cos(12 * a) * (1 - v) ** 6)
        return w + .035 * B * np.exp(-((v - .105) / .030) ** 2) + .022 * B * np.exp(-((v - .235) / .018) ** 2) - inner

    # --- The bell.
    s = Bell('bell', .0095 * k ** .75, 3400, soft=.03, edge=.012 * k, ao=.5)
    s.y0, s.y1 = y0, y0 + g.h * .36
    lip = lambda p: y0 + .018 * B * np.cos(12 * np.arctan2(p[:, 0], p[:, 2]))  # noqa: E731
    solid = Prim(lambda p: np.maximum((np.hypot(p[:, 0], p[:, 2]) - R(p)) * .72, np.maximum(lip(p) - p[:, 1], p[:, 1] - y0 - g.h)), (0, y0 + g.h / 2, 0), max(B * 1.3, g.h * .6))
    s.add(solid, skin, 'head', 0)
    s.cut(Prim(lambda p: np.maximum((np.hypot(p[:, 0], p[:, 2]) - R(p, .085 * B)) * .72, p[:, 1] - y0 - g.h * .34), (0, y0, 0), B * 1.4), .012 * k, rim)
    band = lambda a, b: Prim(lambda p: np.maximum(a - v_(p), v_(p) - b) * g.h, (0, y0, 0), 9)  # noqa: E731
    s.paint(band(.42, 2), light, .22 * g.h, .75)
    s.paint(band(-1, .30), rim, .16 * g.h, .8)
    s.paint(band(-1, .055), light, .02 * g.h)
    s.paint(band(.070, .150), GOLD, .008 * k)
    s.paint(band(.215, .255), GOLD2, .006 * k)

    def on(x, v, extra=0.0):
        """The front of the skin at x (in lips), v (0 to 1 up the bell)."""
        q = np.stack([np.full(500, x * B), np.full(500, y0 + v * g.h), np.linspace(1.3, 0, 500) * B], 1)
        return q[int(np.argmax(s.field(q) < 0))] + V(0, 0, extra)
    ex, ev = g.eyeat
    e, size = on(ex, ev, -.085 * B), V(g.eye) * B * V(1.35, 1.35, 1.35)
    s.paint(ell(on(ex * 1.55, ev - .155), B * V(.13, .075, .20)), BLUSH, B * .10, .9, sym=True)
    grin = [on(x, g.mouth + .035 * (abs(x) / .15) ** 2.2) for x in np.linspace(-.18, .18, 7)]
    s.cut(curve(grin, (B * .012, B * .030, B * .036, B * .030, B * .012), 12), B * .014, MOUTH)
    sh.append(s)
    hinge = eyes(sh, e, size, LOOK, iris=IRIS, deep=IRIS2, lid='#7E4CF0' if age == 3 else '#BE8CFF', k=1.0)
    for side, x in (('_L', 1), ('_R', -1)):
        r.pos[r.i('lid' + side)] = hinge * V(x, 1, 1)

    # --- The light within: a ceiling of it under the bell, the clapper, freckles.
    glow = Shell('glow', .0075 * k ** .75, 900, 'glow', ao=0, edge=.01)
    glow.add(ell((0, y0 + g.h * .20, 0), (B * .60, B * .20, B * .60)), SPARK, 'head', 0)
    glow.add(cone((0, y0 + g.h * .20, 0), (0, y0 - g.h * .02, 0), B * .06, B * .06), SPARK, 'clap', B * .05)
    glow.add(ball((0, y0 - g.h * .06, 0), B * .17), SPARK, 'clap', B * .04)
    glow.paint(ball((0, y0 - g.h * .10, B * .08), B * .15), WARM, B * .10)
    for i in range(8 + 2 * age):
        a = 2 * np.pi * (i + .5) / (8 + 2 * age)
        if np.cos(a) > .60:
            continue
        for v, w in ((.42, .046), (.56, .030)):
            t = np.linspace(1.2, .1, 400)[:, None]
            q = V(np.sin(a), 0, np.cos(a)) * B * t + V(0, y0 + (v + .03 * (-1) ** i) * g.h, 0)
            glow.add(ball(q[int(np.argmax(s.field(q) < 0))], B * w), SPARK, 'head', 0)
    sh.append(glow)

    # --- The cloud: great puffs, and small ones budding from them.
    top, low, at_, fade = g.tint
    c = Shell('cloud', .0135 * k ** .75, 4600, soft=.10 * k, edge=.05 * k, ao=.38, light=.4)
    rng = np.random.default_rng(7)
    big = [(V(x, y, z), w) for x, y, z, w in g.cloud]

    def bone(q):
        w = np.array([np.exp(-np.linalg.norm(q - r.at(n)) / (.35 * B)) for n in ('cloud', 'puff_L', 'puff_R', 'puff_T')]) * [1.2, 1, 1, 1]
        return dict(zip(('cloud', 'puff_L', 'puff_R', 'puff_T'), w / w.sum()))
    for i, (q, w) in enumerate(big):
        c.add(ell(q, (w, w * .92, w)), top, bone(q), .030 * k if i else 0)
    for path, w0, w1 in g.curls:      # a lock of it that has twisted up on the wind
        N = 26 if age == 3 else 11
        Q = bezier(path, N)
        side = 'puff_T' if age == 1 else 'puff_L' if Q[-1][0] > 0 else 'puff_R'
        for i, q in enumerate(Q):
            w = w0 + (w1 - w0) * i / N
            c.add(ball(q + V(0, 0, .25 * w * (-1) ** i), w), top, side if i > N / 8 else bone(q), .030 * k)
    n = 0
    while n < g.small:
        q, w = big[rng.integers(len(big))]
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        a = q + d * w * .74
        ws = w * rng.uniform(.42, .60)
        if min(np.linalg.norm(a - o) - u * .72 for o, u in big if o is not q) < 0 or (d[1] < -.35) or (d[2] > .3 and a[1] < y0 + g.h * .84):
            continue
        c.add(ball(a, ws), top, bone(a), .014 * k)
        n += 1
    c.paint(Prim(lambda p: (p[:, 1] - at_ - .05 * k * noise(p, .16 * k, 9)), (0, 0, 0), 9), low, fade * 2)
    if age > 1:
        c.paint(Prim(lambda p: (p[:, 1] - at_ + fade * .22 - .04 * k * noise(p, .13 * k, 10)), (0, 0, 0), 9), '#1E2258' if age == 3 else '#A9B8F2', fade * .9, .30)
    if age == 3:                  # the sun still finds the top of it
        c.paint(Prim(lambda p: 2.16 + .07 * noise(p, .20, 11) - p[:, 1], (0, 0, 0), 9), '#F2F0FF', .20)
    sh.append(c)

    # --- Tendrils: a soft thread, and from half way down a live spark.
    t_ = Shell('threads', .0065 * k ** .7, 900, soft=.03 * k, edge=.02 * k, ao=.4)
    f = Shell('sparks', .0062 * k ** .7, 900, 'glow', ao=0)
    for i, (x, z, L) in enumerate(g.threads):
        a = V(x * B, y0 + g.h * .10, z * B)
        out = V(x, 0, z) / np.hypot(x, z)
        side = np.cross(out, [0, 1.0, 0])
        L = min(L, a[1] - .04 * k)
        pts = [a, a + out * .04 * k + V(0, -L * .34, 0) + side * .035 * k, a + out * .055 * k + V(0, -L * .67, 0) - side * .045 * k, a + out * .035 * k + V(0, -L, 0)]
        near = int(np.round(np.arctan2(x, z) / (2 * np.pi) * RIMS)) % RIMS
        r.chain(f'thread{i}_', f'rim{near}', pts[:-1], spring=(.22, .25, 3.0))
        N = 12
        Q = bezier(pts, N)
        w = B * (.072, .070, .066)[age - 1]
        hold = lambda u: hold3(f'thread{i}_', u)  # noqa: E731, B023
        stop = {1: N, 2: 8, 3: 6}[age]
        for j in range(stop):
            t_.add(cone(Q[j], Q[j + 1], w * (1 - .55 * j / N), w * (1 - .55 * (j + 1) / N)), THREAD if j < stop * .6 else JELLY, hold(j / N), .004)
        if age == 1:
            f.add(ell(Q[-1], V(1, 1.2, 1) * w * 1.35), SPARK, f'thread{i}_2', 0)
            f.paint(ball(Q[-1] + V(0, .2, .6) * w, w * .9), WARM, w)
        else:
            f.add(ball(Q[stop], w * .95), SPARK, hold(stop / N), .004)
            Z = [Q[stop]]
            for j in range(stop + 1, N + 1):
                Z.append(Q[j] + (side * (-1) ** j + out * .4 * (-1) ** (j // 2)) * .034 * k * (j < N))
            for j, (a_, b_) in enumerate(zip(Z, Z[1:])):
                u = (stop + j) / N
                f.add(cone(a_, b_, w * .50 * (1 - .4 * u), w * .50 * (1 - .4 * (u + 1 / N))), SPARK, hold(u), .003)
                f.paint(cone(a_, b_, w * .30, w * .26), WARM, w * .3)
                if age == 3 and j % 2:
                    f.add(cone(b_, b_ + (side * (-1) ** j * .6 + out * .7 + V(0, -.5, 0)) * .085 * k, w * .30, w * .05), SPARK, hold(min(u + 1 / N, 1)), .003)
            f.add(ball(Q[-1], w * .95), SPARK, f'thread{i}_2', .003)
            f.paint(ball(Q[-1], w * .9), WARM, w * .5)
    sh += [t_, f]
    # --- Frilled arms that hang from its middle.
    if g.arms:
        a_ = Made('arms', tris=700, ao=.4)
        for i in range(g.arms):
            q = V(0, 0, -.14 * B) if age == 2 else V((-1) ** i * .27 * B, 0, -.10 * B)
            L = (y0 + g.h * .15) * (.66 if age == 2 else (.74, .60)[i])
            a = q + V(0, y0 + g.h * .15, 0)
            pts = [a + V(.035 * k * np.sin(2.2 * u + i * 2), -L * u, .035 * k * np.sin(3 * u + i)) for u in (0, .33, .66, 1)]
            r.chain(f'arm{i}_', 'head', pts[:-1], spring=(.18, .22, 3.0))
            frilled(a_, bezier(pts, 20), B * .25, k, 1.1 * i, lambda u, i=i: hold3(f'arm{i}_', u))
        sh.append(a_)
    # --- Lightning round the cloud, and the bolt it throws, kept inside until then.
    fire = Shell('fire', .0075 * k ** .7, 700, 'glow', ao=0)
    for i in range(g.bolts):
        a = 2 * np.pi * (i + .35) / g.bolts
        q = max(big, key=lambda b: b[0] @ V(np.sin(a), .3, np.cos(a)))
        d = V(np.sin(a), .05, np.cos(a))
        o = q[0] + d * q[1] * .8
        bolt(fire, o, o + (d + V(0, .55 if i % 2 else -.30, 0)) * .36 * k, .017 * k, bone(q[0]), seed=40 + i, n=4, wild=.18, tines=1)
        gold(fire)
    if age == 3:
        # Lightning runs over the dark face of it, and leaps from horn to horn above.
        def face(x, y):
            q = np.stack([np.full(600, x), np.full(600, y), np.linspace(1.2, -.5, 600)], 1)
            return q[int(np.argmax(c.field(q) < 0))] + V(0, 0, .004)
        for way in (((-.74, 1.74), (-.56, 1.82), (-.50, 1.70), (-.30, 1.80), (-.22, 1.68), (-.04, 1.76)), ((.04, 1.74), (.20, 1.86), (.28, 1.73), (.48, 1.84), (.54, 1.71), (.76, 1.80)), ((-.30, 1.80), (-.24, 1.95), (-.38, 2.02), (-.32, 2.16)), ((.20, 1.86), (.24, 1.98), (.38, 2.04), (.34, 2.18))):
            L = [face(*o) for o in way]
            for i, (a_, b_) in enumerate(zip(L, L[1:])):
                w = .020 * (1 - .15 * i)
                for u in (0, .34, .67):
                    m, o = a_ + (b_ - a_) * u, a_ + (b_ - a_) * (u + .34)
                    m, o = face(m[0], m[1]), face(o[0], o[1])
                    fire.add(cone(m, o, w, w * .95), SPARK, bone(m), .006)
                    fire.paint(cone(m, o, w * .7, w * .7), WARM, w * .6)
        for x in (1, -1):
            bolt(fire, (x * .84, 2.77, .06), (0, 3.06, .03), .034, {'cloud': .5, 'puff_L' if x > 0 else 'puff_R': .5}, seed=60 + x, n=5, wild=.13, tines=2)
        fire.add(ball((0, 3.06, .03), .062), SPARK, 'cloud', .02)
        fire.paint(ball((0, 3.06, .05), .05), WARM, .03)
        gold(fire)
    bolt(fire, V(0, mid[1], -.28 * B), V(0, mid[1], .22 * B), .020 * k, 'bolt', seed=5, n=3, wild=.10) if age == 1 else bolt(fire, V(0, mid[1] + g.h * .1, -.40 * B), V(0, mid[1] + g.h * .1, .34 * B), .024 * k, 'bolt', seed=5, n=5, wild=.10)
    gold(fire)
    sh.append(fire)
    return Character('creature-' + g.name, r, sh, moves(r, g, sh), scale=1.0, lift=-.6, size=k, extras={'walkMps': g.mps[0], 'runMps': g.mps[1]})


def hold3(stem, u):
    """Which of a chain's three joints hold a point u of the way down it."""
    q = u * 3
    i = min(int(q), 2)
    return {f'{stem}{i}': 1 - q % 1, f'{stem}{i + 1}': q % 1} if i < 2 else {f'{stem}2': 1.0}


def frilled(shell, Q, wide, k, phase, hold):
    """A ribbon down Q, thin and ruffled along both edges, seen from either side."""
    n = len(Q)
    across, rows = np.array([-1, -.5, 0, .5, 1.0]), []
    for i, q in enumerate(Q):
        u = i / (n - 1)
        a = .9 * u + phase
        x, z = V(np.cos(a), 0, np.sin(a)), V(-np.sin(a), 0, np.cos(a))
        w = wide * (1 - .80 * u) * min(1, .45 + u * 4)
        wavy = np.sin(i * 1.9 + np.array([0, 0, 0, 1.6, 1.6])) * across ** 2 * w * .55
        rows.append(q + np.outer(across * w, x) + np.outer(wavy, z))
    G = np.array(rows)
    N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    m = len(across)
    c = np.stack([srgb(h) for h in (LIGHT, FRILL, '#FF9AD5', FRILL, LIGHT)])
    for way in (1, -1):
        base = sum(map(len, shell.v))
        for i in range(n):
            shell.v.append(G[i] + N[i] * .002 * k * way), shell.n.append(N[i] * way), shell.c.append(c), shell.b.append(hold(i / (n - 1)))
        for i in range(n - 1):
            for j in range(m - 1):
                p = base + i * m + j
                for tri in ((p, p + m, p + m + 1), (p, p + m + 1, p + 1)):
                    shell.t.append(list(tri if way > 0 else tri[::-1]))
    shell.tree = None


def gold(shell):
    """The other line's blue strokes, in this one's colour."""
    from _coil import BOLT
    swap = {tuple(srgb(BOLT)): srgb(SPARK), tuple(srgb(HOT)): srgb(WARM)}
    shell.ops = [(*o[:3], swap.get(tuple(o[3]), o[3]), o[4]) for o in shell.ops]
    shell.paints = [(p, swap.get(tuple(c), c), f, s) for p, c, f, s in shell.paints]


def moves(r, g, sh):
    k, B = g.size, g.B
    threads = [n for n in r.names if n.startswith('thread') and n.endswith('_0')]
    arms = [n for n in r.names if n.startswith('arm') and n.endswith('_0')]
    big = g.hover

    def base(t=0.0, y=0.0):
        return Pose(r).move('body', 0, big + y, 0)

    def pulse(p, q):
        """The lip drawn in and down by q (1: shut, below 0: flung wide)."""
        for i in range(RIMS):
            a = 2 * np.pi * i / RIMS
            d = V(np.sin(a), 0, np.cos(a))
            p.move(f'rim{i}', *(-d * .20 * B * q + V(0, -.07 * B * q, 0)))
            p.R[r.i(f'rim{i}')] = turn(np.cross([0, 1.0, 0], d), 16 * q)
        return p

    def trail(p, back=0.0, sway=0.0, t=0.0, side=0.0):
        """Tendrils and arms swept behind by so many degrees, a wave running down them."""
        for m, n in enumerate(threads + arms):
            for j in range(3):
                a = back * (.55, .30, .15)[j]
                p.rot(n[:-1] + str(j), a + sway * wave(t, 1, -.16 * j + .23 * m), 0, side * (.5, .3, .2)[j] + sway * .7 * wave(t, 1, -.16 * j + .37 * m + .2))
        return p

    def lids(p, shut=0.0, smile=0.0):
        return eyelids(p, LOOK, max(shut, .20 * (k > 1.2) * (1 - smile)), smile, 141, 128)      # the grown one looks down from under its brow

    def beat(t, n=1, ph=0.0):
        """Shut quickly, let go slowly."""
        q = (t * n + ph) % 1
        return keys(q, (0, 0), (.28, 1, ease), (1, 0, ease))

    def idle(t):
        q = beat(t, 2)
        p = base(y=.035 * k * np.sin(4 * np.pi * (t - .16)) + .012 * k * wave(t, 1))
        pulse(p, .75 * q - .1)
        tilt = keys(t, (.45, 0), (.54, 1), (.72, 1), (.80, 0))
        p.rot('body', 2 * wave(t, 1, .1), 0, 4 * wave(t, 1)).rot('head', 2 * wave(t, 2, .2), 9 * wave(t, 1, .1), 12 * tilt)
        p.rot('clap', 7 * wave(t, 2, .1), 0, 9 * wave(t, 2, .35))
        p.move('cloud', 0, .012 * k * wave(t, 2, .30), 0).sym('puff', 0, 0, 3 * wave(t, 2, .4))
        trail(p, 0, 8, t)
        return lids(p, max(keys(t, (.24, 0), (.26, 1), (.275, 1), (.30, 0)), keys(t, (.84, 0), (.86, 1), (.875, 1), (.90, 0))))

    def walk(t):
        q = beat(t)
        p = base(y=.05 * k * np.sin(2 * np.pi * (t - .18)))
        pulse(p, q - .15).rot('body', 12 + 5 * wave(t, 1, .1), 0, 4 * wave(t, 1, .3)).rot('head', -7 + 3 * wave(t, 1, .3))
        p.rot('clap', 14 * wave(t, 1, .2)).move('cloud', 0, .012 * k * wave(t, 1, .4), -.02 * k * q)
        return lids(trail(p, 22 + 12 * q, 7, t))

    def run(t):
        q = beat(t)
        p = base(y=.07 * k * np.sin(2 * np.pi * (t - .18)))
        pulse(p, 1.15 * q - .2).rot('body', 36 + 9 * wave(t, 1, .1), 0, 3 * wave(t, 1, .3)).rot('head', -20 + 4 * wave(t, 1, .3)).move('body', 0, 0, .05 * k * q)
        p.rot('clap', 24 + 14 * wave(t, 1, .2)).move('cloud', 0, .015 * k * wave(t, 1, .4), -.05 * k)
        return lids(trail(p, 34 + 22 * q, 9, t))

    def windup(t):
        e = ease_out(t)
        p = base(y=.16 * k * e)
        shake = np.sin(46 * t) * e
        pulse(p, 1.0 * e).rot('body', -24 * e, 0, 2.5 * shake).rot('head', 8 * e).rot('clap', 30 * e)
        p.move('cloud', .006 * k * shake, -.03 * k * e, 0).sym('puff', 0, 0, -8 * e)
        return lids(trail(p, -16 * e, 4, t * 2), .25 * e)

    def strike(t):
        """It rings: swung forward like a bell, the lip flung wide, and the bolt out of its heart."""
        c = keys(t, (0, 1), (.13, -.95, ease_out), (.34, .55), (.55, -.30), (.78, .12), (1, 0))
        out = keys(t, (0, 1), (.13, -1.0, ease_out), (.40, .25), (.62, -.12), (1, 0))
        p = base(y=keys(t, (0, .16), (.13, -.06, ease_out), (.5, .03), (1, 0)) * k)
        p.move('body', 0, 0, keys(t, (0, 0), (.14, .26, ease_out), (.35, .22), (1, 0)) * k)
        pulse(p, out).rot('body', -24 * c).rot('head', 8 * c).rot('clap', -42 * keys(t, (0, -.7), (.10, 1, ease_out), (.32, -.8), (.55, .5), (1, 0)))
        p.move('cloud', 0, .03 * k * -c, 0).sym('puff', 0, 0, 10 * -c)
        fly = keys(t, (0, 0), (.08, .25), (.18, 1, ease_out), (.36, 1.1), (.46, 0, ease_in), (1, 0))
        p.move('bolt', 0, 0, (B * .85 + .42 * k) * fly)
        return lids(trail(p, 34 * -c, 5, t), .2 * max(0, c))

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.5, .45), (1, 0, ease))
        p = base(y=.05 * k * e)
        p.move('body', 0, 0, -.13 * k * e)
        pulse(p, .8 * e).rot('body', -24 * e, 14 * e, 13 * e).rot('head', 0, 0, 7 * e).rot('clap', -30 * e)
        return lids(trail(p, 26 * e, 0), .96 * e)

    def fallen(t):
        a = keys(t, (0, 0), (.62, 1, ease_in), (.74, .90), (.86, 1), (1, 1))
        p = base(y=0)
        p.rot('body', 9 * a, 0, 17 * a).rot('head', 5 * a, 0, 7 * a)
        pulse(p, -.95 * a)
        p.rot('cloud', 6 * a, 0, 11 * a).move('cloud', -.05 * k * a, -.035 * k * a, .02 * k * a).sym('puff', 0, 0, -15 * a).rot('clap', 0, 0, -20 * a)
        return lids(p, keys(t, (.2, 0), (.6, 1), (1, 1))), a

    def splay(p):
        """What hangs meets the ground and runs out along it."""
        for m, n in enumerate(threads + arms):
            q = r.at(n)
            o = V(q[0], 0, q[2]) / np.hypot(q[0], q[2]) if n in threads else V((-1) ** m * .5, 0, .85)
            for j in range(3):
                name = n[:-1] + str(j)
                Rp, x = p.world(name)
                seg = np.linalg.norm(r.at(n[:-1] + '1') - q)
                bend = np.degrees(np.arccos(np.clip((x[1] - .048 * k) / seg, 0, 1)))
                o = turn([0, 1.0, 0], (-1) ** m * 13 * (j > 0)) @ o
                i = r.i(name)
                p.R[i] = (Rp @ p.R[i].T).T @ turn(np.cross([0, -1.0, 0], o), bend)
        return p
    # What it comes to rest on, asked of the clay itself.
    spots = []
    for s in sh:
        if s.name == 'cloud':
            for o in s.ops:
                if o[0] == 'add' and o[1].radius < 3 * B:
                    b_ = o[4] if isinstance(o[4], str) else max(o[4], key=o[4].get)
                    spots.append((b_, o[1].centre, o[1].radius * .95))
    for i in range(RIMS * 2):
        a = np.pi * i / RIMS
        spots.append((f'rim{i // 2}', V(B * 1.05 * np.sin(a), g.y, B * 1.05 * np.cos(a)), 0))

    def death(t):
        """The storm goes out of it: it drops, its lip spreads on the ground, and the cloud slumps over it like a pillow."""
        p, a = fallen(t)
        world = {n: p.world(n) for n in {b for b, *_ in spots}}
        low = min((R_ @ (q - r.at(b)) + x)[1] - w for b, q, w in spots for R_, x in (world[b],))
        down = keys(t, (0, 0), (.10, -.10), (.66, 1, ease_in), (1, 1))
        return splay(p.move('body', 0, -low * down, 0))

    def joy(t):
        """A whirl on the spot, ringing, its eyes shut with pleasure."""
        q = beat(t, 2)
        p = base(y=.09 * k * np.sin(4 * np.pi * (t - .12)))
        pulse(p, 1.1 * q - .45).rot('body', 0, 0, 15 * wave(t, 1)).rot('head', -5 + 5 * wave(t, 2), 0, 10 * wave(t, 1, -.12))
        p.R[r.i('body')] = p.R[r.i('body')] @ rot(0, 28 * wave(t, 1, .25), 0)
        p.rot('clap', 0, 0, -34 * wave(t, 2, .1)).move('cloud', 0, .022 * k * wave(t, 2, .3), 0).sym('puff', 0, 0, 8 * wave(t, 2, .35))
        return lids(trail(p, 0, 17, t), 0, 1)

    # How far it can come down before what hangs from it lies on the ground.
    SINK = max(.04 * k, big + min(r.at(n[:-1] + '2')[1] for n in threads + arms) - .10 * k)

    def sleep(t):
        """Hung low, its ends on the ground, the lip slack; it lets itself down, and one slow pull lifts it again."""
        q = beat(t)
        p = base(y=-SINK + .035 * k * np.sin(2 * np.pi * (t - .20)))
        pulse(p, .55 * q - .30).rot('body', 7 + 1.5 * wave(t, 1, .1), 0, 6).rot('head', 9 + 1.5 * wave(t, 1, .3), 0, 6).rot('clap', -5, 0, -5 + 2 * wave(t, 1, .3))
        p.move('cloud', 0, (-.012 + .010 * wave(t, 1, .2)) * k, .010 * k).sym('puff', 0, 0, -5 + 2 * wave(t, 1, .3))
        return lids(trail(p, 4, 3, t), 1)

    def graze(t):
        """It fishes: over the grass by its own arms' length, looking down between them, and draws them up one after another."""
        q = beat(t, 2)
        p = base(y=-.45 * SINK + .02 * k * wave(t, 2, -.1))
        pulse(p, .45 * q - .15).rot('body', 13 + 2 * wave(t, 1), 0, 4 * wave(t, 1, .2)).rot('head', 13 + 2 * wave(t, 2), 12 * wave(t, 1, .1), 0).rot('clap', -9 + 3 * wave(t, 2))
        trail(p, -10, 6, t)
        for m, n in enumerate(threads + arms):
            up = max(0, wave(t, 1, .31 * m)) ** 2
            for j in range(3):
                p.rot(n[:-1] + str(j), -(6, 26, 40)[j] * up)
        return lids(p, .22)
    return [bake(r, 'idle', 3.6, idle, True), bake(r, 'walk', 1.2, walk, True), bake(r, 'run', .66, run, True), bake(r, 'windup', .5, windup),
            bake(r, 'strike', .6, strike), bake(r, 'hit', .4, hit), bake(r, 'death', 1.0, death), bake(r, 'joy', 1.2, joy, True),
            bake(r, 'sleep', 5.2, sleep, True), bake(r, 'graze', 5.6, graze, True)]
