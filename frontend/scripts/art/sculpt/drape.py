"""Clothes that hang as cloth does. A garment starts as the body's own skin, grown to a loose fit and cut to a pattern, and
Blender's cloth falls on the body until it lies still, so its folds are the ones that cut and that body make.

    shirt = drape(man, lambda p: ..., ease=.03, tight=lambda p: ...)      # a Fall: points, normals, quads
    s.add(sheet(shirt, .004), SHIRT, 'skin')                               # as clay, 4 mm thick

What has been worked out is kept in CRAFTY_DRAPES (~/.cache/crafty-drapes), under a name made from everything it depends on."""
import copy
import hashlib
import os

import numpy as np
from scipy.spatial import cKDTree

import mesh
from human import THREADS, Cloud, Worn, catmull, normals
from sdf import Prim, Shell

KEEP = os.environ.get('CRAFTY_DRAPES', os.path.expanduser('~/.cache/crafty-drapes'))


class Fall:
    def __init__(self, v, q, h=0.0035, fine=1, even=0, on=None, arm=None):
        """arm: which of its points are a sleeve's (pattern's `slit`). even: how many times its edges are straightened once it has fallen (0: torn). on: the body it was cut on."""
        self.on, self.arm = on, arm
        def fuller(v, q):
            x = np.zeros((len(v), 0)) if arm is None else arm[:, None].astype(float)
            for _ in range(fine):
                v, q, x = catmull(v, q, x)
            return v, q, x
        self.fell, _q, x = fuller(v, q)  # as it came down: what lies over it is kept under this
        v = straight(v, q, even)
        self.v0, self.q0 = v, q
        v, q, _x = fuller(v, q)
        self.sleeve = None if arm is None else x[:, 0]
        self.v, self.q, self.n = v, q, normals(v, q)
        self.cloud = Cloud(self.v, self.n, h)
        self.edge = cKDTree(self.v[np.unique(rim(q))])
        self.hem = self.edge.query(self.v)[0]  # how far each point is from the nearest edge of the cloth

    def only(self, keep):
        """The same garment where keep(p) holds, for what lies over it: a waistcoat is caught by a shirt's body and not by its sleeves."""
        f = copy.copy(self)
        f.q0 = self.q0[keep(self.v0)[self.q0].all(1)]
        return f


def smooth_mesh(v, q, rounds, hold=None):
    e = np.vstack([np.stack([q[:, i], q[:, (i + 1) % 4]], 1) for i in range(4)])
    c = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for _ in range(rounds):
        s = np.zeros_like(v)
        np.add.at(s, e[:, 0], v[e[:, 1]]), np.add.at(s, e[:, 1], v[e[:, 0]])
        new = s / np.maximum(c, 1)
        v = np.where(c > 0, v * 0.4 + new * 0.6, v) if hold is None else np.where(hold[:, None], v, v * 0.4 + new * 0.6)
    return v


def straight(v, q, times):
    """The edges of a cloth drawn even."""
    e = rim(q)
    c = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for _ in range(times):
        a = np.zeros_like(v)
        np.add.at(a, e[:, 0], v[e[:, 1]]), np.add.at(a, e[:, 1], v[e[:, 0]])
        v = np.where(c > 0, v * 0.4 + 0.6 * a / np.maximum(c, 1), v)
    return v


def slits(man, v, wide):
    """(field, whose): what is cut out between a hanging arm and the body, `wide` metres, from the armpit down, and which points are the arm's.
    A loose garment grown from a body whose arms hang is one bag from the elbow to the ribs, and tears as she lifts them."""
    dn, pit = man.down(v), man.at['arm_L'][1] - 0.080
    arm, body = cKDTree(v[dn > 0.12]), cKDTree(v[dn < 0])

    def two(p):
        return arm.query(p, workers=THREADS[0])[0], body.query(p, workers=THREADS[0])[0]

    def field(p):
        a, b = two(p)
        return np.where(p[:, 1] < pit, wide * np.clip((pit - p[:, 1]) / 0.03, 0, 1) - np.abs(a - b), -1.0)
    return field, lambda p: np.less(*two(p))


