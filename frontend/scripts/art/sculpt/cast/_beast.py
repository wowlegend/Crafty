"""What four-legged characters share: a skeleton with real hocks, and motion borrowed from life.

    b = Beast('wolf', hips=(0, .86, -.42), spine=..., ...)        # joints in the character's own rest pose, feet at y = 0
    s = b.take('Attack', 0.2)                                     # how the borrowed animal stands 20% into its clip
    s = b.blend(s, b.take('Idle', 0), 0.5); s.turns['head'] = ...  # bend it to taste
    p = b.pose(s)                                                 # a rig.Pose: trunk turned, every foot reached by IK
    b.gait('Walk', mps, seconds, duty=.62, lift=.12)              # fn(t) for bake: a loop whose feet hold the ground

The motion files (../motion/*.npz, made by ../borrow_motion.py) are a wolf and a stag: turns of the trunk from Idle's first
frame, and where the feet go, in hip heights. `clips(b)` prints nothing and invents nothing: the character still decides its
own idle, weight and attack from these."""
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation

from rig import Pose, Rig, ease, keys
from sdf import V, rot

FEET = ('hand_L', 'hand_R', 'foot_L', 'foot_R')
# Each of our joints and the borrowed one that turns it.
FROM = {'hips': 'Back', 'spine': 'Torso', 'chest': 'Torso3', 'neck': 'Neck2', 'head': 'Head', 'ear_L': 'Ear1.L', 'ear_R': 'Ear1.R'}


class State:
    """How an animal stands: `turns` of the trunk (world axes, 3x3 by our joint name), `hips` moved, `feet` moved and `paws` turned."""

    def __init__(self, turns, hips, feet, paws):
        self.turns, self.hips, self.feet, self.paws = turns, hips, feet, paws


def part(R, k):
    """A turn, k of the way (over 1 to exaggerate)."""
    return Rotation.from_rotvec(Rotation.from_matrix(R).as_rotvec() * k).as_matrix()


def between(A, B, k):
    return A @ part(A.T @ B, k)


