"""The Ember line: a fire newt that grows into a walking furnace. Wet coral skin with a salamander's gold blotches, burning
gills like fern fronds, and a back of cooled lava whose seams still glow. One newt at three sizes: `newt(stage)`.

The kit at the top (Kin, eyes, tongue, onto) also serves _brazier.py and ashwhale.py: a borrowed four-legged skeleton whose legs may
sprawl, wet eyes with lids that shut, and flames."""
from types import SimpleNamespace as NS

import numpy as np

from _beast import Beast
from build import Character
from matter import cells
from rig import Pose, bake, ease, ease_in, ease_out, frame, keys, wave
from sdf import Prim, Shell, V, ball, bezier, both, cone, curve, ell, hollow, noise, plane, rot, shift, srgb, without

# --- The line's colours.
SKIN = {1: '#FF6A3C', 2: '#F4502F', 3: '#DB3B2C'}
BACK = {1: '#E8402F', 2: '#CF3030', 3: '#A92B34'}      # the skin over the back
BELLY, BLOTCH, FIN = '#FFE0A6', '#FFC02E', '#FFA82A'
GILL, ROCK, ROCK2, CRUST = '#D81E5B', '#8A7A88', '#B9A8B0', '#6B4652'
LAVA, FIRE, GOLD, HOT = '#FF5A00', '#FF8A00', '#FFC024', '#FFEE9A'   # what burns: mostly gold, since the game lights it by its mean and a red alone goes pink
PLUME, PLUME2 = '#FF7A1C', '#FFC93C'
MAW, TONGUE, NAIL = '#7A1B2E', '#FF8C8C', '#4A4258'
IRIS, DEEP = '#FFB01E', '#B5410E'
EYE, PUPIL, GLINT = '#2A1420', '#140A12', '#FFFFFF'

MATTER = {**{c: 'skin' for c in (*SKIN.values(), *BACK.values(), PLUME, PLUME2, BELLY, BLOTCH, FIN, GILL)}, ROCK: 'stone', ROCK2: 'stone', CRUST: 'stone',
          MAW: 'flesh', TONGUE: 'flesh', NAIL: 'chitin', IRIS: 'smooth', DEEP: 'smooth', EYE: 'smooth', PUPIL: 'smooth', GLINT: 'smooth', '*': 'skin'}


# ---------------------------------------------------------------- the kit
def unit(v):
    v = V(v)
    return v / max(np.linalg.norm(v), 1e-9)


class Kin(Beast):
    """A Beast whose knees and elbows bend the way they rest, sprawled or upright, and that stands exactly as it was sculpted.
    lean: how far a hind cannon tips over its foot (0 for a newt)."""
    lean = 1.0

    def bend(self, p, upper, lower, end, target, R_end):
        """Two-bone reach whose rest pose is the sculpted one."""
        r = self.rig
        a0, b0, c0 = r.at(upper), r.at(lower), r.at(end)
        x0 = unit(c0 - a0)
        pole = b0 - a0 - x0 * ((b0 - a0) @ x0)
        pole = pole if np.linalg.norm(pole) > 1e-4 else V(0, 0, 1)
        PR = p.world(r.names[r.parent[r.i(upper)]])[0]
        root = p.world(upper)[1]
        a, b = np.linalg.norm(b0 - a0), np.linalg.norm(c0 - b0)
        to = V(target) - root
        d = np.linalg.norm(to)
        full = (a + b) * .992
        L = d if d < full * .95 else full * (1 - .05 * np.exp(-(d - full * .95) / (full * .05)))
        L = max(L, abs(a - b) + 1e-4)
        x = to / max(d, 1e-9)
        up = frame(x, pole)[:, 1]
        ca = np.clip((a * a + L * L - b * b) / (2 * a * L), -1, 1)
        knee, foot = root + x * a * ca + up * a * np.sqrt(1 - ca * ca), root + x * L
        Ru = frame(knee - root, pole) @ frame(b0 - a0, pole).T
        Rl = frame(foot - knee, pole) @ frame(c0 - b0, pole).T
        p.R[r.i(upper)], p.R[r.i(lower)], p.R[r.i(end)] = PR.T @ Ru, Ru.T @ Rl, Rl.T @ R_end

    def pose(self, s, meta=(0, 0, 0, 0)):
        r, p = self.rig, Pose(self.rig)
        p.T[r.i('hips')] = V(s.hips)
        world = {-1: np.eye(3)}
        for i, n in enumerate(r.names):
            up = world[r.parent[i]]
            world[i] = s.turns.get(n, up)
            p.R[i] = up.T @ world[i]
        for k, side in ((0, '_L'), (1, '_R')):
            self.bend(p, 'arm' + side, 'fore' + side, 'hand' + side, r.at('hand' + side) + s.feet[k], s.paws[k])
        for k, side in ((2, '_L'), (3, '_R')):
            at = r.at('foot' + side) + s.feet[k]
            lean = self.lean * (np.clip(-s.feet[k][2] / self.h * 48, -26, 40) - np.clip(s.feet[k][1] / self.h * 90, 0, 34)) + meta[k]
            R = rot(lean)
            self.bend(p, 'thigh' + side, 'shin' + side, 'hock' + side, at + R @ (r.at('hock' + side) - r.at('foot' + side)), R)
            p.R[r.i('foot' + side)] = R.T @ s.paws[k]
        return p


def eyes(sh, r, at, look, size, lid, iris=IRIS, deep=DEEP, tall=1.05, wide=.80, open_=.40, white=None):
    """A big wet eye each side, looking along `look`, and a lid (joints lid_L, lid_R) that shuts over it: see blink()."""
    at, d = V(at), unit(look)
    side = unit(np.cross((0, 1, 0), d))
    up = np.cross(d, side)
    F = np.stack([side, up, d], 1)
    r.joint('lid_L', 'head', at, sym=True)
    r.lid_axis = side
    e = Shell('eyes', size / 11, 520, 'face', ao=0, light=0, edge=size / 40, soft=.002)
    rr = size * V(1, tall, .97)
    e.add(ell(at, rr, F), EYE if white is None else white, 'head', 0, sym=True)
    p = at + d * size * .60
    e.paint(ell(p, size * V(wide, wide * tall, .60), F), deep, size * .07, sym=True)
    e.paint(ell(p - up * size * .20, size * V(wide * .84, wide * tall * .72, .60), F), iris, size * .26, sym=True)
    e.paint(ell(p, size * V(wide * .60, wide * tall * .64, .62), F), PUPIL, size * .08, sym=True)
    for s in (1, -1):  # both eyes catch the same light
        M = V(s, 1, 1)
        g = unit(d * M * .86 + V(.30, .46, 0))
        e.paint(ball(at * M + g * rr[2] * 1.0, size * .27), GLINT, size * .03)
        g = unit(d * M * .90 + V(-.32, -.36, 0))
        e.paint(ball(at * M + g * rr[2] * 1.0, size * .13), GLINT, size * .03)
    li = Shell('lids', size / 11, 420, soft=.002, ao=0)      # no shade: at rest most of it is inside the head
    # A ball round the ball, open in front: closing turns the opening down into the cheek.
    li.add(both(ell(at, size * V(1.09, tall * 1.09, tall * 1.09), F), plane(at + d * size * open_, d * .97 - up * .24)), lid, 'lid_L', 0, sym=True)
    sh += [e, li]


