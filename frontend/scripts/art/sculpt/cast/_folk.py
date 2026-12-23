"""What two-legged characters share: a skeleton, hands, feet, eyes and the way a body carries its weight."""
import numpy as np

from rig import Pose, Rig, ease, ease_in, ease_out, keys, rot, step, wave
from sdf import Prim, V, ball, box, cone, curve, ell


def folk_rig(hips=0.80, chest=1.10, neck=1.30, head=1.38, shoulder=0.19, hip=0.095, elbow=(0.335, 1.03), wrist=(0.455, 0.82),
             knee=0.44, ankle=0.085, toe=0.12, lean=0.0):
    r = Rig()
    r.joint('root', None, (0, 0, 0))
    r.joint('hips', 'root', (0, hips, 0))
    r.joint('spine', 'hips', (0, hips + (chest - hips) * 0.42, 0))
    r.joint('chest', 'spine', (0, chest, lean))
    r.joint('neck', 'chest', (0, neck, lean * 1.6))
    r.joint('head', 'neck', (0, head, lean * 2 + 0.01))
    r.joint('arm_L', 'chest', (shoulder, neck - 0.045, lean), sym=True)
    r.joint('fore_L', 'arm_L', (*elbow, lean - 0.005), sym=True)
    r.joint('hand_L', 'fore_L', (*wrist, lean + 0.02), sym=True)
    r.joint('thigh_L', 'hips', (hip, hips - 0.03, 0), sym=True)
    r.joint('shin_L', 'thigh_L', (hip + 0.012, knee, 0.012), sym=True)
    r.joint('foot_L', 'shin_L', (hip + 0.02, ankle, -0.01), sym=True)
    r.toe = toe
    return r


def hand(sh, rig, colour, size=1.0, claw=None, curl=0.35, side='_L', k=0.018, spread=1.0, sym=True, thick=1.0):
    """A palm, four fingers and a thumb on hand{side}, pointing on from the forearm and curling inward."""
    w, e = rig.at('hand' + side), rig.at('fore' + side)
    d = (w - e) / np.linalg.norm(w - e)
    out = V(0, 0, 1)                             # knuckles run front to back when the arm hangs
    inn = np.cross(out, d) * (1 if side == '_L' else -1)
    inn = inn if inn[0] * (1 if side == '_L' else -1) < 0 else -inn  # the palm faces the thigh
    s, bone = size, 'hand' + side
    sh.add(cone(w - d * 0.02 * s, w + d * 0.05 * s, 0.032 * s * thick, 0.043 * s * thick, flat=(inn, 0.72)), colour, bone, k, sym)
    tips = []
    for i, (o, ln, r) in enumerate(((0.036, 0.88, 0.0155), (0.013, 1.0, 0.0165), (-0.011, 0.95, 0.016), (-0.034, 0.78, 0.014))):
        base = w + d * 0.074 * s + out * o * s * spread
        m = base + (d * (1 - curl * 0.35) + inn * curl * 0.55) * 0.040 * ln * s
        t = m + (d * (1 - curl * 1.1) + inn * curl * 1.25) * 0.036 * ln * s
        sh.add(cone(base, m, r * s * 1.12 * thick, r * s * thick), colour, bone, k * 0.45, sym)
        sh.add(cone(m, t, r * s * thick, r * s * 0.85 * thick), colour, bone, k * 0.3, sym)
        tips.append((t, t - m))
    b = w + d * 0.022 * s + out * 0.034 * s
    m = b + (d * 0.55 + out * 0.62 + inn * 0.25) * 0.046 * s
    t = m + (d * 0.85 + out * 0.12 + inn * 0.35) * 0.032 * s
    sh.add(cone(b, m, 0.020 * s * thick, 0.0175 * s * thick), colour, bone, k * 0.7, sym)
    sh.add(cone(m, t, 0.0175 * s * thick, 0.0145 * s * thick), colour, bone, k * 0.3, sym)
    tips.append((t, t - m))
    if claw:
        for t, u in tips:
            u = u / np.linalg.norm(u)
            sh.add(cone(t, t + u * 0.034 * s, 0.0125 * s, 0.003 * s), claw, bone, 0.004, sym)
    return tips


