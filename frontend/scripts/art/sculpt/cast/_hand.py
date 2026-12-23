"""The player's own hands, seen from behind their eyes: a fingerless leather glove, a forged ember-gold bracer, a rolled
sleeve. Sculpted as a right hand, palm down, fingers along -Z, thumb at -X; `mirror` turns the finished character into a
left. The skin weights are laid along each finger's own bones, since neighbouring fingers stand closer than any
distance blend can tell apart."""
import numpy as np

from _facets import Facets
from build import Character
from rig import Pose, Rig, bake, ease_in, ease_out, keys, wave
from sdf import MIRROR, Prim, Shell, V, ball, both, box, cone, ell, noise, plane, rot, shift, srgb, torus, without

SKIN, NAIL, KNUCKLE = '#DFA06C', '#F6D2B2', '#C97D50'
LEATHER, LEATHER2, THREAD = '#8E5532', '#553222', '#F0D6A0'
GOLD, GOLD2, RIM = '#E99A3A', '#8A4C1E', '#FFC766'
CLOTH, CLOTH2 = '#3F8090', '#64A9B2'
LINEN = '#EADCBC'
EMBER, EMBER2 = '#FF9A2E', '#FFE08A'

# name: knuckle, yaw toward the thumb, lengths of the three bones, radius
FINGERS = {
    'index': ((-0.0455, 0.002, -0.058), 7, (0.058, 0.037, 0.028), 0.0144),
    'middle': ((-0.0150, 0.006, -0.064), 1.5, (0.062, 0.040, 0.029), 0.0148),
    'ring': ((0.0150, 0.004, -0.059), -5, (0.058, 0.037, 0.028), 0.0142),
    'pinky': ((0.0425, -0.003, -0.048), -13, (0.046, 0.029, 0.025), 0.0126),
}
BEND = (10, 32, 58)   # how far each bone already points down in the clay
THUMB = [(-0.030, -0.012, 0.030), (-0.066, -0.020, -0.004), (-0.090, -0.024, -0.042), (-0.101, -0.028, -0.074)]
THUMB_R = (0.024, 0.0166, 0.0154, 0.0132)
HEM = 0.42              # how far along its first bone a finger leaves the glove
WRIST = V(0, 0, 0.050)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def points(name):
    p, yaw, ln, _ = FINGERS[name]
    out = [V(p)]
    for a, l in zip(BEND, ln):
        out.append(out[-1] + rot(-a, yaw, 0) @ V(0, 0, -l))
    return out


BONES = {**{n: points(n) for n in FINGERS}, 'thumb': [V(p) for p in THUMB]}


def segment(p, a, b):
    """Distance from each p to the bone a-b."""
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1)


def across(p, pts, i, w):
    """0 before joint i of a bone chain, 1 past it, blending over w metres either side of the joint's mitre plane."""
    a = pts[i] - pts[i - 1] if i else pts[1] - pts[0]
    b = pts[i + 1] - pts[i]
    n = a / np.linalg.norm(a) + b / np.linalg.norm(b)
    return smooth(-w, w, (p - pts[i]) @ (n / np.linalg.norm(n)))


