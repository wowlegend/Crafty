"""A take: poses of one body as plain numbers, for the eyes (view) and the packer. File: u32 length, JSON head, then n rows of
(4 numbers a joint, then the hips' place)."""
import json
import struct

import numpy as np


def quats(R):
    """(..., 4) x y z w of (..., 3, 3)."""
    m = R.reshape(-1, 3, 3)
    q = np.empty((len(m), 4))
    t = np.stack([m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2], m[:, 1, 1] - m[:, 0, 0] - m[:, 2, 2], m[:, 2, 2] - m[:, 0, 0] - m[:, 1, 1], m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2]], 1)
    k = t.argmax(1)
    for c in range(4):
        s = k == c
        if not s.any():
            continue
        a = m[s]
        big = np.sqrt(np.maximum(1 + t[s, c], 1e-12)) * 2
        if c == 3:
            q[s] = np.stack([(a[:, 2, 1] - a[:, 1, 2]) / big, (a[:, 0, 2] - a[:, 2, 0]) / big, (a[:, 1, 0] - a[:, 0, 1]) / big, big / 4], 1)
        else:
            i, j, l = c, (c + 1) % 3, (c + 2) % 3
            v = np.empty((len(a), 4))
            v[:, i] = big / 4
            v[:, j] = (a[:, j, i] + a[:, i, j]) / big
            v[:, l] = (a[:, l, i] + a[:, i, l]) / big
            v[:, 3] = (a[:, l, j] - a[:, j, l]) / big
            q[s] = v
    return q.reshape(*R.shape[:-2], 4)


def rows(body, poses):
    """n x (4J + 3) of a list of Pose, each quaternion on its neighbour's side."""
    Q = quats(np.array([p.R for p in poses]))
    for i in range(1, len(Q)):
        flip = (Q[i] * Q[i - 1]).sum(-1) < 0
        Q[i][flip] *= -1
    h = body.i('hips')
    T = np.array([body.offset(h) + p.T[h] for p in poses]) + ([0, body.floor, 0] if body.parent[h] < 0 else 0)
    return np.hstack([Q.reshape(len(poses), -1), T]).astype('<f4')


def save(path, body, poses, fps, **more):
    d = rows(body, poses)
    head = json.dumps({'body': body.path, 'joints': body.names, 'fps': fps, 'n': len(poses), 'floor': body.floor, **more}).encode()
    head += b' ' * (-(len(head)) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<I', len(head)) + head + d.tobytes())
    return path
