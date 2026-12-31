"""A four-legged beast that walks, from how one is built and how its feet fall: python3 dog.py makes the takes (Dog_*.npz) that the beasts' moves are cut
from (moves/_beast.py and its kin). Nothing in it was recorded of any animal and no other work is in it: it is a hound's frame, the order and share of
a stride that each foot is down in every gait, as the books on gait have them, a back that bends where a hound's does, and keys for what is no gait.

A foot that is down stands where it was put, in the world: the body goes over it. A foot in the air goes from where it left to where the body will want
it. Everything else follows from the hips, which rise and fall as the legs let them."""
import numpy as np

import body  # noqa: F401 (where the sculpts' own modules are)
from rig import rot
from source import HOME

FPS = 60
# Standing square, metres: a hound half a metre at the shoulder, looking along +z, its left at +x.
MIDDLE = {'Hips': (0, .470, 0), 'Spine': (0, .470, 0), 'Spine1': (0, .440, .190), 'Neck': (0, .448, .410), 'Head': (0, .508, .540), 'HeadSite': (0, .522, .705),
          'Tail': (0, .462, -.068), 'Tail1': (0, .360, -.125), 'Tail1Site': (0, .250, -.172)}
SIDE = {'Shoulder': (.043, .414, .386), 'Arm': (.088, .368, .434), 'ForeArm': (.098, .255, .334), 'Hand': (.064, .086, .362), 'HandSite': (.056, .022, .392),
        'UpLeg': (.052, .393, -.058), 'Leg': (.074, .264, .030), 'Foot': (.060, .128, -.090), 'FootSite': (.060, .020, -.084)}
REST = {k: np.array(v, float) for k, v in MIDDLE.items()} | {s + k: np.array(v) * [x, 1, 1] for s, x in (('Left', 1.0), ('Right', -1.0)) for k, v in SIDE.items()}
BONES = list(REST)
FEET = {'HL': ('Left', 'Foot'), 'HR': ('Right', 'Foot'), 'FL': ('Left', 'Hand'), 'FR': ('Right', 'Hand')}


def smooth(u):
    """0 to 1 with neither a jolt nor a jerk."""
    u = np.clip(u, 0, 1)
    return u ** 3 * (u * (6 * u - 15) + 10)


def through(keys, t):
    """A line through (when, value) keys that slows for each turn and never overshoots one."""
    x, y = np.array([k[0] for k in keys], float), np.array([k[1] for k in keys], float)
    if len(x) == 1:
        return float(y[0])
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.zeros(len(x))
    for i in range(1, len(x) - 1):
        m[i] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    t = np.clip(t, x[0], x[-1])
    i = int(np.clip(np.searchsorted(x, t, 'right') - 1, 0, len(h) - 1))
    u = (t - x[i]) / h[i]
    return ((1 + 2 * u) * (1 - u) ** 2) * y[i] + u * (1 - u) ** 2 * h[i] * m[i] + u * u * (3 - 2 * u) * y[i + 1] + u * u * (u - 1) * h[i] * m[i + 1]