def finger_weights(p, bones, only=None):
    """Weights over the hand's joints for points of a glove or a finger."""
    ix = {b: i for i, b in enumerate(bones)}
    W = np.zeros((len(p), len(bones)))
    names = [only] if only else list(FINGERS)
    D = np.stack([np.minimum(segment(p, BONES[n][0], BONES[n][1]), np.minimum(segment(p, BONES[n][1], BONES[n][2]), segment(p, BONES[n][2], BONES[n][3])))
                  - (THUMB_R[1] if n == 'thumb' else FINGERS[n][3]) for n in names], 1)
    pick = np.exp(-(D - D.min(1, keepdims=True)) / 0.0022)
    pick /= pick.sum(1, keepdims=True)
    for k, n in enumerate(names):
        pts = BONES[n]
        if n == 'thumb':
            a, b, c = np.ones(len(p)), across(p, pts, 1, 0.012), across(p, pts, 2, 0.009)
            W[:, ix['thumb0']] += (a - b)
            W[:, ix['thumb1']] += (b - b * c)
            W[:, ix['thumb2']] += b * c
        else:
            a, b = across(p, pts, 0, 0.013), across(p, pts, 1, 0.0085)
            W[:, ix[n + '0']] += pick[:, k] * a * (1 - b)
            W[:, ix[n + '1']] += pick[:, k] * a * b
            W[:, ix['wrist']] += pick[:, k] * (1 - a)
    if not only:  # the ball of the thumb: the glove leans on whichever is nearer, palm or thumb
        t = BONES['thumb']
        d = np.minimum(segment(p, t[0], t[1]) - 0.0225, segment(p, t[1], t[2]) - 0.0195)
        far = smooth(0.0, 0.040, (p - t[0]) @ (t[1] - t[0]) / np.linalg.norm(t[1] - t[0]))
        g = smooth(0.012, 0.002, d) * far * smooth(-0.030, -0.046, p[:, 0])
        b = across(p, t, 1, 0.012)
        W *= (1 - g)[:, None]
        W[:, ix['thumb0']] += g * (1 - b)
        W[:, ix['thumb1']] += g * b
        # The forearm's roll is shared out along the cuff, so a turned wrist does not wring the leather.
        a, b = smooth(0.050, 0.068, p[:, 2]), smooth(0.068, 0.088, p[:, 2])
        W[:, ix['twist']] = W[:, ix['wrist']] * a * (1 - b)
        W[:, ix['fore']] = W[:, ix['wrist']] * a * b
        W[:, ix['wrist']] *= 1 - a
    return W / W.sum(1, keepdims=True)


class HandShell(Shell):
    """A shell whose weights follow the finger bones; `finger` names the one it belongs to."""
    finger = None

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        return c, finger_weights(p, bones, self.finger)


class Ember(HandShell):
    """The stone is unlit, so its cut is painted: each facet by the way it faces."""

    def attributes(self, p, bones):
        W = np.zeros((len(p), len(bones)))
        W[:, bones.index(self.ops[0][4])] = 1
        n, _ = self.normal(p)
        f = np.clip(n @ (V(-0.45, 0.75, 0.48)), 0, 1)[:, None]
        low, mid, hot = srgb('#E2560F'), srgb(EMBER), srgb(EMBER2)
        return np.where(f < 0.6, low + (mid - low) * f / 0.6, mid + (hot - mid) * (f - 0.6) / 0.4), W


def on(shell, p, lift=0.0, up=(0, 1, 0)):
    """The place on a shell's surface that p falls to along -up, lifted off it."""
    p, up = V(p), V(up) / np.linalg.norm(up)
    s = np.linspace(-0.06, 0.06, 241)
    d = shell.field(p + s[:, None] * up)
    i = np.where(d < 0)[0]
    return p + up * ((s[i[-1]] if len(i) else 0) + lift)


def over(shell, thick, region):
    """A plate forged to a shell's own surface: what lies within `thick` of it, inside region."""
    return both(Prim(lambda p: shell.field(p) - thick, region.centre, region.radius), region)


def hand_rig():
    r = Rig()
    r.joint('root', None, (0, 0, 0))
    r.joint('fore', 'root', WRIST + V(0, 0, 0.012))
    r.joint('twist', 'fore', WRIST + V(0, 0, 0.012))
    r.joint('wrist', 'twist', WRIST)
    for n in FINGERS:
        for i in (0, 1):
            r.joint(f'{n}{i}', 'wrist' if i == 0 else f'{n}0', BONES[n][i])
    for i in (0, 1, 2):
        r.joint(f'thumb{i}', 'wrist' if i == 0 else f'thumb{i - 1}', THUMB[i])
    return r


