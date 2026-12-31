"""The straw hat: plaited rounds sewn one over the other, a brim that has been rained on, a red ribbon with its tails behind."""
from _hats import *  # noqa: F403

STRAW, STRAW2, RED, RED2 = '#D9B565', '#A9803A', '#B23A34', '#7E2527'


def make():
    h = Hat('hat', 0.0030, 4200)

    def wave(a, r):
        out = np.maximum(0, r - 1.0)
        return -0.016 * out + 0.012 * out * np.sin(2 * a + 0.6) + 0.007 * out ** 1.5 * np.sin(5 * a + 1.0) - 0.030 * np.maximum(0, out - 0.9) ** 2

    def plait(a, r, along):
        # rounds 9 mm wide, each with its strands leaning one way and the next the other
        k = along / 0.0090
        row, x = np.floor(k), k % 1.0
        lean = np.where(row % 2 > 0.5, 1.0, -1.0)
        return 0.0014 * np.sqrt(np.clip(1 - (2 * x - 1) ** 2, 0, 1)) * (0.75 + 0.25 * np.sin(a * np.clip(r, 0.35, 3) * 62 + lean * x * 3.2))

    def crown(q, a, r):
        return dome(q, r, 0.112, -0.002, 3.2) - plait(a, r, np.where(q[:, 1] > 0.085, r * 0.11, q[:, 1]))

    def brim(q, a, r):
        frayed = 2.20 + 0.035 * noise(np.stack([np.sin(a), np.cos(a), 0 * a], 1), 0.06, 3) + 0.012 * np.sin(a * 91)
        flat = np.abs(q[:, 1] - wave(a, r)) - 0.0026 - plait(a, r, r * 0.115)
        return shut(flat, np.maximum(0.98 - r, r - frayed) * 0.112, 0.002) * 0.85
    h.add(crown, STRAW)
    h.add(brim, STRAW, 0.40, 0.004)
    h.paint(lambda q, a, r: 0.004 - np.abs(((np.where(q[:, 1] > 0.02, q[:, 1], r * 0.115) / 0.0090) % 1) - 0.5) * 0.009, STRAW2, 0.0012, 0.75)
    h.paint(lambda q, a, r: 0.03 - 0.11 * np.abs(noise(q, 0.05, 9)), STRAW2, 0.03, 0.35)
    # The ribbon, tied at the left behind.
    h.add(lambda q, a, r: shut(np.abs(r - 1.065) * 0.115 - 0.0032 - 0.0012 * np.sin(q[:, 1] * 420 + 2 * np.sin(3 * a)), np.abs(q[:, 1] - 0.021) - 0.0165, 0.002), RED, 0.2)
    knot = 2.45
    c = h.rim(knot, 0.021, 1.12)
    h.s.add(ell(c, (0.016, 0.014, 0.012)), RED, 'head', 0.003)
    for i, (dx, dy, w) in enumerate(((0.020, 0.012, 0.020), (-0.022, 0.010, 0.020))):
        h.s.add(ell(c + V(dx, dy, -0.006), (w, 0.012, 0.008), rot(0, 0, 25 if i else -25)), RED, 'head', 0.003)
    for i, k in enumerate((-0.10, 0.12)):
        ends = [c, h.rim(knot + k * 0.6, 0.004, 1.45), h.rim(knot + k, -0.006 - 0.004 * i, 2.05), h.rim(knot + k * 1.4, -0.045 - 0.02 * i, 2.42)]
        h.s.add(curve(ends, [0.010, 0.011, 0.012, 0.013], 14, flat=((0, 1, 0), 0.22)), RED, 'head', 0.002)
    h.paint(lambda q, a, r: np.maximum(np.abs(r - 1.065) * 0.115 - 0.006, 0.0135 - np.abs(q[:, 1] - 0.021)), RED2, 0.002, 0.8)
    return h.done('hat-straw', (-0.36, 1.50, -0.40), (0.36, 1.83, 0.36))


FINE = {'*': 0.6}
CHARTS = (9.0, 0.6, 0.5)
FAR_TRIS = 700
MATTER = {STRAW: 'wool', STRAW2: 'wool', RED: 'cloth', RED2: 'cloth', '*': 'cloth'}
