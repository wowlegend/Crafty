"""A lifelike human body to sculpt on: MakeHuman's base mesh and its shapes (CC0), in the bench's own terms.

    man = Human({'gender': 1, 'age': .7, 'muscle': .4, 'weight': .2}, {'nose/nose-hump-incr': .8}, arms=52)

It stands in metres, feet on the ground, facing +z, its arms held off its sides, `arms` degrees lower than drawn. `man.skin(...)` is the body as
clay, which a Shell adds, cuts, grows and wrinkles like any other form; `man.at[...]` its joints under the bench's own names;
`man.weights(p, bones)` how a point near the skin follows them, for what is worn as much as for the skin.

The data is not in the repository: CRAFTY_HUMAN names the folder (MPFB2's 3dobjs, targets, rigs and mesh_metadata)."""
import copy
import gzip
import json
import os

import numpy as np
from scipy.sparse import coo_matrix, csr_matrix
from scipy.spatial import cKDTree

from rig import Rig
from sdf import Prim, Shell, rot

HOME = os.environ.get('CRAFTY_HUMAN', os.path.expanduser('~/.cache/crafty-human'))
THREADS = [-1]  # a search's own; bake.py's workers each have one
SCALE = 0.1  # the mesh is in decimetres
AGES = (('baby', 0.0), ('child', 0.1875), ('young', 0.5), ('old', 1.0))

BONES = {'Hips': 'hips', 'Spine': 'spine', 'Spine1': 'spine2', 'Spine2': 'chest', 'Neck': 'neck', 'Head': 'head'}
for s, S in (('_L', 'Left'), ('_R', 'Right')):
    BONES |= {S + a: b + s for a, b in {'Shoulder': 'clav', 'Arm': 'arm', 'ForeArm': 'fore', 'Hand': 'hand', 'UpLeg': 'thigh', 'Leg': 'shin', 'Foot': 'foot', 'ToeBase': 'toe',
                                        'HandThumb1': 'hand', 'HandThumb2': 'thumb', 'HandThumb3': 'thumb'}.items()}
    BONES |= {f'{S}Hand{f}{i}': ('fing0' if i == 1 else 'fing1') + s for f in ('Index', 'Middle', 'Ring', 'Pinky') for i in (1, 2, 3)}


def _targets(macro):
    """MakeHuman's own sum of whole-body shapes for a gender, an age, a muscle, a weight, a height and a set of proportions, each 0 to 1."""
    m = {'gender': 1, 'age': .5, 'muscle': .5, 'weight': .5, 'height': .5, 'proportions': .5, 'race': {'caucasian': .34, 'asian': .33, 'african': .33}} | macro
    three = lambda v, a, b, c: [(a, max(0, 1 - 2 * v)), (b, 1 - abs(2 * v - 1)), (c, max(0, 2 * v - 1))]  # noqa: E731
    age = dict.fromkeys([a for a, _ in AGES], 0.0)
    for (a, x), (b, y) in zip(AGES, AGES[1:]):
        if x <= m['age'] <= y:
            t = (m['age'] - x) / (y - x)
            age[a], age[b] = 1 - t, t
    out = {}
    for g, wg in (('female', 1 - m['gender']), ('male', m['gender'])):
        for a, wa in age.items():
            for r, wr in m['race'].items():
                out[f'macrodetails/{r}-{g}-{a}'] = wg * wa * wr
            for mu, wm in three(m['muscle'], 'minmuscle', 'averagemuscle', 'maxmuscle'):
                for we, ww in three(m['weight'], 'minweight', 'averageweight', 'maxweight'):
                    w = wg * wa * wm * ww
                    out[f'macrodetails/universal-{g}-{a}-{mu}-{we}'] = w
                    for h, wh in three(m['height'], 'minheight', '', 'maxheight'):
                        if h:
                            out[f'macrodetails/height/{g}-{a}-{mu}-{we}-{h}'] = w * wh
                    for q, wq in three(m['proportions'], 'uncommonproportions', '', 'idealproportions'):
                        if q:
                            out[f'macrodetails/proportions/{g}-{a}-{mu}-{we}-{q}'] = w * wq
    return {k: v for k, v in out.items() if v > 1e-4}