def ragged(y, depth, teeth, seed=0, axis=1, below=False):
    """The half space above a torn hem: `teeth` uneven tongues round the body, `depth` metres long, at height y."""
    rng = np.random.default_rng(seed)
    a = rng.uniform(0.35, 1.0, teeth)

    def f(p):
        th = (np.arctan2(p[:, 0], p[:, 2]) / (2 * np.pi) + 0.5) * teeth
        i = np.floor(th).astype(int) % teeth
        u = np.abs(th - np.floor(th) - 0.5) * 2
        edge = y - depth * a[i] * (1 - u) ** 0.8
        d = (edge - p[:, 1]) * 0.55
        return -d if below else d
    return Prim(f, (0, y, 0), 5)


def stand(rig, pose, spread=0.0, toe_out=8, knee=0.03):
    """Plant both feet where they rest, the knees a little soft, whatever the hips do."""
    for s, sg in (('_L', 1), ('_R', -1)):
        f = rig.at('foot' + s) + V(sg * spread, 0, 0)
        pose.reach('thigh' + s, 'shin' + s, 'foot' + s, f, (sg * 0.12, 0, 1), rot(0, sg * toe_out, 0))
    return pose


def arms(rig, pose, L=None, R=None, pole=(0.35, -0.25, -1)):
    """Put the hands at places given from the chest's rest frame: (position, hand rotation or None)."""
    for s, sg, a in (('_L', 1, L), ('_R', -1, R)):
        if a is None:
            continue
        at, hr = a if isinstance(a, tuple) and len(a) == 2 and not np.isscalar(a[0]) else (a, None)
        CR, cp = pose.world('chest')
        target = cp + CR @ (V(at) - rig.at('chest'))
        pose.reach('arm' + s, 'fore' + s, 'hand' + s, target, CR @ V(pole[0] * sg, pole[1], pole[2]))
        if hr is not None:
            pose.rot('hand' + s, *hr)
    return pose


def gait(rig, pose, t, stride=0.62, lift=0.10, bob=0.022, sway=0.018, roll=3.0, twist=8.0, width=0.0, toe_out=6, stance=0.6,
         limp=0.0):
    """The legs, hips and counter-turning chest of a walk at t (0..1, one stride = two steps)."""
    pose.move('hips', x=sway * wave(t, 1, 0.05), y=-abs(bob) + bob * -np.cos(4 * np.pi * (t - 0.05)) - limp * max(0, wave(t, 1, -0.05)) * 0.05)
    pose.rot('hips', 0, -twist * wave(t, 1, 0.25), roll * wave(t, 1, 0.05))
    pose.rot('spine', 0, twist * 0.7 * wave(t, 1, 0.25), -roll * 0.6 * wave(t, 1, 0.05))
    pose.rot('chest', 0, twist * 1.1 * wave(t, 1, 0.25), -roll * 0.5 * wave(t, 1, 0.05))
    for s, sg, ph in (('_L', 1, t), ('_R', -1, t + 0.5)):
        f = rig.at('foot' + s)
        st, li = (stride, lift) if not (limp and s == '_R') else (stride, lift * (1 - 0.75 * limp))
        z, y, pitch, _ = step(ph, st, li, stance)
        pose.reach('thigh' + s, 'shin' + s, 'foot' + s, (f[0] + sg * width, f[1] + y, f[2] + z), (sg * 0.12, 0, 1),
                   rot(0, sg * toe_out, 0) @ rot(pitch, 0, 0))
    return pose


def stride_for(mps, seconds, stance=0.6):
    """The length of a step whose planted foot travels back at mps while the clip plays at its own speed."""
    return mps * seconds * stance
