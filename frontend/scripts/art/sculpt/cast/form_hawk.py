"""What lightning makes of the player: a thunder hawk of gold and storm blue, four and a half metres from wing tip to wing tip,
with the bolt itself running down the quills of its great feathers and standing in a crest on its head. It never stands: it
hangs on its wings, flies, or falls on what it hunts, so it rests in flight, body level, wings spread, talons hanging.

A feather is a thin leaf of its own (Plumage), laid like a tile: quills on each joint of the wing, two rows of coverts over
their roots above and below, and small ones all down the body."""
import numpy as np

from build import Character
from _made import Made
from rig import Pose, Rig, bake, ease, ease_in, ease_out, keys, wave
from sdf import Prim, Shell, V, ball, cone, curve, ell, rot, smin, srgb

GOLD, LIGHT, RUST, STORM, NIGHT = '#F2A81C', '#FFD766', '#B4591A', '#2C4FA8', '#16224F'
BREAST, BREAST2, BAR = '#FFF4D6', '#F3C977', '#C27A2E'
BEAK, CERE, LEG, CLAW = '#2B2E45', '#FFC928', '#F0A81E', '#1A1A28'
EYE, BOLT, BOLT2 = '#FFC83C', '#FFD21F', '#FFFBD8'
APART = True
MATTER = {GOLD: 'hair', LIGHT: 'hair', RUST: 'hair', STORM: 'hair', NIGHT: 'hair', BREAST: 'hair', BREAST2: 'hair', BAR: 'hair', BEAK: 'chitin', CERE: 'leather', LEG: 'scales', CLAW: 'smooth', '*': 'down'}
FINE = {'legs': .5}

SH, EL, WR, TIP = V(.22, 1.40, .30), V(.86, 1.50, .06), V(1.34, 1.53, .40), V(1.62, 1.53, .30)


def grain(p):
    """Barbs run back and out along a wing, back down the body."""
    out = np.clip((np.abs(p[:, 0]) - .3) / .3, 0, 1)
    return np.stack([np.sign(p[:, 0]) * .75 * out, -.10 * (1 - out), -np.ones(len(p))], 1)