def turn(a, b):
    """The least rotation that takes the direction a onto b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c, d = np.cross(a, b), float(a @ b)
    k = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + k + k @ k / max(1 + d, 1e-6)


PEOPLE = {'hero': ({'gender': 0.5, 'age': 0.46, 'muscle': 0.64, 'weight': 0.28, 'proportions': 1.0}, 1.73)}
_people = {}


def person(name):
    """The joints that everyone called `name` shares, whatever their build, so that one set of recorded moves fits them all."""
    if name not in _people:
        macro, tall = PEOPLE[name]
        _people[name] = Human(macro, tall=tall).drawn
    return _people[name]


def _zone(name):
    """How much each point of the mesh is of a zone MPFB paints (CC0): 'lips', 'eyelids', 'ears', 'fingernails'. 0 to 1."""
    from PIL import Image
    a = np.asarray(Image.open(f'{HOME}/textures/mpfb_{name}.jpg').convert('L'), float) / 255
    at, uv, n = [], [], 0
    for line in open(f'{HOME}/3dobjs/base.obj'):
        k, *r = line.split() or ['']
        if k == 'v':
            n += 1
        elif k == 'vt':
            uv.append([float(x) for x in r[:2]])
        elif k == 'f':
            at += [[int(x) - 1 for x in c.split('/')[:2]] for c in r]
    at, uv = np.array(at), np.array(uv)
    x, y = (uv[at[:, 1], 0] * a.shape[1]).astype(int) % a.shape[1], ((1 - uv[at[:, 1], 1]) * a.shape[0]).astype(int) % a.shape[0]
    out, c = np.zeros(n), np.zeros(n)
    np.add.at(out, at[:, 0], a[y, x]), np.add.at(c, at[:, 0], 1)
    return out / np.maximum(c, 1)


def _load():
    v, faces, groups, name = [], [], {}, None
    for line in open(f'{HOME}/3dobjs/base.obj'):
        k, *r = line.split() or ['']
        if k == 'v':
            v.append([float(x) for x in r])
        elif k == 'g':
            name = r[0]
        elif k == 'f':
            groups.setdefault(name, []).append([int(x.split('/')[0]) - 1 for x in r])
    return np.array(v), groups


def catmull(v, quads, more):
    """One round of Catmull-Clark on closed or open quads, carrying `more` (N, k) along."""
    n, q = len(v), len(quads)
    A = np.hstack([v, more])
    F = A[quads].mean(1)
    e = np.sort(np.stack([quads, np.roll(quads, -1, 1)], 2).reshape(-1, 2), 1)
    pair, at, count = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    at = at.ravel()
    fsum = np.zeros((len(pair), A.shape[1]))
    np.add.at(fsum, at, np.repeat(F, 4, 0))
    mid = A[pair].mean(1)
    E = np.where((count == 2)[:, None], (A[pair].sum(1) + fsum) / 4, mid)
    val = np.bincount(pair.ravel(), minlength=n).astype(float)[:, None]
    nf = np.bincount(quads.ravel(), minlength=n).astype(float)[:, None]
    Q, R = np.zeros_like(A), np.zeros_like(A)
    np.add.at(Q, quads.ravel(), np.repeat(F, 4, 0))
    np.add.at(R, pair[:, 0], mid), np.add.at(R, pair[:, 1], mid)
    used = np.maximum(val, 1)
    P = (Q / np.maximum(nf, 1) + 2 * R / used + (used - 3) * A) / used
    rim = count == 1
    if rim.any():
        B, c = np.zeros_like(A), np.zeros((n, 1))
        for k in (0, 1):
            np.add.at(B, pair[rim, k], mid[rim]), np.add.at(c, pair[rim, k], 1)
        P = np.where(c > 0, A * 0.5 + 0.5 * B / np.maximum(c, 1), P)
    f, k = np.arange(q) + n, at.reshape(q, 4) + n + q
    out = np.stack([np.stack([quads[:, i], k[:, i], f, k[:, i - 1]], 1) for i in range(4)], 1).reshape(-1, 4)
    new = np.vstack([P, F, E])
    return new[:, :3], out, new[:, 3:]


def normals(v, quads):
    fn = np.cross(v[quads[:, 2]] - v[quads[:, 0]], v[quads[:, 3]] - v[quads[:, 1]])
    n = np.zeros_like(v)
    for i in range(4):
        np.add.at(n, quads[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Cloud:
    """A surface as a dense cloud of points with normals: how far a place is from it, smoothly, negative inside."""

    def __init__(self, v, n, h):
        self.v, self.n, self.h, self.tree = v, n, h, cKDTree(v)

    def __call__(self, p, k=8):
        d, i = self.tree.query(p, k=k, workers=THREADS[0])
        w = np.exp(-(d ** 2 - d[:, :1] ** 2) / (self.h * self.h + (0.35 * d[:, :1]) ** 2))
        w /= w.sum(1, keepdims=True)
        flat = (w * np.einsum('ijk,ijk->ij', self.n[i], p[:, None] - self.v[i])).sum(1)
        far = np.clip(d[:, 0] / (6 * self.h) - 1, 0, 1)
        return flat * (1 - far) + np.where(flat < 0, -1, 1) * np.maximum(np.abs(flat), d[:, 0] * 0.9) * far


    def near(self, p, *more, k=8):
        """(signed distance, normal, each of `more` carried from the points) beside the surface."""
        d, i = self.tree.query(p, k=k, workers=THREADS[0])
        w = np.exp(-(d ** 2 - d[:, :1] ** 2) / (self.h * self.h + (0.35 * d[:, :1]) ** 2))
        w /= w.sum(1, keepdims=True)
        n = np.einsum('ij,ijk->ik', w, self.n[i])
        return ((w * np.einsum('ijk,ijk->ij', self.n[i], p[:, None] - self.v[i])).sum(1), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9),
                *(np.einsum('ij,ij...->i...', w, m[i]) for m in more))


class Human:
    def __init__(self, macro=None, detail=None, arms=12, elbow=0, fingers=0, tall=None, onto=None, head=1.0, hands=1.0, stoop=0):
        """head, hands: how large they are drawn, for somebody who is to be known from across a square. stoop: degrees a back is bent, the face still up."""
        v, groups = _load()
        for name, w in (_targets(macro or {}) | (detail or {})).items():
            for part in (name.replace('*', 'l'), name.replace('*', 'r')) if '*' in name else (name,):  # '*-eye-bag-incr': both sides
                rows = [x.split() for x in gzip.open(f'{HOME}/targets/{part}.target.gz', 'rt') if x[:1].isdigit()]
                if rows:  # the average of a thing is the mesh as it is
                    t = np.array(rows, float)
                    v[t[:, 0].astype(int)] += w * t[:, 1:]
        v *= SCALE
        body = np.array(groups['body'])
        k = 1 if tall is None else tall / np.ptp(v[np.unique(body)][:, 1])
        v *= k
        self.groups = groups
        cube = {g[6:]: v[np.unique(f)].mean(0) for g, f in groups.items() if g.startswith('joint-')}
        rig = json.load(open(f'{HOME}/rigs/standard/rig.mixamo.json'))['bones']
        W = json.load(open(f'{HOME}/rigs/standard/weights.mixamo.json'))['weights']
        jaw = json.load(open(f'{HOME}/rigs/standard/weights.default.json'))['weights']['jaw']
        self.bones = ['hips', 'spine', 'spine2', 'chest', 'neck', 'head', 'jaw'] + [b + s for s in ('_L', '_R') for b in ('clav', 'arm', 'fore', 'hand', 'fing0', 'fing1', 'thumb', 'thigh', 'shin', 'foot', 'toe')]
        ix = {b: i for i, b in enumerate(self.bones)}
        w = np.zeros((len(v), len(self.bones)))
        for b, rows in W.items():
            i, x = np.array(rows, float).T
            w[i.astype(int), ix[BONES[b.split(':')[1]]]] += x
        i, x = np.array(jaw, float).T
        i = i.astype(int)
        w[i] *= 1 - x[:, None]
        w[i, ix['jaw']] += x
        w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
        if head != 1 or hands != 1:
            lone = w.sum(1) < 0.5  # an eye, a tooth and a joint's cube go with the skin beside them
            of = np.arange(len(v))
            of[lone] = np.nonzero(~lone)[0][cKDTree(v[~lone]).query(v[lone])[1]]
            for names, big, c in ((('head', 'jaw'), head, cube['neck']), *((tuple(b + s for b in ('hand', 'fing0', 'fing1', 'thumb')), hands, cube[l + '-hand']) for s, l in (('_L', 'l'), ('_R', 'r')))):
                v = v + (v - c) * ((big - 1) * w[of][:, [ix[b] for b in names]].sum(1, keepdims=True))
            cube = {g[6:]: v[np.unique(f)].mean(0) for g, f in groups.items() if g.startswith('joint-')}
        # Joints. A cube's heart, or the mean of the points the rig names.
        at = {'jaw': cube['jaw'], 'neck': cube['neck'], 'head': cube['head']}
        for side, l in (('_L', 'l'), ('_R', 'r')):
            q = lambda n: cube[f'{l}-{n}']  # noqa: E731
            at |= {'arm' + side: q('shoulder'), 'fore' + side: q('elbow'), 'hand' + side: q('hand'), 'thigh' + side: q('upper-leg'), 'shin' + side: q('knee'), 'foot' + side: q('ankle'),
                   'clav' + side: q('clavicle'), 'thumb' + side: q('finger-1-2'),
                   'toe' + side: np.mean([q(f'toe-{t}-1') for t in (1, 2, 3)], 0),
                   'fing0' + side: np.mean([q(f'finger-{f}-1') for f in (2, 3, 4)], 0), 'fing1' + side: np.mean([q(f'finger-{f}-2') for f in (2, 3, 4)], 0)}
        for b in ('Hips', 'Spine', 'Spine1'):
            at[BONES[b]] = v[rig['mixamorig:' + b]['head']['vertex_indices']].mean(0)
        at['chest'] = cube['spine-1'] * [1, 1, 0.5]
        for side, l in (('_L', 'l'), ('_R', 'r')):  # the ends of the row of knuckles: which way a fist's shaft lies
            at['index' + side], at['pinky' + side] = cube[f'{l}-finger-2-1'], cube[f'{l}-finger-5-1']
        self.drawn = dict(at)
        if onto:
            v, at = self._fit(v, w, at, ix, person(onto))
        self.eyes = {}
        for s, l in (('_L', 'l'), ('_R', 'r')):
            ball = v[np.unique(groups[f'helper-{l}-eye'])]
            self.eyes[s] = ball, (ball.min(0) + ball.max(0)) / 2
        # The arms come down, the elbows and fingers bend a little: the rest a body moves out of with the least strain.
        turn = {}
        for side, sg in (('_L', 1), ('_R', -1)):
            turn['clav' + side] = rot(0, 0, -sg * arms * 0.10)
            turn['arm' + side] = rot(0, 0, -sg * arms * 0.90)
            turn['fore' + side] = rot(0, -sg * elbow, 0)
            for f, a in (('fing0', 1.0), ('fing1', 1.4)):
                turn[f + side] = rot(0, 0, -sg * fingers * a)
        if stoop:
            turn |= {'spine2': rot(stoop * 0.5, 0, 0), 'chest': rot(stoop * 0.5, 0, 0), 'neck': rot(stoop * 0.15, 0, 0), 'head': rot(-stoop * 1.05, 0, 0)}
            for side in ('_L', '_R'):
                turn['arm' + side] = rot(-stoop * 1.1, 0, 0) @ turn['arm' + side]
        parent = {'hips': None, 'spine': 'hips', 'spine2': 'spine', 'chest': 'spine2', 'neck': 'chest', 'head': 'neck', 'jaw': 'head'}
        for s in ('_L', '_R'):
            parent |= {'clav' + s: 'chest', 'arm' + s: 'clav' + s, 'fore' + s: 'arm' + s, 'hand' + s: 'fore' + s, 'fing0' + s: 'hand' + s, 'fing1' + s: 'fing0' + s, 'thumb' + s: 'hand' + s,
                       'thigh' + s: 'hips', 'shin' + s: 'thigh' + s, 'foot' + s: 'shin' + s, 'toe' + s: 'foot' + s}
        self.parent = parent
        world = {}
        for b in self.bones:
            R, p = world[parent[b]] if parent[b] else (np.eye(3), np.zeros(3))
            # each joint turns in the frame its limb was drawn in, so a forearm bends in its own plane
            here = p + R @ at[b]
            R = R @ turn.get(b, np.eye(3))
            world[b] = (R, here - R @ at[b])
        moved = np.zeros_like(v)
        for b, (R, t) in world.items():
            moved += w[:, ix[b]:ix[b] + 1] * (v @ R.T + t)
        R, t = world['head']  # and an eye and a tooth go with it
        v = np.where(w.sum(1, keepdims=True) > 0.5, moved, v @ R.T + t)
        self.ahead = float((R @ at['head'] + t - at['head'])[2])  # how far a bent back carries the face forward
        self.eyes = {s: (b @ R.T + t, R @ c + t) for s, (b, c) in self.eyes.items()}
        carried = {n + s: 'hand' + s for n in ('index', 'pinky') for s in ('_L', '_R')}
        at = {b: world[carried.get(b, b)][0] @ p + world[carried.get(b, b)][1] for b, p in at.items()}
        used = np.unique(body)
        self.all = v
        sole = 0.067 - (at['foot_L'][1] + at['foot_R'][1]) / 2 if onto else -v[used][:, 1].min()  # shared joints stand at one height, soles to a few mm
        up = np.array([0, sole, -(at['foot_L'][2] + at['foot_R'][2]) / 2 - 0.0])
        self.at = {b: p + up for b, p in at.items()}
        for s in self.eyes:
            self.eyes[s] = tuple(x + up for x in self.eyes[s])
        self.all = self.all + up
        remap = np.full(len(v), -1)
        remap[used] = np.arange(len(used))
        self.v0, self.q0, w0 = v[used] + up, remap[body], w[used]
        V2, Q2, W2 = self.v0, self.q0, w0
        for i in range(2):
            V2, Q2, W2 = catmull(V2, Q2, W2)
            if not i:
                self.v1, self.q1 = V2, Q2
        self.v, self.q, self.w = V2, Q2, np.maximum(W2, 0) / np.maximum(W2, 0).sum(1, keepdims=True)
        self.n = normals(self.v, self.q)
        self.cloud = Cloud(self.v, self.n, 0.0035 * k)
        self._soft, self._plain, self._zones, self._used = {}, {}, {}, used

    CHILD = {'hips': 'spine', 'spine': 'spine2', 'spine2': 'chest', 'chest': 'neck', 'neck': 'head', 'clav': 'arm', 'arm': 'fore', 'fore': 'hand', 'thigh': 'shin', 'shin': 'foot', 'fing0': 'fing1'}

    def _fit(self, v, w, at, ix, to):
        """The body on the joints `to`: every bone moved, turned and stretched along itself onto the one it stands for."""
        out, done = np.zeros_like(v), {}
        for b, i in ix.items():
            stem, side = (b[:-2], b[-2:]) if b[-2:] in ('_L', '_R') else (b, '')
            c = self.CHILD.get(stem)
            c = c and (c + side if c + side in at else c)
            M = np.eye(3)
            if c:
                d, e = at[c] - at[b], to[c] - to[b]
                n = d / np.linalg.norm(d)
                M = turn(d, e) @ (np.eye(3) + (np.linalg.norm(e) / np.linalg.norm(d) - 1) * np.outer(n, n))
            done[b] = M, to[b] - M @ at[b]
            out += w[:, i:i + 1] * (v @ M.T + done[b][1])
        M, t = done['head']
        out = np.where(w.sum(1, keepdims=True) > 0.5, out, v @ M.T + t)
        return out, {b: np.array(to[b]) for b in at}

    def zone(self, p, name):
        """How much of `name` (see _zone) the skin nearest p is."""
        if name not in self._zones:
            V2, Q2, z = self.v0, self.q0, _zone(name)[self._used][:, None]
            for _ in range(2):
                V2, Q2, z = catmull(V2, Q2, z)
            self._zones[name] = z[:, 0]
        d, i = self.cloud.tree.query(p, k=4, workers=THREADS[0])
        w = 1 / (d + 2e-4) ** 2
        return (w * self._zones[name][i]).sum(1) / w.sum(1)

    def lids(self, p):
        """How far a point of the skin goes with the upper lid under it: 1 at the lashes, 0 at the crease. (left, right)."""
        if not hasattr(self, '_lash'):
            self._lash = {}
            for s, l in (('_L', 'l'), ('_R', 'r')):
                rows = sorted((self.all[np.unique(np.array(self.groups[f'helper-{l}-eyelashes-{k}']))] for k in (1, 2)), key=lambda v: v[:, 1].mean())
                self._lash[s] = [cKDTree(v) for v in rows]
        out = []
        for s in ('_L', '_R'):
            low, high = (t.query(p)[0] for t in self._lash[s])
            c = self.eyes[s][1]
            t = np.clip((0.0125 - high) / 0.0105, 0, 1) * np.clip((low - high) / 0.0016 + 0.5, 0, 1) * (p[:, 2] > c[2] - 0.004)
            out.append(t * t * (3 - 2 * t))
        return out

    def rig(self, grips=False, gaze=False):
        """gaze: eyes that turn and lids that close (src/render/gaze.ts)."""
        r = Rig()
        r.joint('root', None, (0, 0, 0))
        for b in self.bones:
            r.joint(b, self.parent[b] or 'root', self.at[b])
        if gaze:
            for n in ('eye', 'lid'):
                for s in ('_L', '_R'):
                    r.joint(n + s, 'head', self.eyes[s][1])
        if grips:  # what a fist closes round: where, the way its shaft lies (toward the thumb) and the way its edge faces
            r.fists = {}
            for s, sg in (('_L', 1), ('_R', -1)):
                h, k = self.at['hand' + s], self.at['fing0' + s]
                d = (k - h) / np.linalg.norm(k - h)
                up = self.at['index' + s] - self.at['pinky' + s]
                up = up - d * (up @ d)
                up /= np.linalg.norm(up)
                palm = np.cross(up, d) * sg
                shaft = up + d * 0.38
                shaft /= np.linalg.norm(shaft)
                edge = d - shaft * (d @ shaft)
                r.joint('grip' + s, 'hand' + s, h + (k - h) * 0.86 + palm * 0.030)
                r.fists[s[1]] = {'shaft': shaft.round(4).tolist(), 'edge': (edge / np.linalg.norm(edge)).round(4).tolist()}
                r.palm = getattr(r, 'palm', {}) | {s[1]: palm}
        return r

    def skin(self, grow=0.0):
        """The body as clay, `grow` metres outside its skin (a number, or fn(p) -> metres)."""
        c = (self.v.min(0) + self.v.max(0)) / 2
        g = grow if callable(grow) else (lambda p: grow)
        return Prim(lambda p: self.cloud(p) - g(p), c, np.linalg.norm(np.ptp(self.v, 0)) / 2 + 0.12)

    def plain(self, rounds=12):
        """The body with its small forms ironed out, as a Cloud: what a boot or a glove is built over."""
        if rounds not in self._plain:
            from drape import smooth_mesh
            v = smooth_mesh(self.v1, self.q1, rounds)
            self._plain[rounds] = Cloud(v, normals(v, self.q1), 0.009)
        return self._plain[rounds]

    def down(self, p, limb='arm'):
        """How far down an arm or a leg: 0 at the shoulder, 1 at the elbow, 2 at the wrist; -1 where it is another part of the body."""
        names = {'arm': ('arm', 'fore', 'hand', 'fing0', 'fing1', 'thumb'), 'leg': ('thigh', 'shin', 'foot', 'toe')}[limb]
        W, out = self.weights(p, self.bones), np.full(len(p), -1.0)
        for s in ('_L', '_R'):
            a, b, c = (self.at[n + s] for n in names[:3])
            u, w = ((p - a) @ (b - a)) / ((b - a) @ (b - a)), 1 + ((p - b) @ (c - b)) / ((c - b) @ (c - b))
            on = W[:, [self.bones.index(n + s) for n in names]].sum(1) > 0.5
            out = np.where(on, np.where(w > 1, w, np.minimum(u, 1)), out)
        return out

    def short(self, upto):
        """The same body with its arms ending `upto` down them (see down): what a garment with sleeves that long is cut on. A hand that hangs
        at a hip is no part of the trousers there."""
        return self._part(round(upto, 2), lambda dn: dn.max(1) < upto)

    def arms(self):
        """Its arms alone."""
        return self._part('arms', lambda dn: dn.min(1) > 0)

    def _part(self, key, faces):
        if key not in self.__dict__.setdefault('_short', {}):
            b = self._short[key] = copy.copy(self)
            b._soft, b._plain, b._zones, b._short = {}, {}, {}, {}
            for v, q, *more in (('v0', 'q0'), ('v1', 'q1'), ('v', 'q', 'w', 'n')):
                V, Q = getattr(self, v), getattr(self, q)
                Q = Q[faces(self.down(V)[Q])]
                used, at = np.unique(Q, return_inverse=True)
                setattr(b, v, V[used]), setattr(b, q, at.reshape(Q.shape))
                for x in more:
                    setattr(b, x, getattr(self, x)[used])
            b.cloud = Cloud(b.v, b.n, self.cloud.h)
        return self._short[key]

    def given(self, group):
        """(points, normals, quads) of one of the mesh's own extras: 'helper-upper-teeth', 'helper-l-eye', 'helper-tongue'."""
        q = np.array(self.groups[group])
        used, at = np.unique(q, return_inverse=True)
        v, q = self.all[used], at.reshape(q.shape)
        return v, normals(v, q), q

    def soft(self, rounds):
        """The weights after `rounds` of blurring along the skin: cloth rides over a joint more broadly than skin does."""
        if rounds not in self._soft:
            e = np.vstack([np.stack([self.q[:, i], self.q[:, (i + 1) % 4]], 1) for i in range(4)])
            n = len(self.v)
            A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
            A.data[:] = 1
            A = csr_matrix((1 / np.asarray(A.sum(1)).ravel(), (range(n), range(n)))) @ A
            w = self.w
            for _ in range(rounds):
                w = 0.4 * w + 0.6 * (A @ w)
            self._soft[rounds] = w
        return self._soft[rounds]

    def weights(self, p, names, rounds=0):
        d, i = self.cloud.tree.query(p, k=6, workers=THREADS[0])
        a = 1 / (d + 1e-4) ** 2
        w = np.einsum('ij,ijk->ik', a / a.sum(1, keepdims=True), self.soft(rounds)[i])
        out = np.zeros((len(p), len(names)))
        for j, b in enumerate(self.bones):
            out[:, names.index(b)] = w[:, j]
        return out


