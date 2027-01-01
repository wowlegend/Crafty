"""Coalkid: the Brazier line's lamb, a ball of ash-pale wool with two horn buds that glow like coals."""
from _brazier import COAT_EVEN, DEPTH, MATTER, STRANDS, grain, ram  # noqa: F401  (for bake.py)

FINE = {'*': .7}


def make():
    return ram(1)
