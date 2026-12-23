"""The player's left hand: the open one, that carries blocks and casts."""
from _hand import APART, FINE, MATTER, make_right, mirror  # noqa: F401


def make():
    return mirror(make_right(off=True), 'hand-left')
