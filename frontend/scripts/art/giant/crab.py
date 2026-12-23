"""The crab under the island: legs, arms and claws as lofts, each in its own segment's frame (its joint at 0, +Y to the next
joint, +Z out and up), and the shell's rim, face and belly round the plan's outline. Everything is one material."""
import numpy as np
from scipy.interpolate import PchipInterpolator

from kit import D, Part, blur, cavity, cells, lin, mix, noise, normals, patch, ramp, step, unit

CORAL = [(0.0, '#4f0f0c'), (0.18, '#8c1d13'), (0.38, '#c5351c'), (0.56, '#e4512a'), (0.74, '#f27a3c'), (0.9, '#f9a866'), (1.0, '#fbd09a')]
CREAM = [(0.0, '#a8683f'), (0.35, '#dca873'), (0.7, '#f3d9b0'), (1.0, '#fdf1da')]
IVORY, HORN = '#fbf0d8', '#2a1310'


# ------------------------------------------------------------------------------------------------------------------ paint

def paint(P, N, scale, out, dark=None, cream=None, horn=None, ivory=None, moss=0.6, seed=0, crust=0.5, knobs=1.0, wet=1.0, wrap=True, still=0.0):
    """Wet crab shell over fine points: (colour, relief in metres, roughness). `out` is 1 on the side that faces the sky and
    -1 beneath; `dark` the soft joints, `cream` the belly, `horn` black tips, `ivory` the teeth, each 0..1; `scale` is a texel in
    metres."""
    Q = P + np.array([seed * 13.7, seed * 7.1, seed * 3.3])
    zero = np.zeros(P.shape[:2], np.float32)
    dark, cream, horn, ivory = (zero if m is None else m for m in (dark, cream, horn, ivory))
    warp = np.stack([noise(Q, 2.2, 2, 5), noise(Q, 2.2, 2, 6), noise(Q, 2.2, 2, 7)], -1)
    W = Q + warp * 0.9
    big, mid, fine = noise(W, 4.2, 3, 1), noise(W, 1.3, 4, 2), noise(Q, 0.28, 3, 3)
    soft = np.clip(dark + horn + ivory, 0, 1)
    up = np.clip(out, -1, 1)

    # Knobs: a scatter of round tubercles, thick on the back, few beneath, each its own size.
    f, _, k = cells(W * 0.6 + Q * 0.4, 0.62, 11)
    size = 0.16 + 0.26 * k
    on = step(0.35, 0.6, k + 0.35 * up + 0.2 * mid - 0.25) * (1 - soft) * (1 - 0.75 * cream) * knobs
    q = np.clip(f / size, 0, 1)
    knob = (1 - q * q) ** 1.5 * on
    f2, _, k2 = cells(Q, 0.235, 12)
    q2 = np.clip(f2 / (0.2 + 0.2 * k2), 0, 1)
    grain = (1 - q2 * q2) * step(-0.5, 0.4, up + 0.8 * mid) * (1 - soft) * knobs
    f3, _, k3 = cells(Q, 0.11, 13)
    pit = step(0.34, 0.05, f3) * step(0.45, 0.7, k3) * (1 - ivory)
    # A net of paler lines under the glaze, as real crabs have.
    a, b, c = cells(W, 1.5, 14)
    net = step(0.16, 0.0, b - a)

    relief = 0.085 * knob * (0.6 + size) + 0.028 * grain - 0.012 * pit + 0.03 * mid * (1 - soft) + 0.006 * fine
    tone = 0.5 + 0.17 * up + 0.22 * big + 0.13 * mid + 0.05 * fine + 0.16 * net * (1 - np.abs(big)) - 0.05
    tone = tone + 0.09 * noise(Q, 0.10, 2, 15) * (1 - soft) + 0.26 * knob + 0.09 * grain - 0.13 * pit - 0.10 * on * step(0.75, 1.0, q) * step(1.35, 1.0, f / size)
    col = ramp(np.clip(tone, 0.03, 0.97), CORAL)
    under = np.clip(cream, 0, 1)
    # Beneath, the shell is pale, but freckled, cracked into scales and stained where it rubs.
    fs, fs2, ks = cells(W, 0.85, 16)
    scale_line = np.exp(-((fs2 - fs) / 0.07) ** 2) * step(-0.1, 0.4, mid + 0.3 * big)
    fr, _, kr = cells(Q, 0.17, 17)
    freckle = step(0.30, 0.16, fr) * step(0.35, 0.7, kr + 0.5 * mid)
    pale = 0.60 + 0.30 * mid + 0.24 * big + 0.12 * fine - 0.2 * pit + 0.12 * (ks - 0.5) - 0.34 * scale_line
    pale = ramp(np.clip(pale, 0, 1), CREAM)
    pale = mix(pale, lin('#d9532e'), 0.65 * freckle)
    pale = mix(pale, lin('#e8703c'), 0.55 * step(0.0, 0.7, noise(W, 1.9, 4, 18) + 0.1))
    relief = relief + under * (0.035 * (ks - 0.5) - 0.035 * scale_line - 0.010 * freckle)
    col = mix(col, pale, under)
    # The rose where cream meets coral.
    col = mix(col, lin('#f08a52'), 0.75 * (under * (1 - under) * 4) ** 0.8)
    rough = 0.36 + 0.1 * mid + 0.08 * fine - 0.05 * knob + 0.12 * under
    # Joints: a soft dark skin in folds.
    fold = np.sin((P[..., 1] + 0.22 * mid) * 11.0)
    col = mix(col, ramp(np.clip(0.20 + 0.07 * fold + 0.16 * mid + 0.06 * fine, 0, 1), [(0, '#2e0a09'), (0.3, '#6d1a12'), (1, '#a63a20')]), dark)
    relief = relief + dark * 0.02 * fold
    rough = mix(rough, 0.45, dark)
    grain_l = noise(Q * np.array([1, 0.16, 1]), 0.14, 3, 21)
    col = mix(col, mix(lin(HORN), lin('#6b3a24'), np.clip(0.35 + 0.8 * grain_l, 0, 1)), horn)
    col = mix(col, ramp(np.clip(0.75 + 0.2 * mid + 0.15 * grain_l, 0, 1), [(0, '#c99a66'), (0.5, '#efd9b2'), (1, IVORY)]), ivory)
    relief = relief + (horn + ivory) * 0.008 * grain_l
    rough = mix(rough, 0.24, np.clip(horn + ivory, 0, 1))
    # Worn, paler where it stands proud; deep and dark where it is sunk.
    cav = cavity(relief, [0.10 / scale, 0.3 / scale], wrap)
    col = col * (1 + np.clip(-cav * 9, -0.45, 0.35))[..., None]
    # Salt: a dry bloom in the hollows and in tide lines.
    s = noise(Q, 1.7, 5, 31, 0.6)
    salt = step(0.20, 0.62, s + 6 * np.clip(cav, 0, 0.05) + 0.12 * up) * 0.55 * crust * (1 - 0.5 * under) * step(-0.25, 0.35, noise(Q, 0.13, 2, 32) + s * 0.6)
    col = mix(col, lin('#f4e6d2'), salt)
    rough = mix(rough, 0.8, salt)
    # Sea moss on what faces the sky.
    m = noise(W, 2.6, 4, 41, 0.6)
    tuft = noise(Q, 0.09, 2, 42)
    green = step(0.24, 0.46, m + 0.32 * up - 0.22 + 0.10 * tuft + 3 * np.clip(cav, -0.02, 0.06)) * moss * (1 - np.clip(soft * 1.5, 0, 1)) * (1 - under)
    col = mix(col, ramp(np.clip(0.5 + 0.6 * tuft + 0.35 * mid, 0, 1), [(0, '#2f4a12'), (0.4, '#5c8a1f'), (0.75, '#8bb52f'), (1, '#c3d95a')]), green)
    relief = relief + green * (0.05 + 0.035 * tuft)
    rough = mix(rough, 0.92, green)
    # Barnacles in families: little ribbed cones with a dark mouth.
    r = 0.52
    f, g, k = cells(Q, r, 51, 0.7)
    home = step(0.30, 0.42, noise(Q, 3.1, 2, 52) + 0.1 * k) * crust * (1 - np.clip(soft * 2, 0, 1)) * (1 - green)
    R = 0.24 + 0.2 * k
    q = f / R
    ang = noise(Q, 0.05, 1, 53)
    cone = np.where(q < 1, step(1.0, 0.45, q), 0) * (home > 0.4)
    mouth = step(0.36, 0.26, q) * (home > 0.4)
    relief = relief + 0.13 * cone * (0.5 + k) - 0.10 * mouth + 0.012 * cone * ang
    col = mix(col, ramp(np.clip(0.55 + 0.35 * ang + 0.3 * (1 - q) + 0.2 * fine, 0, 1), [(0, '#8d7c66'), (0.5, '#cfc2ab'), (1, '#f6eedd')]), np.clip(cone * 3, 0, 1))
    col = mix(col, lin('#2b1a17'), mouth)
    rough = mix(rough, 0.85, np.clip(cone * 3, 0, 1))
    return np.clip(col, 0, 1), relief, np.clip(mix(0.7, rough, wet), 0.16, 1)