def blink(p, shut, wide=112):
    """Lids: 0 open, 1 shut. shut may be a pair."""
    a = np.broadcast_to(shut, 2)
    x = p.rig.lid_axis
    for s, k, M in (('_L', a[0], V(1, 1, 1)), ('_R', a[1], V(1, -1, -1))):
        from scipy.spatial.transform import Rotation
        p.R[p.rig.i('lid' + s)] = Rotation.from_rotvec(x * M * np.radians(wide * k)).as_matrix()
    return p


def blinks(t, *at, w=.018):
    """1 at each of the times `at` in a clip, 0 between."""
    return max(float(np.clip(1.4 - abs(t - a) / w, 0, 1)) for a in at)


def tongue(sh, pts, radii, bones, n=8, cols=(LAVA, FIRE, GOLD, HOT), k=.004):
    """A lick of flame through pts: white-gold at its foot, orange at its tip. bones: a bone for each stretch between pts."""
    P = bezier(pts, n)
    r = np.interp(np.linspace(0, 1, n + 1), np.linspace(0, 1, len(radii)), radii)
    for i in range(n):
        u = (i + .5) / n
        b = bones[min(int(u * len(bones)), len(bones) - 1)] if isinstance(bones, (list, tuple)) else bones
        sh.add(cone(P[i], P[i + 1], r[i], r[i + 1]), cols[3] if u < .30 else cols[2] if u < .62 else cols[1] if u < .90 else cols[0], b, k)
    return sh


def onto(shell, p, way=(0, -1, 0), far=1.0):
    """(place, outward normal) where a ray from p along way meets the shell."""
    way = unit(way)
    t = np.linspace(0, far, 700)
    f = shell.field(V(p) + t[:, None] * way)
    i = int(np.argmax(f < 0)) if (f < 0).any() else int(np.argmin(np.abs(f)))
    q = V(p) + way * t[i]
    return q, shell.normal(q[None], .004)[0][0]


def lay(n, ahead=(0, 0, 1)):
    """A frame standing on a surface: x across, y out, z ahead."""
    y = unit(n)
    x = unit(np.cross(y, ahead))
    return np.stack([x, y, np.cross(x, y)], 1)


def boulder(c, r_, R, seed, rough=.10, grid=.6):
    """A stone worn round, with a few flats: never a plain ball."""
    m = min(r_)
    e = ell(c, r_, R)
    rng = np.random.default_rng(seed)
    cuts = []
    for _ in range(6):
        d = unit(rng.normal(0, 1, 3) * V(1, .7, 1) + V(0, .25, 0))
        w = R @ d
        reach = 1 / np.linalg.norm(d / V(r_))
        cuts.append((w, float(w @ V(c)) + reach * rng.uniform(.86, .97)))

    def f(p):
        a = e(p)
        for w, h in cuts:
            b = p @ w - h
            k = m * .35
            q = np.maximum(k - np.abs(a - b), 0) / k
            a = np.maximum(a, b) + q * q * k * .25
        return a - m * rough * noise(p, m * grid * 2, seed)
    return Prim(f, c, max(r_) * 1.12)


# ---------------------------------------------------------------- the newt
def stage(n):
    if n == 1:
        return NS(n=1, H=.168, C=V(0, .245, .235), hips=(0, .140, -.165), spine=(0, .145, -.07), chest=(0, .152, .035), neck=(0, .175, .105), head=(0, .195, .15),
                  tail=[(0, .140, -.245), (0, .115, -.335), (0, .105, -.425), (0, .120, -.505)], tip=(0, .165, -.585), tr=(.072, .054, .044, .034, .016), fin=.062,
                  arm=(.082, .120, .060), fore=(.140, .100, .040), hand=(.152, .030, .088), thigh=(.080, .120, -.165), shin=(.142, .105, -.130), hock=(.140, .050, -.190), foot=(.155, .030, -.165),
                  rc=.104, rb=.118, rh=.092, limb=(.044, .034, .030), pad=.044, size=.55, eye=.40, gill=.20, walk=(1.0, .36, .62), run=(3.0, .30, .27), scale=1.0, voxel=.0058)
    if n == 2:
        return NS(n=2, H=.150, C=V(0, .490, .470), hips=(0, .365, -.255), spine=(0, .378, -.085), chest=(0, .385, .100), neck=(0, .420, .225), head=(0, .455, .345),
                  tail=[(0, .375, -.365), (0, .345, -.500), (0, .325, -.635), (0, .335, -.760)], tip=(0, .385, -.900), tr=(.088, .062, .046, .032, .010), fin=.075,
                  arm=(.105, .345, .130), fore=(.180, .225, .045), hand=(.180, .045, .165), thigh=(.095, .355, -.255), shin=(.185, .270, -.160), hock=(.175, .125, -.310), foot=(.185, .042, -.255),
                  rc=.132, rb=.118, rh=.108, limb=(.062, .042, .034), pad=.052, size=.75, eye=.335, gill=.265, walk=(1.2, .50, .60), run=(4.2, .36, .26), scale=1.0, voxel=.0078)
    return NS(n=3, H=.320, C=V(0, .800, .830), hips=(0, .640, -.420), spine=(0, .680, -.120), chest=(0, .690, .220), neck=(0, .710, .450), head=(0, .730, .600),
              tail=[(0, .600, -.660), (0, .480, -.860), (0, .390, -1.040), (0, .350, -1.190)], tip=(0, .375, -1.340), tr=(.205, .145, .105, .072, .028), fin=.155,
              arm=(.250, .600, .260), fore=(.390, .370, .160), hand=(.385, .085, .300), thigh=(.230, .580, -.430), shin=(.385, .420, -.310), hock=(.365, .200, -.510), foot=(.375, .080, -.430),
              rc=.330, rb=.330, rh=.270, limb=(.160, .118, .104), pad=.128, size=1.3, eye=.250, gill=.50, walk=(1.4, .95, .64), run=(4.2, .56, .34), scale=1.0, voxel=.0150)


