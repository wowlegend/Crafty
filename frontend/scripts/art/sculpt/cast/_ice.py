"""Ice that lives: what the frost creatures share. A material for clear ice (`matter.TABLE['ice']`), crystals shaded face by face
as if light ran inside them, and wet round eyes with lids that blink and glints that are light itself."""
import numpy as np
from scipy.spatial.transform import Rotation

import matter
from sdf import Prim, Shell, V, ball, both, cone, ell, noise, plane, srgb

DEEP_ICE, ICE, PALE_ICE, FROST = '#3FA2F0', '#6AD6FF', '#BDF3FF', '#F6FEFF'
LINER, PUPIL, GLINT = '#20294A', '#0B0D18', '#FFFFFF'


def _ice(S):
    p, k = S.p, S.k
    return k * (.0010 * noise(p, .030 * k, 201) - .0016 * matter.ridge(p, .11 * k, 202) * (noise(p, .09 * k, 203) > .0))


def _ice_tint(S, t):
    """Frost along the cracks, and clouds of it deep inside."""
    p, k = S.p, S.k
    crack = matter.ridge(p, .11 * k, 202) * (noise(p, .09 * k, 203) > .0)
    cloud = matter.smooth(.05, .7, matter.fbm(p, .13 * k, 3, 204))
    return t * (1 + (.55 * crack + .30 * cloud)[:, None] * [1.6, .9, .5])


matter.TABLE['ice'] = (_ice, .004, (.20, .34), 0.0, .06, (.8, .9, 1.0))
matter.TINTS['ice'] = _ice_tint
# An iris lies in the shade of a lid and its own gloss does the rest.
matter.TABLE['wet'] = (matter._smooth, .001, (.34, .36), 0.0, 0.0, (1, 1, 1))


class Ice(Shell):
    """Crystals. Each face takes its own share of the light, as a cut stone's does, whatever side the sun is on."""

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        n, _ = self.normal(p)
        f = .5 + .28 * (n @ V(-.45, .70, .30)) + .22 * np.sin(5.1 * n[:, 0] + 2.3 * n[:, 2] + 3.7 * n[:, 1])
        f = np.clip(f, 0, 1)[:, None]
        return np.clip(c * (.70 + .55 * f) + .14 * f ** 3, 0, 1), W

    def grow(self, bone, a, d, ln, w, turn=0.0, tip=.42, flat=1.0, base=DEEP_ICE, mid=ICE, end=FROST, k=.002, sink=.18, sym=False):
        """A crystal standing on `a` along d: dark at the root, clear in the middle, white at the point."""
        u = V(d) / np.linalg.norm(d)
        for s in ((1, -1) if sym else (1,)):
            M = V(s, 1, 1)
            b = bone[:-2] + '_R' if s < 0 and bone.endswith('_L') else bone
            aa, uu = V(a) * M, u * M
            self.add(crystal(aa - uu * ln * sink, uu, ln * (1 + sink), w, turn * s, tip, flat, worn=w * .05), mid, b, k)
            self.paint(ball(aa - uu * ln * .02, ln * .20 + w * .7), base, ln * .55)
            self.paint(ball(aa + uu * ln * .97, ln * .30), PALE_ICE if end == FROST else end, ln * .42)
            self.paint(ball(aa + uu * ln, ln * .12), end, ln * .22)
        return self


def crystal(a, d, ln, w, turn=0.0, tip=.42, flat=1.0, worn=.003):
    """Six unequal long sides, a little wider above the root, and a point cut askew. tip: how much of it is point. flat: how thin
    it is across."""
    a, d = V(a), V(d) / np.linalg.norm(d)
    x = np.cross(d, V(.31, .2, 1) if abs(d[2]) < .9 else V(1, .2, 0))
    x /= np.linalg.norm(x)
    y = np.cross(d, x)
    t = np.radians(turn)
    x, y = x * np.cos(t) + y * np.sin(t), y * np.cos(t) - x * np.sin(t)
    q = np.radians(np.arange(6) * 60 + [0, 9, -7, 4, -8, 6])
    out = np.outer(np.cos(q), x) + np.outer(np.sin(q), y)
    r = w * np.where(np.abs(np.sin(q)) > .5, flat, 1.0) * np.array([1, .93, 1.04, .96, 1.05, .92])
    body = out - d * .045
    top = out + d * (r / (ln * tip) * np.array([1.0, .80, 1.15, .90, 1.2, .85]))[:, None]  # each through the very end
    c, e = a + d * ln * .5, a + d * ln
    N = np.vstack([body, top, -d[None]])
    s = np.r_[(body * (a + out * r[:, None] - c)).sum(1), top @ (e - c), ln * .5]
    L = np.linalg.norm(N, axis=1)
    N, s = N / L[:, None], s / L

    def f(p):
        v = (p - c) @ N.T - s
        m = v.max(1)
        return m + worn * np.log(np.exp((v - m[:, None]) / worn).sum(1))
    return Prim(f, c, ln * .5 + w * 1.3)