def swung(a, b):
    """The least turn that takes the way a to the way b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / max(1 + c, 1e-6)


def built(hips, turn, feet):
    """The whole body from where its hips are, how each part of its trunk is turned (degrees: nose down, to its left, over to its right) and where its
    feet are: feet[name] = (place of the toes, how far the last length of the leg leans, toes behind)."""
    P, R = {'Hips': np.array(hips, float)}, {k: rot(*turn.get(k, (0, 0, 0))) for k in ('Hips', 'Spine', 'Spine1', 'Neck', 'Head', 'Tail', 'Tail1')}
    P['Spine'] = P['Hips']
    for a, b in (('Spine', 'Spine1'), ('Spine1', 'Neck'), ('Neck', 'Head'), ('Head', 'HeadSite')):
        P[b] = P[a] + R[a] @ (REST[b] - REST[a])
    P['Tail'] = P['Hips'] + R['Hips'] @ (REST['Tail'] - REST['Hips'])
    for a, b in (('Tail', 'Tail1'), ('Tail1', 'Tail1Site')):
        P[b] = P[a] + R[a] @ (REST[b] - REST[a])
    R |= {'HeadSite': R['Head'], 'Tail1Site': R['Tail1']}
    for name, (toes, lean) in feet.items():
        side, end = FEET[name]
        fore = end == 'Hand'
        top, knee, trunk = side + ('Arm' if fore else 'UpLeg'), side + ('ForeArm' if fore else 'Leg'), 'Spine1' if fore else 'Hips'
        end, site = side + end, side + end + 'Site'
        P[top] = P[trunk] + R[trunk] @ (REST[top] - REST[trunk])
        if fore:
            # A shoulder blade slides along the ribs, after its paw.
            glide = np.clip((toes[2] - P[top][2] - (REST[site] - REST[top])[2]) * .22, -.035, .035)
            P[top] = P[top] + R[trunk] @ np.array([0, abs(glide) * .25, glide])
            P[side + 'Shoulder'], R[side + 'Shoulder'] = P[trunk] + R[trunk] @ (REST[side + 'Shoulder'] - REST[trunk]) + R[trunk] @ np.array([0, 0, glide * .6]), R[trunk]
        R[end] = R[site] = rot(lean, 0, 0)
        P[site], P[end] = np.array(toes, float), np.array(toes, float) - R[end] @ (REST[site] - REST[end])
        a, c = np.linalg.norm(REST[knee] - REST[top]), np.linalg.norm(REST[end] - REST[knee])
        to = P[end] - P[top]
        far = np.linalg.norm(to)
        L = np.clip(far, abs(a - c) + .01, (a + c) * .985)
        x, out = to / far, R[trunk] @ np.array([.12 if side == 'Left' else -.12, 0, -1.0 if fore else 1.0])
        out = out - x * (out @ x)
        out /= np.linalg.norm(out)
        ca = np.clip((a * a + L * L - c * c) / (2 * a * L), -1, 1)
        P[knee] = P[top] + x * a * ca + out * a * np.sqrt(1 - ca * ca)
        P[end] = P[top] + x * L
        P[site] = P[end] + R[end] @ (REST[site] - REST[end])
        # How the thigh or the upper arm is turned is told by the way its joint bends, which is what a body of another build asks (beast.py).
        R[top], R[knee] = swung(np.array([0, 0, -1.0 if fore else 1.0]), out), swung(REST[end] - REST[knee], P[end] - P[knee])
    return P, R


class Gait:
    """One way of going. stride: metres; frames: of one stride; down: for each foot (when it comes down, for how long), shares of a stride; lift: how
    high the hind and the fore paws come, metres; ahead: how far before its square stand a paw's middle of the stance is, hind and fore."""

    def __init__(self, stride, frames, start, down, lift, ahead, body, roll=(0, 0)):
        self.stride, self.frames, self.start, self.down, self.lift, self.ahead, self.body = stride, frames, start, down, lift, ahead, body

    def foot(self, name, phase):
        """(place of its toes, lean of its last length) at `phase`, strides."""
        at, long = self.down[name]
        side, end = FEET[name]
        fore, home = end == 'Hand', REST[side + end + 'Site']
        k = np.floor(phase - at)
        u = phase - at - k
        mid = lambda n: self.stride * (n + at + long / 2) + home[2] + self.ahead[fore]  # noqa: E731
        if u < long:
            s = u / long
            lean = through([(0, -9), (.25, -3), (.6, 8), (1, 38 if fore else 44)], s)
            # The heel goes up over toes that stay.
            return np.array([home[0], home[1], mid(k)]), lean
        s = (u - long) / (1 - long)
        z = mid(k) + self.stride * smooth(s)
        y = home[1] + self.lift[fore] * np.sin(np.pi * s ** .78) ** 1.15
        lean = through([(0, 38), (.32, 104), (.62, 52), (.86, -14), (1, -9)] if fore else [(0, 44), (.30, 66), (.60, 26), (.86, -14), (1, -9)], s)
        fold = self.lift[fore] / (.26 if fore else .20)
        lean = lean if s > .86 else (38 if fore else 44) * (1 - s) * (1 - fold) + lean * fold if fold < 1 else lean
        # A paw comes in under the body as it passes the other.
        return np.array([home[0] * (1 - .22 * np.sin(np.pi * s)), y, z]), lean

    def frame(self, f):
        phase = (f - self.start) / self.frames
        hips, turn = self.body(phase % 1.0)
        return built(np.array(hips) + [0, 0, self.stride * phase], turn, {n: self.foot(n, phase) for n in FEET})


def wave(phase, at=0.0, times=1):
    """1 at `at`, -1 half way round."""
    return np.cos(2 * np.pi * times * (phase - at))