# ------------------------------------------------------------------------------------------------------------------ lofts

class Loft:
    """A closed tube along y: `keys` = [y, half x, half z out, half z in, middle's z, squareness], smooth between, and round at
    the ends. The seam runs down the inner side."""

    def __init__(self, keys, H, W, start=0.0, flat=None):
        K = np.array(keys, float)
        d = np.concatenate([[0], np.cumsum(np.hypot(np.hypot(np.diff(K[:, 0]), np.diff(K[:, 2] + K[:, 4])), np.diff(K[:, 1])) + 1e-3)])
        s = np.linspace(0, d[-1], H)
        y, a, b, c, z, n = (PchipInterpolator(d, K[:, i])(s) for i in range(6))
        self.y, self.H, self.W, self.long = y, H, W, d[-1]
        th = np.linspace(-np.pi, np.pi, W)
        self.th = th
        S, C = np.sin(th)[None], np.cos(th)[None]
        half = np.where(C > 0, b[:, None], c[:, None])
        e = n[:, None]
        half, side = np.maximum(half, 1e-3), np.maximum(a[:, None], 1e-3)
        r = (np.abs(S / side) ** e + np.abs(C / half) ** e) ** (-1 / e)
        # The spine leans with its middle's line.
        dz = np.gradient(z) / np.maximum(np.gradient(y), 1e-4)
        from scipy.ndimage import gaussian_filter1d
        dz = gaussian_filter1d(np.clip(dz, -0.8, 0.8) * 0.6 * (np.gradient(y) > 1e-4), H / 28)
        k = np.sqrt(1 + dz ** 2)
        self.P = np.stack([r * S, y[:, None] - r * C * (dz / k)[:, None], z[:, None] + r * C / k[:, None]], -1)
        self.out = np.broadcast_to(C, (H, W))
        self.a, self.b = a, b
        self.dir = unit(self.P - np.stack([0 * y, y, z], -1)[:, None])

    def push(self, d):
        self.P = self.P + self.dir * d[..., None]
        return self

    def bump(self, y, th, r, h, sharp=1.5):
        """A blunt cone of radius r and height h at (y, angle in degrees); returns its mask."""
        i, j = int(np.argmin(np.abs(self.y - y))), int(np.argmin(np.abs(self.th - th * D)))
        c = self.P[i, j]
        q = np.clip(np.linalg.norm(self.P - c, axis=-1) / r, 0, 1)
        m = (1 - q ** 2) ** sharp
        self.push(m * h)
        return m

    def close(self):
        """The seam's two columns, made one again after pushing."""
        m = (self.P[:, 0] + self.P[:, -1]) / 2
        self.P[:, 0] = self.P[:, -1] = m


def ball_keys(r, to=0.13, n=4, whole=False):
    """The ball a segment turns on, up to where its shell begins."""
    if whole:
        return [[r * np.sin(t), r * np.cos(t), r * np.cos(t), r * np.cos(t), 0, 2] for t in np.linspace(-np.pi / 2 + 0.02, np.arcsin(to), n + 4)]
    a = np.linspace(-0.9, np.arcsin(to), n)  # its far side is always inside the segment before
    return [[-r * 0.72, 0.02, 0.02, 0.02, 0, 2]] + [[r * np.sin(t), r * np.cos(t), r * np.cos(t), r * np.cos(t), 0, 2] for t in a]


