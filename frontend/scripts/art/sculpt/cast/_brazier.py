"""The Brazier line: a lamb with coals for horn buds, a young ram that carries a burning coal in each iron horn, and the great ram
whose horns end in bowls of standing flame. Ash-pale wool that is warm at the root, a soot face, a fleece of rust at the throat."""
from types import SimpleNamespace as NS

import matter
import numpy as np

from _ember import _smax, FIRE, GOLD, HOT, LAVA, Kin, blink, blinks, boulder, eyes, lay, onto, tongue, unit
from build import Character
from fur import Fur
from rig import bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, bezier, both, cone, curve, ell, noise, plane, rot, srgb, torus, without

WOOL, ROOT, RUST, RUST2 = '#FFF1DC', '#F0A878', '#E2622A', '#FF9A48'
SOOT, MUZZLE, NOSE, INNER = '#8C6C76', '#C9A6A4', '#F48F88', '#F8A48C'
HORN, HORN2, BRONZE, GILT = '#7E5F52', '#B08A6C', '#C98A4A', '#FFD07A'
HOOF, COAL, MAW, TONGUE = '#5A4C5E', '#5E4A50', '#6A2436', '#FF9A98'
IRIS, DEEP = '#FFB728', '#C2500E'
DEPTH = .30
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
MATTER = {WOOL: 'wool', ROOT: 'wool', RUST: 'fur', RUST2: 'fur', SOOT: 'down', MUZZLE: 'down', NOSE: 'skin', INNER: 'skin', HORN: 'bone', HORN2: 'bone',
          BRONZE: 'metal', GILT: 'metal', HOOF: 'chitin', COAL: 'stone', MAW: 'flesh', TONGUE: 'flesh', IRIS: 'smooth', DEEP: 'smooth',
          '#2A1420': 'smooth', '#140A12': 'smooth', '#FFFFFF': 'smooth', '*': 'down'}


def grain(p):
    """Wool lies in curls: the way of the strands turns about every few centimetres."""
    q = .085
    a, b, c = (noise(p, q, s) for s in (31, 32, 33))
    return np.stack([a, b - .25, c], 1) * 3


def stage(n):
    if n == 1:
        return NS(n=1, H=.205, C=V(0, .655, .300), hips=(0, .440, -.215), spine=(0, .450, -.080), chest=(0, .455, .060), neck=(0, .520, .150), head=(0, .585, .215), tail=[(0, .500, -.345)],
                  arm=(.105, .380, .080), fore=(.110, .230, .062), hand=(.112, .060, .090), thigh=(.105, .400, -.215), shin=(.118, .280, -.165), hock=(.115, .165, -.250), foot=(.115, .056, -.215),
                  body=((0, .455, -.085), (.178, .165, .235)), limb=(.056, .043, .038), hoof=.050, puff=.074, count=64, size=.6, eye=.40, walk=(1.1, .50, .60), run=(3.2, .36, .28), voxel=.0062)
    if n == 2:
        return NS(n=2, H=.160, C=V(0, 1.030, .575), hips=(0, .745, -.355), spine=(0, .760, -.130), chest=(0, .765, .115), neck=(0, .860, .310), head=(0, .945, .455), tail=[(0, .860, -.590)],
                  arm=(.165, .640, .170), fore=(.170, .390, .135), hand=(.170, .085, .180), thigh=(.160, .680, -.365), shin=(.180, .480, -.270), hock=(.175, .285, -.420), foot=(.175, .080, -.355),
                  body=((0, .765, -.125), (.262, .248, .415)), limb=(.088, .064, .053), hoof=.068, puff=.108, count=78, size=.9, eye=.335, walk=(1.3, .66, .62), run=(4.2, .44, .28), voxel=.0088)
    return NS(n=3, H=.215, C=V(0, 1.640, .830), hips=(0, 1.140, -.560), spine=(0, 1.170, -.200), chest=(0, 1.190, .190), neck=(0, 1.350, .480), head=(0, 1.500, .680), tail=[(0, 1.300, -.900)],
              arm=(.250, 1.000, .270), fore=(.255, .600, .210), hand=(.255, .125, .285), thigh=(.240, 1.050, -.570), shin=(.270, .740, -.420), hock=(.262, .440, -.650), foot=(.262, .120, -.550),
              body=((0, 1.180, -.190), (.400, .380, .640)), limb=(.138, .092, .070), hoof=.095, puff=.128, count=150, size=1.5, eye=.285, walk=(1.4, .92, .64), run=(4.5, .58, .30), voxel=.0135)


def balls(c, r, n, R=None, top=-1.0, seed=1):
    """n places spread evenly over an ellipsoid, and the way out there."""
    i = np.arange(n) + .5
    y, a = 1 - 2 * i / n, np.pi * (1 + 5 ** .5) * i + seed
    q = np.sqrt(1 - y * y)
    d = np.stack([q * np.cos(a), y, q * np.sin(a)], 1)
    d = d[d[:, 1] > top]
    R = np.eye(3) if R is None else R
    return V(c) + (d * V(r)) @ R.T, (d / V(r)) @ R.T


