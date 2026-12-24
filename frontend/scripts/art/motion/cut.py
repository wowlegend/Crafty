"""Cut a move out of a recording: which frame plays at which millisecond, what the root does and what the body does, and how the
blade flies. A Cut is one line of moves/*.py."""
from dataclasses import dataclass, field

import numpy as np

from beast import Beast
from rig import Pose, rot
from source import Source
from wear import Wearer, between, grip_path


def curve(keys, t):
    """A smooth, never-backward line through (t, v) keys: a move hurries and lingers with no kink (Fritsch-Carlson)."""
    x, y = np.array([k[0] for k in keys], float), np.array([k[1] for k in keys], float)
    if len(x) == 1:
        return np.full(np.shape(t), y[0])
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.empty(len(x))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        a, b = d[i - 1], d[i]
        w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
        m[i] = 0 if a * b <= 0 else (w1 + w2) / (w1 / a + w2 / b)
    t = np.clip(t, x[0], x[-1])
    i = np.clip(np.searchsorted(x, t, 'right') - 1, 0, len(h) - 1)
    u = (t - x[i]) / h[i]
    return ((1 + 2 * u) * (1 - u) ** 2) * y[i] + u * (1 - u) ** 2 * h[i] * m[i] + u * u * (3 - 2 * u) * y[i + 1] + u * u * (u - 1) * h[i] * m[i + 1]


@dataclass
class Cut:
    name: str
    src: str
    keys: list                      # (ms, frame of the recording)
    loop: bool = False
    mirror: bool = False
    face: float = 0                 # degrees the recording is turned, so the blow goes straight ahead
    second: tuple = None            # where the second fist holds the shaft (wear.py)
    live: list = field(default_factory=list)
    next: int = 0
    out: int = 0
    ahead: tuple = None             # (metres, from ms, to ms): ground the root gains beyond the recording's own (a lunge)
    fps: int = 60
    up: float = 1.0                 # share kept of how far the feet leave the ground (a leap is trimmed)
    then: tuple = None              # (from ms, clip name): eases into another clip's first pose
    lean: list = None               # [(ms, {joint: (x, y, z)})]: turns laid on top, degrees, about the body's own axes
    also: dict = None               # {joint: [(ms, (x, y, z))]}: the same for one joint with keys of its own: an ear, an eyelid
    air: bool = False               # the hips' height is the game's to give: take it out
    gait: bool = False              # a loop on two feet: it begins as the left one lands, so that every gait keeps step with the others
    turned: bool = False            # it turns round: the turn goes to the root, which the game turns, and so does all its travel
    seat: float = 0                 # how high a bench has the hips, metres: the recording's own chair is higher or lower
    aside: bool = False             # keep the sideways travel in the root too
    still: str = ''                 # the feet stay and the hips leave them, as one who sits down: 'own' where this one has its feet, or the name of the clip that left them where they are
    over: str = None                # a gait's own legs under another's back and arms: that one's name
    square: bool = False            # over: the back keeps facing as it does there, however these hips turn
    pole: bool = False              # the shaft lies through both hands (wear.py): a spear
    upright: float = 0              # degrees a stoop is taken out of the back by (wear.py)
    staff: tuple = None             # where the right fist holds a pole upright (wear.py)
    free: bool = False              # the right hand is empty
    stance: float = 1.0
    reach: float = 1.0
    give: dict = None               # a beast's: how much of the dog's bend a joint of its trunk takes (beast.py)
    hand: str = 'R'                 # what strikes: a hand, or 'J', the jaws
    note: str = ''


LEGS = {s + b for s in ('Left', 'Right') for b in ('Leg', 'Foot', 'ToeBase', 'Toe_End')}


def smooth(v, k):
    if k < 2:
        return v
    w = np.hanning(k * 2 + 1)
    w /= w.sum()
    p = np.concatenate([np.repeat(v[:1], k, 0), v, np.repeat(v[-1:], k, 0)])
    return np.stack([np.convolve(p[:, i], w, 'valid') for i in range(v.shape[1])], 1)


def unspin(body, poses, wide=5):
    """An arm that turned half round about itself between two frames, on its way into the next clip, takes ten of them for it."""
    for s in ('_L', '_R'):
        js = [body.i(n + s) for n in ('arm', 'fore', 'hand')]
        i = 1
        while i < len(poses):
            if (np.trace(poses[i].R[js[0]] @ poses[i - 1].R[js[0]].T) - 1) / 2 < np.cos(1.6):
                a, b = max(0, i - wide), min(len(poses) - 1, i + wide)
                ends = [(poses[a].R[j].copy(), poses[b].R[j].copy()) for j in js]
                for k in range(a + 1, b):
                    for j, (A, B) in zip(js, ends):
                        poses[k].R[j] = between(A, B, (k - a) / (b - a))
                i = b
            i += 1