def limb(atlas, key, lo, density, rows, cols, seed, collar, end, marks=(), cream=0.55, tip=None, ivory=None, **kw):
    """Paint one loft and cut its mesh: rows, cols are how many the mesh keeps."""
    H, W = lo.H, lo.W
    lo.close()
    P = lo.P
    y = P[..., 1]
    N = normals(P)
    Q = P + seed * 5.0
    n1 = noise(Q, 1.6, 3, 61)
    dark = 1 - step(collar - 0.12, collar + 0.22, lo.y[:, None] + 0.10 * n1)
    dark = np.maximum(dark, step(end - 0.05, end + 0.25, lo.y[:, None] + 0.05 * n1))
    for g in marks:
        dark = np.maximum(dark, np.exp(-((lo.y[:, None] + 0.05 * n1 - g) / 0.28) ** 2))
    near = np.exp(-np.maximum(lo.y - collar, 0) / 1.1)[:, None] + np.exp(-np.maximum(end - lo.y, 0) / 1.1)[:, None]
    for g in marks:
        near = near + np.exp(-np.abs(lo.y - g) / 0.7)[:, None]
    belly = step(-0.42, -1.04, lo.out + 0.24 * n1 + 0.05 * noise(Q, 0.4, 2, 62)) * cream / 0.55 * 0.9
    belly = np.clip(belly, 0, 1) * (1 - np.clip(near, 0, 1) * 0.8)
    horn = None if tip is None else step(tip[0], tip[1], lo.y[:, None] + 0.5 * n1)
    color, relief, rough = paint(P, N, lo.long / H, lo.out, dark=np.clip(dark, 0, 1), cream=belly, horn=horn if tip and tip[2] == 'horn' else None,
                                 ivory=np.clip((0 if ivory is None else ivory) + (horn if tip and tip[2] == 'ivory' else 0), 0, 1), seed=seed, **kw)
    # Deep red toward the joints.
    color = color * mix(1.0, np.array([0.62, 0.38, 0.36]), np.clip(near, 0, 1) * 0.75 * (1 - np.clip(dark, 0, 1)))
    ao = np.clip(1 - 5 * np.clip(cavity(relief, [0.12 * H / lo.long, 0.4 * H / lo.long], True), 0, 1), 0.35, 1) * (1 - 0.35 * np.clip(dark, 0, 1))
    r = np.linspace(0, H - 1, rows).round() if np.isscalar(rows) else rows
    c = np.linspace(0, W - 1, cols + 1).round()
    return patch(atlas, key, P, r, c, relief, color.astype(np.float32), ao, rough, wrap=True, name=key, bone=key, smooth=(H / 160, W / 90))