def crimp(p, r):
    """0 in the creases of the wool, 1 on its ringlets."""
    q = p + r * .30 * np.stack([noise(p, r * .55, k) for k in (41, 42, 43)], 1)
    return np.clip(np.abs(noise(q, r * .40, 44)) * 2.6, 0, 1) ** .7


# Wool is a material of this line's own: ringlets in the light, warm in their creases.
matter.TABLE['wool'] = (lambda S: .0075 * S.k * (crimp(S.p, .15 * S.k) - .55), .0045, (.80, .95), 0.0, .03, (1.0, .74, .60))


class Fleece(Shell):
    """Curls that are warm where they meet: `root` is painted by how deep between two of them a point lies."""
    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        D = np.partition(np.stack([o[1](p) for o in self.ops[self.plain:] if o[0] == 'add'], 1), 2, axis=1)
        t = np.clip(1 - (D[:, 1] - D[:, 0]) / (self.curl * .36), 0, 1) * .55 + np.clip(1 - (D[:, 2] - D[:, 0]) / (self.curl * .50), 0, 1) * .55
        t = np.clip(t, 0, 1)[:, None] ** 1.3
        return c * (1 - t) + self.root * t, W


def wool(sh, name, under, spots, radius, bone, voxel, tris, seed=1, soft=.06, col=WOOL, root=ROOT):
    """A fleece: round curls crowded over the forms `under`, pale outside and warm where they meet."""
    s = Fleece(name, voxel, tris, soft=soft, edge=radius * .12, ao=.55)
    s.curl, s.root, s.plain = radius, srgb(root), len(under)
    rng = np.random.default_rng(seed)
    for u in under:
        s.add(u, col, bone(u.centre), radius * .5)
    for p in spots:
        q = radius * rng.uniform(.78, 1.22)
        w = p + rng.normal(0, .16, 3) * radius
        s.add(ball(w, q), col, bone(w), radius * .16)
    sh.append(s)
    return s


def cinders(sh, fleece, under, bone, radius, share):
    """The fire under the ash: it shows at the bottom of the folds where three curls meet, here and there."""
    g = Shell('cinders', radius * .085, 1300, 'glow', soft=fleece.soft, ao=0)
    for u in under:
        g.add(u, GOLD, bone(u.centre), radius * .5)
    curls = [o[1] for o in fleece.ops[fleece.plain:]]

    def field(p):
        d = fleece.field(p)
        out = np.maximum(np.abs(d) - .0, radius * .2)
        at = np.abs(d) < radius * .5
        if at.any():
            q = p[at]
            D = np.partition(np.stack([c(q) for c in curls], 1), 2, axis=1)
            fold = (D[:, 2] - D[:, 0]) - radius * share * np.clip(1.1 + 1.6 * noise(q, radius * 3.2, 6), 0, 1.6)
            out[at] = _smax([d[at] - radius * .035, -radius * .20 - d[at], fold * .6], radius * .04)
        return out
    g.field, g.bounds = field, fleece.bounds
    g.paint(Prim(lambda p: -noise(p, radius * 1.4, 6) * radius, (0, 0, 0), 99.0), FIRE, radius * .5)
    sh.append(g)


