"""Pyrehorn: the Brazier line grown, a great ram whose horns hold standing flames for the herd to follow."""
from _brazier import DEPTH, MATTER, grain, ram  # noqa: F401  (for bake.py)

FINE = {'*': .7}


def make():
    return ram(3)