def limbs(atlas, q, only=None):
    """Every limb part. `q` scales the fine grids, 1 for the real thing."""
    S = lambda n: int(n * q)
    parts = []

    def make(key, keys, size, **kw):
        if only and key not in only:
            return
        rx = atlas.at[key]
        lo = Loft(keys, rx[3], rx[2])
        shape = kw.pop('shape', None)
        ivory = shape(lo) if shape else None
        parts.append(limb(atlas, key, lo, None, ivory=ivory, **kw))

    def ridge(lo, th, wide, high, y0, y1, teeth=0, each=1.2):
        g = np.exp(-((np.angle(np.exp(1j * (lo.th - th * D)))) / wide) ** 2)[None]
        env = step(y0, y0 + 0.8, lo.y) * step(y1, y1 - 0.8, lo.y)
        saw = 1 + teeth * (np.abs(((lo.y / each) % 1) - 0.5) * 2 - 0.5)
        lo.push(g * (env * saw * high)[:, None])

    thorns = {}

    def spines(lo, key, seed, at, size):
        """Swellings down both edges, no two alike, each to carry a thorn."""
        rng = np.random.default_rng(seed)
        spots = []
        for s in (1, -1):
            for y, th in at:
                k = rng.uniform(0.6, 1.25) * size
                yy, tt = y + rng.uniform(-0.3, 0.3), s * (th + rng.uniform(-9, 9))
                lo.bump(yy, tt, 0.55 + 0.75 * k, 0.40 * k, 2.0)
                spots.append((yy, tt, k))
        thorns[key] = (lo, spots)

    def leg_up(lo):
        ridge(lo, 0, 0.30, 0.42, 1.9, 12.0, 0.9, 1.25)
        ridge(lo, 62, 0.22, 0.14, 2.2, 11.8, 0.7, 0.8)
        ridge(lo, -62, 0.22, 0.14, 2.2, 11.8, 0.7, 0.8)
        lo.push(0.10 * noise(lo.P, 3.0, 2, 71))
    make('leg_upper', ball_keys(1.72, whole=True) + [[0.30, 1.62, 1.64, 1.62, 0, 2], [0.42, 1.80, 1.92, 1.84, 0, 2.1], [1.5, 1.82, 2.05, 1.9, 0, 2.2], [4.2, 1.86, 2.35, 2.1, 0.05, 2.2], [8.2, 1.78, 2.42, 2.0, 0.1, 2.2],
         [11.0, 1.62, 2.1, 1.8, 0.05, 2.2], [12.35, 1.80, 2.2, 1.95, 0, 2.2], [12.85, 1.78, 2.1, 1.9, 0, 2.2], [12.98, 1.5, 1.7, 1.6, 0, 2.1], [12.85, 0.02, 0.02, 0.02, 0, 2]],
         (13, 9), rows=26, cols=16, seed=1, collar=0.36, end=12.92, shape=leg_up)

    def leg_low(lo):
        ridge(lo, 0, 0.30, 0.30, 1.8, 4.3, 0.6, 0.9)
        ridge(lo, 0, 0.30, 0.26, 5.0, 12.0, 0.9, 1.1)
        ridge(lo, 180, 0.35, 0.18, 5.0, 12.0, 1.2, 0.7)
        ridge(lo, 70, 0.22, 0.10, 5.0, 18.0, 0.0)
        ridge(lo, -70, 0.22, 0.10, 5.0, 18.0, 0.0)
        lo.push(0.07 * noise(lo.P, 2.4, 2, 72))
    make('leg_lower', ball_keys(1.62) + [[0.28, 1.52, 1.54, 1.52, 0, 2], [0.40, 1.70, 1.84, 1.72, 0, 2.1], [2.8, 1.74, 2.15, 1.8, 0.08, 2.2], [4.1, 1.52, 1.85, 1.6, 0.12, 2.2], [4.55, 1.18, 1.35, 1.25, 0.15, 2], [5.0, 1.46, 1.75, 1.5, 0.18, 2.2],
         [8.5, 1.32, 1.6, 1.32, 0.34, 2.2], [11.4, 1.08, 1.32, 1.1, 0.36, 2.2], [12.1, 1.08, 1.3, 1.1, 0.34, 2.2], [12.45, 0.8, 0.92, 0.84, 0.33, 2], [12.85, 0.98, 1.16, 1.0, 0.33, 2.1], [15.2, 0.68, 0.82, 0.7, 0.30, 2],
         [17.2, 0.4, 0.5, 0.42, 0.18, 2], [18.4, 0.2, 0.24, 0.2, 0.06, 2], [19.0, 0.02, 0.02, 0.02, 0, 2]],
         (19, 7), rows=38, cols=14, seed=2, collar=0.34, end=99, marks=(4.55, 12.45), tip=(14.6, 17.0, 'horn'), shape=leg_low, moss=0.35, crust=0.8)

    def arm_up(lo):
        spines(lo, 'arm_upper', 31, ((3.2, 74), (4.9, 80), (6.4, 72), (8.0, 82), (9.3, 74)), 0.7)
        lo.push(0.12 * noise(lo.P, 3.4, 2, 73))
    make('arm_upper', ball_keys(1.72, whole=True) + [[0.30, 1.64, 1.66, 1.64, 0, 2], [0.46, 1.86, 1.94, 1.88, 0, 2.2], [2.4, 2.20, 2.30, 2.24, 0, 2.4], [5.5, 2.5, 2.65, 2.5, 0, 2.6], [8.8, 2.65, 2.85, 2.6, 0, 2.6], [10.1, 2.72, 2.9, 2.65, 0, 2.5], [10.8, 2.64, 2.78, 2.58, 0, 2.4], [10.97, 2.25, 2.35, 2.2, 0, 2.2], [10.8, 0.02, 0.02, 0.02, 0, 2]],
         (11, 14), rows=26, cols=22, seed=3, collar=0.38, end=10.88, shape=arm_up)

    def fore(lo):
        spines(lo, 'arm_fore', 32, ((2.3, 84), (3.7, 78), (5.3, 88), (7.1, 80), (8.6, 90), (10.0, 80), (11.2, 86)), 0.95)
        lo.push(0.14 * noise(lo.P, 3.6, 2, 74))
    make('arm_fore', ball_keys(2.3) + [[0.38, 2.20, 2.24, 2.22, 0, 2], [0.55, 2.48, 2.60, 2.5, 0, 2.3], [2.6, 2.75, 2.85, 2.75, 0, 2.7], [5.5, 3.0, 3.1, 3.0, 0, 3.0], [9.0, 2.95, 3.1, 3.0, 0, 3.0], [11.3, 2.5, 2.7, 2.6, 0, 2.7], [12.2, 2.45, 2.6, 2.55, 0, 2.5], [12.8, 2.38, 2.52, 2.46, 0, 2.4], [12.96, 2.0, 2.1, 2.0, 0, 2.2], [12.8, 0.02, 0.02, 0.02, 0, 2]],
         (13, 17), rows=30, cols=24, seed=4, collar=0.47, end=12.88, shape=fore)

    def claw(lo):
        ivory = np.zeros((lo.H, lo.W))
        for i, (y, r) in enumerate(((7.15, 0.62), (8.0, 0.66), (8.8, 0.58), (9.5, 0.50), (10.1, 0.42), (10.65, 0.36), (11.15, 0.3))):
            ivory = np.maximum(ivory, lo.bump(y, 179.9, r, 0.62 * r, 0.8) ** 0.5)
        lo.close()
        for s in (1, -1):  # knuckles over the thumb's hinge
            lo.bump(5.3, s * 128, 1.5, 0.35, 1.2)
            for y, th, r, h in ((3.0, 60, 0.8, 0.3), (4.4, 66, 0.9, 0.38), (5.9, 70, 0.9, 0.36), (7.2, 72, 0.75, 0.26)):
                lo.bump(y, s * th, r, h, 1.6)
        lo.push(0.14 * noise(lo.P, 3.8, 2, 75))
        return step(0.35, 0.75, ivory)
    make('arm_claw', ball_keys(2.0) + [[0.34, 1.92, 1.95, 1.93, 0, 2], [0.48, 2.16, 2.36, 2.30, 0, 2.2], [2.0, 2.24, 2.95, 2.9, 0.0, 2.2], [4.0, 2.3, 3.55, 3.4, 0.05, 2.2], [5.2, 2.28, 3.35, 3.1, 0.3, 2.2], [6.2, 2.1, 2.7, 2.6, 0.85, 2.2], [7.1, 1.82, 1.9, 1.85, 1.5, 2.2],
         [8.2, 1.55, 1.55, 1.45, 1.8, 2.2], [9.6, 1.22, 1.3, 1.25, 1.68, 2.1], [10.8, 0.9, 0.98, 0.95, 1.22, 2], [11.8, 0.5, 0.56, 0.55, 0.62, 2], [12.35, 0.2, 0.22, 0.22, 0.15, 2], [12.5, 0.02, 0.02, 0.02, 0.0, 2]],
         (15, 20), rows=46, cols=28, seed=5, collar=0.41, end=99, tip=(9.4, 11.6, 'ivory'), shape=claw, moss=0.75)

    def thumb(lo):
        ivory = np.zeros((lo.H, lo.W))
        for y, r in ((1.9, 0.5), (2.65, 0.6), (3.4, 0.56), (4.1, 0.48), (4.7, 0.4), (5.2, 0.32)):
            ivory = np.maximum(ivory, lo.bump(y, 0, r, 0.6 * r, 0.8) ** 0.5)
        for s in (1, -1):
            for y, th, r, h in ((1.4, 150, 0.7, 0.3), (2.8, 150, 0.7, 0.3), (4.1, 150, 0.55, 0.22)):
                lo.bump(y, s * th, r, h, 1.6)
        lo.push(0.08 * noise(lo.P, 2.6, 2, 76))
        return step(0.35, 0.75, ivory)
    make('arm_thumb', ball_keys(1.42) + [[0.75, 1.38, 1.38, 1.42, -0.05, 2.1], [1.9, 1.32, 1.32, 1.38, -0.22, 2.2], [3.1, 1.12, 1.15, 1.2, -0.12, 2.2], [4.4, 0.86, 0.88, 0.95, 0.38, 2.1], [5.5, 0.58, 0.58, 0.64, 1.05, 2], [6.4, 0.3, 0.32, 0.34, 1.68, 2], [6.85, 0.12, 0.12, 0.13, 2.0, 2], [6.98, 0.02, 0.02, 0.02, 2.1, 2]],
         (8, 9), rows=32, cols=20, seed=6, collar=0.6, end=99, tip=(3.6, 5.6, 'ivory'), shape=thumb)
    # One thorn, bent a little toward the claw, set on every swelling.
    if thorns:
        _, _, W, H = atlas.at['thorn']
        lo = Loft([[-0.25, 0.5, 0.5, 0.5, 0, 2], [0.0, 0.42, 0.42, 0.42, 0, 2], [0.35, 0.27, 0.27, 0.27, 0.02, 2], [0.75, 0.12, 0.12, 0.12, 0.10, 2], [1.05, 0.01, 0.01, 0.01, 0.20, 2]], H, W)
        one = limb(atlas, 'thorn', lo, None, 7, 8, 14, -1, 99, cream=0.0, tip=(0.38, 0.72, 'ivory'), moss=0.0, crust=0.0, knobs=0.3)
        for key, (body, spots) in thorns.items():
            N = normals(body.P)
            rows = []
            for y, th, k in spots:
                i, j = int(np.argmin(np.abs(body.y - y))), int(np.argmin(np.abs(body.th - th * D)))
                up = unit(N[i, j] + np.array([0, 0.25, 0.1]))
                z = unit(np.array([0, 1.0, 0]) - up * up[1])
                R = np.stack([np.cross(up, z), up, z], -1)
                pitch = np.arcsin(np.clip(-R[1, 2], -1, 1))
                rows.append([*(body.P[i, j] - up * 0.05), np.arctan2(R[0, 2], R[2, 2]), pitch, np.arctan2(R[1, 0], R[1, 1]), k, k * 1.15, k, 1, 1, 1])
            parts.append(Part('thorn', 'chitin', key, one.v, one.n, one.uv, one.t, at=rows))
    return parts


