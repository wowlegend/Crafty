"""Two ways to be in water that no recording holds: a front crawl and treading water. Written as a swimming coach would tell it, where each hand
and foot goes in the body's own space, and bent to it by two bones a limb; saved beside the made moves for source.py to read.
    python strokes.py     (needs one recording for the skeleton: MOTION_HOME)"""
import numpy as np

from source import MADE, Source

FPS = 30
X, Y, Z = np.eye(3)


def unit(v):
    return v / np.linalg.norm(v)


def about(axis, deg):
    a, (x, y, z) = np.radians(deg), unit(np.asarray(axis, float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def loop(keys, p):
    """A closed smooth curve through (phase, point) keys."""
    ks = [(k + o, np.asarray(v, float)) for o in (-1, 0, 1) for k, v in keys]
    i = max(j for j, (k, _) in enumerate(ks[:-2]) if k <= p % 1 + 1e-9)
    (k0, a), (k1, b), (k2, c), (k3, d) = ks[i - 1:i + 3]
    u, m1, m2 = (p % 1 - k1 + (k1 - k1)) / (k2 - k1), (c - a) / (k2 - k0) * (k2 - k1), (d - b) / (k3 - k1) * (k2 - k1)
    return b * (2 * u**3 - 3 * u**2 + 1) + m1 * (u**3 - 2 * u**2 + u) + c * (3 * u**2 - 2 * u**3) + m2 * (u**3 - u**2)


class Puppet:
    def __init__(self):
        s = Source('Swimming')
        self.bones, self.rest, self.ix = s.bones, s.rest, s.ix
        self.up = {b: self.parent(b) for b in self.bones}
        self.frames = []

    @staticmethod
    def parent(b):
        side = 'Left' if b.startswith('Left') else 'Right'
        chain = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck', 'HeadTop_End': 'Head',
                 side + 'Shoulder': 'Spine2', side + 'Arm': side + 'Shoulder', side + 'ForeArm': side + 'Arm', side + 'Hand': side + 'ForeArm',
                 side + 'UpLeg': 'Hips', side + 'Leg': side + 'UpLeg', side + 'Foot': side + 'Leg', side + 'ToeBase': side + 'Foot', side + 'Toe_End': side + 'ToeBase',
                 side + 'HandMiddle2': side + 'HandMiddle1'}
        return chain.get(b) or (side + 'Hand' if 'Hand' in b else None)

    def pose(self, hips, trunk, hands, feet, head, toes):
        """`trunk`: turns of hips, spine (three lots) and head. `hands`: {side: (place from the shoulder in arm lengths, elbow's side)} in the chest's
        space; `feet` the same from the hip joint in the hips' space, the knee's side; `toes` how far each foot is stretched."""
        R, P, rest, ix = {}, {}, self.rest, self.ix
        R['Hips'], P['Hips'] = trunk[0], np.asarray(hips, float)
        for b in self.bones[1:]:
            up = self.up[b]
            P[b] = P[up] + R[up] @ (rest[ix[b]] - rest[ix[up]])
            side = 'Left' if b.startswith('Left') else 'Right'
            if b.startswith('Spine'):
                R[b] = R[up] @ trunk[1]
            elif b == 'Neck' or b == 'Head':
                R[b] = R[up] @ head
            elif b == side + 'Arm':
                self.limb(R, P, b, side + 'ForeArm', side + 'Hand', R['Spine2'], *hands[side], bend=Z)
            elif b == side + 'UpLeg':
                self.limb(R, P, b, side + 'Leg', side + 'Foot', R['Hips'], *feet[side], bend=-Z)
            elif b == side + 'Foot':
                R[b] = R[up] @ about(X, toes)
            elif b not in R:
                R[b] = R[up]
        self.frames.append((np.stack([R[b] for b in self.bones]), np.stack([P[b] for b in self.bones])))

    def limb(self, R, P, a, m, e, space, to, pole, bend):
        rest, ix = self.rest, self.ix
        l1, l2 = np.linalg.norm(rest[ix[m]] - rest[ix[a]]), np.linalg.norm(rest[ix[e]] - rest[ix[m]])
        d = space @ np.asarray(to, float) * (l1 + l2)
        D = min(np.linalg.norm(d), (l1 + l2) * 0.995)
        d = unit(d)
        out = space @ np.asarray(pole, float)
        out = unit(out - d * (out @ d))
        c = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
        mid = d * c + out * np.sqrt(max(0, l1 * l1 - c * c))
        for bone, along, r0 in ((a, unit(mid), rest[ix[m]] - rest[ix[a]]), (m, unit(d * D - mid), rest[ix[e]] - rest[ix[m]])):
            r0 = unit(r0)
            n = np.cross(along, -out)  # the hinge: both bones turn about it
            n = unit(n) if np.linalg.norm(n) > 1e-6 else n
            n = unit(np.cross(d, -out))
            W = np.stack([along, np.cross(n, along), n], 1)
            n0 = np.cross(r0, bend)
            R[bone] = W @ np.stack([r0, np.cross(n0, r0), n0], 1).T

    def save(self, name):
        np.savez_compressed(MADE / f'{name}.npz', bones=np.array(self.bones), rest=self.rest.astype('f4'), fps=np.float32(FPS),
                            R=np.stack([f[0] for f in self.frames]).astype('f4'), P=np.stack([f[1] for f in self.frames]).astype('f4'))


def mirrored(v):
    return np.asarray(v, float) * [-1, 1, 1]


# In the chest's space: up is ahead of a swimmer, +z the deep. x: outward.
PULL = [(0.0, (0.02, 0.985, 0.08)), (0.14, (0.10, 0.90, 0.32)), (0.27, (0.06, 0.42, 0.66)), (0.39, (-0.06, -0.16, 0.62)), (0.50, (0.08, -0.82, 0.30)),
        (0.58, (0.20, -0.86, -0.10)), (0.70, (0.40, -0.34, -0.42)), (0.82, (0.40, 0.34, -0.38)), (0.92, (0.20, 0.84, -0.12))]
ELBOW = [(0.0, (0.9, 0.0, -0.5)), (0.27, (0.95, 0.35, -0.1)), (0.45, (0.9, 0.0, -0.45)), (0.62, (0.6, 0.1, -1.0)), (0.80, (0.55, 0.0, -1.0))]


def crawl(n=33):
    p = Puppet()
    for f in range(n + 1):
        t = f / n
        roll = 34 * np.sin(2 * np.pi * (t - 0.08))  # the shoulder of the arm that comes over is the high one
        base = about(X, 84) @ about(Y, -roll * 0.55)
        arm = {'Left': (loop(PULL, t), loop(ELBOW, t)), 'Right': (mirrored(loop(PULL, t + 0.5)), mirrored(loop(ELBOW, t + 0.5)))}
        leg = {}
        for s, o in (('Left', 0.0), ('Right', 0.5)):
            k = 2 * np.pi * (3 * t + o)
            swing, bent = 17 * np.sin(k) - 3, 16 + 15 * np.sin(k + 1.9)
            to = about(X, -swing) @ (-Y * (0.985 - 0.0011 * bent) + X * (0.05 if s == 'Left' else -0.05))
            leg[s] = (to, (0.15 if s == 'Left' else -0.15, 0, 1))
        head = about(X, -19) @ about(Y, roll * 0.3)
        p.pose((0, 0.95, 0), (base, about(Y, -roll * 0.15) @ about(X, -3)), arm, leg, head, 48)
    p.save('Front_Crawl')


def tread(n=54):
    p = Puppet()
    for f in range(n + 1):
        t = 2 * np.pi * f / n
        sway = 4 * np.sin(t)
        arm, leg = {}, {}
        for s, x, o in (('Left', 1, 0.0), ('Right', -1, 0.5)):
            q = 2 * t + o * 0.9
            # The hands scull: out and in on the water, a little under the shoulders.
            arm[s] = (np.array([x * (0.62 + 0.20 * np.sin(q)), -0.30 + 0.06 * np.sin(2 * q + 0.6), 0.46 - 0.12 * np.sin(q)]), (x * 0.7, -0.75, -0.35))
            # An egg-beater: each knee stays up and wide, each foot goes round under it, one after the other.
            k = 2 * t + np.pi * (o * 2)
            leg[s] = (np.array([x * (0.30 + 0.15 * np.sin(k)), -0.68 - 0.09 * np.cos(k), 0.18 + 0.20 * np.cos(k)]), (x * 0.65, 0.1, 1))
        p.pose((0, 0.95 + 0.025 * np.sin(2 * t), 0), (about(X, 9) @ about(Z, sway * 0.4), about(Z, -sway * 0.2) @ about(X, 1)), arm, leg, about(X, -6), 34)
    p.save('Tread_Water')


if __name__ == '__main__':
    crawl()
    tread()
