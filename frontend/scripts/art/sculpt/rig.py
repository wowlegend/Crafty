"""Skeletons and keyframes. A joint rests with no rotation, so its own axes are the world's: +X left, +Y up, +Z ahead.
Turning about X nods forward (positive pitches +Y toward +Z), about Y looks left, about Z leans right for positive.
Angles are degrees. A Pose turns joints, then reaches hands and feet to places with two-bone inverse kinematics."""
import numpy as np

from sdf import V, rot

FPS = 30


class Rig:
    def __init__(self):
        self.names, self.parent, self.pos, self.springs = [], [], [], []

    def joint(self, name, parent, pos, sym=False):
        self.names.append(name)
        self.parent.append(-1 if parent is None else self.names.index(parent))
        self.pos.append(V(pos))
        if sym:
            assert name.endswith('_L')
            par = parent[:-2] + '_R' if parent.endswith('_L') else parent
            self.joint(name[:-2] + '_R', par, V(pos) * [-1, 1, 1])
        return self

    def chain(self, stem, parent, pts, spring=None, sym=False):
        """stem0, stem1 ... along pts, each the parent of the next: a tail, a cape, an ear. spring = (stiffness 0-1,
        damping 0-1, gravity m/s2) hands the chain to the game's follow-through (render/springBones.js)."""
        for side in (('_L', 1), ('_R', -1)) if sym else (('', 1),):
            par = parent
            for i, p in enumerate(pts):
                n = f'{stem}{i}{side[0]}'
                self.joint(n, par, V(p) * [side[1], 1, 1])
                if spring:
                    self.springs.append((n, *spring))
                par = n
        return self

    def i(self, name):
        return self.names.index(name)

    def at(self, name):
        return self.pos[self.i(name)]

    def offset(self, i):
        return self.pos[i] - (self.pos[self.parent[i]] if self.parent[i] >= 0 else 0)


def frame(x, y):
    x = x / max(np.linalg.norm(x), 1e-9)
    y = y - x * (x @ y)
    n = np.linalg.norm(y)
    if n < 1e-6:
        y = np.cross(x, [1, 0, 0])
        n = np.linalg.norm(y)
    y = y / n
    return np.stack([x, y, np.cross(x, y)], 1)


class Pose:
    def __init__(self, rig):
        self.rig = rig
        self.R = [np.eye(3) for _ in rig.names]
        self.T = [np.zeros(3) for _ in rig.names]

    def rot(self, name, x=0, y=0, z=0):
        """Turn a joint further, about its parent's axes."""
        i = self.rig.i(name)
        self.R[i] = rot(x, y, z) @ self.R[i]
        return self

    def sym(self, stem, x=0, y=0, z=0):
        """Turn a pair of joints as mirror images."""
        return self.rot(stem + '_L', x, y, z).rot(stem + '_R', x, -y, -z)

    def move(self, name, x=0, y=0, z=0):
        self.T[self.rig.i(name)] += V(x, y, z)
        return self

    def world(self, name):
        """(rotation, position) of a joint in the character's space."""
        i = self.rig.i(name)
        path = []
        while i >= 0:
            path.append(i)
            i = self.rig.parent[i]
        R, p = np.eye(3), np.zeros(3)
        for i in reversed(path):
            p = p + R @ (self.rig.offset(i) + self.T[i])
            R = R @ self.R[i]
        return R, p

    def reach(self, upper, lower, end, target, pole, end_rot=None, soft=0.985, bends=None):
        """Bend upper and lower so `end` stands at target, the elbow or knee toward pole. end_rot: the end's own world
        rotation (a planted sole stays flat however the leg swings). bends: which way the joint points at rest, 1 ahead or -1 back;
        without it that is guessed from where it points now, and a limb that swings past the side turns half round about itself."""
        rig, target, pole = self.rig, V(target), V(pole)
        iu, il, ie = rig.i(upper), rig.i(lower), rig.i(end)
        PR = self.world(rig.names[rig.parent[iu]])[0] if rig.parent[iu] >= 0 else np.eye(3)
        self.R[iu] = np.eye(3)
        root = self.world(upper)[1]
        d1, d2 = rig.offset(il), rig.offset(ie)
        a, b = np.linalg.norm(d1), np.linalg.norm(d2)
        to = target - root
        dist = np.linalg.norm(to)
        full = (a + b) * soft
        L = min(dist, full)
        if dist > full * 0.96:  # ease into full stretch, so a knee never snaps straight
            L = full * (1 - 0.04 * np.exp(-(dist - full * 0.96) / (full * 0.04)))
        L = max(L, abs(a - b) + 1e-4)
        x = to / max(dist, 1e-9)
        ca = np.clip((a * a + L * L - b * b) / (2 * a * L), -1, 1)
        up = frame(x, pole)[:, 1]
        knee = root + x * (a * ca) + up * (a * np.sqrt(1 - ca * ca))
        foot = root + x * L
        rest_pole = V(0, 0, bends or np.sign(pole[2]) or 1)
        hinge = np.cross(x, up)     # each half's outer side by the hinge itself, so a limb folded shut does not turn over
        out = (lambda d: np.cross(hinge, d)) if bends else (lambda d: pole)
        Ru = frame(knee - root, out(knee - root)) @ frame(d1, rest_pole).T
        Rl = frame(foot - knee, out(foot - knee)) @ frame(d2, rest_pole).T
        self.R[iu] = PR.T @ Ru
        self.R[il] = Ru.T @ Rl
        if end_rot is not None:
            self.R[ie] = Rl.T @ end_rot
        return self


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def ease_in(t, p=2.5):
    return np.clip(t, 0, 1) ** p


