"""Sculpts the Isleback (src/world/isleback.ts): a beast as long as the village is wide, half whale and half ray, that carries a piece of
the broken land on its back, with a wood, a pond and somebody's house on it.

  python3 scripts/art/bake-isleback.py          half a minute; needs numpy, numba and a Pillow that writes AVIF

It is one solid, `sd`, made of a body, two wings, flukes and the land laid over them. `public/isleback/body.bin` is its skin as triangles, with
the trees, the ruin and the house, packed by gzip; `skin.avif` its colour and `lie.avif` which way each point of it faces, each looked at from three sides: from
over it, from under it (one half, the other is its mirror) and from the side. It swims along -z; metres.
"""
import gzip
import sys
from pathlib import Path

import numba as nb
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'public' / 'isleback'
HEAD, LONG, SPAN = -62., 140., 78.
N = 1024; PX = 160. / N        # the picture's points along the beast, and metres to one
LOW, TALL = -16., 40.          # what the side's picture shows, in height

S = np.array([0, .03, .08, .15, .25, .36, .48, .60, .72, .82, .90, 1.])
def curve(v):
    """Through the given points, smooth, as a table of 1024."""
    x = np.linspace(0, 1, 1024); v = np.array(v, float); m = np.gradient(v, S); i = np.clip(np.searchsorted(S, x) - 1, 0, len(S) - 2)
    h = S[i + 1] - S[i]; t = (x - S[i]) / h
    return (2*t**3 - 3*t**2 + 1)*v[i] + (t**3 - 2*t**2 + t)*h*m[i] + (-2*t**3 + 3*t**2)*v[i+1] + (t**3 - t**2)*h*m[i+1]
WIDE = curve([.6, 8.5, 13, 16, 17.8, 17.6, 14.6, 10, 6, 3.6, 2.6, 1.2])
OVER = curve([.5, 4.6, 7.6, 9.4, 10.4, 10, 8.5, 6.3, 4.2, 2.8, 2, .8])
UNDER = curve([.5, 4.6, 7.8, 10, 11.6, 11, 8.6, 5.8, 3.8, 2.6, 2, .8])
MIDDLE = curve([-1.2, -.8, -.4, 0, 0, 0, .4, 1, 1.7, 2.2, 2.5, 2.6])

@nb.njit(cache=True)
def h2(i, j, s):
    h = (i*374761393 + j*668265263 + s*982451653) & 0xffffffff; h = ((h ^ (h >> 13))*1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff)/65535.
@nb.njit(cache=True)
def vn(x, y, s):
    i = int(np.floor(x)); j = int(np.floor(y)); u = x - i; v = y - j; u = u*u*(3 - 2*u); v = v*v*(3 - 2*v)
    return (h2(i, j, s)*(1 - u) + h2(i + 1, j, s)*u)*(1 - v) + (h2(i, j + 1, s)*(1 - u) + h2(i + 1, j + 1, s)*u)*v
@nb.njit(cache=True)
def fbm(x, y, s, n=4):
    a = .5; t = 0.; q = 0.
    for k in range(n):
        t += a*vn(x, y, s + k); q += a; a *= .5; x, y = 1.6*x - 1.2*y + 3.1, 1.2*x + 1.6*y + 7.7
    return t/q
@nb.njit(cache=True)
def step(a, b, x):
    t = min(1., max(0., (x - a)/(b - a))); return t*t*(3 - 2*t)
@nb.njit(cache=True)
def soft(a, b, k):
    """The nearer of two, melted together over `k` metres."""
    h = max(k - abs(a - b), 0.)/k; return min(a, b) - h*h*k*.25
@nb.njit(cache=True)
def at(t, s):
    f = min(1., max(0., s))*1023; i = min(1022, int(f)); f -= i; return t[i]*(1 - f) + t[i + 1]*f

@nb.njit(cache=True)
def body(x, y, z, WIDE, OVER, UNDER, MIDDLE):
    s = (z - HEAD)/LONG; w = at(WIDE, s); m = at(MIDDLE, s); h = at(OVER, s) if y > m else at(UNDER, s)
    e = 2.35; q = (abs(x/w)**e + abs((y - m)/h)**e)**(1/e); d = (q - 1)*min(w, h)
    return max(d, HEAD - z, z - (HEAD + LONG))
@nb.njit(cache=True)
def slab(z, y, lead, trail, thick, mid):
    chord = max(trail - lead, .05); c = (z - lead)/chord
    out = max(lead - z, z - trail)
    p = max(0., min(1., c)); t = thick*(2.6*np.sqrt(p) *(1 - p)**1.1 + .06)
    return max(abs(y - mid) - t, out*.7) if out < 0 else np.sqrt(out*out + max(0., abs(y - mid) - .1*thick)**2)
@nb.njit(cache=True)
def wings(x, y, z):
    r = (x - 6)/(SPAN - 6)
    if r < 0: r = 0.
    lead = -36 + 57*r**1.75; trail = 21 - 11*np.sin(np.pi*min(r, 1.)**.8)*(1 - .35*r) + 1.5*abs(np.sin(r*np.pi*6.5))*(1 - r) + 2*r
    d = slab(z, y, lead, trail, 4.6*max(0., 1 - r)**1.15 + .55, -1.2 + 3.4*r*r)
    return max(d, (x - SPAN))
