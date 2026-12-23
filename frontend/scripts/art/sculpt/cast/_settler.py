"""What the two Settlers share: a head with a face that blinks and gasps, cloth that hugs what is under it, a tool held
in a closed fist, and the clips of plain folk who would rather not fight."""
import numpy as np

from _folk import *  # noqa: F403
from rig import back, bake, frame
from sdf import Shell, both, bezier, hollow, plane, shift, torus

SCALE = 1.34
WALK_MPS, WALK_S, RUN_MPS, RUN_S, RUN_STANCE = 0.9, 1.2, 2.4, 0.64, 0.40
INK, HAND = '#2B1C1A', 1.34


def settler_rig(**kw):
    """folk_rig and the parts of the face that change: open and shut eyes, a smile and a gasp, all sat on the head."""
    r = folk_rig(**kw)
    h = r.at('head')
    r.joint('eyes', 'head', h + V(0, 0.15, 0.10)).joint('lids', 'head', h + V(0, 0.15, 0.10)).joint('brows', 'head', h + V(0, 0.21, 0.10))
    r.joint('smile', 'head', h + V(0, 0.06, 0.10)).joint('gasp', 'head', h + V(0, 0.06, 0.10))
    d = r.at('hand_L') - r.at('fore_L')
    r.joint('fing_L', 'hand_L', r.at('hand_L') + d / np.linalg.norm(d) * 0.074 * HAND, sym=True)
    return r


HIDE = 0.05   # how far a face part is pushed into the head when it is not in use


class Head:
    """A head built on the head joint: `at` turns offsets from that joint into places."""

    def __init__(self, rig, skin, blush, tris=850, nose=1.0, jaw=1.0, wide=1.0, shade=1.0):
        self.rig, self.o, self.skin = rig, rig.at('head'), skin
        a, h = self.at, Shell('head', 0.009, tris, soft=0.03, ao=shade)
        h.add(ell(a(0, 0.185, -0.012), (0.150 * wide, 0.148, 0.152)), skin, 'head', 0.05)
        h.add(ell(a(0, 0.085, 0.030), (0.112 * wide * jaw, 0.098, 0.108)), skin, 'head', 0.07)
        h.add(ell(a(0, 0.020, 0.080), (0.058 * jaw, 0.036, 0.040)), skin, 'head', 0.05)                                  # chin
        h.add(ball(a(0.068 * wide, 0.088, 0.088), 0.044), skin, 'head', 0.04, sym=True)                                  # cheek
        h.cut(ell(a(0.060, 0.158, 0.172), (0.046, 0.042, 0.030)), 0.05, sym=True)                                        # the eye's bed
        h.add(cone(a(0, 0.165, 0.128), a(0, 0.122, 0.150 + 0.014 * nose), 0.014, 0.024 * nose), skin, 'head', 0.02)
        h.add(ell(a(0, 0.112, 0.152 + 0.016 * nose), V(0.030, 0.025, 0.026) * nose), skin, 'head', 0.012)
        h.add(ell(a(0.150 * wide, 0.132, -0.008), (0.020, 0.044, 0.032), rot(0, 24, -12)), skin, 'head', 0.012, sym=True)
        h.cut(ell(a(0.166 * wide, 0.134, 0.004), (0.010, 0.024, 0.014), rot(0, 24, -12)), 0.008, sym=True)
        h.add(cone(rig.at('neck') - V(0, 0.05, 0.0), a(0, 0.05, -0.02), 0.060, 0.056), skin, 'neck', 0.03)
        h.paint(ell(a(0.080 * wide, 0.082, 0.120), (0.034, 0.026, 0.04)), blush, 0.03, 0.75, sym=True)
        h.paint(ell(a(0, 0.110, 0.185), V(0.03, 0.024, 0.03) * nose), blush, 0.02, 0.6)
        self.shell = h

    def at(self, x, y, z):
        return self.o + V(x, y, z)

    def front(self, x, y):
        """The skin's front at (x, y) from the head joint."""
        z = np.linspace(0.26, 0.0, 261)
        p = self.o + np.stack([np.full(261, x), np.full(261, y), z], 1)
        return z[np.argmax(self.shell.field(p) < 0)]

    def line(self, sh, pts, radii, colour, bone, out=0.0, sink=0.0, n=8):
        """A stroke drawn on the skin through (x, y) points; sink hides it inside the head at rest."""
        P = [self.at(x, y, self.front(x, y) + out - sink) for x, y in pts]
        sh.add(curve(P, radii, n), colour, bone, 0)

    def face(self, brow, smile=((-0.036, 0.052), (0.004, 0.040), (0.042, 0.056)), eye=1.15, gasp=0.044, brow_y=0.214, brow_r=0.011):
        a, out = self.at, []
        e, w = (Shell(n, 0.0045 if n == 'eyes' else 0.003, k, kind='face', light=0, ao=0, edge=0.002) for n, k in (('eyes', 150), ('glints', 72)))
        for s in (1, -1):
            z = self.front(s * 0.060, 0.150)
            tilt = rot(-6, s * 16, 0)
            e.add(ell(a(s * 0.060, 0.150, z - 0.002), V(0.0250, 0.0365, 0.011) * eye, tilt), INK, 'eyes', 0)
            w.add(ell(a(s * 0.060 - 0.006, 0.150 + 0.015 * eye, z + 0.0085), V(0.0095, 0.0115, 0.006) * eye), '#FFFFFF', 'eyes', 0)
        out += [e, w]
        f = Shell('face', 0.0045, 250, kind='face', light=0, ao=0.2, edge=0.002, soft=0.001)
        for s in (1, -1):
            self.line(f, [(s * 0.034, 0.146), (s * 0.060, 0.137), (s * 0.087, 0.147)], (0.006, 0.0085, 0.005), INK, 'lids', sink=HIDE)
            self.line(f, [(s * 0.030, brow_y - 0.004), (s * 0.062, brow_y + 0.008), (s * 0.094, brow_y - 0.008)], (brow_r, brow_r * 1.15, brow_r * 0.5), brow, 'brows', 0.002)
        self.line(f, smile, (0.004, 0.0062, 0.004), '#7A2F2C', 'smile', 0.0)
        f.add(ell(a(0.002, gasp, self.front(0, gasp) - 0.002 - HIDE), (0.028, 0.030, 0.012)), '#5A1F22', 'gasp', 0)
        out.append(f)
        return out