def fingers():
    """One shell a finger, bare from the glove's hem to the tip, with its nail."""
    out = []
    for n in (*FINGERS, 'thumb'):
        P = BONES[n]
        s = HandShell(n, 0.0034, 230 if n != 'thumb' else 250, soft=0.006, edge=0.004)
        s.finger = n
        thumb = n == 'thumb'
        r = THUMB_R[1] if thumb else FINGERS[n][3]
        a, b, c, d = P
        up = lambda u, v: np.cross(np.cross(v - u, V(0, 1, 0)), v - u) / max(np.linalg.norm(np.cross(np.cross(v - u, V(0, 1, 0)), v - u)), 1e-9)
        U1, U2, U3 = up(a, b), up(b, c), up(c, d)
        if thumb:
            s.add(cone(b - (b - a) * 0.12, c, r * 0.98, r * 0.92), SKIN, 'thumb1', 0.006)
        else:
            s.add(cone(a + (b - a) * 0.35, b, r * 0.94, r * 0.90), SKIN, n + '0', 0.006)
            s.add(cone(b, c, r * 0.90, r * 0.86), SKIN, n + '1', 0.006)
        last = n + ('2' if thumb else '1')
        s.add(cone(c, d, r * 0.90, r * (0.84 if thumb else 0.76)), SKIN, last, 0.006)
        s.add(ell(c + (d - c) * 0.62 - U3 * r * 0.20, (r * 0.77, r * 0.76, r * 1.30), _look(d - c, U3)), SKIN, last, 0.008)     # the pad
        for q, u, w in ((b, U1 + U2, 1.0), (c, U2 + U3, 0.45)) if not thumb else ((c, U2 + U3, 1.0),):                          # knuckles
            u = u / np.linalg.norm(u)
            s.add(ell(q + u * r * 0.30, (r * 0.92, r * 0.80 * w, r * 0.86)), SKIN, last, 0.007)
            s.paint(ball(q + u * r * 1.05, r * 0.72), KNUCKLE, r * 0.9, 0.55)
        s.paint(ball(d, r * 1.1), '#E6936C', r, 0.5)
        out.append(s)
        k = HandShell(n + ' nail', 0.0018, 30, 'face', soft=0.006, edge=0.003, ao=0.3)
        k.finger = n
        e = (d - c) / np.linalg.norm(d - c)
        k.add(ell(d + e * r * 0.02 + U3 * r * 0.62, (r * 0.54, r * 0.20, r * 0.70), _look(e, U3)), NAIL, last, 0)
        out.append(k)
    return out


def _look(ahead, up):
    """The turn that carries +Y to up and +Z to ahead."""
    z = ahead / np.linalg.norm(ahead)
    x = np.cross(up, z)
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(z, x), z], 1)


def glove():
    g = HandShell('glove', 0.0036, 1140, soft=0.008, edge=0.004)
    for n, (p, _yaw, _l, r) in FINGERS.items():
        p = V(p)
        a, b = BONES[n][:2]
        g.add(cone((p[0] * 0.52, 0.001, 0.036), p, 0.0235, r + 0.0045), LEATHER, 'wrist', 0.013)
        g.add(ell(p + V(0, 0.0085, 0.001), (r * 1.0, r * 0.80, r * 1.15)), LEATHER, 'wrist', 0.009)     # knuckle
        g.add(cone(p, a + (b - a) * HEM, r + 0.0032, r + 0.0030), LEATHER, n + '0', 0.005)
        g.paint(ell(p + V(0, 0.012, 0.001), (r * 0.9, r * 0.8, r * 1.1)), '#B87A48', 0.006, 0.75)            # worn pale
    g.add(ell((0.036, -0.012, 0.012), (0.0185, 0.0190, 0.040)), LEATHER, 'wrist', 0.018)                 # heel of the hand
    g.add(cone(THUMB[0], THUMB[1], 0.0245, 0.0215), LEATHER, 'thumb0', 0.016)
    g.add(cone(THUMB[1], V(THUMB[1]) * 0.42 + V(THUMB[2]) * 0.58, 0.0208, 0.0194), LEATHER, 'thumb1', 0.010)
    g.add(cone((0, 0, 0.040), (0, 0, 0.100), 0.0350, 0.0400, flat=((0, 1, 0), 0.86)), LEATHER, 'fore', 0.022)
    g.cut(ell((0.0, -0.034, -0.012), (0.026, 0.012, 0.032)), 0.014)
    for n in (*FINGERS, 'thumb'):                                                                          # open the finger ends
        a, b = (BONES[n][0], BONES[n][1]) if n != 'thumb' else (V(THUMB[1]), V(THUMB[2]))
        r = FINGERS[n][3] if n != 'thumb' else 0.0166
        e = a + (b - a) * (HEM if n != 'thumb' else 0.58)
        g.paint(cone(e, e + (b - a) * 0.3, r * 1.5), LEATHER2, 0.004, 0.75)
    return g


