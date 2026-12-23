"""Put a recorded frame on a body of ours: each bone takes the direction and roll it had, the hands go where the hands went (so a
blow keeps its path on shorter arms), the feet stand where the feet stood, and a second hand stays on the shaft."""
import numpy as np

from rig import Pose, frame, rot

SPINE = [('hips', 'Hips'), ('spine', 'Spine1'), ('chest', 'Spine2'), ('neck', 'Neck'), ('head', 'Head')]


def turn(a, b):
    """The least rotation taking direction a onto b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c, d = np.cross(a, b), float(a @ b)
    s = np.linalg.norm(c)
    if s < 1e-9:
        return np.eye(3) if d > 0 else rot(180, 0, 0)
    K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + K + K @ K * ((1 - d) / (s * s))


def blend(A, B, u):
    M = A * (1 - u) + B * u
    x, _, y = np.linalg.svd(M)
    return x @ np.diag([1, 1, np.linalg.det(x @ y)]) @ y


class Wearer:
    """weapon: how far up the shaft from the right grip a second hand holds (negative: toward the pommel), or None."""

    def __init__(self, body, src, second=None, stance=1.0, reach=1.0, soft=0.985):
        self.b, self.s = body, src
        self.second, self.reach, self.soft = second, reach, soft
        r = {n: src.rest[i] for n, i in src.ix.items()}
        self.r = r
        self.legs = (body.at('hips')[1] - body.at('foot_L')[1]) / (r['Hips'][1] - r['LeftFoot'][1])
        arm = lambda s: np.linalg.norm(r[s + 'Arm'] - r[s + 'ForeArm']) + np.linalg.norm(r[s + 'ForeArm'] - r[s + 'Hand'])
        self.arms = body.length('arm_L', 'fore_L', 'hand_L') / arm('Left')
        self.stance = stance
        self.align = {}
        for s, S in (('_L', 'Left'), ('_R', 'Right')):
            self.align['arm' + s] = turn(body.at('fore' + s) - body.at('arm' + s), r[S + 'ForeArm'] - r[S + 'Arm'])
            self.align['fore' + s] = turn(body.at('hand' + s) - body.at('fore' + s), r[S + 'Hand'] - r[S + 'ForeArm'])
            self.align['hand' + s] = turn(body.at('hand' + s) - body.at('fore' + s), r[S + 'HandMiddle1'] - r[S + 'Hand'])
        # Where a shaft lies in each fist, as a turn of the hand: the model says, or it is square to the forearm at the thumb.
        self.shaft = {}
        for s in 'LR':
            if s in body.fists:
                self.shaft[s] = body.fists[s][0]
            else:
                d = body.at('hand_' + s) - body.at('fore_' + s)
                d = d / np.linalg.norm(d)
                a = np.array([0, 0, 1.0]) - d * d[2]
                self.shaft[s] = a / np.linalg.norm(a)
        self.edge = {s: body.fists[s][1] if s in body.fists else None for s in 'LR'}
        self.grip = {s: body.at('grip_' + s) - body.at('hand_' + s) if body.has('grip_' + s) else np.zeros(3) for s in 'LR'}
        self.together = np.linalg.norm

    def pose(self, f, away=(0, 0, 0), lean=None):
        """f: a source Frame. away: what to take off the hips' place on the ground (the root's own travel), in the recording's metres."""
        b, r, p = self.b, self.r, Pose(self.b)
        hip = f.P('Hips')
        off = (hip - np.asarray(away, float) - r['Hips']) * self.legs
        p.move('hips', *off)
        W = {}
        for ours, theirs in SPINE:
            W[ours] = f.R(theirs)
        # Two joints of ours carry what three of theirs do.
        W['spine'] = blend(f.R('Spine'), f.R('Spine1'), 0.6)
        for k, turns in (lean or {}).items():
            if k in W:
                W[k] = rot(*turns) @ W[k]
            else:       # a joint no recording has: a jaw
                p.rot(k, *turns)
        for ours, _ in SPINE:
            i = b.i(ours)
            par = p.world(b.names[b.parent[i]])[0]
            p.R[i] = par.T @ W[ours]
        CR, _ = p.world('chest')
        srcC = f.R('Spine2')
        hand_w = {}
        for s, S in (('_L', 'Left'), ('_R', 'Right')):
            # The shoulder blade's own travel goes into the hand: our bodies have none.
            sh_rest = r[S + 'Arm'] - r['Spine2']
            sh = f.P('Spine2') + srcC @ sh_rest
            want = p.world('arm' + s)[1] + CR @ (srcC.T @ (f.P(S + 'Hand') - sh)) * self.arms * self.reach
            hand_w[s] = f.R(S + 'Hand') @ self.align['hand' + s]
            el, wr, top = f.P(S + 'ForeArm'), f.P(S + 'Hand'), f.P(S + 'Arm')
            pole = CR @ srcC.T @ (el - (wr + top) / 2)
            if np.linalg.norm(pole) < 0.02:
                pole = CR @ srcC.T @ (f.R(S + 'Arm') @ np.array([0, 0, -1.0]))
            self._arm(p, s, want, pole, hand_w[s])
        if self.second is not None:
            gap = np.linalg.norm(f.P('LeftHand') - f.P('RightHand')) * self.arms
            hold = 1 - np.clip((gap - self.second[1]) / 0.10, 0, 1) if len(self.second) > 1 else 1.0
            if hold > 0:
                RR, rp = p.world('hand_R')
                shaft = RR @ self.shaft['R']
                at = rp + RR @ self.grip['R']
                mine = p.world('hand_L')
                along = self.second[0]
                # The left fist closes on the same shaft: its own shaft line turned onto the weapon's, its palm where it was.
                L = turn(mine[0] @ self.shaft['L'], shaft) @ mine[0]
                want = at + shaft * along - L @ self.grip['L']
                want = mine[1] * (1 - hold) + want * hold
                L = blend(mine[0], L, hold)
                el, wr, top = f.P('LeftForeArm'), f.P('LeftHand'), f.P('LeftArm')
                pole = CR @ srcC.T @ (el - (wr + top) / 2)
                self._arm(p, '_L', want, pole, L)
        for s, S in (('_L', 'Left'), ('_R', 'Right')):
            foot = f.R(S + 'Foot')
            want = b.at('foot' + s) + (f.P(S + 'Foot') - np.asarray(away, float) - r[S + 'Foot']) * self.legs
            want[0] += (self.stance - 1) * (want[0] - p.world('hips')[1][0]) if self.stance != 1 else 0
            want[1] = max(want[1], b.at('foot' + s)[1] * 0.9 + self._sole(s, foot))
            knee = f.P(S + 'Leg') - (f.P(S + 'UpLeg') + f.P(S + 'Foot')) / 2
            ahead = f.R(S + 'UpLeg') @ np.array([0, 0, 1.0])
            pole = knee / max(np.linalg.norm(knee), 0.04) + ahead * 0.35
            p.reach('thigh' + s, 'shin' + s, 'foot' + s, want, pole, foot, soft=0.995)
        return p

    def _sole(self, s, R):
        """How much higher an ankle must stand so a tipped sole does not go under the floor."""
        ankle = self.b.at('foot' + s)[1]
        ends = np.array([[0, -ankle, 0.13], [0, -ankle, -0.07]]) * [1, 1, max(1.0, ankle / 0.085)]
        low = (ends @ R.T)[:, 1].min()
        return max(0.0, -low - ankle)

    def _arm(self, p, s, want, pole, hand):
        p.reach('arm' + s, 'fore' + s, 'hand' + s, want, pole, hand, soft=self.soft)


def grip_path(body, pose, side='R', blade=(0.12, 0.79), scale=1.15):
    """(grip, tip) of what a fist holds, in body space: a weapon's own length, as render/HeldOutside.tsx draws it. A body that
    holds nothing strikes with its hand: from the wrist to the ends of its claws, `blade` metres on."""
    R, at = pose.world('hand_' + side)
    if side not in body.fists:
        d = body.at('hand_' + side) - body.at('fore_' + side)
        return at, at + R @ (d / np.linalg.norm(d)) * (blade if isinstance(blade, float) else 0.25)
    g = at + R @ (body.at('grip_' + side) - body.at('hand_' + side))
    return g, g + R @ body.fists[side][0] * blade[1] * scale