def newt(n):
    S = stage(n)
    H, C, sh = S.H, S.C, []
    m = lambda x, y, z: C + H * V(x, y, z)  # noqa: E731    on the head, in half-widths of the skull
    skin, back = SKIN[n], BACK[n]

    def extra(r):
        for i, (y, z) in enumerate(((.44, -.30), (.10, -.46), (-.22, -.36))):
            r.chain(f'gill{"abc"[i]}', 'head', [m(.80, y, z)], (.38, .22, 1), sym=True)
        if n == 3:
            r.chain('smokeL', 'spine', [(.17, 1.16, -.05), (.20, 1.34, -.09)]).chain('smokeR', 'spine', [(-.17, 1.16, -.05), (-.20, 1.34, -.09)])
    b = Kin('wolf', S.hips, S.spine, S.chest, S.neck, S.head, S.arm, S.fore, S.hand, S.thigh, S.shin, S.hock, S.foot, jaw=m(0, -.22, -.30), tail=S.tail, extra=extra)
    b.lean = 0.0
    r, A = b.rig, b.rig.at
    r.springs += [(f'tail{i}', .5 - .06 * i, .25, 1) for i in range(2, 4)]

    # --- Trunk, tail and legs: one wet skin.
    s = Shell('body', S.voxel, 3000, soft=.28 * S.rc, edge=.05 * S.rc)
    k = S.rc * .8
    s.add(cone(A('hips') + V(0, 0, -.02), A('spine'), S.rh, S.rb, flat=((0, 1, 0), .90)), skin, 'hips', k)
    s.add(cone(A('spine'), A('chest'), S.rb, S.rc, flat=((0, 1, 0), .88)), skin, 'spine', k)
    s.add(ell(A('chest') + V(0, 0, .02), S.rc * V(1.02, .94, 1.05)), skin, 'chest', k)
    s.add(cone(A('neck') - V(0, .01, .02), A('head') + V(0, 0, -.01), S.rc * .82, H * .62), skin, 'neck', k)
    T = [V(p) for p in S.tail] + [V(S.tip)]
    s.add(cone(A('hips'), T[0], S.rh * .95, S.tr[0]), skin, 'hips', k)
    for i in range(4):
        s.add(cone(T[i], T[i + 1], S.tr[i], S.tr[i + 1], flat=((1, 0, 0), .86)), skin, f'tail{i}', S.tr[i] * .5)
    a, f, w = S.limb
    s.add(cone(A('arm_L') * V(.85, 1, 1), A('fore_L'), a * 1.12, f * 1.06), skin, 'arm_L', a * .8, sym=True)
    s.add(cone(A('fore_L'), A('hand_L') + V(0, .004, 0), f * 1.04, w), skin, 'fore_L', f * .5, sym=True)
    s.add(cone(A('thigh_L') * V(.85, 1, 1), A('shin_L'), a * 1.30, f * 1.14), skin, 'thigh_L', a * .8, sym=True)
    if n > 1:
        s.add(ell(A('thigh_L') * .72 + A('shin_L') * .28 + V(a * .1, 0, 0), a * V(1.25, 1.9, 1.75), rot(-28)), skin, 'thigh_L', a, sym=True)
        s.add(ell(A('arm_L') * .72 + A('fore_L') * .28 + V(a * .1, 0, 0), a * V(1.05, 1.6, 1.30), rot(24)), skin, 'arm_L', a, sym=True)
    s.add(cone(A('shin_L'), A('hock_L'), f * 1.12, w * 1.02), skin, 'shin_L', f * .5, sym=True)
    s.add(cone(A('hock_L'), A('foot_L'), w * 1.02, w), skin, 'hock_L', f * .4, sym=True)
    top = lambda z, dy=0.0: V(0, np.interp(z, [T[4][2], T[0][2], S.hips[2], S.chest[2], S.head[2]], [T[4][1], T[0][1], S.hips[1], S.chest[1], S.head[1]]) + dy, z)  # noqa: E731
    z0, z1 = T[3][2], S.head[2]
    zs = np.linspace(z0, z1, 7)
    for q, e in zip(zs, zs[1:]):
        s.paint(cone(top(q, S.rc * 1.00), top(e, S.rc * 1.00), S.rc * .62, S.rc * .62), back, S.rc * .45)
        s.paint(cone(top(q, -S.rc * 1.02), top(e, -S.rc * 1.02), S.rc * .66, S.rc * .66), BELLY, S.rc * .22)
    # A salamander's blotches down the flank and the tail, and one on each thigh; never quite a pair.
    rng = np.random.default_rng(3 + n)
    for sx in (1, -1):
        for z, y, q in ((.55, .10, .26), (.05, .22, .33), (-.62, .02, .24), (-1.15, .20, .30), (-1.75, .06, .25), (-2.5, .16, .24)):
            c = top(S.chest[2] + z * S.rc + rng.uniform(-.12, .12) * S.rc, (y + rng.uniform(-.08, .08)) * S.rc)
            c[0] = sx * S.rc * 1.0
            s.paint(ell(c, S.rc * q * V(1.6, rng.uniform(.8, 1.1), rng.uniform(1.1, 1.5))), BLOTCH, S.rc * .07)
        for l, q in ((A('thigh_L') * .4 + A('shin_L') * .6, .30), (A('arm_L') * .4 + A('fore_L') * .6, .24)):
            s.paint(ball((l + V(a, a * .8, 0)) * V(sx, 1, 1), S.rc * q), BLOTCH, S.rc * .07)
    # Feet: soft pads with four round toes.
    feet, q = Shell('feet', S.pad / 8.5, 1500, soft=.2 * S.pad, edge=.1 * S.pad), S.pad
    nails = Shell('nails', S.pad / 14, 500)
    for bone in ('hand_L', 'foot_L'):
        c = A(bone) * [1, 0, 1]
        feet.add(ell(c + q * V(0, .52, 0), q * V(.86, .54, .92)), skin, bone, q * .3, sym=True)
        for ang in (-28, 8, 42, 78) if bone == 'hand_L' else (-16, 16, 46, 80):
            d = V(np.sin(np.radians(ang)), 0, np.cos(np.radians(ang)))
            e = c + d * q * (1.42 if n < 3 else 1.24)
            feet.add(cone(c + q * V(0, .40, 0) + d * q * .5, e + V(0, q * .30, 0), q * .34, q * (.33 if n < 3 else .36)), skin, bone, q * .16, sym=True)
            feet.paint(ball(e + V(0, q * .32, 0) + d * q * .12, q * .40), BLOTCH if n < 3 else ROCK, q * .3, sym=True)
            if n > 1:
                nails.add(cone(e + V(0, q * .40, 0) + d * q * .16, e + V(0, q * .10, 0) + d * q * .72, q * .17, q * .03), NAIL, bone, 0, sym=True)
    feet.keep(plane((0, .002, 0), (0, -1, 0)), .003)
    sh += [s, feet] + ([nails] if n > 1 else [])

    head(S, m, skin, back, sh, r)
    gills(S, m, sh)
    fin(S, T, sh)
    {1: crust, 2: bands, 3: slabs}[n](S, s, sh, top)
    if n == 3:
        furnace(S, s, sh, r)
    return Character(f'creature-{("scorchnewt", "slagrunner", "calderox")[n - 1]}', r, sh, moves(b, S), scale=S.scale, lift=-.6, size=S.size,
                     extras={'walkMps': S.walk[0] * S.scale, 'runMps': S.run[0] * S.scale})