@nb.njit(cache=True)
def flukes(x, y, z):
    q = x/25.; lead = 58 + 17.5*q**1.5; trail = 76 - 6*np.exp(-(q/.13)**2) - 3.4*np.sin(np.pi*min(q, 1.))
    return max(slab(z, y, lead, trail, 1.7*max(0., 1 - q)**.8 + .35, 2.4 + .8*q*q), x - 25.)

@nb.njit(cache=True)
def ground(x, z):
    """The land on its back: how far inside its edge a place is (metres, nearly), and how high it stands over the skin."""
    n = fbm(x*.055 + 11, z*.055, 5) - .5; m = fbm(x*.17, z*.17 + 4, 9) - .5
    a = (z + 7)/41.; reach = 15.5 + 11*np.exp(-((z + 1)/15.)**2)
    e = (1 - np.sqrt(a*a + (x/reach)**2))*17 + n*15 + m*4
    peak = 11.5*np.exp(-((x - 5)**2 + (z + 24)**2)/70.) + 6*np.exp(-((x + 8)**2 + (z - 12)**2)/60.) + 5.5*np.exp(-((x + 9)**2 + (z + 32)**2)/34.)
    rough = abs(fbm(x*.13 + 3, z*.13, 21) - .5)*2
    pond = np.exp(-(((x + 5.5)/6.4)**2 + ((z + 9)/8.5)**2)**2)
    up = 2.2 + 3.2*fbm(x*.07, z*.07 + 40, 13) + peak*(1.15 - rough*.55) - 2.6*pond
    return e, max(up, .4)*step(-.5, 4., e), pond

@nb.njit(cache=True)
def across(X, z):
    """Which fold of its throat this is, counted from the middle: they run together at the chin."""
    return (X + 1.7*(fbm(X*.12, z*.06, 221, 3) - .5)*step(0, 3, X))/(2.5*(.3 + .7*step(-.02, .22, (z - HEAD)/LONG)))
@nb.njit(cache=True)
def pleat(X, z):
    """How deep the skin of its throat is folded here, 0 to 1: lines that run together at the chin, wander, wear thin and end each in its own place."""
    s = (z - HEAD)/LONG; u = across(X, z); i = int(np.floor(u + .5))
    ends = .27 + .26*h2(i, 5, 223); begins = .03 + .05*h2(i, 6, 223); worn = step(.22, .5, vn(X*.17 + 7*i, z*.13, 225))
    return step(.2, .95, .5 + .5*np.cos(2*np.pi*u))*step(begins, begins + .05, s)*step(ends, ends - .14, s)*step(15.5, 10.5, X)*(.2 + .8*worn)
@nb.njit(parallel=True, cache=True)
def pleats(X, Z):
    out = np.empty(X.shape); which = np.empty(X.shape)
    for i in nb.prange(X.shape[0]):
        for j in range(X.shape[1]): out[i, j] = pleat(X[i, j], Z[i, j]); which[i, j] = across(X[i, j], Z[i, j])
    return out, which

@nb.njit(cache=True)
def sd(x, y, z, WIDE, OVER, UNDER, MIDDLE, fine):
    """How far a point is from the beast, and what is there: 0 skin, 1 land, 2 its eye."""
    X = abs(x); s = (z - HEAD)/LONG
    d = soft(body(X, y, z, WIDE, OVER, UNDER, MIDDLE), wings(X, y, z), 9.)
    d = soft(d, flukes(X, y, z), 5.)
    # the mouth: a long line that rises to the back, and the lip under it; pleats down its throat
    side = step(.4, .8, X/max(at(WIDE, s), .1)) if s > .02 else 1.
    line = -3.1 + 5.*step(.02, .17, s)**2 + .5*np.sin(s*40); g = (y - line)
    if s < .175: d += (.95*np.exp(-(g/.42)**2) - .5*np.exp(-((g + 1.3)/.9)**2))*side*step(.175, .15, s)
    if y < 1. and .03 < s < .55 and X < 16: d += .4*pleat(X, z)*step(1., -3.5, y)
    # brow and back carry knobs, as an old whale does
    if fine and s < .3 and y > 0: 
        k = vn(x*.62 + 31, z*.62, 71); d -= .8*step(.76, .95, k)*step(.3, .1, s)
    # the eye, behind the mouth's corner
    ex, ey, ez = X - 14.6, y - 2.6, z + 38.5; lid = np.sqrt(ex*ex + ey*ey*1.7 + ez*ez) - 2.55; d = soft(d, lid, 1.4)
    ball = np.sqrt((X - 16.3)**2 + (y - 2.5)**2 + (z + 38.9)**2) - 1.35
    what = 0
    if ball < d: d = ball; what = 2
    # the land
    e, up, pond = ground(x, z); m = at(MIDDLE, s); w = at(WIDE, s); h = at(OVER, s)
    skin = m + h*max(0., 1 - min(1., X/w)**2.35)**(1/2.35); skin = max(skin, -1. + 2.*step(26, 10, X)*step(-36, -10, z)*step(26, 8, z))
    crag = (fbm((x + z)*.21, y*.33 + 2, 51) - .5)*3.2 + (fbm((x - z)*.5, y*.8, 57) - .5)*1.1 if fine else (fbm((x + z)*.21, y*.33 + 2, 51) - .5)*2.4
    rim = -(e + crag)*.62; land = max(y - (skin + up), rim)
    # its foot grows into the skin
    land = max(land, (skin - 3.5) - y)
    if land < d + .15: what = 1
    return soft(d, land, 1.3 if what == 0 else .5), what