def express(p, shut=0.0, gasp=0.0, brows=0.0):
    """Shut the eyes, drop the jaw, lift the brows (each 0 or 1; the swap takes a frame)."""
    for joint, show in (('lids', shut), ('eyes', 1 - shut), ('gasp', gasp), ('smile', 1 - gasp)):
        rest_out = joint in ('eyes', 'smile')
        p.move(joint, z=HIDE * (show - 1) if rest_out else HIDE * show)
    return p.move('brows', y=0.016 * brows, z=-0.002 * brows)


def blink(t, *times, width=0.022):
    return float(any(abs(t - q) < width for q in times))


def hug(under, out, where, wall=0.014):
    """A layer of cloth `out` proud of the shells or prims in `under`, only inside the prim `where`."""
    fs = [u.field if isinstance(u, Shell) else u for u in under]

    def f(p):
        d = np.min([g(p) for g in fs], 0)
        return np.maximum(np.maximum(d - out, -d - wall), where(p))
    return Prim(f, where.centre, where.radius)


def strap(pts, half, front=None, n=14):
    """The space within `half` metres of a curve: where a strap runs. front (1 or -1) ignores depth and keeps that side."""
    P = bezier(pts, n)
    flat = V(1, 1, 0) if front else V(1, 1, 1)

    def f(p):
        d = np.full(len(p), 9.0)
        for a, b in zip(P * flat, P[1:] * flat):
            ab = b - a
            u = np.clip(((p * flat - a) @ ab) / (ab @ ab), 0, 1)
            d = np.minimum(d, np.linalg.norm(p * flat - a - u[:, None] * ab, axis=1))
        return np.maximum(d - half, -p[:, 2] * front) if front else d - half
    c = P.mean(0)
    return Prim(f, c, np.linalg.norm(P - c, axis=1).max() + half + (0.2 if front else 0))


def ring(a, b, at, r, w, sq=1.0):
    """A rolled cuff round the limb from a to b, at `at` (0..1) of its length."""
    a, b = V(a), V(b)
    return torus(a + (b - a) * at, r, w, axis=b - a)


def clog(sh, rig, colour, sole, tall=0.10, size=1.0):
    x, y, _ = rig.at('foot_L')
    s = size
    sh.add(cone((x - 0.002, y + tall, -0.012), (x, y + 0.01, -0.016), 0.054 * s, 0.054 * s), colour, 'foot_L', 0.02, sym=True)
    sh.add(cone((x, 0.055, -0.035), (x + 0.010, 0.050, 0.095 * s), 0.052 * s, 0.056 * s, flat=((0, 1, 0), 0.92)), colour, 'foot_L', 0.03, sym=True)
    sh.keep(plane((0, 0.003, 0), (0, -1, 0)), 0.005)
    sh.paint(box((0, 0.0, 0.04), (0.4, 0.024, 0.4), 0.004), sole, 0.006)