#            the atlas share of each limb: along, around, metres
SIZES = {'leg_upper': (15, 11.5), 'leg_lower': (20.5, 8.8), 'arm_upper': (13, 15), 'arm_fore': (15, 18), 'arm_claw': (16, 19), 'arm_thumb': (9.2, 9)}


def want(atlas, density):
    for k, (l, r) in SIZES.items():
        atlas.want(k, r * density, l * density)
    atlas.want('thorn', 2.2 * density, 1.6 * density)


def spill(P, down, color, relief, rough):
    """The beach running over the shell's edge: `down` is metres below it."""
    n = 0.34 + 0.55 * np.clip(noise(P, 1.7, 3, 91) + 0.1, 0, 1) + 0.20 * noise(P, 0.35, 2, 92) + 0.05 * noise(P, 0.08, 1, 93)
    t = step(0.03, -0.03, down - n)
    grain = noise(P, 0.06, 2, 94)
    sand = ramp(np.clip(0.60 + 0.12 * grain + 0.25 * noise(P, 0.8, 2, 95) - 0.35 * step(0.35, 0.0, n - down), 0, 1), [(0, '#a87a45'), (0.4, '#dcb67a'), (0.8, '#f6e0b0'), (1, '#fff3d6')])
    under = step(0.22, 0.0, down - n) * (1 - t)
    return mix(color * (1 - 0.4 * under)[..., None], sand, t), relief + 0.07 * t, mix(rough, 0.9, t)


# ------------------------------------------------------------------------------------------------- rim, belly, face, mouth

RIM_FROM, RIM_SPAN, RIM_TIMES = 33, 42, 7     # degrees: the rim's picture goes round seven times, the face takes the rest
BELLY_TIMES = 8
RIM_LINE = [(27.12, 0.06), (27.25, -0.35), (27.0, -0.95), (25.6, -2.2), (22.6, -3.05), (19.0, -4.0), (18.2, -4.06)]
BELLY_LINE = [(19.4, -3.88), (19.0, -4.0), (14.5, -4.55), (10.0, -5.0), (5.0, -5.25), (0.02, -5.4)]


def want_body(atlas, density):
    atlas.want('rim', 20 * density, 11.5 * density)
    atlas.want('belly', 13 * density, 14 * density)
    atlas.want('face', 33 * density, 12.5 * density)
    atlas.want('jaw', 5.6 * density, 4.4 * density)
    atlas.want('palp', 2.4 * density, 3.4 * density)
    atlas.want('whip', 0.9 * density, 9 * density)
    atlas.want('lid', 6.0 * density, 3.2 * density)
    atlas.want('socket', 8.0 * density, 2.6 * density)