class Beast:
    def __init__(self, source, hips, spine, chest, neck, head, shoulder, elbow, wrist, hip, knee, hock, paw, jaw=None, ear=None, tail=(), extra=None):
        """shoulder, elbow, wrist, hip, knee, hock, paw: the left leg's joints (x > 0). wrist and paw are where the foot turns,
        just over the sole. `extra(rig)` may add joints before the legs' (horns, a mane, reins)."""
        r = self.rig = Rig()
        r.joint('root', None, (0, 0, 0)).joint('hips', 'root', hips).joint('spine', 'hips', spine).joint('chest', 'spine', chest)
        r.joint('neck', 'chest', neck).joint('head', 'neck', head)
        if jaw is not None:
            r.joint('jaw', 'head', jaw)
        if ear is not None:
            r.joint('ear_L', 'head', ear, sym=True)
        for i, p in enumerate(tail):
            r.joint(f'tail{i}', 'hips' if i == 0 else f'tail{i - 1}', p)
        r.joint('arm_L', 'chest', shoulder, sym=True).joint('fore_L', 'arm_L', elbow, sym=True).joint('hand_L', 'fore_L', wrist, sym=True)
        r.joint('thigh_L', 'hips', hip, sym=True).joint('shin_L', 'thigh_L', knee, sym=True).joint('hock_L', 'shin_L', hock, sym=True)
        r.joint('foot_L', 'hock_L', paw, sym=True)
        if extra:
            extra(r)
        self.d = np.load(Path(__file__).resolve().parents[1] / 'motion' / f'{source}.npz')
        trunk = list(self.d['trunk'])
        self.trunk = {n: trunk.index(s) for n, s in FROM.items() if n in r.names and s in trunk}
        tails = [n for n in trunk if n.startswith('Tail')]
        for i in range(len(tail)):
            self.trunk[f'tail{i}'] = trunk.index(tails[round(i * (len(tails) - 1) / max(1, len(tail) - 1))])
        self.h = hips[1]

    def seconds(self, clip):
        return float(self.d[clip + '.seconds'])

    def take(self, clip, t, share=1.0, feet=1.0):
        """The borrowed animal t (0 to 1) through a clip, its trunk's turns and hips at `share`, its feet's travel at `feet`."""
        G, H, F, P = (self.d[f'{clip}.{k}'] for k in ('turns', 'hips', 'feet', 'paws'))
        x = np.clip(t, 0, 1) * (len(H) - 1)
        i = min(int(x), len(H) - 2)
        k = x - i
        g = lambda a: Rotation.from_matrix(a.astype(float) / 32767).as_matrix()  # noqa: E731
        turns = {n: part(between(g(G[i, j]), g(G[i + 1, j]), k), share) for n, j in self.trunk.items()}
        lerp = lambda a: a[i] * (1 - k) + a[i + 1] * k  # noqa: E731
        return State(turns, lerp(H) * self.h * share, lerp(F) * self.h * feet, [part(between(g(P[i, j]), g(P[i + 1, j]), k), feet) for j in range(4)])

    def rest(self):
        return State({n: np.eye(3) for n in self.trunk}, np.zeros(3), np.zeros((4, 3)), [np.eye(3)] * 4)

    def blend(self, a, b, k):
        return State({n: between(a.turns[n], b.turns[n], k) for n in a.turns}, a.hips * (1 - k) + b.hips * k, a.feet * (1 - k) + b.feet * k,
                     [between(x, y, k) for x, y in zip(a.paws, b.paws)])

    def nod(self, s, name, x=0, y=0, z=0, below=True):
        """Turn a trunk joint further in world axes, with what hangs from it unless below is False. Returns s."""
        R, r = rot(x, y, z), self.rig
        for n in s.turns:
            i = r.i(n)
            while below and i >= 0 and r.names[i] != name:
                i = r.parent[i]
            if n == name or (below and i >= 0):
                s.turns[n] = R @ s.turns[n]
        return s

    def pose(self, s, meta=(0, 0, 0, 0)):
        """The rig standing as `s`. meta: a further pitch of each hind cannon (degrees; the two last count)."""
        r, p = self.rig, Pose(self.rig)
        p.T[r.i('hips')] = V(s.hips)
        world = {-1: np.eye(3)}
        for i, n in enumerate(r.names):
            up = world[r.parent[i]]
            world[i] = s.turns.get(n, up)
            p.R[i] = up.T @ world[i]
        for k, side in ((0, '_L'), (1, '_R')):
            p.reach('arm' + side, 'fore' + side, 'hand' + side, r.at('hand' + side) + s.feet[k], (0, 0, -1), end_rot=s.paws[k])
        for k, side in ((2, '_L'), (3, '_R')):
            at = r.at('foot' + side) + s.feet[k]
            # The cannon leans over the foot as the leg trails, and lies down as the foot is picked up.
            lean = np.clip(-s.feet[k][2] / self.h * 48, -26, 40) - np.clip(s.feet[k][1] / self.h * 90, 0, 34) + meta[k]
            R = rot(lean)
            p.reach('thigh' + side, 'shin' + side, 'hock' + side, at + R @ (r.at('hock' + side) - r.at('foot' + side)), (0, 0, 1), end_rot=R)
            p.R[r.i('foot' + side)] = R.T @ s.paws[k]
        return p

    def gait(self, clip, mps, seconds, duty=0.62, lift=0.12, share=1.0, land=None, reach=(0.0, 0.0), extra=None):
        """fn(t) of a loop at `mps`: the trunk is borrowed, but each foot, from the moment the borrowed one lands (or `land`, four
        phases), runs straight back at the ground's speed for `duty` of the cycle. reach: how far ahead the fore and hind
        steps are centred. extra(state, t) may add to the state."""
        F = self.d[clip + '.feet']
        land = land or [float(F[:-1, k, 2].argmax()) / (len(F) - 1) for k in range(4)]
        half = mps * seconds * duty / 2

        def fn(t):
            s = self.take(clip, t, share, 0.0)
            for k in range(4):
                u = (t - land[k]) % 1.0
                ahead = reach[k > 1]
                if u < duty:
                    v = u / duty
                    z, y, pitch = half * (1 - 2 * v), 0.0, keys(v, (0, -8), (0.12, 0), (0.8, 0), (1, 16))
                else:
                    v = (u - duty) / (1 - duty)
                    # Leaves and meets the ground at the ground's own speed.
                    m = -2 * half * (1 - duty) / duty
                    h = (2 * v**3 - 3 * v**2 + 1, v**3 - 2 * v**2 + v, -2 * v**3 + 3 * v**2, v**3 - v**2)
                    z = -half * h[0] + m * h[1] + half * h[2] + m * h[3]
                    y, pitch = lift * np.sin(np.pi * v ** 0.9), keys(v, (0, 16), (0.3, 48), (0.7, 20), (1, -8))
                s.feet[k] = V(0, y + 0.03 * self.h * max(0, np.sin(np.radians(pitch))), z + ahead)
                s.paws[k] = rot(pitch)
            if extra:
                extra(s, t)
            return self.pose(s)
        return fn

    def grounded(self, fn, soles, floor=0.0):
        """fn with the whole body lifted by whatever its lowest point sinks (a fall). soles: rest points (N x 3) and their joints."""
        pts, bones = soles

        def g(t):
            p = fn(t)
            low = 0.0
            for b in set(bones):
                R, at = p.world(b)
                q = pts[[i for i, x in enumerate(bones) if x == b]] - self.rig.at(b)
                low = min(low, (q @ R.T + at)[:, 1].min() - floor)
            return p.move('hips', y=-low)
        return g


__all__ = ['Beast', 'State', 'between', 'part', 'ease']
