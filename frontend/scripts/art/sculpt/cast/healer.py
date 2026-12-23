"""Sister Wren (hub healer): slight and quick, a long braid over one shoulder, half a hedgerow in her satchel and a sprig of it
behind her ear. The mortar rides at her belt until there is something to grind."""
import numpy as np

from _folk import *  # noqa: F403
from build import Character
from merchant import Made, Worn, blink, boots, dip, eyes, front, grips, hands, hold, ribbon, shut, smooth, snap, tread
from rig import bake, frame
from sdf import Shell, bezier, plane

SKIN, ROSE, HAIR, HAIR2, ROBE, ROBE2, CREAM, SCARF = '#F0BE98', '#EC8C7C', '#8A4F2C', '#B9743F', '#5F93C6', '#3F6A9E', '#F6EBD2', '#F3EBDD'
SAGE, LEAF, LILAC, LEATHER, STONE, GOLD = '#6FA36B', '#5FA04C', '#A98BD6', '#9A663C', '#BDB6B2', '#F2C14A'
SCALE, WALK_MPS, WALK_S = 1.12, 0.75, 0.92
FOLDS = 7


def bones():
    r = folk_rig(hips=0.86, chest=1.13, neck=1.305, head=1.365, shoulder=0.150, hip=0.070, elbow=(0.262, 1.055), wrist=(0.350, 0.850), knee=0.46, ankle=0.080)
    r.hand = 1.02
    grips(r)
    r.chain('braid', 'head', [(0.118, 1.415, -0.020), (0.142, 1.300, 0.070), (0.125, 1.160, 0.150), (0.118, 1.020, 0.160), (0.112, 0.890, 0.170)], spring=(0.30, 0.22, 6))
    r.chain('tail', 'head', [(0, 1.440, -0.165), (0, 1.330, -0.215), (0, 1.210, -0.225)], spring=(0.22, 0.20, 5))
    r.chain('satchel', 'hips', [(-0.160, 0.960, 0.030), (-0.205, 0.800, 0.060)], spring=(0.25, 0.22, 8))
    r.joint('mortar', 'hips', (0.196, 0.905, 0.060))
    r.joint('pestle', 'hips', (0.196, 0.935, 0.060))
    return r


def leaf(made, a, b, w, bone, up=(0, 0, 1), col=LEAF, bend=0.25, n=4):
    """A leaf from a to b, w wide, arching toward up."""
    a, b, up = V(a), V(b), V(up)
    made.sweep([a, (a + b) / 2 + up * bend * np.linalg.norm(b - a), b], [0.003, w * 0.75, w, w * 0.6, 0.002], (col, '#9CCB6B') if col == LEAF else col, bone, 4,
        n, up, 0.22)


def daisy(made, c, n, q, bone, petal='#FFFFFF'):
    F = frame(V(n), V(0, 1, 0))
    for i in range(6):
        d = np.cos(i * np.pi / 3) * F[:, 1] + np.sin(i * np.pi / 3) * F[:, 2]
        made.sweep([V(c) + d * q * 0.2, V(c) + d * q * 0.7 + F[:, 0] * q * 0.12, V(c) + d * q], [q * 0.12, q * 0.27, q * 0.10], petal, bone, 4, 2, F[:, 0], 0.3)
    made.disc(V(c) + F[:, 0] * q * 0.12, n, q * 0.34, q * 0.18, GOLD, bone, 7)


def lavender(made, a, b, bone):
    a, b = V(a), V(b)
    d = (b - a) / np.linalg.norm(b - a)
    made.sweep([a, b], [0.005, 0.004], SAGE, bone, 3, 1)
    made.lathe(b, d, [(0, -0.012), (0.014, 0.0), (0.009, 0.012), (0.015, 0.020), (0.009, 0.034), (0.013, 0.042), (0.007, 0.056), (0, 0.072)], (LILAC, '#C9B2EE'), bone, 5)


def gown(p):
    """The skirt goes with the thighs the lower it hangs, each side with its own; behind, a heel kicks the hem out."""
    y, x = p[:, 1], p[:, 0]
    chest, leg = smooth(0.98, 1.16, y), 0.72 * smooth(0.90, 0.42, y)
    waist = smooth(0.86, 1.00, y) * (1 - chest)
    left = smooth(-0.13, 0.13, x)
    kick = 0.62 * smooth(0.52, 0.24, y) * smooth(0.06, -0.10, p[:, 2])
    leg, shin = leg * (1 - kick), np.maximum(leg, 0.01) / 0.72 * kick
    return {'shin_L': shin * left, 'shin_R': shin * (1 - left), 'chest': chest, 'spine': waist, 'thigh_L': leg * left, 'thigh_R': leg * (1 - left),
        'hips': np.clip(1 - chest - waist - leg - shin, 0, 1)}