def walking(p):
    # Left hind, left fore, right hind, right fore. The croup drops on the side whose leg is in the air and goes round with the leg that reaches; the head
    # nods as each forefoot takes the weight.
    yaw, sway, nod = 4.5 * wave(p, .92), .011 * wave(p, .20), wave(p, .16, 2)
    return ((sway, .456 + .0055 * wave(p, .30, 2), 0),
            {'Hips': (1.0 * wave(p, .05, 2), -yaw, 2.6 * wave(p, .20)), 'Spine': (.6 * nod, -.3 * yaw, 1.2 * wave(p, .22)), 'Spine1': (1.0 * nod, .75 * yaw, -1.6 * wave(p, .30)),
             'Neck': (5 + 3.2 * nod, .35 * yaw, 0), 'Head': (2 - 1.8 * nod, -.2 * yaw, 0), 'Tail': (9 + 2 * nod, 9 * wave(p, .10), 0), 'Tail1': (12 + 3 * nod, 16 * wave(p, -.02), 0)})


def trotting(p):
    # A pair across the body down together, then the other, and a moment in the air between them.
    up, yaw = wave(p, .485, 2), 3.8 * wave(p, .02)
    return ((.004 * wave(p, .2), .455 + .017 * up, 0),
            {'Hips': (1.4 * wave(p, .10, 2), yaw, 1.8 * wave(p, .02)), 'Spine': (-.6 * up, .3 * yaw, .8 * wave(p, .02)), 'Spine1': (1.0 * wave(p, .20, 2), -.8 * yaw, -1.6 * wave(p, .02)),
             'Neck': (3 + 2.4 * wave(p, .30, 2), -.3 * yaw, 0), 'Head': (2 - 1.6 * wave(p, .27, 2), .2 * yaw, 0), 'Tail': (24 + 5 * wave(p, .10, 2), 6 * wave(p, .20), 0), 'Tail1': (28 + 8 * wave(p, .0, 2), 11 * wave(p, .08), 0)})


def galloping(p):
    # Both hinds, then a flight stretched out, then both fores, then a flight with all four gathered under a bent back.
    bent, down = wave(p, .43) + .18 * wave(p, .43, 2), wave(p, .14)
    pitch = 6.5 * down
    return ((.006 * wave(p, .6), .452 + .030 * wave(p, .46, 2) + .012 * wave(p, .40), .022 * wave(p, .90)),
            {'Hips': (pitch - 17 * bent, 2.5 * wave(p, .6), 2.0 * wave(p, .6)), 'Spine': (pitch - 4 * bent, 0, 0), 'Spine1': (pitch + 9 * bent, -2.0 * wave(p, .1), -1.5 * wave(p, .1)),
             'Neck': (14 - .55 * pitch - 7 * bent, 0, 0), 'Head': (6 - .35 * pitch - 3 * bent, 0, 0), 'Tail': (52 + 15 * wave(p, .30), 4 * wave(p, .5), 0), 'Tail1': (60 + 22 * wave(p, .18), 6 * wave(p, .4), 0)})


GAITS = {
    'Walk': (Gait(.75, 47, 268, {'HL': (.90, .62), 'FL': (.09, .64), 'HR': (.40, .62), 'FR': (.59, .64)}, (.052, .066), (.010, .020), walking), 360),
    'Trot': (Gait(.98, 32, 206, {'FL': (.02, .45), 'HR': (.03, .43), 'FR': (.52, .45), 'HL': (.53, .43)}, (.075, .095), (.020, .010), trotting), 300),
    'Gallop': (Gait(1.80, 25, 267, {'FL': (.02, .21), 'FR': (.12, .21), 'HR': (.56, .20), 'HL': (.67, .20)}, (.15, .19), (.050, .030), galloping), 300),
}


def standing(f):
    """It breathes, and lets its weight go from one leg to another; every 248 frames it is where it was."""
    p = (f - 540) / 248
    breath, lean = wave(p, .12, 3), wave(p, .35)
    return built((.004 * (lean - wave(0, .35)), .470 + .0012 * breath, 0),
                 {'Hips': (0, 0, .5 * lean), 'Spine': (-.5 * breath, 0, .3 * lean), 'Spine1': (.7 * breath, 0, 0), 'Neck': (1.2 * wave(p, .2, 3) + 1.5 * wave(p, .6), 1.5 * wave(p, .75), 0),
                  'Head': (-1.0 * wave(p, .22, 3), 2.0 * wave(p, .8), 0), 'Tail': (0, 3.0 * wave(p, .1, 2), 0), 'Tail1': (0, 5.0 * wave(p, .04, 2), 0)},
                 {n: (REST[s + e + 'Site'], 0) for n, (s, e) in FEET.items()})


