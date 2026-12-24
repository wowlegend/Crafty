"""How a body on two legs stands, reaches and walks."""
import numpy as np

from rig import Pose, ease, ease_in, ease_out, keys, rot, step, wave
from sdf import Prim, V, box, ell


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