def head(S, m, skin, back, sh, r):
    """A newt's broad flat head: a smile from cheek to cheek, eyes that stand out of it like drops of amber."""
    H, n, young = S.H, S.n, S.n == 1
    long = {1: 0, 2: .16, 3: .12}[n]
    form = [(ell(m(0, 0, 0), H * V(1.0, .74, .92)), 0), (ell(m(0, -.12, .52 + long), H * V(.86 - .5 * long, .50, .62 + long * .6)), .30),
            (ell(m(.60, -.18, .22), H * V(.44, .40, .52)), .22), (ell(m(-.60, -.18, .22), H * V(.44, .40, .52)), .22),
            (ell(m(0, .30, .02), H * V(.70, .52, .66)), .30)]
    # The mouth: a surface that rises to the cheeks.
    c = m(0, 0, 0)

    def smile(p, wall=.12):
        x, y, z = ((p - c) / H).T
        return H * np.maximum(y + .335 - .30 * np.clip(np.abs(x) / .80, 0, 1.3) ** 2.6 - .10 * np.clip((z - .6), 0, 1) - .20 * np.clip((.70 - z) / .5, 0, 1) ** 2, wall - z) * .9
    low = Prim(smile, c, 9.0)
    h = Shell('head', H * .036, 2600, soft=.10 * H, edge=.045 * H, ao=.8)
    for q, k in form:
        h.add(q, skin, 'head', k * H)
    E = m(.655, .30, .50)
    h.add(ball(E - H * V(.10, .02, .16), H * (S.eye + .035)), skin, 'head', H * .12, sym=True)                    # the eye's own rise
    h.paint(ell(m(0, .72, -.1), H * V(.72, .46, .95)), back, H * .35)
    cream = ell(m(0, -.62, .74 + long), H * V(1.15, .60, .80))
    h.paint(cream, BELLY, H * .12)
    h.paint(ell(m(.74, -.10, .60), H * V(.22, .15, .22)), BLOTCH, H * .16, .85, sym=True)                         # warm cheeks
    h.paint(ell(m(0, .62, .34), H * V(.15, .3, .20)), BLOTCH, H * .06)                                            # a drop on the brow
    h.cut(low, H * .02, MAW)
    h.cut(ball(E + H * V(.05, .01, .07), H * S.eye * 1.0), H * .03, back, sym=True)
    h.cut(ell(m(.15, .10, 1.10 + long * 1.5), H * V(.045, .034, .07)), H * .03, MAW, sym=True)
    j = Shell('jaw', H * .036, 900, soft=.05 * H, edge=.04 * H, ao=.6)
    for q, k in form:
        j.add(q, skin, 'jaw', k * H)
    j.keep(Prim(lambda p: smile(p, -.06) + H * .022, c, 9.0), H * .02)
    j.paint(cream, BELLY, H * .12)
    inner = ell(m(0, -.14, .42 + long), H * V(.86 - .7 * long, .47, .64 + long * .6))
    j.cut(ell(m(0, -.22, .46 + long), H * V(.70, .26, .56 + long * .6)), H * .05, MAW)
    j.paint(inner, MAW, H * .02)
    j.add(ell(m(0, -.46, .56 + long), H * V(.36, .10, .42 + long * .5)), TONGUE, 'jaw', H * .02)
    j.paint(ell(m(0, -.44, .56 + long), H * V(.37, .13, .43 + long * .5)), TONGUE, H * .02)
    sh += [h, j]
    if n == 3:  # a brow of cooled lava, and tusks of it from the jaw
        cap = Shell('cap', H * .05, 900, soft=.02)
        for x, y, z, w, q, sd in ((0, .74, .46, .27, .9, 1), (0, .86, .06, .36, 1.1, 2), (0, .84, -.42, .38, 1.1, 3)):
            cap.add(boulder(m(x, y, z), H * w * V(1.05, .42, q), rot(-6 + 16 * (z < 0)), sd), ROCK, 'head', H * .02)
        ember = Shell('hornlight', H * .045, 260, 'glow', ao=0)
        for sx in (1, -1):                                                           # heavy brows, and an ox's horns of basalt
            cap.add(boulder(m(sx * .54, .64, .60), H * V(.33, .15, .25), rot(4, sx * 30, sx * -20), 5 + sx), ROCK2, 'head', H * .02)
            cap.add(boulder(m(sx * .52, .72, .10), H * V(.32, .20, .36), rot(4, sx * 14, sx * -24), 8 + sx), ROCK, 'head', H * .02)
            way = [m(sx * .56, .74, -.02), m(sx * 1.02, .92, -.06), m(sx * 1.40, 1.10, .22), m(sx * 1.50, 1.44, .58)]
            cap.add(shift(curve(way, H * V(.27, .22, .15, .05), 9), lambda p: H * .022 * noise(p, H * .16, 4)), ROCK, 'head', H * .06)
            cap.paint(ball(way[3], H * .42), ROCK2, H * .4)
            ember.add(curve([way[2] * .25 + way[3] * .75, way[3], way[3] + V(sx * -.02, .10, .06) * H * 1.5], H * V(.075, .085, .012), 5), GOLD, 'head', 0)
        sh.append(ember)
        sh.append(cap)
    eyes(sh, r, E, (.62, .10, .84), H * S.eye, back, open_=.40 if n < 3 else .52)


def gills(S, m, sh):
    """Three fronds a side, a stalk with a double row of licking flames."""
    H, L = S.H, S.gill
    st = Shell('stalks', L * .022, 900, soft=.01, edge=.01)
    g = Shell('gills', L * .020, 2200, soft=.01, edge=.006, ao=.3)
    tips = Shell('tips', L * .018, 500, 'glow', soft=.01, ao=0)
    ways = {1: ((.62, .86, -.42), (1.0, .30, -.62), (.94, -.22, -.56)), 2: ((.42, .74, -.80), (.74, .26, -.92), (.72, -.16, -.86)), 3: ((.50, .86, -.50), (.90, .42, -.66), (.96, -.10, -.60))}[S.n]
    for i, (y, z, d, ln) in enumerate(((.44, -.30, ways[0], 1.0), (.10, -.46, ways[1], 1.08), (-.22, -.36, ways[2], .82))):
        bone, a, d = f'gill{"abc"[i]}0_L', m(.70, y, z), unit(d)
        up = unit(V(0, 1, -.1) - d * d[1])
        P = bezier([a, a + d * L * ln * .5, a + d * L * ln + up * L * .26], 10)
        st.add(curve(P[::2], (L * .085, L * .065, L * .035), 8), GILL, bone, L * .02, sym=True)
        N = unit(np.cross(d, up))
        for j in (2, 4, 6, 8, 10):
            t = unit(P[min(j + 1, 10)] - P[j - 1])
            u = np.cross(N, t)
            q = L * (.44 - .030 * abs(j - 5)) * ln
            for sd in (1, -1):
                e = P[j] + (t * .66 + u * sd * .76 + N * .10) * q
                k = P[j] + (t * .20 + u * sd * .50) * q * .85
                g.add(cone(P[j], k, L * .060, L * .070, flat=(N, .7)), PLUME, bone, L * .012, sym=True)
                g.add(cone(k, e, L * .070, L * .014, flat=(N, .7)), PLUME, bone, L * .008, sym=True)
                g.paint(ball(P[j], q * .42), GILL, q * .4, sym=True)
                g.paint(ball(e, q * .36), PLUME2, q * .5, sym=True)
                tips.add(cone(e + (k - e) * .30, e + (e - k) * .05, L * .034, L * .012), FIRE, bone, 0, sym=True)
        g.add(curve([P[9], P[10], P[10] + unit(P[10] - P[8]) * L * .18 + up * L * .04], (L * .05, L * .05, L * .012), 4), PLUME, bone, L * .012, sym=True)
        g.paint(ball(P[10] + unit(P[10] - P[8]) * L * .16, L * .10), PLUME2, L * .12, sym=True)
        tips.add(cone(P[10] + unit(P[10] - P[8]) * L * .13, P[10] + unit(P[10] - P[8]) * L * .20 + up * L * .04, L * .042, L * .012), GOLD, bone, 0, sym=True)
    sh += [st, g, tips]