def hems(g):
    """Rolled leather at each finger hole, and the seams' waxed thread."""
    h = HandShell('hems', 0.0028, 270, soft=0.006, edge=0.003, ao=0.7)
    for n in (*FINGERS, 'thumb'):
        a, b = (BONES[n][0], BONES[n][1]) if n != 'thumb' else (V(THUMB[1]), V(THUMB[2]))
        r = FINGERS[n][3] if n != 'thumb' else 0.0166
        e = a + (b - a) * (HEM if n != 'thumb' else 0.58)
        h.add(torus(e, r + 0.0016, 0.0036, (b - a)), LEATHER2, n + '0', 0)
    return h


def thread(g):
    t = HandShell('thread', 0.0018, 140, 'face', soft=0.006, edge=0.003, ao=0.0, light=0.0)
    for x0, z0, x1, z1 in ((-0.031, -0.046, -0.0265, 0.010), (0.030, -0.044, 0.0255, 0.012)):
        for i in range(4):
            u = (i + 0.5) / 4
            c = V(x0 + (x1 - x0) * u, 0, z0 + (z1 - z0) * u)
            t.add(cone(on(g, c - V(0.0008, 0, 0.0030), 0.0002), on(g, c + V(0.0008, 0, 0.0030), 0.0002), 0.0021), THREAD, 'wrist', 0)
    return t


def setting(g):
    """The ember's setting: a kite of forged gold bent to the back of the hand, a raised collar, and the stone."""
    c = V(0, 0, -0.010)
    top = on(g, c)
    u = np.linspace(0, 1, 5)[:-1]
    x, z = np.concatenate([(1 - u) ** 1.35, -u ** 1.35, -(1 - u) ** 1.35, u ** 1.35]), np.concatenate([u ** 1.35, (1 - u) ** 1.35, -u ** 1.35, -(1 - u) ** 1.35])
    x, z = x * 0.0320, np.where(z > 0, z * 0.0440, z * 0.0350)

    def row(k, lift):
        return np.array([on(g, c + V(a * k, 0, b * k), lift) for a, b in zip(x[::-1], z[::-1])])
    k = Facets('setting', bone='wrist', ao=0.5, light=0.3)
    k.turn([row(1, -0.002), row(1, 0.0046), row(0.80, 0.0058), row(0.75, 0.0036), row(0.35, 0.0040)], [GOLD2, RIM, GOLD2, GOLD])
    k.add(ell(top, (0.024, 0.003, 0.030)), GOLD, 'wrist', 0)
    s = HandShell('collar', 0.0024, 130, soft=0.01, edge=0.002, light=1.2)
    s.add(torus(top + V(0, 0.004, 0), 0.0152, 0.0042), RIM, 'wrist', 0)
    gem = Ember('ember', 0.0022, 80, 'glow', soft=0.01)
    gem.add(ell(top + V(0, 0.0055, 0), (0.0140, 0.0125, 0.0140)), EMBER, 'wrist', 0)
    for i in range(6):
        a = np.radians(i * 60 + 15)
        gem.cut(plane(top + V(0.0108 * np.cos(a), 0.0105, 0.0108 * np.sin(a)), (-np.cos(a), -0.9, -np.sin(a))), 0)
    gem.cut(plane(top + V(0, 0.0160, 0), (0, -1, 0)), 0)
    return [k, s, gem]