def keyed(keys, feet, frames):
    """What is no gait: keys = [(frame, {part: value})] for the hips' height 'y' and way 'z' and for each part's nose down; feet[name] the same for a paw's
    way ahead of its stand 'z', height 'y' and lean 'a'. A part not named keeps what it had; nothing said, it stands."""
    def track(of, part):
        out = [(f, d[part]) for f, d in of if part in d]
        return out if out and out[0][0] <= of[0][0] else [(of[0][0], 0)] + out
    trunk = {k: track(keys, k) for k in ('y', 'z', 'Hips', 'Spine', 'Spine1', 'Neck', 'Head', 'Tail', 'Tail1')}
    paws = {n: {k: track(feet[n], k) for k in ('z', 'y', 'a', 'x')} for n in FEET}
    for f in range(frames):
        at = {k: through(v, f) for k, v in trunk.items()}
        yield built((0, .470 + at['y'], at['z']), {k: (at[k], 0, 0) for k in at if k[0].isupper()},
                    {n: (REST[s + e + 'Site'] * [1 + through(w['x'], f), 1, 1] + [0, through(w['y'], f), through(w['z'], f)], through(w['a'], f)) for (n, w), (s, e) in zip(paws.items(), FEET.values())})


def late(keys, by):
    return [(f + (by if 0 < i < len(keys) else 0), d) for i, (f, d) in enumerate(keys)]


# On the ground with its head up: the elbows and the hocks lie, the forepaws are out in front.
LOW = {'y': -.297, 'Hips': 1, 'Spine': -5, 'Spine1': -5, 'Neck': -20, 'Head': 12, 'Tail': 34, 'Tail1': 58}
SAT = {'y': -.252, 'z': -.035, 'Hips': -34, 'Spine': -36, 'Spine1': -31, 'Neck': -14, 'Head': 4, 'Tail': 30, 'Tail1': 62}
FOLDED, FORWARD = {'z': .140, 'y': .004, 'a': -78, 'x': .45}, {'z': .150, 'y': .012, 'a': -66, 'x': .15}

# It sits, lets its forelegs slide out until it lies on its elbows, and shifts once to be comfortable.
LIES = [(0, {'y': 0}), (8, {'y': 0, 'z': 0, 'Hips': 0, 'Spine': 0, 'Spine1': 0, 'Neck': 0, 'Head': 0, 'Tail': 0, 'Tail1': 0}), (15, {'y': -.10, 'Hips': -12, 'Spine': -10, 'Neck': 8}), (24, {**SAT, 'Neck': 10, 'Head': 12}),
        (34, {'y': -.290, 'z': -.02, 'Hips': -12, 'Spine': -14, 'Spine1': -4, 'Neck': 2, 'Head': 6}), (47, {**LOW, 'z': 0, 'Neck': -8}), (60, LOW), (100, {**LOW, 'y': -.294}), (124, {**LOW, 'y': -.297}), (137, LOW)]
LIE_HIND = [(0, {'z': 0, 'y': 0, 'a': 0, 'x': 0}), (8, {'a': 0, 'z': 0}), (14, {'z': .02, 'y': .012, 'a': -26}), (24, {'z': .110, 'y': .004, 'a': -72, 'x': .3}), (40, FOLDED), (137, FOLDED)]
LIE_FORE = [(0, {'z': 0, 'y': 0, 'a': 0, 'x': 0}), (22, {'z': 0, 'y': 0, 'a': 0}), (28, {'z': .07, 'y': .018, 'a': -24}), (36, {'z': .120, 'y': .004, 'a': -58, 'x': .1}), (50, FORWARD), (137, FORWARD)]

