"""Braziram: the Brazier line's young ram, a burning coal in the bowl of each curling horn."""
from _brazier import COAT_EVEN, DEPTH, MATTER, STRANDS, grain, ram  # noqa: F401  (for bake.py)

FINE = {'*': .7}


def make():
    return ram(2)