def fin(S, T, sh):
    """The tail's sail: a paddle above and below, thin as a leaf, that burns along its rim."""
    f = Shell('fin', max(S.fin * .075, .0045), 900, soft=.03, edge=.01)
    e = Shell('rim', max(S.fin * .075, .0045), 700, 'glow', soft=.03, ao=0)
    P = bezier(T, 16)
    w = np.interp(np.linspace(0, 1, 17), [0, .12, .5, .8, 1], [0, .30, .85, 1.0, .62]) * S.fin
    tk = max(S.fin * .13, .008)
    for i in range(1, 17):
        bone = f'tail{min(int(i / 16 * 4), 3)}'
        t = unit(P[i] - P[i - 1])
        u = unit(V(0, 1, 0) - t * t[1])
        wob = 1 + .16 * np.sin(i * 1.9)
        for sd, q in ((1, 1.0 * wob), (-1, .62)):
            a, b = P[i - 1] + u * sd * w[i - 1] * q, P[i] + u * sd * w[i] * q
            f.add(both(cone((P[i - 1] + a) / 2, (P[i] + b) / 2, w[i - 1] * q * .5 + tk, w[i] * q * .5 + tk, flat=((1, 0, 0), .16)), ball(P[i], 9)), FIN, bone, .004)
            if i > 3:
                k = 1.12
                e.add(cone(P[i - 1] + u * sd * (w[i - 1] * q * k), P[i] + u * sd * (w[i] * q * k), tk * .62, tk * (.62 if i < 16 else .3)), GOLD, bone, .003)
    for i in range(3, 16, 2):  # rays
        t = unit(P[i] - P[i - 1])
        u = unit(V(0, 1, 0) - t * t[1]) - t * -.5
        f.paint(cone(P[i], P[i] + u * w[i] * 1.0, tk * .5, tk * .3), LAVA, tk * .8, .7)
    sh += [f, e]


def bands(S, body, sh, top):
    """The runner's back: plates that wrap it like an armadillo's, each lifted at its hind edge to let the heat out."""
    R = S.rc
    rock, bed = Shell('rock', R * .036, 2600, soft=.10 * R, edge=.02 * R), Shell('bed', R * .055, 1100, 'glow', soft=.2 * R, ao=0)
    zs = [.86, .24, -.42, -1.10, -1.78]

    def wide(u):
        """How far the skin really stands from the spine there."""
        c = top(S.chest[2] + u * R)
        return np.mean([np.linalg.norm(onto(body, c + w * 3 * R, -w, 3 * R)[0] - c) for w in (V(np.sin(a), np.cos(a), 0) for a in (0, .5, .9))])
    soft = lambda *f: lambda p, k=R * .05: _smax([g(p) for g in f], k)  # noqa: E731
    names = {'chest': S.chest, 'spine': S.spine, 'hips': S.hips, 'tail0': S.tail[0], 'tail1': S.tail[1]}
    for i, u in enumerate(zs):
        L = .47 if i < 5 else .40
        z = S.chest[2] + u * R
        a, c = top(z), top(z - L * R)
        r0, r1 = wide(u), wide(u - L)
        bone = min(names, key=lambda n: abs(names[n][2] - (z - L * R / 2)))
        d = unit(c - a)
        side = 1.05 if i < 5 else .9
        out = cone(a - d * R * .1, c + d * R * .1, r0 * .98, r1 * 1.27)

        def hem(p, a=a, c=c, r=r1, side=side):  # the lower edge, a tongue at the middle of each side
            t = (a[2] - p[:, 2]) / (a[2] - c[2])
            return (a[1] - r * (.12 + .26 * np.sin(np.pi * np.clip(t, 0, 1))) * side) - p[:, 1]
        f = soft(out, plane(a, -d), plane(c, d), hem)
        rock.add(Prim(lambda p, f=f, i=i: f(p) - R * .012 * noise(p, R * .22, i), (a + c) / 2, R * 1.7), ROCK, bone, 0)
        e = c - d * R * .10
        rock.paint(both(without(cone(e, c + d * R * .1, r1 * 1.4, r1 * 1.4), cone(e, c + d * R, r1 * 1.20, r1 * 1.24)), plane(e, -d)), ROCK2, R * .05, .8)
        if i < len(zs) - 1:  # the heat shows in the gap behind each plate
            e, g = c + d * R * .09, c - d * R * .20
            bed.add(both(cone(g, e, r1 * 1.12, r1 * 1.02), plane(c - V(0, r1 * .22, 0), (0, -1, 0))), FIRE, bone, R * .02)
            body.paint(both(cone(g, e + d * R * .04, r1 * 1.2, r1 * 1.2), plane(c - V(0, r1 * .40, 0), (0, -1, 0))), CRUST, R * .06)
    bed.paint(Prim(lambda p: -noise(p, R * .5, 4) * R * .4, (0, 0, 0), 99.0), GOLD, R * .3, .8)
    sh += [bed, rock]


def _smax(ds, k):
    d = ds[0]
    for b in ds[1:]:
        q = np.maximum(k - np.abs(d - b), 0) / k
        d = np.maximum(d, b) + q * q * k * .25
    return d