def ram(n):
    S = stage(n)
    H, C, sh = S.H, S.C, []
    m = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731

    def extra(r):
        if n == 1:
            r.chain('bib', 'chest', [(0, .45, .24)], (.40, .28, 3))
        else:
            r.chain('bib', 'neck', [V(S.neck) + V(0, -.20, .55) * S.body[1][2] * .5, V(S.neck) + V(0, -.62, .52) * S.body[1][2] * .5], (.36, .28, 4))
        for s in 'LR' if n > 1 else '':
            x = 1 if s == 'L' else -1
            q = bowl_at(S, m)
            r.chain(f'fire{s}', 'head', [V(q) * V(x, 1, 1), V(q) * V(x, 1, 1) + V(0, H * .7, 0)])
    b = Kin('stag', S.hips, S.spine, S.chest, S.neck, S.head, S.arm, S.fore, S.hand, S.thigh, S.shin, S.hock, S.foot, jaw=m(0, -.38, .10), ear=m(.86, .20, -.12), tail=S.tail, extra=extra)
    r, A = b.rig, b.rig.at
    r.springs += [('ear_L', .5, .25, 1.0), ('ear_R', .5, .25, 1.0), ('tail0', .5, .2, 1.0)]

    # --- Legs, soot to the hoof.
    legs = Shell('legs', S.limb[2] / 5.5, 1500, soft=S.limb[0] * .7, edge=S.limb[2] * .3)
    a, f, w = S.limb
    legs.add(cone(A('arm_L'), A('fore_L'), a, f), SOOT, 'arm_L', a * .5, sym=True)
    legs.add(cone(A('fore_L'), A('hand_L'), f, w), SOOT, 'fore_L', f * .5, sym=True)
    legs.add(ball(A('fore_L') + V(0, 0, f * .2), f * 1.10), SOOT, 'fore_L', f * .5, sym=True)
    legs.add(cone(A('thigh_L'), A('shin_L'), a * 1.35, f * 1.10), SOOT, 'thigh_L', a * .5, sym=True)
    legs.add(cone(A('shin_L'), A('hock_L'), f * 1.10, w * 1.05), SOOT, 'shin_L', f * .5, sym=True)
    legs.add(cone(A('hock_L'), A('foot_L'), w * 1.10, w), SOOT, 'hock_L', f * .4, sym=True)
    sh.append(legs)
    q = S.hoof
    hoof, cleft = Shell('hooves', q / 8, 900), Shell('clefts', q / 9, 260, 'glow', ao=0)
    for bone in ('hand_L', 'foot_L'):
        c = A(bone) * [1, 0, 1]
        for x in (.50, -.50):
            hoof.add(cone(c + q * V(x * .85, 1.15, -.12), c + q * V(x * 1.12, .34, .30), q * .60, q * .62), HOOF, bone, q * .06, sym=True)
        hoof.paint(plane(c + V(0, q * 1.10, 0), (0, -1, 0)), SOOT, q * .3)
        cleft.add(cone(c + q * V(0, 1.02, .42), c + q * V(0, .30, .72), q * .15, q * .19), GOLD, bone, 0, sym=True)
    hoof.keep(plane((0, .002, 0), (0, -1, 0)), .004)
    sh += [hoof, cleft]

    # --- The fleece.
    c, e = V(S.body[0]), V(S.body[1])
    trunk = [('hips', S.hips), ('spine', S.spine), ('chest', S.chest)]

    def on(p):
        z = p[2]
        zs = [t[1][2] for t in trunk]
        if z <= zs[0]:
            return 'hips'
        if z >= zs[2]:
            return 'chest'
        i = 0 if z < zs[1] else 1
        u = float(ease((z - zs[i]) / (zs[i + 1] - zs[i])))
        return {trunk[i][0]: 1 - u, trunk[i + 1][0]: u}
    under = [ell(c, e), ell(V(S.chest) + V(0, .02, .06) * e[2] / .2, e * V(.96, 1.06, .62)), ell(V(S.hips) + V(0, .02, -.02), e * V(.98, 1.0, .60))]
    p, _ = balls(c, e * V(1.02, 1.02, 1.08), S.count, top=-.80, seed=n)
    lift = np.where(p[:, 2:] > c[2] + e[2] * .5, .10 * e[1], 0)   # the shoulders stand a little higher
    wool(sh, 'fleece', under, p + lift * V(0, 1, 0), S.puff, on, S.voxel, 4200, n, soft=e[2] * .22)
    if n > 1:
        cinders(sh, sh[-1], under, on, S.puff, {2: .13, 3: .20}[n])
    # Thighs and shoulders wear it too, down to the knee.
    pants = Shell('pants', S.voxel * .9, 1300, soft=a * .8, edge=.006, ao=.6)
    for bone, end in (('arm_L', 'fore_L'), ('thigh_L', 'shin_L')):
        o, g = A(bone), A(end)
        rng = np.random.default_rng(4)
        for i, (u, ang) in enumerate(((.05, 20), (.10, 110), (.10, -70), (.45, 60), (.45, 160), (.48, -40), (.80, 100), (.82, -10), (.80, 210))):
            q_ = a * (1.25 - .45 * u) * rng.uniform(.85, 1.1)
            k = o + (g - o) * u + V(np.sin(np.radians(ang)), 0, np.cos(np.radians(ang))) * a * (.62 - .25 * u)
            pants.add(ball(k, q_), WOOL if u < .7 else ROOT, bone, q_ * .2, sym=True)
    sh.append(pants)
    # Neck.
    na, nb = V(S.neck), V(S.head)
    nk = [cone(V(S.chest) + V(0, e[1] * .25, e[2] * .30), nb + V(0, -H * .1, -H * .25), e[0] * .80, H * .90)]
    P = []
    for i, u in enumerate(np.linspace(.15, .85, 3 if n > 1 else 2)):
        o = nk[0].centre + (nb - nk[0].centre) * (u * 2 - 1)
        rr = e[0] * .80 + (H * .9 - e[0] * .80) * u
        ax = unit(nb - na)
        x, y = V(1, 0, 0), unit(np.cross(ax, (1, 0, 0)))
        for a_ in np.arange(8) * 45 + 22 * i:
            P.append(o + (x * np.cos(np.radians(a_)) + y * np.sin(np.radians(a_))) * rr)
    wool(sh, 'scruff', nk, P, S.puff * .88, lambda p: 'neck', S.voxel, 1500, 7)
    t = V(S.tail[0])
    wool(sh, 'tail', [ball(t + V(0, 0, -S.puff * .2), S.puff * .75)], [t + S.puff * V(*d) for d in ((0, .3, -.7), (.5, 0, -.4), (-.5, .05, -.4), (0, -.5, -.6))], S.puff * .62, lambda p: 'tail0', S.voxel * .8, 300, 3)

    face(S, m, sh, r)
    bib(S, sh, r, e)
    coats(S, sh)
    horns(S, m, sh, r)
    return Character(f'creature-{("coalkid", "braziram", "pyrehorn")[n - 1]}', r, sh, moves(b, S), lift=-.6, size=S.size, extras={'walkMps': S.walk[0], 'runMps': S.run[0]})


