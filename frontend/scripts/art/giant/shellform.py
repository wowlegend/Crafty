"""The plan's outline (src/missions/giant/plan.ts) for numpy: the same wander, the same points."""
import numpy as np


class Form:
    def __init__(self, plan):
        self.plan = plan
        self.profile, self.belly = np.array(plan['PROFILE']), np.array(plan['BELLY'])
        self.wide, self.long = plan['WIDE'], plan['LONG']

    def wander(self, a, r):
        k = np.clip((r - 6) / 8, 0, 1)
        return 1 + k * (0.030 * np.sin(3 * a + 0.7) + 0.022 * np.sin(5 * a + 2.1) + 0.012 * np.sin(9 * a + 4.0))

    def point(self, r, y, a):
        r, y, a = np.broadcast_arrays(np.asarray(r, float), np.asarray(y, float), np.asarray(a, float))
        w = r * self.wander(a, r)
        return np.stack([np.sin(a) * w * self.wide, y, np.cos(a) * w * self.long], -1)

    def height(self, r):
        p = self.profile[1:][::-1]
        return np.interp(r, p[:, 0], p[:, 1])

    def foot(self, r, a, lift=0.0):
        return self.point(r, self.height(r) + lift, a)

    def out(self, a):
        """Straight out of the outline at angle a, level."""
        e = 1e-3
        q = self.point(20, 0, np.asarray(a) + e) - self.point(20, 0, np.asarray(a) - e)
        n = np.stack([-q[..., 2], 0 * q[..., 0], q[..., 0]], -1) * -1
        n = np.stack([q[..., 2] * -1, 0 * q[..., 0], q[..., 0]], -1)
        p = self.point(20, 0, a)
        s = np.sign(np.einsum('...i,...i->...', n, p))
        return n * s[..., None] / np.linalg.norm(n, axis=-1, keepdims=True)


def along(points, n, power=1.0):
    """n points evenly spread along the polyline `points`, and how far along each lies."""
    p = np.asarray(points, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, p[:, i]) for i in range(p.shape[1])], -1), s


def rounded(points, n, soft):
    """The polyline as `along`, its corners eased over about `soft` metres."""
    from scipy.ndimage import gaussian_filter1d
    fine, s = along(points, 4000)
    k = soft / (s[-1] / 4000)
    out = gaussian_filter1d(fine, k, axis=0, mode='nearest')
    out[0], out[-1] = fine[0], fine[-1]
    return along(out, n)
