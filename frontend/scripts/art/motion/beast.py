"""Put a dog's frame (dog.py) on a four-legged body of ours: each joint turns as far from standing square as the dog's did, and every paw
goes where the dog's went, by the length of the beast's own legs. So a long-backed hound and a barrel of a boar keep their build and
take its weight, its timing and its footfalls."""
import numpy as np
from scipy.spatial.transform import Rotation

from rig import Pose, frame, rot
from wear import between, blend

TRUNK = [('hips', 'Hips'), ('spine', 'Spine'), ('chest', 'Spine1'), ('neck', 'Neck'), ('head', 'Head')]
SIDES = (('_L', 'Left'), ('_R', 'Right'))
UP, AHEAD = np.array([0, 1.0, 0]), np.array([0, 0, 1.0])


def bend(p, upper, lower, end, target, pole, rest_pole, end_rot, soft=0.99):
    """Pose.reach for a leg that may swing right round: which way its knee is at rest is said, not guessed from where it is now."""
    b = p.rig
    PR = p.world(b.names[b.parent[b.i(upper)]])[0]
    p.R[b.i(upper)] = np.eye(3)
    root = p.world(upper)[1]
    d1, d2 = b.offset(b.i(lower)), b.offset(b.i(end))
    a, c = np.linalg.norm(d1), np.linalg.norm(d2)
    to = target - root
    far = np.linalg.norm(to)
    full = (a + c) * soft
    L = far if far < full * 0.96 else full * (1 - 0.04 * np.exp(-(far - full * 0.96) / (full * 0.04)))
    L = max(L, abs(a - c) + 1e-3)
    x = to / max(far, 1e-9)
    ca = np.clip((a * a + L * L - c * c) / (2 * a * L), -1, 1)
    knee = root + x * (a * ca) + frame(x, pole)[:, 1] * (a * np.sqrt(1 - ca * ca))
    Ru = frame(knee - root, pole) @ frame(d1, rest_pole).T
    Rl = frame(root + x * L - knee, pole) @ frame(d2, rest_pole).T
    p.R[b.i(upper)], p.R[b.i(lower)], p.R[b.i(end)] = PR.T @ Ru, Ru.T @ Rl, Rl.T @ end_rot


# How far the left lid turns to shut the eye, degrees about each axis: the ox's (sculpt/cast/ox.py). give's 'lid' is a body's own.
LID = (71, 0, -71)


class Beast:
    """stance: how far apart the paws stand beside the dog's own width. give: how much of the dog's bend each joint of the trunk takes:
    a boar's back hardly bends; and of its rise and fall, 'rise'."""

    def __init__(self, body, src, stance=1.0, give=None, **_):
        self.b, self.r = body, {n: src.rest[i] for n, i in src.ix.items()}
        self.legs = body.at('thigh_L')[1] / self.r['LeftUpLeg'][1]
        self.fore = body.at('arm_L')[1] / self.r['LeftArm'][1]
        self.stance, self.give = stance, give or {}
        self.tail = [n for n in body.names if n.startswith('tail')]

    def pose(self, f, away=(0, 0, 0), lean=None):
        """lean may turn any joint further, degrees about the body's own axes; move the whole body, 'place', or one paw, 'pawF_L', in
        metres; let the legs go, 'slack', and close the eyes, 'shut', 0 to 1."""
        b, r, p, lean = self.b, self.r, Pose(self.b), dict(lean or {})
        shut = lean.pop('shut', (0.1,))[0]
        away, still, self.slack = np.asarray(away, float), np.eye(3), lean.pop('slack', (0,))[0]
        p.move('hips', *((f.P('Hips') - away - r['Hips']) * [1, self.give.get('rise', 1), 1] * self.legs + lean.pop('place', 0)))
        W = {ours: between(still, f.R(theirs), self.give.get(ours, 1)) for ours, theirs in TRUNK}
        for i, name in enumerate(self.tail[:2]):
            W[name] = between(still, f.R('Tail1' if i else 'Tail'), self.give.get('tail', 1))
        on = np.eye(3)
        for ours, _ in TRUNK + [(t, 0) for t in self.tail[:2]]:
            # A turn laid on a joint carries everything past it.
            if ours == self.tail[0]:
                on = rot(*lean.get('hips', (0, 0, 0)))
            on = rot(*lean.pop(ours, (0, 0, 0))) @ on if ours != 'hips' else rot(*lean.get('hips', (0, 0, 0)))
            W[ours] = on @ W[ours]
            p.R[b.i(ours)] = p.world(b.names[b.parent[b.i(ours)]])[0].T @ W[ours]
        lean.pop('hips', 0)
        for s, S in SIDES:
            paw = (f.P(S + 'Hand') + f.P(S + 'HandSite') - r[S + 'Hand'] - r[S + 'HandSite']) / 2 - away
            R = between(still, f.R(S + 'Hand'), 0.8)
            self._leg(p, ('arm', 'fore', 'hand'), s, paw * self.fore, W['chest'] @ W['chest'].T @ f.R(S + 'Arm') @ -AHEAD, -AHEAD, R, lean)
        for s, S in SIDES:
            foot = f.P(S + 'FootSite') - r[S + 'FootSite'] - away
            shank = f.R(S + 'Foot')
            self._leg(p, ('thigh', 'shin', 'hock'), s, foot * self.legs, f.R(S + 'UpLeg') @ AHEAD, AHEAD, shank, lean)
        for k, turns in lean.items():
            if b.has(k):        # a deer has no jaw that opens, a newt no ears
                p.rot(k, *turns)
        if b.has('lid_L'):      # a lid turns about the eye's own width; a tenth shut is awake
            x, y, z = self.give.get('lid', LID)
            for s, out in (('_L', 1), ('_R', -1)):
                p.R[b.i('lid' + s)] = Rotation.from_rotvec(np.radians(np.array([x, y * out, z * out]) * shut)).as_matrix()
        return p

    def _leg(self, p, chain, s, moved, pole, rest_pole, R, lean):
        b = self.b
        upper, lower, end = (j + s for j in chain)
        toe = 'foot' + s if chain[0] == 'thigh' else end
        moved = moved + lean.pop('paw' + ('F' if toe == end else 'B') + s, 0)
        want = b.at(toe) + moved
        want[0] = want[0] * self.stance
        want[1] = max(want[1], b.at(toe)[1])
        if self.slack:          # nothing holds it up: the leg goes with the body
            by = 'chest' if toe == end else 'hips'
            T, at = p.world(by)
            hang = at + T @ ((b.at(toe) - b.at(by)) * [1, 0.86, 1])
            hang[1] = max(hang[1], 0.05)
            want = want * (1 - self.slack) + hang * self.slack
            pole, R = blend(np.eye(3), T, self.slack) @ rest_pole, blend(R, T, self.slack)
        if toe != end:
            want = want - R @ (b.at(toe) - b.at(end))
        bend(p, upper, lower, end, want, pole, rest_pole, R)
        if toe != end:      # the paw lies flat while it stands and trails as it lifts
            up = np.clip(moved[1] / 0.12, 0, 1)
            p.R[b.i(toe)] = p.world(end)[0].T @ between(np.eye(3), R, up * 0.8)
        else:
            up = np.clip(moved[1] / 0.12, 0, 1)
            p.R[b.i(end)] = p.world(lower)[0].T @ between(np.eye(3), R, up)

    def both(self, p, hold=1.0):
        pass

    def held(self, p):
        return 0.0
