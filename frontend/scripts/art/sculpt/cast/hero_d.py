"""Hero D, in leaf green: thick dark curls breaking out of a mustard headscarf knotted at the side, and the first shade of a beard."""
from _hero import *  # noqa: F403

HAIR, HAIR2, HAIR3 = '#4A3A48', '#362A38', '#62505C'
CLOTH, CLOTH2 = '#EDB93C', '#CC8428'
PALETTE = dict(cloth='#76B04A', light='#A8D474', deep='#46803E', cape='#5F9C48', trim='#F2DFA6', scarf='#D9713A', scarf2='#B95630')
FACE = dict(skin='#C98A5C', skin2='#A5683F', blush='#D06A4A', lip='#7A302C', iris='#6A8FCB', lash='#241A20', brow=HAIR2, stubble='#6B4A44', jaw=1.08, wide=1.02, nose=1.18, wing=0.1, eye=0.96, thick=1.35, smile=0.046, smirk=-0.06)


def hair(r, h, C):
    o = Shell('hair', 0.0090, 720, soft=0.03, edge=0.008)
    o.add(ell((0, 1.560, -0.045), (0.166, 0.160, 0.158)), HAIR2, 'head', 0.02)
    o.add(cone((0.146, 1.600, 0.050), (0.148, 1.470, 0.020), 0.030, 0.022), HAIR2, 'head', 0.02, sym=True)
    rng = np.random.default_rng(4)
    # Curls: fat commas in rows, over the brow and out below the scarf behind.
    for x, y, z, w in ((-0.108, 1.648, 0.108, 0.038), (-0.054, 1.664, 0.138, 0.038), (0.010, 1.662, 0.146, 0.036), (0.070, 1.664, 0.130, 0.034), (-0.082, 1.630, 0.134, 0.026), (-0.146, 1.612, 0.074, 0.040), (0.144, 1.612, 0.074, 0.040), (0.112, 1.655, 0.104, 0.038),
                       (0.164, 1.548, 0.022, 0.042), (-0.164, 1.548, 0.022, 0.042), (0.166, 1.478, -0.045, 0.042), (-0.166, 1.478, -0.045, 0.042), (0.140, 1.440, -0.110, 0.048), (-0.140, 1.440, -0.110, 0.048),
                       (0.082, 1.415, -0.155, 0.050), (-0.082, 1.415, -0.155, 0.050), (0.0, 1.405, -0.175, 0.052), (0.045, 1.480, -0.190, 0.050), (-0.045, 1.480, -0.190, 0.050), (0.115, 1.500, -0.150, 0.048), (-0.115, 1.500, -0.150, 0.048)):
        n = V(x, (y - 1.56) * 0.5, z + 0.03)
        n /= np.linalg.norm(n)
        side = np.cross(n, V(0, 1, 0)) * (1 if rng.random() < 0.5 else -1)
        c = V(x, y, z)
        o.add(curve([c + V(0, w * 0.7, 0) - n * w * 0.3, c + side * w * 0.55 + n * w * 0.35, c - V(0, w * 0.8, 0) + n * w * 0.35, c - side * w * 0.55 - V(0, w * 0.3, 0) + n * w * 0.62], [w * 0.62, w * 0.74, w * 0.62, w * 0.24], 5), (HAIR, HAIR3, HAIR)[int(rng.integers(3))], 'head', 0.006)
    sc = Shell('headscarf', 0.0085, 380, edge=0.003)
    cap = ell((0, 1.592, -0.032), (0.184, 0.180, 0.190))
    up = V(0.06, 1, -0.30) / np.linalg.norm(V(0.06, 1, -0.30))
    low = lambda p: (V(0, 1.662, 0.10) - p) @ up      # its edge: high on the brow, down to the nape
    creases = lambda p: 0.005 * np.cos(np.arctan2(p[:, 0] - 0.17, p[:, 2] + 0.10) * 10)
    sc.add(Prim(lambda p: -smin(-np.maximum(cap(p) - creases(p), -cap(p) - 0.022), -low(p), 0.010), cap.centre, 0.22), CLOTH, 'head', 0)
    sc.add(Prim(lambda p: -smin(-np.maximum(cap(p) - 0.013, -cap(p) - 0.014), 0.020 - np.abs(low(p) + 0.012), 0.012), cap.centre, 0.22), CLOTH2, 'head', 0.004)
    k = V(0.150, 1.585, -0.125)
    sc.add(ell(k, (0.030, 0.026, 0.032), rot(0, 30, 20)), CLOTH2, 'head', 0.006)
    for tip, bones in ((V(0.205, 1.400, -0.215), ((0.35, 'head'), (1.0, 'tail0'))), (V(0.135, 1.345, -0.270), ((0.35, 'head'), (1.0, 'tail0')))):
        lock(sc, [k, k * 0.55 + tip * 0.45 + V(0.030, 0.015, -0.015), tip], (0.014, 0.030, 0.026), CLOTH, bones, 0.006, 6, ((0.7, 0, 0.7), 0.42))
    return [o, sc]


def make():
    return make_hero(PALETTE, dict(name='hero-d', face=FACE, hair=hair))
