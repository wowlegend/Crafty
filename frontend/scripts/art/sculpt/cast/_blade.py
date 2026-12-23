"""What the held weapons share. A weapon is authored at its size in the hand: gripped at the origin, its shaft along +Y,
the flat of the blade facing the eye. The blades are Facets; wood, cord and gold are clay."""
import numpy as np

from _facets import Facets  # noqa: F401
from build import Character
from rig import Rig
from sdf import Prim, Shell


class Clay(Shell):
    """A shell on a one-joint rig: the writer wants four joints a vertex, so the absent ones are given no weight."""

    def attributes(self, p, bones):
        c, W = super().attributes(p, bones)
        return c, np.pad(W, ((0, 0), (0, 3)))


def ring(pts, y, x=0.0, z=0.0):
    """A cross-section (x, z) pairs at height y."""
    return np.array([[a + x, y, b + z] for a, b in pts])


def wrap(prim, pitch, depth, turns=1):
    """A cord or strap wound round the shaft: ridges climbing `pitch` metres a turn."""
    def f(p):
        a = np.arctan2(p[:, 0], p[:, 2]) / (2 * np.pi)
        u = (p[:, 1] / pitch - a * turns) % 1.0
        return prim(p) - depth * (np.sqrt(np.maximum(1 - (2 * u - 1) ** 2, 0)) - 0.6)
    return Prim(f, prim.centre, prim.radius + depth)


def weapon(name, shells):
    r = Rig()
    r.joint('root', None, (0, 0, 0))
    return Character(name, r, shells, size=0.35)