def crust(S, body, sh, top):
    """The back: cobbles of cooled lava, laid along the spine over a bed that still glows."""
    n, R = S.n, S.rc
    rock = Shell('rock', R * (.052 if n < 3 else .045), 2400, soft=.10 * R, edge=.02 * R)
    bed = Shell('bed', R * .06, 900, 'glow', soft=.2 * R, ao=0)
    zs = {1: [.30, -.30, -.92, -1.55, -2.10], 2: [.62, -.02, -.70, -1.38, -2.02, -2.62], 3: [.50, -.02, -.54, -1.06, -1.56, -2.02, -2.45]}[n]
    bones = lambda z: min(('chest', 'spine', 'hips', 'tail0', 'tail1'), key=lambda b: abs(V({'chest': S.chest, 'spine': S.spine, 'hips': S.hips, 'tail0': S.tail[0], 'tail1': S.tail[1]}[b])[2] - z))  # noqa: E731
    rng = np.random.default_rng(5)
    prev = None
    for i, u in enumerate(zs):
        z = S.chest[2] + u * R
        taper = np.interp(i, [0, 1, len(zs) - 1], [.86, 1.0, .56])
        p, nn = onto(body, (0, S.chest[1] + 3 * R, z), far=6 * R)
        F = lay(nn)
        if prev is not None:
            bed.add(cone(prev - V(0, R * .10, 0), p - nn * R * .10, R * .46 * taper, R * .44 * taper, flat=((0, 1, 0), .6)), FIRE, bones(z), R * .1)
        prev = p
        tilt = {1: 0, 2: -20, 3: -10}[n]  # a runner's plates stand open at the back
        size = R * taper * V({1: .50, 2: .56, 3: .56}[n], {1: .26, 2: .17, 3: .25}[n], {1: .37, 2: .36, 3: .37}[n])
        rock.add(boulder(p + nn * size[1] * .35, size, F @ rot(tilt, rng.uniform(-9, 9), 0), 20 + i), ROCK, bones(z), R * .01)
        for sx in (1, -1) if n != 2 else ():
            for a, q in (((36, .92), (66, .84), (96, .70)) if n == 3 else ((43, 1.02), (82, .92))):
                if n == 3 and a > 60 and abs(z - R * .26 + .13) < R * 1.10:
                    continue  # the furnace is there
                zz = z - R * (.30 if n == 1 else .26) + rng.uniform(-.03, .03) * R
                w = V(np.sin(np.radians(a)) * sx, np.cos(np.radians(a)), 0)
                p2, n2 = onto(body, top(zz) + w * 3 * R, -w, 4 * R)
                if a < 90 or n == 1:
                    bed.add(ell(p2 + n2 * R * .015, R * taper * V(.46, .070, .42) * (.88 if n == 3 else 1), lay(n2)), FIRE, bones(zz), R * .1)
                z2 = size * q
                rock.add(boulder(p2 + n2 * z2[1] * .35, z2 * V(1, 1.1, 1.14), lay(n2) @ rot(0, rng.uniform(-14, 14), 0), 60 + 7 * i + sx + a), ROCK, bones(zz), R * .01)
    ends = [top(S.chest[2] + u * R, R * .36) for u in (zs[0] + .28, *zs[1:-1:2], zs[-1] - .2)]
    for i, (p, q) in enumerate(zip(ends, ends[1:])):  # the skin under the crust is scorched
        a, c = (R * np.interp(x, [0, len(ends) - 1], [1.06, .62]) for x in (i, i + 1))
        body.paint(cone(p, q, a, c), CRUST, R * .16)
    bed.paint(Prim(lambda p: -noise(p, R * .5, 4) * R * .4, (0, 0, 0), 99.0), GOLD, R * .3, .8)
    rock.paint(Prim(lambda p: (S.chest[1] + R * 1.12 - p[:, 1]) * .5, (0, 0, 0), 99.0), ROCK2, R * .25, .7)
    sh += [bed, rock]


def slabs(S, body, sh, top):
    """The grown one's back: one crust broken into plates, each swollen at its middle, with the melt alight between them."""
    R = S.rc
    skin = Shell('skin', S.voxel, 0, soft=body.soft, edge=body.edge)
    skin.ops = [o for o in body.ops if o[0] == 'add']

    def back(p, k=0.0):
        x, y, z = p.T
        edge = np.interp(z, [-1.36, -1.0, -.72, -.42, -.12, .22, .46, .66], [.44, .47, .56, .60, .66, .64, .78, 1.06]) + .055 * noise(p, .17, 8) + .025 * noise(p, .08, 9)
        hearth = 1 - np.sqrt(((z + .13) / (R * 1.06)) ** 2 + ((y - .66) / (R * .92)) ** 2)
        return np.maximum((edge - y + k) * .8, np.where(np.abs(x) > R * .55, hearth * R, -1.0))

    def plates(p):
        bent = p + .030 * np.stack([noise(p, .13, q) for q in (11, 12, 13)], 1)
        e = cells(bent, .185, 7)[1] * .0925
        d = skin.field(p)
        return _smax([d - .026 - .030 * np.clip(e / .055, 0, 1) ** .55, .0125 - e, back(p), -.015 - d], .012)
    cr, melt = Shell('slabs', .0135, 5200, edge=.012, ao=.9), Shell('melt', .020, 1800, 'glow', ao=0)
    for o in skin.ops:
        cr.ops.append((*o[:3], srgb(ROCK), o[4]))
        melt.ops.append((*o[:3], srgb(GOLD), o[4]))
    cr.soft = melt.soft = body.soft
    cr.field = plates
    paint = cr.attributes

    def attributes(p, bones):
        c, W = paint(p, bones)
        t = np.clip((p[:, 1] - .92) / .22 + .5 * noise(p, .12, 4), 0, 1)[:, None] * .75
        return srgb(ROCK) * (1 - t) + srgb(ROCK2) * t, W
    cr.attributes = attributes
    melt.field = lambda p: _smax([skin.field(p) - .010, back(p, .012), -.05 - skin.field(p)], .008)
    melt.paint(Prim(lambda p: -noise(p, .20, 4) * .12 - .02, (0, 0, 0), 99.0), FIRE, .08)
    melt.paint(Prim(lambda p: .04 - noise(p, .20, 4) * .12, (0, 0, 0), 99.0), HOT, .06)
    body.paint(Prim(lambda p: back(p, .05), (0, 0, 0), 99.0), CRUST, .06)
    sh += [cr, melt]


