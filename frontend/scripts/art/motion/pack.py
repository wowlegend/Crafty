"""Pack made clips for the game (src/motion/pack.ts reads it): every joint's turns as three numbers of 12 bits, each kept as its
change since the last frame, then gzip. A second of a person moving is about two kilobytes."""
import gzip
import json
import struct

import numpy as np

PLACE = 1 / 4096     # metres a step, for the hips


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


def three(q):
    """(which is largest, the other three) of unit quaternions n x 4, whole numbers."""
    k = np.abs(q).argmax(1)
    q = q * np.where(np.take_along_axis(q, k[:, None], 1) < 0, -1, 1)
    rest = np.array([[c for c in range(4) if c != i] for i in range(4)])[k]
    v = np.take_along_axis(q, rest, 1)
    return k, np.round(v * np.sqrt(2) * 2047).astype(int)


def pack(path, body, made):
    """made: {name: Made}. Joints that no clip moves are left out; one a clip holds still is written once."""
    names = [j for j in body.names if any(np.abs(p.R[body.i(j)] - np.eye(3)).max() > 1e-4 for d in made.values() for p in d.poses)]
    ix, hips = [body.i(j) for j in names], body.i('hips')
    clips, blob = {}, bytearray()
    for name, d in made.items():
        Q = quats(np.array([[p.R[i] for i in ix] for p in d.poses]))
        T = np.array([body.offset(hips) + p.T[hips] for p in d.poses]) + ([0, body.floor, 0] if body.parent[hips] < 0 else 0)
        still, cols, tops = [], [], []
        for j in range(len(ix)):
            k, v = three(Q[:, j])
            if np.abs(Q[:, j] * np.where((Q[:, j] * Q[0, j]).sum(1) < 0, -1, 1)[:, None] - Q[0, j]).max() < 6e-4:
                still.append(j)
                k, v = k[:1], v[:1]
            tops.append(k.astype(np.uint8))
            cols += [np.diff(v[:, c], prepend=0) for c in range(3)]
        place = np.round(T / PLACE).astype(int)
        cols += [np.diff(place[:, c], prepend=0) for c in range(3)]
        flat = np.concatenate(cols).astype(np.int64)
        z = ((flat << 1) ^ (flat >> 63)).astype(np.uint32)      # small changes either way become small numbers
        assert z.max() < 65536, (name, z.max())
        at = len(blob)
        blob += np.concatenate(tops).tobytes() + (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes()
        c = {'at': at, 'n': d.n, 'fps': d.fps, 'still': still}
        if d.two:
            c['two'] = 1
        if d.both and d.both != [[0, int(round(d.ms[-1]))]] or d.both and not d.cut.loop:
            c['both'] = d.both
        if d.cut.live:
            c['live'] = d.cut.live
            c['next'], c['out'] = d.cut.next or c['live'][-1][1], d.cut.out or c['live'][-1][1]
        if not d.cut.loop and np.abs(d.root[:, 2]).max() > 0.03:
            c['step'] = d.steps()
        if d.cut.turned:
            c['yaw'] = d.steps(d.yaw)
        if d.cut.loop:
            c['loop'] = 1
            if d.mps > 0.02:
                c['mps'] = round(d.mps, 3)
        clips[name] = c
    head = json.dumps({'joints': names, 'place': PLACE, 'clips': clips}, separators=(',', ':')).encode()
    raw = struct.pack('<I', len(head)) + head + bytes(blob)
    out = gzip.compress(raw, 9, mtime=0)
    open(path, 'wb').write(out)
    return len(raw), len(out)


def table(made, blade):
    """What the fight needs to know of each clip: its times, the root's way and the blade's."""
    out = {}
    for name, d in made.items():
        c = d.cut
        m = {'ms': int(round(d.ms[-1]))}
        if c.loop:
            m['loop'] = True
        if c.live:
            m.update(live=c.live, next=c.next, out=c.out)
            side = 'L' if c.hand == 'L' else 'R'
            m['path'] = [[int(round(t)), *(round(float(x), 3) for x in p)] for t, p in zip(d.ms, d.path(side, blade))]
        if np.abs(d.root[:, 2]).max() > 0.03:
            m['step'] = d.steps()
        if np.abs(d.root[:, 0]).max() > 0.03:
            m['aside'] = [[int(round(d.ms[i])), round(float(d.root[i, 0]), 3)] for i in range(0, d.n, max(1, d.n // 8))]
        out[name] = m
    return out