def hands(sh, rig, skin, curl=0.5, thick=1.04):
    """_folk's hands, the four fingers hung on a joint of their own so a fist can open into a wave."""
    n = len(sh.ops)
    hand(sh, rig, skin, HAND, curl=curl, thick=thick, spread=1.22)
    for i in range(n + 2, n + 18):
        op, prim, k, c, bone = sh.ops[i]
        sh.ops[i] = (op, prim, k, c, bone.replace('hand', 'fing'))


def onto(prims, x, y, side, out=0.0):
    """The place on a body at (x, y), in front (side 1) or behind (-1), `out` proud of it."""
    z = np.linspace(0.3, 0.0, 301) * side
    P = np.stack([np.full(301, x), np.full(301, y), z], 1)
    d = np.min([q.field(P) if isinstance(q, Shell) else q(P) for q in prims], 0)
    return V(x, y, z[np.argmax(d < out)])


# --- Holding and placing ---------------------------------------------------------------------------------------------
def place(p, joint, pos, R):
    """Put a joint at a place in the world, whatever its parent does: a tool that is planted, or let go."""
    r = p.rig
    i = r.i(joint)
    PR, pp = p.world(r.names[r.parent[i]])
    p.R[i] = PR.T @ R
    p.T[i] = PR.T @ (V(pos) - pp) - r.offset(i)
    return p


def along(s, hint=(0, 0, 1)):
    """The turn that lays +Y along s, +Z as near hint as it can."""
    y = V(s) / np.linalg.norm(s)
    z = V(hint) - y * (V(hint) @ y)
    z /= np.linalg.norm(z)
    return np.stack([np.cross(y, z), y, z], 1)


def arm(p, side, target, pole, end_rot=None):
    """Pose.reach for an arm. reach() twists a limb by the pole itself, so an upper arm that swings through the pole (an
    elbow drawn back in a run), or a chest that lies down, flips it half round. This twists it by the plane it bends in."""
    r = p.rig
    u, l, e = 'arm' + side, 'fore' + side, 'hand' + side
    PR = p.world(r.names[r.parent[r.i(u)]])[0]
    p.R[r.i(u)] = np.eye(3)
    root = p.world(u)[1]
    d1, d2 = r.offset(r.i(l)), r.offset(r.i(e))
    a, b = np.linalg.norm(d1), np.linalg.norm(d2)
    to = V(target) - root
    dist = max(np.linalg.norm(to), 1e-6)
    x, full = to / dist, (a + b) * 0.985
    D = min(dist, full) if dist < full * 0.96 else full * (1 - 0.04 * np.exp(-(dist - full * 0.96) / (full * 0.04)))
    D = max(D, abs(a - b) + 0.03)
    ca = np.clip((a * a + D * D - b * b) / (2 * a * D), -1, 1)
    n = np.cross(x, V(pole))
    n /= np.linalg.norm(n)
    knee = x * (a * ca) + np.cross(n, x) * (a * np.sqrt(1 - ca * ca))

    def turn(rest, now):
        m = np.cross(rest, V(0, 0, -1))     # an elbow rests bent backward
        return frame(now, np.cross(n, now)) @ frame(rest, np.cross(m, rest)).T
    Ru, Rl = turn(d1, knee), turn(d2, x * D - knee)
    p.R[r.i(u)], p.R[r.i(l)] = PR.T @ Ru, Ru.T @ Rl
    if end_rot is not None:
        p.R[r.i(e)] = Rl.T @ end_rot
    return p


def reach_body(p, side, at, pole=(0.35, -0.25, -1), turn=None):
    """A hand to a place given from the chest's rest frame; pole and turn are the chest's too."""
    sg = 1 if side == '_L' else -1
    CR, cp = p.world('chest')
    return arm(p, side, cp + CR @ (V(at) - p.rig.at('chest')), CR @ V(pole[0] * sg, pole[1], pole[2]), None if turn is None else CR @ turn)


def unfold(p, side, amount):
    """Open the fingers: 0 is the fist they rest in, 1 a flat hand."""
    r, sg = p.rig, 1 if side == '_L' else -1
    d = r.at('hand' + side) - r.at('fore' + side)
    inn = np.cross(V(0, 0, 1), d)
    x, y, z = np.cross(inn * (-sg * np.sign(inn[0])), d) / (np.linalg.norm(inn) * np.linalg.norm(d))
    a = np.radians(40 * amount)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    i = r.i('fing' + side)
    p.R[i] = np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
    return p