# It sits back on its haunches, throws its forehand up, hangs there, and comes down on both paws with all it has.
REARS = [(0, {'y': 0}), (10, {'y': 0, 'z': 0, 'Hips': 0, 'Spine': 0, 'Spine1': 0, 'Neck': 0, 'Head': 0, 'Tail': 0, 'Tail1': 0}), (24, {**SAT, 'Neck': -6}), (32, {**SAT, 'y': -.258, 'Hips': -38, 'Spine1': -30, 'Neck': 4, 'Head': 14}),
         (58, {'y': -.150, 'z': -.06, 'Hips': -58, 'Spine': -63, 'Spine1': -60, 'Neck': -34, 'Head': -8, 'Tail': 12, 'Tail1': 34}), (74, {'y': -.128, 'z': -.05, 'Hips': -62, 'Spine': -67, 'Spine1': -65, 'Neck': -42, 'Head': -16, 'Tail': 8}),
         (90, {'y': -.135, 'z': -.02, 'Hips': -57, 'Spine': -60, 'Spine1': -56, 'Neck': -26, 'Head': 2}), (108, {'y': -.085, 'z': .02, 'Hips': -18, 'Spine': -14, 'Spine1': -8, 'Neck': 4, 'Head': 10, 'Tail': 30, 'Tail1': 50}),
         (116, {'y': -.060, 'z': .03, 'Hips': 4, 'Spine': 9, 'Spine1': 12, 'Neck': 22, 'Head': 8}), (124, {'y': -.085, 'Hips': 2, 'Spine': 8, 'Spine1': 14, 'Neck': 12, 'Head': -4}), (142, {'y': -.012, 'z': .01, 'Hips': 0, 'Spine': 1, 'Spine1': 1, 'Neck': 0, 'Head': 0, 'Tail': 4, 'Tail1': 6}), (179, {'y': 0, 'z': 0, 'Spine': 0, 'Spine1': 0, 'Tail': 0, 'Tail1': 0})]
REAR_HIND = [(0, {'z': 0, 'y': 0, 'a': 0, 'x': 0}), (10, {'z': 0, 'a': 0, 'x': 0}), (17, {'z': .03, 'y': .010, 'a': -34}), (24, {'z': .085, 'y': .002, 'a': -70, 'x': .35}), (34, {'a': -72, 'z': .085}), (58, {'a': -46}), (74, {'a': -38}), (90, {'a': -42}), (112, {'a': -12, 'z': .085}), (128, {'a': 0, 'z': .06, 'y': .014, 'x': .2}), (142, {'z': .01, 'y': 0, 'x': 0}), (179, {'z': 0})]
REAR_FORE = [(0, {'z': 0, 'y': 0, 'a': 0, 'x': 0}), (30, {'z': 0, 'y': 0, 'a': 0}), (38, {'z': -.05, 'y': .10, 'a': 46}), (58, {'z': -.125, 'y': .475, 'a': 78, 'x': .25}), (74, {'z': -.090, 'y': .580, 'a': 62, 'x': .5}), (90, {'z': -.02, 'y': .520, 'a': 20}), (104, {'z': .075, 'y': .20, 'a': -10}), (113, {'z': .070, 'y': 0, 'a': -6, 'x': .2}), (128, {'z': .070, 'a': 2, 'y': 0}), (136, {'z': .03, 'y': .02, 'a': 16}), (144, {'z': 0, 'y': 0, 'a': 0, 'x': 0}), (179, {'z': 0})]

# Low with its hinds under it, then off the ground in one bound, down on its forepaws with its hinds coming through, and slower to a stand.
CROUCHED = {'y': -.285, 'z': 0, 'Hips': 5, 'Spine': 0, 'Spine1': -2, 'Neck': 6, 'Head': -8, 'Tail': 22, 'Tail1': 30}
SPRINGS = [(0, CROUCHED), (22, CROUCHED), (27, {'y': -.262, 'z': .02, 'Hips': 7, 'Spine': 5, 'Spine1': 3, 'Neck': 10, 'Head': -10}), (31, {'y': -.150, 'z': .12, 'Hips': -7, 'Spine': -13, 'Spine1': -16, 'Neck': 0, 'Head': 6}),
           (36, {'y': -.018, 'z': .40, 'Hips': -9, 'Spine': -17, 'Spine1': -19, 'Neck': 8, 'Head': 12, 'Tail': 50, 'Tail1': 58}), (43, {'y': .055, 'z': .94, 'Hips': 5, 'Spine': -3, 'Spine1': -8, 'Neck': 12, 'Head': 8, 'Tail': 62, 'Tail1': 74}),
           (50, {'y': .010, 'z': 1.48, 'Hips': 10, 'Spine': 9, 'Spine1': 8, 'Neck': 4, 'Head': 0}), (56, {'y': -.055, 'z': 1.93, 'Hips': -3, 'Spine': 10, 'Spine1': 20, 'Neck': -4, 'Head': -4, 'Tail': 34, 'Tail1': 40}),
           (62, {'y': -.045, 'z': 2.31, 'Hips': -14, 'Spine': -4, 'Spine1': 10, 'Neck': 6, 'Head': 2}), (70, {'y': -.065, 'z': 2.66, 'Hips': -12, 'Spine': -9, 'Spine1': -4, 'Neck': 4, 'Head': 4}), (84, {'y': -.025, 'z': 2.95, 'Hips': -3, 'Spine': -2, 'Spine1': 0, 'Neck': 0, 'Head': 0, 'Tail': 16, 'Tail1': 20}),
           (104, {'y': 0, 'z': 3.02, 'Hips': 0, 'Spine': 0, 'Tail': 0, 'Tail1': 0}), (131, {'z': 3.02})]
