"""The player's right hand: the one that holds the sword."""
from _hand import APART, FINE, MATTER, make_right  # noqa: F401


def make():
    return make_right('hand-right')