def bracer():
    """Forged plate: a raised rim that climbs over the wrist in a tongue, one chased chevron, a spark of the same stone."""
    R = lambda z: 0.0420 + (z - 0.060) * 0.105
    a = np.linspace(-1, 1, 33)[:-1]
    th = -np.pi * np.sign(a) * np.abs(a) ** 1.35                                                             # closer set at the tongue
    tongue = np.exp(-(th / 0.42) ** 2) - 0.32 * np.exp(-((np.abs(th) - 1.0) / 0.42) ** 2)

    def row(z, lift, climb):
        zs = z + climb * tongue
        r = R(zs) + lift
        return np.stack([r * np.sin(th), r * 0.90 * np.cos(th), zs], 1)
    F, B, C = -0.027, -0.024, 0.010
    rows = [row(0.0960, -0.0050, F), row(0.0925, 0.0030, F), row(0.0945, 0.0052, F), row(0.1010, 0.0052, F), row(0.1030, 0.0004, F),
            row(0.1330, 0.0004, B), row(0.1350, 0.0034, B), row(0.1395, 0.0034, B), row(0.1415, 0.0004, B),
            row(0.1650, 0.0004, C), row(0.1670, 0.0050, C), row(0.1750, 0.0050, C), row(0.1775, -0.0040, C)]
    b = Facets('bracer', bone='fore', ao=0.55, light=0.3)
    b.turn(rows, [GOLD2, RIM, RIM, GOLD2, GOLD, GOLD2, RIM, GOLD2, GOLD, GOLD2, RIM, GOLD2])
    b.add(cone((0, 0, 0.100), (0, 0, 0.165), R(0.100), R(0.165), flat=((0, 1, 0), 0.9)), GOLD, 'fore', 0)
    seat = V(0, R(0.0965) * 0.90 + 0.0010, 0.0990)
    s = Shell('seat', 0.0024, 110, edge=0.002, light=1.2)
    s.add(torus(seat, 0.0090, 0.0034, (0, 1, -0.1)), RIM, 'fore', 0)
    e = Ember('spark', 0.0020, 56, 'glow')
    e.add(ell(seat + V(0, 0.0010, 0), (0.0084, 0.0072, 0.0084)), EMBER, 'fore', 0)
    return [b, s, e]


def sleeve():
    s = Shell('sleeve', 0.0070, 200, soft=0.03, edge=0.006)
    wr = lambda p: 0.0045 * noise(p * V(1, 1, 1.7), 0.045, 4) + 0.0015 * noise(p, 0.02, 9)
    s.add(shift(cone((0, 0, 0.225), (0, -0.004, 0.62), 0.0600, 0.0740), lambda p: wr(p) + 0.0055 * noise(p * V(1, 1, 0.55) + 3, 0.060, 7)), CLOTH, 'fore', 0.01)
    s.add(cone((0, 0, 0.158), (0, 0, 0.235), 0.0440, 0.0520), CLOTH, 'fore', 0.004)                         # what shows under the plate
    r = Shell('roll', 0.0050, 310, soft=0.03, edge=0.004)
    r.add(shift(torus((0, 0, 0.196), 0.0505, 0.0150, (0.06, 0.05, 1)), wr), CLOTH2, 'fore', 0.004)
    r.add(shift(torus((0, 0, 0.219), 0.0560, 0.0155, (-0.05, -0.03, 1)), wr), CLOTH, 'fore', 0.004)
    return [r, s]


def wraps(g):
    """The off hand's wrist: linen wound twice, its tail tucked, and a plain gold ring."""
    s = HandShell('linen', 0.0032, 240, soft=0.01, edge=0.002)
    ball_ = Prim(lambda p: np.linalg.norm(p - V(0, 0, 0.056), axis=1) - 0.062, (0, 0, 0.056), 0.062)
    for z, tilt, thick in ((0.040, 0.10, 0.0066), (0.0535, -0.12, 0.0082), (0.066, 0.08, 0.0070)):
        band = Prim(lambda p, z=z, k=tilt: np.abs(p[:, 2] - z - k * p[:, 0]) - 0.0075, (0, 0, z), 0.07)
        s.add(over(g, thick, both(band, ball_)), LINEN, 'wrist', 0.001)
    a, b = BONES['middle'][0], BONES['middle'][1]
    r = HandShell('ring', 0.0022, 90, soft=0.006, edge=0.002, light=1.2)
    r.finger = 'middle'
    r.add(torus(a + (b - a) * 0.70, FINGERS['middle'][3] * 0.98, 0.0030, b - a), GOLD, 'middle0', 0)
    return [s, r]


