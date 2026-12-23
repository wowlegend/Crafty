"""What things are made of: metal, leather, wood, bone, stone, ice, written as Blender shader nodes and baked by kit.py.

A stuff is a function of a Nodes desk that returns {colour, rough, metal, height, glow}: linear colour, two shares from 0 to
1, how far the surface stands out in metres, and light it gives off. One texel is about 0.7 mm on a held weapon, so
nothing under 2 mm is worth drawing."""
import bpy
import numpy as np


def srgb(h):
    c = np.array([int(h.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class S:
    """A number in the node tree, with arithmetic."""

    def __init__(self, desk, sock):
        self.d, self.s = desk, sock

    def __add__(self, o): return self.d.math('ADD', self, o)
    __radd__ = __add__
    def __sub__(self, o): return self.d.math('SUBTRACT', self, o)
    def __rsub__(self, o): return self.d.math('SUBTRACT', o, self)
    def __mul__(self, o): return self.d.math('MULTIPLY', self, o)
    __rmul__ = __mul__
    def __truediv__(self, o): return self.d.math('DIVIDE', self, o)
    def __rtruediv__(self, o): return self.d.math('DIVIDE', o, self)
    def __neg__(self): return self.d.math('MULTIPLY', self, -1)
    def pow(self, k): return self.d.math('POWER', self, k)
    def abs(self): return self.d.math('ABSOLUTE', self)
    def fract(self): return self.d.math('FRACT', self)
    def floor(self): return self.d.math('FLOOR', self)
    def sin(self): return self.d.math('SINE', self)
    def sqrt(self): return self.d.math('SQRT', self)
    def min(self, o): return self.d.math('MINIMUM', self, o)
    def max(self, o): return self.d.math('MAXIMUM', self, o)
    def clamp(self): return self.max(0).min(1)

    def step(self, a, b):
        """0 below a, 1 above b, smooth between; a may be the larger."""
        return self.d.step(self, a, b)


class Nodes:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()
        self._wear = self.wear_image = None
        geo = self.node('ShaderNodeTexCoord')
        self.pos = geo.outputs['Object']
        sep = self.node('ShaderNodeSeparateXYZ')
        self.t.links.new(self.pos, sep.inputs[0])
        self.x, self.y, self.z = [S(self, o) for o in sep.outputs]

    def node(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def plug(self, sock, v):
        if isinstance(v, S):
            self.t.links.new(v.s, sock)
        elif isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, sock)
        elif hasattr(sock, 'default_value'):
            for k in list(sock.links):
                self.t.links.remove(k)
            try:
                sock.default_value = v
            except (TypeError, ValueError):
                sock.default_value = (*v, 1.0)

    def math(self, op, a, b=None):
        n = self.node('ShaderNodeMath', operation=op)
        self.plug(n.inputs[0], a)
        if b is not None:
            self.plug(n.inputs[1], b)
        return S(self, n.outputs[0])

    def atan2(self, a, b): return self.math('ARCTAN2', a, b)
    def const(self, v): return self.math('ADD', float(v), 0.0)

    def step(self, v, a, b):
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', clamp=True)
        lo, hi, flip = (a, b, False) if (isinstance(a, S) or isinstance(b, S) or a <= b) else (b, a, True)
        for sock, val in zip(n.inputs, (v, lo, hi, 1.0 if flip else 0.0, 0.0 if flip else 1.0)):
            self.plug(sock, val)
        return S(self, n.outputs[0])

    def attr(self, name):
        n = self.node('ShaderNodeAttribute', attribute_name=name)
        return S(self, n.outputs['Fac'] if 'Fac' in n.outputs else n.outputs[2])

    def vec(self, x, y, z):
        n = self.node('ShaderNodeCombineXYZ')
        for s, v in zip(n.inputs, (x, y, z)):
            self.plug(s, v)
        return n.outputs[0]

    def at(self, sx=1, sy=1, sz=1, seed=0.0):
        """The place on the thing, stretched and moved, for a pattern of its own."""
        return self.vec(self.x * sx + seed * 1.7, self.y * sy + seed * 3.1, self.z * sz + seed * 0.7)

    def noise(self, scale, detail=3.0, rough=0.5, at=None, warp=0.0, seed=0.0):
        """Clouds from 0 to 1, features about 1/scale metres across."""
        n = self.node('ShaderNodeTexNoise')
        self.plug(n.inputs['Vector'], self.at(seed=seed) if at is None else at)
        for k, v in (('Scale', scale), ('Detail', detail), ('Roughness', rough), ('Distortion', warp)):
            n.inputs[k].default_value = v
        return S(self, n.outputs[0])

    def cells(self, scale, feature='F1', at=None, seed=0.0, rand=1.0, smooth=0.5):
        """Distance in a field of cells: to each heart (F1), or to the nearest wall (DISTANCE_TO_EDGE)."""
        n = self.node('ShaderNodeTexVoronoi', feature=feature)
        self.plug(n.inputs['Vector'], self.at(seed=seed) if at is None else at)
        n.inputs['Scale'].default_value = scale
        n.inputs['Randomness'].default_value = rand
        if feature == 'SMOOTH_F1':
            n.inputs['Smoothness'].default_value = smooth
        return S(self, n.outputs['Distance'])

    def cell_id(self, scale, at=None, seed=0.0):
        """One random number to a cell."""
        n = self.node('ShaderNodeTexVoronoi')
        self.plug(n.inputs['Vector'], self.at(seed=seed) if at is None else at)
        n.inputs['Scale'].default_value = scale
        sep = self.node('ShaderNodeSeparateXYZ')
        self.t.links.new(n.outputs['Color'], sep.inputs[0])
        return S(self, sep.outputs[0])

    def up(self):
        """How far a face looks up, -1 to 1: where snow and dust lie."""
        n = self.node('ShaderNodeNewGeometry')
        sep = self.node('ShaderNodeSeparateXYZ')
        self.t.links.new(n.outputs['Normal'], sep.inputs[0])
        return S(self, sep.outputs[1])

    def _worn(self, i):
        """kit.py bakes where a thing wears and where it gathers dirt into one picture first, and every stuff reads that."""
        if self._wear is None:
            n = self.node('ShaderNodeTexImage')
            sep = self.node('ShaderNodeSeparateXYZ')
            self.t.links.new(n.outputs[0], sep.inputs[0])
            self.wear_image, self._wear = n, [S(self, o) for o in sep.outputs]
        return self._wear[i]

    def edge(self):
        """1 on a sharp outer corner, 0 on a flat: where hands and knocks wear a thing."""
        return self._worn(0)

    def nook(self):
        """1 deep in a corner, 0 in the open: where dirt and shade collect."""
        return self._worn(1)

    def air(self):
        """How open to the sky a point is, 0 to 1, over a wider reach than nook."""
        return self._worn(2)

    def mix(self, a, b, t):
        """Colour a turned toward b by t. Colours are hex, linear triples or sockets."""
        n = self.node('ShaderNodeMix', data_type='RGBA')
        self.plug(n.inputs[0], t)
        for sock, c in ((n.inputs[6], a), (n.inputs[7], b)):
            self.plug(sock, tuple(srgb(c)) if isinstance(c, str) else c)
        return n.outputs[2]

    def ramp(self, t, stops):
        """Colours by height of t: [(place, hex), ...]."""
        n = self.node('ShaderNodeValToRGB')
        self.plug(n.inputs[0], t)
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for k, (p, c) in zip(e, stops):
            k.position, k.color = p, (*srgb(c), 1.0)
        return n.outputs[0]

    def scale(self, c, k):
        """A colour made brighter or darker by k."""
        n = self.node('ShaderNodeVectorMath', operation='SCALE')
        self.plug(n.inputs[0], tuple(srgb(c)) if isinstance(c, str) else c)
        self.plug(n.inputs['Scale'], k)
        return n.outputs[0]


def _scratches(g, scale=70, seed=0.0, turn=0.6, keep=0.62):
    """A few long thin lines, each at its own slant."""
    out = None
    for i, a in enumerate((turn, -turn * 0.7, turn * 1.9)):
        u, v = g.x * np.cos(a) + g.y * np.sin(a), g.y * np.cos(a) - g.x * np.sin(a)
        at = g.vec(u * scale * 0.05 + seed + i * 9.1, v * scale + seed, g.z * 2)
        line = g.cells(1.0, 'DISTANCE_TO_EDGE', at=at).step(0.035, 0.0) * g.cell_id(0.9, at=at).step(keep, keep + 0.05)
        out = line if out is None else out.max(line)
    return out


def steel(colour='#C6D0DA', dark='#59636F', rough=0.30, hammer=0.0, brushed=1.0, wear=1.0, dirt=0.75, scratch=0.5, seed=0.0, tint=None, blued=None,
          ground='#EEF4F9', groove=None, height=None, glow=None, shine='#F4F8FB', metal=1.0, snow=None):
    """Worked metal: grain along the blade, hammer dents, scratches, bright worn corners and dark oiled nooks.
    ground: the colour of a blade's freshly ground edge (shape.EDGE); groove: of its fuller. tint: (hex, fn(g) -> share)
    colours part of it, as heat does. blued: a colour the clouds drift toward. height: fn(g) -> metres of engraving.
    glow: fn(g) -> a light it gives off. snow: fn(g) -> share of white rime lying on it."""
    def make(g):
        zone = g.attr('zone')
        edge_, groove_ = (zone - 1).abs().step(0.5, 0.4), (zone - 2).abs().step(0.5, 0.4)
        grain = g.noise(1.0, 2, 0.6, at=g.vec(g.x * 900 + seed, g.y * 45, g.z * 900))
        honed = g.noise(1.0, 2, 0.6, at=g.vec(g.x * 60 + seed, g.y * 700, g.z * 60))
        cloud = g.noise(26, 4, 0.55, seed=seed)
        dents = g.cells(58, 'SMOOTH_F1', seed=seed, smooth=0.55)
        e, n = g.edge(), g.nook()
        s = _scratches(g, seed=seed)
        flat = 1 - edge_
        c = g.mix(dark, colour, (cloud * 0.5 + 0.62 + (grain - 0.5) * 0.24 * brushed).clamp())
        if blued:
            c = g.mix(c, blued, cloud.step(0.42, 0.7) * 0.75)
        c = g.mix(c, groove or g.scale(c, 0.62), groove_)
        if tint:
            c = g.mix(c, tint[0], tint[1](g))
        cut = height(g) if height else None
        if cut is not None:
            c = g.mix(c, g.scale(c, 0.3), cut.step(-0.0001, -0.0006))
        c = g.mix(c, g.scale(c, 0.34), (n * 1.5 * dirt * flat).clamp())
        c = g.mix(c, g.scale(ground, 0.9 + (honed - 0.5) * 0.3), edge_)
        c = g.mix(c, shine, (e * 1.5 * wear).step(0.25, 0.9) * 0.85 * wear)
        r = (rough + (cloud - 0.5) * 0.22 + (grain - 0.5) * 0.18 * brushed + n * 0.35 * dirt - s * 0.08 * scratch) * flat + edge_ * (0.2 + honed * 0.12) - e * 0.12 * wear
        h = (dents * 0.0011 * hammer + (grain - 0.5) * 0.00006 * brushed - s * 0.00012 * scratch) * flat + (honed - 0.5) * 0.00005 * edge_
        if cut is not None:
            h = h + cut * flat
        m = (1 - n.step(0.5, 0.95) * 0.5 * dirt) * metal
        if snow:
            fine = g.noise(420, 3, 0.7, seed=seed + 1)
            f = (snow(g) * 1.5 + (g.noise(95, 4, 0.65, seed=seed) - 0.5) * 1.1 + (fine - 0.5) * 0.5 - 0.35).step(0.1, 0.5)
            c, r, m, h = g.mix(c, g.mix('#CDEBFA', '#FFFFFF', fine), f), r * (1 - f) + f * 0.8, m * (1 - f), h + f * (0.0006 + fine * 0.0014)
        out = dict(colour=c, rough=r, metal=m, height=h)
        if glow:
            out['glow'] = glow(g)
        return out
    return make


def gold(colour='#FFC24A', dark='#9A5A16', rough=0.24, hammer=0.25, wear=1.0, seed=0.0, height=None):
    """Bright worked gold or brass, brown in its nooks. height: fn(g) -> metres of engraving."""
    def make(g):
        cloud, dents = g.noise(40, 3, seed=seed), g.cells(110, 'SMOOTH_F1', seed=seed, smooth=0.4)
        e, n = g.edge(), g.nook()
        c = g.mix(colour, dark, ((1 - cloud) * 0.28 + n * 1.25).clamp())
        c = g.mix(c, '#FFF1BE', e.step(0.2, 0.7) * 0.8 * wear)
        h = dents * 0.0009 * hammer
        if height:
            cut = height(g)
            h = h + cut
            c = g.mix(c, dark, cut.step(-0.0001, -0.0006) * 0.85)
        return dict(colour=c, rough=rough + (cloud - 0.5) * 0.2 + n * 0.35 - e * 0.08, metal=g.const(1), height=h)
    return make


def bronze(colour='#C98A3C', patina='#3FA287', amount=0.5, seed=0.0, height=None, rough=0.34):
    """Old bronze gone green where water sat."""
    def make(g):
        cloud, fine = g.noise(30, 5, 0.62, seed=seed), g.noise(170, 3, seed=seed + 3)
        e, n = g.edge(), g.nook()
        cut = height(g) if height else g.const(0)
        green = (cloud * 0.9 + n * 0.9 + (fine - 0.5) * 0.5 - e * 1.3 + cut.step(0, -0.0008) * 0.5 - (1 - amount) * 0.62).step(0.30, 0.52)
        c = g.mix(g.mix(colour, '#6E3F14', (n * 1.2 + (1 - cloud) * 0.3).clamp()), g.mix(patina, '#8FE0C0', fine.step(0.4, 0.75)), green)
        c = g.mix(c, '#FFD98A', e.step(0.22, 0.7) * 0.85)
        return dict(colour=c, rough=rough + green * 0.42 + (fine - 0.5) * 0.2 - e * 0.1, metal=1 - green * 0.85, height=cut + green * (fine * 0.00035 + 0.0001))
    return make


def _wind(g, pitch, starts=1.0):
    """How far round one turn of a strap wound about the Y axis, 0 to 1."""
    return (g.y / pitch - g.atan2(g.x, g.z) / (2 * np.pi) * starts).fract()


def leather(colour='#8A3B2A', dark='#3A1410', pitch=0.0, rise=0.0016, seed=0.0, rough=0.58, wire=None, stitch=None):
    """Hide, plain or wound as a strap of `pitch` metres a turn. wire: a metal colour laid in the seam of the winding."""
    def make(g):
        pores, folds = g.cells(420, 'SMOOTH_F1', seed=seed, smooth=0.6), g.noise(60, 4, 0.6, seed=seed)
        e, n = g.edge(), g.nook()
        h = pores * 0.00035 + folds * 0.0005
        lit = folds * 0.55 + pores * 0.5
        metal = g.const(0)
        r = rough + (folds - 0.5) * 0.25
        c = g.mix(dark, colour, (lit + 0.28).clamp())
        if pitch:
            u = _wind(g, pitch)
            crown = (1 - (u * 2 - 1).pow(2)).max(0).sqrt()
            h = h + crown * rise
            c = g.mix(c, dark, crown.step(0.62, 0.1) * 0.9)
            c = g.mix(c, g.mix(colour, '#FFE2BE', 0.42), crown.step(0.9, 1.0) * folds.step(0.35, 0.7) * 0.6)
            if wire:
                w = ((u - 0.5).abs() - 0.5).abs().step(0.10, 0.055)
                h = g.math('ADD', h * (1 - w), w * rise * 0.95)
                c, metal, r = g.mix(c, wire, w), w, r * (1 - w) + w * 0.26
        c = g.mix(c, g.scale(c, 0.45), (n * 1.1).clamp())
        c = g.mix(c, g.mix(colour, '#FFDDB8', 0.5), e.step(0.25, 0.8) * 0.55 * (1 - metal))
        return dict(colour=c, rough=r, metal=metal, height=h)
    return make


def cord(colour='#D8B878', dark='#6B4A22', pitch=0.0062, rise=0.0014, seed=0.0):
    """Twisted rope wound tight round a shaft."""
    def make(g):
        a = g.atan2(g.x, g.z) / (2 * np.pi)
        u = (g.y / pitch - a).fract()
        crown = (1 - (u * 2 - 1).pow(2)).max(0).sqrt()
        lay = ((g.y / pitch) * 0.35 + a * 15).fract()
        ply = (1 - (lay * 2 - 1).pow(2)).max(0).sqrt()
        fuzz = g.noise(500, 2, seed=seed)
        n = g.nook()
        c = g.mix(dark, colour, (crown * 0.75 + ply * 0.4 - 0.1 + (fuzz - 0.5) * 0.4).clamp())
        return dict(colour=g.mix(c, g.scale(c, 0.4), n.clamp()), rough=g.const(0.88), metal=g.const(0), height=crown * rise + ply * rise * 0.35 + fuzz * 0.0002)
    return make


def wood(light='#C98B4E', dark='#6A3A18', seed=0.0, along='y', rough=0.52, wear=0.8, size=1.0):
    """Riven wood, its grain along `along`: pale and dark bands, pores, a few checks. size: 3 for planks, 1 for a handle."""
    def make(g):
        long, a, b = [q / size for q in {'y': (g.y, g.x, g.z), 'x': (g.x, g.y, g.z), 'z': (g.z, g.x, g.y)}[along]]
        sway = g.noise(1.0, 2, at=g.vec(a * 14 + seed, long * 5, b * 14))
        band = g.noise(1.0, 3, 0.6, at=g.vec(a * 150 + sway * 6 + seed, long * 4, b * 150))
        pore = g.noise(1.0, 2, 0.6, at=g.vec(a * 900, long * 26 + seed, b * 900))
        check = g.cells(1.0, 'DISTANCE_TO_EDGE', at=g.vec(a * 75 + seed, long * 3.2, b * 75)).step(0.05, 0.0) * g.noise(20, 2, seed=seed + 5).step(0.45, 0.6)
        e, n = g.edge(), g.nook()
        c = g.mix(light, dark, (band.step(0.3, 0.75) * 0.85 + (pore - 0.5) * 0.45).clamp())
        c = g.mix(c, g.scale(dark, 0.35), check)
        c = g.mix(c, g.scale(c, 0.42), (n * 1.2).clamp())
        c = g.mix(c, g.mix(light, '#FFE3B4', 0.5), e.step(0.2, 0.75) * 0.7 * wear)
        return dict(colour=c, rough=rough + band * 0.18 - e * 0.1, metal=g.const(0), height=((1 - band) * 0.0005 + pore * 0.0002 - check * 0.0014) * size)
    return make


def bone(colour='#F0E2BE', dark='#8A6636', seed=0.0, height=None):
    def make(g):
        streak = g.noise(1.0, 3, at=g.vec(g.x * 160, g.y * 26 + seed, g.z * 160))
        pit = g.cells(230, seed=seed).step(0.28, 0.12) * g.noise(34, 2, seed=seed).step(0.5, 0.65)
        crack = g.cells(1.0, 'DISTANCE_TO_EDGE', at=g.vec(g.x * 60 + seed, g.y * 17, g.z * 60)).step(0.035, 0.0) * g.noise(17, 2, seed=seed + 2).step(0.45, 0.6)
        e, n = g.edge(), g.nook()
        cut = height(g) if height else g.const(0)
        c = g.mix(colour, dark, (streak.step(0.45, 0.8) * 0.35 + n * 1.1 + pit * 0.6 + crack + cut.step(0, -0.0006) * 0.85).clamp())
        c = g.mix(c, '#FFFBEC', e.step(0.25, 0.8) * 0.75)
        return dict(colour=c, rough=0.46 + streak * 0.2, metal=g.const(0), height=streak * 0.0004 - pit * 0.0008 - crack * 0.0012 + cut)
    return make


def stone(colour='#9AA3A8', dark='#4F585F', seed=0.0, grain=1.0, moss=None, magma=None, rough=0.82, height=None, where=None, chunk=19):
    """Cut or broken rock. moss: a colour that grows in its nooks; magma: (hot, bright) light in its cracks, chunk
    cracks to a metre, only where(g) allows."""
    def make(g):
        big, fine = g.noise(24, 5, 0.62, seed=seed), g.noise(260, 3, 0.6, seed=seed + 1)
        speck = g.cells(300, seed=seed)
        e, n = g.edge(), g.nook()
        cut = height(g) if height else g.const(0)
        c = g.mix(dark, colour, (big * 1.05 + (fine - 0.5) * 0.7 * grain + 0.12).clamp())
        c = g.mix(c, '#F2F5F2', speck.step(0.2, 0.08) * 0.35 * grain)
        c = g.mix(c, g.scale(c, 0.35), (n * 1.2 + cut.step(0, -0.0012) * 0.7).clamp())
        c = g.mix(c, g.mix(colour, '#FFFFFF', 0.55), e.step(0.2, 0.7) * 0.75)
        h = big * 0.004 * grain + fine * 0.0011 * grain + cut
        r = rough + (fine - 0.5) * 0.2
        out = dict(metal=g.const(0))
        if moss:
            m = (n * 1.3 + g.noise(38, 4, seed=seed + 4) - 0.55).step(0.12, 0.3)
            c, h = g.mix(c, g.mix(moss, '#B9E04A', fine), m), h + m * (0.0008 + fine * 0.0012)
        if magma:
            wob = g.vec(g.x + (big - 0.5) * 0.02, g.y + (fine - 0.5) * 0.006, g.z + (big - 0.5) * 0.02)
            d = g.cells(chunk, 'DISTANCE_TO_EDGE', at=wob, seed=seed)
            w = g.noise(16, 2, seed=seed + 7) * 0.042 + 0.012
            if where:
                w = (w * where(g)).max(0.0005)
            lava = g.step(d / w, 1.0, 0.45)
            heat = g.step(d / w, 3.2, 0.8)
            c = g.mix(g.mix(c, '#2A1512', heat * 0.8), '#240500', lava)
            h = h - g.step(d / w, 1.9, 0.6) * 0.0045
            out['glow'] = g.mix(g.scale(magma[0], heat * 0.16), g.mix(magma[0], magma[1], g.step(d / w, 0.75, 0.1)), lava)
        return dict(out, colour=c, rough=r, height=h)
    return make


def flint(colour='#B4D0E4', dark='#5B7C98', skin='#EFE6D0', seed=0.0, where=None):
    """Knapped flint: glossy shells where each blow took a flake off, a pale ridge between them, chalk skin where(g) says."""
    def make(g):
        big, fine = g.noise(16, 3, 0.55, seed=seed), g.noise(240, 2, 0.5, seed=seed + 1)
        # A flake runs in from the edge, so its shell is long across the blade.
        wide = g.vec(g.x * 0.52 + (big - 0.5) * 0.02, g.y + (big - 0.5) * 0.012 + g.x * 0.25, g.z * 0.7)
        bowl, small = g.cells(46, at=wide, seed=seed), g.cells(118, at=wide, seed=seed + 3)
        tone, tint = g.cell_id(46, at=wide, seed=seed), g.cell_id(118, at=wide, seed=seed + 3)
        e, n = g.edge(), g.nook()
        nick = e.step(0.05, 0.5)
        c = g.mix(dark, colour, ((big - 0.5) * 1.1 + tone * 0.5 + tint * nick * 0.4 + 0.12).clamp())
        c = g.mix(c, '#E4F1FA', (bowl.step(0.45, 0.8) * 0.16 + nick * 0.30).clamp())
        c = g.mix(c, g.scale(c, 0.35), n * 0.8)
        h = bowl * bowl * 0.0075 + (bowl * 46).sin() * 0.00012 + small * small * nick * 0.0032
        r = g.const(0.26) + fine * 0.12
        if where:
            k = (where(g) + (big - 0.5) * 0.9 + (fine - 0.5) * 0.3).step(0.45, 0.6)
            c, h, r = g.mix(c, g.mix(skin, '#B49A70', fine), k), h + k * (0.0010 + fine * 0.0006), r * (1 - k) + k * 0.85
        return dict(colour=c, metal=g.const(0), rough=r, height=h)
    return make


def ice(colour='#BFEAFF', deep='#3FA8E8', frost=None, seed=0.0, rough=0.07, body=0.42):
    """Clear ice: fine white cracks and bubbles inside a smooth skin. frost: fn(g) -> share of white rime grown on it.
    body: how much of its own colour a clear part keeps against what is behind it. kit.py carries `clear` as the opacity."""
    def make(g):
        crack = g.cells(1.0, 'DISTANCE_TO_EDGE', at=g.vec(g.x * 26 + seed, g.y * 9, g.z * 26)).step(0.03, 0.0) * g.noise(9, 2, seed=seed).step(0.40, 0.62)
        vein = g.cells(48, 'DISTANCE_TO_EDGE', seed=seed + 2).step(0.035, 0.0) * g.noise(14, 2, seed=seed + 5).step(0.5, 0.66)
        cloud = g.noise(17, 5, 0.6, seed=seed)
        bub = g.cells(190, seed=seed).step(0.17, 0.08) * g.noise(22, 2, seed=seed + 8).step(0.52, 0.6)
        e = g.edge().step(0.15, 0.75)
        white = (crack * 0.8 + vein * 0.55 + bub * 0.8 + e * 0.8).clamp()
        c = g.mix(g.mix(deep, colour, cloud.step(0.3, 0.62)), '#FFFFFF', white)
        clear = (white * 0.7 + cloud.step(0.45, 0.75) * 0.2 + body).clamp()
        r, h = rough + crack * 0.25 + cloud.step(0.5, 0.75) * 0.1, crack * -0.0006 + (cloud - 0.5) * 0.0012
        if frost:
            fine = g.noise(420, 3, 0.7, seed=seed + 1)
            f = frost(g)
            f = (f * 1.5 + (g.noise(95, 4, 0.65, seed=seed) - 0.5) * 1.1 + (fine - 0.5) * 0.5 - 0.35).step(0.1, 0.55)
            c, clear = g.mix(c, g.mix('#CDEBFA', '#FFFFFF', fine), f), clear.max(f * 0.96)
            r, h = r * (1 - f) + f * 0.75, h + f * (0.0007 + fine * 0.0016)
        return dict(colour=c, rough=r, metal=g.const(0), height=h, clear=clear)
    return make


def coal(crust='#17100E', hot='#FF3A06', bright='#FFB52E', scale=46, seed=0.0, gap=0.10):
    """Live coal: black crust in plates, fire in the gaps. gap: how wide the fire stands open, 0.05 to 0.3."""
    def make(g):
        big, fine = g.noise(30, 4, seed=seed), g.noise(300, 3, seed=seed)
        at = g.vec(g.x * 1.15 + (big - 0.5) * 0.014 + seed, g.y * 0.8 + (fine - 0.5) * 0.004, g.z)
        d = g.cells(scale, 'DISTANCE_TO_EDGE', at=at)
        lid = g.step(d, gap * 0.75, gap * 1.5)
        small = g.cells(scale * 2.6, 'DISTANCE_TO_EDGE', at=at).step(0.05, 0.015) * big.step(0.42, 0.62)
        ash = g.step(d, 0.26, 0.42) * fine.step(0.45, 0.65)
        core = g.step(d, gap * 0.8, 0.0)
        c = g.mix('#240500', g.mix(crust, '#8E7E76', ash * 0.55), lid)
        fire = g.mix(hot, bright, core)
        rim = g.step(d, gap * 3.0, gap * 1.2)
        glow = g.mix(g.scale(hot, (rim * 0.12 + small * 0.5) * (1 - ash)), fire, 1 - lid)
        return dict(colour=c, rough=lid * 0.35 + 0.5, metal=g.const(0), height=lid * 0.0030 + fine * 0.0005 - small * 0.0006, glow=glow)
    return make


def paint(colour, rough=0.5, metal=0.0, seed=0.0, dark=0.45, light=0.0):
    """One plain colour, shaded in its nooks: petals, leaves, feathers. light: how far its corners lift, for solid things only (a
    thin one is all corner)."""
    def make(g):
        cloud, e, n = g.noise(55, 4, seed=seed), g.edge(), g.nook()
        c = g.mix(g.scale(colour, 0.72), colour, cloud.step(0.3, 0.6))
        c = g.mix(g.mix(c, g.scale(colour, dark), (n * 1.2).clamp()), g.mix(colour, '#FFFFFF', 0.6), e.step(0.25, 0.85) * light)
        return dict(colour=c, rough=g.const(rough), metal=g.const(metal), height=cloud * 0.0003)
    return make


def cloth(colour, seed=0.0, weave=900):
    def make(g):
        a, b = (g.y * weave).fract(), ((g.x + g.z) * weave).fract()
        t = (a - 0.5).abs() + (b - 0.5).abs()
        cloud, n, e = g.noise(45, 4, seed=seed), g.nook(), g.edge()
        c = g.mix(g.scale(colour, 0.62), colour, (cloud * 0.8 + t * 0.45).clamp())
        c = g.mix(g.mix(c, g.scale(colour, 0.35), n.clamp()), g.mix(colour, '#FFFFFF', 0.4), e.step(0.3, 0.9) * 0.12)
        return dict(colour=c, rough=g.const(0.9), metal=g.const(0), height=t * 0.0002 + cloud * 0.0008)
    return make


def honed(make, ground='#FFE7B0', rough=0.18):
    """Any stuff, with a blade's edge (shape.EDGE) ground bright."""
    def cut(g):
        o = make(g)
        e = (g.attr('zone') - 1).abs().step(0.5, 0.4)
        stone_ = g.noise(1.0, 2, 0.6, at=g.vec(g.x * 60, g.y * 700, g.z * 60))
        return {**o, 'colour': g.mix(o['colour'], g.scale(ground, 0.88 + (stone_ - 0.5) * 0.3), e), 'rough': o['rough'] * (1 - e) + e * (rough + stone_ * 0.12),
                'metal': o['metal'] * (1 - e) + e, 'height': o['height'] * (1 - e)}
    return cut


def painted(make, colour, where, chip=0.55, seed=0.0):
    """Any stuff with a coat of paint on part of it, chipped where it is knocked. where: fn(g) -> share."""
    def coat(g):
        o = make(g)
        gone = (g.edge() * 1.5 + (g.noise(48, 4, 0.6, seed=seed) - 0.5) * 1.3).step(chip, chip + 0.12)
        w = where(g) * (1 - gone)
        c = g.mix(g.scale(colour, 0.78), colour, g.noise(34, 3, seed=seed + 2).step(0.3, 0.7))
        c = g.mix(c, g.scale(colour, 0.4), (g.nook() * 1.1).clamp())
        return {**o, 'colour': g.mix(o['colour'], c, w), 'rough': o['rough'] * (1 - w) + w * 0.42, 'metal': o['metal'] * (1 - w), 'height': o['height'] * (1 - w * 0.6) + w * 0.0003}
    return coat