def face(S, m, sh, r):
    H, n = S.H, S.n
    long = (.98, 1.42, 1.62)[n - 1]                    # how far the muzzle reaches
    drop = (.40, .56, .60)[n - 1]
    h = Shell('head', H * .038, 2300, soft=.10 * H, edge=.05 * H, ao=.75)
    h.add(ell(m(0, .05, 0), H * V(.94, .92, .94)), SOOT, 'head', 0)
    h.add(cone(m(0, -.12, .45), m(0, -drop, long), H * .66, H * .47, flat=((0, 1, 0), .92)), SOOT, 'head', H * .34)
    h.add(ell(m(.50, -.28, .30), H * V(.44, .46, .52)), SOOT, 'head', H * .26, sym=True)
    if n > 1:
        h.add(cone(m(.28, .40, .74), m(.78, .34, .42), H * .15, H * .14), SOOT, 'head', H * .16, sym=True)   # a brow
        h.add(cone(m(0, .30, .80), m(0, -drop + .34, long + .02), H * .24, H * .20), SOOT, 'head', H * .22)  # a ram's bridge
    h.paint(ell(m(0, -drop - .10, long + .10), H * V(.68, .46, .62)), MUZZLE, H * .28)
    h.paint(ell(m(.60, -.36, .66), H * V(.24, .15, .26)), INNER, H * .20, .55, sym=True)                      # a warm cheek
    # A smile, and the split under the nose.
    lip = [m(x, -drop - .17 + .62 * abs(x) ** 1.8, long + .44 - 1.0 * abs(x) ** 1.8) for x in (-.56, -.28, 0, .28, .56)]
    h.cut(curve([p + V(0, 0, H * .02) for p in lip], (H * .016, H * .042, H * .042, H * .042, H * .016), 8), H * .03, MAW)
    j = Shell('jaw', H * .040, 500, soft=.05 * H, edge=.05 * H, ao=.6)
    j.add(cone(m(0, -.44, .40), m(0, -drop - .26, long - .02), H * .38, H * .31, flat=((0, 1, 0), .80)), MUZZLE, 'jaw', 0)
    nose = Shell('nose', H * .030, 360, ao=.4)
    y0, z0 = -drop + .13, long + .43
    nose.add(ell(m(0, y0, z0), H * V(.20, .125, .10), rot(-24)), NOSE, 'head', 0)
    nose.add(ell(m(0, y0 - .12, z0 + .01), H * V(.075, .12, .07)), NOSE, 'head', H * .06)
    nose.cut(ell(m(.115, y0 - .01, z0 + .085), H * V(.055, .030, .06), rot(0, 0, 28)), H * .02, MAW, sym=True)
    sh += [h, j, nose]
    E = {1: m(.60, .06, .58), 2: m(.60, .10, .58), 3: m(.62, .12, .56)}[n]
    eyes(sh, r, E, (.62, .06, .80) if n == 1 else (.70, .04, .74), H * S.eye, SOOT, iris=IRIS, deep=DEEP, open_=.42 if n == 1 else .48)
    # Ears: long leaves that hang a little.
    ear = Shell('ears', H * .040, 900, soft=.03, edge=.05 * H)
    L = (1.15, 1.05, 1.0)[n - 1]
    a = m(.80, .22, -.12)
    d1, d2 = V(.62, -.02, -.12) * H * L, V(.42, -.44, .02) * H * L
    fl = ((.25, .55, .75), .42)
    ear.add(cone(a, a + d1, H * .17, H * .27, flat=fl), SOOT, 'ear_L', 0, sym=True)
    ear.add(cone(a + d1, a + d1 + d2, H * .27, H * .10, flat=fl), SOOT, 'ear_L', H * .1, sym=True)
    ear.cut(cone(a + d1 * .55 + H * V(.02, .03, .16), a + d1 + d2 * .75 + H * V(0, .03, .13), H * .15, H * .12, flat=fl), H * .05, INNER, sym=True)
    sh.append(ear)
    # The cap of curls.
    spots = [m(x, y, z) for x, y, z in ((0, .98, .22), (.36, .92, .16), (-.36, .92, .14), (.18, 1.10, -.12), (-.20, 1.08, -.10), (.55, .74, -.18), (-.55, .74, -.18), (0, .92, -.50), (.42, .66, -.62), (-.42, .66, -.62), (0, .40, -.92),
                                        (.62, .20, -.66), (-.62, .20, -.66))]
    wool(sh, 'cap', [ell(m(0, .50, -.30), H * V(.80, .62, .66))], spots, H * .30, lambda p: 'head', H * .045, 1100, 5)