def ring(atlas, key, form, line, span, times, start, shape, marks, rows, cols, seed, soft, smooth, cream, dark, sandy=False):
    """A picture that goes `times` round the body: painted once on a plain arc, cut to the outline's own wander everywhere."""
    _, _, W, H = atlas.at[key]
    prof, s = __import__('shellform').rounded(line, H, soft)
    a = np.linspace(0, span * D, W)
    mid = lambda ang: np.stack([np.sin(ang) * prof[:, :1] * form.wide, np.broadcast_to(prof[:, 1:], (H, np.shape(ang)[-1])), np.cos(ang) * prof[:, :1] * form.long], -1)
    u = np.linspace(0, 1, W)[None]
    push, lines = shape(u, s[:, None], prof)
    P0 = mid(a[None] + 0.0)
    N0 = normals(P0[:, ::-1])[:, ::-1]  # outward: the columns go round leftward seen from outside
    P = P0 + N0 * push[..., None]
    # Noise that meets itself at the arc's ends: walked on a circle.
    round_ = np.broadcast_to(u, (H, W)) * 2 * np.pi
    wide = W / 2 / np.pi * (s[-1] / H)
    c = np.stack([np.cos(round_) * wide, np.broadcast_to(s[:, None], (H, W)), np.sin(round_) * wide], -1)
    color, relief, rough = paint(c, N0, s[-1] / H, marks(u, s[:, None], prof), dark=np.clip(lines + dark(u, s[:, None]), 0, 1), cream=cream(u, s[:, None], prof), seed=seed, moss=0.25, crust=0.9)
    color = color * (1 - 0.45 * np.clip(blur(lines, (0.25 * H / s[-1],) * 2, True), 0, 1))[..., None]
    if sandy:
        color, relief, rough = spill(c, np.broadcast_to(s[:, None], (H, W)) - 0.05, color, relief, rough)
    ao = np.clip(1 - 4 * np.clip(cavity(push + relief, [0.15 * H / s[-1], 0.5 * H / s[-1]], True), 0, 1), 0.3, 1)
    one = patch(atlas, key, P[:, ::-1], np.linspace(0, H - 1, rows).round(), np.linspace(0, W - 1, cols + 1).round(), relief[:, ::-1], color[:, ::-1].astype(np.float32), ao[:, ::-1], rough[:, ::-1], smooth=smooth)
    # The light mesh again, once round, on the wandering outline.
    r = np.unique(np.linspace(0, H - 1, rows).round().astype(int))
    q = np.unique(np.linspace(0, W - 1, cols + 1).round().astype(int))
    out = []
    for t in range(times):
        ang = (start + t * span) * D + a[W - 1 - q]
        rad, y = prof[r, 0][:, None], prof[r, 1][:, None]
        B = form.point(rad, y, ang[None])
        e = 0.01
        T = form.point(rad, y, ang[None] + e) - form.point(rad, y, ang[None] - e)
        G = np.gradient(B, axis=0)
        n = unit(np.cross(G, T))
        flip = np.sign(np.einsum('...i,...i->...', n, np.stack([B[..., 0], 0 * B[..., 1] - 12, B[..., 2]], -1)))[..., None]
        n = n * flip
        pl = push[np.ix_(r, W - 1 - q)]
        out.append((B + n * pl[..., None], n))
    parts = []
    for v, n in out:
        # Shade from the pushed shape itself, eased.
        nn = normals(v)
        nn = nn * np.sign(np.einsum('...i,...i->...', nn, n))[..., None]
        parts.append(Part(key, 'chitin', 'body', v.reshape(-1, 3), unit(nn * 0.75 + n * 0.25).reshape(-1, 3), one.uv, one.t))
    whole = Part(key, 'chitin', 'body', np.concatenate([p.v for p in parts]), np.concatenate([p.n for p in parts]), np.concatenate([p.uv for p in parts]),
                 np.concatenate([p.t + i * len(one.v) for i, p in enumerate(parts)]))
    return weld_normals(whole)