def eyes(rig_at, e, r, R, iris, bright, deep, lid, H, lids=.30, slit=1.0, gaze=0.0, glint=1.0, bone='head', voxel=None, lid_ao=.4, lash=.10):
    """Both eyes, about `e` (the left one's middle) with radii r turned by R: [ball, glints, lids]. lids: how much of the eye they
    cover at rest. gaze: how far iris and pupil turn from the nose (negative: toward it). slit: the pupil's width over its height. Joints lid_L, lid_R sit at the eyes' middles."""
    e, r = V(e), V(r)
    vx = voxel or r.min() * .10
    o = Shell('eyes', vx, 620, 'face', ao=.25, edge=vx * .4, soft=.002)
    o.add(ell(e, r, R), LINER, bone, 0, sym=True)
    f = R @ V(0, 0, 1)
    out = e + f * r[2]
    P = lambda x, y, z=0: out + R @ (r * V(x, y, z))  # noqa: E731    on the eye's face, in its own half-widths
    o.paint(ell(P(gaze, -.03), R0(r, .88, .88, .8), R), iris, r[0] * .06, sym=True)
    o.paint(ell(P(gaze, .52), R0(r, .80, .50, .7), R), deep, r[0] * .55, .85, sym=True)
    o.paint(ell(P(gaze, -.62), R0(r, .56, .30, .6), R), bright, r[0] * .38, .95, sym=True)
    o.paint(ell(P(gaze, .0), R0(r, .56 * slit, .60, .8), R), PUPIL, r[0] * .05, sym=True)
    g = Shell('glints', vx * .8, 90, 'glow', ao=0, soft=.002)
    for s in (1, -1):  # both eyes catch the same light
        M = V(s, 1, 1)
        for x, y, q in ((.28, .36, .27), (-.32, -.40, .13)):
            z = np.sqrt(max(0, 1 - (x * s) ** 2 - y ** 2))
            c = e + R @ (r * V(x * s, y, z)) * .985
            g.add(ell(c * M, V(q, q * 1.1, q * .16) * r[0] * glint, R if s > 0 else mirror(R)), GLINT, bone, 0)
    li = Shell('lids', vx * 1.1, 360, 'body', ao=lid_ao, edge=vx, soft=.002)
    big = r * 1.10
    a = np.radians(shut_angle(lids) - 70)  # the lid's edge, up from straight ahead; the rest of the dome waits inside the brow
    li.add(both(ell(e, big, R), plane(e, R @ V(0, -np.cos(a), np.sin(a)))), lid, 'lid_L', 0)
    li.paint(plane(e + R @ V(0, np.cos(a), -np.sin(a)) * r[1] * lash, R @ V(0, np.cos(a), -np.sin(a))), LINER, r[1] * .06, sym=True)  # lashes
    li.ops += [(a, q.mirrored(), k, c, None if b is None else 'lid_R') for a, q, k, c, b in list(li.ops)]
    return [o, g, li]


def shut_angle(lids):
    """How far (degrees) lid_L and lid_R turn about X to shut an eye that is open to `lids`."""
    return np.degrees(np.arcsin(1 - 2 * lids)) + 70


def shut(p, R, lids, k):
    """Draw both lids of a pose down, k of the way (1: shut), each about its own eye's level."""
    a = Rotation.from_rotvec(R @ V(1, 0, 0) * np.radians(shut_angle(lids) * k)).as_matrix()
    M = np.diag([-1.0, 1, 1])
    p.R[p.rig.i('lid_L')], p.R[p.rig.i('lid_R')] = a, M @ a @ M


def R0(r, a, b, c):
    return V(r[0] * a, r[1] * b, r[2] * c)


def mirror(R):
    M = np.diag([-1.0, 1, 1])
    return M @ R @ M


def spots(scale, seed, size=.36, where=None):
    """The inside of scattered round spots about `scale` apart, for a coat."""
    def f(p):
        a, _ = matter.cells(p, scale, seed)
        d = (a - size) * scale
        return d if where is None else np.maximum(d, where(p))
    return Prim(f, (0, 0, 0), 99.0)


__all__ = ['DEEP_ICE', 'ICE', 'PALE_ICE', 'FROST', 'LINER', 'PUPIL', 'GLINT', 'Ice', 'crystal', 'eyes', 'shut', 'shut_angle', 'spots', 'cone', 'srgb']
