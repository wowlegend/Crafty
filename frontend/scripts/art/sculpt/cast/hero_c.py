"""Hero C, in violet: a deep hood with a long tasselled tip, copper braids hanging out of it before the shoulders."""
from _hero import *  # noqa: F403

HAIR, HAIR2, HAIR3 = '#C8602E', '#96401F', '#E07F42'
PALETTE = dict(cloth='#7253A8', light='#9C82CE', deep='#4C3782', cape='#5F4597', trim='#F0CE86', scarf='#E6D6F2', scarf2='#C6B0E0')
FACE = dict(skin='#F3C6A4', skin2='#DE9C7C', blush='#EC8068', lip='#9A3A3C', iris='#5E9A54', lash='#4A2218', brow=HAIR2, jaw=0.96, wide=1.02, nose=0.88, wing=0.9, eye=1.08, smile=0.044, smirk=0.02)


class Hood(Shell):
    """Turns with the head; its skirt lies on the shoulders and its tip swings behind."""

    def attributes(self, p, bones):
        c, _ = super().attributes(p, bones)
        W, ix, y, z = np.zeros((len(p), len(bones))), bones.index, p[:, 1], p[:, 2]
        up, tip = smooth(1.320, 1.410, y), smooth(-0.215, -0.290, z)
        a, b = smooth(1.62, 1.50, y), smooth(1.46, 1.36, y)
        W[:, ix('chest')] = (1 - up) * (1 - tip)
        W[:, ix('head')] = up * (1 - tip)
        W[:, ix('tail0')], W[:, ix('tail1')], W[:, ix('tail2')] = tip * (1 - a), tip * a * (1 - b), tip * a * b
        return c, W


def hair(r, h, C):
    form = Shell('form')
    form.add(ell((0, 1.575, -0.030), (0.196, 0.190, 0.196)), C['cloth'], 'head', 0)
    form.add(cone((0, 1.660, -0.110), (0.004, 1.640, -0.250), 0.120, 0.052), C['cloth'], 'head', 0.06)
    form.add(cone((0, 1.44, -0.030), (0, 1.31, -0.015), 0.155, 0.140, flat=((0, 0, 1), 0.92)), C['cloth'], 'chest', 0.05)
    for a, b, c in (((0.150, 1.340, 0.060), (0.185, 1.410, -0.060), (0.150, 1.490, -0.170)), ((0.100, 1.330, -0.140), (0.140, 1.400, -0.140), (0.115, 1.530, -0.215))):
        form.cut(curve([a, b, c], [0.003, 0.013, 0.003], 7), 0.035, sym=True)
    wall = hollow(Prim(form.field, (0, 1.50, -0.05), 0.34), 0.022)

    def keep(p):
        _, y, z = p.T
        rim = z - 0.116 + 0.16 * (y - 1.53) - 0.05 * np.clip(1.44 - y, 0, 0.1)
        return np.maximum(1.285 - y, rim) * 0.8
    ho = Hood('hood', 0.0095, 420, edge=0.006)
    ho.add(Prim(lambda p: -smin(-wall(p), -keep(p), 0.012), wall.centre, wall.radius), C['cloth'], 'head', 0)
    ho.add(curve([(0.004, 1.645, -0.235), (0.006, 1.625, -0.315), (0.010, 1.520, -0.345), (0.014, 1.390, -0.325), (0.014, 1.290, -0.310)], [0.056, 0.046, 0.034, 0.024, 0.016], 10), C['cloth'], 'tail0', 0.03)
    ho.paint(Prim(lambda p: form.field(p) + 0.012 + 9 * (p[:, 2] < -0.23), (0, 1, 0), 2), C['deep'], 0.004, 1.0)
    rim_ = []
    for a in np.radians(np.linspace(-78, 258, 17)):
        q = np.linspace(0.02, 0.30, 281)
        x, y = q * np.cos(a), 1.53 + q * np.sin(a)
        z = 0.114 - 0.16 * (y - 1.53) + 0.05 * np.clip(1.44 - y, 0, 0.1)
        i = int(np.argmax(form.field(np.stack([x, y, z], 1)) + 0.010 > 0)) or 200
        rim_.append(V(x[i], y[i], z[i]))
    trim = Hood('hood trim', 0.0070, 230, edge=0.003)
    trim.add(curve(rim_, [0.0140], 28), C['trim'], 'head', 0)
    t = V(0.014, 1.290, -0.310)
    trim.add(ball(t, 0.0215), RIM, 'tail2', 0)
    trim.add(cone(t - V(0, 0.018, 0), t - V(0, 0.095, 0), 0.012, 0.024), C['trim'], 'tail2', 0.004)

    o = Shell('hair', 0.0080, 440, soft=0.03, edge=0.008)
    for P, w, c in (([(-0.050, 1.722, 0.060), (0.020, 1.690, 0.128), (0.090, 1.640, 0.132), (0.140, 1.560, 0.095)], (0.026, 0.044, 0.036, 0.004), HAIR3), ([(-0.045, 1.720, 0.070), (-0.012, 1.672, 0.148), (0.026, 1.622, 0.158)], (0.020, 0.030, 0.003), HAIR),
                    ([(-0.050, 1.722, 0.060), (-0.100, 1.670, 0.115), (-0.142, 1.590, 0.100), (-0.150, 1.510, 0.080)], (0.026, 0.038, 0.032, 0.004), HAIR), ([(-0.040, 1.715, 0.070), (-0.064, 1.660, 0.142), (-0.088, 1.606, 0.146)], (0.018, 0.026, 0.003), HAIR3)):
        lock(o, P, w, c, 'head', 0.008, 7)
    for sg, s, L in ((1, '_L', 0), (-1, '_R', 1)):        # the braids: out at the jaw, over the scarf, down the breast
        path = bezier([(sg * 0.128, 1.500, 0.070), (sg * 0.132, 1.420, 0.092), (sg * 0.128, 1.330, 0.135), (sg * 0.122, 1.220, 0.150), (sg * 0.114, 1.120 + 0.02 * L, 0.150)], 40)
        for i in range(8):
            q, w = path[2 + i * 5], np.interp(i, (0, 3, 7), (0.028, 0.034, 0.024))
            o.add(ell(q + V((1 if i % 2 else -1) * w * 0.22, 0, 0), (w, w * 1.0, w * 0.86), rot(0, 0, 30 if i % 2 else -30)), HAIR3 if i % 2 else HAIR, 'head' if q[1] > 1.43 else 'lock0' + s if q[1] > 1.29 else 'lock1' + s, 0.005)
        e = path[39]
        o.add(curve([e, e - V(0, 0.040, 0), e - V(0, 0.085, 0.004)], (0.018, 0.028, 0.003), 4), HAIR2, 'lock1' + s, 0.003)
    return [ho, trim, o]


def make():
    return make_hero(PALETTE, dict(name='hero-c', face=FACE, hair=hair))
