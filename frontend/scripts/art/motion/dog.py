"""A dog that goes where it is told: python3 dog.py makes the four-legged recordings (Dog_*.npz) that the beasts' moves are cut from.

It is the dog controller of AI4AnimationPy (Starke and others, CC BY-NC 4.0), a network that learned to move from motion capture of a real
dog. Told a speed and a posture ten times a second it gives the next half second of the dog's whole body, so it can be asked for what
nobody recorded: a rush from a stand, a spring from the ground, a hard stop. Its weights are read as plain numbers and run here with numpy;
none of its own code runs.
"""
import collections
import io
import pickle
import urllib.request
import zipfile

import numpy as np

from source import HOME

AT = 'https://huggingface.co/datasets/introvoyz041/ai4animationpy/resolve/main/data/Demos/'
POSTURES = ['Canter', 'Trot', 'Pace', 'Walk', 'Idle', 'Jump', 'Stand', 'Lie']    # its own names; Stand is up on its hind legs
CLIPS = {'stand': 'D1_001_KAN01_001', 'lie': 'D1_005_KAN01_001'}
STANDING = 1300     # the frame of `stand` where it stands square, which our beasts' rest poses are taken to be
FPS = 60
FLIP = np.diag([-1.0, 1, 1])     # its space has its left at -x


def fetch(name):
    path = HOME / 'dog' / name.split('/')[-1]
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(AT + name, path)
    return path


class Named:
    """Whatever object a file holds, as its fields and nothing else."""

    def __init__(self, *_, **__):
        pass

    def __setstate__(self, s):
        self.__dict__.update(s if isinstance(s, dict) else {'state': s})


def unpickled(raw, tensors=None):
    """What a pickle holds, with every class it names but numpy's arrays left as a Named: nothing in the file can run."""
    def tensor(numbers, at, size, stride, *_):
        return np.lib.stride_tricks.as_strided(numbers[at:], size, [s * 4 for s in stride]).copy()

    class Reader(pickle.Unpickler):
        def find_class(self, module, name):
            known = {'_rebuild_tensor_v2': tensor, '_rebuild_parameter': lambda t, *_: t, 'OrderedDict': collections.OrderedDict,
                     'ndarray': np.ndarray, 'dtype': np.dtype, '_reconstruct': np._core.multiarray._reconstruct, 'encode': lambda s, e: s.encode(e)}
            return known.get(name) or type(name, (Named,), {})

        def persistent_load(self, pid):
            return tensors(pid[2])
    return Reader(io.BytesIO(raw)).load()


def arrays(path):
    out = {}
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            f = io.BytesIO(z.read(n))
            v = np.lib.format.read_magic(f)
            shape, _, kind = (np.lib.format.read_array_header_1_0 if v == (1, 0) else np.lib.format.read_array_header_2_0)(f)
            if not kind.hasobject:
                out[n[:-4]] = np.frombuffer(f.read(), kind).reshape(shape)
    return out


def elu(x):
    return np.where(x > 0, x, np.expm1(np.minimum(x, 0)))


class Net:
    """Codebook matching: the input picks a mixture of learned codes, three rounds of cleaning settle it, and a decoder plays it out in time."""

    def __init__(self):
        z = zipfile.ZipFile(fetch('Locomotion/Quadruped/Network.pt'))
        at = next(n for n in z.namelist() if n.endswith('data.pkl'))
        parts = unpickled(z.read(at), lambda k: np.frombuffer(z.read(f'{at[:-8]}data/{k}'), '<f4'))._modules

        def layer(x):
            return x._parameters['weight'], x._parameters['bias']

        def stack(x):
            return [layer(x._modules['Layers']._modules[k]._modules['Layer']) for k in ('L1', 'L2', 'L3')]
        self.guess, self.clean = stack(parts['Estimator']), stack(parts['Denoiser'])
        self.play = []
        for k in ('L1', 'L2', 'L3'):
            q = parts['Decoder']._modules['Layers']._modules[k]._modules
            self.play.append((layer(q['FiLM']._modules['Scale']), layer(q['FiLM']._modules['Shift']), layer(q['Layer']._modules['Layer'])))
        self.x, self.y, t = (parts[k + 'Stats']._parameters['Norm'] for k in ('Input', 'Output', 'Time'))
        self.t = ((np.linspace(0, 0.5, 16) - t[0]) / t[1])[:, None]

    @staticmethod
    def codes(layers, x):
        for i, (w, b) in enumerate(layers):
            x = w @ x + b
            x = elu(x) if i < 2 else x
        x = np.exp(x.reshape(-1, 4) - x.reshape(-1, 4).max(1, keepdims=True))
        return (x / x.sum(1, keepdims=True)).ravel()

    def __call__(self, x):
        x = (x - self.x[0]) / self.x[1]
        z = self.codes(self.guess, x)
        for _ in range(3):
            z = self.codes(self.clean, np.r_[z, x])
        h = np.repeat(np.r_[z, x][None], 16, 0)
        for i, ((sw, sb), (hw, hb), (w, b)) in enumerate(self.play):
            h = ((self.t @ sw.T + sb) * h + self.t @ hw.T + hb) @ w.T + b
            h = elu(h) if i < 2 else h
        return h * self.y[1] + self.y[0]