def drape(made, under, stations, cols, off, col, across=5):
    """A panel of cloth laid on the front of what is under it. stations: (height, half width)."""
    u = np.linspace(-1, 1, across)
    p = np.array([[(w * k, y, 0.6) for k in u] for y, w in stations]).reshape(-1, 3)
    for _ in range(40):
        p[:, 2] -= np.min([s.field(p) for s in under], 0) * 0.75
    front_ = p.reshape(len(stations), across, 3) + V(0, 0, off)
    rows = np.concatenate([front_, front_[:, ::-1] - V(0, 0, off * 1.6)], 1)
    rows[:, [0, across - 1], 2] -= off * 0.6
    rows = np.concatenate([np.repeat(rows[:1].mean(1, keepdims=True), 2 * across, 1), rows, np.repeat(rows[-1:].mean(1, keepdims=True), 2 * across, 1)])
    made._grid(rows, [cols[0], *cols, cols[-1]] if isinstance(cols, list) else cols, col, rows.mean(1))


def dress(r, sh):
    boot = Made('boots')
    boots(boot, r, [(0.046, 0.055), (0.048, 0.120), (0.058, 0.290)], '#7A4E34', '#4A3226', '#7A4E34',
          [(-0.062, 0.028, 0.055, 0.0), (-0.048, 0.044, 0.082, 0), (0.0, 0.048, 0.105, 0), (0.060, 0.054, 0.082, 0), (0.110, 0.050, 0.066, 0),
              (0.148, 0.030, 0.046, 0.004), (0.160, 0.012, 0.026, 0.012)])
    sh.append(boot)

    b = Worn('bodice', 0.009, 320, skin=gown)
    b.add(ell((0, 1.165, 0.004), (0.142, 0.125, 0.106)), ROBE, 'chest', 0.04)
    b.add(cone((0, 1.13, 0.0), (0, 0.985, 0.0), 0.122, 0.100, flat=((0, 0, 1), 0.84)), ROBE, 'spine', 0.05)
    b.add(cone((0, 0.985, 0.0), (0, 0.92, 0.0), 0.100, 0.104, flat=((0, 0, 1), 0.86)), ROBE, 'hips', 0.04)
    b.add(cone((0.02, 1.272, -0.008), (0.126, 1.226, -0.004), 0.050, 0.048), ROBE, 'chest', 0.05, sym=True)
    b.add(ell((0.052, 1.150, 0.070), (0.058, 0.056, 0.050)), ROBE, 'chest', 0.05, sym=True)
    sh.append(b)

    def folds(p):
        a, k = np.arctan2(p[:, 0], p[:, 2]), smooth(0.92, 0.20, p[:, 1])
        k = k * (0.2 + 0.8 * smooth(0.5, 1.1, np.abs(a)))  # it hangs flat under the apron
        f = 1 + k * (0.105 * np.cos(FOLDS * a + 0.6) + 0.03 * np.sin(3 * a + 1))
        return np.stack([p[:, 0] * f, p[:, 1] + 0.010 * k * np.sin(3 * a), p[:, 2] * f * 0.86], 1)
    s = Made('skirt', skin=gown)
    s.lathe((0, 0, 0), (0, 1, 0), [(0.098, 1.00), (0.116, 0.940), (0.156, 0.85), (0.188, 0.69), (0.216, 0.51), (0.248, 0.34), (0.278, 0.215), (0.284, 0.180),
        (0.272, 0.166), (0.235, 0.20), (0, 0.60)],
            [ROBE] * 5 + [ROBE2] + [CREAM] + [CREAM] + [ROBE2] * 2, None, FOLDS * 4, warp=folds)
    sh.append(s)

    ap = Made('apron', skin=gown)
    drape(ap, (b, s), [(1.250, 0.050), (1.195, 0.060), (1.140, 0.067), (1.085, 0.068), (1.02, 0.066), (0.975, 0.078), (0.935, 0.092), (0.89, 0.108),
        (0.76, 0.130), (0.60, 0.150), (0.45, 0.166), (0.345, 0.172), (0.315, 0.172), (0.285, 0.166)],
          [CREAM] * 11 + [SAGE, CREAM], 0.024, None)
    sh.append(ap)

    t = Made('ties')
    t.lathe((0, 0.985, 0), (0, 1, 0), [(0.105, -0.028), (0.127, -0.022), (0.127, 0.020), (0.105, 0.026)], SAGE, gown, 16, (1.0, 0.95))
    knot = V(0, 0.985, -0.118)
    for sg in (1, -1):
        t.sweep([knot, knot + V(0.060 * sg, 0.040, -0.030), knot + V(0.105 * sg, 0.005, -0.030), knot + V(0.055 * sg, -0.022, -0.026), knot],
            [0.012, 0.026, 0.030, 0.024, 0.012], SAGE, 'hips', 4, 8, (0.2 * sg, 1, 0.3), 0.3)
        t.sweep([knot, knot + V(0.030 * sg, -0.10, -0.055), knot + V(0.055 * sg, -0.23, -0.095)], [0.014, 0.024, 0.030], SAGE, 'hips', 4, 4, (0, 0.2, 1), 0.25)
    t.disc(knot + V(0, 0, -0.010), (0, 0, 1), 0.022, 0.016, SAGE, 'hips', 7)
    sh.append(t)

    c = Made('collar')  # a round collar, laid on the shoulders from above
    a, rows = np.arange(16) * 2 * np.pi / 16, []
    for k, off in ((0.046, 0.030), (0.058, 0.026), (0.090, 0.022), (0.120, 0.024), (0.125, 0.012), (0.110, -0.012)):
        k = k * (1 + 0.10 * np.cos(2 * a) * (k > 0.08) - 0.16 * (k > 0.08) * np.exp(-((np.arctan2(np.sin(a), np.cos(a)) / 0.35) ** 2)))
        p = np.stack([k * np.sin(a), 1.345 - 0.75 * k, k * 0.90 * np.cos(a) - 0.004], 1)
        rows.append(snap(b, p, off)[0])
    c._grid(np.array(rows), CREAM, 'chest', np.array([p.mean(0) - V(0, 0.05, 0) for p in rows]))
    sh.append(c)
    br = Made('brooch', light=0.7)
    br.disc((0, 1.262, 0.108), (0, 0.55, 1), 0.022, 0.014, GOLD, 'chest', 8)
    e = front(b, 0, 1.105)[0] + V(0, 0, 0.016)
    for x, y in ((0, 0.040), (0.030, 0.020), (-0.030, 0.020), (0.024, -0.012), (-0.024, -0.012)):  # a sprig sewn on the bib
        leaf(br, e + V(0, -0.022, 0.0), e + V(x, y, 0), 0.0105, gown, (0, 0, 1), SAGE, 0.03, 3)
    sh.append(br)

    # Sleeves that open wide below the elbow, lined in cream; slim forearms and quick hands.
    sl = Made('sleeves')
    a = (np.arange(11) + 0.5) * 2 * np.pi / 11
    for sd, sg in (('_L', 1), ('_R', -1)):
        S, E, W = r.at('arm' + sd), r.at('fore' + sd), r.at('hand' + sd)
        up, lo = E - S, W - E
        st = [(S - up * 0.17, 0.018, up), (S - up * 0.10, 0.042, up), (S + up * 0.06, 0.059, up), (S + up * 0.26, 0.064, up), (S + up * 0.64, 0.053, up),
            (S + up * 0.90, 0.053, up + lo * 0.5), (E + lo * 0.14, 0.060, lo + up * 0.3), (E + lo * 0.40, 0.078, lo),
              (E + lo * 0.62, 0.098, lo), (E + lo * 0.72, 0.104, lo), (E + lo * 0.71, 0.094, lo), (E + lo * 0.35, 0.050, lo)]
        rows, heart = [], []
        for o, q, d in st:
            F = frame(d, V(0, 0, 1))
            sag = np.clip((q - 0.055) * 0.35, 0, 1)
            rows.append(o + q * (np.outer(np.cos(a), F[:, 1]) + np.outer(np.sin(a), F[:, 2])) + V(0, -sag, 0)), heart.append(o)
        bend = lambda v, E=E, d=up / np.linalg.norm(up) + lo / np.linalg.norm(lo), sd=sd: (lambda u: {'arm' + sd: 1 - u, 'fore' + sd: u})(smooth(-0.055, 0.055,
            (v - E) @ d / np.linalg.norm(d)))  # noqa: E731
        sl._grid(np.array([np.tile(heart[0], (11, 1)), *rows]), [ROBE] * 9 + [CREAM] * 3, bend, np.array([heart[0], *heart]))
    sh.append(sl)
    arm = Made('arms', ao=0.7)
    hands(arm, r, SKIN, ((0.28, 0.030), (0.58, 0.034), (0.88, 0.0265)), slim=0.82)
    sh.append(arm)
    return b, s