class Plumage(Made):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.shade = np.random.default_rng(11)

    def feather(self, root, d, n, length, width, colours, bone, droop=.10, nu=7, sides=(1, -1), lean=0.0):
        """One leaf from `root` along d, facing n, bending away from n toward its tip. colours: (how far along, hex), ...
        The vane that lies under its neighbour is dark and the shaft is light, and no two are quite one colour: so a wing is feathers, not a cloth."""
        root, d, n = V(root), V(d) / np.linalg.norm(d), V(n)
        n = n - d * (n @ d)
        n /= np.linalg.norm(n)
        x = np.cross(d, n)
        u = np.linspace(0, 1, nu)
        half = width * np.minimum(1, (u / .30 + .12) ** .5) * np.sqrt(np.clip(1 - .96 * np.clip((u - .52) / .48, 0, 1) ** 2.4, 0, 1))
        s = np.array([-1.0, 0.0, 1.0])
        P = root + d * (u * length)[:, None] - n * (droop * length * u ** 2)[:, None]
        G = P[:, None] + x * ((s[None] + lean * (1 - s[None] ** 2)) * half[:, None])[..., None] - n * (np.abs(s)[None] * half[:, None] * .30)[..., None]
        at, hexes = [c[0] for c in colours], np.array([srgb(c[1]) for c in colours])
        c = np.stack([np.interp(u, at, hexes[:, k]) for k in range(3)], 1)
        c = np.repeat(c[:, None], 3, 1) * (np.array([.70, 1.30, 1.04]) * self.shade.uniform(.90, 1.14))[None, :, None]
        c *= np.interp(u, (0, .22, 1), (.72, 1, 1))[:, None, None]
        N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        N *= np.sign((N @ n).mean() or 1)
        q = np.arange(nu * 3).reshape(nu, 3)
        quad = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
        tri = np.vstack([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
        v = G.reshape(-1, 3)
        fn = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
        tri[fn @ n < 0] = tri[fn @ n < 0][:, ::-1]
        for way in sides:
            base = sum(map(len, self.v))
            self.v.append(v + n * .003 * way), self.n.append(N.reshape(-1, 3) * way), self.c.append(np.clip(c.reshape(-1, 3), 0, 1)), self.b.append(bone)
            self.t.extend(((tri if way > 0 else tri[:, ::-1]) + base).tolist())
        self.tree = None
        return P


def mirror(name):
    return name[:-2] + '_R' if name.endswith('_L') else name


def make():
    r = Rig()
    r.joint('root', None, (0, 0, 0)).joint('hips', 'root', (0, 1.18, -.05)).joint('chest', 'hips', (0, 1.26, .22))
    r.joint('neck', 'chest', (0, 1.38, .52)).joint('neck1', 'neck', (0, 1.52, .68)).joint('head', 'neck1', (0, 1.64, .78)).joint('jaw', 'head', (0, 1.60, .92))
    r.joint('tail', 'hips', (0, 1.14, -.46)).joint('fan_L', 'tail', (.04, 1.13, -.52), sym=True)
    r.joint('wing_L', 'chest', SH, sym=True).joint('wfore_L', 'wing_L', EL, sym=True).joint('whand_L', 'wfore_L', WR, sym=True).joint('wtip_L', 'whand_L', TIP, sym=True)
    r.joint('thigh_L', 'hips', (.15, 1.06, -.06), sym=True).joint('shin_L', 'thigh_L', (.18, .80, .06), sym=True).joint('foot_L', 'shin_L', (.18, .48, -.06), sym=True)

    # --- The body under the feathers: a deep breast, a neck that is all plumage, thighs in breeches.
    s = Shell('body', .016, 1500, soft=.06, edge=.02)
    s.add(ell((0, 1.235, .23), (.268, .262, .345), rot(-14)), GOLD, 'chest', 0)
    s.add(ell((0, 1.17, -.16), (.185, .175, .34), rot(-6)), GOLD, 'hips', .14)
    s.add(cone((0, 1.33, .42), (0, 1.52, .66), .180, .122), GOLD, 'neck', .10)
    s.add(cone((0, 1.50, .64), (0, 1.64, .78), .130, .118), GOLD, 'neck1', .06)
    s.add(ell((.15, .99, -.05), (.115, .19, .135), rot(14)), RUST, 'thigh_L', .06, sym=True)
    s.add(cone((.17, .90, .00), (.18, .74, .055), .095, .050), RUST, 'thigh_L', .04, sym=True)
    s.add(cone(SH + V(-.06, -.03, 0), EL, .085, .050), GOLD, 'wing_L', .05, sym=True)
    s.add(cone(EL, WR, .050, .040), GOLD, 'wfore_L', .03, sym=True)
    s.add(cone(WR, TIP, .040, .018), GOLD, 'whand_L', .03, sym=True)
    under = [ell((0, 1.235, .23), (.268, .262, .345), rot(-14)), ell((0, 1.17, -.16), (.185, .175, .34), rot(-6)), cone((0, 1.33, .42), (0, 1.52, .66), .180, .122), cone((0, 1.50, .64), (0, 1.64, .78), .130, .118)]
    s.paint(Prim(lambda p: np.maximum(p[:, 1] - np.interp(p[:, 2], (-.45, .14, .40, .61, .78), (1.13, 1.20, 1.28, 1.46, 1.58)), np.abs(p[:, 0]) - .26), (0, 1.2, .2), 2.0), BREAST, .05)
    s.paint(ell((0, 1.18, .50), (.16, .10, .16)), BREAST2, .10, .7)
    sh = [s]

    def skin(p):
        d = under[0](p)
        for q, k in zip(under[1:], (.14, .10, .06)):
            d = smin(d, q(p), k)
        return d

    def settle(p, inn):
        t = np.linspace(.6, 0, 241)
        q = V(inn) + (V(p) - V(inn)) * t[:, None]
        q = q[int(np.argmax(skin(q) < 0))]
        n = np.array([skin(q[None] + e)[0] - skin(q[None] - e)[0] for e in np.eye(3) * .008])
        return q, n / np.linalg.norm(n)

    # --- Small feathers all over it, laid from the tail forward so each covers the next one's root.
    fl = Plumage('plumage', tris=6400, ao=.6)
    rng = np.random.default_rng(5)
    line = [(-.40, 1.15), (-.31, 1.155), (-.22, 1.165), (-.13, 1.18), (-.04, 1.195), (.05, 1.21), (.14, 1.225), (.23, 1.245), (.32, 1.27), (.40, 1.31), (.47, 1.37), (.54, 1.435), (.61, 1.50), (.68, 1.56), (.74, 1.61)]
    for i, (z, y) in enumerate(line):
        up = V(0, .85, -.55) if i > 9 else V(0, 1, 0)
        count = 15 if i < 11 else 12
        for k in range(count):
            a = 2 * np.pi * (k + .5 * (i % 2)) / count
            way = V(np.sin(a), 0, 0) + up * np.cos(a)
            q, n = settle(V(0, y, z) + way * .5, (0, y, z))
            belly = -np.cos(a) > .15
            d = V(0, -.18, -1) if i <= 9 else V(0, -.75, -.62)
            d = d - n * (d @ n) + n * .13 + rng.normal(0, .04, 3)
            col = (0, RUST), (.35, GOLD), (.8, GOLD), (1, LIGHT)
            if belly:                                                       # its breast is pale, each feather of it edged with a bar, broader toward the flanks
                edge = BAR if -np.cos(a) < .62 or i % 3 == 0 else BREAST2
                col = ((0, BREAST2), (.30, BREAST), (.68, BREAST), (.80, edge), (1, edge))
            elif i < 6:
                col = ((0, NIGHT), (.35, STORM), (.75, GOLD), (1, LIGHT))
            z0 = q[2]
            bone = {'hips': 1.0} if z0 < 0 else {'hips': 1 - z0 / .12, 'chest': z0 / .12} if z0 < .12 else {'chest': 1.0} if z0 < .42 else {'neck': 1.0} if z0 < .62 else {'neck1': 1.0}
            L = (.20 if i < 10 else .15) * rng.uniform(.9, 1.12)
            fl.feather(q - n * .003, d, n, L * (.86 if belly else 1), L * (.46 if belly else .40), col, bone, -.02 if not belly else .05, nu=5, sides=(1,))
    # Breeches.
    for x, side in ((1, '_L'), (-1, '_R')):
        for row, (y, z, w) in enumerate(((.80, .03, .080), (.86, .015, .100), (.92, .0, .118), (.98, -.02, .130), (1.05, -.04, .135))):
            for k in range(10):
                a = 2 * np.pi * (k + .5 * (row % 2)) / 10
                n = V(np.sin(a), .1, np.cos(a))
                q = V(x * .165, y, z) + V(np.sin(a) * w * .98, 0, np.cos(a) * w * 1.08)
                fl.feather(q, V(0, -1, -.30) + n * .06, n, .17, .060, ((0, BREAST2), (.4, BREAST), (.68, BREAST), (.80, BAR), (1, BAR)), 'thigh' + side, .06, nu=5, sides=(1,))
    sh.append(fl)

    # --- The wings. Quills first (the great ones on the hand, spread like fingers), then the coverts that hide their roots.
    wing = Plumage('wings', tris=9500, ao=.4)
    light = Made('quills', kind='glow', ao=0)
    light.tris = 1500
    joints = {'wing_L': (SH, EL), 'wfore_L': (EL, WR), 'whand_L': (WR, TIP)}
    great = ((0, LIGHT), (.30, GOLD), (.60, GOLD), (.70, STORM), (1, NIGHT))

    def on(bone, u):
        a, b = joints[bone]
        return a + (b - a) * u
    quills = []
    for k in range(10):        # ten on the hand: the outermost point the way the wing does
        u = k / 9
        a = np.radians(8 + 74 * u ** .85)                    # from out along the wing to nearly straight back
        quills.append((on('whand_L', 1 - u), V(np.cos(a), .02, -np.sin(a)), 1.02 - .20 * abs(u - .28) ** 1.1 - .16 * u, .078 + .012 * u, 'whand_L' if k > 3 else 'wtip_L'))
    for k in range(9):
        u = k / 9
        quills.append((on('wfore_L', 1 - u), V(.22 * (1 - u) + .02, 0, -1), .74 - .08 * u, .092, 'wfore_L'))
    for k in range(6):
        u = k / 6
        quills.append((on('wing_L', 1 - u), V(.02 - .16 * u, 0, -1), .64 - .10 * u, .092, 'wing_L'))
    lift = V(0, 1, 0)
    for x in (1, -1):
        M = V(x, 1, 1)
        name = (lambda b: b) if x > 0 else mirror
        for i, (q, d, L, w, bone) in enumerate(quills):
            q = q + V(0, -.020 - .0016 * i, -.01)
            P = wing.feather(q * M, d * M, lift, L, w, great, name(bone), .07, nu=9, lean=.0)
            if i < 10 or i % 2 == 0:       # the bolt down the quill
                m = len(P)
                zig = np.cross(d * M, lift)
                pts = [P[j] + lift * (.012 + .004 * np.sin(np.pi * j / m)) + zig * w * .15 * (0 if j in (0, m - 1) else (1 if j % 2 else -1)) for j in range(1, m)]
                light.sweep(pts, (.0068, .0060, .0030), BOLT, name(bone), seg=4, n=len(pts) - 1, smooth_=False)
        for side, n in ((1, lift), (-1, -lift)):      # coverts, over and under
            for row, (L, w, back, cols) in enumerate(((.36, .070, .055, ((0, GOLD), (.55, GOLD), (.8, LIGHT), (1, LIGHT))), (.25, .060, .025, ((0, RUST), (.5, GOLD), (1, LIGHT))), (.17, .052, -.008, ((0, RUST), (.6, RUST), (1, GOLD))))):
                if side < 0:
                    cols = tuple((u, BREAST if j < len(cols) - 1 else BREAST2) for j, (u, _c) in enumerate(cols))
                for bone, count in (('whand_L', 6), ('wfore_L', 9), ('wing_L', 9)):
                    for k in range(count):
                        u = (k + .5 * (row % 2)) / count
                        q = on(bone, 1 - u) + V(0, side * (.026 + .012 * row), -back)
                        a = np.radians(12 + 66 * u) if bone == 'whand_L' else np.radians(80 + 14 * u)
                        LL = L * (1.15 if bone == 'whand_L' else 1.0)
                        wing.feather(q * M, V(np.cos(a), -.04 * side, -np.sin(a)) * M, n, LL, w, cols, name(bone), .10, nu=5, sides=(1,))
    sh.append(wing)

    # --- The tail: a fan of ten, barred.
    tail = Plumage('fan', tris=1500, ao=.4)
    bars = ((0, GOLD), (.38, GOLD), (.44, STORM), (.52, STORM), (.58, LIGHT), (.72, LIGHT), (.80, NIGHT), (1, NIGHT))
    for k in range(5):
        for x, bone in ((1, 'fan_L'), (-1, 'fan_R')):
            a = np.radians(4 + 10.5 * k)
            d = V(x * np.sin(a), -.10, -np.cos(a))
            P = tail.feather(V(x * (.018 + .016 * k), 1.140 - .004 * k, -.44), d, lift, .74 - .035 * k, .085, bars, bone, .05, nu=11)
            if k in (0, 2, 4):
                zig = np.cross(d, lift)
                pts = [P[j] + lift * .014 + zig * .016 * (1 if j % 2 else -1) * (j not in (3, 10)) for j in range(3, 11)]
                light.sweep(pts, (.008, .007, .0035), BOLT, bone, seg=4, n=len(pts) - 1, smooth_=False)
    for side, n in ((1, lift), (-1, -lift)):
        for row, L in enumerate((.30, .22)):
            for k in range(-3, 4):
                a = np.radians(k * 11)
                tail.feather(V(k * .028, 1.145 + side * (.02 + .01 * row), -.40 + .05 * row), V(np.sin(a), -.06, -np.cos(a)), n, L, .062,
                             ((0, NIGHT), (.5, STORM), (1, GOLD)) if side > 0 else ((0, BREAST), (1, BREAST2)), 'tail', .06, nu=5, sides=(1,))
    sh.append(tail)

    # --- The head: a flat fierce crown, a brow like a visor over a deep eye, a great hooked beak.
    H, K = V(0, 1.71, .85), 1.24
    at = lambda *o: H + V(*o) * K  # noqa: E731
    big = lambda *o: V(*o) * K  # noqa: E731
    h = Shell('head', .0085, 2600, soft=.02, edge=.008)
    h.add(ell(at(0, -.004, -.010), big(.102, .086, .150)), GOLD, 'head', 0)
    h.add(cone(at(0, .028, .02), at(0, .002, .160), .070 * K, .042 * K), GOLD, 'head', .04)
    h.add(cone(at(.026, .028, .165), at(.098, .043, .020), .012 * K, .019 * K), RUST, 'head', .012, sym=True)
    h.cut(ell(at(.090, .010, .078), big(.026, .021, .030)), .008, NIGHT, sym=True)
    h.add(ell(at(.074, -.040, .060), big(.030, .026, .055)), GOLD, 'head', .02, sym=True)
    h.paint(cone(at(.090, .006, .095), at(.118, -.040, -.10), .012 * K, .034 * K), NIGHT, .012, sym=True)
    h.paint(ell(at(0, -.095, .02), big(.10, .05, .16)), BREAST, .03)
    sh.append(h)
    k = Shell('beak', .0065, 1300, soft=.01, edge=.006)
    k.add(cone(at(0, -.008, .130), at(0, -.012, .182), .045 * K, .035 * K), CERE, 'head', 0)
    k.add(curve([at(0, -.012, .168), at(0, -.008, .235), at(0, -.026, .292), at(0, -.084, .300)], np.array((.035, .030, .021, .002)) * K, 10, flat=((1, 0, 0), .78)), BEAK, 'head', .004)
    k.cut(ell(at(.026, .004, .176), big(.010, .006, .011)), .004, NIGHT, sym=True)
    k.add(curve([at(0, -.046, .090), at(0, -.054, .165), at(0, -.060, .235)], np.array((.036, .026, .008)) * K, 6, flat=((0, 1, 0), .45)), BEAK, 'jaw', 0)
    k.paint(cone(at(0, -.040, .11), at(0, -.044, .200), .010 * K, .008 * K, flat=((0, 1, 0), .5)), CERE, .008)
    sh.append(k)
    mane = Plumage('mane', tris=1700, ao=.5)
    for i in range(5):                                       # small and close on the crown and the cheeks, long over the nape
        for j in range(9):
            a = np.radians(-108 + 27 * j + 13 * (i % 2))
            if i == 0 and abs(a) > 1.0 or i < 3 and 1.0 < abs(a) < 1.75:
                continue                                     # not over its eyes
            n = V(np.sin(a), np.cos(a), .25 - .15 * i)
            ray = at(0, 0, .092 - .042 * i) + V(np.sin(a), np.cos(a), 0) * np.linspace(.22, 0, 111)[:, None]
            q = ray[int(np.argmax(h.field(ray) < 0))] - n * .002
            pale = abs(a) > 1.75
            mane.feather(q, V(np.sin(a) * .12, -.10 + .12 * np.cos(a), -1), n, (.085, .11, .14, .18, .20)[i], .030 + .006 * i, ((0, BREAST2), (.5, BREAST), (1, BREAST2)) if pale else ((0, RUST), (.4, GOLD), (1, LIGHT)), 'head', .06, nu=5, sides=(1,))
    sh.append(mane)

    # --- Legs of scale, and the talons.
    g = Shell('legs', .0085, 2000, soft=.01, edge=.006)
    claws = Shell('claws', .006, 1100)
    g.add(cone((.18, .80, .05), (.18, .48, -.06), .042, .034), LEG, 'shin_L', 0, sym=True)
    g.add(ball((.18, .47, -.06), .042), LEG, 'foot_L', .02, sym=True)
    for a, l in ((0, .17), (32, .15), (-32, .15), (180, .12)):
        d = rot(0, a, 0) @ V(0, 0, 1)
        q = V(.18, .455, -.06)
        toe = [q, q + d * l * .5 + V(0, .012, 0), q + d * l + V(0, -.045, 0)]
        g.add(curve(toe, (.032, .029, .023), 6), LEG, 'foot_L', .012, sym=True)
        e = toe[-1]
        claws.add(curve([e, e + d * .045 + V(0, -.012, 0), e + d * .060 + V(0, -.085, 0)], (.022, .017, .002), 6), CLAW, 'foot_L', 0, sym=True)
    sh += [g, claws]

    # --- The light in it: the eyes, the crest.
    eyes = Shell('eyes', .005, 220, 'glow', ao=0)
    eyes.add(ell(at(.082, .006, .086), big(.013, .0145, .019)), EYE, 'head', 0, sym=True)
    eyes.paint(ball(at(.098, .006, .092), .0092 * K), NIGHT, .002, sym=True)
    sh.append(eyes)
    for x, z, L, lean in ((0, .02, .34, 0), (.045, .00, .27, .35), (-.045, .00, .27, -.35), (.075, -.03, .20, .7), (-.075, -.03, .20, -.7)):
        q, up = at(x, .072, z), V(lean, .75, -1) / np.linalg.norm([lean, .75, 1])
        across = np.cross(up, V(1, 0, 0) if abs(lean) < .5 else V(0, 0, 1))
        across /= np.linalg.norm(across)
        pts = [q + up * L * u + across * L * o for u, o in ((-.08, 0), (.30, .10), (.26, -.05), (.62, .07), (.58, -.04), (1.0, .02))]
        light.sweep(pts, (.022, .021, .017, .015, .010, .002), (BOLT2, BOLT), 'head', seg=5, n=len(pts) - 1, smooth_=False)
    sh.append(light)
    return Character('form-hawk', r, sh, moves(r), scale=1.0, lift=0, size=1.0)


def moves(r):
    def wings(p, arm, hand, sweep=0.0, close=0.0, twist=0.0):
        """Arm and hand raised by so many degrees, swept back, the hand shut toward the body, the leading edge turned down."""
        p.sym('wing', twist, sweep, arm).sym('wfore', 0, -close * .55, (hand - arm) * .45).sym('whand', 0, close * .9, (hand - arm) * .55)
        return p.sym('wtip', 0, close * .12, (hand - arm) * .30)

    def beat(t, up, down, beats=1):
        q = (t * beats) % 1.0
        arm = keys(q, (0, up), (.45, -down, ease), (1, up, ease))
        hand = keys((q - .11) % 1.0, (0, up * 1.15), (.45, -down * 1.3, ease), (1, up * 1.15, ease))
        return arm, hand, 34 * np.sin(np.pi * np.clip((q - .45) / .55, 0, 1)) ** 1.5

    def body(pitch, legs, neck=0.0, head=0.0, fan=0.0, tail=0.0):
        """The body nosed up by `pitch`, the head held level against it. legs: 0 hanging, 1 drawn up behind."""
        p = Pose(r)
        p.rot('hips', -pitch).rot('neck', pitch * .60 + neck).rot('neck1', pitch * .35 + neck * .5).rot('head', pitch * .05 + head)
        p.rot('tail', tail).sym('fan', 0, fan, 0)
        p.sym('thigh', pitch * .8 * (1 - legs) + 62 * legs).sym('shin', 30 * legs).sym('foot', 38 * legs + 14 * (1 - legs))
        return p

    def idle(t):
        arm, hand, close = beat(t, 48, 26)
        p = body(38, .12, 3 * wave(t, 1, .1), 0, 9, 22 + 6 * wave(t, 1, .3))
        p.move('hips', 0, -.085 * np.cos(2 * np.pi * (t - .47)), .02 * wave(t, 1))
        return wings(p, arm, hand, 14, close, -16)

    def flap(t):
        arm, hand, close = beat(t, 42, 32)
        p = body(4, 1, 4 * wave(t, 1, .1), 0, 2, 3 + 4 * wave(t, 1, .3))
        p.move('hips', 0, -.10 * np.cos(2 * np.pi * (t - .47)), 0)
        return wings(p, arm, hand, 2, close, -5)

    def glide(t):
        k = wave(t, 1)
        p = body(2, 1, 2 * k, 0, 5 + 3 * k, 2 + 2 * wave(t, 1, .2))
        p.rot('hips', 0, 0, 4 * k).move('hips', 0, .03 * wave(t, 1, .25), 0)
        return wings(p, 9 + 2 * wave(t, 1, .2), 15 + 4 * wave(t, 1, .1), 2, 4)

    def dive(t):
        f = wave(t, 5)
        return wings(body(-52, .55, -6, 4, -8, -4 + f), 26 + 1.5 * f, 20 + 3 * f, -46, 66)

    def strike(t):
        """The talons swing up and forward past the beak, and shut."""
        k = keys(t, (0, 0), (.28, .5, ease_out), (.46, 1, ease_in), (.66, .9), (1, 0))
        p = body(38 + 22 * k, .12, -8 * k, 14 * k, 9 + 10 * k, 22 + 18 * k)
        p.sym('thigh', -78 * k).sym('shin', -34 * k).sym('foot', -46 * k + 40 * np.clip((t - .42) / .1, 0, 1) * k)
        p.rot('jaw', 24 * k)
        p.move('hips', 0, .06 * k, .16 * k)
        return wings(p, 48 + 10 * k, 52 + 22 * k, 14 - 16 * k, 8, -16)

    def roar(t):
        k = keys(t, (0, 0), (.25, 1, ease_out), (.8, 1), (1, 0))
        shake = np.sin(2 * np.pi * 8 * t) * k
        p = body(38 + 16 * k, .12, -14 * k, -10 * k + 3 * shake, 9 + 16 * k, 22 + 12 * k)
        p.rot('jaw', 34 * k)
        return wings(p, 48 - 14 * k + 3 * shake, 48 + 4 * k + 5 * shake, 14, 0, -16)

    def hit(t):
        e = keys(t, (0, 0), (.17, 1, ease_out), (.42, .55), (1, 0))
        p = body(38 + 14 * e, .12, -12 * e, -8 * e, 9, 22)
        p.rot('hips', 0, 14 * e, 12 * e).rot('jaw', 18 * e)
        return wings(p, 48 + 10 * e, 48 - 30 * e, 14, 30 * e, -16)
    return [bake(r, 'idle', .72, idle, True), bake(r, 'run', .50, flap, True), bake(r, 'glide', 2.0, glide, True), bake(r, 'dive', 1.0, dive, True),
            bake(r, 'strike', .45, strike), bake(r, 'roar', 1.0, roar), bake(r, 'hit', .35, hit)]
DEPTH = 0.35