def coats(S, sh):
    """Fuzz over the curls, so the fleece is soft at its edge, and long hair at the throat."""
    by = {s.name: s for s in sh}
    curl = lambda p, w: grain(p)  # noqa: E731
    pale = lambda c: np.clip(c * 1.10 + .03, 0, 1)  # noqa: E731
    k = {1: .80, 2: .28, 3: .70}[S.n]
    for i, (n, count, ln) in enumerate((('fleece', 820, .52), ('scruff', 260, .50), ('pants', 220, .46), ('cap', 190, .44), ('tail', 50, .5))):
        sh.append(Fur(n + ' fuzz', by[n], int(count * k), lambda p, w, ln=ln: S.puff * ln + 0 * p[:, 0], curl, width=.80, lift=10, droop=15, seed=i + 1, tip=pale))
    down = lambda p, w: np.stack([.25 * np.sign(p[:, 0]) * np.clip(np.abs(p[:, 0]) / .05, 0, 1), -1 + 0 * p[:, 0], .10 + 0 * p[:, 0]], 1)  # noqa: E731
    sh.append(Fur('beard', by['bib'], {1: 90, 2: 270, 3: 700}[S.n], lambda p, w: S.puff * {1: .75, 2: .95, 3: 1.2}[S.n] + 0 * p[:, 0], down, width=.50, lift=20, droop=18, seed=9, tip=lambda c: np.clip(c * [1.1, 1.7, 1.5] + [.05, .06, .0], 0, 1)))


def bib(S, sh, r, e):
    """The fleece at the throat, rust red, its ends lit like a grate."""
    n, H = S.n, S.H
    s = Shell('bib', S.voxel * .95, 1700 if n > 1 else 500, soft=H * .3, edge=H * .06, ao=.5)
    if n == 1:
        o = V(0, .430, .285)
        for x, y, z, q in ((0, 0, 0, .066), (.062, .022, -.016, .056), (-.062, .020, -.016, .056), (.032, -.046, .000, .052), (-.034, -.048, .000, .050), (0, -.092, -.010, .040)):
            s.add(ball(o + V(x, y, z), q), RUST, {'bib0': .7, 'chest': .3}, .012)
            s.paint(ball(o + V(x, y - q * .5, z + q * .7), q * .5), RUST2, q * .5)
        sh.append(s)
        return
    rng = np.random.default_rng(6)
    c, L = V(S.neck), e[2]
    for row, (dy, z, ln, wd, cnt, sp) in enumerate(((-.62, .42, .50, .150, 5, .78), (-.36, .60, .56, .150, 6, .86), (-.02, .66, .50, .135, 6, .84), (.24, .58, .42, .12, 5, .74))):
        for i in range(cnt):
            u = (i / (cnt - 1) - .5) * 2
            x = u * e[0] * sp * (1.0 if row else .8)
            a = c + V(x, dy * L * .55 - .06 * L * u * u, (z - .34 * u * u) * L)
            q = ln * L * rng.uniform(.85, 1.15) * (1.15 - .30 * abs(u))
            b_ = a + V(x * .10, -q * .50, L * .09)
            d = a + V(-x * .10 + rng.normal(0, .02) * L, -q, -L * .02)
            low = {0: {'bib1': .8, 'bib0': .2}, 1: {'bib0': .6, 'bib1': .4}, 2: {'bib0': .7, 'neck': .3}, 3: 'neck'}[row]
            s.add(curve([a, b_, d], (wd * L * .72, wd * L, wd * L * .62, wd * L * .10), 4, ((0, .2, 1), .7)), RUST, low, wd * L * .12)
            s.paint(ball(d, q * .28), RUST2, q * .42)
            s.paint(ball(d, q * .06), GILT, q * .22)
    sh.append(s)


def bowl_at(S, m):
    return m(2.16, .26, .34) if S.n == 2 else m(2.75, .62, .55)


