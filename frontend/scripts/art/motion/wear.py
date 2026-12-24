"""Put a recorded frame on a body of ours: each bone takes the direction and roll it had, the hands go where the hands went (so a
blow keeps its path on shorter arms), the feet stand where the feet stood, and a second hand stays on the shaft."""
import numpy as np
from scipy.spatial.transform import Rotation

from rig import Pose, frame, rot

FIST = 1.3      # how far a finger's joint is bent round a shaft, radians
SPINE = [('hips', 'Hips'), ('spine', 'Spine1'), ('spine2', 'Spine1'), ('chest', 'Spine2'), ('neck', 'Neck'), ('head', 'Head')]


def turn(a, b):
    """The least rotation taking direction a onto b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c, d = np.cross(a, b), float(a @ b)
    s = np.linalg.norm(c)
    if s < 1e-9:
        return np.eye(3) if d > 0 else rot(180, 0, 0)
    K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + K + K @ K * ((1 - d) / (s * s))


def between(A, B, u):
    """The turn u of the way from A to B, at an even pace however far apart they are."""
    return Rotation.from_rotvec(Rotation.from_matrix(B @ A.T).as_rotvec() * u).as_matrix() @ A


def blend(A, B, u):
    M = A * (1 - u) + B * u
    x, _, y = np.linalg.svd(M)
    return x @ np.diag([1, 1, np.linalg.det(x @ y)]) @ y


class Wearer:
    """second: (how far up the shaft from the right grip a second hand holds, negative toward the pommel; how near the recording's hands
    must be for it to), or None. pole: the shaft lies through both hands, as a spear's does, however the recording's right hand is turned:
    the recordings of a long gun have the hands and the lunge of a spear. upright: degrees a stoop is taken out of the back by; the hands go on as far
    ahead of the shoulders, and as level, as they did. staff: where the right fist holds a pole that stands upright, (across, up, ahead) of the
    hips on the ground. free: the right hand is empty, and does with its fingers what the recording's did."""

    def __init__(self, body, src, second=None, stance=1.0, reach=1.0, soft=0.985, pole=False, upright=0.0, staff=None, free=False):
        self.b, self.s = body, src
        self.upright, self.staff, self.free = upright, staff, free
        self.plant = 0.0    # how far a pole stays where it stands when the hips go from it, 0 to 1
        self.back = [(ours, theirs) for ours, theirs in SPINE if body.has(ours)]      # a thing of stone has no neck, and few have two joints in the small of the back
        self.pole = pole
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
            if body.has('fing0' + s) and s[1] in body.fists:
                # A hand made at ease is turned a little about itself too: its palm goes down and its thumb ahead, as in the recording's rest.
                d, m = body.at('fing0' + s) - body.at('hand' + s), r[S + 'HandMiddle1'] - r[S + 'Hand']
                self.align['hand' + s] = frame(m, np.array([0, 0, 1.0])) @ frame(d, body.fists[s[1]][0]).T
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
        # The way each hand's fingers close: about the shaft they would close on.
        self.curls = {}
        for s, sg in (('L', 1), ('R', -1)):
            if body.has('fing0_' + s) and s in self.shaft:
                d = body.at('fing0_' + s) - body.at('hand_' + s)
                d = d / np.linalg.norm(d)
                up = self.shaft[s] - d * (d @ self.shaft[s])
                up = up / np.linalg.norm(up)
                palm = np.cross(up, d) * sg
                thumb = np.cross(up * 0.6 + d * 0.8, palm)
                self.curls[s] = up * sg, thumb / np.linalg.norm(thumb)
        self.holds = []     # how much of the second fist was on the shaft, pose by pose

    def pose(self, f, away=(0, 0, 0), lean=None):
        """f: a source Frame. away: what to take off the hips' place on the ground (the root's own travel), in the recording's metres."""
        b, r, p = self.b, self.r, Pose(self.b)
        hip = f.P('Hips')
        off = (hip - np.asarray(away, float) - r['Hips']) * self.legs
        p.move('hips', *off)
        W = {}
        for ours, theirs in self.back:
            W[ours] = f.R(theirs)
        # Two joints of ours carry what three of theirs do; a longer back has one for each.
        W['spine'] = f.R('Spine') if b.has('spine2') else blend(f.R('Spine'), f.R('Spine1'), 0.6)
        for k, turns in (lean or {}).items():
            if k in W:
                W[k] = rot(*turns) @ W[k]
        aim = W['chest']
        if self.upright:
            side = W['hips'] @ np.array([1.0, 0, 0])
            for k, share in (('spine', 0.45), ('spine2', 0.75), ('chest', 1.0), ('neck', 1.1), ('head', 1.1)):
                if k in W:
                    W[k] = Rotation.from_rotvec(side * np.radians(-self.upright * share)).as_matrix() @ W[k]
        for ours, _ in self.back:
            i = b.i(ours)
            par = p.world(b.names[b.parent[i]])[0]
            p.R[i] = par.T @ W[ours]
        CR = aim if self.upright else p.world('chest')[0]
        srcC = f.R('Spine2')
        hand_w = {}
        for s, S in (('_L', 'Left'), ('_R', 'Right')):
            if b.has('fing0' + s) and S + 'Shoulder' in f.src.ix:     # a person's shoulders roll, reach and shrug
                p.R[b.i('clav' + s)] = srcC.T @ f.R(S + 'Shoulder')
                sh = f.P(S + 'Arm')
            else:
                # The shoulder blade's own travel goes into the hand: this body has none.
                sh = f.P('Spine2') + srcC @ (r[S + 'Arm'] - r['Spine2'])
            want = p.world('arm' + s)[1] + CR @ (srcC.T @ (f.P(S + 'Hand') - sh)) * self.arms * self.reach
            hand_w[s] = f.R(S + 'Hand') @ self.align['hand' + s]
            el, wr, top = f.P(S + 'ForeArm'), f.P(S + 'Hand'), f.P(S + 'Arm')
            out = el - (wr + top) / 2       # a straight arm shows no elbow: then the upper arm's own turn says where it is
            pole = CR @ srcC.T @ (out / max(np.linalg.norm(out), 0.04) + f.R(S + 'Arm') @ np.array([0, 0, -0.35]))
            self._arm(p, s, want, pole, hand_w[s])
        if self.second is not None:
            gap = np.linalg.norm(f.P('LeftHand') - f.P('RightHand')) * self.arms
            hold = 1 - np.clip((gap - self.second[1]) / 0.10, 0, 1) if len(self.second) > 1 else 1.0
            self.holds.append(float(hold))
            self.both(p, hold)
        if self.staff:
            RR = p.world('hand_R')[0]
            RR = turn(RR @ self.shaft['R'], np.array([0, 1.0, 0])) @ RR
            hips = p.world('hips')[1]
            self._arm(p, '_R', np.array([hips[0], 0, hips[2]]) * (1 - self.plant) + self.staff - RR @ self.grip['R'], self._elbow(p, '_R'), RR)
        self.fingers(f, p)
        for s, S in (('_L', 'Left'), ('_R', 'Right')):
            foot = f.R(S + 'Foot')
            want = b.at('foot' + s) + (f.P(S + 'Foot') - np.asarray(away, float) - r[S + 'Foot']) * self.legs
            want[0] += (self.stance - 1) * (want[0] - p.world('hips')[1][0]) if self.stance != 1 else 0
            want[1] = max(want[1], b.at('foot' + s)[1] * 0.9 + self._sole(s, foot))
            knee = f.P(S + 'Leg') - (f.P(S + 'UpLeg') + f.P(S + 'Foot')) / 2
            ahead = f.R(S + 'UpLeg') @ np.array([0, 0, 1.0])
            pole = knee / max(np.linalg.norm(knee), 0.04) + ahead * 0.35
            p.reach('thigh' + s, 'shin' + s, 'foot' + s, want, pole, foot, soft=0.995, bends=1)
        for k in sorted((k for k in lean or {} if k not in W and b.has(k)), key=b.names.index):
            if k.startswith(('arm', 'fore', 'hand')):   # laid on the arm once the recording's hand has been reached
                up = p.world(b.names[b.parent[b.i(k)]])[0]
                p.R[b.i(k)] = up.T @ rot(*lean[k]) @ up @ p.R[b.i(k)]
            else:       # a joint no recording has: a jaw
                p.rot(k, *lean[k])
        return p

    def fingers(self, f, p):
        """The left hand does with its fingers what the recording's did, and is shut while it is on the shaft; the right one always holds something."""
        for s, (axis, over) in self.curls.items():
            one = two = FIST
            if s == 'L' or self.free:
                H, M, tip = (f"{'Left' if s == 'L' else 'Right'}Hand{n}" for n in ('', 'Middle1', 'Middle2'))
                one = two = 0.45
                if tip in f.src.ix:
                    along = self.r[tip] - self.r[M]
                    along /= np.linalg.norm(along)
                    bent = lambda a, b: np.arctan2(-(v := f.R(a).T @ f.R(b) @ along)[1], v @ along)
                    one, two = bent(H, M) - 0.2, bent(M, tip) + 0.05
                shut = self.holds[-1] if s == 'L' and self.second is not None and self.holds else 0
                one, two = (np.clip(x, -0.25, 1.5) * (1 - shut) + FIST * shut for x in (one, two))
            for joint, about, turned in (('fing0_', axis, one), ('fing1_', axis, two), ('thumb_', over, 0.1 + 0.35 * max(0, one))):
                if self.b.has(joint + s):
                    p.R[self.b.i(joint + s)] = Rotation.from_rotvec(about * turned).as_matrix()

    def both(self, p, hold=1.0):
        """Close the left fist on the shaft the right one holds, or as much as `hold` of it."""
        if hold <= 0 or self.second is None:
            return
        RR, rp = p.world('hand_R')
        if self.pole:
            # The shaft from fist to fist; the right wrist turns onto it, its grip staying where it is.
            grip = rp + RR @ self.grip['R']
            LL, lp = p.world('hand_L')
            line = lp + LL @ self.grip['L'] - grip
            RR = blend(RR, turn(RR @ self.shaft['R'], line * np.sign(self.second[0])) @ RR, hold)
            self._arm(p, '_R', grip - RR @ self.grip['R'], self._elbow(p, '_R'), RR)
            RR, rp = p.world('hand_R')
        shaft = RR @ self.shaft['R']
        at = rp + RR @ self.grip['R']
        LL, lp = p.world('hand_L')
        # The left fist closes on the same shaft: its own shaft line turned onto the weapon's, its palm where it was.
        L = turn(LL @ self.shaft['L'], shaft) @ LL
        # As far along as it was meant to hold, or as far as this arm reaches: the fist slides, it never hovers beside the shaft.
        top, long = p.world('arm_L')[1], self.b.length('arm_L', 'fore_L', 'hand_L') * 0.955
        spot = lambda d: at + shaft * d - L @ self.grip['L']
        near, far = np.sign(self.second[0]) * 0.1, self.second[0]
        if np.linalg.norm(spot(far) - top) > long and np.linalg.norm(spot(near) - top) < np.linalg.norm(spot(far) - top):
            for _ in range(20):
                mid = (near + far) / 2
                near, far = (near, mid) if np.linalg.norm(spot(mid) - top) > long else (mid, far)
            far = near
        want = spot(far)
        self._arm(p, '_L', lp * (1 - hold) + want * hold, self._elbow(p, '_L'), blend(LL, L, hold))

    def off(self, p):
        """How far the left fist is from the line of the shaft the right one holds, metres."""
        RR, rp = p.world('hand_R')
        LL, lp = p.world('hand_L')
        v = lp + LL @ self.grip['L'] - rp - RR @ self.grip['R']
        shaft = RR @ self.shaft['R']
        return float(np.linalg.norm(v - shaft * (v @ shaft)) + max(0.0, abs(v @ shaft) - 0.7))

    def held(self, p):
        """How much of the left fist is on the shaft now, 0 to 1."""
        if self.second is None:
            return 0.0
        RR, rp = p.world('hand_R')
        LL, lp = p.world('hand_L')
        at = rp + RR @ (self.grip['R'] + self.shaft['R'] * self.second[0])
        return float(np.clip(1.6 - np.linalg.norm(lp + LL @ self.grip['L'] - at) / 0.05, 0, 1))

    @staticmethod
    def _elbow(p, s):
        """Which way the elbow points now: the way it does at rest, turned with the arm."""
        return p.world('arm' + s)[0] @ np.array([0, 0, -1.0])

    def _sole(self, s, R):
        """How much higher an ankle must stand so a tipped sole does not go under the floor."""
        ankle = self.b.at('foot' + s)[1]
        ends = np.array([[0, -ankle, 0.13], [0, -ankle, -0.07]]) * [1, 1, max(1.0, ankle / 0.085)]
        low = (ends @ R.T)[:, 1].min()
        return max(0.0, -low - ankle)

    def _arm(self, p, s, want, pole, hand):
        p.reach('arm' + s, 'fore' + s, 'hand' + s, want, pole, hand, soft=self.soft, bends=-1)


def grip_path(body, pose, side='R', blade=(0.12, 0.79), scale=1.15):
    """(grip, tip) of what a fist holds, in body space: a weapon's own length, as render/HeldOutside.tsx draws it. A body that
    holds nothing strikes with its hand: from the wrist to the ends of its claws, `blade` metres on."""
    if side == 'J':
        R, at = pose.world('head')
        return at, at + R @ (body.at('jaw') - body.at('head') + [0, 0, blade if isinstance(blade, float) else 0.25])
    R, at = pose.world('hand_' + side)
    if side not in body.fists:
        d = body.at('hand_' + side) - body.at('fore_' + side)
        return at, at + R @ (d / np.linalg.norm(d)) * (blade if isinstance(blade, float) else 0.25)
    g = at + R @ (body.at('grip_' + side) - body.at('hand_' + side))
    return g, g + R @ body.fists[side][0] * blade[1] * scale