def pattern(man, keep, ease, smooth=12, grid=0.011, neat=6, base=None, form=None, slit=0.0):
    """The part of the skin where keep(p) holds, its anatomy ironed out, grown by `ease` (metres, or fn(p)), in even squares of
    `grid`. form: more than the body it is cut round (a cone for a skirt). neat: how many times its edges are straightened (0: torn). slit: see slits()."""
    v, q = base or (man.v1, man.q1)
    v = smooth_mesh(v, q, smooth)
    under = Cloud(v, normals(v, q), 0.009)
    g = ease if callable(ease) else (lambda p: ease)
    s = Shell('pattern', grid)
    mid, half = (v.min(0) + v.max(0)) / 2, np.ptp(v, axis=0) / 2 + 0.085  # an arm that ends open (Human.short) goes on for ever: it stops here
    apart = slits(man, v, slit)[0] if slit else (lambda p: np.full(len(p), -1.0))
    s.add(Prim(lambda p: np.maximum(np.maximum(under(p) - g(p), apart(p)), (np.abs(p - mid) - half).max(1)), mid, np.linalg.norm(half) + 0.1), '#888888', 'skin', 0)
    if form:
        s.add(form, '#888888', 'skin', 0.02)
    lo, hi = v.min(0) - 0.12, v.max(0) + 0.12
    s.within(np.minimum(lo, form.centre - form.radius) if form else lo, np.maximum(hi, form.centre + form.radius) if form else hi)
    V, Q = mesh._net(s)
    V = smooth_mesh(V, Q, 3)
    Q = Q[keep(V[Q].mean(1))]
    Q = Q[_whole(Q)]
    used, at = np.unique(Q, return_inverse=True)
    V, Q = V[used], at.reshape(Q.shape)
    if (np.cross(V[Q[:, 2]] - V[Q[:, 0]], V[Q[:, 3]] - V[Q[:, 1]]) * under.near(V[Q].mean(1))[1]).sum() < 0:
        Q = Q[:, ::-1]
    return straight(V, Q, neat), Q


def _whole(Q):
    """The largest piece: a cut leaves crumbs."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = Q.max() + 1
    _, lab = connected_components(coo_matrix((np.ones(len(Q) * 3), (np.tile(Q[:, 0], 3), Q[:, 1:].T.ravel())), (n, n)), directed=False)
    return lab[Q[:, 0]] == np.bincount(lab[Q[:, 0]]).argmax()


def ring(rows, columns, at, closed=True):
    """A cut of cloth by its own grid: at(u, v) -> points, u round (0 to 1), v down (0 to 1)."""
    n = columns if closed else columns + 1
    u, v = np.meshgrid(np.arange(n) / columns, np.arange(rows + 1) / rows)
    P = at(u.ravel(), v.ravel())
    i, j = np.meshgrid(np.arange(rows), np.arange(columns), indexing='ij')
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % n
    return P, np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], 1)[:, ::-1]


def rim(faces):
    """The edges only one face has, in that face's own order."""
    k = faces.shape[1]
    e = np.stack([faces, np.roll(faces, -1, 1)], 2).reshape(-1, 2)
    _, at, c = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    return e[c[at.ravel()] == 1] if k else e


def drape(man, keep, ease=0.03, tight=None, pin=None, frames=60, stiff=1.0, grow=0.0, wear=(), cut=None, gravity=1.0, smooth=12, fine=1, grid=0.011, neat=6, form=None, slit=0.0, key=''):
    """keep(p): the pattern, over the body. tight(p): how much each place is drawn in (0.2: a fifth shorter; below 0: that much
    extra cloth). pin(p): 0 to 1, how firmly it stays where it was cut. wear: Falls already on the body, to lie over."""
    if cut is None:
        cut = pattern(man, keep, ease, smooth, grid, neat, form=form, slit=slit)
    v, q = cut
    arm = slits(man, smooth_mesh(man.v1, man.q1, smooth), slit)[1](v) if slit else None
    shrink = tight(v) if tight else np.zeros(len(v))
    hold = pin(v) if pin else np.zeros(len(v))
    # Of the body, all but the head: a new face doesn't drop everybody's clothes again.
    h = hashlib.sha1(f'{frames} {stiff} {grow} {gravity} {key} 4'.encode())
    for a in (v.round(5), q, shrink.round(4), hold.round(4), man.v1[man.v1[:, 1] < man.at['neck'][1] + 0.02].round(5), *[w.fell.round(4) for w in wear]):
        h.update(np.ascontiguousarray(a).tobytes())
    path = f'{KEEP}/{h.hexdigest()[:20]}.npz'
    if os.path.exists(path):
        return Fall(np.load(path)['v'], q, fine=fine, even=neat, on=man, arm=arm)
    out = _fall(man, v, q, shrink - grow, hold, frames, stiff, wear, gravity)
    os.makedirs(KEEP, exist_ok=True)
    np.savez_compressed(path + '.tmp.npz', v=out)
    os.replace(path + '.tmp.npz', path)
    return Fall(out, q, fine=fine, even=neat, on=man, arm=arm)