def furnace(S, body, sh, r):
    """What makes the grown one a furnace: a grate in each flank with the fire behind it, and two smoking vents on its back."""
    R = S.rc
    fire = Shell('fire', R * .045, 900, 'glow', soft=.1 * R, ao=0)
    iron = Shell('grate', R * .042, 1900, soft=.06 * R, edge=.02 * R)
    for sx in (1, -1):
        M = V(sx, 1, 1)
        c, n = onto(body, V(sx * 1.6, .66, -.13), (-sx, 0, 0), 1.6)
        F = lay(n, (0, 1, 0))
        body.cut(ell(c, R * V(.80, .30, .56), F), R * .06, MAW)
        fire.add(ell(c - n * R * .30, R * V(.86, .16, .62), F), FIRE, 'spine', 0)
        for u, w, q in ((-.45, .20, HOT), (.05, .30, HOT), (.45, .22, HOT)):   # tongues that stand behind the bars
            f = c - n * R * .16 + V(0, -.44 * R, u * R)
            fire.add(curve([f, f + V(0, .45 * R, .05 * R), f + V(0, (.70 + w) * R, -.03 * R)], (R * .15, R * .13, R * .02), 6), GOLD, 'spine', R * .06)
            fire.paint(ball(f + V(0, .12 * R, 0), R * .22), q, R * .2)
        for i, u in enumerate((-.60, -.22, .16, .54)):                            # ribs of basalt
            top_, low = c + V(0, .60 * R, u * R), c + V(0, -.62 * R, u * R * .86)
            top_, low = (onto(body, V(sx * 1.6, p[1], p[2]), (-sx, 0, 0), 1.6)[0] for p in (top_, low))
            mid = c + n * R * .10 + V(0, 0, u * R)
            iron.add(curve([top_ - n * R * .06, mid, low - n * R * .06], (R * .12, R * .085, R * .11), 7), ROCK, 'spine', R * .02)
        for i in range(11):                                                       # the hearth's stones
            a = np.radians(i * 360 / 11 + 8)
            p = c + V(0, np.cos(a) * R * .66, np.sin(a) * R * .90)
            p, m_ = onto(body, V(sx * 1.6, p[1], p[2]), (-sx, 0, 0), 1.6)
            iron.add(boulder(p + m_ * R * .03, R * V(.20, .13, .22), lay(m_, (0, np.sin(a), -np.cos(a) + .01)), 80 + i), ROCK if i % 3 else ROCK2, 'spine', R * .015)
    sh += [fire, iron]
    # The vents: young volcanoes, leaning out and back.
    vent = Shell('vents', R * .048, 2000, soft=.08 * R, edge=.03 * R)
    lava = Shell('lava', R * .045, 800, 'glow', soft=.05, ao=0)
    lick = Shell('licks', R * .040, 1300, 'glow', soft=.03, ao=0, edge=.01)
    for sx, k, stem in ((1, 1.0, 'smokeL'), (-1, .90, 'smokeR')):
        a, _ = onto(body, V(sx * .17, 2, -.05), (0, -1, 0), 2)
        d = unit((sx * .26, 1, -.24))
        a = a - d * R * .22
        e = a + d * R * 1.22 * k
        F = lay(d)
        rough = lambda p: R * (.045 * noise(p, R * .30, 3) + .030 * np.abs(noise(p * V(1, .35, 1), R * .16, 5)))  # noqa: E731
        vent.add(shift(cone(a, e, R * .58 * k, R * .285 * k), rough), ROCK, 'spine', R * .04)
        for i in range(7):
            u = np.radians(i * 360 / 7 + 15 * sx)
            q = e + F @ V(np.cos(u), 0, np.sin(u)) * R * .25 * k
            vent.add(boulder(q, R * k * V(.15, .15 + .04 * (i % 3), .15), F, 40 + i), ROCK2, 'spine', R * .06)
        vent.cut(cone(e - d * R * .30, e + d * R * .4, R * .15 * k, R * .24 * k), R * .03, MAW)
        lava.add(ell(e - d * R * .06, R * k * V(.21, .07, .21), F), GOLD, 'spine', 0)
        lava.paint(ball(e, R * .10), HOT, R * .1)
        for i, (u, l) in enumerate(((205, .95), (320, .62), (80, .75))):              # what has run down
            w = F @ V(np.cos(np.radians(u)) * sx, 0, np.sin(np.radians(u)))
            pts = []
            for t in np.linspace(0, l, 5):
                o = e - d * R * t * k + w * R
                f = vent.field(o - np.linspace(0, 1.4, 300)[:, None] * w * R)
                pts.append(o - w * R * np.linspace(0, 1.4, 300)[int(np.argmax(f < 0))] if (f < 0).any() else pts[-1])
            lava.add(curve(pts, R * V(.075, .060, .045, .060, .035) * k, 8), FIRE, 'spine', R * .02)
        J = [stem + '0', stem + '1']
        for x, z, l, w in ((0, 0, 1.55, .20), (.13, -.06, .95, .13), (-.13, .05, 1.10, .14), (.02, .14, .72, .11)):
            f = e + F @ V(x, -.05, z) * R * k
            up = unit(d + V(0, .55, -.25) + F @ V(x, 0, z) * .8)
            sd = F @ V(1 if x <= 0 else -1, 0, .4)
            tongue(lick, [f, f + up * R * l * .36 * k + sd * R * .05, f + up * R * l * .70 * k - sd * R * .05, f + up * R * l * k + sd * R * .03], (R * w * k, R * w * 1.05 * k, R * w * .55 * k, R * .012), J, 9, cols=(LAVA, FIRE, GOLD, HOT), k=R * .02)
    sh += [vent, lava, lick]


