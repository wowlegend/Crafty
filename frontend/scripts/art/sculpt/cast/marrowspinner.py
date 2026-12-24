"""The Marrowspinner (a Bonepicker braided with a spider): a spider that is all bones. Eight legs of thigh and shin, a dead man's skull for a
head, and for an abdomen a cage of ribs, tied with its own silk, with a clutch of jade eggs alight inside."""
import numpy as np

import spider
from _bones import shaft
from _braid import BONE, OLD, PIT, SOUL, SOUL_HOT, both_sides, curved, rough, spike, unit
from sdf import Shell, V, ball, bezier, cone, ell, noise, rot, shift
from spider import BELLY, BELLY_R, TILT

SILK, TOOTH, EGG = '#E9F2E6', '#F2E8CC', '#17956C'
MATTER = {BONE: 'bone', OLD: 'bone', PIT: 'bone', TOOTH: 'bone', SILK: 'cloth', SOUL: 'smooth', SOUL_HOT: 'smooth', EGG: 'smooth'}


def leg_bones(leg, w, n):
    f, t, z = leg.bones
    h, k, a, e = leg.hip, leg.knee, leg.ankle, leg.tip
    s = Shell('leg' + leg.name, .0078, 900, soft=.008, edge=.002)
    across = np.cross(leg.out, V(0, 1, 0))
    up = lambda p, q, d: unit(np.cross(across, q - p)) * d  # noqa: E731
    shaft(s, h + (k - h) * .04, k - (k - h) * .05, .031 * w, f, BONE, OLD, (1.35, 1.55), across, up(h, k, .016))
    s.add(ball(k + up(h, k, .014), .034 * w), OLD, {f: .5, t: .5}, .010)
    # A shin is two bones, and the thin one stands off.
    shaft(s, k + (a - k) * .05, a - (a - k) * .04, .026 * w, t, BONE, OLD, (1.45, 1.30), across, up(k, a, .012))
    curved(s, [k + (a - k) * .10 - up(k, a, .040), (k + a) / 2 - up(k, a, .052), a - (a - k) * .06 - up(k, a, .020)], [.0135, .0095, .0125], OLD, t, .004)
    curved(s, [a, a * .6 + e * .4 + up(a, e, .012), e], [.027 * w, .0165 * w, .0030], BONE, z, .004)
    s.add(ball(a, .031 * w), OLD, {t: .5, z: .5}, .008)
    if n % 3 != 1:
        spike(s, k + up(h, k, .030), unit(k - h) + V(0, .5, 0), .105, .015, t)
    for p, bone in ((h * .55 + k * .45, f), (k * .5 + a * .5, t))[n % 2:]:       # where it was tied together
        d = unit(k - h) if bone == f else unit(a - k)
        for j in (-1, 0, 1):
            q = p + d * .020 * j + (up(h, k, .014) if bone == f else -up(k, a, .012))
            s.add(cone(q - d * .007, q + d * .007, (.034 if bone == f else .043) * w), SILK, bone, .003)
    return s