@nb.njit(parallel=True, cache=True)
def solid(nx, ny, nz, c, x0, y0, z0, WIDE, OVER, UNDER, MIDDLE):
    V = np.empty((nx, ny, nz), np.float32)
    for i in nb.prange(nx):
        for j in range(ny):
            for k in range(nz): V[i, j, k] = sd(x0 + i*c, y0 + j*c, z0 + k*c, WIDE, OVER, UNDER, MIDDLE, False)[0]
    return V

def net(V, c, o):
    """Its skin as quads, a point in each cell that it runs through (surface nets)."""
    nx, ny, nz = V.shape; ins = V < 0
    corners = [(a, b, d) for a in (0, 1) for b in (0, 1) for d in (0, 1)]; edges = [(p, q) for i, p in enumerate(corners) for q in corners[i+1:] if sum(abs(np.subtract(p, q))) == 1]
    num = np.zeros((nx-1, ny-1, nz-1, 3)); n = np.zeros((nx-1, ny-1, nz-1))
    cut = lambda A, p: A[p[0]:nx-1+p[0], p[1]:ny-1+p[1], p[2]:nz-1+p[2]]
    for p, q in edges:
        a, b = cut(V, p), cut(V, q); hit = (a < 0) != (b < 0); t = np.where(hit, a/np.where(hit, a - b, 1), 0)
        for ax in range(3): num[..., ax] += np.where(hit, p[ax] + t*(q[ax] - p[ax]), 0)
        n += hit
    on = n > 0; ids = np.full(on.shape, -1); ids[on] = np.arange(on.sum()); cells = np.argwhere(on); P = (cells + num[on]/n[on][:, None])*c + o
    quads = []
    for ax in range(3):
        u, v = [(1, 2), (2, 0), (0, 1)][ax]; a = ins; b = np.roll(ins, -1, ax); cr = a != b; idx = np.argwhere(cr)
        idx = idx[(idx[:, ax] < V.shape[ax]-1) & (idx[:, u] > 0) & (idx[:, v] > 0) & (idx[:, u] < V.shape[u]-1) & (idx[:, v] < V.shape[v]-1)]
        e = np.eye(3, dtype=int); q = [ids[tuple((idx - s*e[u] - r*e[v]).T)] for s, r in ((0, 0), (1, 0), (1, 1), (0, 1))]; q = np.stack(q, 1)
        flip = ~a[tuple(idx.T)]; q[flip] = q[flip][:, ::-1]; quads.append(q)
    return P, np.concatenate(quads)

def closer(P, tables, turns=3):
    """Each point drawn onto the solid itself, and which way it faces there."""
    P = P.copy()
    for _ in range(turns):
        d, g = slope(P, *tables); P -= g*np.clip(d, -.8, .8)[:, None]
    return P, slope(P, *tables)[1]
@nb.njit(parallel=True, cache=True)
def slope(P, WIDE, OVER, UNDER, MIDDLE):
    D = np.empty(len(P)); G = np.empty((len(P), 3)); e = .25
    for i in nb.prange(len(P)):
        x, y, z = P[i]; f = lambda a, b, c: sd(a, b, c, WIDE, OVER, UNDER, MIDDLE, False)[0]
        D[i] = f(x, y, z); a = f(x+e, y, z) - f(x-e, y, z); b = f(x, y+e, z) - f(x, y-e, z); c = f(x, y, z+e) - f(x, y, z-e); l = max(1e-6, np.sqrt(a*a + b*b + c*c)); G[i] = a/l, b/l, c/l
    return D, G

@nb.njit(parallel=True, cache=True)
def look(w, h, how, WIDE, OVER, UNDER, MIDDLE):
    """What is seen from over it (0), from under it (1) or from the side (2): where, which way it faces, and what it is (-1 nothing)."""
    P = np.zeros((h, w, 3)); G = np.zeros((h, w, 3)); K = np.full((h, w), -1); e = .1
    for r in nb.prange(h):
        for c in range(w):
            z = -80 + (r + .5)*PX
            if how == 0: x, y, dx, dy = -80 + (c + .5)*PX, 42., 0., -1.
            elif how == 1: x, y, dx, dy = (c + .5)*PX, -18., 0., 1.
            else: x, y, dx, dy = 82., LOW + (c + .5)*(TALL - LOW)/w, -1., 0.
            far = 0.; most = 62. if how < 2 else 80.
            while far < most:
                d, k = sd(x, y, z, WIDE, OVER, UNDER, MIDDLE, True)
                if d < .02:
                    P[r, c] = x, y, z; K[r, c] = k; f = lambda a, b, q: sd(a, b, q, WIDE, OVER, UNDER, MIDDLE, True)[0]
                    a = f(x+e, y, z) - f(x-e, y, z); b = f(x, y+e, z) - f(x, y-e, z); q = f(x, y, z+e) - f(x, y, z-e); l = max(1e-6, np.sqrt(a*a + b*b + q*q)); G[r, c] = a/l, b/l, q/l; break
                m = max(.03, d*.55); x += dx*m; y += dy*m; far += m
    return P, G, K

