"""The storm hound, mother."""
from _storm import DEPTH, FINE, STRANDS, matter_of, storm  # noqa: F401  (for bake.py)
from _wolf import grain  # noqa: F401

MATTER = matter_of('mother')


def make():
    return storm('mother')