def strap(g):
    s = HandShell('strap', 0.0032, 200, soft=0.01, edge=0.002)
    band = lambda z, w: Prim(lambda p: np.abs(p[:, 2] - z - 0.10 * p[:, 0]) - w, (0, 0, z), 0.07)
    s.add(over(g, 0.0056, both(band(0.047, 0.0085), Prim(lambda p: np.linalg.norm(p - V(0, 0, 0.047), axis=1) - 0.058, (0, 0, 0.047), 0.058))), LEATHER2, 'wrist', 0)
    k = HandShell('buckle', 0.0024, 130, soft=0.01, edge=0.002)
    c = on(g, (0.014, 0, 0.0485), 0.0045)
    R = rot(0, -6, -14)
    k.add(without(box(c, (0.0115, 0.0030, 0.0125), 0.0022, R), box(c, (0.0066, 0.02, 0.0076), 0.001, R)), GOLD, 'wrist', 0)
    k.add(cone(c + R @ V(-0.010, 0.0022, 0), c + R @ V(0.009, 0.0022, 0), 0.0018), GOLD, 'wrist', 0)
    return [s, k]


def make_right(name='hand-right', off=False):
    r = hand_rig()
    g = glove()
    shells = [g, hems(g), thread(g), *setting(g), *(wraps(g) if off else strap(g)), *bracer(), *sleeve(), *fingers()]
    return Character(name, r, shells, clips(r), size=0.40)


# --- How they move ------------------------------------------------------------------------------------------------------
# A shape of the hand: (bend at the knuckle, bend at the middle joint, spread toward the thumb) for each finger, three
# turns for each thumb joint, and where the wrist sits and faces. Shapes blend, so every clip starts from another's pose.
def shape(curl, thumb, wrist=(0, 0, 0), fore=(0, 0, 0), at=(0, 0, 0)):
    return [np.array(x, float) for x in (curl, thumb, wrist, fore, at)]


def mix(a, b, t):
    return [x * (1 - t) + y * t for x, y in zip(a, b)]


REST = shape([(-6, 2, 3), (1, 8, 1), (8, 15, -1), (13, 20, -2)], [(0, 0, 0), (0, -6, 0), (0, -10, 0)], wrist=(4, 0, 0))
OPEN = shape([(-16, -20, 7), (-14, -20, 1), (-14, -19, -6), (-14, -18, -14)], [(6, 26, -6), (4, 12, 0), (0, 8, 0)], wrist=(-14, 0, 0))
FIST = shape([(70, 84, -7), (72, 86, -1), (73, 86, 5), (74, 86, 12)], [(-31, 17, 38), (6, -34, 3), (8, -23, 1)], wrist=(0, 0, 0))
GRIP = shape([(65, 70, -7), (70, 61, -1), (66, 57, 5), (58, 44, 12)], [(-36, 25, 51), (15, -24, -7), (23, -25, -8)],
             wrist=(0, 0, -78), fore=(24, 9, 14), at=(0.035, 0, -0.007))
HOLD = shape([(-4, 26, 5), (0, 30, 1), (2, 30, -5), (4, 28, -12)], [(10, 14, 30), (0, -4, 0), (0, -14, 0)], wrist=(8, 0, 180), fore=(0, 0, 60), at=(0, -0.004, 0))


def pose(r, sh, breathe=0.0, t=0.0):
    curl, thumb, wrist, fore, at = sh
    p = Pose(r)
    p.move('fore', *at).rot('fore', *fore)
    p.rot('twist', 0, 0, (wrist[2] - fore[2]) * 0.5)
    R = p.R[r.i('fore')] @ p.R[r.i('twist')]
    p.R[r.i('wrist')] = R.T @ rot(0, 0, wrist[2]) @ rot(wrist[0], wrist[1], 0)
    for k, n in enumerate(FINGERS):
        a, b, s = curl[k]
        w = breathe * wave(t, 1, 0.10 * k)
        Y = rot(0, FINGERS[n][1], 0)
        p.R[r.i(n + '0')] = Y @ rot(0, s, 0) @ rot(-(a + 2.2 * w), 0, 0) @ Y.T
        p.R[r.i(n + '1')] = Y @ rot(-(b + 3.0 * w), 0, 0) @ Y.T
    for k in range(3):
        x, y, z = thumb[k]
        p.R[r.i(f'thumb{k}')] = rot(x, y + 1.5 * breathe * wave(t, 1, 0.4), z)
    return p