SPRING_HIND = [(0, {'z': .115, 'y': .002, 'a': -48, 'x': .3}), (26, {'z': .115, 'y': .002, 'a': -46}), (32, {'a': 4, 'x': .2}), (36, {'z': .115, 'y': 0, 'a': 46}), (38, {'z': .135, 'y': .02, 'a': 62}), (45, {'z': .72, 'y': .235, 'a': 84}), (52, {'z': 1.72, 'y': .150, 'a': 40, 'x': .1}), (58, {'z': 2.33, 'y': .012, 'a': -16}), (60, {'z': 2.36, 'y': 0, 'a': -12}), (68, {'z': 2.36, 'a': 30, 'y': 0}), (72, {'z': 2.44, 'y': .06, 'a': 48}), (79, {'z': 2.94, 'y': .02, 'a': -8, 'x': 0}), (83, {'z': 3.02, 'y': 0, 'a': -4}), (104, {'a': 0}), (131, {'z': 3.02})]
SPRING_FORE = [(0, {'z': .055, 'y': .004, 'a': -30, 'x': .1}), (25, {'z': .055, 'y': .004, 'a': -26}), (28, {'z': .06, 'y': .02, 'a': 24}), (33, {'z': .22, 'y': .175, 'a': 92}), (39, {'z': .80, 'y': .300, 'a': 60}), (46, {'z': 1.50, 'y': .175, 'a': -16}), (51, {'z': 1.79, 'y': .006, 'a': -12, 'x': 0}), (52, {'z': 1.80, 'y': 0}), (59, {'z': 1.80, 'y': 0, 'a': 38}), (64, {'z': 2.16, 'y': .16, 'a': 88}), (71, {'z': 2.86, 'y': .03, 'a': -14}), (74, {'z': 2.92, 'y': 0, 'a': -8}), (90, {'z': 2.92, 'a': 12, 'y': 0}), (95, {'z': 2.98, 'y': .03, 'a': 30}), (101, {'z': 3.02, 'y': 0, 'a': 0}), (131, {'z': 3.02})]
KEYED = {
    'Lie': (LIES, {'HL': LIE_HIND, 'HR': late(LIE_HIND, 2), 'FL': LIE_FORE, 'FR': late(LIE_FORE, 3)}, 138),
    'Rear': (REARS, {'HL': REAR_HIND, 'HR': late(REAR_HIND, 2), 'FL': REAR_FORE, 'FR': late(REAR_FORE, 2)}, 180),
    'Spring': (SPRINGS, {'HL': SPRING_HIND, 'HR': SPRING_HIND, 'FL': SPRING_FORE, 'FR': late(SPRING_FORE, 2)}, 132),
}


def save(name, frames):
    frames = list(frames)
    np.savez_compressed(HOME / f'Dog_{name}.npz', bones=np.array(BONES), P=np.array([[p[b] for b in BONES] for p, _ in frames], np.float32),
                        rest=np.array([REST[b] for b in BONES], np.float32), R=np.array([[r[b] for b in BONES] for _, r in frames], np.float32))


if __name__ == '__main__':
    HOME.mkdir(parents=True, exist_ok=True)
    for name, (gait, n) in GAITS.items():
        save(name, map(gait.frame, range(n)))
    save('Idle', map(standing, range(830)))
    for name, (keys, feet, n) in KEYED.items():
        save(name, keyed(keys, feet, n))