def horns(S, m, sh, r):
    n, H = S.n, S.H
    if n == 1:
        s = Shell('buds', H * .036, 500, edge=.02 * H)
        g = Shell('coals', H * .034, 420, 'glow', ao=0, edge=.03 * H)
        for sx in (1, -1):
            a, d = m(sx * .40, .92, .20), unit((sx * .42, 1, .02))
            s.add(cone(a - d * H * .1, a + d * H * .20, H * .25, H * .22), HORN, 'head', H * .02)
            for u in (.06, .17):
                s.add(cone(a + d * H * (u - .02), a + d * H * (u + .02), H * .245, H * .24), HORN2, 'head', H * .04)
            g.add(boulder(a + d * H * .36, H * V(.25, .27, .25), lay(d), 5 + sx), GOLD, 'head', H * .02)
            g.paint(ball(a + d * H * .60 + V(-.3, 0, .6) * H * .1, H * .15), HOT, H * .16)
            g.paint(ball(a + d * H * .14, H * .18), LAVA, H * .16)
            g.paint(Prim(lambda p: -noise(p, H * .16, 8) * H * .2 + H * .05, a, 9.0), FIRE, H * .10)
        sh += [s, g]
        return
    B = V(bowl_at(S, m))
    if n == 2:
        way = [m(.34, .86, -.02), m(.62, 1.28, -.42), m(1.16, 1.14, -.98), m(1.62, .36, -1.16), m(1.80, -.48, -.86), m(1.96, -.72, -.28), m(2.10, -.38, .16), B]
        rad = np.array([.36, .37, .35, .31, .26, .21, .17, .15]) * H
    else:
        way = [m(.34, .84, -.06), m(.72, 1.36, -.50), m(1.42, 1.38, -1.02), m(2.02, .66, -1.14), m(2.24, -.30, -.70), m(2.36, -.72, -.02), m(2.58, -.40, .46), B]
        rad = np.array([.42, .44, .42, .37, .31, .25, .20, .17]) * H
    s = Shell('horns', H * .050, 3000, edge=.03 * H, soft=.1 * H)
    N = 44
    P = bezier(way, N)
    q = np.interp(np.linspace(0, 1, N + 1), np.linspace(0, 1, len(rad)), rad)
    for i in range(N):   # a ram's horn grows in rings
        ring = 1 + .085 * (1 if i % 2 else -1) * (1 - i / N * .5)
        s.add(cone(P[i], P[i + 1], q[i] * ring, q[i + 1] * (2 - ring)), HORN if i % 2 == 0 else HORN2, 'head', H * .02, sym=True)
    # A bowl of bronze at the tip, and the coal bed in it.
    w = H * (.66 if n == 2 else .78)
    bowl = Shell('bowls', w * .060, 1500, edge=.03 * w)
    up = V(0, 1, 0)
    o = B + up * w * .42
    cup = without(both(ell(o, w * V(1, .86, 1)), plane(o + up * w * .12, up)), ell(o + up * w * .22, w * V(.84, .80, .84)))
    bowl.add(cup, BRONZE, 'head', 0, sym=True)
    bowl.add(cone(B - up * w * .30, B - up * w * .05, w * .34, w * .40), BRONZE, 'head', w * .1, sym=True)
    bowl.add(torus(o + up * w * .12, w * .93, w * .095), GILT, 'head', w * .02, sym=True)
    bowl.add(torus(B - up * w * .30, w * .30, w * .08), GILT, 'head', w * .02, sym=True)
    for k in range(6):
        t = np.radians(k * 60 + 15)
        bowl.add(ball(o + w * V(np.cos(t) * .99, -.10, np.sin(t) * .99), w * .10), GILT, 'head', w * .03, sym=True)
    coal = Shell('coal', w * .058, 700)
    bed = Shell('embers', w * .06, 400, 'glow', ao=0)
    bed.add(ell(o + up * w * .02, w * V(.80, .16, .80)), GOLD, 'head', 0, sym=True)
    bed.paint(Prim(lambda p: -noise(p, w * .4, 3) * w * .3, (0, 0, 0), 99.0), HOT, w * .2)
    for k in range(7):
        t, d = np.radians(k * 60), 0 if k == 6 else .52
        coal.add(boulder(o + w * V(np.cos(t) * d, .15 + .10 * (k == 6), np.sin(t) * d), w * V(.24, .19, .23), rot(0, 40 * k, 0), 70 + k), COAL, 'head', w * .01, sym=True)
    sh += [s, bowl, bed, coal]
    f = Shell('flames', w * .055, 1900 if n == 3 else 1100, 'glow', ao=0, soft=.04, edge=.02 * w)
    tall = 1.45 if n == 2 else 2.75
    for sx, side in ((1, 'L'), (-1, 'R')):
        M = V(sx, 1, 1)
        for x, z, l, q_ in ((0, 0, 1.0, .40), (.36, .12, .62, .25), (-.30, .26, .70, .27), (-.12, -.36, .66, .26), (.24, -.28, .46, .20)):
            a = (o + w * V(x, .12, z)) * M
            v = w * tall * l
            c = V(-x * .30 * sx, 0, -z * .3) * w
            tongue(f, [a, a + V(.10 * sx * w, v * .34, 0) + c * .2, a + V(-.12 * sx * w, v * .68, -.06 * w) + c * .7, a + V(.06 * sx * w, v, -.12 * w) + c], w * V(q_ * .88, q_, q_ * .55, .02), [f'fire{side}0', f'fire{side}1'], 8, cols=(LAVA, FIRE, GOLD, HOT), k=w * .05)
    sh.append(f)