def _mesh(bpy, name, v, q):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], q.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _fall(man, v, q, shrink, hold, frames, stiff, wear, gravity):
    import bpy
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames + 1
    sc.gravity = (0, 0, -9.81 * gravity)
    made = []
    for i, (bv, bq) in enumerate([(man.v0, man.q0), *[(w.v0, w.q0) for w in wear]]):
        body = _mesh(bpy, f'under{i}', bv, bq)
        body.modifiers.new('c', 'COLLISION')
        body.collision.thickness_outer, body.collision.thickness_inner, body.collision.cloth_friction = 0.004, 0.03, 12
        made.append(body)
    ob = _mesh(bpy, 'cloth', v, q)
    made.append(ob)
    m = ob.modifiers.new('cloth', 'CLOTH')
    c, k = m.settings, m.collision_settings
    c.quality, c.mass, c.time_scale = 8, 0.22, 1.0
    c.tension_stiffness = c.compression_stiffness = 18 * stiff
    c.shear_stiffness, c.bending_stiffness = 6 * stiff, 0.35 * stiff
    c.air_damping, c.tension_damping, c.compression_damping, c.bending_damping = 2.5, 8, 8, 0.6
    k.collision_quality, k.distance_min, k.use_self_collision, k.self_distance_min = 3, 0.004, True, 0.004
    lo, hi = float(shrink.min()), float(shrink.max())
    if hi - lo > 1e-4 or abs(lo) > 1e-4:
        g = ob.vertex_groups.new(name='shrink')
        for i, s in enumerate(shrink):
            g.add([i], float((s - lo) / max(hi - lo, 1e-6)), 'REPLACE')
        c.shrink_min, c.shrink_max, c.vertex_group_shrink = lo, max(hi, lo), 'shrink'
    if hold.max() > 0:
        g = ob.vertex_groups.new(name='pin')
        for i in np.nonzero(hold > 0)[0]:
            g.add([int(i)], float(hold[i]), 'REPLACE')
        c.vertex_group_mass, c.pin_stiffness = 'pin', 1.0
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames + 1
    for f in range(1, frames + 2):
        sc.frame_set(f)
    got = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = np.empty(len(v) * 3)
    got.vertices.foreach_get('co', out)
    out = out.reshape(-1, 3)
    for o in made:
        d = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(d)
    return np.stack([out[:, 0], out[:, 2], -out[:, 1]], 1)