def lin(hex): c = np.array([int(hex[k:k+2], 16) for k in (1, 3, 5)])/255.; return np.where(c <= .04045, c/12.92, ((c + .055)/1.055)**2.4)
def ramp(a, b, x): t = np.clip((x - a)/(b - a), 0, 1); return t*t*(3 - 2*t)
@nb.njit(parallel=True, cache=True)
def noise(X, Y, s, n):
    out = np.empty(X.shape)
    for i in nb.prange(X.shape[0]):
        for j in range(X.shape[1]): out[i, j] = fbm(X[i, j], Y[i, j], s, n)
    return out
@nb.njit(parallel=True, cache=True)
def dots(X, Y, s, jit):
    """How far each place is from the nearest of a loose grid of dots, in dots' own radii, and that dot's lot."""
    D = np.empty(X.shape); L = np.empty(X.shape)
    for i in nb.prange(X.shape[0]):
        for j in range(X.shape[1]):
            x, y = X[i, j], Y[i, j]; a, b = int(np.floor(x)), int(np.floor(y)); best = 9.; lot = 0.
            for p in range(a - 1, a + 2):
                for q in range(b - 1, b + 2):
                    u = p + .5 + (h2(p, q, s) - .5)*jit; v = q + .5 + (h2(p, q, s + 1) - .5)*jit; r = .1 + .2*h2(p, q, s + 2)**1.6
                    d = np.sqrt((x - u)**2 + (y - v)**2)/r
                    if d < best: best = d; lot = h2(p, q, s + 3)
            D[i, j] = best; L[i, j] = lot
    return D, L