# ---------------------------------------------------------------- how it moves
def moves(b, S):
    r, h, n = b.rig, b.h, S.n
    q = {1: 1.25, 2: 1.0, 3: .55}[n]     # how much it wriggles
    slow = {1: 1, 2: 1, 3: .6}[n]

    def trail(s, up=0.0, amp=0.0, t=0.0, curl=0.0, lag=.13):
        for i in range(4):
            b.nod(s, f'tail{i}', x=up if i == 0 else curl, y=amp * np.sin(2 * np.pi * (t - lag * i)))
        return s

    def show(s, jaw=0.0, shut=0.0, gill=0.0, meta=(0, 0, 0, 0), fl=(0, 0, 0)):
        p = b.pose(s, meta).rot('jaw', jaw)
        if n == 3:  # the vents' fire never stands still
            for i, x in enumerate(('smokeL', 'smokeR')):
                p.rot(x + '0', 7 * np.sin(6.28 * (fl[0] + .3 * i)) + fl[1], 0, 6 * np.sin(6.28 * (fl[0] + .35 + .4 * i)))
                p.rot(x + '1', 15 * np.sin(6.28 * (fl[0] - .2 + .3 * i)) + fl[1], 0, 13 * np.sin(6.28 * (fl[0] + .15 + .4 * i)))
                p.move(x + '0', y=S.rc * (.05 * np.sin(6.28 * (2 * fl[0] + .2 * i)) + fl[2]))
        for i, g in enumerate('abc'):
            p.sym(f'gill{g}0', 0, gill * (1 - .2 * i), gill * (.5 - .5 * i))
        return blink(p, shut)

    def idle(t):
        s = b.rest()
        br = wave(t, 2)
        s.hips = V(.02 * h * wave(t, 1), .020 * h * br, 0)
        tilt = keys(t, (.42, 0), (.48, 1, ease), (.70, 1), (.76, 0, ease))
        b.nod(s, 'chest', x=-1.5 * br - 3 * tilt)
        b.nod(s, 'neck', x=-2 * br, y=8 * q * wave(t, 1, .1))
        b.nod(s, 'head', x=1.5 * br, y=7 * q * wave(t, 1, .02), z=15 * slow * tilt)
        trail(s, 4, 15 * q, 2 * t, 3)
        return show(s, 2 + 2 * br, blinks(t, .15, .19, .62), 5 * wave(t, 3) + 14 * keys(t, (.44, 0), (.50, 1, ease_out), (.62, 0)), fl=(5 * t, -4, 0))

    def swim(s, t, amp, bob):
        """A newt's walk: the spine bends to each step, and the tail carries the bend on."""
        a = amp * wave(t, 1, .06)
        b.nod(s, 'hips', y=a, z=.3 * a)
        b.nod(s, 'spine', y=-.4 * a)
        b.nod(s, 'chest', y=-1.5 * a, z=-.35 * a)
        b.nod(s, 'neck', y=.5 * a)
        b.nod(s, 'head', y=.45 * a, z=-.25 * a, x=2 * wave(t, 2, .2))
        for i in range(4):
            b.nod(s, f'tail{i}', y=amp * (1.0 + .2 * i) * wave(t, 1, .56 - .13 * i))
        s.hips = s.hips + V(0, bob * h * wave(t, 2, .1), 0)

    def walked(s, t):
        swim(s, t, 11 * q, .030)
        trail(s, 5, 0, 0, 3)

    def ran(s, t):
        k = wave(t, 1, .20)
        b.nod(s, 'hips', x=9 * k)
        b.nod(s, 'chest', x=-12 * k)
        b.nod(s, 'neck', x=5 * k - 4)
        b.nod(s, 'head', x=5 * k)
        s.hips = s.hips + V(0, h * (.06 + .10 * wave(t, 1, .02)), 0)
        trail(s, 12 + 8 * wave(t, 1, .1), 6 * q, t, 5 * wave(t, 1, -.15))

    def lids(fn, at, lean):
        def g(t):
            p = blink(fn(t), blinks(t, at, w=.05) if at else 0)
            if n == 3:
                for i, x in enumerate(('smokeL', 'smokeR')):
                    p.rot(x + '0', lean * .5 + 6 * wave(t, 2, .3 * i), 0, 6 * wave(t, 1, .4 * i)).rot(x + '1', lean * .6 + 12 * wave(t, 2, .3 * i - .2), 0, 11 * wave(t, 1, .4 * i - .2))
            return p
        return g
    trot = [.02, .52, .56, .06]
    w, ws, wd = S.walk
    v, vs, vd = S.run
    walk = b.gait('Walk', w, ws, wd, .30 * h if n < 3 else .16 * h, 0.0, trot, (.02 * h, 0), walked)
    run = b.gait('Gallop', v, vs, vd, .42 * h if n < 3 else .26 * h, 0.0, [.02, .10, .50, .58], (.12 * h, 0), ran)

    coil = b.rest()
    coil.hips = V(0, -.16 * h, -.34 * h)
    b.nod(coil, 'hips', x=-4)
    b.nod(coil, 'chest', x=8)
    b.nod(coil, 'neck', x=-14)
    b.nod(coil, 'head', x=-10)
    trail(coil, 20, 0, 0, 10)

    def windup(t):
        k = ease_out(t)
        s = b.blend(b.rest(), coil, k)
        b.nod(s, 'hips', y=6 * np.sin(20 * t) * k * q)
        trail(s, 0, 16 * k, 3 * t)
        return show(s, 26 * k, 0, 34 * k, fl=(2 * t, 0, .12 * k))

    def strike(t):
        """A lunge and a bite, all in the first tenth of a second; then back on its heels."""
        out = keys(t, (0, 0), (.16, 1, ease_out), (.36, .9), (1, 0, ease))
        s = b.blend(coil, b.rest(), keys(t, (0, 0), (.12, 1), (1, 1)))
        s.hips = s.hips + V(0, .12 * h * np.sin(np.pi * min(1, t / .34)), .85 * h * out)
        b.nod(s, 'hips', x=-8 * out)
        b.nod(s, 'neck', x=12 * out)
        b.nod(s, 'head', x=keys(t, (0, 0), (.10, -14), (.18, 14, ease_in), (.5, 4), (1, 0)), z=14 * keys(t, (.18, 0), (.27, 1), (.38, -1), (.52, 0)))
        for k in (0, 1):
            s.feet[k] = V(0, .5 * h * np.sin(np.pi * min(1, t / .22)), .75 * h * out)
        for k in (2, 3):
            s.feet[k] = V(0, .2 * h * np.sin(np.pi * np.clip((t - .10) / .3, 0, 1)), .35 * h * keys(t, (.1, 0), (.38, 1), (1, 0)))
        trail(s, -8 * out, 10 * out, 2 * t)
        return show(s, keys(t, (0, 26), (.10, 40), (.18, 0, ease_in), (.5, 5), (1, 2)), 0, keys(t, (0, 34), (.18, -20), (1, 0)), fl=(2 * t, -30 * out, .12 * (1 - t)))

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.45, .5), (1, 0))
        s = b.rest()
        s.hips = h * V(.10, -.10, -.34) * e
        b.nod(s, 'neck', x=-12 * e, y=18 * e)
        b.nod(s, 'head', x=-10 * e, y=8 * e, z=-14 * e)
        trail(s, 16 * e, 14 * e, 2 * t)
        return show(s, 22 * e, e, -26 * e, fl=(t, 24 * e, -.1 * e))

    def faint(t):
        """It sways, its legs go out from under it, and it lies on its chin with its eyes shut."""
        sway = keys(t, (0, 0), (.16, 1, ease_out), (.34, -1), (.52, 0))
        k = keys(t, (.24, 0), (.58, 1, ease_in), (1, 1))
        j = keys(t, (.58, 0), (.68, 1, ease_out), (.80, 0))
        s = b.rest()
        s.hips = h * V(.10 * sway, -(1 - .82 * S.rb / h) * k + .05 * j, -.05 * k)
        b.nod(s, 'hips', z=9 * sway + 5 * k)
        b.nod(s, 'neck', x=10 * k, y=8 * k - 10 * sway)
        b.nod(s, 'head', x=2 * k, z=12 * sway + 7 * k)
        for i, (x, z) in enumerate(((.42, .30), (-.42, .10), (.36, -.30), (-.36, -.12))):
            s.feet[i] = h * V(x, 0, z) * k
            s.paws[i] = rot(0, np.sign(x) * 34 * k, 0)
        trail(s, -6 * k, 10 * (1 - k), t, 2 * k)
        for i in range(4):
            b.nod(s, f'tail{i}', y=7 * k)
        return show(s, 6 * k, min(1, k * 1.3 + .5 * abs(sway) * (t < .5)), -34 * k, fl=(2 * t, 0, -.75 * k))

    def joy(t):
        """Petted: eyes shut, chin up, dancing from one forefoot to the other while the whole tail end wags."""
        wag = wave(t, 3)
        up = .5 - .5 * np.cos(4 * np.pi * t)
        s = b.rest()
        s.hips = V(.07 * h * wag * q, .10 * h * up * slow, 0)
        b.nod(s, 'hips', y=11 * wag * q, z=4 * wag)
        b.nod(s, 'chest', x=-9 - 5 * up, y=-9 * wag * q)
        b.nod(s, 'neck', x=-12, y=-5 * wag)
        b.nod(s, 'head', x=-4 + 6 * up, z=13 * wave(t, 1))
        for i in (0, 1):
            s.feet[i] = V(0, .42 * h * max(0, wave(t, 2, .5 * i)) * slow, 0)
            s.paws[i] = rot(24 * max(0, wave(t, 2, .5 * i)))
        trail(s, 16, 26 * q, 3 * t, 6)
        return show(s, 14 + 6 * wave(t, 4), 1.0, 18 + 14 * wave(t, 4), fl=(2 * t, 0, .08 + .05 * wave(t, 4)))

    soles = [(b.rig.at(x) * [1, 0, 1], x) for x in ('hand_L', 'hand_R', 'foot_L', 'foot_R')]
    soles += [(V(x * S.H * .6, S.C[1] - S.H * .62, S.C[2] + z * S.H), 'head') for x in (-1, 0, 1) for z in (0, .7)]
    soles += [(V(0, V(p)[1] - q_, V(p)[2]), f'tail{i}') for i, (p, q_) in enumerate(zip(S.tail, S.tr))] + [(V(S.tip) - V(0, S.fin * .6, 0), 'tail3')]
    soles += [(V(x * S.rb * .5, V(p)[1] - S.rb * .82, V(p)[2]), j) for x in (-1, 1) for p, j in ((S.hips, 'hips'), (S.spine, 'spine'), (S.chest, 'chest'))]
    ground = b.grounded(faint, (np.array([p for p, _ in soles]), [j for _, j in soles]))
    return [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', ws, lids(walk, .3, -14), True), bake(r, 'run', vs, lids(run, None, -46), True), bake(r, 'windup', .5, windup), bake(r, 'strike', .55, strike),
            bake(r, 'hit', .4, hit), bake(r, 'death', 1.0, ground), bake(r, 'joy', 1.2, joy, True)]


__all__ = ['hollow', 'shift', 'without']
