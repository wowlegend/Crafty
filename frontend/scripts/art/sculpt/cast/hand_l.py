"""The player's left hand: the open one, that carries blocks and casts."""
from _hand import make_right, mirror


def make():
    return mirror(make_right(off=True), 'hand-left')