def yaw(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


class Dog:
    def __init__(self, net, clip='stand', frame=STANDING):
        d = arrays(fetch(f'_ASSETS_/Quadruped/Motions/{CLIPS[clip]}.npz'))
        self.net, self.names, self.up = net, [str(b) for b in d['bone_names']], d['parent_indices']
        self.postures = {k: arrays(fetch(f'Locomotion/Quadruped/Guidances/{k}.npz'))['Positions'].astype(float) for k in POSTURES}
        self.p, _ = level(d['positions'][frame].astype(float))
        self.v = np.zeros_like(self.p)
        self.long = [np.linalg.norm(self.p[j] - self.p[self.up[j]]) for j in range(len(self.p))]
        self.root, self.a, self.t, self.told, self.now, self.was = np.zeros(3), 0.0, 0.0, -1.0, None, None

    def think(self, speed, turn, posture, steady):
        """The next half second, sixteen poses of it, if it goes at `speed` m/s turning `turn` rad/s. `steady` keeps to what it meant before."""
        R, ts = yaw(self.a), np.linspace(0, 0.5, 16)
        way = np.stack([np.sin(turn * ts), 0 * ts, np.cos(turn * ts)], 1)
        vel, g = way * speed, posture
        pos = np.cumsum(vel, 0) / 30 - vel[0] / 30
        if self.now and steady:
            w = self.now
            pos, vel = pos + ((w['root'] - self.root) @ R - pos) * steady, vel + (w['speed'] @ R - vel) * steady
            way, g = way + (np.stack([np.sin(w['a']), 0 * ts, np.cos(w['a'])], 1) @ R - way) * steady, g + (w['posture'][3] - g) * steady
            way /= np.linalg.norm(way, axis=1, keepdims=True)
        flat = [0, 2]
        y = self.net(np.concatenate([((self.p - self.root) @ R).ravel(), (self.v @ R).ravel(), pos[:, flat].ravel(), way[:, flat].ravel(), vel[:, flat].ravel(), g.ravel()]).astype(np.float32))
        n = len(self.names)
        step, P, Z, Y, V, _, G = np.split(y, np.cumsum([3, n * 3, n * 3, n * 3, n * 3, 4]), 1)
        gone = np.cumsum(np.r_[np.zeros((1, 3)), step[1:]], 0)
        a = self.a + np.radians(gone[:, 1])
        root = self.root + (gone * [1, 0, 1]) @ R.T
        T = np.stack([yaw(q) for q in a])

        def turned(v):
            return np.einsum('tij,tbj->tbi', T, v.reshape(16, -1, 3))
        self.was = self.now
        self.now = {'t': self.t, 'root': root, 'a': a, 'speed': turned(step * [30, 0, 30])[:, 0], 'P': turned(P) + root[:, None], 'V': turned(V), 'Z': turned(Z), 'Y': turned(Y), 'posture': G.reshape(16, -1, 3)}
        self.was = self.was or self.now

    def step(self, speed, turn, posture, steady):
        if self.t - self.told > 0.0999:
            self.told = self.t
            self.think(speed, turn, self.postures[posture], steady)
        self.t += 1 / FPS
        w = min(1.0, (self.t - self.told) * 10)

        def at(s, key):
            u = np.clip((self.t - s['t']) * 30, 0, 15)
            i = min(14, int(u))
            return s[key][i] * (i + 1 - u) + s[key][i + 1] * (u - i)
        self.root, self.a, self.v, P, Z, Y = (at(self.was, k) * (1 - w) + at(self.now, k) * w for k in ('root', 'a', 'V', 'P', 'Z', 'Y'))
        self.p = (self.p + self.v / FPS + P) / 2
        for j in range(1, len(self.p)):
            d = self.p[j] - self.p[self.up[j]]
            self.p[j] = self.p[self.up[j]] + d * self.long[j] / max(1e-9, np.linalg.norm(d))
        return self.p.copy(), turns(Z, Y)

    def go(self, *plan):
        """plan: (seconds, m/s, posture[, rad/s[, steady]]) one after the other. (places, turns) of every joint at each frame."""
        out = [self.step(s, *(more or [0])[:1], posture, more[1] if len(more) > 1 else 0) for secs, s, posture, *more in plan for _ in range(round(secs * FPS))]
        return np.stack([o[0] for o in out]), np.stack([o[1] for o in out])


def turns(z, y):
    z = z / np.linalg.norm(z, axis=-1, keepdims=True)
    x = np.cross(y, z)
    x /= np.linalg.norm(x, axis=-1, keepdims=True)
    return np.stack([x, np.cross(z, x), z], -1)


def level(p):
    """Stood at the origin, looking along +z; and the turn that took it there."""
    ahead = p[3] - p[0]
    R = yaw(np.arctan2(ahead[0], ahead[2]))
    return (p - p[0] * [1, 0, 1]) @ R, R


def recorded(clip, a, b, step=1):
    d = arrays(fetch(f'_ASSETS_/Quadruped/Motions/{CLIPS[clip]}.npz'))
    x, y, z, w = np.moveaxis(d['quaternions'][a:b:step].astype(float), -1, 0)
    Q = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(*x.shape, 3, 3)
    P = d['positions'][a:b:step].astype(float)
    _, R = level(P[0])
    return (P - P[0, 0] * [1, 0, 1]) @ R, R.T @ Q


def save(name, dog, P, Q, rest, standing):
    np.savez_compressed(HOME / f'Dog_{name}.npz', bones=np.array(dog.names), P=(P * [-1, 1, 1]).astype(np.float32), rest=(rest * [-1, 1, 1]).astype(np.float32),
                        R=(FLIP @ (Q @ np.swapaxes(standing, -1, -2)) @ FLIP).astype(np.float32))


if __name__ == '__main__':
    HOME.mkdir(parents=True, exist_ok=True)
    net = Net()
    dog = Dog(net)
    rest, standing = (x[0] for x in recorded('stand', STANDING, STANDING + 1))
    plans = {
        'Walk': ('stand', STANDING, [(2, 0.9, 'Walk', 0, 0.3), (4, 0.9, 'Walk', 0, 0.3)]),
        'Trot': ('stand', STANDING, [(5, 1.6, 'Trot', 0, 0)]),
        'Gallop': ('stand', STANDING, [(1, 3.0, 'Trot', 0, 0.15), (4, 8.0, 'Canter', 0, 0.15)]),
        'Leap': ('stand', STANDING, [(0.3, 0, 'Idle'), (0.65, 9.0, 'Canter'), (1.2, 0, 'Idle', 0, 0.2)]),
        'Rush': ('stand', STANDING, [(0.3, 0, 'Idle'), (0.5, 9.0, 'Jump'), (1.2, 0, 'Idle', 0, 0.2)]),
        'Rear': ('stand', STANDING, [(0.3, 0, 'Idle'), (1.2, 0, 'Stand'), (1.5, 0, 'Idle', 0, 0.2)]),
        'Spring': ('lie', 500, [(0.4, 0, 'Lie'), (0.6, 9.0, 'Canter'), (1.2, 0, 'Idle', 0, 0.2)]),
        'Lie': ('stand', STANDING, [(0.3, 0, 'Idle'), (2, 0, 'Lie', 0, 0.15)]),
        'Turn': ('stand', STANDING, [(0.2, 0, 'Idle'), (1.6, 0.6, 'Walk', 2.0)]),
    }
    for name, (clip, frame, plan) in plans.items():
        save(name, dog, *Dog(net, clip, frame).go(*plan), rest, standing)
        print(name)
    save('Idle', dog, *recorded('stand', 500, 1330), rest, standing)