def moves(b, S):
    r, h, n = b.rig, b.h, S.n
    q = {1: 1.0, 2: .75, 3: .5}[n]

    def show(s, jaw=0.0, shut=0.0, ears=0.0, l=0.0, r_=0.0, fl=(0, 0, 0), wag=0.0, meta=(0, 0, 0, 0)):
        p = b.pose(s, meta).rot('jaw', jaw)
        p.rot('ear_L', 0, 0, ears + l).rot('ear_R', 0, 0, -ears - r_).rot('tail0', 0, wag, 0)
        if n > 1:
            for i, x in enumerate(('fireL', 'fireR')):  # flames never stand still, and trail behind a charge
                p.rot(x + '0', 6 * np.sin(6.283 * (fl[0] + .3 * i)) + fl[1], 0, 6 * np.sin(6.283 * (fl[0] + .35 + .4 * i)))
                p.rot(x + '1', 13 * np.sin(6.283 * (fl[0] - .2 + .3 * i)) + fl[1], 0, 12 * np.sin(6.283 * (fl[0] + .15 + .4 * i)))
                p.move(x + '0', y=S.H * (.05 * np.sin(6.283 * (2 * fl[0] + .2 * i)) + fl[2]))
        return blink(p, shut)

    def idle(t):
        s = b.rest()
        br = wave(t, 2)
        s.hips = V(.012 * h * wave(t, 1), .008 * h * br, 0)
        look = keys(t, (.30, 0), (.38, 1, ease), (.58, 1), (.66, 0, ease))
        b.nod(s, 'chest', x=-1.2 * br)
        b.nod(s, 'neck', x=-3 * look + 1.5 * br, y=7 * q * wave(t, 1, .1) + 9 * look)
        b.nod(s, 'head', x=1.5 * br, y=6 * wave(t, 1, .02), z=(15 if n == 1 else 7) * look)
        paw = np.clip((t - .74) / .2, 0, 1)
        u = np.sin(np.pi * paw)
        s.feet[1] = V(0, .10 * h * u, .12 * h * np.sin(2 * np.pi * paw))
        s.paws[1] = rot(35 * u)
        return show(s, 1 + 1.5 * br, blinks(t, .12, .16, .55), 3 * wave(t, 2), 24 * keys(t, (.20, 0), (.23, 1), (.29, 0)), 24 * keys(t, (.68, 0), (.71, 1), (.77, 0)), (4 * t, -3, 0), 14 * wave(t, 6) * keys(t, (.30, 0), (.36, 1), (.60, 0)))

    def walked(s, t):
        b.nod(s, 'hips', z=2.5 * wave(t, 1, .1), y=3 * wave(t, 1))
        b.nod(s, 'neck', x=3 * wave(t, 2, .05))
        b.nod(s, 'head', x=-2 * wave(t, 2, .05), z=3 * wave(t, 1))
        s.hips = s.hips + V(0, .012 * h * wave(t, 2, .1), 0)

    def ran(s, t):
        k = wave(t, 1, .20)
        b.nod(s, 'hips', x=7 * k)
        b.nod(s, 'chest', x=-8 * k)
        b.nod(s, 'neck', x=(2 if n == 1 else 13) + 6 * k)
        b.nod(s, 'head', x=-3 * k + (0 if n == 1 else 4))
        s.hips = s.hips + V(0, h * (.03 + .055 * wave(t, 1, .02)), 0)

    def live(fn, blow, ear, at=None, cyc=1):
        def g(t):
            p = fn(t)
            if n > 1:
                for i, x in enumerate(('fireL', 'fireR')):
                    p.rot(x + '0', blow * .5 + 6 * wave(t, 2 * cyc, .3 * i), 0, 6 * wave(t, cyc, .4 * i)).rot(x + '1', blow * .6 + 11 * wave(t, 2 * cyc, .3 * i - .2), 0, 10 * wave(t, cyc, .4 * i - .2))
            p.sym('ear', 0, 0, ear[0] + ear[1] * wave(t, 2 * cyc, .15))
            return blink(p, blinks(t, at, w=.05) if at else 0)
        return g
    w, ws, wd = S.walk
    v, vs, vd = S.run
    walk = live(b.gait('Walk', w, ws, wd, .13 * h, .35, [.02, .52, .77, .27], (0, 0), walked), -12, (0, 6), .3)
    run = live(b.gait('Gallop', v, vs, vd, .26 * h, .35, [.02, .12, .52, .62], (.10 * h, .02 * h), ran), -44, (14, 12))

    coil = b.rest()
    coil.hips = V(0, -.07 * h, -.16 * h)
    b.nod(coil, 'hips', x=5)
    b.nod(coil, 'neck', x=30)
    b.nod(coil, 'head', x=26)

    def windup(t):
        k = ease_out(t)
        s = b.blend(b.rest(), coil, k)
        paw = np.clip((t - .15) / .7, 0, 1)
        s.feet[1] = s.feet[1] + V(0, .14 * h * np.sin(np.pi * paw), -.16 * h * np.sin(np.pi * paw) * np.sin(2 * np.pi * paw))
        return show(s, 0, .30 * k, 18 * k, fl=(2 * t, 0, .15 * k), wag=10 * wave(t, 4) * k)

    def strike(t):
        """All of it behind the horns: up off the hind legs and into the target within a tenth of a second."""
        out = keys(t, (0, 0), (.16, 1, ease_out), (.36, .85), (1, 0, ease))
        up = keys(t, (.10, 0), (.30, 1, ease_out), (1, 0, ease))
        s = b.blend(coil, b.rest(), keys(t, (0, 0), (.45, .25), (1, 1)))
        s.hips = s.hips + V(0, .05 * h * np.sin(np.pi * min(1, t / .3)), .50 * h * out)
        b.nod(s, 'hips', x=8 * out - 10 * up)
        b.nod(s, 'neck', x=10 * out - 34 * up)
        b.nod(s, 'head', x=8 * out - 20 * up)
        for k in (0, 1):
            s.feet[k] = V(0, .26 * h * np.sin(np.pi * min(1, t / .24)), .52 * h * out)
        for k in (2, 3):
            s.feet[k] = V(0, .10 * h * np.sin(np.pi * np.clip((t - .12) / .3, 0, 1)), .22 * h * keys(t, (.1, 0), (.4, 1), (1, 0)))
        return show(s, 8 * up, .3 * (1 - up) * (t < .3), 18 - 26 * up, fl=(2 * t, -40 * out, .1))

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.45, .5), (1, 0))
        s = b.rest()
        s.hips = h * V(.04, -.05, -.14) * e
        b.nod(s, 'neck', x=-14 * e, y=15 * e)
        b.nod(s, 'head', x=-10 * e, y=6 * e, z=-12 * e)
        return show(s, 12 * e, e, -22 * e, fl=(t, 26 * e, -.12 * e))

    belly = S.body[0][1] - S.body[1][1] - S.puff * .55

    def faint(t):
        """It sways, kneels, and lies down with its chin on the ground and its eyes shut."""
        sway = keys(t, (0, 0), (.14, 1, ease_out), (.30, -.8), (.46, 0))
        kn = keys(t, (.16, 0), (.46, 1, ease_in), (1, 1))
        dn = keys(t, (.34, 0), (.66, 1, ease_in), (1, 1))
        hd = keys(t, (.50, 0), (.80, 1, ease_in), (1, 1))
        s = b.rest()
        s.hips = V(.05 * h * sway, -belly * dn, -.05 * h * dn)
        b.nod(s, 'hips', x=14 * (kn - dn), z=6 * sway + 9 * dn)
        b.nod(s, 'neck', x=-12 * (kn - hd) + S_drop * hd, y=12 * hd)
        b.nod(s, 'head', x=10 * hd, z=10 * sway + 8 * hd)
        for k, x in ((0, .10), (1, -.06)):
            s.feet[k] = V(x * h * dn, .02 * h * dn, .34 * h * kn)
            s.paws[k] = rot(-24 * kn * 0)
        for k, x in ((2, .20), (3, .02)):
            s.feet[k] = V(x * h * dn, .02 * h * dn, .30 * h * dn)
        p = show(s, 3 * hd, min(1, .5 * abs(sway) * (t < .4) + hd * 1.2), -20 * dn, fl=(2 * t, 0, -.25 * hd if n > 1 else 0))
        if n > 1 and hd > .45:  # the bowls go out: a joint cannot shrink a flame, so it is put away inside the body
            Rh, _ = p.world('head')
            goal = p.world('spine')[1] + V(0, S.puff * .2, S.H * .8)
            for x in ('fireL', 'fireR'):
                i = r.i(x + '0')
                p.T[i] = np.zeros(3)
                p.R[i], p.R[r.i(x + '1')] = Rh.T @ rot(-90), np.eye(3)
                p.T[i] = Rh.T @ (goal - p.world(x + '0')[1])
        return p
    S_drop = {1: 30, 2: 44, 3: 46}[n]

    def joy(t):
        """Petted: eyes shut and dancing. A lamb bounces clear off the ground, all four feet at once."""
        k = 2 * t % 1.0
        air = np.sin(np.pi * np.clip((k - .18) / .64, 0, 1)) * {1: 1.0, 2: .45, 3: .22}[n]
        squash = max(0, np.cos(2 * np.pi * k)) * (1 if k < .2 or k > .8 else 0)
        s = b.rest()
        turn = wave(t, 1)
        s.hips = V(0, (.34 * air - .07 * squash) * h, 0)
        b.nod(s, 'hips', y=8 * turn * q, x=-5 * air * wave(k, 1), z=5 * turn * air)
        b.nod(s, 'chest', y=-6 * turn * q)
        b.nod(s, 'neck', x=-12 * air - 5, y=-5 * turn)
        b.nod(s, 'head', x=-6 + 9 * squash, z=13 * turn)
        for i in range(4):
            s.feet[i] = V(0, (.42 if i < 2 else .36) * h * air, (.05 if i < 2 else -.06) * h * air)
            s.paws[i] = rot(30 * min(1, air * 1.5))
        return show(s, 9 + 4 * wave(t, 4), 1, 26 * air - 10 * squash, fl=(2 * t, 10 * wave(k, 1), .15), wag=26 * wave(t, 5))

    pts = [(r.at(x) * [1, 0, 1], x) for x in ('hand_L', 'hand_R', 'foot_L', 'foot_R')]
    c, e = V(S.body[0]), V(S.body[1])
    pts += [(c + V(x * e[0] * .6, -e[1] - S.puff * .45, z * e[2]), j) for x in (-1, 0, 1) for z, j in ((-.7, 'hips'), (0, 'spine'), (.6, 'chest'))]
    pts += [(S.C + S.H * V(x * .4, -1.0, 1.0), 'head') for x in (-1, 1)] + [(S.C + S.H * V(x * .5, -.8, .2), 'head') for x in (-1, 1)]
    if n > 1:
        B = V(bowl_at(S, lambda x, y, z: S.C + S.H * V(x, y, z)))
        low_ = V(1.96, -1.0, -.28) if n == 2 else V(2.36, -1.02, -.02)
        pts += [((S.C + S.H * low_) * V(x, 1, 1), 'head') for x in (-1, 1)] + [(B * V(x, 1, 1) - V(0, S.H * .4, 0), 'head') for x in (-1, 1)]
    ground = b.grounded(faint, (np.array([p for p, _ in pts]), [j for _, j in pts]))
    return [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', ws, walk, True), bake(r, 'run', vs, run, True), bake(r, 'windup', .5, windup), bake(r, 'strike', .55, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.1, ground), bake(r, 'joy', 1.2, joy, True)]


__all__ = ['blinks', 'onto']
