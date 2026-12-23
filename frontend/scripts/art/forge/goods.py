"""Everything in the bag that is not a weapon, forged to be photographed: scripts/visual/item-pictures.mjs draws each once, and only the
picture ships. Sizes are a hand's (about 0.3 m) whatever the thing, so one density of paint serves all. `view` is how it is turned to the
camera, in degrees: yaw, pitch, roll."""
import numpy as np

from kit import Arm
from shape import Mesh, blade, boulder, box, crystal, dome, face, hull, join, lathe, leaf, loft, plate, ring, rot, spline, tube
from stuff import bone, cloth, cord, gold, paint, steel, stone, wood

TAU = 2 * np.pi


# ---- shapes these need and a weapon does not -------------------------------------------------------------------------

def ball(r, n=28, m=16, y=1.0, z=1.0):
    t = np.linspace(-np.pi / 2, np.pi / 2, m)
    return lathe([(r * np.cos(a), r * y * np.sin(a)) for a in t], n, squash=z)


def facets(mesh, seed=1):
    """Each flat face its own number, which `jewel` turns into how much light it threw back."""
    g = np.random.default_rng(seed)
    mesh.zone = list(g.uniform(0, 1, len(mesh.f)))
    return mesh


def shell(fn, nu, nv, thick):
    """A skin of its own thickness over fn(u, v) -> point, u and v from 0 to 1."""
    P = np.array([[fn(i / (nu - 1), j / (nv - 1)) for i in range(nu)] for j in range(nv)], float)
    n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    mid = P.reshape(-1, 3).mean(0)
    if ((P - mid) * n).sum() < 0:
        n = -n
    v = np.concatenate([P.reshape(-1, 3), (P - n * thick).reshape(-1, 3)])
    k, at = nu * nv, lambda i, j: j * nu + i
    f = []
    for j in range(nv - 1):
        for i in range(nu - 1):
            q = (at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
            f += [q, tuple(a + k for a in q[::-1])]
    rim = [at(i, 0) for i in range(nu)] + [at(nu - 1, j) for j in range(1, nv)] + [at(i, nv - 1) for i in range(nu - 2, -1, -1)] + [at(0, j) for j in range(nv - 2, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        f.append((b, a, a + k, b + k))
    return Mesh(v, f)


def hoop(rx, rz, r, y=0.0, n=40, m=8, flat=1.0):
    """A ring lying flat round the Y axis."""
    out = []
    for a in np.arange(n) / n * TAU:
        c, s = np.sin(a), np.cos(a)
        out.append([(c * (rx + r * np.cos(b)), y + r * flat * np.sin(b), s * (rz + r * np.cos(b))) for b in np.arange(m) / m * TAU])
    v = np.array(out).reshape(-1, 3)
    f = [(i * m + j, i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j) for i in range(n) for j in range(m)]
    return Mesh(v, f)


def closed(P, r, m=10):
    """A tube round a closed curve."""
    P = np.asarray(P, float)
    n = len(P)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    N = [np.cross(T[0], [0.31, 0.2, 0.93])]
    N[0] /= np.linalg.norm(N[0])
    for t in T[1:]:
        q = N[-1] - t * (N[-1] @ t)
        N.append(q / np.linalg.norm(q))
    # What the frame turned on its way round is given back a little at every step.
    end = N[-1] - T[0] * (N[-1] @ T[0])
    slip = np.arctan2(np.cross(end, N[0]) @ T[0], end @ N[0])
    v = []
    for i in range(n):
        B = np.cross(T[i], N[i])
        for j in range(m):
            a = j / m * TAU + slip * i / n
            v.append(P[i] + r * (np.cos(a) * N[i] + np.sin(a) * B))
    f = [(i * m + j, i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j) for i in range(n) for j in range(m)]
    return Mesh(v, f)


def rope(P, r, turns, strands=3, m=7, ends=False):
    """Strands laid round a curve, as rope is. ends: an open curve, else a closed one."""
    P = np.asarray(P, float)
    n = len(P)
    T = np.gradient(P, axis=0) if ends else np.roll(P, -1, 0) - np.roll(P, 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    N = [np.cross(T[0], [0.31, 0.2, 0.93])]
    N[0] /= np.linalg.norm(N[0])
    for t in T[1:]:
        q = N[-1] - t * (N[-1] @ t)
        N.append(q / np.linalg.norm(q))
    N = np.array(N)
    end = N[-1] - T[0] * (N[-1] @ T[0])
    slip = 0 if ends else np.arctan2(np.cross(end, N[0]) @ T[0], end @ N[0])
    B = np.cross(T, N)
    out = []
    for s in range(strands):
        a = np.arange(n) / n * TAU * turns + s / strands * TAU + slip * np.arange(n) / n
        Q = P + r * 0.54 * (np.cos(a)[:, None] * N + np.sin(a)[:, None] * B)
        out.append(tube(Q, [r * 0.56], n=m) if ends else closed(Q, r * 0.56, m))
    return join(out)


# ---- stuffs ----------------------------------------------------------------------------------------------------------

def jewel(colour, deep, lite, seed=0.0, metal=0.42, light=0.30, inner=30):
    """A cut stone: every facet its own share of the light (facets()), and a fire inside."""
    def make(g):
        # The facets behind, seen through the ones in front: small flat pieces, each with its own light.
        z = g.attr('zone') * 0.80 + g.cell_id(inner, at=g.vec(g.x * 1.4 + g.z, g.y, g.z * 0.8 - g.x * 0.5), seed=seed) * 0.34 - 0.07
        cloud = g.noise(9, 3, seed=seed)
        t = (z * 0.96 + (cloud - 0.5) * 0.22).clamp()
        c = g.ramp(t, [(0.0, deep), (0.45, colour), (0.80, colour), (1.0, lite)])
        c = g.mix(c, lite, g.edge().step(0.35, 0.9) * 0.6)
        return dict(colour=c, rough=0.05 + z * 0.05, metal=g.const(metal), height=g.const(0), glow=g.scale(c, t * t * light + 0.05))
    return make


def gilt(rough=0.2, hammer=0.3, seed=0.0, warm=0.27, tint='#FF8C12'):
    """Gold for a picture: a mirror of blue sky turns yellow metal green, so this one is redder and keeps a warmth of its own."""
    under = gold('#FFB42E', '#9A3E04', rough=rough, hammer=hammer, seed=seed)

    def make(g):
        out = under(g)
        out['glow'] = g.scale(g.mix(tint, '#FFD060', g.edge().step(0.2, 0.7)), (1 - g.nook()).clamp() * warm)
        return out
    return make


def glass(colour='#DDF4FF', body=0.03):
    def make(g):
        e = g.edge().step(0.2, 0.8)
        return dict(colour=g.mix(g.scale(colour, 0.25), '#FFFFFF', e * 0.8), rough=g.const(0.04), metal=g.const(0), height=g.const(0), clear=(e * 0.4 + body).clamp())
    return make


def brew(colour, deep, lite, seed=0.0, top=0.1):
    """What a flask holds: dark at the foot, bright where the light comes through, bubbles rising."""
    def make(g):
        swirl = g.noise(15, 4, 0.55, warp=2.2, seed=seed)
        bub = g.cells(62, seed=seed).step(0.30, 0.20) * g.noise(26, 2, seed=seed + 3).step(0.46, 0.56)
        t = (g.y / top * 0.55 + swirl * 0.75).clamp()
        c = g.mix(g.ramp(t, [(0.0, deep), (0.5, colour), (1.0, lite)]), '#FFFFFF', bub * 0.45)
        return dict(colour=c, rough=g.const(0.10), metal=g.const(0), height=g.const(0), glow=g.scale(c, t * 0.42 + 0.08))
    return make


def cork(seed=0.0):
    def make(g):
        pit, cloud = g.cells(170, seed=seed).step(0.28, 0.1) * g.noise(60, 2, seed=seed).step(0.4, 0.6), g.noise(50, 4, seed=seed)
        c = g.mix(g.mix('#B87A3F', '#E8B878', cloud), '#5A3215', (pit + g.nook()).clamp())
        return dict(colour=c, rough=g.const(0.85), metal=g.const(0), height=pit * -0.002 + cloud * 0.001)
    return make


def hide(colour, dark, seed=0.0, rough=0.5):
    """Oiled hide: folds, worn pale corners, dark seams."""
    def make(g):
        pore, fold, big = g.cells(330, 'SMOOTH_F1', seed=seed, smooth=0.6), g.noise(42, 4, 0.6, seed=seed), g.noise(11, 3, seed=seed + 2)
        e, n = g.edge(), g.nook()
        c = g.mix(dark, colour, (fold * 0.6 + big * 0.55 + pore * 0.25 - 0.05).clamp())
        c = g.mix(c, g.scale(dark, 0.4), (n * 1.25).clamp())
        c = g.mix(c, g.mix(colour, '#FFE3B8', 0.6), e.step(0.2, 0.75) * 0.75)
        return dict(colour=c, rough=rough + (fold - 0.5) * 0.3 - e * 0.1, metal=g.const(0), height=fold * 0.0022 + pore * 0.0007)
    return make


CREAM = cloth('#FFE9BE', seed=1, weave=500)
DARK = paint('#1B1210', rough=0.9)


# ---- potions ---------------------------------------------------------------------------------------------------------

def _potion(name, profile, fill, stuff, view=(20, 12, 0), charm=None):
    a = Arm(name, sizes=((1024, 1024),), density=900, extras={'view': view})
    a.add(lathe(spline(profile, 40), 56), glass(), kind='ice', sharp=80)
    a.add(lathe([(max(r - 0.0075, 1e-4), y) for r, y in (*spline(fill[:-1], 26), fill[-1])], 48), stuff, sharp=70)
    r, y = profile[-1]
    a.add(hoop(r - 0.002, r - 0.002, 0.0085, y - 0.004, 32), glass('#F2FCFF', 0.5), kind='ice', sharp=80)
    a.add(lathe([(r - 0.012, y - 0.040), (r - 0.010, y - 0.004), (r - 0.002, y + 0.006), (r - 0.001, y + 0.034), (r - 0.007, y + 0.041)], 20), cork(), sharp=40)
    for i in range(3):
        a.add(hoop(r - 0.001, r - 0.001, 0.0056, y - 0.020 - i * 0.0098, 36), cord('#F0CB7C', '#8A5A22', pitch=0.008), sharp=80)
    if charm:
        charm(a)
    return a


def health_potion():
    glassy = [(0.040, 0.0), (0.066, 0.004), (0.094, 0.030), (0.110, 0.070), (0.110, 0.104), (0.096, 0.142), (0.068, 0.170), (0.038, 0.186), (0.031, 0.200), (0.031, 0.256)]
    fill = [(0.040, 0.007), (0.066, 0.011), (0.094, 0.034), (0.110, 0.070), (0.110, 0.104), (0.103, 0.128), (0.090, 0.148), (0.02, 0.149)]

    def heart(a):
        t = np.linspace(0, TAU, 34, endpoint=False)
        o = np.stack([16 * np.sin(t) ** 3, 13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t)], 1)[::-1] * 0.00175
        a.add(plate(o + [0, 0.080], 0.007, 0.004, z=0.112), gilt(rough=0.2), sharp=30)
        a.add(plate(o * 0.66 + [0, 0.081], 0.004, 0.003, z=0.120), jewel('#FF2B45', '#A00020', '#FFB0B8'), sharp=20)
        a.add(tube([(-0.032, 0.186, 0.018), (-0.034, 0.150, 0.070), (-0.018, 0.108, 0.112)], [0.0028], n=6, steps=12), gilt(), sharp=80)
        a.add(tube([(0.032, 0.186, 0.018), (0.034, 0.150, 0.070), (0.018, 0.108, 0.112)], [0.0028], n=6, steps=12), gilt(), sharp=80)
    return _potion('health-potion', glassy, fill, brew('#FF0014', '#B00010', '#FF4A1A', 1, top=0.15), charm=heart)


def mana_potion():
    glassy = [(0.074, 0.0), (0.094, 0.006), (0.098, 0.020), (0.088, 0.056), (0.066, 0.112), (0.046, 0.164), (0.034, 0.196), (0.029, 0.214), (0.029, 0.272)]
    fill = [(0.074, 0.007), (0.094, 0.012), (0.098, 0.022), (0.088, 0.056), (0.066, 0.112), (0.054, 0.142), (0.01, 0.143)]

    def star(a):
        o = np.array([[(0.030 if k % 2 == 0 else 0.0115) * np.sin(k / 8 * TAU), (0.030 if k % 2 == 0 else 0.0115) * np.cos(k / 8 * TAU)] for k in range(8)])[::-1]
        a.add(plate(o * 1.22, 0.004, 0.002).at(0, 0.062, 0.086, rot(-20)), steel('#EAF2FA', '#7A8796', rough=0.2), sharp=20)
        a.add(plate(o * 0.72, 0.004, 0.003).at(0, 0.063, 0.092, rot(-20)), jewel('#49C8FF', '#0A5FC0', '#E4FAFF'), sharp=15)
        a.add(hoop(0.0905, 0.0905, 0.0042, 0.034, 44), steel('#EAF2FA', '#7A8796', rough=0.2), sharp=80)
    return _potion('mana-potion', glassy, fill, brew('#0A62FF', '#0B1EB0', '#38DCFF', 4, top=0.15), charm=star)


# ---- drops -----------------------------------------------------------------------------------------------------------

def bone_():
    a = Arm('bone', density=1100, sizes=((1024, 512),), extras={'view': (12, 8, -48)})
    st = bone('#FFF3D6', '#B08A52', seed=2)
    a.add(tube([(0.004, -0.120, 0), (-0.004, -0.04, 0), (-0.004, 0.04, 0), (0.004, 0.120, 0)], [0.030, 0.0195, 0.0175, 0.0185, 0.030], n=18, steps=20), st, sharp=80)
    for y, s in ((0.132, 1), (-0.132, -1)):
        for x in (1, -1):
            a.add(ball(0.030, 20, 12, y=1.05).at(x * 0.023, y + s * 0.004, 0, rot(0, 0, -x * s * 22)), st, sharp=80)
    return a


def leather_():
    a = Arm('leather', density=900, sizes=((1024, 1024),), extras={'view': (-32, 20, 0)})
    st, inner = hide('#C9702E', '#7A3A14', 3), hide('#F0C48E', '#B8814C', 5)
    # A hide rolled up: one long sheet wound inward, its soft side showing at the end.
    turns, half, n = 1.9, 0.135, 90
    P = []
    for i in range(n):
        u = i / (n - 1)
        t = u * TAU * turns
        r = 0.078 - 0.048 * u
        P.append((r * np.cos(t - 0.6), r * np.sin(t - 0.6)))
    P = np.array(P)
    tail = [(P[0][0] + 0.004 * k, P[0][1] - 0.022 * k) for k in range(3, 0, -1)]
    P = np.vstack([tail, P])
    d = np.gradient(P, axis=0)
    nrm = np.stack([d[:, 1], -d[:, 0]], 1) / np.linalg.norm(d, axis=1, keepdims=True)
    wob = lambda k: half + 0.006 * np.sin(k * 0.9)
    for lo, hi, stf in ((0.0, 0.0062, st), (-0.0045, 0.0, inner)):
        rings = [[(-wob(k), *(P[k] + nrm[k] * hi)), (wob(k + 2), *(P[k] + nrm[k] * hi)), (wob(k + 2), *(P[k] + nrm[k] * lo)), (-wob(k), *(P[k] + nrm[k] * lo))] for k in range(len(P))]
        a.add(loft(rings), stf, sharp=50, bevel=0.0012)
    for x in (-0.066, 0.066):
        for k in (-1, 1):
            a.add(hoop(0.0865, 0.0865, 0.0062, k * 0.0062, 44).at(x, 0, 0, rot(0, 0, 90)), CREAM, sharp=80)
        a.add(ball(0.0125, 12, 8).at(x, 0.066, 0.064), CREAM, sharp=80)
        for s in (1, -1):
            a.add(tube([(x, 0.066, 0.068), (x + s * 0.016, 0.052, 0.082), (x + s * 0.022, 0.022, 0.092)], [0.0055, 0.0055, 0.003], n=7, steps=8), CREAM, sharp=80)
    return a


def iron_nugget():
    a = Arm('iron-nugget', density=1000, sizes=((1024, 1024),), extras={'view': (18, 24, 0)}, wear=(0.006, 0.014, 0.05))
    g = np.random.default_rng(11)
    met = steel('#C9CED6', '#4E545E', rough=0.22, hammer=1.6, brushed=0.2, scratch=0.2, seed=4)
    ore = stone('#D9793F', '#7A3516', seed=2, grain=0.8)
    for (x, y, z), s, r in (((-0.050, 0.052, 0.0), 0.078, 0), ((0.066, 0.040, -0.010), 0.058, 40), ((0.018, 0.034, 0.078), 0.046, 80), ((0.026, 0.104, -0.026), 0.048, 120)):
        a.add(boulder(g, (s, s * 0.82, s * 0.86), 34).at(x, y, z, rot(r * 0.3, r, r * 0.5)), met, sharp=14, bevel=0.0035)
        for front in (1, 0):
            d = g.normal(size=3)
            d[2] = abs(d[2]) + 0.8 * front
            d /= np.linalg.norm(d)
            a.add(boulder(g, (s * 0.40, s * 0.36, s * 0.40), 18).at(*(np.array([x, y, z]) + d * s * 0.74)), ore, sharp=14, bevel=0.002)
    return a


def _brilliant(r, h, seed=1):
    pts = [(0, -0.98 * h, 0)]
    for n, rr, y, off in ((8, 0.56, 0.40, 0), (8, 0.82, 0.25, 0.5), (16, 1.0, 0.055, 0.25), (16, 1.0, -0.035, 0.25), (8, 0.56, -0.44, 0)):
        for k in range(n):
            t = (k + off) / n * TAU
            pts.append((r * rr * np.cos(t), y * h, r * rr * np.sin(t)))
    return facets(hull(pts), seed)


def emerald():
    a = Arm('emerald', density=1500, sizes=((1024, 512),), extras={'view': (-24, 0, 14)})
    pts = []
    for w, h, y, c in ((0.040, 0.066, 0.058, 0.016), (0.056, 0.084, 0.050, 0.021), (0.070, 0.099, 0.034, 0.026), (0.080, 0.109, 0.012, 0.030), (0.080, 0.109, 0.002, 0.030), (0.056, 0.084, -0.036, 0.022), (0.026, 0.050, -0.066, 0.010)):
        for sx in (1, -1):
            for sy in (1, -1):
                pts += [(sx * w, y, sy * (h - c)), (sx * (w - c), y, sy * h)]
    m = facets(hull(pts), 7)
    a.add(m.at(R=rot(68)), jewel('#0CC85C', '#005C30', '#A8FFC8', 2, inner=22, light=0.35), sharp=6)
    return a


def diamond():
    a = Arm('diamond', density=1500, sizes=((1024, 512),), extras={'view': (10, 14, -12)})
    a.add(_brilliant(0.125, 0.155, 5), jewel('#56D8F5', '#0F8AC8', '#FFFFFF', 3, light=0.36), sharp=6)
    return a


def arrow():
    a = Arm('arrow', density=1100, sizes=((1024, 512),), extras={'view': (26, 6, -46)})
    a.add(tube([(0, -0.200, 0), (0, 0.150, 0)], [0.0078], n=12, steps=6), wood('#E0A862', '#94602A', seed=3), sharp=60)
    rows = [dict(y=0.138, w=0.010, t=0.0075, e=0.003), dict(y=0.150, w=0.034, t=0.0085, e=0.010), dict(y=0.158, w=0.036, t=0.0085, e=0.012), dict(y=0.226, w=0.0010, t=0.0014, e=0.0006)]
    a.add(blade(rows), steel('#D5DEE8', '#5F6B78', rough=0.26, hammer=0.6), sharp=10)
    for y in (0.108, 0.116, 0.124, 0.132):
        a.add(hoop(0.0085, 0.0085, 0.0044, y, 20), CREAM, sharp=80)
    for k in range(3):
        R = rot(0, k * 120 + 20, 0)
        for i in range(9):
            y = -0.186 + i * 0.0125
            w = 0.036 * np.sin(np.clip((i + 1.3) / 10.4, 0, 1) * np.pi) ** 0.45
            o = [(0.006, y), (0.006 + w, y + 0.019), (0.006 + w, y + 0.0305), (0.006, y + 0.0128)]
            a.add(plate(o[::-1], 0.0016, 0.0004).at(R=R), paint(('#FF4B3A', '#E22B2B')[i % 2] if k else ('#FFF4E0', '#F2DDBE')[i % 2], rough=0.6), sharp=30)
    a.add(hoop(0.0085, 0.0085, 0.0042, -0.078, 20), CREAM, sharp=80)
    a.add(hoop(0.0085, 0.0085, 0.0042, -0.194, 20), CREAM, sharp=80)
    return a


def spider_eye():
    a = Arm('spider-eye', density=800, sizes=((1024, 1024),), extras={'view': (-14, 6, 0)})
    fur = hide('#6B3FA0', '#2B1450', 6, rough=0.7)

    def eye_(g):
        r = (g.x * g.x + g.y * g.y).sqrt()
        cloud = g.noise(34, 4, warp=1.0)
        fib = g.noise(1.0, 3, at=g.vec(g.atan2(g.x, g.y) * 7, r * 22, 0))
        c = g.ramp((r / 0.094 + (cloud - 0.5) * 0.16 + (fib - 0.5) * 0.30).clamp(), [(0.0, '#FFE36A'), (0.30, '#FF8A1E'), (0.60, '#F01E2C'), (1.0, '#6E0018')])
        slit = ((g.x / 0.017).pow(2) + (g.y / 0.056).pow(2)).step(1.12, 0.86) * g.z.step(0, 0.01)
        c = g.mix(c, '#12030A', slit)
        return dict(colour=c, rough=g.const(0.06), metal=g.const(0), height=g.const(0), glow=g.scale(c, (1 - slit) * 0.34))
    a.add(ball(0.094, 40, 26), eye_, sharp=80)
    socket = shell(lambda u, v: (lambda t, p: (np.sin(p) * np.sin(t) * 0.102, np.sin(p) * np.cos(t) * 0.102, np.cos(p) * 0.102))(u * TAU, 0.95 + 0.14 * np.sin(u * TAU * 7) * 0.4 + v * (np.pi - 0.98)), 57, 12, 0.012)
    a.add(socket, fur, sharp=80)
    g = np.random.default_rng(3)
    for i in range(13):
        t = i / 13 * TAU + 0.12
        d = np.array([np.sin(t), np.cos(t), 0.12])
        p = d * [0.092, 0.092, 0.35]
        q = np.array([np.sin(t + 0.25), np.cos(t + 0.25), -0.10])
        long = g.uniform(0.045, 0.070)
        a.add(tube([p, p + d * long * 0.55, p + d * long * 0.7 + q * long * 0.4], [0.012, 0.0075, 0.0006], n=7, steps=9), fur, sharp=80)
    for x, y, r in ((0.082, 0.082, 0.026), (-0.086, 0.080, 0.022), (0.100, -0.062, 0.018)):
        a.add(ball(r, 20, 12).at(x, y, 0.040), jewel('#FF2A3C', '#8C0018', '#FFC0A0', light=0.5), sharp=80)
    return a


def string_():
    a = Arm('string', density=420, sizes=((1024, 1024), (2048, 2048)), extras={'view': (10, 10, 0)})
    fibre = [cloth(c, seed=i, weave=700) for i, c in enumerate(('#FFF0D0', '#EBCF9C', '#FFFAEC'))]
    a.add(ball(0.080), fibre[1], sharp=80)
    g = np.random.default_rng(8)
    axes = [(20, 0), (74, 30), (112, -40), (52, 100), (150, 70), (96, 150)]
    for i, (tilt, yaw) in enumerate(axes):
        R = rot(tilt + g.uniform(-6, 6), yaw, 0)
        for k in range(-2, 3):
            y = k * 0.0165 + (0.034 if i % 2 else -0.022)
            r = np.sqrt(max(0.0885 ** 2 - y * y, 0)) + 0.0042 * (i % 3)
            t = np.linspace(0, TAU, 56, endpoint=False)
            P = np.stack([r * np.sin(t), np.full(56, y), r * np.cos(t)], 1) @ R.T
            a.add(closed(P, 0.0086, 9), fibre[(i + k) % 3], sharp=80)
    tail = spline([(0.060, -0.060, 0.050), (0.105, -0.098, 0.050), (0.150, -0.088, 0.030), (0.165, -0.050, 0.020), (0.135, -0.040, 0.030)], 70)
    a.add(rope(tail, 0.0092, 12, strands=2, m=6, ends=True), fibre[0], sharp=80)
    return a


def ender_pearl():
    a = Arm('ender-pearl', density=800, sizes=((1024, 512),), extras={'view': (0, 0, 0)})

    def pearl(g):
        s = g.noise(10, 5, 0.6, warp=3.4, seed=2)
        fine = g.noise(26, 4, 0.6, warp=2.0, seed=5)
        r = (g.x * g.x + (g.y + 0.012).pow(2)).sqrt()
        c = g.ramp((s * 1.15 - 0.12 + (fine - 0.5) * 0.3).clamp(), [(0.0, '#04243C'), (0.36, '#046E74'), (0.56, '#12DDB0'), (0.72, '#C2FFE8'), (0.86, '#B78CFF')])
        lit = (s.step(0.46, 0.72) * 0.55 + r.step(0.075, 0.0) * 0.35)
        return dict(colour=c, rough=g.const(0.05), metal=g.const(0.25), height=g.const(0), glow=g.scale(c, lit))
    a.add(ball(0.112, 48, 30), pearl, sharp=80)
    for i, (t, r, s) in enumerate(((0.7, 0.134, 0.018), (2.3, 0.132, 0.012), (3.9, 0.134, 0.016), (5.4, 0.134, 0.011))):
        a.add(facets(crystal(s * 2.6, s, 5, 0.5, seed=i), i).at(r * np.sin(t), r * np.cos(t), 0.03, rot(0, 0, -np.degrees(t))), jewel('#B46BFF', '#5A1FB0', '#EBD5FF', light=0.6), sharp=8)
    return a


def _star(R, r, h, n=5):
    v = [(0, 0, h), (0, 0, -h)]
    for k in range(2 * n):
        q = R if k % 2 == 0 else r
        t = k / (2 * n) * TAU
        v.append((q * np.sin(t), q * np.cos(t), 0))
    f = []
    for k in range(2 * n):
        i, j = 2 + k, 2 + (k + 1) % (2 * n)
        f += [(0, j, i), (1, i, j)]
    return Mesh(v, f)


def star_fragment():
    a = Arm('star-fragment', density=1500, sizes=((1024, 512),), extras={'view': (-20, 4, 12)})
    m = _star(0.150, 0.066, 0.046)
    m.zone = [0.12 + 0.8 * ((k // 2) % 2) for k in range(len(m.f))]
    a.add(m, jewel('#FFC21A', '#F07800', '#FFF9D0', 1, metal=0.5, light=0.55), sharp=6)
    for i, (x, y, s) in enumerate(((0.150, 0.095, 0.024), (-0.152, 0.064, 0.017), (0.118, -0.128, 0.018))):
        q = _star(s, s * 0.32, s * 0.4, 4)
        q.zone = [0.9] * len(q.f)
        a.add(q.at(x, y, 0.02), jewel('#FFE36A', '#FFB01A', '#FFFFFF', light=0.9), sharp=6)
    return a


def dragon_scale():
    a = Arm('dragon-scale', density=900, sizes=((1024, 1024),), extras={'view': (-18, 4, 6)})

    def scale(tone, deep, seed):
        def make(g):
            r = ((g.x * 1.25).pow(2) + (g.y + 0.10).pow(2)).sqrt() * 0.9
            wave = ((r * 78).sin() * 0.5 + 0.5)
            fine = g.noise(1.0, 3, at=g.vec(g.atan2(g.x, g.y + 0.10) * 16, r * 9 + seed, 0))
            e, n = g.edge(), g.nook()
            c = g.ramp((r / 0.30 + (fine - 0.5) * 0.35).clamp(), [(0.0, deep), (0.45, tone), (0.86, '#FF6A3A'), (1.0, '#FFC25A')])
            c = g.mix(c, g.scale(c, 0.45), (wave.step(0.35, 0.0) * 0.7 + n).clamp())
            c = g.mix(c, '#FFE0A0', e.step(0.3, 0.9) * 0.5)
            return dict(colour=c, rough=0.22 + fine * 0.12, metal=g.const(0.6), height=wave * 0.0022 + fine * 0.0006)
        return make

    def p(u, v, w, h):
        y = v * 2 - 1
        half = np.sqrt(max(1 - y ** 2, 0.0)) if y > -0.05 else 0.9987 * (1 - ((-0.05 - y) / 0.95) ** 2.1) + 0.004
        q = (u * 2 - 1) * half
        return np.array([q * w, y * h, 0.034 * (1 - q * q) - 0.028 * y * y + 0.016 * np.exp(-(q / 0.10) ** 2) * (0.7 - 0.5 * y)])

    def one(at, k, tilt, tone, deep, seed):
        w, h = 0.074 * k, 0.098 * k
        R = rot(-13, 0, tilt)
        a.add(shell(lambda u, v: p(u, v, w, h), 23, 27, 0.009).at(*at, R), scale(tone, deep, seed), sharp=50)
        rim = [p(0, v, w, h) for v in np.linspace(0.62, 0.004, 26)] + [p(1, v, w, h) for v in np.linspace(0.004, 0.62, 26)]
        a.add(tube(rim, [0.0012, 0.0046, 0.0052, 0.0052, 0.0046, 0.0012], n=8).at(*at, R), gilt(0.22, 0.2, seed), sharp=80)
    # Three rows as they lay on its hide, each over the one below.
    for i, (x, y, z, k, tilt) in enumerate(((0.0, -0.092, -0.030, 1.0, 0), (-0.064, -0.026, -0.012, 1.0, -7), (0.064, -0.026, -0.012, 1.0, 7), (-0.108, 0.046, 0.004, 0.86, -16), (0.108, 0.046, 0.004, 0.86, 16), (0.0, 0.052, 0.014, 1.08, 0))):
        one((x, y, z), k, tilt, ('#E01E38', '#C81440', '#F02E2E')[i % 3], '#4A083E', i * 3)
    return a


def coin():
    a = Arm('coin', density=900, sizes=((1024, 512),), extras={'view': (28, -8, 8)}, wear=(0.004, 0.010, 0.04))
    R, T = 0.082, 0.0125
    au = gilt(rough=0.17, hammer=0.2, warm=0.42, tint='#FFB81E')
    prof = [(R - 0.004, -T / 2), (R, -T / 2 + 0.0025), (R, T / 2 - 0.0025), (R - 0.004, T / 2), (R - 0.013, T / 2), (R - 0.0175, T / 2 - 0.0042)]
    a.add(lathe(prof, 64).at(R=rot(90)), au, sharp=30)
    flame = spline([(0, -0.042), (0.024, -0.030), (0.031, -0.006), (0.020, 0.018), (0.014, 0.004), (0.006, 0.026), (-0.006, 0.046), (-0.012, 0.018), (-0.026, 0.004), (-0.030, -0.014), (-0.020, -0.034), (0, -0.042)], 45)[:-1]

    def pale(g):
        c = g.mix('#FFD45A', '#FFF6C4', g.edge().step(0.1, 0.6))
        return dict(colour=c, rough=g.const(0.2), metal=g.const(0.6), height=g.const(0), glow=g.scale(c, 0.35))
    a.add(plate(flame * 1.08, 0.0045, 0.0026, z=T / 2 - 0.002), pale, sharp=30)
    return a


# ---- crowns and relics -----------------------------------------------------------------------------------------------

def _band(R, y0, y1, thick, fn=None, n=97):
    top = fn or (lambda t: y1)
    return shell(lambda u, v: (np.sin(u * TAU) * R * (1 + 0.05 * v), y0 + (top(u * TAU) - y0) * v, np.cos(u * TAU) * R * (1 + 0.05 * v)), n, 7, thick)


def golden_crown():
    a = Arm('golden-crown', density=800, sizes=((1024, 1024),), extras={'view': (14, 17, 0)})
    au = gilt(rough=0.17, hammer=0.3)
    k = 6
    tooth = lambda t: 0.070 + 0.072 * (1 - abs(((t / TAU * k) % 1) * 2 - 1)) ** 1.35
    R = 0.108
    a.add(_band(R, 0.0, 0, 0.008, tooth, 145), au, sharp=40)
    for y in (0.004, 0.050):
        a.add(hoop(R + 0.001 + y * 0.03, R + 0.001 + y * 0.03, 0.0062, y, 56), au, sharp=80)
    a.add(lathe([(0.099, 0.006), (0.102, 0.046), (0.096, 0.072), (0.060, 0.094), (0.0, 0.100)], 28), cloth('#C2143A', 3, 400), sharp=80)
    for i in range(k):
        t = (i + 0.5) / k * TAU
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(ball(0.0125, 16, 10).at(*(d * R * 1.05 + [0, 0.150, 0])), au, sharp=80)
        out = face(d)
        c = (('#FF2D4C', '#96001E', '#FFC2C8'), ('#2E8BFF', '#0A3AA8', '#CFE8FF'), ('#17D873', '#007A3C', '#C8FFDD'))[i % 3]
        a.add(hoop(0.0165, 0.0195, 0.0036, 0, 24).at(*(d * (R + 0.007) + [0, 0.027, 0]), out), au, sharp=80)
        a.add(facets(hull([(0.0155 * r * np.cos(q / 8 * TAU), y, 0.0185 * r * np.sin(q / 8 * TAU)) for r, y in ((1, -0.002), (1, 0.004), (0.55, 0.012)) for q in range(8)]), i).at(*(d * (R + 0.006) + [0, 0.027, 0]), out), jewel(*c, light=0.4), sharp=8)
        t = i / k * TAU
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(ball(0.0085, 14, 8).at(*(d * (R + 0.006) + [0, 0.027, 0])), paint('#FFF8EA', rough=0.15), sharp=80)
    return a


def crown_of_the_dragon_king():
    a = Arm('crown-of-the-dragon-king', density=800, sizes=((1024, 1024),), extras={'view': (14, 14, 0)})
    au = gilt(rough=0.20, hammer=0.8, seed=2)
    dark = steel('#4A3A6E', '#160E2C', rough=0.26, hammer=1.0, shine='#C6A8FF', seed=3)
    R = 0.106
    a.add(_band(R, 0.0, 0, 0.010, lambda t: 0.056 + 0.026 * abs(np.cos(t * 3.5)) ** 3, 113), dark, sharp=40)
    for y in (0.004, 0.047):
        a.add(hoop(R + 0.002 + y * 0.03, R + 0.002 + y * 0.03, 0.0068, y, 56), au, sharp=80)
    a.add(lathe([(0.097, 0.006), (0.100, 0.046), (0.090, 0.056), (0.0, 0.060)], 28), cloth('#5E0A2A', 3, 400), sharp=80)

    def horn_(g):
        t = (g.y / 0.22).clamp()
        ribs = ((g.y * 330).sin() * 0.5 + 0.5)
        c = g.ramp(t, [(0.0, '#2A1430'), (0.35, '#7A1F2E'), (0.7, '#F0702A'), (1.0, '#FFE2A0')])
        c = g.mix(c, g.scale(c, 0.5), ribs.step(0.4, 0.0) * (1 - t) * 0.8)
        return dict(colour=g.mix(c, '#FFE8C0', g.edge().step(0.3, 0.9) * 0.5), rough=g.const(0.28), metal=g.const(0.1), height=ribs * 0.0022)
    for i in range(7):
        t = i / 7 * TAU
        big = 1.0 if i in (1, 6) else 0.62 if i in (0,) else 0.74
        d, s = np.array([np.sin(t), 0, np.cos(t)]), np.array([np.cos(t), 0, -np.sin(t)])
        lean = 1 if t < np.pi else -1
        P = [d * R + [0, 0.040, 0], d * (R + 0.030 * big) + [0, 0.040 + 0.052 * big, 0], d * (R + 0.034 * big) + s * lean * 0.006 + [0, 0.040 + 0.112 * big, 0], d * (R + 0.004 * big) + s * lean * 0.014 * big + [0, 0.040 + 0.172 * big, 0]]
        a.add(tube(P, [0.0215 * big + 0.003, 0.0175 * big, 0.0105 * big, 0.0008], n=12, steps=20), horn_, sharp=80)
        a.add(hoop(0.022 * big + 0.004, 0.022 * big + 0.004, 0.0044, 0, 24).at(*(d * (R + 0.006) + [0, 0.054, 0]), rot(np.cos(t) * 18, 0, -np.sin(t) * 18)), au, sharp=80)
    for i in range(7):
        t = (i + 0.5) / 7 * TAU
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(ball(0.009, 14, 8).at(*(d * (R + 0.008) + [0, 0.026, 0])), au, sharp=80)
    a.add(plate(np.array([(0, -0.030), (0.024, -0.004), (0.020, 0.022), (0, 0.036), (-0.020, 0.022), (-0.024, -0.004)]) * 1.16, 0.006, 0.003, z=R + 0.012).at(0, 0.028, 0), au, sharp=25)
    m = facets(hull([(x * k, y * k, z) for k, z in ((1, 0), (1, 0.006), (0.52, 0.017)) for x, y in ((0, -0.027), (0.020, -0.004), (0.017, 0.019), (0, 0.030), (-0.017, 0.019), (-0.020, -0.004))]), 4)
    a.add(m.at(0, 0.029, R + 0.016), jewel('#FF3A1E', '#A00810', '#FFE08A', light=0.9), sharp=8)
    return a


def ember_fang():
    a = Arm('ember-fang', density=900, sizes=((1024, 1024),), extras={'view': (-18, 6, 0)})

    def fang(g):
        t = ((0.055 - g.y) / 0.20).clamp()
        streak = g.noise(1.0, 3, at=g.vec(g.x * 60, g.y * 14, g.z * 60))
        c = g.ramp((t + (streak - 0.5) * 0.25).clamp(), [(0.0, '#8C4A20'), (0.25, '#F2CE92'), (0.6, '#FFF2D2'), (1.0, '#FFD08A')])
        d = g.cells(17, 'DISTANCE_TO_EDGE', at=g.vec(g.x * 1.1 + (streak - 0.5) * 0.03, g.y * 0.55, g.z), seed=3)
        w = t.step(0.95, 0.15) * 0.075 + 0.012
        fire = g.step(d / w, 1.0, 0.4)
        halo = g.step(d / w, 3.6, 0.6)
        c = g.mix(g.mix(c, '#7A2208', halo * 0.7), '#3A0800', fire)
        return dict(colour=c, rough=g.const(0.24), metal=g.const(0), height=g.step(d / w, 1.6, 0.5) * -0.003 + streak * 0.0005,
                    glow=g.mix(g.scale('#FF4A08', halo * 0.35), g.mix('#FF5A0A', '#FFD24A', g.step(d / w, 0.7, 0.1)), fire))
    P = [(-0.026, 0.070, 0), (-0.018, 0.020, 0), (0.000, -0.045, 0), (0.042, -0.110, 0), (0.086, -0.142, 0)]
    a.add(tube(P, [0.053, 0.050, 0.040, 0.022, 0.0010], n=24, steps=26), fang, sharp=80)
    au = gilt(rough=0.2, hammer=0.5)
    base = np.array([-0.026, 0.066, 0])
    R = rot(0, 0, 9)
    a.add(lathe([(0.058, -0.020), (0.062, -0.012), (0.060, 0.012), (0.054, 0.024), (0.034, 0.040), (0.018, 0.046), (0.016, 0.056)], 28).at(*base, R), au, sharp=40)
    for y in (-0.014, 0.014):
        a.add(hoop(0.0615, 0.0615, 0.0058, y, 40).at(*base, R), au, sharp=80)
    for i in range(8):
        t = i / 8 * TAU
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(facets(hull([(0.0105 * r * np.cos(q / 6 * TAU), y, 0.0105 * r * np.sin(q / 6 * TAU)) for r, y in ((1, 0), (1, 0.003), (0.5, 0.008)) for q in range(6)]), i).at(*(base + R @ (d * 0.060)), R @ face(d)), jewel('#FF5A1E', '#B01808', '#FFE08A', light=0.8), sharp=8)
    top = base + R @ np.array([0, 0.066, 0])
    a.add(hoop(0.015, 0.015, 0.0050, 0, 26).at(*top, R @ rot(90)), au, sharp=80)
    for s in (1, -1):
        Q = spline([top + [0, 0.010, 0], top + [s * 0.022, 0.034, 0.004 * s], top + [s * 0.056, 0.034, 0], top + [s * 0.078, 0.004, -0.01]], 40)
        a.add(rope(Q, 0.0092, 6, strands=3, m=6, ends=True), hide('#8A3B1C', '#3A140A', 3), sharp=80)
    return a


def lodestone():
    a = Arm('lodestone', density=850, sizes=((1024, 1024),), extras={'view': (20, 14, 0)}, wear=(0.005, 0.013, 0.05))
    g = np.random.default_rng(23)
    rock = stone('#5C6E92', '#232C48', seed=5, grain=0.7, magma=('#1FA8FF', '#C8F6FF'), chunk=15)
    a.add(boulder(g, (0.086, 0.094, 0.078), 40), rock, sharp=14, bevel=0.003)
    iron = steel('#DDE6EF', '#566473', rough=0.24, hammer=0.8)
    red = steel('#F2354A', '#7E0A1E', rough=0.28, hammer=0.4, metal=0.35, shine='#FFC9C4')
    # Held in a horseshoe of iron with red feet: what a magnet looks like to everyone.
    t = np.linspace(np.radians(-200), np.radians(20), 40)
    P = np.stack([np.cos(t + np.pi / 2 - np.pi / 2) * 0.118, np.sin(t) * 0.118 - 0.004, np.zeros(40)], 1)
    sec = [(-0.021, -0.017), (-0.017, -0.021), (0.017, -0.021), (0.021, -0.017), (0.021, 0.017), (0.017, 0.021), (-0.017, 0.021), (-0.021, 0.017)]
    a.add(tube(P[7:33], [1.0], section=sec), iron, sharp=30)
    a.add(tube(P[:8], [1.12], section=sec), red, sharp=30)
    a.add(tube(P[32:], [1.12], section=sec), red, sharp=30)
    for k, (x, y, z, s) in enumerate(((0.148, 0.088, 0.02, 0.015), (-0.152, 0.092, 0.01, 0.012), (0.066, 0.132, 0.02, 0.013), (-0.054, 0.136, 0.0, 0.016), (0.006, 0.150, 0.02, 0.009))):
        a.add(boulder(g, (s, s, s), 14).at(x, y, z), rock if k % 2 else iron, sharp=14, bevel=0.0012)
    return a


def snare_knot():
    a = Arm('snare-knot', density=850, sizes=((1024, 1024),), extras={'view': (0, 8, 0)})
    t = np.linspace(0, TAU, 150, endpoint=False)
    P = np.stack([(np.sin(t) + 2 * np.sin(2 * t)) * 0.042, (np.cos(t) - 2 * np.cos(2 * t)) * 0.042, -np.sin(3 * t) * 0.026], 1)
    a.add(rope(P, 0.0225, 22, strands=3, m=9), [cloth(c, seed=i, weave=420) for i, c in enumerate(('#E9B75C',))][0], sharp=80)
    vine = paint('#3FC23A', rough=0.4, dark=0.4)
    u = t * 1.0
    N = np.stack([np.cos(u * 17), np.sin(u * 17), np.sin(u * 17 + 1)], 1)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    a.add(closed(P + N * 0.0255, 0.0046, 7), vine, sharp=80)
    g = np.random.default_rng(4)
    for i in range(16):
        k = int(i * 150 / 16 + 3)
        p, d = P[k] + N[k] * 0.026, N[k] + [0, 0, 0.9]
        a.add(leaf(0.034, 0.012, 0.25, 0.006, 0.0014).at(*p, face(d + g.normal(size=3) * 0.35, (0, 0, 1))), paint(('#58D83F', '#2FA83A')[i % 2], rough=0.4), sharp=30)
    au = gilt(rough=0.2)
    a.add(hoop(0.0300, 0.0300, 0.0070, 0, 32).at(0, 0, 0.026, rot(90)), au, sharp=80)
    a.add(facets(hull([(0.0275 * r * np.cos(q / 8 * TAU), 0.0275 * r * np.sin(q / 8 * TAU), z) for r, z in ((1, 0), (1, 0.006), (0.55, 0.018)) for q in range(8)]), 2).at(0, 0, 0.026), jewel('#7DFF4A', '#158A2A', '#F4FFD0', light=0.8), sharp=8)
    return a


def prism_shard():
    a = Arm('prism-shard', density=800, sizes=((1024, 1024),), extras={'view': (18, 8, -14)})

    def light(seed, k=1.0):
        def make(g):
            z = g.attr('zone')
            t = ((g.y + 0.16) / 0.34 + (z - 0.5) * 0.42 + (g.noise(8, 2, seed=seed) - 0.5) * 0.2).clamp()
            c = g.ramp(t, [(0.0, '#7A3BFF'), (0.2, '#2B7BFF'), (0.38, '#17D8E8'), (0.54, '#3CF07A'), (0.70, '#FFE93A'), (0.85, '#FF8A2A'), (1.0, '#FF3F8E')])
            c = g.mix(c, '#FFFFFF', (z.step(0.72, 0.95) * 0.55 + g.edge().step(0.3, 0.85) * 0.8).clamp())
            return dict(colour=c, rough=g.const(0.05), metal=g.const(0.35), height=g.const(0), glow=g.scale(c, (z * z * 0.45 + 0.12) * k))
        return make
    m = crystal(0.300, 0.056, 6, 0.36, seed=5, base=0.62, slant=0.4)
    a.add(facets(m, 3).at(0, -0.140, 0), light(1), sharp=6)
    for i, (x, z, h, r, tilt) in enumerate(((0.052, 0.020, 0.150, 0.030, -24), (-0.054, 0.014, 0.170, 0.030, 20), (0.020, 0.050, 0.110, 0.024, -8), (-0.024, -0.036, 0.120, 0.026, 12))):
        a.add(facets(crystal(h, r, 6, 0.42, seed=i + 9), i + 5).at(x, -0.146, z, rot(z * 160, 0, tilt)), light(i + 2), sharp=6)
    g = np.random.default_rng(6)
    st = stone('#8A7AB8', '#3A2E62', seed=4, grain=0.7)
    for i in range(7):
        t = i / 7 * TAU
        a.add(boulder(g, (0.032, 0.022, 0.030), 18).at(np.sin(t) * 0.052, -0.146, np.cos(t) * 0.044), st, sharp=14, bevel=0.0018)
    return a


def _heart_line(n, w=0.128):
    """A heart's outline, counter-clockwise, `w` half its width, its middle near the origin."""
    t = np.linspace(0, TAU, n, endpoint=False)
    return np.stack([16 * np.sin(t) ** 3, 13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t) + 2.0], 1)[::-1] * (w / 16)


def _heart(w=0.128, deep=0.074, n=72, m=13):
    """A full, round heart."""
    o = _heart_line(n, w)
    return loft([np.column_stack([o * max(np.cos(a), 0.004), np.full(n, deep * np.sin(a))]) for a in np.linspace(-np.pi / 2, np.pi / 2, m)])


def cracked(under, hot, bright, scale=17, width=0.075, char='#1A0805', stretch=(1, 1, 1), seed=0.0, where=None):
    """Any stuff, broken, with fire showing through the cracks."""
    def make(g):
        o = under(g)
        w0 = g.noise(24, 3, seed=seed) - 0.5
        d = g.cells(scale, 'DISTANCE_TO_EDGE', at=g.vec(g.x * stretch[0] + w0 * 0.022, g.y * stretch[1] + w0 * 0.012, g.z * stretch[2]), seed=seed)
        w = (g.noise(15, 2, seed=seed + 7).step(0.30, 0.62) * width + 0.004) * (where(g) if where else 1.0) + 0.0005
        fire, halo = g.step(d / w, 1.0, 0.45), g.step(d / w, 2.8, 0.7)
        light = g.mix(g.scale(hot, halo * 0.30), g.mix(hot, bright, g.step(d / w, 0.72, 0.1)), fire)
        return {**o, 'colour': g.mix(g.mix(o['colour'], char, halo * 0.6), char, fire), 'height': o['height'] - g.step(d / w, 1.7, 0.5) * 0.0035, 'metal': o['metal'] * (1 - fire), 'glow': light}
    return make


def lit(colour, deep, k=0.55, rough=0.12, metal=0.2, clear=None, foot=-0.1, tip=0.1):
    """A thing of light held in glass: deep at its foot, white at its corners. clear: how much of it hides what is behind."""
    def make(g):
        e = g.edge().step(0.15, 0.75)
        t = ((g.y - foot) / (tip - foot) + (g.noise(16, 3, seed=2, warp=1.0) - 0.5) * 0.5).clamp()
        c = g.mix(g.mix(deep, colour, t), '#FFFFFF', e * 0.85)
        out = dict(colour=c, rough=g.const(rough), metal=g.const(metal), height=g.const(0), glow=g.scale(c, k + e * 0.25))
        if clear is not None:
            out['clear'] = (e * 0.4 + t * 0.12 + clear).clamp()
        return out
    return make


def storm_anklet():
    a = Arm('storm-anklet', density=800, sizes=((1024, 1024),), extras={'view': (0, 24, -7)}, wear=(0.004, 0.012, 0.05))
    ag = steel('#E6EEF8', '#6E7F98', rough=0.20, hammer=2.2, brushed=0.2, scratch=0.2)
    R = 0.128
    a.add(shell(lambda u, v: (np.sin(u * TAU) * (R + 0.005 * np.sin(v * np.pi)), -0.021 + 0.042 * v, np.cos(u * TAU) * (R + 0.005 * np.sin(v * np.pi))), 97, 7, 0.009), ag, sharp=50)
    for y in (-0.022, 0.022):
        a.add(hoop(R, R, 0.0078, y, 72), ag, sharp=80)
    o = np.array([(0.012, 0.066), (-0.034, -0.008), (-0.006, -0.008), (-0.020, -0.072), (0.034, 0.012), (0.005, 0.012), (0.034, 0.066)])
    volt = lit('#D8F8FF', '#3FB4FF', 0.62, foot=-0.15, tip=-0.03)
    for t, k in ((0.0, 1.34), (-0.86, 0.98), (0.86, 0.98)):
        d = np.array([np.sin(t), 0, np.cos(t)])
        at = d * (R + 0.012) + [0, -0.020, 0]
        a.add(hoop(0.0135, 0.0135, 0.0042, 0, 24).at(*(at + [0, -0.012, 0]), rot(90)), ag, sharp=80)
        a.add(plate(o * k * [1.12, 1], 0.0110, 0.0060).at(*(at + [-0.024 * k, -0.017 - 0.066 * k, 0.004]), rot(-20, 0, 0)), volt, sharp=20)
        a.add(facets(hull([(0.0125 * r * np.cos(q / 6 * TAU), y, 0.0125 * r * np.sin(q / 6 * TAU)) for r, y in ((1, 0), (1, 0.004), (0.5, 0.010)) for q in range(6)]), 3).at(*(d * (R + 0.006)), face(d)), jewel('#38B6FF', '#0A4FC8', '#F0FCFF', light=0.9), sharp=8)
    return a


def last_word():
    a = Arm('last-word', density=800, sizes=((1024, 1024),), extras={'view': (-20, 5, 0)}, wear=(0.004, 0.014, 0.05))
    iron = steel('#717A94', '#262A3C', rough=0.30, hammer=1.4, brushed=0.3, scratch=0.4, shine='#D8E0F4', seed=2)
    hot = cracked(iron, '#FF5208', '#FFD85A', 13, 0.085, seed=4, where=lambda g: g.y.step(-0.045, 0.02))
    s_ = lambda q: np.clip(q, 0, 1) ** 2 * (3 - 2 * np.clip(q, 0, 1))

    def skull(v):
        x, y, z = v.T
        front = s_(z / 0.05)
        low = s_((-y - 0.014) / 0.075)                       # it draws in to the cheeks
        x, z = x * (1 - 0.20 * low), z * (1 - 0.06 * low)
        u = np.abs(x) - 0.042
        eye = np.hypot(u / 0.036, (y + 0.014 - 0.34 * u) / 0.030)
        nose = np.hypot(x / (0.012 + 0.16 * np.clip(-0.030 - y, 0, 0.03)), (y + 0.052) / 0.019)
        brow = np.exp(-((y - 0.024 - 0.34 * u) / 0.012) ** 2 - (u / 0.036) ** 2)
        cheek = np.exp(-((y + 0.056) / 0.015) ** 2 - ((np.abs(x) - 0.064) / 0.022) ** 2)
        z = z + front * (0.014 * brow + 0.014 * cheek - 0.044 * s_((1.12 - eye) / 0.45) - 0.026 * s_((1.1 - nose) / 0.5))
        return np.stack([x + np.sign(x) * 0.008 * cheek * front, y, z], 1)
    a.add(ball(0.108, 112, 72, y=0.94, z=1.02).warp(skull), hot, sharp=80)
    # The upper jaw and the lower, iron teeth, and the fire behind them.
    bow = [(-1, -0.6), (-0.97, 0.20), (-0.72, 0.74), (-0.36, 0.98), (0, 1.05), (0.36, 0.98), (0.72, 0.74), (0.97, 0.20), (1, -0.6)]
    jaw = lambda rows: hull([(x * w, y, 0.030 + f * d) for y, w, d in rows for x, f in bow])
    a.add(jaw(((-0.066, 0.064, 0.056), (-0.090, 0.058, 0.055), (-0.095, 0.054, 0.051))), iron, sharp=40, bevel=0.003)
    a.add(jaw(((-0.121, 0.055, 0.050), (-0.127, 0.060, 0.056), (-0.148, 0.052, 0.054), (-0.160, 0.036, 0.044))), iron, sharp=40, bevel=0.003)
    a.add(jaw(((-0.088, 0.046, 0.040), (-0.130, 0.046, 0.040))), lit('#FF8A1E', '#FF4A08', 0.9), sharp=40)
    for s in (1, -1):                                       # the hinge
        a.add(tube([(s * 0.064, -0.050, 0.018), (s * 0.066, -0.095, 0.014), (s * 0.057, -0.136, 0.024)], [0.0150, 0.0150, 0.0135, 0.0110, 0.0010], n=12, steps=14), iron, sharp=80)
    for i in range(8):
        t = (i - 3.5) / 3.5
        q = np.array([np.sin(t * 1.12) * 0.056, 0, 0.026 + 0.054 * np.cos(t * 1.12) ** 0.8])
        for y, h in ((-0.100, 0.0095), (-0.119, 0.0075)):
            a.add(box(0.0068, h, 0.0065).at(*(q + [0, y, 0]), rot(0, t * 62, 0)), steel('#D6DCEA', '#565E76', rough=0.3), sharp=30, bevel=0.0022)

    def ember(g):
        r = (((g.x.abs() - 0.041) / 0.020).pow(2) + ((g.y + 0.016) / 0.020).pow(2)).sqrt()
        c = g.ramp(r.clamp(), [(0.0, '#FFF6B0'), (0.35, '#FFC02A'), (0.75, '#FF6A08'), (1.0, '#C02800')])
        return dict(colour=g.scale(c, 0.4), rough=g.const(0.5), metal=g.const(0), height=g.const(0), glow=g.scale(c, 0.95))
    for s in (1, -1):
        a.add(ball(0.0240, 28, 18, z=0.7).at(s * 0.041, -0.016, 0.059), ember, sharp=80)
    # A bomb's collar and fuse: what it is for.
    a.add(lathe([(0.034, 0.088), (0.036, 0.094), (0.036, 0.110), (0.031, 0.116), (0.014, 0.116)], 28), steel('#98A2BA', '#30364A', rough=0.26, hammer=0.6), sharp=40)
    Q = spline([(0, 0.112, 0), (0.004, 0.136, 0), (0.028, 0.152, 0.004), (0.056, 0.144, 0.010)], 30)
    a.add(rope(Q, 0.0115, 4, strands=3, m=7, ends=True), cloth('#E8C48A', 2, 500), sharp=80)
    g = np.random.default_rng(5)
    for i in range(16):
        d = g.normal(size=3)
        d /= np.linalg.norm(d)
        a.add(crystal(g.uniform(0.032, 0.050), 0.0070, 4, 0.75, seed=i).at(0.060, 0.144, 0.010, face(d)), ('#FFB020', '#FFE87A', '#FF7A14')[i % 3], kind='glow', sharp=6)
    a.add(ball(0.0145, 14, 8).at(0.060, 0.144, 0.010), '#FFF6C8', kind='glow', sharp=80)
    return a


def blood_cup():
    a = Arm('blood-cup', density=750, sizes=((1024, 1024),), extras={'view': (0, 22, 0)}, wear=(0.004, 0.012, 0.05))
    au = gilt(rough=0.18, hammer=0.5)
    bowl = spline([(0.017, 0.006), (0.052, 0.014), (0.086, 0.044), (0.100, 0.088), (0.102, 0.126), (0.108, 0.152)], 26)
    inner = [(r - 0.009, y) for r, y in bowl[::-1][:16]]
    a.add(lathe([*bowl, *[(r, y) for r, y in inner]], 72), au, sharp=60)
    a.add(hoop(0.1045, 0.1045, 0.0078, 0.152, 72), au, sharp=80)
    # Full past its brim.
    a.add(lathe([(0.099, 0.136), (0.0985, 0.152), (0.090, 0.160), (0.060, 0.1645), (0.030, 0.1655), (0, 0.166)], 64), _wine(), sharp=80)
    for r, t0, t1, k in ((0.080, 3.55, 4.75, 0.0036), (0.080, 4.92, 5.06, 0.0034)):
        a.add(tube([(r * np.sin(t), 0.1625, r * np.cos(t)) for t in np.linspace(t0, t1, 14)], [0.0004, k, k, 0.0004], n=8, flat=0.4, up=(0, 1, 0)), '#FF9AA4', kind='glow', sharp=80)
    a.add(lathe(spline([(0.070, -0.118), (0.072, -0.108), (0.050, -0.094), (0.022, -0.078), (0.013, -0.056), (0.013, -0.046)], 24), 56), au, sharp=60)
    a.add(hoop(0.069, 0.069, 0.0075, -0.114, 64), au, sharp=80)
    a.add(ball(0.0255, 28, 16, y=0.78).at(0, -0.032, 0), jewel('#FF1F3C', '#9A0018', '#FFB4BC', light=0.6), sharp=80)
    for y, r in ((-0.050, 0.0185), (-0.013, 0.0190)):
        a.add(hoop(r - 0.003, r - 0.003, 0.0058, y, 32), au, sharp=80)
    a.add(lathe([(0.014, -0.014), (0.020, -0.004), (0.030, 0.008)], 28), au, sharp=60)
    # A ruby heart on its front, red drops round the rest.
    for i in range(6):
        t = i / 6 * TAU
        d = np.array([np.sin(t), -0.16, np.cos(t)])
        at = [np.sin(t) * 0.0995, 0.084, np.cos(t) * 0.0995]
        R = np.stack([[np.cos(t), 0, -np.sin(t)], np.cross(d / np.linalg.norm(d), [np.cos(t), 0, -np.sin(t)]), d / np.linalg.norm(d)], 1)
        k = 1.0 if i == 0 else 0.62
        a.add(plate(_heart_line(40, 0.043 * k), 0.0065, 0.0016).at(*at, R), au, sharp=30)
        a.add(_gem_heart(0.033 * k, 0.017 * k, 4).at(*(np.array(at) + d * 0.006), R), jewel('#FF1F3C', '#A00020', '#FFC0C6', light=0.75), sharp=8)
    return a


def _wine():
    def make(g):
        r = (g.x * g.x + g.z * g.z).sqrt() / 0.1
        c = g.ramp((r + (g.noise(20, 3, warp=2.0) - 0.5) * 0.5).clamp(), [(0.0, '#FF1230'), (0.5, '#D00420'), (1.0, '#8A0014')])
        return dict(colour=c, rough=g.const(0.16), metal=g.const(0.8), height=g.const(0), glow=g.scale(c, 0.34))
    return make


def _gem_heart(w, deep, seed=1, n=16, table=0.42):
    """A heart cut like a stone: a flat table, and two rows of facets down to its girdle."""
    o = _heart_line(n * 8, w)
    at = lambda k, off: o[(np.arange(n) * 8 + off) % (n * 8)] * k
    rows = [np.column_stack([at(k, off), np.full(n, z * deep)]) for k, off, z in ((0.30, 0, -0.80), (1.0, 4, -0.12), (1.0, 4, 0.12), (0.76, 0, 0.66), (table, 4, 1.0))]
    v, f = np.concatenate(rows), [tuple(range(n))[::-1], tuple(range(4 * n, 5 * n))]
    for i, turn in ((0, 1), (1, 0), (2, 0), (3, 1)):
        for j in range(n):
            p, q, r, s = i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j
            f += [(p, q, r), (p, r, s)] if (turn + i) % 2 else [(p, q, s), (q, r, s)]
    return facets(Mesh(v, f), seed)


def echo_bell():
    a = Arm('echo-bell', density=750, sizes=((1024, 1024),), extras={'view': (10, 14, -24)}, wear=(0.004, 0.012, 0.05))
    br = gilt(rough=0.24, hammer=0.8, warm=0.20, tint='#FF7A1E')
    out = spline([(0.108, -0.092), (0.092, -0.066), (0.076, -0.030), (0.069, 0.010), (0.062, 0.042), (0.044, 0.066), (0.014, 0.076)], 36)
    a.add(lathe([(0.092, -0.090), (0.100, -0.096), *out], 72), br, sharp=60)
    a.add(lathe([(0.099, -0.093), (0.080, -0.060), (0.060, 0.020), (0.0, 0.030)], 48), paint('#5A2A12', rough=0.6), sharp=80)
    for y, r, k in ((-0.090, 0.1055, 0.0092), (-0.050, 0.0850, 0.0050), (0.034, 0.0660, 0.0050)):
        a.add(hoop(r, r, k, y, 72), br, sharp=80)
    a.add(ball(0.0230, 24, 14).at(0.0, -0.106, 0), br, sharp=80)
    a.add(tube([(0, 0.0, 0), (0, -0.100, 0)], [0.006], n=10), br, sharp=80)
    # A band of blue enamel round its waist.
    a.add(shell(lambda u, v: (np.sin(u * TAU) * (0.0795 - 0.0095 * v), -0.040 + 0.060 * v, np.cos(u * TAU) * (0.0795 - 0.0095 * v)), 73, 5, 0.004), paint('#1488D8', rough=0.16, metal=0.3, dark=0.5), sharp=80)
    a.add(lathe([(0.016, 0.070), (0.021, 0.078), (0.021, 0.088), (0.013, 0.094)], 28), br, sharp=50)
    a.add(lathe(spline([(0.0125, 0.090), (0.0185, 0.112), (0.0215, 0.140), (0.0165, 0.166), (0.0135, 0.176)], 24), 28), wood('#D9782E', '#7A3412', seed=2), sharp=80)
    a.add(ball(0.0200, 24, 14).at(0, 0.186, 0), br, sharp=80)
    # The note, and the note come back.
    for r, y, k, c in ((0.138, -0.106, 0.0070, '#8CF0FF'), (0.172, -0.124, 0.0056, '#38B8FF')):
        a.add(hoop(r, r, k, y, 96, 8), c, kind='glow', sharp=80)
    return a


def winter_heart():
    a = Arm('winter-heart', density=1000, sizes=((1024, 1024),), extras={'view': (-12, 5, 5)})
    a.add(_gem_heart(0.128, 0.070, 6, table=0.44), jewel('#48C0FF', '#0E54CC', '#F4FDFF', 3, light=0.40), sharp=6)
    # Ice grown out of its shoulders and its sides.
    for i, (x, y, h, r, tilt) in enumerate(((-0.090, 0.060, 0.080, 0.020, 38), (-0.056, 0.076, 0.092, 0.021, 12), (0.058, 0.074, 0.104, 0.022, -14), (0.092, 0.056, 0.080, 0.020, -44), (-0.062, -0.030, 0.082, 0.018, 116), (0.056, -0.036, 0.086, 0.018, -120))):
        a.add(facets(crystal(h, r, 6, 0.5, seed=i + 2), i + 3).at(x, y - 0.008, -0.012, rot(0, 0, tilt)), jewel('#A8ECFF', '#3A9CF0', '#FFFFFF', i, light=0.5), sharp=6)
    # A star of frost at its middle.
    white = lit('#FFFFFF', '#D4F6FF', 0.7, foot=-0.2, tip=0.0)
    for k in range(6):
        R = rot(0, 0, k * 60)
        a.add(plate(np.array([(-0.0050, 0), (0.0050, 0), (0.0038, 0.046), (0, 0.054), (-0.0038, 0.046)]), 0.0044, 0.0022, z=0.072).at(0, 0.004, 0).at(R=R), white, sharp=30)
        for s in (1, -1):
            twig = plate(np.array([(-0.0036, 0), (0.0036, 0), (0.0024, 0.019), (-0.0024, 0.019)]), 0.0040, 0.0016, z=0.072)
            a.add(twig.at(0, 0.027, 0, rot(0, 0, s * 52)).at(R=R), white, sharp=30)
    return a


def glass_fang():
    a = Arm('glass-fang', density=850, sizes=((1024, 1024),), extras={'view': (14, 6, -8)})
    path = [(0.030, 0.075, 0), (0.044, 0.018, 0), (0.036, -0.052, 0), (-0.006, -0.120, 0), (-0.080, -0.174, 0)]
    wide = [0.052, 0.053, 0.044, 0.027, 0.0010]

    def clear(g):
        e, t = g.edge().step(0.2, 0.8), ((0.07 - g.y) / 0.25).clamp()
        c = g.mix(g.ramp(t, [(0.0, '#3AA6DC'), (0.6, '#7AD6F2'), (1.0, '#D0F8FF')]), '#FFFFFF', e * 0.6)
        return dict(colour=c, rough=g.const(0.02), metal=g.const(0), height=g.const(0), clear=(0.24 + t * t * 0.42 + e * 0.2).clamp(), glow=g.scale(c, 0.06 + t * t * 0.16))
    a.add(tube(path, wide, n=32, steps=34), clear, kind='ice', sharp=80)
    # What glass shows of itself: light run along its two sides, a hard glint, a flaw or two within.
    P = spline(path, 34)
    T = np.gradient(P, axis=0)
    N = np.stack([-T[:, 1], T[:, 0], 0 * T[:, 0]], 1) / np.linalg.norm(T, axis=1, keepdims=True)
    r = np.interp(np.linspace(0, 1, 35), np.linspace(0, 1, 5), wide)[:, None]
    Z = np.array([0, 0, 1.0])
    for off, lift, i0, i1, k, c in ((0.93, 0.30, 1, 33, 0.0050, '#D6F8FF'), (-0.93, 0.30, 1, 33, 0.0036, '#8CE4FF'), (-0.80, 0.62, 7, 20, 0.0050, '#FFFFFF'), (-0.80, 0.62, 21, 24, 0.0040, '#FFFFFF')):
        a.add(tube((P + N * r * off + Z * r * lift)[i0:i1], [0.0004, k, k, 0.0004], n=8), c, kind='glow', sharp=80)
    crack = [(-0.034, 0.020), (-0.014, 0.004), (-0.020, -0.012), (0.006, -0.030), (0.000, -0.046), (0.016, -0.062)]
    for pts, k in ((crack, 0.0026), ([crack[1], (0.008, 0.010), (0.020, 0.002)], 0.0019), ([crack[3], (-0.014, -0.044), (-0.012, -0.060)], 0.0019)):
        a.add(tube([(x + 0.043, y - 0.020, 0.044) for x, y in pts], [k, k, 0.0004], n=6), '#E8FCFF', kind='glow', sharp=80)
    au = gilt(rough=0.18, hammer=0.4)
    base, R = np.array([0.030, 0.074, 0]), rot(0, 0, 9)
    a.add(lathe([(0.055, -0.016), (0.061, -0.010), (0.060, 0.010), (0.053, 0.023), (0.034, 0.038), (0.018, 0.044), (0.016, 0.054)], 36).at(*base, R), au, sharp=40)
    for y in (-0.012, 0.012):
        a.add(hoop(0.0605, 0.0605, 0.0060, y, 48).at(*base, R), au, sharp=80)
    for i in range(6):                                       # claws that hold the glass
        t = (i + 0.5) / 6 * TAU
        d = np.array([np.sin(t), 0, np.cos(t)])
        a.add(tube([base + R @ (d * 0.058 + [0, -0.012, 0]), base + R @ (d * 0.058 + [0, -0.034, 0]), base + R @ (d * 0.054 + [0, -0.054, 0])], [0.0095, 0.0072, 0.0010], n=8, steps=8), au, sharp=80)
    top = base + R @ np.array([0, 0.066, 0])
    a.add(hoop(0.0170, 0.0170, 0.0056, 0, 28).at(*top, R @ rot(90)), au, sharp=80)
    return a


def thorn_heart():
    a = Arm('thorn-heart', density=800, sizes=((1024, 1024),), extras={'view': (-12, 5, 0)}, wear=(0.005, 0.016, 0.05))

    def ruby(g):
        n, t = g.nook(), ((g.y + 0.12) / 0.24 + (g.noise(14, 3, warp=1.0) - 0.5) * 0.4).clamp()
        c = g.mix(g.ramp(t, [(0.0, '#4A0012'), (0.5, '#8A0218'), (1.0, '#BE0A22')]), '#30000E', (n * 1.3).clamp())
        return dict(colour=c, rough=g.const(0.14), metal=g.const(0.25), height=g.const(0), glow=g.scale(c, 0.14))
    W, D = 0.126, 0.078
    a.add(_heart(W, D), ruby, sharp=80)
    o = _heart_line(400, W)
    ang = np.arctan2(o[:, 1], o[:, 0])
    k = np.argsort(ang)

    def skin(p, out):
        """The heart's own surface under a point of the picture."""
        r = np.hypot(*p) / max(np.interp(np.arctan2(p[1], p[0]), ang[k], np.hypot(*o[k].T)), 1e-6)
        return D * np.sqrt(max(1 - min(r, 1) ** 2, 0)) + out
    vine = paint('#5C8A2C', rough=0.45, dark=0.25, light=0.45)
    thorn = lambda g: dict(colour=g.mix('#8A7A34', '#FFF4D0', g.attr('zone')), rough=g.const(0.28), metal=g.const(0), height=g.const(0))
    for j, (x0, y0, x1, y1, bow, r) in enumerate(((-0.124, 0.060, 0.092, -0.044, -0.022, 0.0125), (0.125, 0.058, -0.088, -0.040, -0.020, 0.0125), (-0.052, -0.074, 0.052, -0.074, -0.012, 0.0100))):
        s = np.linspace(0, 1, 40)
        q = np.stack([x0 + (x1 - x0) * s, y0 + (y1 - y0) * s + bow * np.sin(np.pi * s) + 0.005 * np.sin(s * 15 + j)], 1)
        front = np.array([[*p, skin(p, 0.006 + 0.009 * (j == 1))] for p in q])
        back = np.array([[*p, -skin(p, 0.005)] for p in q[::-1]])
        loop = np.vstack([front, back[1:-1]])
        for _ in range(4):
            loop = (np.roll(loop, 1, 0) + loop * 2 + np.roll(loop, -1, 0)) / 4
        a.add(rope(loop, r, 5, strands=2, m=9), vine, sharp=80)
        for i in range(0, 40, 6 if j < 2 else 9):
            p, d = loop[i], loop[i + 1] - loop[i - 1]
            d = d / np.linalg.norm(d)
            side = np.cross(d, [0, 0, 1]) * (1 if (i // 6) % 2 else -1)
            m = lathe([(0.0105, 0), (0.0066, 0.014), (0.0030, 0.030), (0.0002, 0.047)], 10)
            m.zone = [min(1.0, f // 10 / 2) for f in range(30)] + [0.0, 1.0]
            a.add(m.at(*p, face(side + [0, 0, 0.55] + d * 0.4)), thorn, sharp=80)
    return a


def ghost_blades():
    a = Arm('ghost-blades', density=850, sizes=((1024, 1024),), extras={'view': (-10, 8, 0)})

    def soul(g):
        r = (g.x * g.x + (g.y + 0.08).pow(2)).sqrt()
        e = g.edge().step(0.15, 0.7)
        ground = (g.attr('zone') - 1).abs().step(0.5, 0.4)
        t = ((r - 0.06) / 0.17).clamp()
        c = g.mix(g.ramp(t, [(0.0, '#0A6CC8'), (0.45, '#12AEDC'), (0.8, '#3CE0E4'), (1.0, '#A8FFF4')]), '#D8FFFC', (e * 0.4 + ground * 0.42).clamp())
        return dict(colour=c, rough=g.const(0.38), metal=g.const(0), height=g.const(0), glow=g.scale(c, 0.10 + ground * 0.10), clear=(0.42 + ground * 0.30 + e * 0.2).clamp())
    ag = steel('#EDF4FC', '#7384A0', rough=0.18, hammer=0.5)
    foot = np.array([0, -0.082, 0])
    rows = [dict(y=0.088, w=0.0185, t=0.007, e=0.006, f=0.005, d=0.003), dict(y=0.130, w=0.0190, t=0.0075, e=0.0075, f=0.005, d=0.003), dict(y=0.185, w=0.0245, t=0.0075, e=0.010, f=0.004, d=0.002), dict(y=0.222, w=0.0150, t=0.006, e=0.009, f=0.001), dict(y=0.258, w=0.0008, t=0.001, e=0.0005)]
    for k, (turn, z, s) in enumerate(((44, -0.016, 0.94), (-44, -0.016, 0.94), (0, 0.004, 1.06))):
        R, put = rot(0, 0, turn), lambda m: m.at(R=R, s=s).at(*(foot + [0, 0, z]))
        a.add(put(blade(rows)), soul, kind='ice', sharp=14)
        a.add(put(tube([(-0.036, 0.094, 0), (-0.020, 0.084, 0), (0, 0.081, 0), (0.020, 0.084, 0), (0.036, 0.094, 0)], [0.0035, 0.0075, 0.0085, 0.0075, 0.0035], n=10, steps=16)), ag, sharp=80)
        a.add(put(lathe([(0.0085, 0.036), (0.0100, 0.056), (0.0085, 0.078)], 16)), paint('#1E7FD0', rough=0.3, dark=0.4), sharp=80)
    a.add(hoop(0.040, 0.040, 0.0120, 0, 56, 10).at(*foot, rot(90)), ag, sharp=80)
    a.add(facets(hull([(0.0290 * r * np.cos(q / 8 * TAU), 0.0290 * r * np.sin(q / 8 * TAU), z) for r, z in ((0.5, -0.014), (1, -0.003), (1, 0.003), (0.55, 0.018)) for q in range(8)]), 2).at(*foot), jewel('#38E8F0', '#0A7AC0', '#F0FFFF', light=0.9), sharp=8)
    return a


# ---- shields ---------------------------------------------------------------------------------------------------------

def wooden_shield():
    a = Arm('wooden-shield', density=700, sizes=((1024, 1024),), extras={'view': (-28, 8, 0)}, wear=(0.004, 0.012, 0.05))
    R = 0.150
    bow = lambda v: v + np.stack([0 * v[:, 0], 0 * v[:, 0], 0.030 * (1 - (v[:, 0] ** 2 + v[:, 1] ** 2) / R ** 2)], 1)
    edges = np.linspace(-R, R, 7)
    for i in range(6):
        x0, x1 = edges[i] + 0.0012, edges[i + 1] - 0.0012
        xs = np.linspace(x0, x1, 5)
        h = lambda x: np.sqrt(max(R * R - x * x, 1e-6)) - 0.002
        o = [(x, -h(x)) for x in xs] + [(x, h(x)) for x in xs[::-1]]
        n = 9
        grid = np.array([[(xs[0] + (xs[-1] - xs[0]) * k / 4, 0) for k in range(5)] for _ in range(n)])
        rows = [[(x, -h(x) + 2 * h(x) * j / (n - 1)) for x in xs] for j in range(n)]
        m = shell(lambda u, v, xs=xs: ((lambda x: (x, -h(x) + 2 * h(x) * v, 0.0))(xs[0] + (xs[-1] - xs[0]) * u)), 5, 13, 0.013)
        del o, grid, rows
        tone = (('#D9924A', '#8A5222'), ('#C67F3A', '#74421A'), ('#E3A35C', '#96602C'))[i % 3]
        a.add(m.warp(bow), wood(*tone, seed=i * 3, size=2.2), sharp=40, bevel=0.0022)
    iron = steel('#C3CEDA', '#4C5865', rough=0.32, hammer=1.0)
    a.add(hoop(R, R, 0.0115, 0, 64, 10, 1.15).at(R=rot(90)), iron, sharp=60)
    a.add(lathe([(0.052, 0), (0.050, 0.006), (0.040, 0.008), (0.036, 0.024), (0.022, 0.038), (0.0, 0.043)], 32).at(0, 0, 0.026, rot(90)), iron, sharp=40)
    for i in range(12):
        t = i / 12 * TAU
        a.add(dome(0.0070, 0.0060, 10).at(R * np.sin(t), R * np.cos(t), 0.0115, rot(90)), gilt(), sharp=60)
    for i in range(6):
        t = i / 6 * TAU
        a.add(dome(0.0056, 0.0050, 10).at(0.0455 * np.sin(t), 0.0455 * np.cos(t), 0.032, rot(90)), gilt(), sharp=60)
    for y in (0.092, -0.092):
        w = np.sqrt(R * R - y * y) - 0.006
        m = shell(lambda u, v: (-w + 2 * w * u, y - 0.0115 + 0.023 * v, 0.004), 19, 3, 0.004)
        a.add(m.warp(bow), iron, sharp=40)
        for x in (-0.085, -0.028, 0.028, 0.085):
            a.add(dome(0.0052, 0.0046, 10).at(x, y, 0.0050 + 0.030 * (1 - (x * x + y * y) / R ** 2), rot(90)), gilt(), sharp=60)
    return a


def _heater(w=0.128, h=0.168, n=9):
    """A knight's shield: square shoulders, sides that draw in to a point. Counter-clockwise from the foot."""
    side = spline([(0, -h), (w * 0.52, -h * 0.52), (w * 0.93, h * 0.08), (w, h * 0.52), (w * 0.985, h * 0.86)], n * 2)
    top = spline([(w * 0.985, h * 0.86), (w * 0.5, h * 0.93), (0, h), (-w * 0.5, h * 0.93), (-w * 0.985, h * 0.86)], n)
    left = side[::-1] * [-1, 1]
    return np.vstack([side[:-1], top[:-1], left[:-1]])


def _bow(depth, w=0.128):
    return lambda v: v + np.stack([0 * v[:, 0], 0 * v[:, 0], depth * (1 - (v[:, 0] / w) ** 2)], 1)


def _field(o, half, z, rows=13):
    """The face of a shield as a grid between its two sides, so it can bend."""
    ys = np.linspace(o[:, 1].min() + 0.0006, o[:, 1].max() - 0.0006, 27)
    right = o[(o[:, 0] >= 0)]
    k = np.argsort(right[:, 1])
    edge = lambda y: np.interp(y, right[k, 1], right[k, 0])
    top = lambda x: np.interp(abs(x), *(lambda t: (t[:, 0], t[:, 1]))(np.array(sorted([(p[0], p[1]) for p in right if p[1] > 0.13] or [(0, ys[-1])]))))
    del top
    return shell(lambda u, v: ((u * 2 - 1) * max(edge(ys[0] + (ys[-1] - ys[0]) * v), 0.0008), ys[0] + (ys[-1] - ys[0]) * v, z), rows, 27, half * 2)


def iron_shield():
    a = Arm('iron-shield', density=700, sizes=((1024, 1024),), extras={'view': (-28, 6, 0)}, wear=(0.004, 0.012, 0.05))
    o, bend = _heater(), _bow(0.036)
    iron = steel('#DCE5EE', '#5C6A79', rough=0.26, hammer=0.7, scratch=0.8)
    blue = paint('#1F63D8', rough=0.34, dark=0.35, light=0.4)
    a.add(_field(o * 0.985, 0.005, 0.0).warp(bend), blue, sharp=40)
    P = np.column_stack([o, np.zeros(len(o))])
    a.add(closed(bend(P), 0.0105, 10), iron, sharp=70)
    w = 0.018
    a.add(shell(lambda u, v: (-w + 2 * w * u, -0.140 + 0.296 * v, 0.006), 5, 15, 0.005).warp(bend), iron, sharp=40, bevel=0.0012)
    a.add(shell(lambda u, v: (-0.120 + 0.240 * u, 0.044 - w + 2 * w * v, 0.006), 19, 4, 0.005).warp(bend), iron, sharp=40, bevel=0.0012)
    a.add(lathe([(0.046, 0), (0.044, 0.006), (0.034, 0.008), (0.030, 0.022), (0.016, 0.034), (0.0, 0.038)], 32).at(0, 0.044, 0.040, rot(90)), gilt(rough=0.2), sharp=40)
    for k in range(0, len(o), 3):
        p = bend(P[k:k + 1])[0]
        a.add(dome(0.0056, 0.0050, 10).at(p[0], p[1], p[2] + 0.0098, rot(90)), gilt(), sharp=60)
    return a


def diamond_shield():
    a = Arm('diamond-shield', density=700, sizes=((1024, 1024),), extras={'view': (-28, 6, 0)}, wear=(0.004, 0.012, 0.05))
    o, bend = _heater(0.130, 0.176), _bow(0.030, 0.130)
    au = gilt(rough=0.18, hammer=0.4)
    stone_ = jewel('#38C4F2', '#0B63B8', '#F2FEFF', 4, light=0.3)
    # The face is one cut stone: a long table, and facets falling away from it to the rim.
    q = [(x * k, y * k + dy, z) for k, dy, z in ((0.985, 0, 0.0), (0.985, 0, 0.010), (0.70, 0.004, 0.040), (0.30, 0.012, 0.054)) for x, y in o[::3]]
    a.add(facets(hull(q), 11), stone_, sharp=5)
    P = np.column_stack([o, np.zeros(len(o))])
    a.add(closed(P + [0, 0, 0.006], 0.0125, 10), au, sharp=70)
    for k in range(0, len(o), 4):
        a.add(ball(0.0078, 12, 8).at(P[k][0] * 1.01, P[k][1] * 1.01, 0.015), steel('#F4F9FF', '#8A98A8', rough=0.16), sharp=80)
    a.add(plate(np.array([(0, -0.052), (0.030, 0), (0, 0.052), (-0.030, 0)]), 0.006, 0.003, z=0.056).at(0, 0.014, 0), au, sharp=20)
    a.add(facets(hull([(x * k, y * k, z) for k, z in ((1, 0), (1, 0.004), (0.45, 0.015)) for x, y in ((0, -0.040), (0.022, 0), (0, 0.040), (-0.022, 0))]), 2).at(0, 0.014, 0.060), jewel('#FFFFFF', '#8FE4FF', '#FFFFFF', light=0.6), sharp=8)
    del bend
    return a


# ---- armour ----------------------------------------------------------------------------------------------------------

def _dome_skin(rx, rz, y0, y1, open_, n=61, m=15, thick=0.009, flare=0.0):
    """A helmet's bowl: a skin round the head from y0 up to its crown at y1, open at the front by open_(height share) radians to a side."""
    def p(u, v):
        half = np.pi - open_(v)
        t = np.pi + (u * 2 - 1) * half
        h = v
        k = np.cos(np.clip((h - 0.42) / 0.58, 0, 1) * np.pi / 2) ** 0.62 if h > 0.42 else 1.0 + flare * (0.42 - h)
        k = max(k, 0.02)
        return (np.sin(t) * rx * k, y0 + (y1 - y0) * h, np.cos(t) * rz * k)
    return shell(p, n, m, thick)


def _trim(rx, rz, y, r, open_=0.0, k=1.0, n=48):
    t = np.linspace(open_, TAU - open_, n)
    P = np.stack([np.sin(t) * rx * k, np.full(n, y), np.cos(t) * rz * k], 1)
    return tube(P, [r], n=8) if open_ else hoop(rx * k, rz * k, r, y, n)


def leather_helmet():
    a = Arm('leather-helmet', density=750, sizes=((1024, 1024),), extras={'view': (26, 10, 0)}, wear=(0.005, 0.013, 0.05))
    st, dk, au = hide('#C46F30', '#6E3412', 2), hide('#7C3E1A', '#34160A', 5), gilt()
    rx, rz = 0.108, 0.120
    a.add(_dome_skin(rx, rz, -0.010, 0.150, lambda v: 0.0, m=19), st, sharp=60)
    # Four sewn strips meet at a brass button, over a rolled brow.
    for i in range(6):
        t = i / 6 * TAU
        def strip(u, v, t=t):
            h = 0.10 + 0.90 * v
            k = np.cos(np.clip((h - 0.42) / 0.58, 0, 1) * np.pi / 2) ** 0.62 if h > 0.42 else 1.0
            w = (u * 2 - 1) * 0.013
            return (np.sin(t) * (rx * k + 0.004) + np.cos(t) * w, -0.010 + 0.160 * h + 0.0035, np.cos(t) * (rz * k + 0.004) - np.sin(t) * w)
        a.add(shell(strip, 4, 15, 0.004), dk, sharp=60)
        for v in np.linspace(0.12, 0.78, 6):
            p0, p1 = np.array(strip(0.5, v)), np.array(strip(0.5, v + 0.05))
            n = p0 * [1, 0.6, 1]
            a.add(dome(0.0042, 0.0036, 8).at(*p0, face(n)), au, sharp=60)
            del p1
    a.add(dome(0.020, 0.012, 20).at(0, 0.150, 0), au, sharp=50)
    a.add(_trim(rx, rz, 0.004, 0.0165, n=56), dk, sharp=80)
    for k in np.arange(28) / 28 * TAU:
        d = np.array([np.sin(k), 0, np.cos(k)])
        a.add(tube([d * [rx + 0.012, 1, rz + 0.012] + [0, 0.016, 0], d * [rx + 0.0185, 1, rz + 0.0185] + [0, 0.004, 0], d * [rx + 0.013, 1, rz + 0.013] + [0, -0.008, 0]], [0.0026], n=6), CREAM, sharp=80)
    for s in (1, -1):
        flap = shell(lambda u, v: (lambda t: (s * np.sin(t) * (rx + 0.002 - 0.012 * v), -0.004 - 0.092 * v, np.cos(t) * (rz + 0.002 - 0.012 * v)))(1.02 + (u - 0.5) * (1.05 - 0.62 * v ** 2) + 0.30), 13, 11, 0.009)
        a.add(flap, st, sharp=60, bevel=0.002)
        d = np.array([s * np.sin(1.30), 0, np.cos(1.30)])
        a.add(dome(0.0095, 0.007, 14).at(*(d * [rx + 0.001, 1, rz + 0.001] + [0, -0.036, 0]), face(d)), au, sharp=60)
    a.add(ball(0.100, 28, 14, y=0.8, z=1.1).at(0, 0.052, 0), DARK, sharp=80)
    return a


def _knight_helm(name, metal, trim, view, extra, seed=1):
    a = Arm(name, density=750, sizes=((1024, 1024),), extras={'view': view}, wear=(0.004, 0.012, 0.05))
    rx, rz = 0.104, 0.122
    opened = lambda v: 0.0 if v > 0.50 else 0.60 - 0.10 * (v / 0.5)
    # The bowl and the cheeks: closed over the brow, open for the face below it.
    a.add(_dome_skin(rx, rz, 0.052, 0.176, lambda v: 0.0, m=17), metal, sharp=60)
    def cheek(u, v, s):
        t = 0.50 + 0.16 * (1 - v) ** 2 + (np.pi - 0.50) * u
        drop = -0.098 + 0.040 * u
        return (s * np.sin(t) * rx * (1.0 + 0.02 * np.sin(v * np.pi)), 0.058 + (drop - 0.058) * (1 - v), np.cos(t) * rz * (1.0 - 0.05 * (1 - v)))
    for s in (1, -1):
        a.add(shell(lambda u, v: cheek(u, v, s), 23, 11, 0.009), metal, sharp=60)
        P = [cheek(0.0, v, s) for v in np.linspace(1, 0, 9)] + [cheek(u, 0.0, s) for u in np.linspace(0.05, 1, 16)]
        a.add(tube([np.array(p) * [1.02, 1, 1.02] for p in P], [0.0058], n=8), trim, sharp=80)
    a.add(_trim(rx, rz, 0.056, 0.0105, k=1.012, n=60), trim, sharp=80)
    # The nose piece.
    a.add(plate([(-0.011, -0.030), (0.0, -0.040), (0.011, -0.030), (0.0145, 0.050), (0.019, 0.074), (0, 0.082), (-0.019, 0.074), (-0.0145, 0.050)], 0.006, 0.003, z=rz + 0.006), trim, sharp=25)
    def comb(u, v):
        t = -0.32 + u * 2.55
        k = 0.0085 * (1 - 0.6 * v)
        return t, k
    Q = [np.array([0, 0.066 + 0.112 * np.sin(np.clip(t, 0, np.pi)) ** 0.8, np.cos(np.clip(t, 0, np.pi)) * (rz + 0.002)]) for t in np.linspace(0.10, np.pi - 0.2, 26)]
    a.add(tube(Q, [0.0095], n=8), trim, sharp=80)
    del comb, opened
    a.add(ball(0.099, 28, 14, y=1.05, z=1.12).at(0, 0.010, -0.004), DARK, sharp=80)
    for s in (1, -1):
        for u, v in ((0.30, 0.72), (0.52, 0.72), (0.30, 0.30)):
            p = np.array(cheek(u, v, s))
            a.add(dome(0.0056, 0.0050, 10).at(*p, face(p * [1, 0, 1])), gilt(), sharp=60)
    extra(a, rx, rz, Q)
    return a


def iron_helmet():
    def plume(a, rx, rz, Q):
        red = [paint(c, rough=0.55, dark=0.4) for c in ('#F0283C', '#C81430', '#FF4A4A')]
        g = np.random.default_rng(3)
        for i, q in enumerate(np.linspace(3, len(Q) - 1, 21)):
            p = np.array(Q[int(q)])
            d = p - np.array([0, 0.052, 0])
            d /= np.linalg.norm(d)
            back = np.array([0, d[2], -d[1]]) * 0.55
            for k in (-1, 0, 1):
                a.add(leaf(0.052 + g.uniform(-0.006, 0.006), 0.0105, 0.18, -0.012, 0.0024, n=7, full=0.6).at(*(p + d * 0.004 + [k * 0.005, 0, 0]), face(d + back + [k * 0.22, 0, 0], (1, 0, 0))), red[(i + k) % 3], sharp=40)
    return _knight_helm('iron-helmet', steel('#D6E0EA', '#566373', rough=0.25, hammer=0.7, scratch=0.7), steel('#F2F6FA', '#7C8998', rough=0.18), (28, 8, 0), plume)


def diamond_helmet():
    def crest(a, rx, rz, Q):
        j = jewel('#4FD6F7', '#0B6FC0', '#FFFFFF', 3, light=0.4)
        for i, (q, s) in enumerate(((3, 0.050), (7, 0.068), (11, 0.080), (15, 0.070), (19, 0.054), (23, 0.040))):
            p = np.array(Q[q])
            d = p - np.array([0, 0.040, 0])
            d /= np.linalg.norm(d)
            a.add(facets(crystal(s, 0.0155, 6, 0.5, seed=i), i).at(*(p - d * 0.004), face(d + np.array([0, d[2], -d[1]]) * 0.35)), j, sharp=6)
        a.add(facets(hull([(0.0145 * r * np.cos(q / 6 * TAU), 0.0195 * r * np.sin(q / 6 * TAU), z) for r, z in ((1, 0), (1, 0.005), (0.5, 0.013)) for q in range(6)]), 7).at(0, 0.056, rz + 0.012), jewel('#FFFFFF', '#7FE0FF', '#FFFFFF', light=0.7), sharp=8)
        for s in (1, -1):
            for k, (l, z_) in enumerate(((0.074, 0.010), (0.056, -0.014), (0.042, -0.034))):
                a.add(facets(crystal(l, 0.0125, 6, 0.55, seed=k + 3), k + 9).at(s * (rx + 0.001), 0.056 - k * 0.004, z_, face([s * 0.75, 0.75, -0.55 - 0.2 * k])), j, sharp=6)
    return _knight_helm('diamond-helmet', _crystal_plate(1), gilt(rough=0.18, hammer=0.4), (28, 8, 0), crest)


def _crystal_plate(seed=0.0):
    """Plates grown of diamond: big pale and deep cells under a mirror skin."""
    def make(g):
        at = g.vec(g.x + (g.noise(9, 2, seed=seed) - 0.5) * 0.02, g.y * 0.8, g.z)
        z, d = g.cell_id(17, at=at, seed=seed), g.cells(17, 'DISTANCE_TO_EDGE', at=at, seed=seed)
        e, n = g.edge(), g.nook()
        c = g.ramp(z, [(0.0, '#1787DA'), (0.45, '#2BB4EE'), (0.8, '#66DBF8'), (1.0, '#BFF5FF')])
        c = g.mix(c, '#E8FCFF', g.step(d, 0.032, 0.008) * 0.45)
        c = g.mix(g.mix(c, '#0A3F9E', (n * 1.2).clamp()), '#FFFFFF', e.step(0.2, 0.75) * 0.85)
        return dict(colour=c, rough=0.07 + z * 0.08, metal=g.const(0.45), height=z * 0.0022 - g.step(d, 0.04, 0.0) * 0.001, glow=g.scale(c, z * z * 0.18 + 0.04))
    return make


def _torso(rows, chest=0.0, n=44):
    """A body's front and back as one shape: rows of (y, half width, half depth). chest: how far the breast stands out."""
    rings = []
    t = np.arange(n) / n * TAU
    P = spline(rows, 24)
    for y, w, d in P:
        x = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** 0.82 * w
        z = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** 0.82 * d
        b = chest * np.exp(-((y - 0.235) / 0.060) ** 2)
        z = z + b * (z > 0) * (np.exp(-((np.abs(x) - 0.062) / 0.046) ** 2) + 0.25 * np.exp(-(x / 0.03) ** 2))
        rings.append(np.stack([x, np.full(n, y), z], 1))
    return loft(rings)


BODY = [(0.0, 0.142, 0.096), (0.050, 0.126, 0.086), (0.095, 0.122, 0.083), (0.165, 0.147, 0.100), (0.235, 0.163, 0.108), (0.290, 0.152, 0.094), (0.325, 0.112, 0.078), (0.348, 0.074, 0.065), (0.362, 0.066, 0.061)]


def _on(y, x, chest=0.0, out=0.0):
    """The place on the body's front at this height and width."""
    P = spline(BODY, 60)
    w, d = np.interp(y, P[:, 0], P[:, 1]) + out, np.interp(y, P[:, 0], P[:, 2]) + out
    s = np.clip(abs(x) / w, 0, 0.999) ** (1 / 0.82)
    z = np.sqrt(1 - s * s) ** 0.82 * d
    b = chest * np.exp(-((y - 0.235) / 0.060) ** 2) * (np.exp(-((abs(x) - 0.062) / 0.046) ** 2) + 0.25 * np.exp(-(x / 0.03) ** 2))
    return np.array([x, y, z + b])


def _belt(a, y, h, strap, buckle, out=0.006):
    P = spline(BODY, 60)
    w, d = np.interp(y, P[:, 0], P[:, 1]) + out, np.interp(y, P[:, 0], P[:, 2]) + out
    a.add(shell(lambda u, v: (np.sign(np.sin(u * TAU)) * abs(np.sin(u * TAU)) ** 0.82 * w, y - h + 2 * h * v, np.sign(np.cos(u * TAU)) * abs(np.cos(u * TAU)) ** 0.82 * d), 73, 4, 0.006), strap, sharp=50)
    o = np.array([(-0.026, -0.022), (0.026, -0.022), (0.026, 0.022), (-0.026, 0.022)])
    P = np.column_stack([spline(np.vstack([o, o[:1]]), 4)[:-1], np.zeros(4)]) + [0, y, d + 0.007]
    a.add(closed(np.array([P[i] * (1 - t) + P[(i + 1) % 4] * t for i in range(4) for t in (0.08, 0.5, 0.92)]), 0.0052, 8), buckle, sharp=60)
    a.add(tube([(-0.026, y, d + 0.010), (0.024, y, d + 0.013)], [0.0038], n=8), buckle, sharp=80)


def _shoulder(a, stuff, trim, layers, spread=1.0, x=0.150, y=0.272):
    """A cap over each shoulder, closed to the front and the back, and lames below it."""
    for s in (1, -1):
        for j in range(layers - 1, -1, -1):
            q0, q1 = (0.0, 1.34) if j == 0 else (0.95, 1.45)

            def p(u, v, j=j, q0=q0, q1=q1):
                f, q = (u - 0.5) * np.pi * 1.22, q0 + (q1 - q0) * v
                r = 0.066 * spread * (1 - 0.045 * j)
                return (s * (x + 0.007 * j + np.sin(q) * np.cos(f) * r * 0.92), y - 0.027 * j + np.cos(q) * r * 0.90 - 0.006 * np.sin(q) * np.cos(f), np.sin(q) * np.sin(f) * r * 1.22)
            a.add(shell(p, 25, 11, 0.007), stuff, sharp=60)
            a.add(tube([np.array(p(u, 1.0)) for u in np.linspace(0, 1, 25)], [0.0052], n=8), trim, sharp=80)


def leather_chestplate():
    a = Arm('leather-chestplate', density=700, sizes=((1024, 1024),), extras={'view': (-20, 8, 0)}, wear=(0.005, 0.014, 0.05))
    st, dk, au = hide('#C97434', '#743A16', 2), hide('#80401C', '#371809', 5), gilt()
    a.add(_torso(BODY, 0.010), st, sharp=70)
    a.add(hoop(0.070, 0.064, 0.0105, 0.366, 40), dk, sharp=80)
    a.add(lathe([(0.060, 0.352), (0.058, 0.3705)], 24, squash=0.92), DARK, sharp=60)
    # Laced shut down the front.
    for y in np.linspace(0.105, 0.330, 9):
        for s in (1, -1):
            p = _on(y, s * 0.0155, 0.010, 0.003)
            a.add(dome(0.0050, 0.0036, 10).at(*p, face(p * [0.3, 0, 1])), au, sharp=60)
    Y = np.linspace(0.105, 0.330, 9)
    for s in (1, -1):
        for y0, y1 in zip(Y, Y[1:]):
            p, q = _on(y0, s * 0.0155, 0.010, 0.006), _on(y1, -s * 0.0155, 0.010, 0.006)
            a.add(tube([p, (p + q) / 2 + [0, 0, 0.003 + 0.0015 * s], q], [0.0032], n=6), CREAM, sharp=80)
    for s in (1, -1):
        a.add(tube([_on(y, s * 0.030, 0.010, 0.002) for y in np.linspace(0.075, 0.345, 24)], [0.0044], n=7), dk, sharp=80)
        for y in np.linspace(0.085, 0.335, 17):
            p, q = _on(y, s * 0.0385, 0.010, 0.0015), _on(y + 0.007, s * 0.0385, 0.010, 0.0015)
            a.add(tube([p, q], [0.0019], n=5), CREAM, sharp=80)
    _belt(a, 0.074, 0.017, dk, au)
    # Studded skirt.
    for i in range(12):
        t = (i + 0.5) / 12 * TAU
        c, s = np.sin(t), np.cos(t)
        w = 0.036
        R = rot(0, np.degrees(t), 0) @ rot(-10)
        a.add(plate([(-w, -0.062), (0, -0.072), (w, -0.062), (w, 0.004), (-w, 0.004)], 0.005, 0.002).at(c * 0.138, 0.056, s * 0.094, R), st if i % 2 else dk, sharp=40)
        for y in (-0.044, -0.020):
            a.add(dome(0.0056, 0.0046, 10).at(*(np.array([c * 0.138, 0.056, s * 0.094]) + R @ np.array([0, y, 0.005])), R @ rot(90)), au, sharp=60)
    _shoulder(a, st, dk, 2)
    return a


def _plate_chest(name, metal, trim, inner, extra, layers=3, chest=0.022):
    a = Arm(name, density=700, sizes=((1024, 1024),), extras={'view': (-20, 8, 0)}, wear=(0.004, 0.013, 0.05))
    a.add(_torso(BODY, chest), metal, sharp=70)
    a.add(hoop(0.072, 0.066, 0.0095, 0.364, 40), trim, sharp=80)
    a.add(lathe([(0.062, 0.350), (0.060, 0.3695)], 24, squash=0.92), DARK, sharp=60)
    a.add(tube([_on(y, 0.0, chest, 0.001) for y in np.linspace(0.075, 0.335, 24)], [0.0062, 0.0074, 0.0050], n=8), trim, sharp=80)
    for s in (1, -1):
        a.add(tube([_on(y, s * (0.136 - (0.196 - y) * 0.28 - 0.55 * max(0.150 - y, 0)), chest * 0.6, 0.001) for y in np.linspace(0.196, 0.092, 14)], [0.0040], n=7), trim, sharp=80)
        a.add(tube([_on(0.182 + 0.012 * np.cos(x / 0.15 * np.pi), s * x, chest, 0.001) for x in np.linspace(0.004, 0.134, 16)], [0.0052], n=7), trim, sharp=80)
    _belt(a, 0.074, 0.016, inner, gilt())
    # Lames below the belt.
    for j in range(3):
        a.add(shell(lambda u, v: (lambda t, w, d: (np.sign(np.sin(t)) * abs(np.sin(t)) ** 0.82 * w, 0.058 - 0.026 * j - 0.036 * v, np.sign(np.cos(t)) * abs(np.cos(t)) ** 0.82 * d))(u * TAU, 0.134 + 0.008 * j + 0.012 * v, 0.092 + 0.006 * j + 0.009 * v), 65, 5, 0.006), metal, sharp=60)
        a.add(hoop(0.147 + 0.008 * j, 0.102 + 0.006 * j, 0.0036, 0.022 - 0.026 * j, 60), trim, sharp=80)
    _shoulder(a, metal, trim, layers, 1.12)
    extra(a, chest)
    return a


def iron_chestplate():
    def extra(a, chest):
        for s in (1, -1):
            for y, x in ((0.312, 0.072), (0.150, 0.098), (0.116, 0.084)):
                p = _on(y, s * x, chest, 0.002)
                a.add(dome(0.0062, 0.0052, 10).at(*p, face(p * [1, 0, 1])), gilt(), sharp=60)
    return _plate_chest('iron-chestplate', steel('#D3DDE8', '#535F6E', rough=0.25, hammer=0.6, scratch=0.7), steel('#F4F8FC', '#7F8C9B', rough=0.18), hide('#C22B34', '#5C0D18', 3), extra)


def diamond_chestplate():
    def extra(a, chest):
        p = _on(0.250, 0.0, chest, 0.004)
        a.add(plate(np.array([(0, -0.040), (0.026, 0), (0, 0.040), (-0.026, 0)]), 0.006, 0.003).at(*p), gilt(rough=0.18), sharp=20)
        a.add(facets(hull([(x * k, y * k, z) for k, z in ((1, 0), (1, 0.005), (0.45, 0.018)) for x, y in ((0, -0.031), (0.019, 0), (0, 0.031), (-0.019, 0))]), 2).at(*(p + [0, 0, 0.004])), jewel('#FFFFFF', '#7FE0FF', '#FFFFFF', light=0.7), sharp=8)
        j = jewel('#4FD6F7', '#0B6FC0', '#FFFFFF', 3, light=0.4)
        for s in (1, -1):
            for k, (l, z_) in enumerate(((0.074, 0.0), (0.052, 0.034), (0.052, -0.034))):
                a.add(facets(crystal(l, 0.016, 6, 0.5, seed=k + 3), k + 9).at(s * 0.176, 0.326, z_, face([s * 0.50, 1, z_ * 7])), j, sharp=6)
    return _plate_chest('diamond-chestplate', _crystal_plate(3), gilt(rough=0.18, hammer=0.4), hide('#F2F6FF', '#8FA4C8', 3), extra)


def _boot(cuff=0.0):
    """A left boot standing on the origin, its toe toward +Z: rows down the leg, round the heel, out to the toe."""
    n = 26
    t = np.arange(n) / n * TAU
    rows = [(0.232, -0.012, 0, 0.050 + cuff, 0.056 + cuff), (0.200, -0.012, 0, 0.047, 0.053), (0.150, -0.012, 0, 0.042, 0.047), (0.105, -0.010, 4, 0.038, 0.044), (0.078, -0.004, 20, 0.039, 0.049),
            (0.058, 0.014, 44, 0.041, 0.055), (0.044, 0.044, 66, 0.044, 0.046), (0.036, 0.078, 80, 0.047, 0.036), (0.031, 0.106, 88, 0.043, 0.029), (0.028, 0.128, 92, 0.030, 0.021), (0.027, 0.139, 94, 0.012, 0.009)]
    P = spline(rows, 34)
    rings = []
    for y, z, tilt, w, l in P:
        k = np.radians(tilt)
        u, v = np.sin(t) * w, np.cos(t) * l
        yy, zz = y + v * np.sin(k), z + v * np.cos(k)
        rings.append(np.stack([u, np.maximum(yy, 0.011), zz], 1))
    return loft(rings), P


def _sole(a, stuff, h=0.012):
    o = spline([(0, -0.062), (0.030, -0.048), (0.036, -0.012), (0.038, 0.030), (0.050, 0.076), (0.044, 0.114), (0.020, 0.140), (0, 0.145), (-0.020, 0.140), (-0.044, 0.114), (-0.050, 0.076), (-0.038, 0.030), (-0.036, -0.012), (-0.030, -0.048), (0, -0.062)], 42)[:-1]
    return [(plate(o, h / 2, 0.0025).at(0, h / 2, 0, rot(90)), stuff, 30), (box(0.030, 0.007, 0.026).at(0, -0.005, -0.032), stuff, 30)]


def _pair(name, make, view=(-44, 14, 0)):
    a = Arm(name, density=750, sizes=((1024, 1024),), extras={'view': view}, wear=(0.004, 0.012, 0.05))
    parts = make()
    for s, x, z, turn in ((1, 0.062, 0.020, 8), (-1, -0.066, -0.034, -10)):
        for mesh, stuff, sharp in parts:
            m = mesh if s > 0 else mesh.mirror()
            a.add(m.at(x, 0, z, rot(0, turn, 0)), stuff, sharp=sharp)
    return a


def leather_boots():
    def make():
        st, dk, au = hide('#C06A2C', '#6A3210', 2), hide('#6E3616', '#2C1207', 5), gilt()
        m, P = _boot()
        out = [(m, st, 70)] + _sole(None, dk)
        out.append((hoop(0.052, 0.058, 0.012, 0.226, 36, 8, 1.6).at(0, 0, -0.012), hide('#E8B878', '#A06E3A', 7), 80))
        out.append((lathe([(0.044, 0.215), (0.043, 0.2345)], 24, squash=1.1).at(0, 0, -0.012), DARK, 60))
        for y, r in ((0.158, 1.0), (0.096, 0.98)):
            k = np.interp(-y, -P[:, 0], P[:, 3]), np.interp(-y, -P[:, 0], P[:, 4])
            z = np.interp(-y, -P[:, 0], P[:, 1])
            out.append((hoop(k[0] + 0.001, k[1] + 0.001, 0.0062, y, 36, 8, 1.7).at(0, 0, z), dk, 80))
            out.append((closed(np.array([(0.0, -0.011, 0), (0.011, -0.011, 0), (0.011, 0.011, 0), (0.0, 0.011, 0), (-0.011, 0.011, 0), (-0.011, -0.011, 0)]) + [0, y, z + k[1] + 0.007], 0.0028, 7).at(0, 0, 0), au, 80))
        for i in range(9):
            v = 7 + i * 1.8
            q = P[int(v)]
            c = np.radians(q[2])
            top = np.array([0, q[0] + q[4] * np.sin(c), q[1] + q[4] * np.cos(c)])
            d = np.array([0, np.sin(c), np.cos(c)])
            w = 0.0135
            side = lambda s, o: np.array([s * w, 0, 0]) + top - d * q[4] * (1 - np.sqrt(1 - (w / q[3]) ** 2)) + d * o
            nxt = (P[int(v + 1.8)][:2] - q[:2]) if v + 1.8 < len(P) else np.zeros(2)
            out.append((tube([side(-1, 0.0005), top + d * 0.0042 + [0, nxt[0] / 2, nxt[1] / 2], side(1, 0.0005) + [0, nxt[0], nxt[1]]], [0.0026], n=6), CREAM, 80))
            for s in (1, -1):
                out.append((dome(0.0042, 0.0034, 8).at(*side(s, 0.0), face(d + [s * 0.3, 0, 0])), au, 60))
        return out
    return _pair('leather-boots', make)


def _plated(metal, trim, spikes=None):
    def make():
        m, P = _boot(0.004)
        out = [(m, metal, 70)] + _sole(None, steel('#6B7788', '#28303C', rough=0.36))
        out.append((hoop(0.055, 0.061, 0.0078, 0.231, 40).at(0, 0, -0.012), trim, 80))
        out.append((lathe([(0.047, 0.215), (0.046, 0.2355)], 24, squash=1.1).at(0, 0, -0.012), DARK, 60))
        # Lames over the ankle and the foot.
        t = np.linspace(-1.75, 1.75, 21)
        for v in (12, 15.5, 19, 22.5, 26, 29):
            q = np.array([np.interp(v, np.arange(len(P)), P[:, k]) for k in range(5)])
            c = np.radians(q[2])
            w, l = q[3] + 0.0035, q[4] + 0.0035
            pts = [(np.sin(b) * w, max(q[0] + np.cos(b) * l * np.sin(c), 0.013), q[1] + np.cos(b) * l * np.cos(c)) for b in t]
            out.append((tube(pts, [0.0048], n=8), trim, 80))
        # The shin guard: a ridge, and a knee cop with a stud.
        shin = lambda y, x, o=0.0: np.array([x, y, np.interp(-y, -P[:, 0], P[:, 1]) + np.sqrt(max(1 - (x / (np.interp(-y, -P[:, 0], P[:, 3]) + 0.006)) ** 2, 0)) * (np.interp(-y, -P[:, 0], P[:, 4]) + 0.006) + o])
        out.append((shell(lambda u, v: shin(0.112 + 0.110 * v, (u * 2 - 1) * (0.026 + 0.010 * v), 0.004 * (1 - abs(u * 2 - 1))), 11, 9, 0.006), metal, 40))
        out.append((tube([shin(y, 0, 0.006) for y in np.linspace(0.112, 0.222, 8)], [0.0040], n=8), trim, 80))
        out.append((tube([shin(0.112 + 0.110 * v, s * (0.026 + 0.010 * v)) for s, v in [(1, v) for v in np.linspace(1, 0, 7)] + [(-1, v) for v in np.linspace(0, 1, 7)]], [0.0040], n=8), trim, 80))
        for s in (1, -1):
            out.append((dome(0.0052, 0.0044, 10).at(*shin(0.150, s * 0.019, 0.001), rot(90)), gilt(), 60))
        if spikes:
            out += spikes(shin)
        return out
    return make


def iron_boots():
    return _pair('iron-boots', _plated(steel('#D3DDE8', '#535F6E', rough=0.25, hammer=0.6, scratch=0.7), steel('#F4F8FC', '#7F8C9B', rough=0.18)))


def diamond_boots():
    j = jewel('#4FD6F7', '#0B6FC0', '#FFFFFF', 3, light=0.4)

    def spikes(shin):
        out = [(facets(hull([(0.0115 * r * np.cos(q / 6 * TAU), 0.0165 * r * np.sin(q / 6 * TAU), z) for r, z in ((1, 0), (1, 0.004), (0.5, 0.011)) for q in range(6)]), 7).at(*shin(0.196, 0, 0.007)), jewel('#FFFFFF', '#7FE0FF', '#FFFFFF', light=0.7), 8)]
        for k, (y, l) in enumerate(((0.226, 0.052), (0.206, 0.036))):
            for s in (1, -1):
                out.append((facets(crystal(l, 0.010, 6, 0.55, seed=k + 3), k + 4).at(s * 0.052, y, -0.020, face([s * 0.8, 0.7, -0.5])), j, 6))
        return out
    return _pair('diamond-boots', _plated(_crystal_plate(5), gilt(rough=0.18, hammer=0.4), spikes))


GOODS = {'health-potion': health_potion, 'mana-potion': mana_potion, 'bone': bone_, 'leather': leather_, 'iron-nugget': iron_nugget, 'emerald': emerald, 'diamond': diamond, 'arrow': arrow,
         'spider-eye': spider_eye, 'string': string_, 'ender-pearl': ender_pearl, 'star-fragment': star_fragment, 'dragon-scale': dragon_scale, 'coin': coin, 'golden-crown': golden_crown,
         'crown-of-the-dragon-king': crown_of_the_dragon_king, 'ember-fang': ember_fang, 'lodestone': lodestone, 'snare-knot': snare_knot, 'prism-shard': prism_shard,
         'storm-anklet': storm_anklet, 'last-word': last_word, 'blood-cup': blood_cup, 'echo-bell': echo_bell, 'winter-heart': winter_heart, 'glass-fang': glass_fang, 'thorn-heart': thorn_heart,
         'ghost-blades': ghost_blades,
         'wooden-shield': wooden_shield, 'iron-shield': iron_shield, 'diamond-shield': diamond_shield, 'leather-helmet': leather_helmet, 'iron-helmet': iron_helmet, 'diamond-helmet': diamond_helmet,
         'leather-chestplate': leather_chestplate, 'iron-chestplate': iron_chestplate, 'diamond-chestplate': diamond_chestplate, 'leather-boots': leather_boots, 'iron-boots': iron_boots, 'diamond-boots': diamond_boots}

if __name__ == '__main__':
    import os
    import sys
    import traceback

    import kit
    names, folder = [q for q in sys.argv[1:] if not q.startswith('--')][:2]
    os.makedirs(folder, exist_ok=True)
    for name in (GOODS if names == 'all' else names.split(',')):
        try:
            kit.build(GOODS[name](), os.path.join(folder, f'{name}.glb'), scale=0.5 if '--quick' in sys.argv else 1.0)
        except Exception:
            traceback.print_exc()
            print(f'FAILED {name}', flush=True)