class Worn(Shell):
    """Clay that follows a Human: a form added on the bone 'skin' moves as the skin beneath it does (`under`: whose skin)."""

    def __init__(self, man, name, *a, follow=0, **k):
        super().__init__(name, *a, **k)
        self.man, self.follow, self.under = man, follow, man

    def attributes(self, p, bones):
        colour, W = super().attributes(p, [*bones, 'skin'])
        share = W[:, -1:]
        W = W[:, :-1]
        if share.max() > 1e-4:
            W = W + share * self.under.weights(p, list(bones), self.follow)
        return colour, W / W.sum(1, keepdims=True)


class Skin(Worn):
    """The skin itself, as the shell it already is, wherever keep(p) holds: nothing is carved, so a lip stays a lip. What lies
    under clothes is left out. relief(p) -> metres: wrinkles, puckers, scars."""

    def __init__(self, man, name, keep, colour, relief=None, tris=2000, **k):
        super().__init__(man, name, 0.004, tris, follow=0, **k)
        self.keeps, self.relief = keep, relief
        self.add(man.skin(relief or 0.0), colour, 'skin', 0)

    def attributes(self, p, bones):
        colour, W = super().attributes(p, bones)
        if 'lid_L' in bones:
            for t, s in zip(self.man.lids(p), ('_L', '_R')):
                W *= 1 - t[:, None]
                W[:, list(bones).index('lid' + s)] += t
        return colour, W

    def normal(self, p, h=None):
        n = self.man.cloud.near(p)[1]
        if self.relief:
            h = max(h or 0, 3e-4)
            a = np.stack([self.relief(p + h * e) - self.relief(p - h * e) for e in np.eye(3)], 1) / (2 * h)
            n = n - (a - (a * n).sum(1, keepdims=True) * n)
            n /= np.linalg.norm(n, axis=1, keepdims=True)
        return n, np.ones(len(p))

    def cloth(self):
        from mesh import _decimate
        m = self.man
        q = m.q[self.keeps(m.v[m.q].mean(1))]
        used, at = np.unique(q, return_inverse=True)
        v, t = _decimate(m.v[used], at.reshape(q.shape), self.tris)
        d, n = m.cloud.near(v)
        v = v - n * (d - (self.relief(v) if self.relief else 0))[:, None]
        n, _ = self.normal(v, 0.002)
        # inside a mouth or behind an ear the nearest skin may be the other side's: a corner keeps its own face's way
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        own = np.zeros_like(v)
        for i in range(3):
            np.add.at(own, t[:, i], fn)
        own /= np.maximum(np.linalg.norm(own, axis=1, keepdims=True), 1e-12)
        return v, np.where(((own * n).sum(1) < 0.3)[:, None], own, n), t