def grip(p, side, pos, shaft, fingers, size=HAND, pole=(0.8, -0.4, -1), thumb_up=True):
    """Close a fist round a shaft at pos: the shaft runs through the fist toward the thumb, the fingers point on."""
    r, sg = p.rig, 1 if side == '_L' else -1
    d = r.at('hand' + side) - r.at('fore' + side)
    d /= np.linalg.norm(d)
    o = V(0, 0, 1) - d * d[2]
    o /= np.linalg.norm(o)
    s = V(shaft) / np.linalg.norm(shaft) * (1 if thumb_up else -1)
    f = V(fingers) - s * (V(fingers) @ s)
    f /= np.linalg.norm(f)
    R = np.stack([f, s, np.cross(f, s)], 1) @ np.stack([d, o, np.cross(d, o)], 1).T
    inn = np.cross(o, d) * sg
    inn = R @ (inn if inn[0] * sg < 0 else -inn)
    CR = p.world('chest')[0]
    return arm(p, side, V(pos) - f * 0.065 * size - inn * 0.030 * size, CR @ V(pole[0] * sg, pole[1], pole[2]), R)


def aim(r, side, fingers, palm):
    """The turn that points a hand's fingers and faces its palm the ways given."""
    sg = 1 if side == '_L' else -1
    d = r.at('hand' + side) - r.at('fore' + side)
    d /= np.linalg.norm(d)
    n = np.cross(V(0, 0, 1), d)
    n *= -1 if n[0] * sg > 0 else 1
    n /= np.linalg.norm(n)
    f = V(fingers) / np.linalg.norm(fingers)
    m = V(palm) - f * (V(palm) @ f)
    m /= np.linalg.norm(m)
    return np.stack([f, m, np.cross(f, m)], 1) @ np.stack([d, n, np.cross(d, n)], 1).T


def pace(r, p, t, stride, lift, stance=0.6, toe_out=8, **kw):
    """_folk's gait, each foot lifted by what its own sole needs to roll over heel and toe without sinking."""
    gait(r, p, t, stride, lift=lift, stance=stance, toe_out=toe_out, **kw)
    for s, sg, ph in (('_L', 1, t), ('_R', -1, t + 0.5)):
        f = r.at('foot' + s)
        z, y, pitch, _ = step(ph, stride, lift, stance)
        a = np.sin(np.radians(pitch))
        p.reach('thigh' + s, 'shin' + s, 'foot' + s, (f[0], f[1] + y + (0.075 * a if a > 0 else -0.075 * a), f[2] + z), (sg * 0.12, 0, 1), rot(0, sg * toe_out, 0) @ rot(pitch, 0, 0))
    return p


def lie(p, t, knee=(0.16, 0.05), spread=(0.02, 0.05), hip_y=0.13, away=0.05, turn=0.0):
    """The legs of a gentle faint: down on the seat, then back, the heels sliding out. Returns how far down (sit, lie)."""
    r = p.rig
    sit = keys(t, (0.16, 0), (0.48, 1, ease_in), (0.54, 0.96), (0.60, 1))
    down = keys(t, (0.46, 0), (0.80, 1, ease_in), (0.87, 0.95), (0.94, 1))
    y0 = r.at('hips')[1]
    p.move('hips', y=(hip_y - y0) * sit, z=(away - 0.16) * sit + 0.16 * down).rot('hips', 0, 0, turn * down).rot('hips', -12 * sit - 76 * down)
    for i, (s, sg) in enumerate((('_L', 1), ('_R', -1))):
        f = r.at('foot' + s)
        reach_ = (y0 - 0.05) * (0.93 - knee[i])
        g = V(f[0] + sg * spread[i], f[1] * (1 - down) + 0.055 * down + 0.045 * np.sin(np.pi * min(1, sit)), f[2] + (away + reach_) * sit)
        p.reach('thigh' + s, 'shin' + s, 'foot' + s, g, (sg * 0.25, 1.0 * sit, 1 - 0.7 * sit), rot(-62 * sit, 0, 0) @ rot(0, sg * (8 + 22 * down), 0))
    return sit, down


def stride(mps, seconds, stance=0.6):
    """stride_for in the clay's own metres."""
    return stride_for(mps / SCALE, seconds, stance)