def dress(r, L, sh):
    out = [leg_bones(leg, w, n) for n, (leg, w) in enumerate(zip(L, (1.10, 1.0, .95, 1.06) * 2))]

    # The cage: a backbone over the top, ribs round to a keel beneath, the last of them open.
    on = lambda x, y, z: BELLY + TILT @ (V(x, y, z) * BELLY_R)  # noqa: E731
    c = Shell('cage', .0088, 4200, soft=.02, edge=.002)
    line = [on(0, np.sqrt(max(0, 1.02 - z * z)), z) for z in np.linspace(.96, -.99, 15)]
    for i, (p, q) in enumerate(zip(line, line[1:])):
        m, d = (p + q) / 2, unit(q - p)
        s_ = np.interp(i, (0, 6, 13), (.030, .036, .021))
        c.add(rough(cone(m - d * s_ * .62, m + d * s_ * .62, s_, s_ * .9)), BONE if i % 2 else OLD, 'abdomen', .005)
        spike(c, m + V(0, s_ * .6, 0), unit(m - BELLY) - d * -.45, (.09 + .08 * np.sin(np.pi * i / 13)), .0165, 'abdomen')
    tail = line[-1]
    curved(c, [tail, tail + V(0, -.05, -.09), tail + V(0, .02, -.18), tail + V(0, .11, -.21)], [.022, .019, .014, .003], BONE, 'abdomen', .005, 10)
    for i, z in enumerate((.74, .48, .20, -.08, -.36, -.62)):
        w = np.sqrt(1 - z * z)

        def rib(side, sg):
            th = [.05, .35, .70, 1.05, 1.42, 1.80, 2.20, 2.62]
            if (i, sg) in ((2, -1), (5, 1)):
                th = th[:5]
            pts = [on(sg * w * np.sin(a) * 1.0, w * np.cos(a), z - .10 * np.sin(a) - (.04 * (i % 2))) for a in th]
            P = bezier(pts, 16)
            # bezier() draws inside its bends: the cage is pushed back out to the round it was meant to be
            P = [BELLY + TILT @ (unit((TILT.T @ (p - BELLY)) / BELLY_R) * BELLY_R) for p in P]
            rr = np.interp(np.linspace(0, 1, len(P)), (0, .5, 1), (.0215, .0195, .0075))
            for a, b, r0, r1 in zip(P, P[1:], rr, rr[1:]):
                c.add(cone(a, b, r0, r1), BONE if (i + (sg > 0)) % 3 else OLD, 'abdomen', .004)
        both_sides(rib)
    curved(c, [on(0, -.80, .62), on(0, -1.02, .20), on(0, -1.0, -.25), on(0, -.82, -.60)], [.030, .026, .024, .012], OLD, 'abdomen', .008)
    for a, b in ((V(0, .55, .02), on(0, .35, .90)),):
        shaft(c, a, b, .036, {'abdomen': .6, 'body': .4}, BONE, OLD, (1.3, 1.3))
    out.append(c)
    # Its silk, wound from rib to rib.
    k = Shell('silk', .0062, 1500, soft=.02, edge=.002, ao=.6)
    for (u0, z0), (u1, z1) in (((.7, .74), (1.5, .20)), ((1.5, .20), (.9, -.36)), ((1.1, .48), (1.9, -.08)), ((1.9, -.08), (1.3, -.62)), ((.5, -.08), (1.25, .48)), ((2.1, .20), (1.6, .74)), ((2.1, -.36), (1.5, -.08))):
        for sg in (1, -1):
            if sg < 0 and (z0, z1) == (.20, -.36):
                continue
            e = [on(sg * np.sqrt(1 - z * z) * np.sin(u), np.sqrt(1 - z * z) * np.cos(u), z - .10 * np.sin(u)) for u, z in ((u0, z0), (u1, z1))]
            curved(k, [e[0], (e[0] + e[1]) / 2 + (BELLY - (e[0] + e[1]) / 2) * .13, e[1]], [.0090, .0062, .0090], SILK, 'abdomen', .002, 8)
            for p in e:
                k.add(ball(p, .0245), SILK, 'abdomen', .004)
    out.append(k)
    # The clutch.
    g = Shell('soul', .0090, 1100, 'glow', ao=0, soft=.02)
    for i, (p, rr) in enumerate((((0, -.18, .10), .135), ((.34, -.30, -.18), .100), ((-.36, -.26, -.10), .105), ((.10, .22, -.22), .098), ((-.20, .18, .26), .088), ((.28, .10, .32), .080), ((0, -.35, .50), .078), ((-.08, -.18, -.52), .086))):
        q = on(*p)
        g.add(shift(ball(q, rr), lambda p_: .004 * noise(p_, .04, 4)), EGG, 'abdomen', .004)
        g.paint(ball(q + V(.03 * (-1) ** i, .05, .03), rr * .80), SOUL, rr * .7)
        g.paint(ball(q + V(.05 * (-1) ** i, .09, .05) * rr * 8, rr * .30), SOUL_HOT, rr * .4, .9)

    # The middle: a pelvis, turned over, with a socket for every leg.
    b = Shell('girdle', .0088, 1500, soft=.02, edge=.003)
    b.add(rough(ell((0, .535, .110), (.175, .060, .235)), .005, .05), BONE, 'body', 0)
    b.add(rough(ell((.105, .575, .03), (.095, .030, .130), rot(0, 0, -24)), .004, .04), BONE, 'body', .03, sym=True)
    b.cut(ell((.080, .600, .185), (.034, .060, .050)), .012, PIT, sym=True)
    b.cut(ell((.060, .610, .055), (.022, .060, .032)), .010, PIT, sym=True)
    b.add(cone((0, .575, .33), (0, .600, -.10), .024, .030), OLD, 'body', .02)
    for z in (.27, .17, .07, -.03):
        spike(b, (0, .600, z), (0, 1, -.6), .075, .014, 'body')
    for leg in L:
        b.add(cone(leg.hip * [.55, 1, 1] - V(0, .010, 0), leg.hip, .036, .046), OLD, 'body', .016)
    out.append(b)

    # The skull: a man's, twice life size, tipped to look ahead; the jaws below it are two hooked ribs.
    o = lambda x, y, z: V(x, .560 + y, .420 + z)  # noqa: E731
    h = Shell('skull', .0066, 2600, soft=.01, edge=.002)
    h.add(rough(ell(o(0, .055, -.010), (.142, .138, .178)), .003, .05), BONE, 'head', 0)
    h.add(ell(o(0, .085, .080), (.112, .092, .090)), BONE, 'head', .05)
    h.add(ell(o(0, -.105, .135), (.068, .058, .058)), BONE, 'head', .040)
    h.add(cone(o(.014, .024, .170), o(.100, .036, .120), .0195, .0185), BONE, 'head', .018, sym=True)
    h.add(cone(o(.048, -.062, .150), o(.112, -.046, .090), .0200, .0195), BONE, 'head', .016, sym=True)
    h.add(cone(o(.114, -.044, .086), o(.142, -.030, -.030), .0130, .0115), OLD, 'head', .010, sym=True)
    h.cut(ell(o(.060, -.006, .155), (.0400, .0345, .062), rot(0, 14, -12)), .008, PIT, sym=True)
    h.cut(ell(o(.0125, -.062, .186), (.0170, .0350, .060), rot(0, 0, 12)), .005, PIT, sym=True)
    h.cut(ell(o(.156, .015, .040), (.026, .060, .062)), .022, OLD, sym=True)
    for x in (.012, .036, .058):
        h.add(cone(o(x, -.145, .185 - x * .55), o(x * .98, -.186 + .10 * x, .188 - x * .55), .0118, .0090), TOOTH, 'head', .003, sym=True)
    for a, e in (((.030, .218, .06), (.056, .180, .12)), ((.056, .180, .12), (.040, .142, .155)), ((.040, .142, .155), (.068, .104, .165)), ((.068, .104, .165), (.058, .072, .17))):
        h.cut(cone(o(*a), o(*e), .0048), .002, PIT)
    for x, y, z, rr in ((.100, .120, .110, .0125), (.042, .118, .165, .0110)):   # and the holes where a spider has its other eyes
        h.cut(ball(o(x, y, z), rr * 1.5), .004, PIT, sym=True)
    out.append(h)
    f = Shell('fangs', .0062, 760, soft=.004, edge=.002)
    for sg in (1, -1):
        bone = 'fang_L' if sg > 0 else 'fang_R'
        f.add(rough(ell(V(sg * .088, .425, .520), (.034, .046, .052))), OLD, bone, 0)
        curved(f, [V(p) * [sg, 1, 1] for p in ((.090, .420, .530), (.128, .330, .650), (.112, .200, .715), (.036, .120, .665))], [.032, .034, .024, .004], BONE, bone, .004, 12)
        spike(f, V(sg * .122, .330, .640), (sg * 1, .2, .5), .055, .012, bone)
    out.append(f)
    # Its feelers are two forearms with the hands still on.
    q = Shell('hands', .0054, 1900, soft=.008, edge=.002)

    def hand(side, sg):
        bone = 'palp' + side
        s, e, w = V(sg * .140, .470, .460), V(sg * .270, .560, .620), V(sg * .235, .360, .775)
        shaft(q, s, e, .0175, bone, BONE, OLD, (1.3, 1.5))
        shaft(q, e, w, .0125, bone, BONE, OLD, (1.6, 1.2))
        curved(q, [e + V(sg * .022, -.012, 0), (e + w) / 2 + V(sg * .030, 0, 0), w + V(sg * .016, .006, 0)], [.0095, .0075, .0095], OLD, bone, .003)
        d = unit(w - e)
        q.add(ell(w + d * .014, (.026, .016, .020)), OLD, bone, .008)
        for i, x in enumerate((-.034, -.012, .012, .034)):
            a = w + d * .022 + V(sg * x * .55, 0, 0)
            m = a + unit(d + V(sg * x * 5, .10, .35)) * .056
            j = m + unit(d + V(sg * x * 5, -.35, .30)) * .044
            t = j + unit(d + V(sg * x * 2, -1.0, -.10)) * .042
            for p0, p1, r0, r1 in ((a, m, .0085, .0068), (m, j, .0082, .0062), (j, t, .0074, .0014)):
                q.add(cone(p0, p1, r0, r1), BONE, bone, .002)
            for p0 in (m, j):
                q.add(ball(p0, .0100), OLD, bone, .003)
    both_sides(hand)
    out.append(q)
    for x, y, z, rr in ((.058, -.006, .122, .0235), (.100, .120, .100, .0125), (.042, .118, .155, .0110)):
        g.add(ball(o(x, y, z), rr), SOUL, 'head', 0, sym=True)
        g.paint(ball(o(x, y, z + rr * .8), rr * .55), SOUL_HOT, rr * .4, sym=True)
    out.append(g)
    return out


def make():
    return spider.make('mob-marrowspinner', dress)