def clips(r):
    def loop(sh, b):
        return lambda t: pose(r, sh, b, t)

    def cast(t):
        # Shut, then flung open past the mark, then easing home.
        e = keys(t, (0, 0), (0.16, -0.25), (0.42, 1.18, ease_out), (0.62, 0.96), (0.78, 1.0), (1, 0.0))
        shut = keys(t, (0, 0), (0.16, 1), (0.42, 0), (1, 0))
        s = mix(mix(REST, FIST, 0.75 * shut), OPEN, max(e, 0))
        p = pose(r, s)
        return p.move('fore', z=0.02 * shut - 0.035 * max(e, 0))

    def punch(t):
        e = keys(t, (0, 0), (0.22, 1, ease_out), (0.68, 1), (1, 0))
        z = keys(t, (0, 0), (0.18, 0.03), (0.42, -0.10, ease_out), (0.60, -0.08), (1, 0))
        return pose(r, mix(REST, FIST, e)).move('fore', z=z)

    def reach(t):
        o = keys(t, (0, 0), (0.36, 1, ease_out), (0.52, 1), (0.74, 0))
        f = keys(t, (0.50, 0), (0.70, 1.04, ease_in), (0.80, 1), (1, 0))
        z = keys(t, (0, 0), (0.45, -0.09, ease_out), (0.68, -0.07), (1, 0))
        s = mix(mix(REST, OPEN, 0.85 * o), FIST, 0.9 * f)
        s[2] = s[2] + V(0, 0, -30) * max(o, f)
        s[3] = s[3] + V(0, 0, -14) * max(o, f)
        return pose(r, s).move('fore', z=z)

    return [bake(r, 'rest', 2.5, loop(REST, 1.0), True), bake(r, 'grip', 2.5, loop(GRIP, 0.35), True), bake(r, 'hold', 2.5, loop(HOLD, 0.8), True),
            bake(r, 'cast', 0.35, cast), bake(r, 'punch', 0.3, punch), bake(r, 'reach', 0.5, reach)]


def mirror(ch, name):
    """The same character seen in a glass: a right hand becomes a left."""
    M = np.diag(MIRROR)
    for s in ch.shells:
        s.ops = [(o, p.mirrored(), k, c, b) for o, p, k, c, b in s.ops]
        s.paints = [(p.mirrored(), c, f, w) for p, c, f, w in s.paints]
        if isinstance(s, Facets):
            s.v, s.n = [(np.array(v) * MIRROR)[::-1] for v in s.v], [(np.array(n) * MIRROR)[::-1] for n in s.n]
        elif isinstance(s, HandShell) and not isinstance(s, Ember):
            s.__class__ = LeftShell
    ch.rig.pos = [p * MIRROR for p in ch.rig.pos]
    ch.clips = [(n, t, {j: M @ R @ M for j, R in rs.items()}, {j: m * MIRROR for j, m in ms.items()}) for n, t, rs, ms in ch.clips]
    ch.name = name
    return ch


class LeftShell(HandShell):
    def attributes(self, p, bones):
        c, _ = Shell.attributes(self, p, bones)
        return c, finger_weights(p * MIRROR, bones, self.finger)


# What each colour is made of (matter.py); the stones are the game's to light.
MATTER = {SKIN: 'skin', NAIL: 'smooth', KNUCKLE: 'skin', LEATHER: 'leather', LEATHER2: 'leather', THREAD: 'cloth', GOLD: 'metal', GOLD2: 'metal', RIM: 'metal', CLOTH: 'cloth', CLOTH2: 'cloth', LINEN: 'cloth', '*': 'leather'}
APART = True
FINE = {'*': .55}