def ease_out(t, p=2.5):
    return 1 - (1 - np.clip(t, 0, 1)) ** p


def back(t, s=1.4):
    """Ease out past the mark and settle on it."""
    t = np.clip(t, 0, 1) - 1
    return t * t * ((s + 1) * t + s) + 1


def keys(t, *kv, curve=ease):
    """A value through keys (time, value[, easing into this key]) at t."""
    if t <= kv[0][0]:
        return np.asarray(kv[0][1], float) if np.ndim(kv[0][1]) else kv[0][1]
    for a, b in zip(kv, kv[1:]):
        if t <= b[0]:
            e = (b[2] if len(b) > 2 else curve)((t - a[0]) / (b[0] - a[0]))
            return np.asarray(a[1], float) * (1 - e) + np.asarray(b[1], float) * e if np.ndim(a[1]) else a[1] * (1 - e) + b[1] * e
    return np.asarray(kv[-1][1], float) if np.ndim(kv[-1][1]) else kv[-1][1]


def wave(t, cycles=1, phase=0.0):
    """sin over a clip's 0..1, whole cycles, so a loop closes."""
    return np.sin(2 * np.pi * (cycles * t + phase))


def step(phase, stride, lift, stance=0.6, reach=0.0):
    """A foot in a gait: (z, y, pitch, planted). In stance it slides straight back under the body at the walking speed,
    so it holds its place on the ground; then it peels, swings through on an arc and lands on the heel."""
    p = phase % 1.0
    if p < stance:
        u = p / stance
        z = stride * (0.5 - u) + reach
        pitch = keys(u, (0, -16), (0.18, 0, ease_out), (0.6, 0), (1, 34, ease_in))
        y = max(0.0, np.sin(np.radians(max(pitch, 0)))) * 0.10
        return z, y, pitch, True
    u = (p - stance) / (1 - stance)
    z = stride * (-0.5 + ease(u)) + reach
    y = lift * np.sin(np.pi * u ** 0.85) + (1 - u) * np.sin(np.radians(34)) * 0.10
    pitch = keys(u, (0, 34), (0.45, 22), (1, -16))
    return z, y, pitch, False


def bake(rig, name, seconds, fn, loop=False):
    """Sample fn(t 0..1) -> Pose into the writer's tracks."""
    n = max(2, int(round(seconds * FPS)) + 1)
    times = np.linspace(0, seconds, n)
    poses = [fn((0.0 if loop and i == n - 1 else i / (n - 1))) for i in range(n)]
    rots = {j: np.stack([p.R[j] for p in poses]) for j in range(len(rig.names))}
    moves = {j: np.stack([rig.offset(j) + p.T[j] for p in poses]) for j in range(len(rig.names))
             if any(np.abs(p.T[j]).max() > 1e-6 for p in poses)}
    return name, times, rots, moves