class Cloth(Worn):
    """A Fall as a shell of the character. both: half the width over which a skirt goes from one leg's to the other's. Its outside is all there; its inside only as deep as an opening shows it.

    hide(p): where another garment covers it, and it is left out. relief(p, hem) -> metres: what is sewn on it or worked into it (a hem's roll, a seam, stitches), hem the way to its edge."""

    def __init__(self, man, name, fall, colour, thick=0.005, relief=None, deep=0.04, bone='skin', follow=6, tris=1500, hide=None, both=0.0, **k):
        super().__init__(man, name, 0.006, tris, follow=follow, **k)
        self.fall, self.thick, self.relief, self.deep, self.hide = fall, thick, relief, deep, hide
        self.both = both
        self.under = fall.on or man  # an apron cut on a body with no arms (Human.short) stays where it is when she waves
        lo, hi = fall.v.min(0), fall.v.max(0)
        self.add(Prim(self._sheet, (lo + hi) / 2, np.linalg.norm(hi - lo) / 2 + 0.03), colour, bone, 0)

    def attributes(self, p, bones):
        colour, W = super().attributes(p, bones)
        if self.fall.sleeve is not None:  # a sleeve goes with its arm, though it hangs against the ribs
            m, y = self.man, p[:, 1]
            low = np.clip((m.at['arm_L'][1] - 0.070 - y) / 0.04, 0, 1)[:, None] * (y > m.at['hips'][1] - 0.02)[:, None]
            on = self.fall.sleeve[cKDTree(self.fall.v).query(p, workers=THREADS[0])[1]][:, None]
            part = on * m.arms().weights(p, list(bones), self.follow) + (1 - on) * m.short(0.0).weights(p, list(bones), self.follow)
            W = W + low * (part / part.sum(1, keepdims=True) - W)
        if self.both:  # what hangs before both legs is shared out across them: with each side its own leg's, one step tore the weave between
            s = np.clip(0.5 + p[:, 0] / (2 * self.both), 0, 1)
            for n in ('thigh', 'shin', 'foot', 'toe'):
                l, r = bones.index(n + '_L'), bones.index(n + '_R')
                t = W[:, l] + W[:, r]
                W[:, l], W[:, r] = t * s, t * (1 - s)
        return colour, W

    def _sheet(self, p):
        if not self.relief:
            return np.abs(self.fall.cloud(p)) - self.thick / 2
        d, _n, hem = self.fall.cloud.near(p, self.fall.hem)
        far = np.abs(self.fall.cloud(p))
        return np.where(np.abs(d) < 0.02, np.abs(d) - self.thick / 2 - np.where(d > 0, self.relief(p, hem), 0), far)

    def normal(self, p, h=None):
        d, n, hem = self.fall.cloud.near(p, self.fall.hem)
        out = n * np.where(d < 0, -1, 1)[:, None]
        if self.relief:
            h = max(h or 0, 4e-4)
            a = np.stack([self.relief(p + h * e, self.fall.cloud.near(p + h * e, self.fall.hem)[2]) - self.relief(p - h * e, self.fall.cloud.near(p - h * e, self.fall.hem)[2]) for e in np.eye(3)], 1) / (2 * h)
            a -= (a * n).sum(1, keepdims=True) * n
            out = np.where((d > 0)[:, None], out - a, out)
            out /= np.linalg.norm(out, axis=1, keepdims=True)
        return out, np.ones(len(p))

    def lay(self, p):  # a weave has no grain to follow
        return np.tile([0.0, -1.0, -0.15], (len(p), 1))

    def cloth(self):
        f = self.fall
        q = f.q if self.hide is None else f.q[~self.hide(f.v[f.q].mean(1))]
        v, t = mesh._decimate(f.v, q, int(self.tris * 0.72), (f.hem < 0.012) & (f.v[:, 1] > self.man.at['neck'][1] - 0.18))  # a collar is beside the face
        lone = np.setdiff1d(np.arange(len(v)), t)
        if len(lone):
            keep = np.unique(t)
            v, t = v[keep], np.searchsorted(keep, t)
        d, n = f.cloud.near(v)
        edge = rim(t)
        on = np.unique(edge)
        v = v - n * d[:, None]
        half = self.thick / 2
        hem = f.edge.query(v)[0]
        inner = t[(hem[t].min(1) < self.deep)]
        k = len(v)
        # The edge itself: its own strip, whose normals look out of the cloth.
        out = np.zeros_like(v)
        a, b = edge.T
        side = np.cross(v[b] - v[a], n[a] + n[b])
        np.add.at(out, a, side), np.add.at(out, b, side)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
        at = np.full(k, -1)
        at[on] = np.arange(len(on))
        strip = np.vstack([v[on] + n[on] * half, v[on] - n[on] * half])
        m, a, b = len(on), at[a] + 2 * k, at[b] + 2 * k
        T = np.vstack([t, inner[:, ::-1] + k, np.stack([a, b + m, b], 1), np.stack([a, a + m, b + m], 1)])
        V, N = np.vstack([v + n * half, v - n * half, strip]), np.vstack([n, -n, out[on], out[on]])
        used, T = np.unique(T, return_inverse=True)
        return V[used], N[used], T.reshape(-1, 3)


def covered(*over, margin=0.03, above=-9.0):
    """For a garment's `hide`: where one of the Falls in `over` lies on it, `margin` metres in from that one's edges, over height `above`."""
    def f(p):
        out = np.zeros(len(p), bool)
        for w in over:
            d, _n, hem = w.cloud.near(p, w.hem)
            far = w.cloud.tree.query(p, workers=THREADS[0])[0]
            out |= (d < 0.006) & (hem > margin) & (far < 0.07)
        return out & (p[:, 1] > above)
    return f