def paint(P, G, K, trees):
    """The colour of what is seen (linear), and how much of it shines at night."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]; X = np.abs(x); ny = G[..., 1]; s = (z - HEAD)/LONG
    slate, deep, sea, pale, cream = map(lin, ('#3E7488', '#1D4258', '#5B9AA2', '#CFE6E2', '#E9EADD'))
    mix = lambda a, b, t: a*(1 - t[..., None]) + b*t[..., None]
    broad, fine = noise(X*.09, z*.09, 3, 4), noise(X*.6, z*.6 + y*.6, 33, 4)
    skin = mix(slate, deep, ramp(.35, .7, broad)); skin = mix(skin, sea, ramp(.5, .8, noise(X*.05 + 9, z*.12, 63, 3))*.5)
    skin = skin*(.8 + .4*fine)[..., None]
    # its freckles: big ones in loose rows between thin bars on the back, small ones to the edges
    D, lot = dots(X*.21 + 7, z*.21 + .25*np.sin(X*.2), 81, .75); d2, l2 = dots(X*.5 + 3, z*.5, 91, .9)
    spot = ramp(1.12, .72, D)*(lot > .16); small = ramp(1.15, .7, d2)*(l2 > .55)
    bar = ramp(.2, .06, np.abs(((z*.155 + .12*np.sin(X*.35) + 100) % 1) - .5))*ramp(.35, .6, noise(X*.3, z*.12, 41, 2))*ramp(34, 16, X)
    marks = np.maximum(np.maximum(spot, small*.75), bar*.55)*(1 - ramp(.93, 1., s))
    # pale beneath, with a line that wanders between
    under = ramp(1.5, -3.5, y + (broad - .5)*7 + ramp(18, 60, X)*3.2) * ramp(.35, -.25, ny + (fine - .5)*.4)
    under = np.maximum(under*(1 - .8*ramp(30, 74, X)), 0); warm = ramp(16, 3, X)*ramp(.62, .3, s)
    belly = mix(mix(pale, cream, ramp(.3, .7, broad)), lin('#F4DCC2'), warm*.8)*(.8 + .34*fine)[..., None]
    fold, which = pleats(X, z); fold = fold*ramp(-.1, -.5, ny); belly = mix(belly, lin('#C98F80'), fold*.62)
    # its own dark comes in from the sides in tongues and islands, with small freckles strewn before it
    tongue = noise(X*.11 + 3, z*.06, 231, 5) + .26*ramp(5, 40, X) + .2*ramp(.5, .9, s) - .12*warm; dapple = ramp(.6, .74, tongue)
    belly = mix(belly, mix(slate, sea, ramp(.35, .7, fine)), dapple*.78); d3, l5 = dots(X*.62 + 1, z*.62, 233, .95); belly = mix(belly, deep*1.3, ramp(1.1, .75, d3)*(l5 > .62)*ramp(.42, .56, tongue)*.7)
    skin = mix(skin, belly, under); skin = mix(skin, pale*1.05, marks*(1 - under)*.86)
    # what it has come through: three long scratches together, and a few alone
    for a, b, turn, long, bow, wide in ((9.5, -14, .5, 13, .012, .34), (11.2, -13.2, .5, 11, .012, .28), (12.9, -12, .52, 8, .012, .24), (30, 2, 1.25, 12, -.02, .3), (6, 14, .15, 9, .03, .26), (44, 12, 1.0, 8, .03, .22), (4.5, -33, .9, 5, .05, .24)):
        c_, s_ = np.cos(turn), np.sin(turn); along = (X - a)*s_ + (z - b)*c_; off = (X - a)*c_ - (z - b)*s_ - bow*along**2 + (fine - .5)*.6; thin = wide*np.sqrt(np.clip(1 - (along/long)**2, 0, 1)) + 1e-6
        skin = mix(skin, lin('#F1E4DC'), ramp(1.15, .5, np.abs(off)/thin)*(np.abs(along) < long)*(ny < .2)*.85); skin = mix(skin, slate*.7, ramp(1.2, 1., np.abs(np.abs(off)/thin - 1.7))*(np.abs(along) < long)*(ny < .2)*.25)
    # scars and shells about its head
    shells, l3 = dots(X*.9 + 2, z*.9 + y*.4, 101, 1.); crust = ramp(1.2, .8, shells)*(l3 > .5)*ramp(.52, .68, noise(X*.16 + 5, z*.16 + 3, 111, 3))*ramp(.34, .12, s); skin = mix(skin, lin('#C9C4AE')*(.6 + .5*np.clip(shells, 0, 1))[..., None], crust)
    # the land on it
    n1, n2 = noise(x*.16, z*.16, 131, 4), noise(x*1.3, z*1.3, 141, 3); e = np.empty(x.shape); pond = np.empty(x.shape); edge(x, z, e, pond)
    grass = mix(lin('#5E9A2E'), lin('#93B83C'), ramp(.35, .68, n1)); grass = mix(grass, lin('#B9C24E'), ramp(.62, .8, noise(x*.4, z*.4, 151, 3))*.5)*(.72 + .56*n2)[..., None]
    fd, fl = dots(x*2.2, z*2.2, 161, 1.); river = ramp(.1, .04, np.abs(noise(x*.045 + 3, z*.045, 171, 2) - .5)); fields = ramp(1.3, .7, fd)*(fl > .25)*river
    grass = mix(grass, np.where((fl > .6)[..., None], lin('#F58CCB'), lin('#9A72F0')), fields)
    strata = .5 + .5*np.sin(y*2.1 + 9*noise(x*.11 + z*.09, z*.11 - x*.07, 181, 4) + 3*noise(y*1.3, x*.1, 183, 2))*noise((x + z)*.25, y*.8, 185, 2)*1.6; rock = mix(lin('#8D8478'), lin('#5F5A58'), ramp(.3, .7, strata))*(.6 + .8*noise((x + z)*.5, y*.9, 191, 4))[..., None]
    rock = mix(rock, lin('#4F7A2C')*(.6 + .8*n2)[..., None], ramp(.45, .7, noise((x - z)*.6, y*.12, 201, 3))*ramp(-6, 6, y)*.7) # moss and roots down the cliffs
    land = mix(rock, grass, ramp(.62, .82, ny + (n2 - .5)*.22)); land = mix(land, lin('#C9B384'), ramp(.42, .55, pond)*ramp(.7, .9, ny)); land = mix(land, mix(lin('#3FA0B0'), lin('#12526E'), ramp(.7, 1, pond)), ramp(.56, .6, pond)*ramp(.8, .95, ny))
    c = np.where((K == 1)[..., None], land, skin); c = np.where((K == 2)[..., None], lin('#0B1016'), c)
    for tx, tz, r in trees: c = c*(1 - .6*np.exp(-((x - tx - .25*r)**2 + (z - tz - .25*r)**2)/(r*r*.85))*(K == 1)*(ny > .3))[..., None]
    # what shines by night: the freckles of its back, and beneath it rows of small lamps along its pleats and out over its wings
    rows, l4 = dots(which*.8 + .1, z*.32, 211, .8); r = np.clip((X - 6)/(SPAN - 6), 0, 1); lead = -36 + 57*r**1.75
    lamps = ramp(1.1, .3, rows)*(l4 > .34)*np.maximum(ramp(17, 12, X)*ramp(.05, .1, s)*ramp(.66, .5, s), ramp(9, 4, np.abs(z - lead - 5))*ramp(12, 20, X)) + ramp(1.15, .7, d2)*(l2 > .4)*ramp(16, 30, X)*.7
    glow = np.maximum(spot, np.maximum(small*.7, bar*.4))*(1 - under) + np.clip(lamps, 0, 1)*under
    return c, np.where(K == 0, np.clip(glow, 0, 1)*(1 - ramp(.93, 1., s)), 0)
@nb.njit(parallel=True, cache=True)
def edge(x, z, e, pond):
    for i in nb.prange(x.shape[0]):
        for j in range(x.shape[1]): a, _, b = ground(x[i, j], z[i, j]); e[i, j] = a; pond[i, j] = b

def blur(h, on, r):
    from scipy.ndimage import gaussian_filter
    return np.where(on, gaussian_filter(h*on, r)/np.maximum(gaussian_filter(on*1., r), 1e-3), 0)

def spread(a, on, turns=10):
    """What is seen, drawn out past its edge, so that no texel at a rim holds the empty round it."""
    a, on = a.copy(), on.copy()
    for _ in range(turns):
        t = np.zeros_like(a); n = np.zeros(on.shape)
        for ax, by in ((0, 1), (0, -1), (1, 1), (1, -1)): t += np.roll(a*on[..., None], by, ax); n += np.roll(on, by, ax)
        new = ~on & (n > 0); a[new] = t[new]/n[new][:, None]; on |= new
    return np.where(on[..., None], a, a[on].mean(0))

class Things:
    """The trees and what is built, as triangles with a colour of their own. What a point is: 1 leaves, 2 plain, 3 a lit window."""
    def __init__(self): self.p, self.n, self.c, self.k, self.t = [], [], [], [], []
    def add(self, P, N, C, k, T): o = sum(map(len, self.p)); self.p.append(P); self.n.append(N/np.linalg.norm(N, axis=1, keepdims=True)); self.c.append(np.broadcast_to(C, P.shape)); self.k.append(np.full(len(P), k)); self.t.append(np.asarray(T) + o)
    def pine(self, x, y, z, h, rnd):
        g = np.array([lin('#2C5F38'), lin('#5C9A48')])*rnd.uniform(.8, 1.2)
        for i in range(4):
            r = h*(.27 - .052*i); a = np.arange(8)*np.pi/4 + rnd.uniform(0, 6); lo = y + h*(.1 + .2*i); q = r*np.where(np.arange(8) % 2, 1., .72)
            ring = np.stack([x + np.cos(a)*q, np.full(8, lo) - .06*h*np.where(np.arange(8) % 2, 1, 0), z + np.sin(a)*q], 1); P = np.concatenate([ring, [[x, lo + h*.34, z]]]); N = np.concatenate([np.stack([np.cos(a), np.full(8, .5), np.sin(a)], 1), [[0, 1, 0]]])
            self.add(P, N, np.concatenate([np.tile(g[0], (8, 1)), [g[1]*(1 + .15*i)]]), 1, [[8, (j + 1) % 8, j] for j in range(8)])
    def round(self, x, y, z, h, hue, rnd, puffs=4):
        for i in range(puffs):
            r = h*(.3 if i else .4)*rnd.uniform(.85, 1.15); a = rnd.uniform(0, 6.28); o = np.array([np.cos(a), rnd.uniform(-.3, .35), np.sin(a)])*h*.26*(i > 0); c = np.array([x, y + h*.66, z]) + o
            N = BALL[0]; P = c + N*r*np.array([1, .82, 1])*rnd.uniform(.86, 1.12, (len(N), 1)); self.add(P, N + o/h, lin(hue)*rnd.uniform(.85, 1.15)*(.62 + .5*(N[:, 1:2]*.5 + .5)), 1, BALL[1])
        self.box(x, y + h*.2, z, .045*h, .28*h, .045*h, 0, '#5B4636')
    def great(self, x, y, z, h, rnd):
        """The old tree: a bole that parts in five, and a wide low crown of gold over it."""
        def limb(a, b, r0, r1):
            a, b = np.array(a, float), np.array(b, float); w = (b - a)/np.linalg.norm(b - a); u = np.cross(w, [.3, 1, .2]); u /= np.linalg.norm(u); v = np.cross(w, u); t = np.arange(6)*np.pi/3; ring = np.cos(t)[:, None]*u + np.sin(t)[:, None]*v
            self.add(np.concatenate([a + ring*r0, b + ring*r1]), np.concatenate([ring, ring]), lin('#6A5140'), 2, [q for j in range(6) for q in ([j, (j + 1) % 6, j + 6], [(j + 1) % 6, (j + 1) % 6 + 6, j + 6])])
        top = (x + .4, y + h*.36, z); limb((x, y - 1, z), top, .085*h, .05*h)
        for i in range(17):
            a = i*2.4; out = h*(.1 + .46*np.sqrt((i + .5)/17)); hub = np.array([x + np.cos(a)*out, y + h*(.86 - .32*(out/h/.56)**2) + rnd.uniform(-.04, .04)*h, z + np.sin(a)*out]); r = h*rnd.uniform(.13, .19)
            if i % 3 == 0: limb(top, hub - [0, r*.5, 0], .035*h, .012*h)
            N = BALL[0]; P = hub + N*r*np.array([1.25, .72, 1.25])*rnd.uniform(.84, 1.14, (len(N), 1)); self.add(P, N + (hub - np.array([x, y + h*.45, z]))/h*1.2, lin(rnd.choice(['#F6B62E', '#EFA02A', '#FFC94A']))*(.6 + .5*(N[:, 1:2]*.5 + .5)), 1, BALL[1])
    def strand(self, x, y, z, long, lot, glow):
        """A long weed that trails from its hem, with a lamp at its end: five lengths, each point told how far along it is by the green of its colour."""
        n = 6; t = np.linspace(0, 1, n); w = .42*(1 - t*.75); side = np.array([1., 0, 0]); mid = np.stack([np.full(n, x), y - long*.55*t**1.2, z + long*(t*.85)], 1); P = np.concatenate([mid - side*w[:, None], mid + side*w[:, None]]); C = np.tile(np.stack([np.full(n, lot), t, np.full(n, glow)], 1)**2, (2, 1))
        self.add(P, np.tile([0, .8, .6], (2*n, 1)), C, 4, [q for j in range(n - 1) for q in ([j, j + 1, j + n], [j + 1, j + n + 1, j + n])])
    def box(self, x, y, z, a, b, c, turn, hue, k=2):
        s, q = np.sin(turn), np.cos(turn)
        for ax in range(3):
            for sg in (-1, 1):
                u, v = [(1, 2), (2, 0), (0, 1)][ax]; P = np.zeros((4, 3)); half = np.array([a, b, c]); P[:, ax] = sg*half[ax]; P[:, u] = np.array([-1, 1, 1, -1])*half[u]; P[:, v] = np.array([-1, -1, 1, 1])*half[v]; N = np.zeros((4, 3)); N[:, ax] = sg
                R = lambda V: np.stack([V[:, 0]*q + V[:, 2]*s, V[:, 1], -V[:, 0]*s + V[:, 2]*q], 1); self.add(R(P) + [x, y, z], R(N), lin(hue), k, [[0, 1, 2], [0, 2, 3]] if sg > 0 else [[0, 2, 1], [0, 3, 2]])
    def roof(self, x, y, z, a, h, c, turn, hue):
        s, q = np.sin(turn), np.cos(turn); R = lambda V: np.stack([V[:, 0]*q + V[:, 2]*s, V[:, 1], -V[:, 0]*s + V[:, 2]*q], 1)
        for sg in (-1, 1):
            P = np.array([[sg*a, 0, -c], [sg*a, 0, c], [0, h, c], [0, h, -c]], float); N = np.tile([sg*h, a, 0.], (4, 1)); self.add(R(P) + [x, y, z], R(N), lin(hue), 2, [[0, 2, 1], [0, 3, 2]] if sg > 0 else [[0, 1, 2], [0, 2, 3]])
            P = np.array([[-a*.86, 0, sg*c*.9], [a*.86, 0, sg*c*.9], [0, h*.9, sg*c*.9]], float); self.add(R(P) + [x, y, z], R(np.tile([0, 0, float(sg)], (3, 1))), lin('#D9CDB4'), 2, [[0, 1, 2]] if sg > 0 else [[0, 2, 1]])
def ball():
    f = (1 + 5**.5)/2; V = np.array([[-1, f, 0], [1, f, 0], [-1, -f, 0], [1, -f, 0], [0, -1, f], [0, 1, f], [0, -1, -f], [0, 1, -f], [f, 0, -1], [f, 0, 1], [-f, 0, -1], [-f, 0, 1]], float); F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    V = list(V/np.linalg.norm(V[0])); T = []; mid = {}
    def m(a, b):
        k = (min(a, b), max(a, b))
        if k not in mid: v = V[a] + V[b]; mid[k] = len(V); V.append(v/np.linalg.norm(v))
        return mid[k]
    for a, b, c in F: p, q, r = m(a, b), m(b, c), m(c, a); T += [[a, p, r], [b, q, p], [c, r, q], [p, q, r]]
    return np.array(V), np.array(T)
BALL = ball()

if __name__ == '__main__':
    T = (WIDE, OVER, UNDER, MIDDLE); C = 1.9; OUT.mkdir(parents=True, exist_ok=True)
    o = np.array([-82., -18., -66.]); n = [int(np.ceil(v/C)) for v in (164, 56, 148)]
    P, Q = net(solid(*n, C, *o, *T), C, o); P, G = closer(P, T); print(len(P), 'points', len(Q)*2, 'triangles')
    seen = [look(w, N, how, *T) for how, w in ((0, N), (1, N//2), (2, N//4))]
    # what stands on it
    p, g, k = seen[0]; rnd = np.random.default_rng(7); it = Things(); put = []
    def stand(x, z): r, c = int((z + 80)/PX), int((x + 80)/PX); return (p[r, c, 1], g[r, c, 1]) if k[r, c] == 1 else (None, 0)
    HOME = (3.5, 3.5); GREAT = (-8.5, 13.); inland = lambda x, z: ground(x, z)
    y, _ = stand(*GREAT); it.great(GREAT[0], y - .4, GREAT[1], 17, rnd); put.append((*GREAT, 6.))
    for turn in range(4000):
        x, z = rnd.uniform(-30, 30), rnd.uniform(-46, 34); y, ny = stand(x, z); e, _, pond = inland(x, z)
        if y is None or ny < .72 or e < 1.8 or pond > .3 or np.hypot(x - HOME[0], z - HOME[1]) < 6.5 or np.hypot(x - GREAT[0], z - GREAT[1]) < 6: continue
        wood = fbm(x*.07 + 5, z*.07, 301); pine = y > 14 or wood > .52; h = rnd.uniform(4.4, 8.2) if pine else rnd.uniform(4.2, 6.6); gap = h*(.36 if pine else .62)
        if any(np.hypot(x - a, z - b) < gap + r*.75 for a, b, r in put) or len(put) > 105 or (not pine and wood < .4 and rnd.random() < .6): continue
        put.append((x, z, h*.3 if pine else h*.42)); it.pine(x, y - .3, z, h, rnd) if pine else it.round(x, y - .3, z, h, rnd.choice(['#5E9E33', '#79B13C', '#4C8A35', '#E8B23A', '#D9603A'], p=[.36, .26, .2, .11, .07]), rnd, 3)
    x, z = HOME; y, _ = stand(x, z); a = .5
    it.box(x, y + 1.1, z, 1.7, 1.5, 2.3, a, '#E3D8C0'); it.roof(x, y + 2.5, z, 2.5, 2.2, 2.9, a, '#A8402E'); it.box(x + 1.1, y + 4.1, z - .9, .32, 1., .32, a, '#77706A')
    for dx, dz, w, d in ((1.74, -.9, .04, .42), (1.74, .9, .04, .42), (-1.74, 0, .04, .5), (.6, 2.34, .4, .04)): it.box(x + dx*np.cos(a) + dz*np.sin(a), y + 1.5, z - dx*np.sin(a) + dz*np.cos(a), w, .5, d, a, '#FFC46A', 3)
    for i, (dx, h) in enumerate(((-2.4, 5.2), (2.4, 4.1))): yy, _ = stand(7.5 + dx, -14); it.box(7.5 + dx, (yy or y) + h/2 - .5, -14, .7, h/2 + .5, .8, .1, '#A79E8E')
    yy, _ = stand(7.5, -14); it.box(6.6, (yy or y) + 5.4, -14, 2.6, .55, .75, .1, '#B4AB9A')
    for side in (-1, 1):
        for i in range(30):
            r = (i + rnd.uniform(.1, .9))/30; X = 9 + r*66; q = (X - 6)/(SPAN - 6); trail = 21 - 11*np.sin(np.pi*q**.8)*(1 - .35*q) + 1.5*abs(np.sin(q*np.pi*6.5))*(1 - q) + 2*q
            it.strand(side*X, -1.2 + 3.4*q*q, trail - .8, rnd.uniform(7, 24)*(1 - .45*q), rnd.random(), float(rnd.random() < .55))
        for i in range(5): it.strand(side*rnd.uniform(3, 20), 2.4, 73, rnd.uniform(8, 20), rnd.random(), 1.)
    # its colours and which way they face
    skin = np.zeros((N, 2*N, 4)); lie = np.zeros((N, 2*N, 3)); at0 = 0
    for (p, g, k), w in zip(seen, (N, N//2, N//4)):
        c, shine = paint(p, g, k, put); on = k >= 0
        h = np.where(on, np.abs(p[..., 1] if w != N//4 else p[..., 0]), 0); hollow = blur(h, on, 7) - h; c = c*(1 - .5*np.clip(hollow*.45, -.35, 1))[..., None]
        skin[:, at0:at0+w] = spread(np.concatenate([np.sqrt(np.clip(c, 0, 1)), shine[..., None]], -1), on); lie[:, at0:at0+w] = spread(g*.5 + .5, on); at0 += w
    for name, a in (('skin', skin), ('lie', lie)):
        for tag, by in (('', 1), ('.small', 2)):
            im = a.reshape(N//by, by, 2*N//by, by, -1).mean((1, 3)); Image.fromarray((np.clip(im, 0, 1)*255 + .5).astype(np.uint8), 'RGBA' if a.shape[-1] == 4 else 'RGB').save(OUT/f'{name}{tag}.avif', quality=62 if name == 'skin' else 68, subsampling='4:4:4', speed=4)
    tris = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]], np.concatenate(it.t) + len(P)]); pos = np.concatenate([P, *it.p]); nor = np.concatenate([G, *it.n]); col = np.concatenate([np.ones((len(P), 3)), *it.c]); kind = np.concatenate([np.zeros(len(P)), *it.k])
    head = np.array([len(pos), len(tris)*3], np.uint32).tobytes(); a = np.zeros((len(pos), 4), np.int16); a[:, :3] = np.round(pos*256); a[:, 3] = kind; b = np.zeros((len(pos), 4), np.int8); b[:, :3] = np.round(nor*127); c = np.zeros((len(pos), 4), np.uint8); c[:, :3] = np.round(np.sqrt(np.clip(col, 0, 1))*255)
    raw = head + a.tobytes() + b.tobytes() + c.tobytes() + tris.astype(np.uint16).tobytes(); raw = gzip.compress(raw, 9, mtime=0); (OUT/'body.bin').write_bytes(raw); print(len(pos), 'points', len(tris), 'triangles', len(put), 'trees', len(raw)//1000, 'KB'); print({f.name: f.stat().st_size//1000 for f in OUT.iterdir()})
