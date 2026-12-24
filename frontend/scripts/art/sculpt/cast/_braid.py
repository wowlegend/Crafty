"""What the four braided monsters share (game/hybrids.ts): bones worn outside the skin, and the soulbind's jade alight in them."""
import numpy as np

from _bones import curved, unit
from sdf import V, ball, cone, noise, shift, srgb

BONE, OLD, PIT = '#E8DDBF', '#BCA67E', '#2B2320'
SOUL, SOUL_HOT = '#4FF0B0', '#E4FFF2'


def repaint(shells, colours):
    """Every colour of `colours` painted over with the one it names."""
    new = [(srgb(a), srgb(b)) for a, b in colours.items()]
    swap = lambda c: next((b for a, b in new if c is not None and np.allclose(a, c, atol=1e-4)), c)  # noqa: E731
    for s in shells:
        if hasattr(s, 'ops'):
            s.ops = [(op, p, k, swap(c), b) for op, p, k, c, b in s.ops]
            s.paints = [(p, swap(c), f, k) for p, c, f, k in s.paints]
    return shells


def spike(s, a, way, long, r, bone, colour=BONE, root=OLD, bend=(0, 0, 0)):
    """A spur of bone: a knuckle at its root, a bent point."""
    a, w = V(a), unit(V(way))
    s.add(ball(a, r * 1.25), root, bone, r * 0.5)
    curved(s, [a, a + w * long * 0.5 + V(bend) * long * 0.2, a + w * long + V(bend) * long], [r, r * 0.72, r * 0.10], colour, bone, r * 0.3, 7)
    return s


def rough(prim, deep=0.003, scale=0.03, seed=3):
    return shift(prim, lambda p: deep * noise(p, scale, seed))


def both_sides(f):
    """f(side, sign) for the left and the right."""
    for side, sign in (('_L', 1), ('_R', -1)):
        f(side, sign)


__all__ = ['BONE', 'OLD', 'PIT', 'SOUL', 'SOUL_HOT', 'both_sides', 'cone', 'curved', 'repaint', 'rough', 'spike', 'unit']