def weld_normals(p, tol=1e-3):
    """Vertices in one place share one normal, so a picture's edge is no crease."""
    key = np.round(p.v / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    s = np.zeros((inv.max() + 1, 3))
    np.add.at(s, inv, p.n)
    p.n = unit(s[inv])
    return p


def rim(atlas, form):
    N = 4

    def shape(u, s, prof):
        w = u * N
        p = (w % 1)
        d = np.minimum(p, 1 - p)
        line = np.exp(-(d / 0.022) ** 2) * step(5.6, 4.6, s) * step(0.05, 0.4, s)
        plate = (1 - (2 * p - 1) ** 2) ** 0.45
        push = 0.30 * plate * step(0.0, 0.5, s) * step(3.6, 1.6, s) + 0.10 * plate * step(6.0, 3.5, s)
        tooth = np.clip(1 - ((p - 0.5) / 0.22) ** 2, 0, 1) ** 1.4 * np.exp(-((s - 0.75) / 0.55) ** 2)
        push = push + 0.42 * tooth
        for g in (3.6, 6.2, 8.0):
            line = np.maximum(line, 0.9 * np.exp(-((s - g - 0.12 * np.sin(u * 2 * np.pi * 3)) / 0.10) ** 2))
        push = push + 0.12 * np.exp(-((s - 2.9) / 0.35) ** 2) - 0.14 * line - 0.15 * step(0.35, 0.0, s)
        return push, np.broadcast_to(line, push.shape).copy()
    up = lambda u, s, prof: np.broadcast_to(1 - 1.7 * step(0.6, 3.4, s), (s.shape[0], u.shape[1]))
    cream = lambda u, s, prof: np.broadcast_to(step(2.2, 5.4, s + 0.5 * np.sin(u * 2 * np.pi * N)) * 0.95, (s.shape[0], u.shape[1]))
    return ring(atlas, 'rim', form, RIM_LINE, RIM_SPAN, RIM_TIMES, RIM_FROM, shape, up, 16, 18, 7, 0.35, (5, 5), cream, lambda u, s: 0, sandy=True)


def belly(atlas, form):
    def shape(u, s, prof):
        L = s.max()
        line = np.zeros((s.shape[0], u.shape[1]))
        e = np.minimum(u, 1 - u) * 14.9 * (1 - s / L)          # metres to the sector's edge
        line = np.exp(-(e / 0.16) ** 2) * step(L, L - 1.5, s)
        push = 0.34 * (1 - np.exp(-(e / 0.9) ** 2))
        for i, g in enumerate((0.25, 4.6, 8.8, 12.6, 16.0)):
            w = g + 0.35 * np.cos((u - 0.5) * np.pi * 2)
            line = np.maximum(line, np.exp(-((s - w) / 0.15) ** 2))
            push = push + 0.16 * step(0.0, 1.0, s - w) * step(3.6, 0.6, s - w)
        return (push - 0.18 * line) * step(0.2, 2.4, s), line
    up = lambda u, s, prof: np.full((s.shape[0], u.shape[1]), -0.9)
    cream = lambda u, s, prof: np.broadcast_to(0.92 - 0.35 * step(4.0, 0.0, s), (s.shape[0], u.shape[1]))
    return ring(atlas, 'belly', form, BELLY_LINE, 360 / BELLY_TIMES, BELLY_TIMES, 0, shape, up, 12, 8, 8, 0.6, (4, 4), cream, lambda u, s: 0)


EYE_R = 1.38


def face(atlas, form):
    """The front between the arms: brows, sockets, cheeks and a heavy jaw, pushed out of the rim's own line."""
    _, _, W, H = atlas.at['face']
    a = np.linspace(34.6, -34.6, W) * D
    plain, s0 = __import__('shellform').rounded(RIM_LINE, H, 0.35)
    jaw, _ = __import__('shellform').rounded([(27.12, 0.06), (27.5, -0.4), (27.0, -1.4), (26.9, -2.4), (26.5, -3.7), (25.2, -5.1), (22.6, -5.5), (19.0, -4.0)], H, 0.5)
    m = (step(30, 17, np.abs(a) / D))[None, :, None]
    line = plain[:, None] * (1 - m) + jaw[:, None] * m
    P = form.point(line[..., 0], line[..., 1], a[None])
    P0 = P
    x, y = P[..., 0], P[..., 1]
    s = np.linspace(0, 1, H)[:, None]
    dark, ivory = np.zeros((H, W)), np.zeros((H, W))
    eyes = [form.point(e['r'], e['y'], e['a']) for e in form.plan['EYES']]

    def push(d):
        nonlocal P
        n = normals(P)
        P = P + n * d[..., None]

    def bump(cx, cy, r, h, sharp=1.4, ry=None):
        q = np.sqrt(((x - cx) / r) ** 2 + ((y - cy) / (ry or r)) ** 2)
        m = np.clip(1 - q ** 2, 0, 1) ** sharp
        return m * h

    # Sockets sunk into thick rims, a brow that beetles over each and slants down to the middle.
    for e in eyes:
        d = np.hypot(x - e[0], (y - e[1]) * 1.05)
        side = np.sign(e[0])
        rimlift = 0.42 * np.exp(-((d - 1.85) / 0.5) ** 2)
        brow = bump(e[0] - side * 0.3, e[1] + 1.45 + 0.16 * 0, 2.9, 0.25, 1.2, 0.85)
        push(rimlift + brow)
        push(-1.15 * step(1.80, 1.15, d))
        dark = np.maximum(dark, step(1.62, 1.35, d))
    # Nothing of it stands over the sand while it sleeps, but the tops of the brows.
    top = 0.02 + 0.35 * np.exp(-((np.abs(x) - 6.6) / 1.9) ** 2)
    P[..., 1] = np.minimum(P[..., 1], top)
    # A keel down the middle, cheeks, and a knuckled row along each jaw.
    push(0.55 * np.exp(-(x / 1.1) ** 2) * step(-3.0, -1.2, y) + 0.12 * noise(P, 2.6, 2, 81))
    for sgn in (1, -1):
        push(bump(sgn * 9.6, -2.3, 2.6, 0.7, 1.2, 1.5))
        for k, (cx, cy, r) in enumerate(((5.7, -3.45, 0.75), (7.1, -3.5, 0.72), (8.5, -3.45, 0.66), (9.8, -3.3, 0.6), (11.0, -3.05, 0.52))):
            push(bump(sgn * cx, cy, r, 0.5 * r, 1.3))
        for k, cx in enumerate((9.4, 10.9, 12.3)):
            push(bump(sgn * cx, -0.75, 0.75, 0.62 - 0.1 * k, 1.6, 0.6))
    # The mouth's frame: a dark arch the jaws hang in.
    arch = np.hypot(x / 4.6, np.clip(y + 4.4, 0, 9) / 2.25)
    mouth = step(1.0, 0.86, arch) * step(-7, -5.6, -np.abs(y) * 0 + y - 1.2 + 1.2)
    mouth = step(1.0, 0.86, arch) * step(-6.0, -5.2, y)
    push(0.45 * np.exp(-((arch - 1.08) / 0.12) ** 2) * step(-5.6, -4.6, y))
    push(-1.0 * mouth)
    dark = np.maximum(dark, mouth)
    for g in (11.6,):
        crease = np.exp(-((np.abs(x) - g - 0.25 * y) / 0.13) ** 2) * step(-0.2, -0.8, y)
        push(-0.16 * crease)
        dark = np.maximum(dark, crease * 0.9)
    P[..., 1] = np.minimum(P[..., 1], top)
    # Toward the arms it lies down on the rim's own line, and over the first of its plates.
    P = P0 + (P - P0) * (step(33.4, 28.5, np.abs(a) / D)[None, :] * step(1.0, 0.90, s))[..., None]  # and on the belly behind
    up = np.clip(0.95 + 0.62 * (y + 0.3), -1, 1)
    cream = step(-2.5, -4.4, y + 0.5 * noise(P, 1.7, 3, 82)) * 0.9 * (1 - np.clip(dark, 0, 1))
    N = normals(P)
    color, relief, rough = paint(P, N, 33 / W, up, dark=np.clip(dark, 0, 1), cream=cream, ivory=ivory, seed=9, moss=0.4, crust=0.8, wrap=False)
    color = color * (1 - 0.8 * np.clip(mouth, 0, 1))[..., None]
    color, relief, rough = spill(P, np.clip(top - y, 0, 9) * 0.8 + 0.5 * np.clip(dark, 0, 1) + 0.25 * np.exp(-((np.abs(x) - 6.6) / 2.2) ** 2), color, relief, rough)
    ao = np.clip(1 - 5 * np.clip(cavity(relief, [5, 16]), 0, 1), 0.35, 1) * (1 - 0.6 * np.clip(dark, 0, 1))
    return patch(atlas, 'face', P, np.linspace(0, H - 1, 30).round(), np.linspace(0, W - 1, 87).round(), relief, color.astype(np.float32), ao, rough, smooth=(4, 4), name='face')


def mouthparts(atlas, form):
    """Two plated doors that hang over the mouth, feelers under them, a pair of long whips, and the eyes' lids."""
    parts = []
    _, _, W, H = atlas.at['jaw']
    lo = Loft([[-0.1, 0.05, 0.05, 0.05, 0, 2], [0.0, 0.7, 0.3, 0.3, 0, 2.4], [0.5, 1.12, 0.5, 0.4, 0, 2.6], [1.5, 1.22, 0.62, 0.4, 0.08, 2.6], [2.4, 0.98, 0.5, 0.36, 0.1, 2.5], [3.1, 0.6, 0.34, 0.3, 0.0, 2.3], [3.45, 0.2, 0.14, 0.14, -0.12, 2], [3.5, 0.02, 0.02, 0.02, -0.15, 2]], H, W)
    lo.push(-0.10 * np.exp(-((lo.y - 1.62) / 0.09) ** 2)[:, None])
    door = limb(atlas, 'jaw', lo, None, 14, 12, 10, -1, 99, marks=(1.62,), cream=0.2, tip=(2.7, 3.3, 'ivory'), moss=0.1, crust=0.5)
    _, _, W, H = atlas.at['palp']
    lo = Loft(ball_keys(0.42) + [[0.5, 0.4, 0.42, 0.4, 0, 2], [1.3, 0.36, 0.4, 0.36, 0.08, 2], [1.5, 0.26, 0.28, 0.26, 0.08, 2], [1.7, 0.32, 0.36, 0.32, 0.06, 2], [2.5, 0.16, 0.18, 0.16, -0.1, 2], [2.9, 0.02, 0.02, 0.02, -0.25, 2]], H, W)
    palp = limb(atlas, 'palp', lo, None, 12, 8, 11, 0.2, 99, marks=(1.5,), cream=0.3, tip=(2.0, 2.8, 'ivory'), moss=0, crust=0.2)
    # Where they hang: x, y, z, yaw, pitch, roll, size, tint; +Y of each runs down, so it is turned over.
    place = lambda x, y, z, yaw, pitch, roll, k=1.0, kx=None, t=(1, 1, 1): [x, y, z, yaw, pitch, roll, kx or k, k, k, *t]
    mouth = form.point(26.4, -2.4, 0)[2]
    for i, s in enumerate((1, -1)):
        parts.append(Part('jaw', 'chitin', f'jaw{i}', door.v, door.n, door.uv, door.t, at=[place(s * 1.22, -2.15, mouth - 0.05, 0.10 * s, np.pi + 0.14, 0.05 * s, 0.98, 0.98)]))
        parts.append(Part('palp', 'chitin', f'jaw{i}', palp.v, palp.n, palp.uv, palp.t, at=[
            place(s * 2.75, -2.75, mouth - 0.1, 0.5 * s, np.pi + 0.25, 0.28 * s, 0.95), place(s * 3.35, -2.9, mouth - 0.35, 0.8 * s, np.pi + 0.2, 0.5 * s, 0.75)]))
    _, _, W, H = atlas.at['whip']
    L = 9.5
    lo = Loft([[-0.2, 0.05, 0.05, 0.05, 0, 2], [0, 0.26, 0.26, 0.26, 0, 2], [0.8, 0.22, 0.22, 0.22, 0.05, 2], [0.95, 0.13, 0.13, 0.13, 0.08, 2], [3.5, 0.10, 0.10, 0.10, 1.0, 2], [6.5, 0.06, 0.06, 0.06, 2.0, 2], [L, 0.015, 0.015, 0.015, 2.2, 2]], H, W)
    whip = limb(atlas, 'whip', lo, None, 18, 5, 12, -1, 99, marks=(0.88,), cream=0.0, moss=0, crust=0)
    z = form.point(27.4, -0.9, 3 * D)[2]
    for i, s in enumerate((1, -1)):  # its bone lays it down along the shell while the crab sleeps
        parts.append(Part('whip', 'chitin', f'whip{i}', whip.v, whip.n, whip.uv, whip.t))
    # The rings the legs' first joints sit in, seen from below.
    _, _, W, H = atlas.at['socket']
    th, q = np.meshgrid(np.linspace(0, -2 * np.pi, W), np.linspace(-0.5, 1.15 * np.pi, H))
    R = 2.0 + 0.10 * np.sin(th * 5)
    P = np.stack([np.sin(th) * (R + 0.55 * np.cos(q)), 0.75 * np.sin(q), np.cos(th) * (R + 0.55 * np.cos(q))], -1)
    color, relief, rough = paint(P, normals(P), 8 / W * 1.6, np.full(P.shape[:2], -0.3), dark=0.8 * step(2.4, 3.2, q), cream=np.full(P.shape[:2], 0.25), seed=15, moss=0.1, crust=0.9)
    ringed = patch(atlas, 'socket', P, np.linspace(0, H - 1, 6).round(), np.linspace(0, W - 1, 15).round(), relief, color.astype(np.float32), np.clip(1 - 0.6 * step(2.2, 3.2, q), 0, 1), rough, wrap=True, name='socket', flip=True)
    rows = []
    for l in form.plan['LEGS']:
        p, out = form.point(l['hip'], l['hipY'], l['a']), form.out(l['a'])
        up = unit(out * 0.263 - np.array([0, 0.965, 0]))  # the belly's own slope there
        x = unit(np.cross(up, out))
        M = np.stack([x, up, np.cross(x, up)], -1)
        rows.append([*(p + up * 0.36), np.arctan2(M[0, 2], M[2, 2]), np.arcsin(np.clip(-M[1, 2], -1, 1)), np.arctan2(M[1, 0], M[1, 1]), 0.94, 0.5, 0.94, 1, 1, 1])
    ringed.at = rows
    parts.append(ringed)
    # A lid: the upper half of a shell round the eye, turned about x by the bone; the lower one is the same, turned over.
    _, _, W, H = atlas.at['lid']
    lon, lat = np.linspace(np.pi, 0, W), np.linspace(0.0, np.pi / 2 + 0.25, H)
    LO, LA = np.meshgrid(lon, lat)
    R = EYE_R + 0.10 + 0.10 * np.exp(-(LA / 0.14) ** 2)
    P = np.stack([np.cos(LO) * R, np.sin(LO) * np.sin(LA) * R, np.sin(LO) * np.cos(LA) * R], -1)
    # lat 0 is the edge that meets the other lid, at z out; it goes up and over.
    color, relief, rough = paint(P * 1.0, P, 2 * EYE_R * np.pi / W, 0.7 - 0.8 * step(0.25, 0.0, LA), dark=0.75 * step(0.10, 0.0, LA), seed=13, moss=0.0, crust=0.3, wrap=False)
    lid = patch(atlas, 'lid', P, np.linspace(0, H - 1, 7).round(), np.linspace(0, W - 1, 15).round(), relief * 0.7, color.astype(np.float32), None, rough, name='lid')
    for i in (0, 1):
        for w in ('up', 'low'):
            parts.append(Part(f'lid', 'chitin', f'lid{i}_{w}', lid.v, lid.n, lid.uv, lid.t))
    return parts
