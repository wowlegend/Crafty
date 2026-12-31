"""What every hat shares (hat_*.py): the head it goes on, its hair pressed under it, and turned and wavy brims. A hat is made as a suit of armour
is (_armour.py), and worn at the head in place of a helmet."""
from _armour import *  # noqa: F403

O, WIDE, DEEP = V(0, 1.655, -0.006), 0.109, 0.128  # the head at its widest, hair and all: across and from front to back


class Hat:
    def __init__(self, name, voxel=0.003, tris=3000, tilt=-8.0):
        self.S = Suit()
        self.s, self.R = self.S.shell(name, voxel, tris, follow=0), rot(tilt)

    def at(self, p):
        """(in the hat's own space, round it 0 in front to pi behind, how far out: 1 on the head)."""
        q = (p - O) @ self.R
        x, z = q[:, 0] / WIDE, q[:, 2] / DEEP
        return q, np.arctan2(x, z), np.hypot(x, z)

    def put(self, q):
        return O + self.R @ V(*q)

    def rim(self, a, y, out=1.0):
        """The place `a` radians round it, at the height y."""
        return self.put((np.sin(a) * WIDE * out, y, np.cos(a) * DEEP * out))

    def add(self, f, colour, reach=0.32, k=0, centre=None):
        self.s.add(Prim(lambda p: f(*self.at(p)), O if centre is None else centre, reach), colour, 'head', k)

    def paint(self, f, colour, feather=0.0015, strength=1.0, reach=0.36):
        self.s.paint(Prim(lambda p: f(*self.at(p)), O, reach), colour, feather, strength)

    def done(self, name, lo, hi):
        self.s.within(lo, hi)
        return Character(name, self.S.rig, self.S.sh, [], scale=1.0, lift=0.0)


def shut(a, b, r=0.004):
    """Where both a and b are inside, its edge rounded."""
    u, v = a + r, b + r
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - r


def dome(q, r, high, foot, square=2.6, half=0.0035):
    """A crown of cloth or straw over the head: r from at(), `high` at its top, open below `foot`."""
    y = np.clip(q[:, 1] / high, -1, 2)
    d = (((r / 1.03) ** square + np.abs(np.maximum(y, 0)) ** square) ** (1 / square) - 1) * 0.105
    return shut(np.abs(d) - half, foot - q[:, 1], 0.002)