def head(r, sh):
    h = Shell('head', 0.0080, 720, soft=0.03, ao=0.7)
    h.add(ell((0, 1.545, -0.005), (0.150, 0.150, 0.150)), SKIN, 'head', 0.05)
    h.add(ell((0, 1.480, 0.030), (0.122, 0.095, 0.108)), SKIN, 'head', 0.06)
    h.add(ell((0, 1.418, 0.074), (0.050, 0.036, 0.042)), SKIN, 'head', 0.06)
    h.add(ell((0.070, 1.474, 0.086), (0.048, 0.042, 0.044)), SKIN, 'head', 0.04, sym=True)
    h.add(cone((0, 1.520, 0.140), (0, 1.486, 0.158), 0.010, 0.0165), SKIN, 'head', 0.022)
    h.add(cone((0, 1.27, -0.010), (0, 1.42, -0.002), 0.046, 0.044), SKIN, 'neck', 0.02)
    h.add(ell((0.146, 1.502, -0.005), (0.018, 0.036, 0.026), rot(0, 24, -10)), SKIN, 'head', 0.010, sym=True)
    h.paint(ell((0.088, 1.466, 0.115), (0.034, 0.022, 0.04)), ROSE, 0.045, 0.62, sym=True)
    h.paint(ball((0, 1.485, 0.180), 0.016), ROSE, 0.030, 0.45)
    sh.append(h)
    eyes(sh, h, r, 0.0625, 1.515, 0.0270, 0.0365, ('#9BD08A', '#2F6B52'), '#E8B48E', '#6B3A22', tilt=8)
    f = Made('features', kind='face', ao=0.2, light=0.4)
    for sg in (1, -1):
        on = lambda x, y, o: front(h, x * sg, y, o)[0]  # noqa: B023,E731
        f.sweep([on(x, y, 0.009) for x, y in ((0.034, 1.540), (0.048, 1.552), (0.068, 1.555), (0.086, 1.546), (0.099, 1.553))],
            [0.002, 0.0052, 0.0062, 0.0056, 0.0012], '#3A221C', 'head', 4, 6)
        f.sweep([on(x, y, 0.004) for x, y in ((0.030, 1.585), (0.062, 1.599), (0.098, 1.585))], [0.0045, 0.0070, 0.0020], HAIR, 'head', 4, 4)
        f.sweep([on(x, y, 0.0025) for x, y in ((0, 1.4400), (0.016, 1.4415), (0.030, 1.4500))], [0.0048, 0.0042, 0.0018], '#A8443E', 'head', 4, 3)
        for x, y in ((0.050, 1.476), (0.064, 1.468), (0.078, 1.478)):
            f.disc(on(x, y, 0.0005), front(h, x * sg, y)[1], 0.0036, 0.0016, '#CF8A62', 'head', 4)
    f.sweep([front(h, x, 1.4265, 0.001)[0] for x in (-0.013, 0, 0.013)], [0.001, 0.0045, 0.001], '#DB7F72', 'head', 4, 4)
    sh.append(f)

    hr = Shell('hair', 0.0090, 240, soft=0.04)
    hr.add(ell((0, 1.560, -0.020), (0.160, 0.150, 0.160)), HAIR, 'head', 0.02)
    hr.add(ell((0, 1.450, -0.090), (0.105, 0.070, 0.070)), HAIR, 'head', 0.05)
    hr.cut(ell((0, 1.470, 0.150), (0.128, 0.142, 0.170)), 0.020)
    sh.append(hr)
    # A side parting: long sweeps to her left, short ones to her right, a loose lock before each ear, one that will not lie down.
    lk = Made('locks', light=0.8)
    for pts, q, out in (([(-0.050, 1.674, 0.085), (0.010, 1.652, 0.136), (0.082, 1.624, 0.140), (0.142, 1.545, 0.088)], [0.018, 0.034, 0.038, 0.012], (0.3, 0.3, 1)),
                        ([(-0.052, 1.672, 0.088), (-0.006, 1.652, 0.150), (0.050, 1.616, 0.158), (0.098, 1.582, 0.136)], [0.016, 0.028, 0.026, 0.004], (0.2, 0.2, 1)),
                        ([(-0.040, 1.676, 0.070), (0.040, 1.676, 0.105), (0.110, 1.648, 0.100), (0.152, 1.580, 0.060)], [0.018, 0.034, 0.036, 0.016], (0.4, 0.6, 1)),
                        ([(-0.044, 1.674, 0.085), (-0.086, 1.652, 0.128), (-0.124, 1.595, 0.110), (-0.146, 1.530, 0.066)], [0.016, 0.034, 0.030, 0.008], (-0.4, 0.3, 1)),
                        ([(-0.048, 1.672, 0.090), (-0.066, 1.640, 0.148), (-0.092, 1.606, 0.142), (-0.110, 1.578, 0.122)], [0.014, 0.024, 0.018, 0.003], (-0.2, 0.2, 1)),
                        ([(0.140, 1.570, 0.076), (0.154, 1.500, 0.066), (0.146, 1.425, 0.066), (0.122, 1.380, 0.084)], [0.018, 0.022, 0.016, 0.003], (0.8, 0, 0.6)),
                        ([(-0.142, 1.565, 0.070), (-0.153, 1.500, 0.060), (-0.143, 1.435, 0.060), (-0.124, 1.400, 0.078)], [0.018, 0.020, 0.014, 0.003], (-0.8, 0, 0.6))):
        lk.sweep(pts, q, (HAIR, '#A9683A'), 'head', 6, 6, out, 0.50)
    sh.append(lk)

    # The braid: strands folded left over right, over the collarbone and down to the waist.
    bd = Shell('braid', 0.0072, 700, soft=0.040, light=0.9)
    Q = bezier([(0.105, 1.440, -0.070), (0.142, 1.365, -0.005), (0.140, 1.290, 0.080), (0.124, 1.185, 0.150), (0.118, 1.050, 0.160), (0.113, 0.930, 0.170)], 60)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))])
    T = np.gradient(Q, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    d = 0.02
    while d < run[-1]:
        i = int(np.searchsorted(run, d))
        w = np.interp(d / run[-1], [0, 0.25, 1], [0.036, 0.042, 0.027])
        F = frame(T[i], V(0.45, 0.1, 1))
        bone = f'braid{min(3, int(np.argmin([abs(Q[i][1] - y) for y in (1.36, 1.23, 1.09, 0.955)])))}'
        for sd in (1, -1):
            o = Q[i] + F[:, 2] * sd * w * 0.46 + T[i] * w * 0.32 * (sd > 0)
            bd.add(ell(o, (w * 0.86, w * 0.52, w * 0.50), np.stack([(T[i] * 0.80 - F[:, 2] * sd * 0.60), F[:, 1], np.cross(T[i] * 0.80 - F[:, 2] * sd * 0.60,
                F[:, 1])], 1)), HAIR if sd > 0 else '#9C5E33', bone, 0.0035)
        d += w * 1.02
    bd.add(curve([(0.113, 0.905, 0.170), (0.108, 0.855, 0.178), (0.118, 0.795, 0.176)], [0.018, 0.034, 0.004], 7), HAIR2, 'braid3', 0.006)
    sh.append(bd)
    rb = Made('ribbon')
    rb.lathe((0.113, 0.918, 0.170), (0.02, 1, -0.05), [(0.018, -0.014), (0.028, -0.010), (0.028, 0.010), (0.018, 0.014)], SAGE, 'braid3', 8)
    for sg in (1, -1):
        rb.sweep([(0.113, 0.918, 0.196), (0.113 + 0.028 * sg, 0.932, 0.204), (0.113 + 0.050 * sg, 0.918 + 0.008 * sg, 0.198)], [0.006, 0.016, 0.017], SAGE,
            'braid3', 4, 3, (0, 0, 1), 0.4)
    sh.append(rb)

    sc = Shell('scarf', 0.0090, 540, soft=0.05, light=0.7)
    sc.add(ell((0, 1.578, -0.018), (0.181, 0.182, 0.184)), SCARF, 'head', 0.02)
    sc.add(ell((0, 1.520, -0.110), (0.130, 0.110, 0.095)), SCARF, 'head', 0.05)
    sc.cut(ell((0, 1.520, 0.205), (0.300, 0.260, 0.165)), 0.012, '#D9CDBA')
    sc.cut(plane((0, 1.432, 0), (0, 1, 0.55)), 0.012, '#D9CDBA')
    sc.add(ell((0, 1.428, -0.168), (0.036, 0.030, 0.028)), SCARF, 'head', 0.012)
    for x, k in ((0.055, 1.0), (-0.048, 0.86)):  # the tails of the knot
        sc.add(curve([(0, 1.430, -0.170), (x * 0.5, 1.345, -0.212), (x * 0.95, 1.435 - 0.215 * k, -0.222)], [0.018, 0.036, 0.040], 7, flat=((0, 0.2, 1), 0.34)),
            SCARF, {'tail0': 0.45, 'tail1': 0.55}, 0.008)
    sh.append(sc)
    tr = Made('scarf edge')
    rim = [(0.155, 1.470, -0.020), (0.166, 1.560, 0.030), (0.130, 1.672, 0.066), (0.060, 1.720, 0.088), (0, 1.732, 0.092), (-0.060, 1.720, 0.088),
        (-0.130, 1.672, 0.066), (-0.166, 1.560, 0.030), (-0.155, 1.470, -0.020)]
    ribbon(tr, sc, rim, 0.034, 0.018, SAGE, 'head', 18)
    for a, b, w in (((-0.150, 1.600, 0.055), (-0.205, 1.700, 0.040), 0.024), ((-0.150, 1.595, 0.060), (-0.232, 1.640, 0.050), 0.022),
        ((-0.150, 1.590, 0.060), (-0.215, 1.565, 0.060), 0.018)):
        leaf(tr, a, b, w, 'head', (-0.3, 0.3, 1))
    lavender(tr, (-0.150, 1.60, 0.050), (-0.180, 1.690, 0.070), 'head')
    daisy(tr, (-0.168, 1.602, 0.082), (-0.55, 0.15, 1), 0.040, 'head')
    sh.append(tr)
    return h


def tools(r, sh, bodice, skirt):
    s = Shell('satchel', 0.0085, 270)
    s.add(box((-0.215, 0.775, 0.070), (0.050, 0.078, 0.092), 0.026, rot(0, 8, -8)), LEATHER, 'satchel1', 0)
    s.add(box((-0.238, 0.795, 0.072), (0.036, 0.050, 0.098), 0.022, rot(0, 8, -12)), '#B57F4E', 'satchel1', 0.003)
    sh.append(s)
    g = Made('herbs')
    ribbon(g, bodice, [(0.105, 1.285, -0.07), (0.092, 1.300, 0.01), (0.050, 1.215, 0.13), (-0.040, 1.080, 0.135), (-0.115, 0.985, 0.08)], 0.034, 0.018, LEATHER,
        gown, 11, 0.015)
    g.sweep([(-0.115, 0.985, 0.085), (-0.165, 0.920, 0.085), (-0.205, 0.850, 0.085)], [0.017], LEATHER, {'hips': 0.5, 'satchel0': 0.5}, 4, 3, (-1, 0.3, 0.4), 0.45)
    ribbon(g, bodice, [(0.105, 1.285, -0.07), (0.060, 1.20, -0.13), (-0.04, 1.06, -0.12), (-0.115, 0.985, -0.06)], 0.034, 0.018, LEATHER, gown, 8, 0.012)
    g.sweep([(-0.115, 0.985, -0.065), (-0.170, 0.920, -0.030), (-0.205, 0.850, 0.030)], [0.017], LEATHER, {'hips': 0.5, 'satchel0': 0.5}, 4, 3, (-1, 0.3, 0.0), 0.45)
    g.disc((-0.276, 0.765, 0.078), (-1, -0.15, 0.1), 0.016, 0.008, GOLD, 'satchel1', 7)
    o = V(-0.208, 0.845, 0.070)
    for a, b, w in (((0, 0, 0.05), (-0.035, 0.115, 0.125), 0.030), ((0, 0, 0.03), (0.010, 0.140, 0.060), 0.028),
        ((0, 0, -0.02), (-0.045, 0.120, -0.055), 0.030), ((-0.01, 0, 0.0), (-0.110, 0.075, 0.020), 0.030),
                    ((-0.01, 0, 0.05), (-0.098, 0.030, 0.090), 0.026), ((0, 0, -0.05), (-0.060, 0.045, -0.115), 0.024)):
        leaf(g, o + V(a), o + V(b), w, 'satchel1', (-0.7, 0.5, 0.1))
    lavender(g, o + V(0, 0, 0.02), o + V(-0.055, 0.115, 0.045), 'satchel1')
    lavender(g, o + V(0, 0, 0.0), o + V(-0.020, 0.135, 0.005), 'satchel1')
    daisy(g, o + V(-0.066, 0.055, 0.062), (-0.8, 0.35, 0.6), 0.036, 'satchel1')
    sh.append(g)
    m = Made('mortar', light=0.7)
    m.lathe(r.at('mortar'), (0, 1, 0), [(0, -0.052), (0.040, -0.052), (0.034, -0.038), (0.054, -0.012), (0.063, 0.030), (0.066, 0.040), (0.056, 0.040),
        (0.046, 0.012), (0, 0.006)],
            [STONE] * 4 + ['#8FB3A0', STONE, '#7E9A6A', '#7FB35A'], 'mortar', 10)
    m.sweep([r.at('pestle') + V(0, y, 0) for y in (-0.020, 0.010, 0.075, 0.125, 0.140)], [0.022, 0.017, 0.012, 0.018, 0.010], '#D9C7A6', 'pestle', 6, 5)
    sh.append(m)


def make():
    r = bones()
    sh = []
    b, s = dress(r, sh)
    head(r, sh)
    tools(r, sh, b, s)
    FOLD_L, FOLD_R = V(0.030, 0.955, 0.205), V(-0.040, 0.975, 0.222)

    def folded(p, s_, dy=0.0):
        """Hands laid one in the other before the apron."""
        if s_ == '_L':
            return hold(p, '_L', FOLD_L + V(0.045, dy, -0.005), (-0.90, -0.22, 0.30), (0.10, 0.25, -1), pole=(1, -0.35, -0.7), curl=14)
        return hold(p, '_R', FOLD_R + V(-0.040, dy, 0.012), (0.90, -0.25, 0.30), (-0.12, -0.10, -1), pole=(1, -0.35, -0.7), curl=20)

    def poise(t, sway=1.0):
        p = Pose(r)
        b = wave(t, 2)
        p.move('hips', x=0.022 * sway * wave(t, 1, 0.02), y=-0.020 + 0.003 * b).rot('hips', 0, 4 * sway * wave(t, 1), -2.6 * sway * wave(t, 1))
        p.rot('spine', 1, 0, 1.8 * sway * wave(t, 1)).rot('chest', 1.5 - 1.3 * b, -2 * sway * wave(t, 1, 0.05), 1.6 * sway * wave(t, 1, -0.04))
        return p

    def idle(t):
        # She listens with her head on one side, then tucks the sprig back behind her ear.
        p = poise(t)
        look = keys(t, (0, 0), (0.08, 0), (0.17, 1), (0.34, 1), (0.44, -0.4), (0.80, -0.5), (0.92, 0), (1, 0))
        tuck = dip(t, 0.44, 0.58, 0.72, 0.88)
        p.rot('neck', 1, 6 * look, -3 * tuck).rot('head', 2 + 1.2 * wave(t, 2, -0.1) + 4 * tuck, 15 * look, 4 + 5 * look - 7 * tuck)
        folded(p, '_L', 0.004 * wave(t, 2) - 0.012 * tuck)
        a, bq = FOLD_R + V(-0.040, 0.004 * wave(t, 2), 0.012), V(-0.205, 1.560, 0.135) + V(0, 0.010, 0.012) * np.sin((t - 0.58) * 2 * np.pi * 14) * dip(t, 0.57,
            0.60, 0.68, 0.72)
        hold(p, '_R', a * (1 - tuck) + bq * tuck + V(-0.10, -0.02, 0.12) * np.sin(np.pi * tuck),
            V(0.90, -0.25, 0.30) * (1 - tuck) + V(0.42, 0.86, -0.25) * tuck, V(-0.12, -0.10, -1) * (1 - tuck) + V(0.75, -0.25, -0.60) * tuck,
             pole=(1, -0.5, -0.5 + 0.4 * tuck), curl=20 + 18 * tuck)
        return shut(stand(r, p, 0.004, 9), max(blink(t, 0.10, 0.36, 0.93), 1.2 * dip(t, 0.60, 0.63, 0.70, 0.73)))

    def walk(t):
        p = Pose(r)
        gait(r, p, t, stride_for(WALK_MPS / SCALE, WALK_S), lift=0.060, bob=0.014, sway=0.018, roll=4, twist=8, width=-0.012, toe_out=5)
        p.rot('chest', 2).rot('head', 1.6 * wave(t, 2, 0.3), -2.5 * wave(t, 1, 0.25), 2 - 2 * wave(t, 1, 0.05))
        s_ = wave(t, 1, 0.25)
        # One hand keeps the satchel from swinging, the other swings for both.
        hold(p, '_L', V(0.325, 0.880 + 0.030 * abs(s_), 0.060 - 0.150 * s_), (0.22, -0.92, 0.18 - 0.5 * s_), (-0.9, -0.3, 0.1), pole=(0.7, -0.2, -0.9), curl=14)
        hold(p, '_R', V(-0.130, 1.030 + 0.006 * wave(t, 2), 0.195), (0.84, 0.48, 0.18), (0.10, -0.15, -1), pole=(1, -0.6, -0.4), curl=66)
        return shut(tread(p, 0.11, 0.06), blink(t, 0.4, width=0.05))

    def wave_(t):
        p = poise(0)
        up = dip(t, 0.04, 0.26, 0.78, 1.0)
        w = np.sin((t - 0.26) * 2 * np.pi * 5.2) * dip(t, 0.22, 0.32, 0.70, 0.82)
        lift = dip(t, 0.08, 0.24, 0.30, 0.46)
        p.move('hips', x=0.020 * up, y=0.016 * lift - 0.010 * dip(t, 0, 0.08, 0.1, 0.2)).rot('hips', 0, 5 * up, -3.5 * up).rot('chest', -3 * up, 4 * up, 3 * up)
        p.rot('neck', 0, 0, 3 * up).rot('head', 2 + 3 * up, 3 * up, 4 + 9 * up + 1.5 * w)
        folded(p, '_L')
        hand_ = V(-0.375 - 0.050 * w, 1.480 - 0.012 * abs(w), 0.150)
        hold(p, '_R', (FOLD_R + V(-0.040, 0, 0.012)) * (1 - up) + hand_ * up + V(-0.12, 0, 0.10) * np.sin(np.pi * up),
            V(0.90, -0.25, 0.30) * (1 - up) + V(-0.22 - 0.42 * w, 1, 0.05) * up,
             V(-0.12, -0.10, -1) * (1 - up) + V(0.15, 0.05, 1) * up, pole=(1, -0.7, -0.45), curl=20 - 38 * up)
        return shut(stand(r, p, 0.004, 9), dip(t, 0.30, 0.37, 0.64, 0.72))

    def work(t):
        # Four turns of the pestle, her shoulders in it; then she lifts her face to breathe it in.
        p = poise(t, 0.6)
        smell = dip(t, 0.70, 0.80, 0.88, 0.99)
        a = 2 * np.pi * 4 * np.clip(t / 0.72, 0, 1)
        go = 1 - smell
        c, sn = np.cos(a) * go, np.sin(a) * go
        p.rot('spine', 3 * go).rot('chest', 6 * go + 1.6 * sn, 2.5 * c, 1.0 * c).rot('neck', 7 * go - 2 * smell).rot('head', 15 * go - 3 * smell + 1.0 * sn,
            3 * go, 4 + 5 * smell)
        bowl = V(0.020, 1.020 + 0.070 * smell, 0.265)
        hold(p, '_L', bowl + V(0.062, -0.060, -0.030), (-0.80, 0.05, 0.60), (0.05, 1, 0.0), pole=(1, -0.6, -0.5), curl=6)
        tip = V(0.020, 0.0, 0.0)
        lean = V(0.22 * c, 1, 0.22 * sn) + V(-0.35, 0, 0.1) * 1.0
        lean /= np.linalg.norm(lean)
        foot_ = bowl + tip * 0 + V(0.018 * c, 0.022, 0.018 * sn)
        grip = foot_ + lean * 0.105
        F, N, T_ = r.palm['_R']
        hold(p, '_R', grip + V(-0.062, 0.034, -0.022), (0.86, -0.18, 0.45), (0.18, -0.55, -0.80), pole=(1, -0.25, -0.6), curl=46)
        CR, cp = p.world('chest')
        HR, hp = p.world('hips')
        for j, at, R in (('mortar', bowl, np.eye(3)), ('pestle', foot_ + lean * 0.012, frame(lean, V(0, 0, 1)) @ frame(V(0, 1, 0), V(0, 0, 1)).T)):
            i = r.i(j)
            p.T[i] = HR.T @ (cp + CR @ (at - r.at('chest')) - hp) - r.offset(i)
            p.R[i] = HR.T @ CR @ R
        return shut(stand(r, p, 0.004, 9), max(blink(t, 0.34), 1.2 * dip(t, 0.78, 0.82, 0.92, 0.96)))

    clips = [bake(r, 'idle', 4.0, idle, True), bake(r, 'walk', WALK_S, walk, True), bake(r, 'wave', 1.6, wave_), bake(r, 'work', 2.8, work, True)]
    return Character('hub-healer', r, sh, clips, scale=SCALE, lift=-0.5, extras={'walkMps': WALK_MPS})


# What each colour is made of (matter.py).
MATTER = {SKIN: 'skin', ROSE: 'skin', HAIR: 'hair', HAIR2: 'hair', ROBE: 'cloth', ROBE2: 'cloth', CREAM: 'cloth', SCARF: 'cloth', SAGE: 'cloth', LEAF: 'leather', LILAC: 'leather', LEATHER: 'leather', STONE: 'stone', GOLD: 'metal', '*': 'smooth'}