class Made:
    def __init__(self, cut, body, others=None):
        self.cut, self.body = cut, body
        s = Source(cut.src, mirror=cut.mirror)
        if cut.face:
            s.turned(cut.face)
        beast = body.has('hock_L')
        if beast:
            w = Beast(body, s, stance=cut.stance, give=cut.give)
        else:
            w = Wearer(body, s, second=cut.second, stance=cut.stance, reach=cut.reach, pole=cut.pole, upright=cut.upright, staff=cut.staff, free=cut.free)
        ms1 = cut.keys[-1][0]
        self.fps = cut.fps
        self.n = max(2, int(round(ms1 / 1000 * cut.fps)) + 1)
        self.ms = np.linspace(0, ms1, self.n)
        fr = curve(cut.keys, self.ms)
        hip = np.array([s.at(f).P('Hips') for f in fr])
        k = w.legs
        # The root: what the game moves. Ahead only; it never backs up for a sway of the hips.
        z = hip[:, 2] - hip[0, 2]
        if cut.loop:
            root = np.zeros((self.n, 3))
            root[:, [0, 2]] = (hip[-1] - hip[0])[[0, 2]] * np.linspace(0, 1, self.n)[:, None]
            root[:, [0, 2]] += hip[:, [0, 2]].mean(0) - root[:, [0, 2]].mean(0)
        else:
            root = np.zeros((self.n, 3))
            root[:, 2] = smooth(z[:, None], max(1, self.n // 14))[:, 0]
            root[:, 2] -= root[0, 2]
            if cut.aside:
                root[:, 0] = smooth((hip[:, 0] - hip[0, 0])[:, None], max(1, self.n // 14))[:, 0]
            root[:, [0, 2]] += hip[0, [0, 2]] * [1, 1]
        self.yaw = np.zeros(self.n)
        if cut.turned:
            face = np.array([s.at(f).R('Hips')[:, 2] for f in fr])
            yaw = np.unwrap(np.arctan2(face[:, 0], face[:, 2]))
            self.yaw = smooth((yaw - yaw[0])[:, None], max(1, self.n // 12))[:, 0]
            self.yaw -= self.yaw[0]
            root[:, [0, 2]] = smooth(hip[:, [0, 2]], max(1, self.n // 14))
        if cut.air:
            root[:, 1] = hip[:, 1] - s.at(0).P('Hips')[1]
        soles = [np.mean([s.at(f).P(b) for b in ('LeftFoot', 'RightFoot')], 0) for f in (fr[0], fr[-1])]
        if cut.still:
            root[:] = [hip[0][0], 0, hip[0][2]] if cut.still == 'own' else [soles[0][0] - others[cut.still].soles[0], 0, soles[0][2] - others[cut.still].soles[2]]
        self.soles = soles[1] - root[-1]
        self.root = (root - root[0]) * k
        rest_y = s.rest[s.ix['Hips']][1]
        lift = (cut.seat / k - hip[:, 1].min()) / (rest_y - hip[:, 1].min()) if cut.seat else 0
        w.plant = 0.6 if cut.still else 0
        poses = []
        for i, f in enumerate(fr):
            fm = s.at(f)
            if cut.turned:
                fm.about(-self.yaw[i], root[i][0], root[i][2])
            if cut.up != 1 and not beast:
                low = min(fm.P('LeftToeBase')[1], fm.P('RightToeBase')[1]) - s.rest[s.ix['LeftToeBase']][1]
                fm._P = fm._P - [0, max(0.0, low) * (1 - cut.up), 0]
            if cut.seat:
                fm._P = fm._P + np.outer([b not in LEGS for b in s.bones], [0, lift * max(0.0, rest_y - fm.P('Hips')[1]), 0])
            lean = None
            if cut.lean or cut.also:
                tracks = {j: [(t, d.get(j, (0, 0, 0))) for t, d in cut.lean or []] for j in {j for _, d in cut.lean or [] for j in d}} | (cut.also or {})
                lean = {j: [float(curve([(t, v[c]) for t, v in keys], self.ms[i])) for c in range(3)] for j, keys in tracks.items()}
            poses.append(w.pose(fm, away=root[i], lean=lean))
        if cut.then and others:
            t0, name = cut.then
            to = others[name].poses[0]
            for i, p in enumerate(poses):
                u = np.clip((self.ms[i] - t0) / (ms1 - t0), 0, 1)
                if u > 0:
                    u = u * u * (3 - 2 * u)
                    held = w.held(p) * (1 - u) + w.held(to) * u
                    mix(p, to, u)
                    w.both(p, held)     # both hands stay on the shaft all the way
            unspin(body, poses)
        if cut.loop:
            if cut.gait:
                k0 = landing(body, poses[:-1], (hip[-1] - hip[0])[[0, 2]])
                poses = poses[k0:-1] + poses[:k0 + 1]
            poses[-1] = poses[0]
        if cut.over:
            top, js = others[cut.over].poses, above(body, 'spine')
            for i, p in enumerate(poses[:-1] if cut.loop else poses):
                u = i / (len(poses) - 1) * (len(top) - 1)
                a, b = top[int(u)], top[min(int(u) + 1, len(top) - 1)]
                for j in js:
                    p.R[j] = between(a.R[j], b.R[j], u % 1)
                if cut.square:
                    j = body.i('spine')
                    p.R[j] = p.world('hips')[0].T @ between(a.world('hips')[0], b.world('hips')[0], u % 1) @ p.R[j]
        self.poses = poses
        # When both fists are on the shaft, ms: the game keeps them there through a blend, which would part them.
        self.both = []
        if cut.second and not beast:
            for i, p in enumerate(poses):
                if w.off(p) > 0.045:
                    continue
                if self.both and self.ms[i] - self.both[-1][1] < max(60, 1500 / cut.fps):
                    self.both[-1][1] = int(round(self.ms[i]))
                else:
                    self.both.append([int(round(self.ms[i]))] * 2)
            self.both = [b for b in self.both if b[1] - b[0] > 40]
        self.two = bool(cut.loop and self.both and self.both[0][0] == 0)
        self.mps = float(np.linalg.norm((hip[-1] - hip[0])[[0, 2]]) * k / (ms1 / 1000)) if cut.loop else 0.0
        if cut.ahead:
            m, a, b = cut.ahead
            u = np.clip((self.ms - a) / (b - a), 0, 1)
            self.root[:, 2] += m * u * u * (3 - 2 * u)

    def path(self, side='R', blade=(0.12, 0.79)):
        return np.array([np.r_[g, t] for g, t in (grip_path(self.body, p, side, blade) for p in self.poses)])

    def steps(self, z=None):
        """The root's way (or its turn) as few points: [ms, metres ahead]."""
        z = self.root[:, 2] if z is None else z
        keep, stack = {0, self.n - 1}, [(0, self.n - 1)]
        while stack:
            a, b = stack.pop()
            if b - a < 2:
                continue
            line = z[a] + (z[b] - z[a]) * (np.arange(a, b + 1) - a) / (b - a)
            e = np.abs(z[a:b + 1] - line)
            i = int(e.argmax())
            if e[i] > 0.02:
                keep.add(a + i)
                stack += [(a, a + i), (a + i, b)]
        return [[int(round(self.ms[i])), round(float(z[i]), 3)] for i in sorted(keep)]


def landing(body, poses, way, foot='foot_L'):
    """The frame a gait's foot comes down at: from there it is carried back under the body, low and against the way it goes."""
    at = np.array([p.world(foot)[1] for p in poses])
    back = -(np.roll(at, -1, 0) - at)[:, [0, 2]] @ (way / np.linalg.norm(way))
    down = (at[:, 1] < at[:, 1].min() + 0.06) & (back > back.max() * 0.35)
    n, best = len(down), (0, 0)
    for i in range(n):
        if down[i] and not down[i - 1]:
            k = 0
            while k < n and down[(i + k) % n]:
                k += 1
            best = max(best, (k, i))
    return best[1]


def above(body, name):
    """A joint and all that hangs from it."""
    out = {body.i(name)}
    for j, p in enumerate(body.parent):     # a parent always stands before its children
        if p in out:
            out.add(j)
    return sorted(out)


def mix(p, q, u):
    for j in range(len(p.R)):
        p.R[j] = between(p.R[j], q.R[j], u)
        p.T[j] = p.T[j] * (1 - u) + q.T[j] * u


def slide(made):
    """How fast the soles that are down slip over the ground, m/s: the root's way and the feet's together. Median and worst tenth."""
    b, out = made.body, []
    for f in ('foot_L', 'foot_R', *(('hand_L', 'hand_R') if b.has('hock_L') else ())):
        at = np.array([p.world(f)[1] for p in made.poses]) + made.root
        down = at[:, 1] < b.at(f)[1] + 0.025
        v = np.linalg.norm(np.diff(at[:, [0, 2]], axis=0), axis=1) * made.fps
        out += list(v[down[1:] & down[:-1]])
    return (float(np.median(out)), float(np.percentile(out, 90))) if out else (0.0, 0.0)
